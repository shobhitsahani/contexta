/** UI formatting helpers with no product limits hard-coded. */

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatPageCount(doc: {
  pageCount?: number | null;
  mime?: string | null;
  name?: string | null;
}): string {
  const pages = doc.pageCount;
  const name = (doc.name ?? "").toLowerCase();
  const approximate = name.endsWith(".docx") || name.endsWith(".txt") || doc.mime === "text/plain";
  if (!pages || pages <= 0) return approximate ? "~1 page" : "— pages";
  return approximate ? `~${pages} ${pages === 1 ? "page" : "pages"}` : `${pages} ${pages === 1 ? "page" : "pages"}`;
}

export type ChatDateGroup = "Pinned" | "Today" | "Yesterday" | "Previous 7 days" | "Older";

export function chatDateGroup(iso: string, now = new Date()): ChatDateGroup {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Older";

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = 24 * 60 * 60 * 1000;
  const time = date.getTime();

  if (time >= startOfToday) return "Today";
  if (time >= startOfToday - day) return "Yesterday";
  if (time >= startOfToday - 7 * day) return "Previous 7 days";
  return "Older";
}

export function initialsOf(name?: string | null, email?: string | null): string {
  const source = (name ?? "").trim();
  if (source) {
    const parts = source.split(/\s+/).slice(0, 2);
    return parts.map((part) => part[0]?.toUpperCase() ?? "").join("") || "C";
  }
  const first = (email ?? "").trim()[0];
  return first ? first.toUpperCase() : "C";
}

export function truncateMiddle(value: string, max = 42): string {
  if (value.length <= max) return value;
  const head = Math.ceil((max - 1) / 2);
  const tail = Math.floor((max - 1) / 2);
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function minutesAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const diff = Math.max(0, Date.now() - then);
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
