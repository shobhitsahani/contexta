"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Check,
  Copy,
  Edit3,
  NotebookPen,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type PromptCategory = "Writing" | "Code" | "Research" | "Summarize" | "Custom";

interface SavedPrompt {
  id: string;
  title: string;
  command: string;
  category: PromptCategory;
  oneliner: string;
  prompt: string;
  updatedAt: string;
}

const STORAGE_KEY = "contexta_saved_prompts";
const PENDING_PROMPT_KEY = "contexta_pending_prompt";

const CATEGORIES: Array<"All" | PromptCategory> = [
  "All",
  "Writing",
  "Code",
  "Research",
  "Summarize",
  "Custom",
];

const DEFAULT_PROMPTS: SavedPrompt[] = [
  {
    id: "prompt-compare",
    title: "Compare Sections",
    command: "/compare",
    category: "Research",
    oneliner: "Side-by-side comparison across two topics or documents.",
    prompt:
      "Compare {{topic_a}} and {{topic_b}} using only the attached documents. Present key differences in a concise markdown table.",
    updatedAt: new Date().toISOString(),
  },
  {
    id: "prompt-actions",
    title: "Action Items & Owners",
    command: "/actions",
    category: "Summarize",
    oneliner: "Extract deliverables, owners, and deadlines.",
    prompt:
      "List every action item, owner, and deadline mentioned in the attached documents. Flag any item missing an owner or due date.",
    updatedAt: new Date().toISOString(),
  },
  {
    id: "prompt-eli5",
    title: "Plain-English Explainer",
    command: "/explain",
    category: "Writing",
    oneliner: "Turn dense technical or legal text into clear prose.",
    prompt:
      "Explain {{section_or_concept}} from the document in plain, everyday English without jargon.",
    updatedAt: new Date().toISOString(),
  },
  {
    id: "prompt-codereview",
    title: "API & Schema Check",
    command: "/apicheck",
    category: "Code",
    oneliner: "Verify endpoints, payloads, and edge cases in docs.",
    prompt:
      "List all API endpoints, request/response schemas, and error codes defined in this document and note any missing validation rules.",
    updatedAt: new Date().toISOString(),
  },
];

