"use client";

import type { CSSProperties } from "react";

const FLAKES = Array.from({ length: 44 }, (_, i) => {
  const left = ((i * 29 + 7) % 98) + 1;
  const size = 4.5 + (i % 5) * 2.2;
  const duration = 6.5 + (i % 6) * 1.4;
  const delay = -((i * 1.15) % 10);
  const drift = i % 2 === 0 ? 18 + (i % 4) * 10 : -(16 + (i % 4) * 9);
  const blur = i % 4 === 0 ? "0.8px" : "0px";
  const opacity = 0.72 + (i % 4) * 0.08;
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
          backgroundColor: "#ffffff",
          boxShadow: "0 1px 3px rgba(24, 23, 21, 0.09)",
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
