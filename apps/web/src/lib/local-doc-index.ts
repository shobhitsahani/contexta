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

export function tokenizeQuery(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

export async function extractTextFromFile(file: File): Promise<string> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".txt") || file.type.startsWith("text/")) {
    return (await file.text()).replace(/^\uFEFF/, "").trim();
  }

  try {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const raw = new TextDecoder("utf-8", { fatal: false }).decode(bytes);

    if (lower.endsWith(".pdf")) {
      // Extract parenthesized PDF text literals (works for uncompressed text streams)
      const matches: string[] = [];
      const regex = /\(([^()\\]{3,}(?:\\.[^()\\]*)*)\)/g;
      let m: RegExpExecArray | null;
      while ((m = regex.exec(raw)) !== null) {
        const cleaned = m[1]
          .replace(/\\n/g, " ")
          .replace(/\\r/g, " ")
          .replace(/\\\(/g, "(")
          .replace(/\\\)/g, ")")
          .replace(/[^\x20-\x7E]/g, " ")
          .replace(/\s+/g, " ")
          .trim();
        if (cleaned.length >= 4 && /[a-zA-Z]{2,}/.test(cleaned)) {
          matches.push(cleaned);
        }
      }
      if (matches.length > 5) {
        return matches.join(" ");
      }
    }

    // Fallback: extract readable multi-word ASCII sequences (works for plain/uncompressed segments)
    const readable = raw.match(/[A-Za-z0-9][A-Za-z0-9 ,.;:!?'"()\-/]{18,}/g);
    if (readable && readable.length > 0) {
      return readable
        .filter((s) => !/^(obj|endobj|stream|endstream|xref|trailer)/i.test(s.trim()))
        .slice(0, 400)
        .join("\n\n");
    }
  } catch {
    // ignore extraction errors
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

export function saveLocalDocumentIndex(docId: string, text: string): LocalChunk[] {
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
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${docId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalChunk[]) : [];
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
