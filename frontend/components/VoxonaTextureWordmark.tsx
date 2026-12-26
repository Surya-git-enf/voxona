"use client";

import { useEffect, useState } from "react";

// Alternating monochrome + color sound art textures (8 total)
const TEXTURES = [
  "/textures/smoke.webp",
  "/textures/spectrum.webp",
  "/textures/ripple.webp",
  "/textures/horizon.webp",
  "/textures/dunes.webp",
  "/textures/cosmos.webp",
  "/textures/galaxy.webp",
  "/textures/lotus.webp",
];

// 1.1x speed (~909ms per texture instead of 1000ms)
const INTERVAL_MS = Math.round(1000 / 1.1);

/**
 * Large outlined "VOXONA" editorial wordmark filled with 8 rotating sound/art
 * textures at 1.1x speed inside the letterforms.
 */
export function VoxonaTextureWordmark() {
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;

    const timer = window.setInterval(() => {
      setIdx((prev) => (prev + 1) % TEXTURES.length);
    }, INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="w-full select-none" role="img" aria-label="Voxona">
      <svg
        viewBox="0 0 920 190"
        className="w-full h-auto block overflow-visible"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <clipPath id="voxona-wordmark-clip">
            <text
              x="460"
              y="148"
              textAnchor="middle"
              fontFamily="var(--font-ui-serif), Georgia, serif"
              fontWeight="700"
              fontSize="168"
              letterSpacing="10"
            >
              VOXONA
            </text>
          </clipPath>
        </defs>

        {/* All 8 textures pre-stacked inside the letters for zero-flicker 1.1x switching */}
        <g clipPath="url(#voxona-wordmark-clip)">
          <rect x="0" y="0" width="920" height="190" fill="#181715" />
          {TEXTURES.map((src, i) => (
            <image
              key={src}
              href={src}
              x="0"
              y="-15"
              width="920"
              height="220"
              preserveAspectRatio="xMidYMid slice"
              style={{
                opacity: i === idx ? 1 : 0,
                transition: "opacity 200ms ease-in-out",
              }}
            />
          ))}
        </g>

        {/* Razor-sharp ink outline framing the textured letterforms */}
        <text
          x="460"
          y="148"
          textAnchor="middle"
          fill="none"
          stroke="#181715"
          strokeWidth="3.2"
          strokeLinejoin="round"
          fontFamily="var(--font-ui-serif), Georgia, serif"
          fontWeight="700"
          fontSize="168"
          letterSpacing="10"
        >
          VOXONA
        </text>
      </svg>
    </div>
  );
}
