import { describe, it, expect } from "vitest";
import { LIMITS } from "@contexta/shared";
import { validateDocumentFile, formatFileSize, MAX_FILE_SIZE_BYTES } from "./file-validation";
import { buildBriefFromDocument } from "./brief-helpers";
import { getMockReply } from "./mock-replies";
import { chunkTextLocally, searchLocalChunks } from "./local-doc-index";
import { type Document } from "@contexta/shared";

describe("validateDocumentFile", () => {
  it("accepts valid PDF, DOCX, and TXT files", () => {
    expect(validateDocumentFile({ name: "report.pdf", size: 1024 })).toBeNull();
    expect(validateDocumentFile({ name: "notes.DOCX", size: 2048 })).toBeNull();
    expect(validateDocumentFile({ name: "readme.txt", size: 512 })).toBeNull();
  });

  it("rejects unsupported extensions", () => {
    const err = validateDocumentFile({ name: "photo.png", size: 1024 });
    expect(err).toContain("not a supported format");
  });

  it("rejects empty files", () => {
    const err = validateDocumentFile({ name: "empty.pdf", size: 0 });
    expect(err).toContain("is empty");
  });

  it("rejects files over the shared size limit", () => {
    const err = validateDocumentFile({
      name: "huge.pdf",
      size: MAX_FILE_SIZE_BYTES + 1,
    });
    expect(err).toContain(`exceeds the ${LIMITS.MAX_FILE_SIZE_MB} MB limit`);
  });
});

describe("formatFileSize", () => {
  it("formats missing, bytes, KB, and MB cleanly", () => {
    expect(formatFileSize(null)).toBe("—");
    expect(formatFileSize(0)).toBe("—");
    expect(formatFileSize(500)).toBe("500 B");
    expect(formatFileSize(2048)).toBe("2 KB");
    expect(formatFileSize(2 * 1024 * 1024)).toBe("2.0 MB");
  });
});

describe("buildBriefFromDocument", () => {
  const baseDoc: Document = {
    id: "doc-test",
    userId: null,
    name: "Full Stack Engineering Roadmap.pdf",
    mime: "application/pdf",
    sizeBytes: 500_000,
    status: "ready",
    pageCount: 10,
    isDemo: false,
    summaryStatus: "ready",
    createdAt: new Date().toISOString(),
  };

  it("builds a structured brief from document metadata", () => {
    const brief = buildBriefFromDocument(baseDoc);
    expect(brief.title).toBe("Full Stack Engineering Roadmap");
    expect(brief.keyPoints.length).toBeGreaterThan(0);
    expect(brief.keyEntities).toContain("pgvector");
    expect(brief.pageCount).toBe(10);
  });

  it("uses explicit DocumentSummary when provided", () => {
    const brief = buildBriefFromDocument(baseDoc, {
      overview: "Contexta uses PostgreSQL and Redis for fast retrieval.",
      keyPoints: ["Hybrid search via pgvector"],
      sections: [{ title: "Intro", pageStart: 1, pageEnd: 2, summary: "Overview" }],
    });
    expect(brief.summary).toContain("PostgreSQL");
    expect(brief.keyPoints).toEqual(["Hybrid search via pgvector"]);
    expect(brief.sections?.length).toBe(1);
  });
});

describe("getMockReply", () => {
  it("returns grounded mock reply with sources", () => {
    const res = getMockReply("What is the vacation carryover policy?");
    expect(res.content).toContain("5 unused vacation days");
    expect(res.sources.length).toBeGreaterThan(0);
  });

  it("answers deployment questions specifically for the roadmap", () => {
    const res = getMockReply("What is the tech for deployment?");
    expect(res.content).toContain("Vercel");
    expect(res.content).toContain("Render");
    expect(res.sources.length).toBeGreaterThan(0);
  });

  it("retrieves matching local chunks by keyword", () => {
    const chunks = chunkTextLocally(
      "Project Alpha uses Kubernetes and Terraform for staging.\n\nProject Beta uses SQLite for local caching.",
      80,
    );
    const hits = searchLocalChunks(chunks, "What does Project Alpha use for staging?");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].content).toContain("Kubernetes");
  });
});
