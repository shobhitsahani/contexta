"use client";

import * as React from "react";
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
import {
  type PromptCategory,
  type SavedPrompt,
  type SavedSkill,
  type SkillCategory,
  extractPromptVariables,
  normalizeSlashCommand,
  substitutePromptVariables,
} from "@/lib/prompts-skills";

const PROMPT_EDIT_CATEGORIES: PromptCategory[] = [
  "Writing",
  "Code",
  "Research",
  "Summarize",
  "Custom",
];

const SKILL_EDIT_CATEGORIES: SkillCategory[] = [
  "Summarization",
  "Analysis",
  "Extraction",
  "Code & Docs",
  "Custom",
];

interface PromptEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialPrompt?: SavedPrompt | null;
  onSave: (entry: SavedPrompt, isEdit: boolean) => void;
}

export function PromptEditorDialog({
  open,
  onOpenChange,
  initialPrompt,
  onSave,
}: PromptEditorDialogProps) {
  const [title, setTitle] = React.useState("");
  const [command, setCommand] = React.useState("/");
  const [category, setCategory] = React.useState<PromptCategory>("Custom");
  const [oneliner, setOneliner] = React.useState("");
  const [prompt, setPrompt] = React.useState("");

  React.useEffect(() => {
    if (!open) return;
    if (initialPrompt) {
      setTitle(initialPrompt.title);
      setCommand(initialPrompt.command);
      setCategory(initialPrompt.category);
      setOneliner(initialPrompt.oneliner);
      setPrompt(initialPrompt.prompt);
    } else {
      setTitle("");
      setCommand("/");
      setCategory("Custom");
      setOneliner("");
      setPrompt("");
    }
  }, [open, initialPrompt]);

  const detectedVars = React.useMemo(() => extractPromptVariables(prompt), [prompt]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedPrompt = prompt.trim();
    if (!trimmedTitle || !trimmedPrompt) {
      toast.error("Prompt title and body are required.");
      return;
    }

    const entry: SavedPrompt = {
      id: initialPrompt?.id ?? `prompt-${Date.now()}`,
      title: trimmedTitle,
      command: normalizeSlashCommand(command, trimmedTitle),
      category,
      oneliner: oneliner.trim() || "Saved prompt template.",
      prompt: trimmedPrompt,
      updatedAt: new Date().toISOString(),
    };
    onSave(entry, Boolean(initialPrompt));
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{initialPrompt ? "Edit prompt" : "Save prompt"}</DialogTitle>
          <DialogDescription>
            Save reusable templates with {"{{variables}}"} and a /command shortcut.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="prompt-editor-title"
                className="mb-1.5 block text-[12.5px] font-medium text-[var(--text)]"
              >
                Title
              </label>
              <Input
                id="prompt-editor-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Compare Clauses"
                required
              />
            </div>

            <div>
              <label
                htmlFor="prompt-editor-command"
                className="mb-1.5 block text-[12.5px] font-medium text-[var(--text)]"
              >
                Slash command
              </label>
              <Input
                id="prompt-editor-command"
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                placeholder="/compare"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="prompt-editor-category"
                className="mb-1.5 block text-[12.5px] font-medium text-[var(--text)]"
              >
                Category
              </label>
              <select
                id="prompt-editor-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as PromptCategory)}
                className="h-11 w-full rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] text-[var(--text)] outline-none focus:border-[var(--accent)]"
              >
                {PROMPT_EDIT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="prompt-editor-oneliner"
                className="mb-1.5 block text-[12.5px] font-medium text-[var(--text)]"
              >
                Description
              </label>
              <Input
                id="prompt-editor-oneliner"
                value={oneliner}
                onChange={(e) => setOneliner(e.target.value)}
                placeholder="Short one-line summary"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="prompt-editor-body"
              className="mb-1.5 block text-[12.5px] font-medium text-[var(--text)]"
            >
              Prompt template
            </label>
            <textarea
              id="prompt-editor-body"
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Write your prompt... wrap inputs in {{variable_name}}."
              required
              className="w-full rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-3 text-[14px] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
            />
            {detectedVars.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px] text-[var(--text-muted)]">
                <span>Variables:</span>
                {detectedVars.map((v) => (
                  <code
                    key={v}
                    className="rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 text-[var(--accent-text)]"
                  >
                    {`{{${v}}}`}
                  </code>
                ))}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Save prompt</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface SkillEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialSkill?: SavedSkill | null;
  onSave: (entry: SavedSkill, isEdit: boolean) => void;
}

export function SkillEditorDialog({
  open,
  onOpenChange,
  initialSkill,
  onSave,
}: SkillEditorDialogProps) {
  const [name, setName] = React.useState("");
  const [command, setCommand] = React.useState("/");
  const [category, setCategory] = React.useState<SkillCategory>("Custom");
  const [prompt, setPrompt] = React.useState("");

  React.useEffect(() => {
    if (!open) return;
    if (initialSkill) {
      setName(initialSkill.name);
      setCommand(initialSkill.command);
      setCategory(initialSkill.category);
      setPrompt(initialSkill.prompt);
    } else {
      setName("");
      setCommand("/");
      setCategory("Custom");
      setPrompt("");
    }
  }, [open, initialSkill]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedPrompt = prompt.trim();
    if (!trimmedName || !trimmedPrompt) {
      toast.error("Skill name and instructions are required.");
      return;
    }

    const entry: SavedSkill = {
      id: initialSkill?.id ?? `skill-${Date.now()}`,
      name: trimmedName,
      command: normalizeSlashCommand(command, trimmedName),
      category,
      prompt: trimmedPrompt,
      updatedAt: new Date().toISOString(),
    };
    onSave(entry, Boolean(initialSkill));
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{initialSkill ? "Edit skill" : "Create skill"}</DialogTitle>
          <DialogDescription>
            Save a reusable skill workflow and invoke it via /command in any chat.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="skill-editor-name"
                className="mb-1.5 block text-[12.5px] font-medium text-[var(--text)]"
              >
                Skill name
              </label>
              <Input
                id="skill-editor-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Clause Comparison"
                required
              />
            </div>

            <div>
              <label
                htmlFor="skill-editor-command"
                className="mb-1.5 block text-[12.5px] font-medium text-[var(--text)]"
              >
                Slash command
              </label>
              <Input
                id="skill-editor-command"
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                placeholder="/compare"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="skill-editor-category"
              className="mb-1.5 block text-[12.5px] font-medium text-[var(--text)]"
            >
              Category
            </label>
            <select
              id="skill-editor-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as SkillCategory)}
              className="h-11 w-full rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] text-[var(--text)] outline-none focus:border-[var(--accent)]"
            >
              {SKILL_EDIT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="skill-editor-prompt"
              className="mb-1.5 block text-[12.5px] font-medium text-[var(--text)]"
            >
              Skill instructions
            </label>
            <textarea
              id="skill-editor-prompt"
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Write instructions this skill applies to your documents..."
              required
              className="w-full rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-3 text-[14px] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">{initialSkill ? "Save changes" : "Save skill"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface PromptVariableDialogProps {
  title: string;
  template: string | null;
  onClose: () => void;
  onSubmit: (resolvedPrompt: string) => void;
}

export function PromptVariableDialog({
  title,
  template,
  onClose,
  onSubmit,
}: PromptVariableDialogProps) {
  const vars = React.useMemo(
    () => (template ? extractPromptVariables(template) : []),
    [template],
  );
  const [values, setValues] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    setValues({});
  }, [template]);

  const resolved = template ? substitutePromptVariables(template, values) : "";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!template) return;
    onSubmit(resolved);
    onClose();
  };

  return (
    <Dialog open={Boolean(template)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Fill template variables before inserting into the chat composer.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {vars.map((varName, index) => (
            <div key={varName}>
              <label
                htmlFor={`prompt-var-${varName}`}
                className="mb-1 block text-[12.5px] font-medium text-[var(--text)]"
              >
                {varName}
              </label>
              <Input
                id={`prompt-var-${varName}`}
                autoFocus={index === 0}
                value={values[varName] ?? ""}
                onChange={(e) =>
                  setValues((prev) => ({ ...prev, [varName]: e.target.value }))
                }
                placeholder={`Enter ${varName}`}
              />
            </div>
          ))}

          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-[12px] leading-relaxed text-[var(--text-muted)]">
            {resolved}
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Insert into chat</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
