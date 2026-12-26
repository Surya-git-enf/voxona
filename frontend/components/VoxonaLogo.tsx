"use client";

import type { CSSProperties } from "react";

// Exact symmetrical 14-pill geometry matching the Voxona V mark (viewBox 0 0 100 100)
const PILLS = [
  { x: 0.0, y: 0.0, w: 4.5, h: 55.9, order: 6 },
  { x: 7.2, y: 8.9, w: 4.5, h: 54.3, order: 5 },
  { x: 14.6, y: 18.7, w: 4.5, h: 51.9, order: 4 },
  { x: 21.9, y: 30.4, w: 4.5, h: 47.5, order: 3 },
  { x: 29.2, y: 44.3, w: 4.5, h: 40.8, order: 2 },
  { x: 36.5, y: 58.1, w: 4.5, h: 34.4, order: 1 },
  { x: 43.9, y: 70.8, w: 4.5, h: 29.2, order: 0 },
  { x: 51.6, y: 70.8, w: 4.5, h: 29.2, order: 0 },
  { x: 59.0, y: 58.1, w: 4.5, h: 34.4, order: 1 },
  { x: 66.3, y: 44.3, w: 4.5, h: 40.8, order: 2 },
  { x: 73.6, y: 30.4, w: 4.5, h: 47.5, order: 3 },
  { x: 80.9, y: 18.7, w: 4.5, h: 51.9, order: 4 },
  { x: 88.3, y: 8.9, w: 4.5, h: 54.3, order: 5 },
  { x: 95.5, y: 0.0, w: 4.5, h: 55.9, order: 6 },
];

type VoxonaLogoProps = {
  className?: string;
  size?: number;
  animated?: boolean;
};

export function VoxonaLogo({ className = "", size = 28, animated = false }: VoxonaLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="-2 -2 104 104"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Voxona"
      className={className}
    >
      {PILLS.map((p, i) => (
        <rect
          key={i}
          x={p.x}
          y={p.y}
          width={p.w}
          height={p.h}
          rx={p.w / 2}
          fill="currentColor"
          className={animated ? "voxona-pill-rise" : undefined}
          style={
            animated
              ? ({
                  animationDelay: `${p.order * 75}ms`,
                } as CSSProperties)
              : undefined
          }
        />
      ))}
    </svg>
  );
}
