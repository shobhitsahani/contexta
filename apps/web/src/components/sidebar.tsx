"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Bookmark,
  BookMarked,
  Brain,
  Check,
  ChevronUp,
  Copy,
  Edit3,
  Folder,
  FolderPlus,
  Globe,
  Keyboard,
  LogOut,
  MessageSquarePlus,
  MessagesSquare,
  MoreHorizontal,
  NotebookPen,
  PanelLeft,
  Pin,
  PinOff,
  Plus,
  ScrollText,
  Search,
  Settings,
  Sparkles,
  SquarePen,
  Trash2,
  X,
} from "lucide-react";
import { useApp } from "@/context/app-context";
import { useUi } from "@/components/ui-context";
import { BookmarksPanel } from "@/components/bookmarks/bookmarks-panel";
import { WebSearchPanel } from "@/components/web-search/web-search-panel";
import { usePreferences } from "@/lib/preferences";
import {
  PROMPT_CATEGORIES,
  type PromptCategory,
  type SavedPrompt,
  type SavedSkill,
  dispatchInsertPrompt,
  extractPromptVariables,
  useSavedPrompts,
  useSavedSkills,
} from "@/lib/prompts-skills";
import {
  PromptEditorDialog,
  PromptVariableDialog,
  SkillEditorDialog,
} from "@/components/dialogs/prompt-skill-dialogs";
import { ThemeToggle } from "@/components/theme-toggle";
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
import { authApi, accountApi } from "@/lib/api";
import { clearContextaStorage } from "@/lib/storage";
import { type AppChat } from "@/lib/types";
import { chatDateGroup, initialsOf } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const GROUP_ORDER = ["Today", "Yesterday", "Previous 7 days", "Older"] as const;

interface ChatRowProps {
  chat: AppChat;
  active: boolean;
  renaming: boolean;
  onSelect: () => void;
  onStartRename: () => void;
  onRename: (title: string) => void;
  onCancelRename: () => void;
  onTogglePin: () => void;
  onDelete: () => void;
}

