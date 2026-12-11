"use client";

import * as React from "react";

export type PromptCategory = "Writing" | "Code" | "Research" | "Summarize" | "Custom";
export type SkillCategory =
  | "Summarization"
  | "Analysis"
  | "Extraction"
  | "Code & Docs"
  | "Custom";

export interface SavedPrompt {
  id: string;
  title: string;
  command: string;
  category: PromptCategory;
  oneliner: string;
  prompt: string;
  updatedAt: string;
}

export interface SavedSkill {
  id: string;
  name: string;
  command: string;
  category: SkillCategory;
  prompt: string;
  updatedAt: string;
}

export const PROMPTS_STORAGE_KEY = "contexta_saved_prompts";
export const SKILLS_STORAGE_KEY = "contexta_saved_skills";
export const PENDING_PROMPT_KEY = "contexta_pending_prompt";

export const PROMPTS_CHANGED_EVENT = "contexta:prompts-changed";
export const SKILLS_CHANGED_EVENT = "contexta:skills-changed";
export const INSERT_PROMPT_EVENT = "contexta:insert-prompt";

export const PROMPT_CATEGORIES: Array<"All" | PromptCategory> = [
  "All",
  "Writing",
  "Code",
  "Research",
  "Summarize",
  "Custom",
];

export const SKILL_CATEGORIES: Array<"All" | SkillCategory> = [
  "All",
  "Summarization",
  "Analysis",
  "Extraction",
  "Code & Docs",
  "Custom",
];

export const DEFAULT_PROMPTS: SavedPrompt[] = [
  {
    id: "prompt-compare",
    title: "Compare Sections",
    command: "/compare",
    category: "Research",
    oneliner: "Side-by-side comparison across two topics or documents.",
    prompt:
      "Compare {{topic_a}} and {{topic_b}} using only the attached documents. Present key differences in a concise markdown table.",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "prompt-actions",
    title: "Action Items & Owners",
    command: "/actions",
    category: "Summarize",
    oneliner: "Extract deliverables, owners, and deadlines.",
    prompt:
      "List every action item, owner, and deadline mentioned in the attached documents. Flag any item missing an owner or due date.",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "prompt-eli5",
    title: "Plain-English Explainer",
    command: "/explain",
    category: "Writing",
    oneliner: "Turn dense technical or legal text into clear prose.",
    prompt:
      "Explain {{section_or_concept}} from the document in plain, everyday English without jargon.",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "prompt-codereview",
    title: "API & Schema Check",
    command: "/apicheck",
    category: "Code",
    oneliner: "Verify endpoints, payloads, and edge cases in docs.",
    prompt:
      "List all API endpoints, request/response schemas, and error codes defined in this document and note any missing validation rules.",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

export const DEFAULT_SKILLS: SavedSkill[] = [
  {
    id: "skill-brief",
    name: "Executive Brief",
    command: "/brief",
    category: "Summarization",
    prompt:
      "Summarize the attached document in 5 concise bullet points covering core objective, key decisions, constraints, metrics, and open risks.",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "skill-entities",
    name: "Key Entities & Terms",
    command: "/entities",
    category: "Extraction",
    prompt:
      "Extract all named people, organizations, dates, deadlines, monetary figures, and technical terms from the document in a structured table.",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "skill-audit",
    name: "Risk & Gap Audit",
    command: "/audit",
    category: "Analysis",
    prompt:
      "Identify ambiguities, contradictions, missing requirements, and security or compliance risks in the attached documents.",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "skill-arch",
    name: "Technical Spec Breakdown",
    command: "/spec",
    category: "Code & Docs",
    prompt:
      "Break down the system architecture, APIs, data models, and external dependencies described in this document.",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

/** Extract unique `{{variable}}` names from a LibreChat-style prompt template. */
export function extractPromptVariables(template: string): string[] {
  const vars: string[] = [];
  const seen = new Set<string>();
  const regex = /\{\{\s*([a-zA-Z0-9_.\- ]+?)\s*\}\}/g;
  let match: RegExpExecArray | null = regex.exec(template);
  while (match) {
    const name = match[1]!.trim();
    if (name && !seen.has(name)) {
      seen.add(name);
      vars.push(name);
    }
    match = regex.exec(template);
  }
  return vars;
}

/** Substitute `{{variable}}` placeholders with user-provided values. */
export function substitutePromptVariables(
  template: string,
  values: Record<string, string>,
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_.\- ]+?)\s*\}\}/g, (full, rawName: string) => {
    const name = rawName.trim();
    const val = values[name]?.trim();
    return val ? val : full;
  });
}

