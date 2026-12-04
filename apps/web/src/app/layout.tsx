import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";
import { ThemeProvider } from "@/lib/theme";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "Contexta — AI that understands your context",
  description: "An intelligent knowledge assistant that turns your documents into grounded briefs and answers.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Theme applied before React hydrates to prevent a flash of wrong theme */}
        <script
          id="contexta-theme-init"
          dangerouslySetInnerHTML={{
            __html: `
              (function(){
                var key='contexta-theme';
                var stored=null;
                try{stored=localStorage.getItem(key);}catch(e){}
                var theme = (stored==='light'||stored==='dark'||stored==='system')?stored:'system';
                var isDark = theme==='dark' || (theme==='system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
                var root=document.documentElement;
                root.setAttribute('data-theme', isDark?'dark':'light');
                if(isDark) root.classList.add('dark'); else root.classList.remove('dark');
              })();
            `,
          }}
        />
      </head>
      <body
        className={`${inter.variable} font-sans antialiased bg-[var(--bg)] text-[var(--text-primary)] selection:bg-[var(--accent-tint)] selection:text-[var(--text-primary)]`}
      >
        <ThemeProvider>
          {children}
          <Toaster
            position="top-center"
            toastOptions={{
              style: {
                background: "var(--surface-elevated)",
                backdropFilter: "blur(20px) saturate(180%)",
                WebkitBackdropFilter: "blur(20px) saturate(180%)",
                color: "var(--text-primary)",
                border: "1px solid var(--border)",
                borderRadius: "14px",
                boxShadow: "var(--shadow-soft)",
                fontSize: "14px",
              },
            }}
          />
        </ThemeProvider>
      </body>
    </html>
  );
}
