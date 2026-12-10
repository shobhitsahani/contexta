import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";

export const metadata = {
  title: "Account — Contexta",
};

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-[-260px] h-[480px] w-[760px] max-w-[140vw] -translate-x-1/2 rounded-full bg-[var(--accent)]/15 blur-[130px]"
      />
      <header className="relative z-10 mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5 sm:px-8">
        <Brand />
        <ThemeToggle />
      </header>
      <main id="main-content" tabIndex={-1} className="relative z-10 flex flex-1 items-center justify-center px-5 py-8 focus:outline-none">
        <div className="w-full max-w-[400px]">{children}</div>
      </main>
    </div>
  );
}
