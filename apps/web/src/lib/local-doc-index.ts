export interface LocalChunk {
  index: number;
  page: number;
  content: string;
}

const STORAGE_PREFIX = "contexta_doc_chunks_";

const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "but", "in", "on", "at", "to", "for", "of",
  "with", "by", "from", "is", "are", "was", "were", "be", "been", "being",
  "have", "has", "had", "do", "does", "did", "will", "would", "could", "should",
  "what", "which", "who", "whom", "whose", "where", "when", "why", "how",
  "this", "that", "these", "those", "it", "its", "they", "them", "their",
  "about", "into", "through", "during", "before", "after", "above", "below",
  "tell", "me", "explain", "give", "show", "can", "you", "please",
]);

/**
 * Rejects binary / compressed PDF stream noise (e.g. random FlateDecode bytes
 * filtered down to ASCII punctuation and 1-char tokens) while accepting real
 * prose, markdown, technical docs, and code snippets.
 */
export function isReadableText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;

  // NUL bytes or Private Use Area glyphs indicate binary / missing ToUnicode CMap
  if (trimmed.includes("\u0000")) return false;

  const sample = trimmed.slice(0, 4000);
  const replacementCount = (sample.match(/\uFFFD/g) || []).length;
  if (replacementCount > Math.max(2, sample.length * 0.02)) {
    return false;
  }

  const puaCount = (sample.match(/[\uE000-\uF8FF]/g) || []).length;
  if (puaCount > Math.max(2, sample.length * 0.05)) {
    return false;
  }

  const nonWs = sample.replace(/\s+/g, "");
  if (!nonWs) return false;

  // Strange ASCII symbols rarely dominate real text outside binary garbage
  const weirdSymbols = (nonWs.match(/[~@#$%^&*_+={}|\\<>[\]]/g) || []).length;
  if (nonWs.length >= 25 && weirdSymbols / nonWs.length > 0.1) {
    return false;
  }

  const tokens = sample.split(/\s+/).filter(Boolean);
  if (tokens.length < 8) {
    return /[a-zA-Z]{2,}/.test(sample);
  }

  let realWords = 0;
  let noisyTokens = 0;

  for (const rawToken of tokens) {
    const stripped = rawToken.replace(/^[("'“‘[*_`#-]+|[.,;:!?)”’\]*_`]+$/g, "");
    if (!stripped) {
      noisyTokens += 1;
      continue;
    }

    // Pure alphabetic word >= 2 chars containing a vowel (or common acronyms)
    if (
      /^[A-Za-z][a-zA-Z'’-]{1,}$/.test(stripped) &&
      (/[aeiouyAEIOUY]/.test(stripped) || /^[A-Z]{2,6}$/.test(stripped))
    ) {
      realWords += 1;
      continue;
    }

    // Single non-article letter or token packed with random binary punctuation
    if (
      (/^[A-Za-z]$/.test(stripped) && stripped !== "a" && stripped !== "A" && stripped !== "I") ||
      /[~@#$%^&*+={}|\\<>]/.test(stripped) ||
      (/^\d*[A-Za-z]+\d+[A-Za-z0-9]*$/.test(stripped) && !/^(v\d+|s[1-4]|h[1-6]|p\d+|2d|3d)$/i.test(stripped))
    ) {
      noisyTokens += 1;
    }
  }

  const wordRatio = realWords / tokens.length;
  const noiseRatio = noisyTokens / tokens.length;

  if (noiseRatio > 0.35 && wordRatio < 0.4) {
    return false;
  }
  return wordRatio >= 0.25;
}

export function tokenizeQuery(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

function decodePdfLiteral(literal: string): string {
  return literal
    .replace(/\\n/g, " ")
    .replace(/\\r/g, " ")
    .replace(/\\t/g, " ")
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\\\/g, "\\")
    .replace(/\\[0-7]{1,3}/g, " ")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTextFromPdfContentStream(streamText: string): string[] {
  const results: string[] = [];
  const btEtRegex = /\bBT\b([\s\S]*?)\bET\b/g;
  let block: RegExpExecArray | null;

  while ((block = btEtRegex.exec(streamText)) !== null) {
    const body = block[1];
    // Match parenthesized strings inside PDF text-showing operators: (...) Tj / [...] TJ / (...) ' / (...) "
    const literalRegex = /\(((?:[^()\\]|\\.)*)\)/g;
    let lit: RegExpExecArray | null;
    const blockParts: string[] = [];
    while ((lit = literalRegex.exec(body)) !== null) {
      const cleaned = decodePdfLiteral(lit[1]);
      if (cleaned) {
        blockParts.push(cleaned);
      }
    }
    if (blockParts.length > 0) {
      results.push(blockParts.join(" "));
    }
  }

  return results;
}

async function inflateBytes(bytes: Uint8Array, format: "deflate" | "deflate-raw"): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === "undefined") return null;
  try {
    const ds = new DecompressionStream(format);
    const writer = ds.writable.getWriter();
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    await writer.write(copy);
    await writer.close();
    const out = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(out);
  } catch {
    return null;
  }
}

async function extractPdfTextClientSide(bytes: Uint8Array): Promise<string> {
  const latin1 = new TextDecoder("latin1").decode(bytes);
  const collected: string[] = [];
  let totalChars = 0;

  // 1. Check uncompressed BT..ET blocks outside compressed streams
  const strippedStreams = latin1.replace(/stream\r?\n[\s\S]*?\r?\n?endstream/g, " ");
  for (const line of extractTextFromPdfContentStream(strippedStreams)) {
    collected.push(line);
    totalChars += line.length;
  }

  // 2. Inspect stream objects (uncompressed or FlateDecode)
  const streamRegex = /((<<[\s\S]{0,600}?>>)\s*stream(?:\r\n|\n))([\s\S]*?)\r?\n?endstream/g;
  let match: RegExpExecArray | null;
  let inspectedStreams = 0;

  while ((match = streamRegex.exec(latin1)) !== null && inspectedStreams < 60 && totalChars < 120_000) {
    inspectedStreams += 1;
    const prefix = match[1];
    const dict = match[2];
    const bodyText = match[3];
    const bodyStart = match.index + prefix.length;
    const bodyEnd = bodyStart + bodyText.length;

    // Skip image/font/multi-filter binary streams
    if (/\/Subtype\s*\/Image|\/DCTDecode|\/JPXDecode|\/CCITTFaxDecode|\/ASCII85Decode|\/LZWDecode/i.test(dict)) {
      continue;
    }

    const isFlate = /\/FlateDecode/i.test(dict);
    if (!isFlate) {
      if (!/\/Filter\b/i.test(dict)) {
        for (const line of extractTextFromPdfContentStream(bodyText)) {
          collected.push(line);
          totalChars += line.length;
        }
      }
      continue;
    }

    // Trim trailing CR/LF before endstream if present
    let end = bodyEnd;
    if (end > bodyStart && bytes[end - 1] === 0x0a) end -= 1;
    if (end > bodyStart && bytes[end - 1] === 0x0d) end -= 1;
    const compressedSlice = bytes.subarray(bodyStart, end);
    if (compressedSlice.length === 0 || compressedSlice.length > 2 * 1024 * 1024) {
      continue;
    }

    const decompressed =
      (await inflateBytes(compressedSlice, "deflate")) ??
      (await inflateBytes(compressedSlice, "deflate-raw"));
    if (!decompressed) continue;

    const streamText = new TextDecoder("latin1").decode(decompressed);
    if (!streamText.includes("BT") || !streamText.includes("ET")) continue;

    for (const line of extractTextFromPdfContentStream(streamText)) {
      collected.push(line);
      totalChars += line.length;
    }
  }

  const joined = collected.join("\n\n").trim();
  return isReadableText(joined) ? joined : "";
}

export async function extractTextFromFile(file: File): Promise<string> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".txt") || file.type.startsWith("text/")) {
    try {
      const text = (await file.text()).replace(/^\uFEFF/, "").trim();
      return isReadableText(text) ? text : "";
    } catch {
      return "";
    }
  }

  // DOCX files are binary ZIP archives; server-side mammoth handles parsing cleanly.
  if (lower.endsWith(".docx")) {
    return "";
  }

  if (lower.endsWith(".pdf")) {
    try {
      const buffer = await file.arrayBuffer();
      return await extractPdfTextClientSide(new Uint8Array(buffer));
    } catch {
      return "";
    }
  }

  return "";
}

export function chunkTextLocally(text: string, chunkSize = 650): LocalChunk[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p.length > 0);

  const chunks: LocalChunk[] = [];
  let current = "";
  let index = 0;

  for (const para of paragraphs) {
    if (current.length + para.length + 1 > chunkSize && current.length > 0) {
      chunks.push({
        index,
        page: Math.floor(index / 2) + 1,
        content: current.trim(),
      });
      index += 1;
      current = para;
    } else {
      current = current ? `${current}\n\n${para}` : para;
    }
  }

  if (current.trim()) {
    chunks.push({
      index,
      page: Math.floor(index / 2) + 1,
      content: current.trim(),
    });
  }

  return chunks;
}

export function removeLocalDocumentIndex(docId: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(`${STORAGE_PREFIX}${docId}`);
  } catch {
    // ignore storage errors
  }
}

export function saveLocalDocumentIndex(docId: string, text: string): LocalChunk[] {
  if (!isReadableText(text)) {
    removeLocalDocumentIndex(docId);
    return [];
  }
  const chunks = chunkTextLocally(text);
  if (typeof window !== "undefined" && chunks.length > 0) {
    try {
      localStorage.setItem(`${STORAGE_PREFIX}${docId}`, JSON.stringify(chunks));
    } catch {
      // ignore storage quota errors
    }
  }
  return chunks;
}

export function getLocalDocumentChunks(docId: string): LocalChunk[] {
  if (typeof window === "undefined") return [];
  try {
    const key = `${STORAGE_PREFIX}${docId}`;
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const chunks = (parsed as LocalChunk[]).filter(
      (c) => c && typeof c.content === "string" && c.content.trim().length > 0,
    );
    const combined = chunks.map((c) => c.content).join(" ");
    if (chunks.length > 0 && !isReadableText(combined)) {
      localStorage.removeItem(key);
      return [];
    }
    return chunks;
  } catch {
    return [];
  }
}

export function searchLocalChunks(
  chunks: LocalChunk[],
  query: string,
  topK = 3,
): LocalChunk[] {
  if (chunks.length === 0) return [];
  const terms = tokenizeQuery(query);
  if (terms.length === 0) return chunks.slice(0, topK);

  const scored = chunks.map((chunk) => {
    const lower = chunk.content.toLowerCase();
    let score = 0;
    for (const term of terms) {
      if (lower.includes(term)) {
        // Count occurrences (capped) + bonus for exact word match
        const wordRegex = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g");
        const exactCount = (lower.match(wordRegex) || []).length;
        score += exactCount > 0 ? 2 + Math.min(exactCount, 4) : 1;
      }
    }
    return { chunk, score };
  });

  return scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map((item) => item.chunk);
}
