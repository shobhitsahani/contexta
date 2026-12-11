"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Check,
  Copy,
  Edit3,
  Plus,
  ScrollText,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  SKILL_CATEGORIES,
  type SavedSkill,
  type SkillCategory,
  dispatchInsertPrompt,
  extractPromptVariables,
  useSavedSkills,
} from "@/lib/prompts-skills";
import {
  PromptVariableDialog,
  SkillEditorDialog,
} from "@/components/dialogs/prompt-skill-dialogs";

export default function SkillsPage() {
  const router = useRouter();
  const { skills, setSkills } = useSavedSkills();

  const [search, setSearch] = React.useState("");
  const [activeCategory, setActiveCategory] = React.useState<"All" | SkillCategory>("All");
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editingSkill, setEditingSkill] = React.useState<SavedSkill | null>(null);
  const [pendingVarTemplate, setPendingVarTemplate] = React.useState<{
    title: string;
    prompt: string;
  } | null>(null);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return skills.filter((s) => {
      if (activeCategory !== "All" && s.category !== activeCategory) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.command.toLowerCase().includes(q) ||
        s.prompt.toLowerCase().includes(q)
      );
    });
  }, [skills, search, activeCategory]);

  const handleSave = (entry: SavedSkill, isEdit: boolean) => {
    setSkills((prev) =>
      isEdit ? prev.map((s) => (s.id === entry.id ? entry : s)) : [entry, ...prev],
    );
    toast.success(isEdit ? "Skill updated" : "Skill saved");
  };

  const handleDelete = (id: string) => {
    setSkills((prev) => prev.filter((s) => s.id !== id));
    toast.success("Skill removed");
  };

  const handleCopy = (skill: SavedSkill) => {
    void navigator.clipboard.writeText(skill.prompt);
    setCopiedId(skill.id);
    toast.success("Prompt copied");
    setTimeout(() => setCopiedId((curr) => (curr === skill.id ? null : curr)), 1800);
  };

  const handleUseInChat = (skill: SavedSkill) => {
    if (extractPromptVariables(skill.prompt).length > 0) {
      setPendingVarTemplate({ title: skill.name, prompt: skill.prompt });
      return;
    }
    dispatchInsertPrompt(skill.prompt, () => router.push("/dashboard"));
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]">
              <ScrollText className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-[20px] font-semibold tracking-tight text-[var(--text)]">
                Saved Skills
              </h1>
              <p className="text-[13px] text-[var(--text-muted)]">
                Reusable agent skills and document workflows.
              </p>
            </div>
          </div>

          <Button
            onClick={() => {
              setEditingSkill(null);
              setDialogOpen(true);
            }}
            className="gap-1.5 self-start sm:self-auto"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Create skill</span>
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
              placeholder="Search skills or /commands..."
              aria-label="Search skills"
              className="h-9 bg-[var(--surface)] pl-9 text-[13.5px]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {SKILL_CATEGORIES.map((cat) => (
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
            <ScrollText className="mb-3 h-6 w-6 text-[var(--text-muted)]" aria-hidden="true" />
            <p className="text-[14px] font-medium text-[var(--text)]">No matching skills</p>
            <p className="mt-1 text-[12.5px] text-[var(--text-muted)]">
              Create your first skill to quickly trigger document workflows.
            </p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setEditingSkill(null);
                setDialogOpen(true);
              }}
              className="mt-4"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Create skill
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filtered.map((skill) => (
              <div
                key={skill.id}
                className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 transition-colors duration-150 hover:border-[var(--text-muted)]/50"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h2 className="truncate text-[14.5px] font-semibold text-[var(--text)]">
                          {skill.name}
                        </h2>
                        <code className="rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">
                          {skill.command}
                        </code>
                      </div>
                      <span className="mt-1 inline-block text-[11px] font-medium text-[var(--text-muted)]">
                        {skill.category}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSkill(skill);
                          setDialogOpen(true);
                        }}
                        aria-label={`Edit ${skill.name}`}
                        title="Edit skill"
                        className="ring-focus rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(skill.id)}
                        aria-label={`Delete ${skill.name}`}
                        title="Delete skill"
                        className="ring-focus rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger-text)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <p className="mt-3 line-clamp-3 text-[13px] leading-relaxed text-[var(--text-muted)]">
                    {skill.prompt}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[var(--border)]/70 pt-3">
                  <button
                    type="button"
                    onClick={() => handleCopy(skill)}
                    className="ring-focus inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                  >
                    {copiedId === skill.id ? (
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
                    onClick={() => handleUseInChat(skill)}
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

      <SkillEditorDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        initialSkill={editingSkill}
        onSave={handleSave}
      />

      <PromptVariableDialog
        title={pendingVarTemplate?.title ?? "Fill skill variables"}
        template={pendingVarTemplate?.prompt ?? null}
        onClose={() => setPendingVarTemplate(null)}
        onSubmit={(resolved) =>
          dispatchInsertPrompt(resolved, () => router.push("/dashboard"))
        }
      />
    </div>
  );
}
