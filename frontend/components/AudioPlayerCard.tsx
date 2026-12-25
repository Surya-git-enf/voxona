"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Pause, Play, RotateCcw } from "lucide-react";

type AudioPlayerCardProps = {
  id: string;
  label: string;
  sublabel?: string;
  src: string;
  isActive: boolean;
  listened: boolean;
  compact?: boolean;
  highlight?: boolean;
  onPlayRequest: (id: string) => void;
  onListened: (id: string) => void;
};

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function AudioPlayerCard({
  id,
  label,
  sublabel,
  src,
  isActive,
  listened,
  compact = false,
  highlight = false,
  onPlayRequest,
  onListened,
}: AudioPlayerCardProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState(false);

  // Pause automatically when another clip starts playing
  useEffect(() => {
    if (!isActive && audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
  }, [isActive]);

  // Reset state cleanly if URL changes
  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setError(false);
  }, [src]);

  async function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    setError(false);
    if (el.paused) {
      onPlayRequest(id);
      try {
        await el.play();
      } catch {
        setError(true);
      }
    } else {
      el.pause();
    }
  }

  function replay() {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = 0;
    onPlayRequest(id);
    el.play().catch(() => setError(true));
  }

  const pct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      className={[
        "rounded-2xl border bg-[var(--surface)] transition-colors",
        compact ? "p-3.5" : "p-5",
        highlight
          ? "border-[var(--accent)] bg-[var(--accent-soft)]/45"
          : isActive && playing
            ? "border-[var(--border-strong)]"
            : "border-[var(--border)]",
      ].join(" ")}
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onPlay={() => {
          setPlaying(true);
          onListened(id);
        }}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          onListened(id);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onError={() => {
          setError(true);
          setPlaying(false);
        }}
      />

      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className={compact ? "text-sm font-semibold" : "text-base font-semibold"}>
              {label}
            </span>
            {listened && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--sage-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--sage)]">
                <Check className="h-3 w-3" /> Listened
              </span>
            )}
          </div>
          {sublabel && (
            <p className="text-xs text-[var(--ink-soft)] truncate mt-0.5">{sublabel}</p>
          )}
        </div>
        <span className="font-mono text-xs text-[var(--ink-muted)] tabular-nums shrink-0">
          {formatTime(currentTime)} / {formatTime(duration)}
        </span>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          id={`play-${id}`}
          onClick={togglePlay}
          aria-label={playing ? `Pause ${label}` : `Play ${label}`}
          className={[
            "inline-flex shrink-0 items-center justify-center rounded-full bg-[var(--ink)] text-white transition-transform active:scale-95 hover:bg-[var(--accent)] cursor-pointer",
            compact ? "h-11 w-11" : "h-14 w-14",
            playing ? "!bg-[var(--accent)]" : "",
          ].join(" ")}
        >
          {playing ? (
            <Pause className={compact ? "h-4 w-4" : "h-5 w-5"} />
          ) : (
            <Play className={compact ? "h-4 w-4 translate-x-0.5" : "h-5 w-5 translate-x-0.5"} />
          )}
        </button>

        <div className="flex-1 min-w-0">
          <button
            type="button"
            aria-label={`Seek ${label}`}
            onClick={(e) => {
              const el = audioRef.current;
              if (!el || !duration) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              el.currentTime = ratio * duration;
              setCurrentTime(el.currentTime);
            }}
            className="w-full py-3 cursor-pointer group"
          >
            <div className="h-2 w-full rounded-full bg-[var(--surface-muted)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-100"
                style={{ width: `${pct}%` }}
              />
            </div>
          </button>
        </div>

        <button
          type="button"
          id={`replay-${id}`}
          onClick={replay}
          aria-label={`Replay ${label}`}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border)] text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink)] cursor-pointer transition-colors"
        >
          <RotateCcw className="h-4 w-4" />
        </button>
      </div>

      {error && (
        <p className="mt-2 text-xs text-red-700">
          Audio failed to load. Check your connection and tap Play again.
        </p>
      )}
    </div>
  );
}
