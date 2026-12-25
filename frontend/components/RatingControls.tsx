"use client";

import { FAILURE_TAGS, METRIC_META, type FailureTag, type MetricKey, type Ratings } from "@/lib/types";

type RatingControlsProps = {
  sideLabel: string;
  ratings: Ratings;
  tags: FailureTag[];
  onChangeRating: (key: MetricKey, value: number) => void;
  onToggleTag: (tag: FailureTag) => void;
};

export function RatingControls({
  sideLabel,
  ratings,
  tags,
  onChangeRating,
  onToggleTag,
}: RatingControlsProps) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-5">
      <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
        <h3 className="text-sm font-semibold text-[var(--ink)]">Rate {sideLabel}</h3>
        <span className="font-mono text-xs text-[var(--ink-soft)]">1 poor · 5 great</span>
      </div>

      <div className="space-y-3.5">
        {METRIC_META.map((m) => (
          <div key={m.key} className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium text-[var(--ink)]">{m.label}</div>
              <div className="text-[11px] text-[var(--ink-soft)] leading-tight">{m.hint}</div>
            </div>

            <div className="flex items-center gap-1 shrink-0" role="radiogroup" aria-label={`${sideLabel} ${m.label}`}>
              {[1, 2, 3, 4, 5].map((val) => {
                const active = ratings[m.key] === val;
                return (
                  <button
                    key={val}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    id={`rate-${sideLabel.replace(/\s+/g, "-").toLowerCase()}-${m.key}-${val}`}
                    onClick={() => onChangeRating(m.key, val)}
                    className={[
                      "h-10 w-9 sm:w-10 rounded-lg font-mono text-sm font-medium transition-colors cursor-pointer",
                      active
                        ? "bg-[var(--ink)] text-white"
                        : "bg-[var(--surface-muted)] text-[var(--ink-muted)] hover:bg-[var(--border)]",
                    ].join(" ")}
                  >
                    {val}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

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
    </div>
  );
}
