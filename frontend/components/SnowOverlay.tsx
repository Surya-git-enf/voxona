"use client";

import type { CSSProperties } from "react";

const FLAKES = Array.from({ length: 42 }, (_, i) => {
  const left = ((i * 29 + 7) % 98) + 1;
  const size = 4 + (i % 5) * 2.2;
  const duration = 6.5 + (i % 6) * 1.4;
  const delay = -((i * 1.15) % 10);
  const drift = i % 2 === 0 ? 18 + (i % 4) * 10 : -(16 + (i % 4) * 9);
  const blur = i % 4 === 0 ? "1px" : "0px";
  const opacity = 0.55 + (i % 4) * 0.11;
  return { id: i, left, size, duration, delay, drift, blur, opacity };
});

export function SnowOverlay() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
    >
      {FLAKES.map((f) => {
        const style = {
          left: `${f.left}%`,
          width: `${f.size}px`,
          height: `${f.size}px`,
          backgroundColor: "rgba(255, 255, 255, 0.94)",
          boxShadow: "0 1px 4px rgba(148, 163, 184, 0.45), inset 0 -1px 1px rgba(203, 213, 225, 0.55)",
          filter: f.blur !== "0px" ? `blur(${f.blur})` : undefined,
          opacity: f.opacity,
          animationDuration: `${f.duration}s`,
          animationDelay: `${f.delay}s`,
          "--drift": `${f.drift}px`,
        } as CSSProperties;
        return <span key={f.id} className="snow-flake" style={style} />;
      })}
    </div>
  );
}