export function normalizeSlashCommand(raw: string, fallbackName: string): string {
  const cleaned = raw.trim().replace(/\s+/g, "-").toLowerCase();
  if (cleaned && cleaned !== "/") {
    return cleaned.startsWith("/") ? cleaned : `/${cleaned}`;
  }
  const slug = fallbackName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `/${slug || "prompt"}`;
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

export function readStoredPrompts(): SavedPrompt[] {
  if (typeof window === "undefined") return DEFAULT_PROMPTS;
  try {
    const raw = localStorage.getItem(PROMPTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return dedupeById(parsed as SavedPrompt[]);
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_PROMPTS;
}

export function writeStoredPrompts(prompts: SavedPrompt[]): void {
  if (typeof window === "undefined") return;
  try {
    const clean = dedupeById(prompts);
    localStorage.setItem(PROMPTS_STORAGE_KEY, JSON.stringify(clean));
    window.dispatchEvent(new CustomEvent(PROMPTS_CHANGED_EVENT));
  } catch {
    // ignore storage errors
  }
}

export function readStoredSkills(): SavedSkill[] {
  if (typeof window === "undefined") return DEFAULT_SKILLS;
  try {
    const raw = localStorage.getItem(SKILLS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return dedupeById(parsed as SavedSkill[]);
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_SKILLS;
}

export function writeStoredSkills(skills: SavedSkill[]): void {
  if (typeof window === "undefined") return;
  try {
    const clean = dedupeById(skills);
    localStorage.setItem(SKILLS_STORAGE_KEY, JSON.stringify(clean));
    window.dispatchEvent(new CustomEvent(SKILLS_CHANGED_EVENT));
  } catch {
    // ignore storage errors
  }
}

export function dispatchInsertPrompt(text: string, navigateToChat?: () => void): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PENDING_PROMPT_KEY, text);
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent(INSERT_PROMPT_EVENT, { detail: { text } }));
  navigateToChat?.();
}

export function useSavedPrompts() {
  const [prompts, setPromptsState] = React.useState<SavedPrompt[]>(readStoredPrompts);

  React.useEffect(() => {
    const sync = () => setPromptsState(readStoredPrompts());
    window.addEventListener(PROMPTS_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(PROMPTS_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const setPrompts = React.useCallback(
    (updater: SavedPrompt[] | ((prev: SavedPrompt[]) => SavedPrompt[])) => {
      const current = readStoredPrompts();
      const next = dedupeById(typeof updater === "function" ? updater(current) : updater);
      setPromptsState(next);
      writeStoredPrompts(next);
    },
    [],
  );

  return { prompts, setPrompts };
}

export function useSavedSkills() {
  const [skills, setSkillsState] = React.useState<SavedSkill[]>(readStoredSkills);

  React.useEffect(() => {
    const sync = () => setSkillsState(readStoredSkills());
    window.addEventListener(SKILLS_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SKILLS_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const setSkills = React.useCallback(
    (updater: SavedSkill[] | ((prev: SavedSkill[]) => SavedSkill[])) => {
      const current = readStoredSkills();
      const next = dedupeById(typeof updater === "function" ? updater(current) : updater);
      setSkillsState(next);
      writeStoredSkills(next);
    },
    [],
  );

  return { skills, setSkills };
}
