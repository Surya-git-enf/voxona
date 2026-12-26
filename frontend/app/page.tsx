"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";

const SPLASH_KEY = "voxona_splash_seen";

export default function HomePage() {
  const [showSplash, setShowSplash] = useState(true);
  const [splashExiting, setSplashExiting] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(SPLASH_KEY)) {
        setShowSplash(false);
        return;
      }
      sessionStorage.setItem(SPLASH_KEY, "1");
    } catch {
      // ignore storage errors
    }

    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setShowSplash(false);
      return;
    }

    const exitTimer = window.setTimeout(() => setSplashExiting(true), 1200);
    const hideTimer = window.setTimeout(() => setShowSplash(false), 1650);
    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(hideTimer);
    };
  }, []);

  return (
    <div className="min-h-screen flex flex-col">
      {/* Centered blur-to-sharp loading intro that transitions smoothly into Home */}
      {showSplash && (
        <div
          aria-hidden="true"
          className={[
            "fixed inset-0 z-50 flex flex-col items-center justify-center bg-[var(--bg)] px-6 text-center transition-opacity duration-500",
            splashExiting ? "opacity-0 pointer-events-none" : "opacity-100",
          ].join(" ")}
        >
          <h1 className="hero-blur-zoom font-serif text-6xl sm:text-8xl font-medium leading-[1.02] tracking-tight text-[var(--ink)]">
            Voxona
          </h1>
          <p className="hero-blur-zoom-delay mt-2 font-sans text-lg sm:text-2xl font-normal text-[var(--ink-muted)] tracking-tight">
            an AI voice lab
          </p>
        </div>
      )}

      <AppHeader />

      <main className="flex-1">
        <section className="max-w-xl mx-auto px-4 py-12 sm:py-20 space-y-10">
          <div className="space-y-2 text-center sm:text-left">
            <h1 className="hero-blur-zoom font-serif text-6xl sm:text-7xl font-medium leading-[1.02] tracking-tight text-[var(--ink)]">
              Voxona
            </h1>
            <p className="hero-blur-zoom-delay font-sans text-lg sm:text-xl font-normal text-[var(--ink-muted)] tracking-tight">
              an AI voice lab
            </p>
            <p className="pt-4 text-sm sm:text-base text-[var(--ink-muted)] leading-relaxed animate-fade-in">
              Generate two Indian-language voices in random order across{" "}
              <strong className="font-medium text-[var(--ink)]">11 languages</strong>. Rate 5 quick
              qualities, wipe the snow to reveal the models, and download the take you love.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-3 border-y border-[var(--border)] py-5 text-center sm:text-left animate-fade-in">
            <div className="space-y-1">
              <div className="font-mono text-[11px] text-[var(--accent)] tabular-nums">01</div>
              <div className="text-base font-semibold text-[var(--ink)]">Generate</div>
              <p className="text-[11px] text-[var(--ink-soft)] leading-snug">
                Pick language, voice &amp; text on one screen
              </p>
            </div>
            <div className="space-y-1">
              <div className="font-mono text-[11px] text-[var(--accent)] tabular-nums">02</div>
              <div className="text-base font-semibold text-[var(--ink)]">Choose</div>
              <p className="text-[11px] text-[var(--ink-soft)] leading-snug">
                Hear A vs B with hidden labels &amp; rate 5 stars
              </p>
            </div>
            <div className="space-y-1">
              <div className="font-mono text-[11px] text-[var(--accent)] tabular-nums">03</div>
              <div className="text-base font-semibold text-[var(--ink)]">Download</div>
              <p className="text-[11px] text-[var(--ink-soft)] leading-snug">
                Wipe snow to reveal models &amp; save audio
              </p>
            </div>
          </div>

          <div className="space-y-3 animate-fade-in">
            <Link
              href="/generate"
              id="welcome-start-btn"
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--ink)] px-6 py-4 text-base font-medium text-white hover:bg-[var(--accent)] transition-colors"
            >
              Generate free
              <ArrowRight className="h-4 w-4" />
            </Link>
            <p className="text-center text-xs text-[var(--ink-soft)]">
              No sign-up required · With Sarvam AI
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
