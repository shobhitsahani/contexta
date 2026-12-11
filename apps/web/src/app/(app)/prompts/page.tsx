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
import { cn } from "@/lib/utils";
import {
  PROMPT_CATEGORIES,
  type PromptCategory,
  type SavedPrompt,
  dispatchInsertPrompt,
  extractPromptVariables,
  useSavedPrompts,
} from "@/lib/prompts-skills";
import {
  PromptEditorDialog,
  PromptVariableDialog,
} from "@/components/dialogs/prompt-skill-dialogs";

export default function PromptsPage() {
  const router = useRouter();
  const { prompts, setPrompts } = useSavedPrompts();

  const [search, setSearch] = React.useState("");
  const [activeCategory, setActiveCategory] = React.useState<"All" | PromptCategory>("All");
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editingPrompt, setEditingPrompt] = React.useState<SavedPrompt | null>(null);
  const [pendingVarTemplate, setPendingVarTemplate] = React.useState<{
    title: string;
    prompt: string;
  } | null>(null);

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

  const handleSave = (entry: SavedPrompt, isEdit: boolean) => {
    setPrompts((prev) =>
      isEdit ? prev.map((p) => (p.id === entry.id ? entry : p)) : [entry, ...prev],
    );
    toast.success(isEdit ? "Prompt updated" : "Prompt saved");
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
    if (extractPromptVariables(item.prompt).length > 0) {
      setPendingVarTemplate({ title: item.title, prompt: item.prompt });
      return;
    }
    dispatchInsertPrompt(item.prompt, () => router.push("/dashboard"));
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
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

          <Button
            onClick={() => {
              setEditingPrompt(null);
              setDialogOpen(true);
            }}
            className="gap-1.5 self-start sm:self-auto"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Save prompt</span>
          </Button>
        </div>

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
            {PROMPT_CATEGORIES.map((cat) => (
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

        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)]/50 px-6 py-14 text-center">
            <NotebookPen className="mb-3 h-6 w-6 text-[var(--text-muted)]" aria-hidden="true" />
            <p className="text-[14px] font-medium text-[var(--text)]">No saved prompts found</p>
            <p className="mt-1 text-[12.5px] text-[var(--text-muted)]">
              Save your own prompt template to reuse across document chats.
            </p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setEditingPrompt(null);
                setDialogOpen(true);
              }}
              className="mt-4"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Save prompt
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filtered.map((item) => {
              const vars = extractPromptVariables(item.prompt);
              return (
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
                          {vars.length > 0 && (
                            <span className="rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10.5px] text-[var(--accent-text)]">
                              {vars.length} var{vars.length === 1 ? "" : "s"}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-[12px] text-[var(--text-muted)]">
                          {item.category} · {item.oneliner}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPrompt(item);
                            setDialogOpen(true);
                          }}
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
              );
            })}
          </div>
        )}
      </div>

      <PromptEditorDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        initialPrompt={editingPrompt}
        onSave={handleSave}
      />

      <PromptVariableDialog
        title={pendingVarTemplate?.title ?? "Fill prompt variables"}
        template={pendingVarTemplate?.prompt ?? null}
        onClose={() => setPendingVarTemplate(null)}
        onSubmit={(resolved) =>
          dispatchInsertPrompt(resolved, () => router.push("/dashboard"))
        }
      />
    </div>
  );
}
