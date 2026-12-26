"use client";

import type { CSSProperties } from "react";

const FLAKES = Array.from({ length: 28 }, (_, i) => {
  const left = ((i * 37) % 98) + 1;
  const size = 4 + (i % 4) * 2;
  const duration = 7 + (i % 5) * 1.6;
  const delay = -((i * 1.3) % 9);
  const drift = i % 2 === 0 ? 22 + (i % 3) * 10 : -(18 + (i % 3) * 10);
  const shade = i % 3 === 0 ? "rgba(194, 65, 12, 0.18)" : "rgba(120, 113, 108, 0.28)";
  return { id: i, left, size, duration, delay, drift, shade };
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
          backgroundColor: f.shade,
          animationDuration: `${f.duration}s`,
          animationDelay: `${f.delay}s`,
          "--drift": `${f.drift}px`,
        } as CSSProperties;
        return <span key={f.id} className="snow-flake" style={style} />;
      })}
    </div>
  );
}
