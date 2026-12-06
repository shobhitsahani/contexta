"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  MessageSquare,
  FileText,
  Settings,
  LogOut,
  Plus,
  Pin,
  Trash2,
  Edit2,
  Check,
  X,
  Search,
} from "lucide-react";
import { useApp } from "@/context/app-context";
import { authApi } from "@/lib/api";
import { type AppChat } from "@/lib/types";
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
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const NAV = [
  { href: "/dashboard", icon: MessageSquare, label: "Workspace" },
  { href: "/documents", icon: FileText, label: "Documents" },
  { href: "/settings", icon: Settings, label: "Settings" },
];

export function Sidebar() {
  const router = useRouter();
  const {
    chats,
    currentChatId,
    setCurrentChatId,
    createChat,
    renameChat,
    togglePinChat,
    deleteChat,
    documents,
  } = useApp();
  const pathname = usePathname();
  const [chatToDelete, setChatToDelete] = useState<AppChat | null>(null);
  const [query, setQuery] = useState("");

  const visibleChats = query.trim()
    ? chats.filter((c) =>
        c.title.toLowerCase().includes(query.trim().toLowerCase()),
      )
    : chats;
  const pinned = visibleChats.filter((c) => c.pinned);
  const recent = visibleChats.filter((c) => !c.pinned);

  const handleSignOut = async () => {
    try {
      await authApi.logout();
    } catch {
      // ignore offline
    }
    router.push("/login");
  };

  const handleSelectChat = (id: string) => {
    setCurrentChatId(id);
    router.push(`/dashboard/${id}`);
  };

  const handleNewChat = () => {
    createChat("New conversation", []);
    router.push("/dashboard");
  };

  const confirmDelete = () => {
    if (!chatToDelete) return;
    deleteChat(chatToDelete.id);
    toast.success("Conversation deleted");
    setChatToDelete(null);
  };

  return (
    <>
      <aside
        aria-label="Workspace navigation"
        className="hidden md:flex flex-col w-64 lg:w-[272px] h-full border-r border-[var(--border)] bg-[var(--bg-secondary)]/55 shrink-0"
      >
        {/* Brand & Theme */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-[var(--border)]">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-[var(--accent)] text-white font-semibold text-[13px]">
              C
            </div>
            <span className="font-semibold tracking-tight text-[15px] text-[var(--text-primary)]">
              Contexta
            </span>
          </Link>
          <ThemeToggle />
        </div>

        {/* Navigation */}
        <div className="px-3 py-3 border-b border-[var(--border)]">
          <nav aria-label="Primary" className="space-y-0.5">
            {NAV.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/dashboard"
                  ? pathname?.startsWith("/dashboard")
                  : pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-2.5 rounded-[10px] px-3 py-2 text-[14px] font-medium transition-colors",
                    active
                      ? "bg-[var(--surface)] text-[var(--text-primary)] shadow-apple border border-[var(--border)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] border border-transparent",
                  )}
                >
                  <Icon
                    className={cn("h-4 w-4 shrink-0", active && "text-[var(--accent)]")}
                    strokeWidth={1.5}
                  />
                  <span>{item.label}</span>
                  {item.href === "/documents" && documents.length > 0 && (
                    <span className="ml-auto text-[12px] text-[var(--text-tertiary)]">
                      {documents.length}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Chats List */}
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
          <Button
            type="button"
            size="sm"
            onClick={handleNewChat}
            className="w-full justify-center"
          >
            <Plus className="h-4 w-4" strokeWidth={1.75} />
            <span>New Chat</span>
          </Button>

          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-tertiary)]"
              strokeWidth={1.5}
            />
            <Input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search chats"
              aria-label="Search chats"
              className="h-9 pl-9 text-[13px]"
            />
          </div>

          {pinned.length > 0 && (
            <div>
              <p className="px-2.5 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                Pinned
              </p>
              <div className="space-y-0.5">
                {pinned.map((chat) => (
                  <ChatRow
                    key={chat.id}
                    chat={chat}
                    active={currentChatId === chat.id}
                    onSelect={handleSelectChat}
                    onRename={renameChat}
                    onTogglePin={togglePinChat}
                    onRequestDelete={setChatToDelete}
                  />
                ))}
              </div>
            </div>
          )}

          <div>
            <p className="px-2.5 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
              Recent
            </p>
            {recent.length === 0 ? (
              <p className="px-3 py-3 text-[13px] text-[var(--text-tertiary)] text-center">
                {query.trim() ? "No chats match your search" : "No conversations yet"}
              </p>
            ) : (
              <div className="space-y-0.5">
                {recent.map((chat) => (
                  <ChatRow
                    key={chat.id}
                    chat={chat}
                    active={currentChatId === chat.id}
                    onSelect={handleSelectChat}
                    onRename={renameChat}
                    onTogglePin={togglePinChat}
                    onRequestDelete={setChatToDelete}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-[var(--border)] p-3 shrink-0">
          <button
            type="button"
            onClick={handleSignOut}
            className="flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--danger)]/10 hover:text-[var(--danger)] transition-colors"
          >
            <LogOut className="h-4 w-4" strokeWidth={1.5} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Accessible Delete Confirmation Dialog */}
      <Dialog open={!!chatToDelete} onOpenChange={(open) => !open && setChatToDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete conversation?</DialogTitle>
            <DialogDescription>
              &ldquo;{chatToDelete?.title}&rdquo; and its local message history will be removed.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setChatToDelete(null)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={confirmDelete}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ChatRow({
  chat,
  active,
  onSelect,
  onRename,
  onTogglePin,
  onRequestDelete,
}: {
  chat: AppChat;
  active: boolean;
  onSelect: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onTogglePin: (id: string) => void;
  onRequestDelete: (chat: AppChat) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [localTitle, setLocalTitle] = useState(chat.title);

  const saveRename = () => {
    setRenaming(false);
    if (localTitle.trim()) {
      onRename(chat.id, localTitle.trim());
    } else {
      setLocalTitle(chat.title);
    }
  };

  if (renaming) {
    return (
      <div className="flex items-center gap-1 rounded-[10px] bg-[var(--surface)] border border-[var(--accent)] px-2 py-1">
        <input
          autoFocus
          aria-label="Conversation title"
          className="flex-1 bg-transparent text-[13px] text-[var(--text-primary)] focus:outline-none focus-visible:shadow-none min-w-0"
          value={localTitle}
          onChange={(e) => setLocalTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") saveRename();
            if (e.key === "Escape") {
              setRenaming(false);
              setLocalTitle(chat.title);
            }
          }}
        />
        <button
          type="button"
          onClick={saveRename}
          aria-label="Save title"
          className="p-1 rounded-md text-[var(--success)] hover:bg-[var(--bg-secondary)]"
        >
          <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>
        <button
          type="button"
          onClick={() => {
            setRenaming(false);
            setLocalTitle(chat.title);
          }}
          aria-label="Cancel rename"
          className="p-1 rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]"
        >
          <X className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>
      </div>
    );
  }

  return (
    <div
      onClick={() => onSelect(chat.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(chat.id);
        }
      }}
      className={cn(
        "group flex items-center justify-between rounded-[10px] px-2.5 py-2 text-[13px] cursor-pointer transition-colors",
        active
          ? "bg-[var(--surface)] text-[var(--text-primary)] font-medium border border-[var(--border)] shadow-apple"
          : "text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] border border-transparent",
      )}
    >
      <div className="flex items-center gap-2 min-w-0">
        <span
          className={cn(
            "h-1.5 w-1.5 rounded-full shrink-0",
            active ? "bg-[var(--accent)]" : "bg-[var(--text-tertiary)]/50",
          )}
        />
        <span className="truncate">{chat.title}</span>
      </div>

      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity ml-1 shrink-0">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setRenaming(true);
          }}
          aria-label={`Rename ${chat.title}`}
          className="p-1 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
        >
          <Edit2 className="h-3 w-3" strokeWidth={1.5} />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onTogglePin(chat.id);
          }}
          aria-label={chat.pinned ? `Unpin ${chat.title}` : `Pin ${chat.title}`}
          className={cn(
            "p-1 rounded-md hover:bg-[var(--bg-secondary)]",
            chat.pinned ? "text-[var(--accent)]" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
          )}
        >
          <Pin className="h-3 w-3" strokeWidth={1.5} />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRequestDelete(chat);
          }}
          aria-label={`Delete ${chat.title}`}
          className="p-1 rounded-md text-[var(--text-secondary)] hover:text-[var(--danger)] hover:bg-[var(--bg-secondary)]"
        >
          <Trash2 className="h-3 w-3" strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
}
