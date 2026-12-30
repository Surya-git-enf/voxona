"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { WaveformOverlay } from "./WaveformLoader";

export function NavigationWave() {
  const pathname = usePathname();
  const [switching, setSwitching] = useState(false);
  const timerRef = useRef<number | null>(null);

  // Clear loader as soon as the route finishes switching
  useEffect(() => {
    setSwitching(false);
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, [pathname]);

  useEffect(() => {
    const startTransition = () => {
      setSwitching(true);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      // Safety fallback in case navigation is aborted
      timerRef.current = window.setTimeout(() => {
        setSwitching(false);
        timerRef.current = null;
      }, 8000);
    };

    const handleClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const anchor = target?.closest("a");
      if (!anchor) return;

      const href = anchor.getAttribute("href");
      if (
        !href ||
        anchor.target === "_blank" ||
        anchor.hasAttribute("download") ||
        href.startsWith("#") ||
        href.startsWith("mailto:") ||
        href.startsWith("tel:")
      ) {
        return;
      }

      try {
        const url = new URL(anchor.href, window.location.href);
        if (url.origin !== window.location.origin) return;
        // Skip same-page links and /dashboard (which displays its own shimmer skeleton)
        if (url.pathname === pathname) return;
        if (url.pathname === "/dashboard") return;
        startTransition();
      } catch {
        // Ignore malformed hrefs
      }
    };

    document.addEventListener("click", handleClick, true);
    window.addEventListener("voxona:nav-start", startTransition);

    return () => {
      document.removeEventListener("click", handleClick, true);
      window.removeEventListener("voxona:nav-start", startTransition);
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [pathname]);

  if (!switching) return null;
  return <WaveformOverlay />;
}
