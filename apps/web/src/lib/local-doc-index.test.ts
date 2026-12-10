import { describe, it, expect, beforeEach, vi } from "vitest";
import zlib from "node:zlib";
import { type Document } from "@contexta/shared";
import {
  extractTextFromFile,
  getLocalDocumentChunks,
  isReadableText,
  saveLocalDocumentIndex,
} from "./local-doc-index";
import { classifyUploadError, fetchOrGenerateBrief } from "./document-flow";
import { documentsApi } from "@/lib/api";

const storageMap = new Map<string, string>();
const localStorageMock = {
  getItem: vi.fn((k: string) => storageMap.get(k) ?? null),
  setItem: vi.fn((k: string, v: string) => {
    storageMap.set(k, v);
  }),
  removeItem: vi.fn((k: string) => {
    storageMap.delete(k);
  }),
  clear: vi.fn(() => storageMap.clear()),
};

Object.defineProperty(window, "localStorage", { value: localStorageMock });

function makeFile(bytes: Uint8Array | string, name: string, type: string): File {
  const buf = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
  const copy = new Uint8Array(buf.byteLength);
  copy.set(buf);
  return {
    name,
    type,
    size: copy.byteLength,
    text: async () => new TextDecoder("utf-8").decode(copy),
    arrayBuffer: async () => copy.buffer,
  } as unknown as File;
}

describe("isReadableText", () => {
  it("rejects FlateDecode binary PDF noise like the reported screenshot", () => {
    const garbage =
      "v s &H= U s qU H r 3< % N8c, & B#Q l 3K + . 1 ^ g } X FqU - [W 6 .'= s az 1 du 7m Gz 8+ V 1 X A& @ I u !P Gp_ ~m Ds N = R B {3 D h E- #i| t \\& i C @r E80 = ]* f z c rk E4 |Z / 7 : I 6w 4I + < p c e V\\: Eq1 N ## ^ G\\ >dK * & 6 :_ L yt ?K[ \\ - x uFt a X# 4 f dQsg 9 : !W @!y @ d 2ejDA@ + K9S3v #/ &#] NS z > h b ; }bXg e 9 B [M u A Y6r J 4 FAxjkZ w Ci =B !";
    expect(isReadableText(garbage)).toBe(false);
  });

  it("rejects strings with NUL bytes or high replacement/PUA density", () => {
    expect(isReadableText("hello\u0000world")).toBe(false);
    expect(isReadableText("\uFFFD".repeat(20) + "abc")).toBe(false);
    expect(isReadableText("\uE001\uE002\uE003\uE004\uE005 text")).toBe(false);
  });

  it("accepts real prose, markdown, and technical documentation", () => {
    expect(
      isReadableText(
        "Full Stack Engineering Roadmap covers Next.js App Router, Express APIs, Drizzle ORM, and PostgreSQL pgvector search.",
      ),
    ).toBe(true);
    expect(
      isReadableText(
        "# System Overview\n\n- **Frontend**: Next.js 15 + Tailwind CSS\n- **Backend**: Node.js, Redis rate limits, AES-256-GCM BYOK.",
      ),
    ).toBe(true);
  });
});

describe("extractTextFromFile", () => {
  it("extracts readable text from .txt files", async () => {
    const file = makeFile(
      "\uFEFFFull Stack Engineering Roadmap covers backend and frontend architecture.",
      "roadmap.txt",
      "text/plain",
    );
    const text = await extractTextFromFile(file);
    expect(text).toBe(
      "Full Stack Engineering Roadmap covers backend and frontend architecture.",
    );
  });

  it("extracts uncompressed PDF text inside BT/ET blocks", async () => {
    const pdf =
      "%PDF-1.4\n1 0 obj\n<< /Length 64 >>\nstream\nBT\n/F1 12 Tf\n(Full Stack Engineering Roadmap Overview) Tj\nET\nendstream\nendobj\n%%EOF";
    const file = makeFile(pdf, "roadmap.pdf", "application/pdf");
    const text = await extractTextFromFile(file);
    expect(text).toContain("Full Stack Engineering Roadmap Overview");
  });

  it("inflates FlateDecode PDF streams cleanly when DecompressionStream is available", async () => {
    const streamContent =
      "BT\n/F1 12 Tf\n(Backend services use PostgreSQL and pgvector for retrieval.) Tj\nET";
    const compressed = zlib.deflateSync(Buffer.from(streamContent, "latin1"));
    const header = Buffer.from(
      `%PDF-1.4\n1 0 obj\n<< /Length ${compressed.length} /Filter /FlateDecode >>\nstream\n`,
      "latin1",
    );
    const footer = Buffer.from("\nendstream\nendobj\n%%EOF", "latin1");
    const pdfBytes = Buffer.concat([header, compressed, footer]);

    const file = makeFile(pdfBytes, "roadmap.pdf", "application/pdf");
    const text = await extractTextFromFile(file);
    if (typeof DecompressionStream !== "undefined") {
      expect(text).toContain("Backend services use PostgreSQL and pgvector");
    } else {
      expect(text).toBe("");
    }
  });

  it("never emits compressed binary garbage when PDF stream contains unreadable binary data", async () => {
    const fakeGarbageStream = Buffer.from(
      "%PDF-1.4\n1 0 obj\n<< /Filter /FlateDecode /Length 200 >>\nstream\n" +
        "(v s &H= U s qU H r 3< % N8c, & B#Q l 3K + . 1 ^ g } X FqU - [W 6) " +
        "(N8c FqU E80 Eq1 K9S3v Y6r dQsg 2ejDA FAxjkZ) " +
        "(a b c d e f g h i j k l m n o p q r s t u v w x y z) " +
        "\nendstream\nendobj\n%%EOF",
      "latin1",
    );
    const file = makeFile(fakeGarbageStream, "roadmap.pdf", "application/pdf");
    const text = await extractTextFromFile(file);
    expect(text).toBe("");
  });

  it("returns empty string for binary DOCX containers instead of zip bytes", async () => {
    const zipBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x28, 0x61, 0x62, 0x29]);
    const file = makeFile(
      zipBytes,
      "roadmap.docx",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(await extractTextFromFile(file)).toBe("");
  });
});

