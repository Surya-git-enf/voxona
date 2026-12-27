"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowRight } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { LetterRiseText, ScrollZoom } from "@/components/ScrollReveal";
import { VoxonaLogo } from "@/components/VoxonaLogo";
import { VoxonaTextureWordmark } from "@/components/VoxonaTextureWordmark";

const SPLASH_KEY = "voxona_splash_seen_v2";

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

    const exitTimer = window.setTimeout(() => setSplashExiting(true), 1350);
    const hideTimer = window.setTimeout(() => setShowSplash(false), 1800);
    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(hideTimer);
    };
  }, []);

  const heroReady = !showSplash || splashExiting;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Centered pill-rise splash assembling the 14-pill Voxona V mark */}
      {showSplash && (
        <div
          aria-hidden="true"
          className={[
            "fixed inset-0 z-50 flex flex-col items-center justify-center bg-[var(--bg)] px-6 text-center transition-opacity duration-500",
            splashExiting ? "opacity-0 pointer-events-none" : "opacity-100",
          ].join(" ")}
        >
          <VoxonaLogo size={96} animated className="text-[var(--ink)]" />
          <p className="mt-5 font-sans text-xs font-medium uppercase tracking-[0.28em] text-[var(--ink-soft)] animate-fade-in">
            Voxona
          </p>
        </div>
      )}

      <AppHeader />

      <main className="flex-1">
        {/* Band 1: Hero wordmark + letter-rise subtitle */}
        <section className="max-w-xl mx-auto px-4 min-h-[72svh] flex flex-col justify-center py-12 sm:py-16 space-y-4 text-center sm:text-left">
          <h1 className="sr-only">Voxona</h1>
          <div className="max-w-[560px] mx-auto sm:mx-0 w-full">
            <VoxonaTextureWordmark />
          </div>

          <LetterRiseText
            as="p"
            text="an AI voice lab"
            onScroll={false}
            ready={heroReady}
            delayMs={80}
            staggerMs={32}
            className="font-sans text-lg sm:text-xl font-normal text-[var(--ink-muted)] tracking-tight"
          />

          <p className="pt-2 text-sm sm:text-base text-[var(--ink-muted)] leading-relaxed animate-fade-in">
            Generate two Indian-language voices in random order across{" "}
            <strong className="font-medium text-[var(--ink)]">11 languages</strong>. Rate 5 quick
            qualities, wipe the snow to reveal the models, and download the take you love.
          </p>

          <div className="pt-8 flex justify-center sm:justify-start">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--ink-soft)]">
              Scroll to explore
              <ArrowDown className="h-3.5 w-3.5 animate-bounce" />
            </span>
          </div>
        </section>

        {/* Band 2: Scroll-triggered letter-rise steps + scroll-zoom CTA button */}
        <section className="max-w-xl mx-auto px-4 pt-6 pb-24 sm:pb-32 space-y-12">
          <div className="space-y-2 text-center sm:text-left">
            <LetterRiseText
              as="h2"
              text="How it works"
              staggerMs={28}
              className="font-serif text-2xl sm:text-3xl font-medium tracking-tight text-[var(--ink)]"
            />
            <LetterRiseText
              as="p"
              text="Three quick steps from script to clean studio audio."
              delayMs={120}
              staggerMs={12}
              className="text-sm text-[var(--ink-muted)]"
            />
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-3 border-y border-[var(--border)] py-6 text-center sm:text-left">
            <div className="space-y-1">
              <div className="font-mono text-[11px] text-[var(--accent)] tabular-nums">01</div>
              <LetterRiseText
                as="div"
                text="Generate"
                delayMs={40}
                staggerMs={28}
                className="text-base font-semibold text-[var(--ink)]"
              />
              <p className="text-[11px] text-[var(--ink-soft)] leading-snug">
                Pick language, voice &amp; text on one screen
              </p>
            </div>
            <div className="space-y-1">
              <div className="font-mono text-[11px] text-[var(--accent)] tabular-nums">02</div>
              <LetterRiseText
                as="div"
                text="Choose"
                delayMs={140}
                staggerMs={28}
                className="text-base font-semibold text-[var(--ink)]"
              />
              <p className="text-[11px] text-[var(--ink-soft)] leading-snug">
                Hear A vs B with hidden labels &amp; rate 5 stars
              </p>
            </div>
            <div className="space-y-1">
              <div className="font-mono text-[11px] text-[var(--accent)] tabular-nums">03</div>
              <LetterRiseText
                as="div"
                text="Download"
                delayMs={240}
                staggerMs={24}
                className="text-base font-semibold text-[var(--ink)]"
              />
              <p className="text-[11px] text-[var(--ink-soft)] leading-snug">
                Wipe snow to reveal models &amp; save audio
              </p>
            </div>
          </div>

          <ScrollZoom minScale={0.82} className="space-y-3">
            <Link
              href="/generate"
              id="welcome-start-btn"
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--ink)] px-6 py-4 text-base font-medium text-white hover:bg-[var(--accent)] transition-colors shadow-sm"
            >
              Generate free
              <ArrowRight className="h-4 w-4" />
            </Link>
            <p className="text-center text-xs text-[var(--ink-soft)]">
              No sign-up required · With Sarvam AI
            </p>
          </ScrollZoom>
        </section>
      </main>
    </div>
  );
}
