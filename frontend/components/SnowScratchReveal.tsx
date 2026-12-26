"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Snowflake } from "lucide-react";

type SnowScratchRevealProps = {
  text: string;
  id?: string;
  onRevealed?: () => void;
};

/**
 * Interactive pure-white snow layer covering a model name on the /reveal screen.
 * Users wipe across it (touch drag on mobile or mouse drag on desktop) to uncover the name.
 */
export function SnowScratchReveal({ text, id, onRevealed }: SnowScratchRevealProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const strokeCountRef = useRef(0);
  const [revealed, setRevealed] = useState(false);

  const paintSnow = useCallback(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas || revealed) return;

    const rect = container.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = rect.width;
    const h = rect.height;

    // Pure warm snow-white blanket (no blue/ice tint)
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(0.65, "#fdfcfa");
    grad.addColorStop(1, "#f7f4ef");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Plush white snow mounds along edges for tactile pile texture
    for (let i = 0; i < 20; i++) {
      const mx = (i / 19) * w + ((i * 19) % 11) - 5;
      const my = i % 2 === 0 ? 4 + (i % 4) * 2 : h - 4 - (i % 4) * 2;
      const r = 10 + (i % 5) * 4;
      const mound = ctx.createRadialGradient(mx, my - r * 0.2, 1, mx, my, r);
      mound.addColorStop(0, "#ffffff");
      mound.addColorStop(1, "rgba(244, 240, 233, 0.55)");
      ctx.fillStyle = mound;
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fine white powdery specks with delicate warm depth
    for (let i = 0; i < 70; i++) {
      const sx = ((i * 73) % 97) * (w / 100) + 2;
      const sy = ((i * 41) % 89) * (h / 100) + 2;
      const sr = 1 + (i % 3) * 0.9;
      ctx.fillStyle =
        i % 3 === 0 ? "#ffffff" : "rgba(214, 208, 196, 0.28)";
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft warm-neutral hint text baked into the snow
    ctx.fillStyle = "#857f73";
    ctx.font = "500 12px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Wipe snow to reveal", w / 2, h / 2);
  }, [revealed]);

  useEffect(() => {
    paintSnow();
    window.addEventListener("resize", paintSnow);
    return () => window.removeEventListener("resize", paintSnow);
  }, [paintSnow]);

  const finishReveal = useCallback(() => {
    setRevealed(true);
    onRevealed?.();
  }, [onRevealed]);

  const checkCleared = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || revealed) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { width, height } = canvas;
    if (!width || !height) return;

    try {
      const pixels = ctx.getImageData(0, 0, width, height).data;
      let cleared = 0;
      let total = 0;
      const step = 16;
      for (let i = 3; i < pixels.length; i += step) {
        total++;
        if (pixels[i] < 120) cleared++;
      }
      if (total > 0 && cleared / total >= 0.45) {
        finishReveal();
      }
    } catch {
      // ignore readback errors
    }
  }, [finishReveal, revealed]);

  const eraseAt = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.save();
    ctx.globalCompositeOperation = "destination-out";

    const brushRadius = 24;
    const drawBrush = (bx: number, by: number) => {
      const g = ctx.createRadialGradient(bx, by, brushRadius * 0.35, bx, by, brushRadius);
      g.addColorStop(0, "rgba(0,0,0,1)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, by, brushRadius, 0, Math.PI * 2);
      ctx.fill();
    };

    const prev = lastPointRef.current;
    if (prev) {
      const dx = x - prev.x;
      const dy = y - prev.y;
      const dist = Math.hypot(dx, dy);
      const steps = Math.max(1, Math.ceil(dist / 6));
      for (let s = 1; s <= steps; s++) {
        drawBrush(prev.x + (dx * s) / steps, prev.y + (dy * s) / steps);
      }
    } else {
      drawBrush(x, y);
    }

    ctx.restore();
    lastPointRef.current = { x, y };
    strokeCountRef.current += 1;
  }, []);

  return (
    <div className="space-y-1.5">
      <div
        ref={containerRef}
        id={id}
        className="relative h-14 w-full overflow-hidden rounded-xl border border-[var(--border)] bg-[#faf8f4] shadow-[inset_0_1px_2px_rgba(24,23,21,0.04)] flex items-center justify-center select-none"
      >
        <div
          className={[
            "font-mono text-base sm:text-lg font-semibold tracking-tight text-[var(--ink)] px-3 transition-transform duration-300",
            revealed ? "scale-100" : "scale-[0.98]",
          ].join(" ")}
        >
          {text}
        </div>

        <canvas
          ref={canvasRef}
          aria-label="Snow covering model name. Swipe or drag to reveal."
          style={{ touchAction: "none" }}
          onPointerDown={(e) => {
            if (revealed) return;
            drawingRef.current = true;
            lastPointRef.current = null;
            e.currentTarget.setPointerCapture(e.pointerId);
            eraseAt(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (!drawingRef.current || revealed) return;
            eraseAt(e.clientX, e.clientY);
            if (strokeCountRef.current % 6 === 0) checkCleared();
          }}
          onPointerUp={() => {
            drawingRef.current = false;
            lastPointRef.current = null;
            checkCleared();
          }}
          onPointerCancel={() => {
            drawingRef.current = false;
            lastPointRef.current = null;
            checkCleared();
          }}
          className={[
            "absolute inset-0 h-full w-full cursor-grab active:cursor-grabbing transition-opacity duration-500",
            revealed ? "opacity-0 pointer-events-none" : "opacity-100",
          ].join(" ")}
        />
      </div>

      {!revealed && (
        <div className="flex items-center justify-between text-[11px] text-[var(--ink-soft)] px-0.5">
          <span className="inline-flex items-center gap-1">
            <Snowflake className="h-3 w-3 text-[var(--ink-soft)]" />
            Drag across the snow to uncover
          </span>
          <button
            type="button"
            onClick={finishReveal}
            className="font-medium text-[var(--accent)] hover:underline cursor-pointer"
          >
            Reveal
          </button>
        </div>
      )}
    </div>
  );
}
