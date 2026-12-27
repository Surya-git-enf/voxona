"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

type LetterRiseTextProps = {
  text: string;
  className?: string;
  delayMs?: number;
  staggerMs?: number;
  /** If true, waits for scroll into view; if false, animates once ready is true */
  onScroll?: boolean;
  ready?: boolean;
  as?: "p" | "h2" | "h3" | "div" | "span";
};

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);
  return reduced;
}

/**
 * Splits text by word (so lines never break mid-word) and animates each letter
 * rising cleanly out of an overflow mask on scroll or entry.
 */
export function LetterRiseText({
  text,
  className = "",
  delayMs = 0,
  staggerMs = 24,
  onScroll = true,
  ready = true,
  as: Tag = "div",
}: LetterRiseTextProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const reduced = usePrefersReducedMotion();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (reduced) {
      setVisible(true);
      return;
    }
    if (!ready) return;

    if (!onScroll) {
      const id = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(id);
    }

    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.15, rootMargin: "0px 0px -6% 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [onScroll, ready, reduced]);

  const words = text.split(" ");
  let charIndex = 0;

  return (
    <Tag
      ref={ref as React.RefObject<never>}
      aria-label={text}
      className={className}
    >
      {words.map((word, wIdx) => {
        const chars = Array.from(word);
        const startIdx = charIndex;
        charIndex += chars.length + 1;

        return (
          <span
            key={`${word}-${wIdx}`}
            aria-hidden="true"
            className="inline-block whitespace-nowrap"
          >
            {chars.map((ch, cIdx) => {
              const step = startIdx + cIdx;
              return (
                <span
                  key={`${wIdx}-${cIdx}`}
                  className="inline-block overflow-hidden align-bottom"
                >
                  <span
                    className={[
                      "letter-rise-char inline-block",
                      visible ? "is-visible" : "",
                    ].join(" ")}
                    style={{
                      transitionDelay: `${delayMs + Math.min(step * staggerMs, 520)}ms`,
                    }}
                  >
                    {ch}
                  </span>
                </span>
              );
            })}
            {wIdx < words.length - 1 ? "\u00A0" : null}
          </span>
        );
      })}
    </Tag>
  );
}

type ScrollZoomProps = {
  children: ReactNode;
  className?: string;
  minScale?: number;
};

/**
 * Scroll-linked zoom-in wrapper: smoothly scales from minScale -> 1.0 and lifts
 * into its resting position as the element scrolls up into the viewport.
 */
export function ScrollZoom({
  children,
  className = "",
  minScale = 0.84,
}: ScrollZoomProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const reduced = usePrefersReducedMotion();
  const [progress, setProgress] = useState(1);

  useEffect(() => {
    if (reduced) {
      setProgress(1);
      return;
    }

    let rafId = 0;

    const update = () => {
      rafId = 0;
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;

      // Start zooming when element top enters 102% of viewport,
      // finish sharply at 1.0 by the time top reaches 72% of viewport.
      const start = vh * 1.02;
      const end = vh * 0.72;
      const raw = (start - rect.top) / Math.max(1, start - end);
      const clamped = Math.max(0, Math.min(1, raw));
      // Ease-out cubic for crisp physical snap into place
      const eased = 1 - Math.pow(1 - clamped, 3);
      setProgress(eased);
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(update);
    };

    // Set initial state immediately (avoid flash at wrong scale)
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [reduced]);

  const scale = reduced ? 1 : minScale + (1 - minScale) * progress;
  const translateY = reduced ? 0 : (1 - progress) * 26;
  const opacity = reduced ? 1 : 0.25 + 0.75 * progress;

  return (
    <div
      ref={ref}
      className={className}
      style={{
        transform: `translate3d(0, ${translateY.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`,
        opacity: Number(opacity.toFixed(3)),
        transformOrigin: "center center",
        willChange: "transform, opacity",
      }}
    >
      {children}
    </div>
  );
}
