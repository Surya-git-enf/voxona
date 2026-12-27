"use client";

import { Check, Star } from "lucide-react";
import {
  FAILURE_TAGS,
  METRIC_META,
  type FailureTag,
  type MetricKey,
  type RatingsState,
} from "@/lib/types";

type RatingControlsProps = {
  sideLabel: string;
  ratings: RatingsState;
  tags?: FailureTag[];
  showTags?: boolean;
  onChangeRating: (key: MetricKey, value: number) => void;
  onToggleTag?: (tag: FailureTag) => void;
};

export function RatingControls({
  sideLabel,
  ratings,
  tags = [],
  showTags = true,
  onChangeRating,
  onToggleTag,
}: RatingControlsProps) {
  const completedCount = METRIC_META.filter((m) => ratings[m.key] !== null).length;
  const allDone = completedCount === METRIC_META.length;

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-5">
      <div className="flex items-center justify-between border-b border-[var(--border)] pb-3 gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-[var(--ink)]">Rate {sideLabel}</h3>
          <span
            className={[
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums",
              allDone
                ? "bg-[var(--sage-soft)] text-[var(--sage)]"
                : "bg-[var(--surface-muted)] text-[var(--ink-muted)]",
            ].join(" ")}
          >
            {allDone && <Check className="h-3 w-3" />}
            {completedCount}/{METRIC_META.length}
          </span>
        </div>
        <span className="font-mono text-[11px] text-[var(--ink-soft)]">All required</span>
      </div>

      <div className="space-y-3.5">
        {METRIC_META.map((m) => {
          const current = ratings[m.key];
          return (
            <div key={m.key} className="flex items-center justify-between gap-2 sm:gap-3">
              <div className="min-w-0">
                <div className="text-sm font-medium text-[var(--ink)]">{m.label}</div>
                <div className="text-[11px] text-[var(--ink-soft)] leading-tight">{m.hint}</div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <div
                  className="flex items-center gap-0.5"
                  role="radiogroup"
                  aria-label={`${sideLabel} ${m.label}`}
                >
                  {[1, 2, 3, 4, 5].map((val) => {
                    const filled = current !== null && val <= current;
                    return (
                      <button
                        key={val}
                        type="button"
                        role="radio"
                        aria-checked={current === val}
                        aria-label={`${m.label} ${val} out of 5`}
                        id={`rate-${sideLabel.replace(/\s+/g, "-").toLowerCase()}-${m.key}-${val}`}
                        onClick={() => onChangeRating(m.key, val)}
                        className="inline-flex h-9 w-8 sm:h-10 sm:w-9 items-center justify-center rounded-lg transition-transform active:scale-90 hover:bg-[var(--surface-muted)] cursor-pointer"
                      >
                        <Star
                          className={[
                            "h-5 w-5 transition-colors",
                            filled
                              ? "fill-[var(--accent)] text-[var(--accent)]"
                              : "fill-transparent text-[var(--border-strong)] hover:text-[var(--accent)]/60",
                          ].join(" ")}
                        />
                      </button>
                    );
                  })}
                </div>
                <span className="w-7 text-right font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                  {current === null ? "—" : `${current}/5`}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {showTags && onToggleTag && (
        <div className="pt-2 border-t border-[var(--border)]">
          <div className="text-xs font-medium text-[var(--ink-muted)] mb-2.5">
            Any issues? <span className="text-[var(--ink-soft)]">(optional)</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {FAILURE_TAGS.map((t) => {
              const selected = tags.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onToggleTag(t.id)}
                  className={[
                    "rounded-full px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer border",
                    selected
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink-muted)] hover:border-[var(--border-strong)]",
                  ].join(" ")}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