function ChatRow({
  chat,
  active,
  renaming,
  onSelect,
  onStartRename,
  onRename,
  onCancelRename,
  onTogglePin,
  onDelete,
}: ChatRowProps) {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [value, setValue] = React.useState(chat.title);
  const rowRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    setValue(chat.title);
  }, [chat.title]);

  React.useEffect(() => {
    if (!renaming) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [renaming]);

  React.useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rowRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const commitRename = () => {
    const title = value.trim();
    if (!title) {
      onCancelRename();
      return;
    }
    if (title !== chat.title) onRename(title);
    else onCancelRename();
  };

  return (
    <div ref={rowRef} className="group/row relative">
      {renaming ? (
        <div className="flex items-center gap-1.5 rounded-[8px] bg-[var(--surface-2)] px-1.5 py-1">
          <Input
            ref={inputRef}
            aria-label={`Rename ${chat.title}`}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onBlur={commitRename}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commitRename();
              }
              if (event.key === "Escape") {
                event.preventDefault();
                onCancelRename();
              }
            }}
            className="h-7 min-h-7 border-0 bg-transparent px-1 text-[13.5px] focus-visible:ring-2"
          />
          <button
            type="button"
            aria-label="Save name"
            onMouseDown={(event) => event.preventDefault()}
            onClick={commitRename}
            className="ring-focus inline-flex min-h-[24px] min-w-[24px] items-center justify-center rounded p-1 text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={onSelect}
            data-active={active}
            aria-current={active ? "page" : undefined}
            className={cn(
              "chat-row ring-focus flex w-full items-center gap-2 py-2 pl-3 pr-9 text-left text-[13.5px] text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]",
            )}
          >
            {chat.pinned ? (
              <>
                <span className="sr-only">Pinned: </span>
                <Pin
                  className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </>
            ) : (
              <Sparkles
                className="h-3.5 w-3.5 shrink-0 text-[#60a5fa]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            )}
            <span className="truncate">{chat.title}</span>
          </button>

          <button
            ref={triggerRef}
            type="button"
            aria-label={`Chat options for ${chat.title}`}
            aria-expanded={menuOpen}
            onClick={(event) => {
              event.stopPropagation();
              setMenuOpen((open) => !open);
            }}
            className={cn(
              "ring-focus absolute right-1 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-[var(--text-muted)] opacity-100 transition-opacity duration-150 hover:bg-[var(--surface-2)] hover:text-[var(--text)] lg:opacity-0 lg:group-hover/row:opacity-100 lg:group-focus-within/row:opacity-100",
              menuOpen && "opacity-100",
            )}
          >
            <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div
              aria-label={`Options for ${chat.title}`}
              className="absolute right-0 top-[calc(100%+2px)] z-40 w-40 overflow-hidden rounded-[10px] border border-[var(--border)] bg-[var(--surface)] py-1 shadow-menu animate-fade-in"
            >
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onStartRename();
                }}
                className="flex w-full items-center gap-2 px-2.5 py-2 text-left text-[13px] text-[var(--text)] hover:bg-[var(--surface-2)]"
              >
                <Edit3 className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                Rename
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onTogglePin();
                  triggerRef.current?.focus();
                }}
                className="flex w-full items-center gap-2 px-2.5 py-2 text-left text-[13px] text-[var(--text)] hover:bg-[var(--surface-2)]"
              >
                {chat.pinned ? (
                  <PinOff className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                ) : (
                  <Pin className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                )}
                {chat.pinned ? "Unpin" : "Pin"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onDelete();
                }}
                className="flex w-full items-center gap-2 px-2.5 py-2 text-left text-[13px] text-[var(--danger-text)] hover:bg-[var(--danger-soft)]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Delete
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function SidebarBody({ onNavigate }: { onNavigate?: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const {
    chats,
    bookmarks,
    currentChatId,
    setCurrentChatId,
    renameChat,
    togglePinChat,
    deleteChat,
  } = useApp();
  const { setShortcutsOpen, setApiKeyOpen, openSettings, sidebarView, setSidebarView, setCreateProjectOpen } = useUi();
  const { preferences, update } = usePreferences();
  const { prompts, setPrompts } = useSavedPrompts();
  const { skills, setSkills } = useSavedSkills();
  const [projectQuery, setProjectQuery] = React.useState("");
  const [skillQuery, setSkillQuery] = React.useState("");
  const [promptQuery, setPromptQuery] = React.useState("");
  const [promptCategory, setPromptCategory] = React.useState<"All" | PromptCategory>("All");
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [skillEditorOpen, setSkillEditorOpen] = React.useState(false);
  const [editingSkill, setEditingSkill] = React.useState<SavedSkill | null>(null);
  const [promptEditorOpen, setPromptEditorOpen] = React.useState(false);
  const [editingPrompt, setEditingPrompt] = React.useState<SavedPrompt | null>(null);
  const [pendingVarTemplate, setPendingVarTemplate] = React.useState<{
    title: string;
    prompt: string;
  } | null>(null);

  const handleApplyTemplate = (title: string, template: string) => {
    if (extractPromptVariables(template).length > 0) {
      setPendingVarTemplate({ title, prompt: template });
      return;
    }
    dispatchInsertPrompt(template, () => {
      if (!pathname?.startsWith("/dashboard")) router.push("/dashboard");
      onNavigate?.();
    });
    toast.success("Inserted into chat");
  };

  const handleCopyTemplate = (id: string, text: string, label: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    toast.success(`${label} copied`);
    window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600);
  };

  const [renamingId, setRenamingId] = React.useState<string | null>(null);
  const [chatToDelete, setChatToDelete] = React.useState<AppChat | null>(null);
  const [bookmarkFilterId, setBookmarkFilterId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (bookmarkFilterId && !bookmarks.some((bookmark) => bookmark.id === bookmarkFilterId)) {
      setBookmarkFilterId(null);
    }
  }, [bookmarks, bookmarkFilterId]);
  const [userMenuOpen, setUserMenuOpen] = React.useState(false);
  const [profile, setProfile] = React.useState<{ name: string | null; email: string | null }>({
    name: null,
    email: null,
  });
  const userMenuRef = React.useRef<HTMLDivElement>(null);
  const userMenuTriggerRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    accountApi
      .me()
      .then((res) => setProfile({ name: res.user.name, email: res.user.email }))
      .catch(() => {
        // The sidebar still works signed-out or while the API wakes up.
      });
  }, []);

  React.useEffect(() => {
    if (!userMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!userMenuRef.current?.contains(event.target as Node)) setUserMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setUserMenuOpen(false);
        userMenuTriggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [userMenuOpen]);

  const activeId = (pathname?.match(/^\/dashboard\/([^/]+)/)?.[1] ?? currentChatId) || null;
  const activeBookmarkFilter = bookmarkFilterId
    ? bookmarks.find((bookmark) => bookmark.id === bookmarkFilterId) ?? null
    : null;
  const filterActive = Boolean(bookmarkFilterId && activeBookmarkFilter);
  const visible = filterActive
    ? chats.filter((chat) => (chat.bookmarkIds ?? []).includes(bookmarkFilterId as string))
    : chats;
  const pinned = visible.filter((chat) => chat.pinned);
  const grouped = React.useMemo(() => {
    const buckets: Record<string, AppChat[]> = {
      Today: [],
      Yesterday: [],
      "Previous 7 days": [],
      Older: [],
    };
    for (const chat of visible) {
      if (chat.pinned) continue;
      buckets[chatDateGroup(chat.updatedAt ?? chat.createdAt)].push(chat);
    }
    return buckets;
  }, [visible]);

  const selectChat = (id: string) => {
    setCurrentChatId(id);
    router.push(`/dashboard/${id}`);
    onNavigate?.();
  };

  const handleSignOut = async () => {
    try {
      await authApi.logout();
    } catch {
      // Offline sign-out still clears the local view.
    }
    clearContextaStorage();
    router.push("/login");
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between px-3 pb-1 pt-3 lg:hidden">
        <span className="text-[13px] font-semibold text-[var(--text)]">Contexta</span>
        <button
          type="button"
          onClick={onNavigate}
          aria-label="Close sidebar"
          className="ring-focus rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {sidebarView === "projects" ? (
        <div className="flex min-h-0 flex-1 flex-col px-3 py-3">
          <div className="flex items-center justify-between pb-2.5">
            <h2 className="text-[15px] font-semibold text-[var(--text)]">Projects</h2>
            <button
              type="button"
              onClick={() => setCreateProjectOpen(true)}
              aria-label="New project"
              title="New project"
              className="ring-focus inline-flex h-7 w-7 items-center justify-center rounded-[7px] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="relative mb-3">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={projectQuery}
              onChange={(event) => setProjectQuery(event.target.value)}
              placeholder="Search projects"
              aria-label="Search projects"
              className="ring-focus h-8 w-full rounded-[8px] border border-[var(--border)] bg-[var(--bg)] pl-8 pr-3 text-[13px] text-[var(--text)] placeholder:text-[var(--text-muted)]"
            />
          </div>

          {(() => {
            const q = projectQuery.trim().toLowerCase();
            const filteredProjects = q
              ? preferences.projects.filter(
                  (p) =>
                    p.name.toLowerCase().includes(q) ||
                    p.description.toLowerCase().includes(q),
                )
              : preferences.projects;

            if (filteredProjects.length === 0) {
              return (
                <div className="flex flex-1 flex-col items-center justify-center px-3 py-8 text-center">
                  <Folder className="mb-2.5 h-6 w-6 text-[var(--text-muted)]" strokeWidth={1.5} aria-hidden="true" />
                  <p className="text-[13.5px] font-semibold text-[var(--text)]">
                    {preferences.projects.length === 0 ? "No projects yet" : "No matching projects"}
                  </p>
                  <p className="mt-1 text-[12px] leading-relaxed text-[var(--text-muted)]">
                    Create a project to keep related conversations together
                  </p>
                  <button
                    type="button"
                    onClick={() => setCreateProjectOpen(true)}
                    className="ring-focus mt-4 inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-2)]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>New project</span>
                  </button>
                </div>
              );
            }

            return (
              <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto">
                {filteredProjects.map((project) => (
                  <li
                    key={project.id}
                    className="group flex items-start justify-between gap-2 rounded-[8px] px-2.5 py-2 transition-colors hover:bg-[var(--surface-2)]"
                  >
                    <div className="flex min-w-0 items-start gap-2">
                      <Folder
                        className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-[var(--text)]">
                          {project.name}
                        </p>
                        {project.description && (
                          <p className="line-clamp-2 text-[11.5px] text-[var(--text-muted)]">
                            {project.description}
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete ${project.name}`}
                      onClick={() =>
                        update({
                          projects: preferences.projects.filter((p) => p.id !== project.id),
                        })
                      }
                      className="shrink-0 rounded p-1 text-[var(--text-muted)] opacity-0 transition-opacity hover:text-[var(--danger)] group-hover:opacity-100 focus:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            );
          })()}
        </div>
      ) : sidebarView === "web" ? (
        <WebSearchPanel />
      ) : sidebarView === "bookmarks" ? (
        <BookmarksPanel
          onNavigate={onNavigate}
          onFilter={(bookmarkId) => {
            setBookmarkFilterId(bookmarkId);
            setSidebarView("chats");
            if (!pathname?.startsWith("/dashboard")) router.push("/dashboard");
          }}
        />
      ) : sidebarView === "skills" ? (
        <div className="flex min-h-0 flex-1 flex-col px-3 py-3">
          <div className="flex items-center justify-between pb-2.5">
            <h2 className="text-[15px] font-semibold text-[var(--text)]">Skills</h2>
            <button
              type="button"
              onClick={() => {
                setEditingSkill(null);
                setSkillEditorOpen(true);
              }}
              aria-label="Create skill"
              title="Create skill"
              className="ring-focus inline-flex h-7 items-center gap-1 rounded-[7px] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px] font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-2)]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create</span>
            </button>
          </div>

          <div className="relative mb-3">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={skillQuery}
              onChange={(event) => setSkillQuery(event.target.value)}
              placeholder="Search skills or /commands"
              aria-label="Search skills"
              className="ring-focus h-8 w-full rounded-[8px] border border-[var(--border)] bg-[var(--bg)] pl-8 pr-3 text-[13px] text-[var(--text)] placeholder:text-[var(--text-muted)]"
            />
          </div>

          {(() => {
            const q = skillQuery.trim().toLowerCase();
            const filteredSkills = q
              ? skills.filter(
                  (s) =>
                    s.name.toLowerCase().includes(q) ||
                    s.command.toLowerCase().includes(q) ||
                    s.prompt.toLowerCase().includes(q),
                )
              : skills;

            if (filteredSkills.length === 0) {
              return (
                <div className="flex flex-1 flex-col items-center justify-center px-3 py-8 text-center">
                  <ScrollText className="mb-2.5 h-6 w-6 text-[var(--text-muted)]" strokeWidth={1.5} aria-hidden="true" />
                  <p className="text-[13.5px] font-semibold text-[var(--text)]">
                    {skills.length === 0 ? "No skills yet" : "No matching skills"}
                  </p>
                  <p className="mt-1 text-[12px] leading-relaxed text-[var(--text-muted)]">
                    Create reusable agent skills and workflows
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSkill(null);
                      setSkillEditorOpen(true);
                    }}
                    className="ring-focus mt-4 inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-2)]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Create skill</span>
                  </button>
                </div>
              );
            }

            return (
              <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto">
                {filteredSkills.map((skill) => (
                  <li
                    key={skill.id}
                    className="group rounded-[8px] px-2.5 py-2 transition-colors hover:bg-[var(--surface-2)]"
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleApplyTemplate(skill.name, skill.prompt)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[13px] font-medium text-[var(--text)]">
                            {skill.name}
                          </span>
                          <code className="shrink-0 rounded bg-[var(--surface)] px-1 py-0.5 text-[10.5px] text-[var(--text-muted)]">
                            {skill.command}
                          </code>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[11.5px] text-[var(--text-muted)]">
                          {skill.prompt}
                        </p>
                      </button>

                      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                        <button
                          type="button"
                          onClick={() => handleCopyTemplate(skill.id, skill.prompt, "Skill prompt")}
                          aria-label={`Copy ${skill.name}`}
                          className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text)]"
                        >
                          {copiedId === skill.id ? (
                            <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3 w-3" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSkill(skill);
                            setSkillEditorOpen(true);
                          }}
                          aria-label={`Edit ${skill.name}`}
                          className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text)]"
                        >
                          <Edit3 className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSkills((prev) => prev.filter((s) => s.id !== skill.id));
                            toast.success("Skill removed");
                          }}
                          aria-label={`Delete ${skill.name}`}
                          className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--danger)]"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            );
          })()}
        </div>
      ) : sidebarView === "prompts" ? (
        <div className="flex min-h-0 flex-1 flex-col px-3 py-3">
          <div className="flex items-center justify-between pb-2.5">
            <h2 className="text-[15px] font-semibold text-[var(--text)]">Prompts</h2>
            <button
              type="button"
              onClick={() => {
                setEditingPrompt(null);
                setPromptEditorOpen(true);
              }}
              aria-label="Save prompt"
              title="Save prompt"
              className="ring-focus inline-flex h-7 items-center gap-1 rounded-[7px] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px] font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-2)]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Save</span>
            </button>
          </div>

          <div className="relative mb-2">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={promptQuery}
              onChange={(event) => setPromptQuery(event.target.value)}
              placeholder="Filter prompts or /commands"
              aria-label="Filter prompts"
              className="ring-focus h-8 w-full rounded-[8px] border border-[var(--border)] bg-[var(--bg)] pl-8 pr-3 text-[13px] text-[var(--text)] placeholder:text-[var(--text-muted)]"
            />
          </div>

          <div className="mb-2.5 flex flex-wrap gap-1">
            {PROMPT_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setPromptCategory(cat)}
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[10.5px] font-medium transition-colors",
                  promptCategory === cat
                    ? "border-[var(--text)] bg-[var(--text)] text-[var(--bg)]"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]",
                )}
              >
                {cat}
              </button>
            ))}
          </div>

          {(() => {
            const q = promptQuery.trim().toLowerCase();
            const filteredPrompts = prompts.filter((p) => {
              if (promptCategory !== "All" && p.category !== promptCategory) return false;
              if (!q) return true;
              return (
                p.title.toLowerCase().includes(q) ||
                p.command.toLowerCase().includes(q) ||
                p.oneliner.toLowerCase().includes(q) ||
                p.prompt.toLowerCase().includes(q)
              );
            });

            if (filteredPrompts.length === 0) {
              return (
                <div className="flex flex-1 flex-col items-center justify-center px-3 py-8 text-center">
                  <NotebookPen className="mb-2.5 h-6 w-6 text-[var(--text-muted)]" strokeWidth={1.5} aria-hidden="true" />
                  <p className="text-[13.5px] font-semibold text-[var(--text)]">
                    {prompts.length === 0 ? "No prompts saved" : "No matching prompts"}
                  </p>
                  <p className="mt-1 text-[12px] leading-relaxed text-[var(--text-muted)]">
                    Save reusable prompts with {"{{variables}}"} and /commands
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPrompt(null);
                      setPromptEditorOpen(true);
                    }}
                    className="ring-focus mt-4 inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-2)]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Save prompt</span>
                  </button>
                </div>
              );
            }

            return (
              <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto">
                {filteredPrompts.map((item) => (
                  <li
                    key={item.id}
                    className="group rounded-[8px] px-2.5 py-2 transition-colors hover:bg-[var(--surface-2)]"
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleApplyTemplate(item.title, item.prompt)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[13px] font-medium text-[var(--text)]">
                            {item.title}
                          </span>
                          <code className="shrink-0 rounded bg-[var(--surface)] px-1 py-0.5 text-[10.5px] text-[var(--text-muted)]">
                            {item.command}
                          </code>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[11.5px] text-[var(--text-muted)]">
                          {item.oneliner}
                        </p>
                      </button>

                      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                        <button
                          type="button"
                          onClick={() => handleCopyTemplate(item.id, item.prompt, "Prompt")}
                          aria-label={`Copy ${item.title}`}
                          className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text)]"
                        >
                          {copiedId === item.id ? (
                            <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3 w-3" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPrompt(item);
                            setPromptEditorOpen(true);
                          }}
                          aria-label={`Edit ${item.title}`}
                          className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text)]"
                        >
                          <Edit3 className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPrompts((prev) => prev.filter((p) => p.id !== item.id));
                            toast.success("Prompt deleted");
                          }}
                          aria-label={`Delete ${item.title}`}
                          className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--danger)]"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            );
          })()}
        </div>
      ) : (
        <nav aria-label="Chats" className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
          {filterActive && activeBookmarkFilter && (
            <div className="mb-3 flex items-center justify-between gap-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5">
              <span className="flex min-w-0 items-center gap-1.5 text-[12px] font-medium text-[var(--text)]">
                <Bookmark
                  className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="truncate">{activeBookmarkFilter.name}</span>
              </span>
              <button
                type="button"
                onClick={() => setBookmarkFilterId(null)}
                aria-label="Clear bookmark filter"
                title="Clear bookmark filter"
                className="ring-focus shrink-0 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
          <div className="mb-3 px-1">
            <p className="px-1.5 pb-1.5 text-[11.5px] font-medium text-[var(--text-muted)]">
              Projects
            </p>
            <button
              type="button"
              onClick={() => setCreateProjectOpen(true)}
              className="ring-focus flex w-full items-center gap-2 rounded-[8px] px-2 py-2 text-[13px] font-medium text-[var(--text)] transition-colors duration-150 hover:bg-[var(--surface-2)]"
            >
              <FolderPlus className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
              <span>New project</span>
            </button>
          </div>
        <p className="px-2 pb-1.5 text-[11.5px] font-medium text-[var(--text-muted)]">
          Chats
        </p>
        {chats.length === 0 ? (
          <p className="px-2 py-6 text-[12.5px] leading-relaxed text-[var(--text-muted)]">
            No chats yet. Your first conversation will show up here.
          </p>
        ) : visible.length === 0 ? (
          <p className="px-2 py-6 text-[12.5px] text-[var(--text-muted)]">
            {filterActive
              ? "No chats carry this bookmark yet."
              : "No chats match that search."}
          </p>
        ) : (
          <>
            {pinned.length > 0 && (
              <div className="mb-3">
                <h2 className="px-2 pb-1 text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  Pinned
                </h2>
                <div className="space-y-0.5">
                  {pinned.map((chat) => (
                    <ChatRow
                      key={chat.id}
                      chat={chat}
                      active={chat.id === activeId}
                      renaming={renamingId === chat.id}
                      onSelect={() => selectChat(chat.id)}
                      onStartRename={() => setRenamingId(chat.id)}
                      onRename={(title) => {
                        renameChat(chat.id, title);
                        setRenamingId(null);
                      }}
                      onCancelRename={() => setRenamingId(null)}
                      onTogglePin={() => togglePinChat(chat.id)}
                      onDelete={() => setChatToDelete(chat)}
                    />
                  ))}
                </div>
              </div>
            )}

            {GROUP_ORDER.map((group) => {
              const rows = grouped[group] ?? [];
              if (rows.length === 0) return null;
              return (
                <div key={group} className="mb-3">
                  <h2 className="px-2 pb-1 text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
                    {group}
                  </h2>
                  <div className="space-y-0.5">
                    {rows.map((chat) => (
                      <ChatRow
                        key={chat.id}
                        chat={chat}
                        active={chat.id === activeId}
                        renaming={renamingId === chat.id}
                        onSelect={() => selectChat(chat.id)}
                        onStartRename={() => setRenamingId(chat.id)}
                        onRename={(title) => {
                          renameChat(chat.id, title);
                          setRenamingId(null);
                        }}
                        onCancelRename={() => setRenamingId(null)}
                        onTogglePin={() => togglePinChat(chat.id)}
                        onDelete={() => setChatToDelete(chat)}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </>
        )}
        </nav>
      )}

      <div ref={userMenuRef} className="relative border-t border-[var(--border)] p-2">
        {userMenuOpen && (
          <div
            aria-label="Account menu"
            className="absolute bottom-[calc(100%+4px)] left-2 right-2 z-40 overflow-hidden rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-1 shadow-menu animate-fade-in"
          >
            <div className="px-2 py-2 lg:hidden">
              <ThemeToggle showLabel />
            </div>
            <div className="hidden lg:block">
              <ThemeToggle showLabel />
            </div>
            <div className="my-1 h-px bg-[var(--border)]" />
            <button
              type="button"
              onClick={() => {
                setUserMenuOpen(false);
                onNavigate?.();
                openSettings();
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-[13px] text-[var(--text)] hover:bg-[var(--surface-2)]"
            >
              <Settings className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              Settings
            </button>
            <button
              type="button"
              onClick={() => {
                setUserMenuOpen(false);
                setApiKeyOpen(true);
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-[13px] text-[var(--text)] hover:bg-[var(--surface-2)]"
            >
              <MessageSquarePlus className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              Add your own key
            </button>
            <button
              type="button"
              onClick={() => {
                setUserMenuOpen(false);
                setShortcutsOpen(true);
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-[13px] text-[var(--text)] hover:bg-[var(--surface-2)]"
            >
              <Keyboard className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              Keyboard shortcuts
            </button>
            <div className="my-1 h-px bg-[var(--border)]" />
            <button
              type="button"
              onClick={handleSignOut}
              className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-[13px] text-[var(--text)] hover:bg-[var(--surface-2)]"
            >
              <LogOut className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              Sign out
            </button>
          </div>
        )}

        <button
          ref={userMenuTriggerRef}
          type="button"
          aria-expanded={userMenuOpen}
          onClick={() => setUserMenuOpen((open) => !open)}
          className="ring-focus flex w-full items-center gap-2.5 rounded-[8px] px-2 py-2 text-left transition-colors duration-150 hover:bg-[var(--surface-2)]"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent-strong)] text-[11px] font-semibold text-white">
            {initialsOf(profile.name, profile.email)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium text-[var(--text)]">
              {profile.name || profile.email || "Your account"}
            </span>
            {profile.name && profile.email && (
              <span className="block truncate text-[11px] text-[var(--text-muted)]">
                {profile.email}
              </span>
            )}
            <span className="sr-only">Account menu</span>
          </span>
          <ChevronUp
            className={cn(
              "h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform duration-150",
              !userMenuOpen && "rotate-180",
            )}
            aria-hidden="true"
          />
        </button>
      </div>

      <Dialog open={Boolean(chatToDelete)} onOpenChange={(open) => !open && setChatToDelete(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete chat?</DialogTitle>
            <DialogDescription>
              “{chatToDelete?.title}” and its messages will be permanently removed.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setChatToDelete(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (!chatToDelete) return;
                deleteChat(chatToDelete.id);
                if (chatToDelete.id === activeId) router.push("/dashboard");
                toast.success("Chat deleted");
                setChatToDelete(null);
              }}
            >
              Delete chat
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SkillEditorDialog
        open={skillEditorOpen}
        onOpenChange={setSkillEditorOpen}
        initialSkill={editingSkill}
        onSave={(entry, isEdit) => {
          setSkills((prev) =>
            isEdit ? prev.map((s) => (s.id === entry.id ? entry : s)) : [entry, ...prev],
          );
          toast.success(isEdit ? "Skill updated" : "Skill saved");
        }}
      />

      <PromptEditorDialog
        open={promptEditorOpen}
        onOpenChange={setPromptEditorOpen}
        initialPrompt={editingPrompt}
        onSave={(entry, isEdit) => {
          setPrompts((prev) =>
            isEdit ? prev.map((p) => (p.id === entry.id ? entry : p)) : [entry, ...prev],
          );
          toast.success(isEdit ? "Prompt updated" : "Prompt saved");
        }}
      />

      <PromptVariableDialog
        title={pendingVarTemplate?.title ?? "Fill prompt variables"}
        template={pendingVarTemplate?.prompt ?? null}
        onClose={() => setPendingVarTemplate(null)}
        onSubmit={(resolved) => {
          dispatchInsertPrompt(resolved, () => {
            if (!pathname?.startsWith("/dashboard")) router.push("/dashboard");
            onNavigate?.();
          });
          toast.success("Prompt inserted into chat");
        }}
      />
    </div>
  );
}

function CommandPalette() {
  const router = useRouter();
  const { chats, setCurrentChatId } = useApp();
  const { setMobileSidebarOpen } = useUi();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const openPalette = () => {
      setQuery("");
      setOpen(true);
    };
    window.addEventListener("contexta:open-search", openPalette);
    return () => window.removeEventListener("contexta:open-search", openPalette);
  }, []);

  React.useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(timer);
  }, [open]);

  const results = query.trim()
    ? chats.filter((chat) => chat.title.toLowerCase().includes(query.trim().toLowerCase()))
    : chats.slice(0, 8);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md p-0" hideClose>
        <DialogTitle className="sr-only">Search chats</DialogTitle>
        <DialogDescription className="sr-only">
          Type to filter your conversations by title.
        </DialogDescription>
        <div className="flex items-center gap-2 border-b border-[var(--border)] px-3.5 focus-within:ring-2 focus-within:ring-inset focus-within:ring-[var(--focus-ring)]">
          <Search className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
          <input
            ref={inputRef}
            name="chat-search-palette"
            spellCheck={false}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search chats…"
            aria-label="Search chats"
            className="h-12 w-full bg-transparent text-[14px] text-[var(--text)] outline-none placeholder:text-[var(--text-muted)]"
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                const first = results[0];
                if (first) {
                  setCurrentChatId(first.id);
                  router.push(`/dashboard/${first.id}`);
                  setMobileSidebarOpen(false);
                  setOpen(false);
                }
              }
            }}
          />
        </div>
        <p role="status" className="sr-only">
          {query.trim() ? `${results.length} ${results.length === 1 ? "chat matches" : "chats match"} your search` : ""}
        </p>
        <div className="max-h-72 overflow-y-auto p-1.5">
          {results.length === 0 ? (
            <p className="px-2.5 py-6 text-center text-[13px] text-[var(--text-muted)]">
              No chats match that search.
            </p>
          ) : (
            results.map((chat) => (
              <button
                key={chat.id}
                type="button"
                onClick={() => {
                  setCurrentChatId(chat.id);
                  router.push(`/dashboard/${chat.id}`);
                  setMobileSidebarOpen(false);
                  setOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-2 text-left text-[13.5px] text-[var(--text)] hover:bg-[var(--surface-2)]"
              >
                {chat.pinned && (
                  <>
                    <span className="sr-only">Pinned: </span>
                    <Pin className="h-3 w-3 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
                  </>
                )}
                <span className="truncate">{chat.title}</span>
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function IconRail() {
  const pathname = usePathname();
  const router = useRouter();
  const {
    sidebarCollapsed,
    setSidebarCollapsed,
    toggleSidebar,
    sidebarView,
    setSidebarView,
    newChat,
    openSettings,
    settingsOpen,
  } = useUi();

  const onDashboard = pathname === "/dashboard" || pathname?.startsWith("/dashboard/");
  const onSkills = pathname === "/skills";
  const onPrompts = pathname === "/prompts";
  const onSettings = pathname === "/settings";

  const railBtnClass = (active = false) =>
    cn(
      "ring-focus relative inline-flex h-9 w-9 items-center justify-center rounded-[10px] transition-[background-color,color,transform] duration-150 enabled:active:scale-[0.95]",
      active
        ? "bg-[var(--surface-2)] text-[var(--text)] shadow-sm ring-1 ring-[var(--border)]"
        : "text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]",
    );

  return (
    <aside
      aria-label="Workspace quick navigation"
      className="hidden h-dvh w-[52px] shrink-0 flex-col items-center justify-between border-r border-[var(--border)]/50 bg-[var(--sidebar)] py-2.5 lg:flex"
    >
      <div className="flex w-full flex-col items-center">
        <div className="mb-2 flex w-full justify-center border-b border-[var(--border)] pb-2.5">
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label="Toggle chat history"
            aria-expanded={!sidebarCollapsed}
            title="Toggle sidebar (Ctrl/⌘ B)"
            className={railBtnClass(false)}
          >
            <PanelLeft className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={newChat}
            aria-label="New chat"
            title="New chat (Ctrl/⌘ Shift O)"
            className={railBtnClass(false)}
          >
            <SquarePen className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              setSidebarView("chats");
              setSidebarCollapsed(false);
              if (!onDashboard) router.push("/dashboard");
            }}
            aria-label="Chats"
            title="Chats"
            className={railBtnClass(onDashboard && sidebarView === "chats")}
          >
            <MessagesSquare className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              setSidebarView("projects");
              setSidebarCollapsed(false);
            }}
            aria-label="Projects"
            title="Projects"
            className={railBtnClass(sidebarView === "projects")}
          >
            <Folder className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              setSidebarView("bookmarks");
              setSidebarCollapsed(false);
            }}
            aria-label="Bookmarks"
            title="Bookmarks"
            className={railBtnClass(sidebarView === "bookmarks")}
          >
            <BookMarked className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              setSidebarView("skills");
              setSidebarCollapsed(false);
              if (!onSkills) router.push("/skills");
            }}
            aria-label="Saved skills"
            title="Skills"
            className={railBtnClass(onSkills || sidebarView === "skills")}
          >
            <ScrollText className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              setSidebarView("prompts");
              setSidebarCollapsed(false);
              if (!onPrompts) router.push("/prompts");
            }}
            aria-label="Saved prompts"
            title="Prompts"
            className={railBtnClass(onPrompts || sidebarView === "prompts")}
          >
            <NotebookPen className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => openSettings("memories")}
            aria-label="Memories"
            title="Saved memories"
            className={railBtnClass(false)}
          >
            <Brain className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              setSidebarView("web");
              setSidebarCollapsed(false);
            }}
            aria-label="Web search"
            title="Web search & Tavily key"
            className={railBtnClass(sidebarView === "web")}
          >
            <Globe className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="flex flex-col items-center gap-1.5">
        <ThemeToggle className="h-9 w-9 px-0 rounded-[10px]" />
        <button
          type="button"
          onClick={() => openSettings()}
          aria-label="Settings"
          title="Settings"
          className={railBtnClass(onSettings || settingsOpen)}
        >
          <Settings className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}

const SIDEBAR_WIDTH_KEY = "contexta_sidebar_width";
const DEFAULT_SIDEBAR_WIDTH = 252;
const MIN_SIDEBAR_WIDTH = 210;
const MAX_SIDEBAR_WIDTH = 480;

function clampSidebarWidth(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SIDEBAR_WIDTH;
  return Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, Math.round(value)));
}

export function Sidebar() {
  const pathname = usePathname();
  const { sidebarCollapsed, setSidebarView, mobileSidebarOpen, setMobileSidebarOpen } = useUi();
  const [sidebarWidth, setSidebarWidth] = React.useState(DEFAULT_SIDEBAR_WIDTH);
  const [resizing, setResizing] = React.useState(false);

  React.useEffect(() => {
    try {
      const stored = localStorage.getItem(SIDEBAR_WIDTH_KEY);
      if (stored) {
        setSidebarWidth(clampSidebarWidth(Number(stored)));
      }
    } catch {
      // Ignore storage errors.
    }
  }, []);

  React.useEffect(() => {
    if (pathname === "/skills") {
      setSidebarView("skills");
    } else if (pathname === "/prompts") {
      setSidebarView("prompts");
    }
  }, [pathname, setSidebarView]);

  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = sidebarWidth;
    let latestWidth = startWidth;
    setResizing(true);
    const prevUserSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";

    const onMove = (moveEvent: PointerEvent) => {
      latestWidth = clampSidebarWidth(startWidth + (moveEvent.clientX - startX));
      setSidebarWidth(latestWidth);
    };
    const onStop = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onStop);
      window.removeEventListener("pointercancel", onStop);
      document.body.style.userSelect = prevUserSelect;
      document.body.style.cursor = prevCursor;
      setResizing(false);
      try {
        localStorage.setItem(SIDEBAR_WIDTH_KEY, String(latestWidth));
      } catch {
        // Ignore storage errors.
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onStop);
    window.addEventListener("pointercancel", onStop);
  };

  const resetWidth = () => {
    setSidebarWidth(DEFAULT_SIDEBAR_WIDTH);
    try {
      localStorage.setItem(SIDEBAR_WIDTH_KEY, String(DEFAULT_SIDEBAR_WIDTH));
    } catch {
      // Ignore storage errors.
    }
  };

  const handleResizeKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 24 : 12;
    let next: number | null = null;
    if (event.key === "ArrowRight") next = clampSidebarWidth(sidebarWidth + step);
    else if (event.key === "ArrowLeft") next = clampSidebarWidth(sidebarWidth - step);
    else if (event.key === "Home") next = MIN_SIDEBAR_WIDTH;
    else if (event.key === "End") next = MAX_SIDEBAR_WIDTH;
    if (next === null) return;
    event.preventDefault();
    setSidebarWidth(next);
    try {
      localStorage.setItem(SIDEBAR_WIDTH_KEY, String(next));
    } catch {
      // Ignore storage errors.
    }
  };

  const drawerRef = React.useRef<HTMLElement>(null);

  // Mobile drawer: move focus in on open, trap Tab inside, restore on close.
  React.useEffect(() => {
    if (!mobileSidebarOpen) return;
    const aside = drawerRef.current;
    const focusable = () =>
      Array.from(
        aside?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((el) => el.offsetParent !== null);
    const initial =
      aside?.querySelector<HTMLElement>('[aria-label="Close sidebar"]') ?? focusable()[0];
    initial?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileSidebarOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.getElementById("open-chats-button")?.focus();
    };
  }, [mobileSidebarOpen, setMobileSidebarOpen]);

  return (
    <>
      <IconRail />
      <aside
        aria-label="Chats and account"
        style={{ width: `${sidebarWidth}px` }}
        className={cn(
          "relative hidden h-dvh shrink-0 flex-col border-r border-[var(--border)]/50 bg-[var(--sidebar)] lg:flex",
          sidebarCollapsed && "lg:hidden",
        )}
      >
        <SidebarBody />
        <div
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          aria-valuemin={MIN_SIDEBAR_WIDTH}
          aria-valuemax={MAX_SIDEBAR_WIDTH}
          aria-valuenow={sidebarWidth}
          title="Drag to resize sidebar (double-click to reset)"
          onPointerDown={startResize}
          onDoubleClick={resetWidth}
          onKeyDown={handleResizeKeyDown}
          className={cn(
            "ring-focus touch-none absolute -right-[3px] top-0 bottom-0 z-20 w-[6px] cursor-col-resize transition-colors",
            resizing ? "bg-[var(--accent)]/60" : "hover:bg-[var(--accent)]/40",
          )}
        />
      </aside>

      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="absolute inset-0 bg-[var(--overlay)] backdrop-blur-[2px] animate-fade-in"
            onClick={() => setMobileSidebarOpen(false)}
            aria-hidden="true"
          />
          <aside
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Chats and account"
            className="panel-enter-left relative z-10 flex h-full w-[280px] max-w-[85vw] flex-col border-r border-[var(--border)]/50 bg-[var(--sidebar)]"
          >
            <SidebarBody onNavigate={() => setMobileSidebarOpen(false)} />
          </aside>
        </div>
      )}

      <CommandPalette />
    </>
  );
}
