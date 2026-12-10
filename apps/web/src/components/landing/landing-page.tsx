"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import "@/app/landing.css";
import { useTheme } from "@/lib/theme";
import { accountApi } from "@/lib/api";
import { ThemeToggle } from "@/components/theme-toggle";
import { ContextaEmblem } from "./contexta-emblem";
import { ThreeBackdrop } from "./three-backdrop";
import { LiveWorkspaceWindow } from "./live-workspace-window";
import { LandingAuthModal, type AuthModalMode } from "./landing-auth-modal";

type WaypointId = "act-hero" | "act-ingest" | "act-sources" | "act-privacy";

const CODE_LINES = [
  <span key="l0">
    <span className="lp-tok-c">{"// Full document held in active context"}</span>
  </span>,
  <span key="l1">
    <span className="lp-tok-k">const</span> session = <span className="lp-tok-k">await</span>{" "}
    contexta.<span className="lp-tok-n">mount</span>({"{"}
  </span>,
  <span key="l2">
    {"  "}file: <span className="lp-tok-s">&quot;Vendor_MSA.docx&quot;</span>,
  </span>,
  <span key="l3">
    {"  "}chunking: <span className="lp-tok-s">&quot;disabled&quot;</span>,
  </span>,
  <span key="l4">
    {"  "}scope: <span className="lp-tok-s">&quot;whole_document&quot;</span>,
  </span>,
  <span key="l5">
    {"  "}webSearch: <span className="lp-tok-n">false</span>
  </span>,
  <span key="l6">{"});"}</span>,
  <span key="l7">{" "}</span>,
  <span key="l8">
    <span className="lp-tok-k">const</span> reply = <span className="lp-tok-k">await</span>{" "}
    session.<span className="lp-tok-n">ask</span>(
  </span>,
  <span key="l9">
    {"  "}
    <span className="lp-tok-s">&quot;What is the renewal notice window?&quot;</span>
  </span>,
  <span key="l10">{");"}</span>,
  <span key="l11">{" "}</span>,
  <span key="l12">
    reply.sources.<span className="lp-tok-n">map</span>(s =&gt; s.origin);
  </span>,
  <span key="l13">
    <span className="lp-tok-c">{"// => [\"document:§8.2\"]"}</span>
  </span>,
];

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function getActProgress(el: HTMLElement | null): number {
  if (!el) return 0;
  const rect = el.getBoundingClientRect();
  const span = Math.max(1, el.offsetHeight - window.innerHeight);
  return clamp01(-rect.top / span);
}

export function LandingPage() {
  const { resolved } = useTheme();

  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthModalMode>("signup");
  const [activeWaypoint, setActiveWaypoint] = useState<WaypointId>("act-hero");
  const [webModeActive, setWebModeActive] = useState(false);
  const [purgedPreview, setPurgedPreview] = useState(false);
  const [tourRunning, setTourRunning] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  const scrollTargetRef = useRef(0);
  const scrollSmoothRef = useRef(0);
  const pointerRef = useRef({ x: 0, y: 0 });
  const webModeManualRef = useRef<boolean | null>(null);
  const webActiveRef = useRef(false);
  const tourRunningRef = useRef(false);
  const tourRafRef = useRef<number | null>(null);
  const focusChatFnRef = useRef<(() => void) | null>(null);

  const headerRef = useRef<HTMLElement | null>(null);
  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const hudPctRef = useRef<HTMLSpanElement | null>(null);

  const heroSecRef = useRef<HTMLElement | null>(null);
  const heroCopyRef = useRef<HTMLDivElement | null>(null);
  const productWindowRef = useRef<HTMLDivElement | null>(null);

  const ingestSecRef = useRef<HTMLElement | null>(null);
  const codeSurfaceRef = useRef<HTMLDivElement | null>(null);
  const ingestPanelRef = useRef<HTMLDivElement | null>(null);
  const ingestFillRef = useRef<HTMLDivElement | null>(null);
  const ingestPercentRef = useRef<HTMLSpanElement | null>(null);
  const codeLineElsRef = useRef<(HTMLSpanElement | null)[]>([]);

  const sourcesSecRef = useRef<HTMLElement | null>(null);
  const sourceDocCardRef = useRef<HTMLElement | null>(null);
  const sourceWebCardRef = useRef<HTMLElement | null>(null);
  const privacySecRef = useRef<HTMLElement | null>(null);

  // Sync manual/auto web toggle with Three.js ref
  useEffect(() => {
    webActiveRef.current = webModeActive;
  }, [webModeActive]);

  // Check if user already has an authenticated session
  useEffect(() => {
    let active = true;
    accountApi
      .me()
      .then((res) => {
        if (active && res?.user?.email) {
          setSignedInEmail(res.user.email);
        }
      })
      .catch(() => {
        // Not signed in
      });
    return () => {
      active = false;
    };
  }, []);

  // Track prefers-reduced-motion
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const stopTour = useCallback(() => {
    tourRunningRef.current = false;
    setTourRunning(false);
    if (tourRafRef.current !== null) {
      cancelAnimationFrame(tourRafRef.current);
      tourRafRef.current = null;
    }
  }, []);

  const toggleTour = useCallback(() => {
    if (tourRunningRef.current) {
      stopTour();
      return;
    }

    tourRunningRef.current = true;
    setTourRunning(true);
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    if (window.scrollY >= max - 12) {
      window.scrollTo(0, 0);
    }

    const step = () => {
      if (!tourRunningRef.current) return;
      const m = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      if (window.scrollY >= m - 2) {
        stopTour();
        return;
      }
      window.scrollBy(0, 4.8);
      tourRafRef.current = requestAnimationFrame(step);
    };

    tourRafRef.current = requestAnimationFrame(step);
  }, [stopTour]);

  const scrollToWorkspace = useCallback(() => {
    const heroEl = heroSecRef.current;
    if (!heroEl) return;
    if (window.innerWidth <= 880 || reducedMotion) {
      productWindowRef.current?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth" });
      focusChatFnRef.current?.();
      return;
    }
    const targetY = heroEl.offsetTop + (heroEl.offsetHeight - window.innerHeight) * 0.82;
    window.scrollTo({ top: targetY, behavior: "smooth" });
    window.setTimeout(() => {
      focusChatFnRef.current?.();
    }, 600);
  }, [reducedMotion]);

  const openAuthModal = useCallback((mode: AuthModalMode) => {
    setAuthMode(mode);
    setAuthOpen(true);
  }, []);

  // Main 60fps scroll & timeline loop
  useEffect(() => {
    let tickRaf = 0;

    const readScroll = () => {
      const y = window.scrollY || document.documentElement.scrollTop;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      scrollTargetRef.current = clamp01(y / max);
      headerRef.current?.classList.toggle("scrolled", y > 24);
    };

    const onPointerMove = (e: PointerEvent) => {
      pointerRef.current.x = (e.clientX / window.innerWidth - 0.5) * 2;
      pointerRef.current.y = (e.clientY / window.innerHeight - 0.5) * 2;
    };

    const onUserInterrupt = () => {
      if (tourRunningRef.current) stopTour();
    };

    window.addEventListener("scroll", readScroll, { passive: true });
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("wheel", onUserInterrupt, { passive: true });
    window.addEventListener("touchstart", onUserInterrupt, { passive: true });

    readScroll();

    const tick = () => {
      tickRaf = requestAnimationFrame(tick);
      scrollSmoothRef.current = lerp(
        scrollSmoothRef.current,
        scrollTargetRef.current,
        reducedMotion ? 1 : 0.14,
      );
      const p = scrollSmoothRef.current;
      const isDesktop = window.innerWidth > 880;

      if (progressFillRef.current) {
        progressFillRef.current.style.width = `${(p * 100).toFixed(2)}%`;
      }
      if (hudPctRef.current) {
        hudPctRef.current.textContent = `${Math.round(p * 100)}%`;
      }

      if (isDesktop && !reducedMotion) {
        // ACT 1: Hero lifts & fades while workspace rises in 3D perspective
        const hP = getActProgress(heroSecRef.current);
        const copyFade = clamp01(hP / 0.42);
        if (heroCopyRef.current) {
          heroCopyRef.current.style.transform = `translate3d(0,${(-copyFade * 68).toFixed(
            1,
          )}px,0) scale(${lerp(1, 0.92, copyFade).toFixed(3)})`;
          heroCopyRef.current.style.opacity = `${(1 - copyFade * 1.15).toFixed(3)}`;
          heroCopyRef.current.style.pointerEvents = copyFade > 0.65 ? "none" : "auto";
        }

        const riseP = clamp01((hP - 0.18) / 0.55);
        const easeRise = 1 - Math.pow(1 - riseP, 3);
        if (productWindowRef.current) {
          productWindowRef.current.style.transform = `translate3d(0,${lerp(
            92,
            0,
            easeRise,
          ).toFixed(2)}vh,0) rotateX(${lerp(18, 0, easeRise).toFixed(2)}deg) scale(${lerp(
            0.88,
            1,
            easeRise,
          ).toFixed(3)})`;
          productWindowRef.current.style.opacity = clamp01(riseP * 2.2).toFixed(3);
        }

        // ACT 2: Code Scrub
        const iP = getActProgress(ingestSecRef.current);
        const pct = Math.round(iP * 100);
        if (ingestFillRef.current) {
          ingestFillRef.current.style.width = `${pct}%`;
        }
        if (ingestPercentRef.current) {
          ingestPercentRef.current.textContent = `${pct}% indexed`;
        }

        const litCount = Math.max(1, Math.ceil(iP * CODE_LINES.length));
        codeLineElsRef.current.forEach((line, idx) => {
          line?.classList.toggle("lit", idx < litCount);
        });
        if (codeSurfaceRef.current) {
          codeSurfaceRef.current.style.transform = `translate3d(0,${((0.5 - iP) * 24).toFixed(
            1,
          )}px,0)`;
        }
        if (ingestPanelRef.current) {
          ingestPanelRef.current.style.transform = `translate3d(0,${((iP - 0.5) * 24).toFixed(
            1,
          )}px,0)`;
        }

        // ACT 3: Source Separation
        const sP = getActProgress(sourcesSecRef.current);
        if (sourceDocCardRef.current) {
          sourceDocCardRef.current.style.transform = `translate3d(${(
            (1 - clamp01(sP / 0.35)) *
            -30
          ).toFixed(1)}px,0,0)`;
        }
        if (sourceWebCardRef.current) {
          sourceWebCardRef.current.style.transform = `translate3d(${(
            (1 - clamp01((sP - 0.2) / 0.35)) *
            30
          ).toFixed(1)}px,0,0)`;
        }

        if (webModeManualRef.current === null) {
          const autoWeb = sP >= 0.52;
          if (autoWeb !== webActiveRef.current) {
            webActiveRef.current = autoWeb;
            setWebModeActive(autoWeb);
          }
        }
      } else {
        // Ensure clean resets when viewport narrows or reducedMotion activates
        if (heroCopyRef.current) {
          heroCopyRef.current.style.transform = "";
          heroCopyRef.current.style.opacity = "";
          heroCopyRef.current.style.pointerEvents = "auto";
        }
        if (productWindowRef.current) {
          productWindowRef.current.style.transform = "";
          productWindowRef.current.style.opacity = "";
        }
        if (ingestFillRef.current) {
          ingestFillRef.current.style.width = "100%";
        }
        if (ingestPercentRef.current) {
          ingestPercentRef.current.textContent = "100% indexed";
        }
      }

      // Active waypoint detection
      let nextWp: WaypointId = "act-hero";
      const marker = window.innerHeight * 0.38;
      const secs: [WaypointId, HTMLElement | null][] = [
        ["act-hero", heroSecRef.current],
        ["act-ingest", ingestSecRef.current],
        ["act-sources", sourcesSecRef.current],
        ["act-privacy", privacySecRef.current],
      ];
      for (const [id, sec] of secs) {
        if (sec && sec.getBoundingClientRect().top <= marker) {
          nextWp = id;
        }
      }
      setActiveWaypoint((prev) => (prev === nextWp ? prev : nextWp));
    };

    tickRaf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(tickRaf);
      stopTour();
      window.removeEventListener("scroll", readScroll);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("wheel", onUserInterrupt);
      window.removeEventListener("touchstart", onUserInterrupt);
    };
  }, [reducedMotion, stopTour]);

  const handleSetDocOnly = () => {
    webModeManualRef.current = false;
    webActiveRef.current = false;
    setWebModeActive(false);
  };

  const handleSetDocWeb = () => {
    webModeManualRef.current = true;
    webActiveRef.current = true;
    setWebModeActive(true);
  };

  const handleTogglePurge = () => {
    const next = !purgedPreview;
    setPurgedPreview(next);
    if (next) {
      toast.success("Preview: workspace documents and history cleared.");
    }
  };

  const waypoints: { id: WaypointId; label: string }[] = [
    { id: "act-hero", label: "Overview" },
    { id: "act-ingest", label: "Context" },
    { id: "act-sources", label: "Sources" },
    { id: "act-privacy", label: "Privacy" },
  ];

  return (
    <div className="landing-root">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      <div className="lp-progress-track" aria-hidden="true">
        <div className="lp-progress-fill" ref={progressFillRef} />
      </div>

      <ThreeBackdrop
        theme={resolved}
        scrollProgressRef={scrollSmoothRef}
        pointerRef={pointerRef}
        webActiveRef={webActiveRef}
        reducedMotion={reducedMotion}
      />

      <div className="lp-scroll-hud" role="region" aria-label="Scroll timeline">
        <span>SCROLL</span>
        <span className="lp-hud-pct" ref={hudPctRef}>
          0%
        </span>
        <button type="button" className="lp-tour-btn" onClick={toggleTour}>
          {tourRunning ? "Pause" : "Play scroll"}
        </button>
      </div>

      <header className="lp-header" ref={headerRef}>
        <a href="#act-hero" className="lp-brand-link" aria-label="Contexta Home">
          <ContextaEmblem size="md" />
          <span>Contexta</span>
        </a>

        <nav className="lp-waypoint-nav" aria-label="Page sections">
          {waypoints.map((wp) => (
            <a
              key={wp.id}
              href={`#${wp.id}`}
              className={`lp-waypoint-link${activeWaypoint === wp.id ? " active" : ""}`}
            >
              {wp.label}
            </a>
          ))}
        </nav>

        <div className="lp-header-actions">
          {signedInEmail ? (
            <Link href="/dashboard" className="lp-text-btn">
              Open workspace &rarr;
            </Link>
          ) : (
            <button type="button" className="lp-text-btn" onClick={() => openAuthModal("signin")}>
              Sign in
            </button>
          )}
          <ThemeToggle className="w-[34px] h-[34px] rounded border-[var(--lp-edge)] bg-[var(--lp-panel)] text-[var(--lp-ink-sec)] hover:text-[var(--lp-doc-bright)] hover:border-[var(--lp-doc)]" />
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="lp-main">
        {/* ACT 1: MINIMAL 3D HERO -> RISING LIVE WORKSPACE */}
        <section className="lp-act-hero" id="act-hero" ref={heroSecRef}>
          <div className="lp-hero-sticky">
            <div className="lp-hero-copy" ref={heroCopyRef}>
              <div className="lp-kicker">Full-Context Answers</div>
              <h1 className="lp-h1">AI that understands your context</h1>
              <p className="lp-lead">
                Upload your documents. Ask anything. Get answers from them, and know when they come
                from the web.
              </p>
              <div className="lp-btn-row">
                <button type="button" className="lp-btn-primary" onClick={scrollToWorkspace}>
                  <span>Try the demo</span>
                  <span aria-hidden="true">&rarr;</span>
                </button>
                {signedInEmail ? (
                  <Link href="/dashboard" className="lp-btn-secondary">
                    Go to workspace
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="lp-btn-secondary"
                    onClick={() => openAuthModal("signup")}
                  >
                    Sign up
                  </button>
                )}
              </div>
            </div>

            <div className="lp-workspace-stage">
              <LiveWorkspaceWindow
                ref={productWindowRef}
                onFocusChatRef={(fn) => {
                  focusChatFnRef.current = fn;
                }}
              />
            </div>
          </div>
        </section>

        {/* ACT 2: PINNED CODE SCRUB */}
        <section className="lp-act-ingest" id="act-ingest" ref={ingestSecRef}>
          <div className="lp-ingest-sticky">
            <div className="lp-container">
              <div className="lp-split-grid">
                <div className="lp-code-surface" ref={codeSurfaceRef}>
                  <div className="lp-code-topbar">
                    <span>contexta.session.ts</span>
                    <span style={{ color: "var(--lp-doc-bright)" }}>WHOLE_DOCUMENT</span>
                  </div>
                  <pre className="lp-code-body">
                    {CODE_LINES.map((line, idx) => (
                      <span
                        key={idx}
                        ref={(el) => {
                          codeLineElsRef.current[idx] = el;
                        }}
                        className={`lp-code-line${idx === 0 ? " lit" : ""}`}
                      >
                        {line}
                      </span>
                    ))}
                  </pre>
                </div>

                <div className="lp-panel-card" ref={ingestPanelRef}>
                  <div className="lp-kicker">Complete Reading</div>
                  <h2 className="lp-h2">We read the whole document</h2>
                  <p className="lp-lead">
                    Add a PDF, DOCX or TXT file to a chat. Ask in your own words while Contexta
                    keeps every page, table, and clause in view together.
                  </p>

                  <div className="lp-meter-wrap">
                    <div className="lp-meter-head">
                      <span>ACTIVE CONTEXT WINDOW</span>
                      <span ref={ingestPercentRef}>0% indexed</span>
                    </div>
                    <div className="lp-meter-bar">
                      <div className="lp-meter-fill" ref={ingestFillRef} />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ACT 3: PINNED SOURCE SEPARATION */}
        <section className="lp-act-sources" id="act-sources" ref={sourcesSecRef}>
          <div className="lp-sources-sticky">
            <div className="lp-container">
              <div className="lp-sources-inner">
                <div className="lp-sources-top">
                  <div>
                    <div className="lp-kicker">Source Separation</div>
                    <h2 className="lp-h2">
                      Know what is in your files, and when the web answers
                    </h2>
                  </div>

                  <div className="lp-lens-controls" role="group" aria-label="Web search gate">
                    <button
                      type="button"
                      className={`lp-switch-btn${!webModeActive ? " active-doc" : ""}`}
                      onClick={handleSetDocOnly}
                    >
                      false (Docs only)
                    </button>
                    <button
                      type="button"
                      className={`lp-switch-btn${webModeActive ? " active-web" : ""}`}
                      onClick={handleSetDocWeb}
                    >
                      true (Docs + Web)
                    </button>
                  </div>
                </div>

                <div className="lp-sources-grid">
                  <article className="lp-source-card doc-plane" ref={sourceDocCardRef}>
                    <span className="lp-plane-badge doc">origin: document</span>
                    <p className="lp-answer-text">
                      Section 8.2 states that either party may opt out of automatic annual renewal by
                      sending written notice at least 45 days before the term ends.
                      <span className="lp-cite-pill lp-cite-doc">Vendor_MSA.docx &middot; §8.2</span>
                    </p>
                  </article>

                  <article
                    className={`lp-source-card web-plane${webModeActive ? "" : " web-off"}`}
                    ref={sourceWebCardRef}
                  >
                    <span className="lp-plane-badge web">
                      {webModeActive ? "origin: web (requested)" : "origin: web (paused)"}
                    </span>
                    <p className="lp-answer-text">
                      {webModeActive ? (
                        <>
                          B2B software agreements commonly use 30 to 60 day notice windows; 45 days
                          sits in the standard middle range.
                          <span className="lp-cite-pill lp-cite-web">Web</span>
                        </>
                      ) : (
                        <>
                          Contexta searches the web only when you ask. Toggle{" "}
                          <strong>true (Docs + Web)</strong> above or scroll past halfway to
                          illuminate the cyan web vector.
                        </>
                      )}
                    </p>
                  </article>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ACT 4: PRIVACY & OWNERSHIP */}
        <section className="lp-act-privacy" id="act-privacy" ref={privacySecRef}>
          <div className="lp-container">
            <div className="lp-split-grid">
              <div>
                <div className="lp-kicker">Your Data, Your Rules</div>
                <h2 className="lp-h2">Private by default, deletable at any time</h2>
                <p className="lp-lead">
                  Your documents are only used to answer your questions. Nothing is held hostage,
                  and you can delete your account and data whenever you choose.
                </p>
              </div>

              <div className="lp-vault-card">
                <div className="lp-vault-row">
                  <div>
                    <div className="lp-vault-label">document_scope</div>
                    <div className="lp-vault-sub">Used solely to answer your questions</div>
                  </div>
                  <span className={`lp-status-tag${purgedPreview ? " purged" : ""}`}>
                    {purgedPreview ? "0_files_stored" : "isolated"}
                  </span>
                </div>

                <div className="lp-vault-row">
                  <div>
                    <div className="lp-vault-label">external_web_lookup</div>
                    <div className="lp-vault-sub">Off until you explicitly ask</div>
                  </div>
                  <span className="lp-status-tag">opt_in</span>
                </div>

                <div className="lp-vault-row">
                  <div>
                    <div className="lp-vault-label">account_deletion</div>
                    <div className="lp-vault-sub">Immediate removal at any time</div>
                  </div>
                  <span className={`lp-status-tag${purgedPreview ? " purged" : ""}`}>
                    {purgedPreview ? "wiped" : "ready"}
                  </span>
                </div>

                <button type="button" className="lp-purge-btn" onClick={handleTogglePurge}>
                  {purgedPreview ? "Restore preview state" : "Preview instant data deletion"}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* ACT 5: CLOSE */}
        <section className="lp-act-close" id="act-close">
          <div className="lp-container">
            <div className="lp-kicker">Free Plan, No Card</div>
            <h2 className="lp-h2">Bring a document and ask your first question</h2>
            <p className="lp-lead">
              Jump straight into the live workspace above, or create a free account in seconds.
            </p>
            <div className="lp-btn-row">
              <button type="button" className="lp-btn-primary" onClick={scrollToWorkspace}>
                <span>Try the demo</span>
                <span aria-hidden="true">&rarr;</span>
              </button>
              {signedInEmail ? (
                <Link href="/dashboard" className="lp-btn-secondary">
                  Open workspace
                </Link>
              ) : (
                <button
                  type="button"
                  className="lp-btn-secondary"
                  onClick={() => openAuthModal("signup")}
                >
                  Sign up
                </button>
              )}
            </div>

            <footer className="lp-footer">
              Free plan, no card. Your documents are only used to answer your questions, and you can
              delete your account and data at any time.
            </footer>
          </div>
        </section>
      </main>

      <LandingAuthModal
        open={authOpen}
        mode={authMode}
        onModeChange={setAuthMode}
        onOpenChange={setAuthOpen}
      />
    </div>
  );
}
