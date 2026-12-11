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
  Sparkles,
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

type SkillCategory = "Summarization" | "Analysis" | "Extraction" | "Code & Docs" | "Custom";

interface SavedSkill {
  id: string;
  name: string;
  command: string;
  category: SkillCategory;
  prompt: string;
  updatedAt: string;
}

const STORAGE_KEY = "contexta_saved_skills";
const PENDING_PROMPT_KEY = "contexta_pending_prompt";

const CATEGORIES: Array<"All" | SkillCategory> = [
  "All",
  "Summarization",
  "Analysis",
  "Extraction",
  "Code & Docs",
  "Custom",
];

const DEFAULT_SKILLS: SavedSkill[] = [
  {
    id: "skill-brief",
    name: "Executive Brief",
    command: "/brief",
    category: "Summarization",
    prompt:
      "Summarize the attached document in 5 concise bullet points covering core objective, key decisions, constraints, metrics, and open risks.",
    updatedAt: new Date().toISOString(),
  },
  {
    id: "skill-entities",
    name: "Key Entities & Terms",
    command: "/entities",
    category: "Extraction",
    prompt:
      "Extract all named people, organizations, dates, deadlines, monetary figures, and technical terms from the document in a structured table.",
    updatedAt: new Date().toISOString(),
  },
  {
    id: "skill-audit",
    name: "Risk & Gap Audit",
    command: "/audit",
    category: "Analysis",
    prompt:
      "Identify ambiguities, contradictions, missing requirements, and security or compliance risks in the attached documents.",
    updatedAt: new Date().toISOString(),
  },
  {
    id: "skill-arch",
    name: "Technical Spec Breakdown",
    command: "/spec",
    category: "Code & Docs",
    prompt:
      "Break down the system architecture, APIs, data models, and external dependencies described in this document.",
    updatedAt: new Date().toISOString(),
  },
];

export default function SkillsPage() {
  const router = useRouter();
  const [skills, setSkills] = React.useState<SavedSkill[]>(() => {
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
    return DEFAULT_SKILLS;
  });

  React.useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(skills));
    } catch {
      // ignore storage errors
    }
  }, [skills]);

  const [search, setSearch] = React.useState("");
  const [activeCategory, setActiveCategory] = React.useState<"All" | SkillCategory>("All");
  const [copiedId, setCopiedId] = React.useState<string | null>(null);

  // Create / Edit modal state
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [formName, setFormName] = React.useState("");
  const [formCommand, setFormCommand] = React.useState("");
  const [formCategory, setFormCategory] = React.useState<SkillCategory>("Custom");
  const [formPrompt, setFormPrompt] = React.useState("");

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

  const openCreate = () => {
    setEditingId(null);
    setFormName("");
    setFormCommand("/");
    setFormCategory("Custom");
    setFormPrompt("");
    setDialogOpen(true);
  };

  const openEdit = (skill: SavedSkill) => {
    setEditingId(skill.id);
    setFormName(skill.name);
    setFormCommand(skill.command);
    setFormCategory(skill.category);
    setFormPrompt(skill.prompt);
    setDialogOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const name = formName.trim();
    const prompt = formPrompt.trim();
    if (!name || !prompt) {
      toast.error("Skill name and prompt are required.");
      return;
    }
    const rawCmd = formCommand.trim().replace(/\s+/g, "-").toLowerCase();
    const command = rawCmd ? (rawCmd.startsWith("/") ? rawCmd : `/${rawCmd}`) : `/${name.toLowerCase().replace(/\s+/g, "-")}`;
    const now = new Date().toISOString();

    if (editingId) {
      setSkills((prev) =>
        prev.map((s) =>
          s.id === editingId
            ? { ...s, name, command, category: formCategory, prompt, updatedAt: now }
            : s,
        ),
      );
      toast.success("Skill updated");
    } else {
      const next: SavedSkill = {
        id: `skill-${Date.now()}`,
        name,
        command,
        category: formCategory,
        prompt,
        updatedAt: now,
      };
      setSkills((prev) => [next, ...prev]);
      toast.success("Skill saved");
    }
    setDialogOpen(false);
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
    try {
      localStorage.setItem(PENDING_PROMPT_KEY, skill.prompt);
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

          <Button onClick={openCreate} className="gap-1.5 self-start sm:self-auto">
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Create skill</span>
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
              placeholder="Search skills or /commands..."
              aria-label="Search skills"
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

        {/* Skills Grid */}
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)]/50 px-6 py-14 text-center">
            <Sparkles className="mb-3 h-6 w-6 text-[var(--text-muted)]" aria-hidden="true" />
            <p className="text-[14px] font-medium text-[var(--text)]">No matching skills</p>
            <p className="mt-1 text-[12.5px] text-[var(--text-muted)]">
              Create a reusable skill prompt to run across your uploaded documents.
            </p>
            <Button variant="secondary" size="sm" onClick={openCreate} className="mt-4">
              <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              New skill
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
                        onClick={() => openEdit(skill)}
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

      {/* Create / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit skill" : "Create saved skill"}</DialogTitle>
            <DialogDescription>
              Save reusable instructions to insert into any document chat.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="skill-name" className="text-[12.5px] font-medium text-[var(--text)]">
                  Name
                </label>
                <Input
                  id="skill-name"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. Executive Brief"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="skill-command" className="text-[12.5px] font-medium text-[var(--text)]">
                  Slash command
                </label>
                <Input
                  id="skill-command"
                  value={formCommand}
                  onChange={(e) => setFormCommand(e.target.value)}
                  placeholder="/brief"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="skill-category" className="text-[12.5px] font-medium text-[var(--text)]">
                Category
              </label>
              <select
                id="skill-category"
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value as SkillCategory)}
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
              <label htmlFor="skill-prompt" className="text-[12.5px] font-medium text-[var(--text)]">
                Prompt instructions
              </label>
              <textarea
                id="skill-prompt"
                rows={4}
                value={formPrompt}
                onChange={(e) => setFormPrompt(e.target.value)}
                placeholder="Write instructions the assistant should apply to your documents..."
                required
                className="w-full rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-3 text-[13.5px] text-[var(--text)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">{editingId ? "Save changes" : "Save skill"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
