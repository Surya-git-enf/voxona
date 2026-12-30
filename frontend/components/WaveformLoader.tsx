import type { CSSProperties } from "react";

type WaveformSize = "sm" | "md" | "lg";

const SIZE_VARS: Record<WaveformSize, CSSProperties> = {
  sm: {
    "--wave-height": "28px",
    "--wave-bar-w": "3.5px",
    "--wave-gap": "3px",
    "--wave-min-h": "7px",
    "--wave-max-h": "24px",
  } as CSSProperties,
  md: {
    "--wave-height": "48px",
    "--wave-bar-w": "5.5px",
    "--wave-gap": "4.5px",
    "--wave-min-h": "12px",
    "--wave-max-h": "44px",
  } as CSSProperties,
  lg: {
    "--wave-height": "72px",
    "--wave-bar-w": "7.5px",
    "--wave-gap": "6px",
    "--wave-min-h": "16px",
    "--wave-max-h": "64px",
  } as CSSProperties,
};

type WaveformLoaderProps = {
  size?: WaveformSize;
  label?: string;
  className?: string;
};

export function WaveformLoader({
  size = "md",
  label,
  className = "",
}: WaveformLoaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label || "Loading"}
      className={["inline-flex flex-col items-center justify-center gap-3", className].join(" ")}
    >
      <div className="vox-wave" style={SIZE_VARS[size]} aria-hidden="true">
        {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
          <span
            key={i}
            className="vox-bar"
            style={{ "--i": i } as CSSProperties}
          />
        ))}
      </div>
      {label ? (
        <span className="text-xs sm:text-sm font-medium tracking-tight text-[var(--ink-muted)]">
          {label}
        </span>
      ) : (
        <span className="sr-only">Loading…</span>
      )}
    </div>
  );
}

type WaveformOverlayProps = {
  label?: string;
  sublabel?: string;
};

export function WaveformOverlay({ label, sublabel }: WaveformOverlayProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg)]/82 backdrop-blur-[3px] px-4"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center justify-center gap-3 text-center">
        <WaveformLoader size="lg" />
        {label && (
          <p className="text-sm sm:text-base font-medium text-[var(--ink)] tracking-tight">
            {label}
          </p>
        )}
        {sublabel && (
          <p className="text-xs text-[var(--ink-soft)] max-w-xs">{sublabel}</p>
        )}
      </div>
    </div>
  );
}
