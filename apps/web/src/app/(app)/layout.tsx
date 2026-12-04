"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Sidebar } from "@/components/sidebar";
import { AppProvider } from "@/context/app-context";
import { ThemeToggle } from "@/components/theme-toggle";
import { X, Menu, MessageSquare, FileText, Settings } from "lucide-react";
import { cn } from "@/lib/utils";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileDrawerOpen]);

  return (
    <AppProvider>
      <div className="flex flex-col md:flex-row h-screen w-screen overflow-hidden bg-[var(--bg)] text-[var(--text-primary)]">
        {/* Mobile Glass Top Bar */}
        <header className="md:hidden glass flex items-center justify-between px-4 py-2.5 border-b border-[var(--border)] shrink-0 z-20">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] transition-colors"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" strokeWidth={1.5} />
            </button>
            <Link href="/dashboard" className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-[var(--accent)] text-white font-semibold text-[13px]">
                C
              </div>
              <span className="font-semibold tracking-tight text-[15px]">Contexta</span>
            </Link>
          </div>

          <ThemeToggle />
        </header>

        {/* Desktop Sidebar */}
        <Sidebar />

        {/* Main Content */}
        <main className="flex-1 min-w-0 h-full flex flex-col overflow-hidden bg-[var(--bg)]">
          {children}
        </main>

        {/* Mobile Drawer */}
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 flex md:hidden">
            <div
              className="absolute inset-0 bg-black/40 backdrop-blur-sm animate-fade-in"
              onClick={() => setMobileDrawerOpen(false)}
              aria-hidden="true"
            />
            <aside
              role="dialog"
              aria-modal="true"
              aria-label="Mobile navigation"
              className="relative w-72 max-w-[85vw] h-full bg-[var(--surface)] border-r border-[var(--border)] p-5 flex flex-col z-10 animate-fade-in"
            >
              <div className="flex items-center justify-between pb-4 border-b border-[var(--border)] mb-4">
                <Link
                  href="/dashboard"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="flex items-center gap-2"
                >
                  <div className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-[var(--accent)] text-white font-semibold text-[13px]">
                    C
                  </div>
                  <span className="font-semibold tracking-tight text-[15px]">Contexta</span>
                </Link>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="Close navigation menu"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]"
                >
                  <X className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </div>

              <nav aria-label="Mobile primary" className="space-y-1">
                {[
                  { href: "/dashboard", label: "Workspace", icon: MessageSquare },
                  { href: "/documents", label: "Documents", icon: FileText },
                  { href: "/settings", label: "Settings", icon: Settings },
                ].map((item) => {
                  const Icon = item.icon;
                  const active =
                    item.href === "/dashboard"
                      ? pathname?.startsWith("/dashboard")
                      : pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileDrawerOpen(false)}
                      className={cn(
                        "flex items-center gap-3 rounded-[12px] px-3 py-2.5 text-[15px] font-medium transition-colors",
                        active
                          ? "bg-[var(--accent-tint)] text-[var(--accent)]"
                          : "text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]",
                      )}
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.5} />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>

              <div className="mt-auto pt-4 border-t border-[var(--border)] flex items-center justify-between">
                <ThemeToggle showLabel />
                <Link
                  href="/login"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--danger)]"
                >
                  Sign out
                </Link>
              </div>
            </aside>
          </div>
        )}
      </div>
    </AppProvider>
  );
}