export default function PromptsPage() {
  const router = useRouter();
  const [prompts, setPrompts] = React.useState<SavedPrompt[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {
        // ignore storage errors
      }
    }
    return DEFAULT_PROMPTS;
  });

  React.useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prompts));
    } catch {
      // ignore storage errors
    }
  }, [prompts]);

  const [search, setSearch] = React.useState("");
  const [activeCategory, setActiveCategory] = React.useState<"All" | PromptCategory>("All");
  const [copiedId, setCopiedId] = React.useState<string | null>(null);

  // Create / Edit dialog state
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [formTitle, setFormTitle] = React.useState("");
  const [formCommand, setFormCommand] = React.useState("");
  const [formCategory, setFormCategory] = React.useState<PromptCategory>("Custom");
  const [formOneliner, setFormOneliner] = React.useState("");
  const [formPrompt, setFormPrompt] = React.useState("");

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return prompts.filter((p) => {
      if (activeCategory !== "All" && p.category !== activeCategory) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.command.toLowerCase().includes(q) ||
        p.oneliner.toLowerCase().includes(q) ||
        p.prompt.toLowerCase().includes(q)
      );
    });
  }, [prompts, search, activeCategory]);

  const openCreate = () => {
    setEditingId(null);
    setFormTitle("");
    setFormCommand("/");
    setFormCategory("Custom");
    setFormOneliner("");
    setFormPrompt("");
    setDialogOpen(true);
  };

  const openEdit = (item: SavedPrompt) => {
    setEditingId(item.id);
    setFormTitle(item.title);
    setFormCommand(item.command);
    setFormCategory(item.category);
    setFormOneliner(item.oneliner);
    setFormPrompt(item.prompt);
    setDialogOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const title = formTitle.trim();
    const prompt = formPrompt.trim();
    if (!title || !prompt) {
      toast.error("Prompt title and body are required.");
      return;
    }
    const rawCmd = formCommand.trim().replace(/\s+/g, "-").toLowerCase();
    const command = rawCmd
      ? rawCmd.startsWith("/")
        ? rawCmd
        : `/${rawCmd}`
      : `/${title.toLowerCase().replace(/\s+/g, "-")}`;
    const oneliner = formOneliner.trim() || "Saved prompt template.";
    const now = new Date().toISOString();

    if (editingId) {
      setPrompts((prev) =>
        prev.map((p) =>
          p.id === editingId
            ? { ...p, title, command, category: formCategory, oneliner, prompt, updatedAt: now }
            : p,
        ),
      );
      toast.success("Prompt updated");
    } else {
      const next: SavedPrompt = {
        id: `prompt-${Date.now()}`,
        title,
        command,
        category: formCategory,
        oneliner,
        prompt,
        updatedAt: now,
      };
      setPrompts((prev) => [next, ...prev]);
      toast.success("Prompt saved");
    }
    setDialogOpen(false);
  };

  const handleDelete = (id: string) => {
    setPrompts((prev) => prev.filter((p) => p.id !== id));
    toast.success("Prompt deleted");
  };

  const handleCopy = (item: SavedPrompt) => {
    void navigator.clipboard.writeText(item.prompt);
    setCopiedId(item.id);
    toast.success("Prompt copied");
    setTimeout(() => setCopiedId((curr) => (curr === item.id ? null : curr)), 1800);
  };

  const handleUseInChat = (item: SavedPrompt) => {
    try {
      localStorage.setItem(PENDING_PROMPT_KEY, item.prompt);
    } catch {
      // ignore storage errors
    }
    router.push("/dashboard");
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]">
              <NotebookPen className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-[20px] font-semibold tracking-tight text-[var(--text)]">
                Prompts
              </h1>
              <p className="text-[13px] text-[var(--text-muted)]">
                Save and reuse prompt templates with {"{{variables}}"} and /commands.
              </p>
            </div>
          </div>

          <Button onClick={openCreate} className="gap-1.5 self-start sm:self-auto">
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Create prompt</span>
          </Button>
        </div>

        {/* Search + Category Pills */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter prompts or /commands..."
              aria-label="Filter prompts"
              className="h-9 bg-[var(--surface)] pl-9 text-[13.5px]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={cn(
                  "ring-focus rounded-full border px-3 py-1 text-[12px] font-medium transition-colors duration-150",
                  activeCategory === cat
                    ? "border-[var(--text)] bg-[var(--text)] text-[var(--bg)]"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]",
                )}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Prompts Grid */}
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)]/50 px-6 py-14 text-center">
            <NotebookPen className="mb-3 h-6 w-6 text-[var(--text-muted)]" aria-hidden="true" />
            <p className="text-[14px] font-medium text-[var(--text)]">No saved prompts found</p>
            <p className="mt-1 text-[12.5px] text-[var(--text-muted)]">
              Create your own prompt template to reuse across document chats.
            </p>
            <Button variant="secondary" size="sm" onClick={openCreate} className="mt-4">
              <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              New prompt
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filtered.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 transition-colors duration-150 hover:border-[var(--text-muted)]/50"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h2 className="truncate text-[14.5px] font-semibold text-[var(--text)]">
                          {item.title}
                        </h2>
                        <code className="rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">
                          {item.command}
                        </code>
                      </div>
                      <p className="mt-0.5 truncate text-[12px] text-[var(--text-muted)]">
                        {item.category} · {item.oneliner}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        aria-label={`Edit ${item.title}`}
                        title="Edit prompt"
                        className="ring-focus rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        aria-label={`Delete ${item.title}`}
                        title="Delete prompt"
                        className="ring-focus rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger-text)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <p className="mt-3 line-clamp-3 rounded-lg border border-[var(--border)]/60 bg-[var(--bg)]/50 p-2.5 text-[12.5px] leading-relaxed text-[var(--text-muted)]">
                    {item.prompt}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[var(--border)]/70 pt-3">
                  <button
                    type="button"
                    onClick={() => handleCopy(item)}
                    className="ring-focus inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                  >
                    {copiedId === item.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleUseInChat(item)}
                    className="ring-focus inline-flex items-center gap-1 rounded-full bg-[var(--text)] px-3 py-1 text-[12px] font-medium text-[var(--bg)] transition-opacity hover:opacity-90"
                  >
                    <span>Use in chat</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit prompt" : "Create prompt"}</DialogTitle>
            <DialogDescription>
              Save a reusable prompt template. Use {"{{variable}}"} placeholders for quick edits.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="prompt-title" className="text-[12.5px] font-medium text-[var(--text)]">
                  Title
                </label>
                <Input
                  id="prompt-title"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. Compare Sections"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="prompt-command" className="text-[12.5px] font-medium text-[var(--text)]">
                  Command
                </label>
                <Input
                  id="prompt-command"
                  value={formCommand}
                  onChange={(e) => setFormCommand(e.target.value)}
                  placeholder="/compare"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="prompt-category" className="text-[12.5px] font-medium text-[var(--text)]">
                  Category
                </label>
                <select
                  id="prompt-category"
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value as PromptCategory)}
                  className="flex h-10 w-full rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13.5px] text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                >
                  {CATEGORIES.filter((c) => c !== "All").map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="prompt-oneliner" className="text-[12.5px] font-medium text-[var(--text)]">
                  Short description
                </label>
                <Input
                  id="prompt-oneliner"
                  value={formOneliner}
                  onChange={(e) => setFormOneliner(e.target.value)}
                  placeholder="What this prompt does"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="prompt-body" className="text-[12.5px] font-medium text-[var(--text)]">
                Prompt text
              </label>
              <textarea
                id="prompt-body"
                rows={4}
                value={formPrompt}
                onChange={(e) => setFormPrompt(e.target.value)}
                placeholder="Write your prompt template... Use {{topic}} for variables."
                required
                className="w-full rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-3 text-[13.5px] text-[var(--text)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">{editingId ? "Save changes" : "Save prompt"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