describe("localStorage chunk sanitization", () => {
  beforeEach(() => {
    storageMap.clear();
  });

  it("refuses to persist unreadable text", () => {
    const saved = saveLocalDocumentIndex("doc-bad", "v s &H= U s qU H r 3< % N8c B#Q");
    expect(saved).toEqual([]);
    expect(storageMap.has("contexta_doc_chunks_doc-bad")).toBe(false);
  });

  it("purges previously poisoned chunks when read back", () => {
    storageMap.set(
      "contexta_doc_chunks_doc-poisoned",
      JSON.stringify([
        {
          index: 0,
          page: 1,
          content:
            "v s &H= U s qU H r 3< % N8c, & B#Q l 3K + . 1 ^ g } X FqU - [W 6 .'= s az 1 du 7m Gz 8+",
        },
      ]),
    );
    const chunks = getLocalDocumentChunks("doc-poisoned");
    expect(chunks).toEqual([]);
    expect(storageMap.has("contexta_doc_chunks_doc-poisoned")).toBe(false);
  });
});

describe("document-flow helpers", () => {
  const readyDoc: Document = {
    id: "11111111-1111-4111-8111-111111111111",
    userId: "22222222-2222-4222-8222-222222222222",
    name: "Full Stack Engineering Roadmap.pdf",
    mime: "application/pdf",
    sizeBytes: 120_000,
    status: "ready",
    pageCount: 12,
    isDemo: false,
    summaryStatus: "ready",
    createdAt: new Date().toISOString(),
  };

  it("reads unwrapped DocumentSummary from GET /documents/:id/summary", async () => {
    const spy = vi.spyOn(documentsApi, "summary").mockResolvedValueOnce({
      overview: "Real server overview of the roadmap.",
      keyPoints: ["Real point 1", "Real point 2"],
      sections: [{ title: "Core Stack", pageStart: 1, pageEnd: 3, summary: "Covers React and Postgres." }],
    });

    const brief = await fetchOrGenerateBrief(readyDoc);
    expect(brief.summary).toBe("Real server overview of the roadmap.");
    expect(brief.keyPoints).toEqual(["Real point 1", "Real point 2"]);
    expect(brief.sections).toHaveLength(1);
    spy.mockRestore();
  });

  it("triggers POST /documents/:id/summary when GET returns 404", async () => {
    const getSpy = vi.spyOn(documentsApi, "summary").mockRejectedValueOnce({
      status: 404,
      code: "NOT_FOUND",
      message: "Not found",
    });
    const postSpy = vi.spyOn(documentsApi, "generateSummary").mockResolvedValueOnce({
      overview: "Generated server summary from pages.",
      keyPoints: ["Generated point"],
      sections: [],
    });

    const brief = await fetchOrGenerateBrief(readyDoc);
    expect(postSpy).toHaveBeenCalledWith(readyDoc.id);
    expect(brief.summary).toBe("Generated server summary from pages.");
    getSpy.mockRestore();
    postSpy.mockRestore();
  });

  it("classifies upload errors accurately without masking HTTP rejections as offline", () => {
    expect(classifyUploadError({ status: 401, code: "UNAUTHORIZED", message: "Auth required" })).toEqual({
      kind: "http",
      message: "Please sign in to upload documents.",
    });
    expect(classifyUploadError({ status: 403, code: "PRIVACY_ACK_REQUIRED" }).kind).toBe("privacy");
    expect(classifyUploadError({ status: 413, code: "FILE_TOO_LARGE", message: "Too big" })).toEqual({
      kind: "http",
      message: "Too big",
    });
    expect(classifyUploadError({ status: 0, message: "Network failure" }).kind).toBe("offline");
  });
});
