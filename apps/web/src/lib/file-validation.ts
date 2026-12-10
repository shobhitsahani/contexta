import { LIMITS } from "@contexta/shared";

export const ACCEPTED_EXTENSIONS = ["pdf", "docx", "txt"];
export const MAX_FILE_SIZE_BYTES = LIMITS.MAX_FILE_SIZE_MB * 1024 * 1024;

export function validateDocumentFile(file: { name: string; size: number }): string | null {
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  if (!ACCEPTED_EXTENSIONS.includes(ext)) {
    return `"${file.name}" is not a supported format. Choose a PDF, DOCX, or TXT file.`;
  }
  if (file.size === 0) {
    return `"${file.name}" is empty. Please choose a file with readable text.`;
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    return `"${file.name}" is ${sizeMb} MB, which exceeds the ${LIMITS.MAX_FILE_SIZE_MB} MB limit. Compress or split the document and try again.`;
  }
  return null;
}

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
