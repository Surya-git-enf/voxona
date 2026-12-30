"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, Loader2, Lock, Sparkles } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { AudioPlayerCard } from "@/components/AudioPlayerCard";
import { RatingControls } from "@/components/RatingControls";
import { WaveformLoader, WaveformOverlay } from "@/components/WaveformLoader";
import { submitEvaluation } from "@/lib/api";
import {
  clearActivePair,
  loadActivePair,
  saveActiveReveal,
  type ActivePairSession,
} from "@/lib/session";
import { getOrCreateTesterId, setHasCompletedEval } from "@/lib/tester";
import {
  METRIC_META,
  type FailureTag,
  type MetricKey,
  type Ratings,
  type RatingsState,
} from "@/lib/types";

const EMPTY_RATINGS: RatingsState = {
  quality: null,
  language: null,
  slang: null,
  pronunciation: null,
  overall: null,
};

function countRated(r: RatingsState): number {
  return METRIC_META.filter((m) => r[m.key] !== null).length;
}

function isFullyRated(r: RatingsState): r is Ratings {
  return METRIC_META.every((m) => r[m.key] !== null);
}

export default function EvaluatePage() {
  const router = useRouter();
  const [session, setSession] = useState<ActivePairSession | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [testerId, setTesterId] = useState("");
  const [activeAudio, setActiveAudio] = useState("");
  const [listened, setListened] = useState({ left: false, right: false });
  const [preferred, setPreferred] = useState<"left" | "right" | "none" | "">("");
  const [leftRatings, setLeftRatings] = useState<RatingsState>({ ...EMPTY_RATINGS });
  const [rightRatings, setRightRatings] = useState<RatingsState>({ ...EMPTY_RATINGS });
  const [leftTags, setLeftTags] = useState<FailureTag[]>([]);
  const [rightTags, setRightTags] = useState<FailureTag[]>([]);
  const [note, setNote] = useState("");
  const [rateTab, setRateTab] = useState<"left" | "right">("left");
  const [busy, setBusy] = useState(false);
  const [openingReveal, setOpeningReveal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTesterId(getOrCreateTesterId());
    setSession(loadActivePair());
    setHydrated(true);
  }, []);

  useEffect(() => {
    router.prefetch("/reveal");
  }, [router]);

  const leftCount = countRated(leftRatings);
  const rightCount = countRated(rightRatings);
  const leftComplete = leftCount === METRIC_META.length;
  const rightComplete = rightCount === METRIC_META.length;
  const canSubmit =
    listened.left &&
    listened.right &&
    preferred !== "" &&
    isFullyRated(leftRatings) &&
    isFullyRated(rightRatings) &&
    !busy;

  const missingHint = useMemo(() => {
    if (!listened.left || !listened.right) {
      return "Listen to both takes to continue.";
    }
    if (!preferred) return "Pick Voice A, Voice B, or No preference above.";
    if (!leftComplete) {
      return `Star ${METRIC_META.length - leftCount} remaining ${METRIC_META.length - leftCount === 1 ? "category" : "categories"} on Voice A.`;
    }
    if (!rightComplete) {
      return `Star ${METRIC_META.length - rightCount} remaining ${METRIC_META.length - rightCount === 1 ? "category" : "categories"} on Voice B.`;
    }
    return null;
  }, [listened.left, listened.right, preferred, leftComplete, rightComplete, leftCount, rightCount]);

  function toggleTag(side: "left" | "right", tag: FailureTag) {
    const updater = (prev: FailureTag[]) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag];
    if (side === "left") setLeftTags(updater);
    else setRightTags(updater);
  }

  function updateRating(side: "left" | "right", key: MetricKey, value: number) {
    if (side === "left") setLeftRatings((p) => ({ ...p, [key]: value }));
    else setRightRatings((p) => ({ ...p, [key]: value }));
  }

  async function handleSubmit() {
    if (!session) return;
    setError(null);
    if (!listened.left || !listened.right) {
      setError("Please play both Voice A and Voice B before submitting.");
      return;
    }
    if (!preferred) {
      setError("Please choose Voice A, Voice B, or No preference.");
      return;
    }
    if (!isFullyRated(leftRatings) || !isFullyRated(rightRatings)) {
      setError("Please star all 5 categories on both Voice A and Voice B.");
      return;
    }
    setBusy(true);
    let navigating = false;
    try {
      const res = await submitEvaluation({
        comparison_id: session.comparisonId,
        tester_id: testerId,
        preferred,
        left: leftRatings,
        right: rightRatings,
        left_tags: leftTags,
        right_tags: rightTags,
        note: note.trim(),
      });
      setHasCompletedEval();
      saveActiveReveal({
        comparisonId: session.comparisonId,
        reveal: res,
        leftUrl: session.leftUrl,
        rightUrl: session.rightUrl,
        preferred,
      });
      clearActivePair();
      navigating = true;
      setOpeningReveal(true);
      router.push("/reveal");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit review.");
    } finally {
      if (!navigating) {
        setBusy(false);
        setOpeningReveal(false);
      }
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader />

      <main className="flex-1">
        {busy && (
          <WaveformOverlay
            label={openingReveal ? "Opening results…" : "Saving your rating…"}
          />
        )}
        {!hydrated ? (
          <div className="max-w-xl mx-auto px-4 py-20 flex items-center justify-center">
            <WaveformLoader size="md" label="Loading comparison…" />
          </div>
        ) : !session ? (
          <section className="max-w-md mx-auto px-4 py-16 text-center space-y-4">
            <h1 className="font-serif text-2xl font-medium text-[var(--ink)]">
              No active voice pair
            </h1>
            <p className="text-sm text-[var(--ink-muted)]">
              Create a pair of voices to start listening.
            </p>
            <Link
              href="/generate"
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--ink)] px-5 py-3 text-sm font-medium text-white hover:bg-[var(--accent)] transition-colors"
            >
              <Sparkles className="h-4 w-4" />
              Generate free
              <ArrowRight className="h-4 w-4" />
            </Link>
          </section>
        ) : (
          <section className="max-w-2xl mx-auto px-4 py-8 sm:py-10 space-y-7 animate-fade-in">
            <div className="flex items-center justify-between gap-3">
              <span className="font-mono text-xs uppercase text-[var(--ink-soft)]">
                {session.prompt.language} · {session.prompt.category} · {session.voiceName}
              </span>
              {session.progress && (
                <span className="font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                  {session.progress.current} / {session.progress.total}
                </span>
              )}
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-1.5">
              <div className="text-[11px] uppercase tracking-wide text-[var(--ink-soft)]">
                Your line
              </div>
              <p className="text-base sm:text-lg text-[var(--ink)] leading-relaxed">
                {session.prompt.text}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <AudioPlayerCard
                id="clip-a"
                label="Voice A"
                sublabel="Blind take"
                src={session.leftUrl}
                isActive={activeAudio === "clip-a"}
                listened={listened.left}
                highlight={preferred === "left"}
                onPlayRequest={setActiveAudio}
                onListened={() => setListened((p) => ({ ...p, left: true }))}
              />
              <AudioPlayerCard
                id="clip-b"
                label="Voice B"
                sublabel="Blind take"
                src={session.rightUrl}
                isActive={activeAudio === "clip-b"}
                listened={listened.right}
                highlight={preferred === "right"}
                onPlayRequest={setActiveAudio}
                onListened={() => setListened((p) => ({ ...p, right: true }))}
              />
            </div>

            <div className="space-y-2.5">
              <div className="text-sm font-semibold text-[var(--ink)]">
                Which voice sounded better overall?
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "left", label: "Voice A" },
                    { id: "none", label: "Tie / Neither" },
                    { id: "right", label: "Voice B" },
                  ] as const
                ).map((opt) => {
                  const active = preferred === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      id={`prefer-${opt.id}`}
                      onClick={() => setPreferred(opt.id)}
                      className={[
                        "rounded-xl border px-3 py-3.5 text-sm font-medium transition-colors cursor-pointer",
                        active
                          ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--border-strong)]",
                      ].join(" ")}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-2 rounded-xl bg-[var(--surface-muted)] p-1">
                <button
                  type="button"
                  id="tab-rate-left"
                  onClick={() => setRateTab("left")}
                  className={[
                    "inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-medium transition-colors cursor-pointer",
                    rateTab === "left"
                      ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                      : "text-[var(--ink-muted)]",
                  ].join(" ")}
                >
                  {leftComplete && <Check className="h-3.5 w-3.5 text-[var(--sage)]" />}
                  Voice A ({leftCount}/{METRIC_META.length})
                </button>
                <button
                  type="button"
                  id="tab-rate-right"
                  onClick={() => setRateTab("right")}
                  className={[
                    "inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-medium transition-colors cursor-pointer",
                    rateTab === "right"
                      ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                      : "text-[var(--ink-muted)]",
                  ].join(" ")}
                >
                  {rightComplete && <Check className="h-3.5 w-3.5 text-[var(--sage)]" />}
                  Voice B ({rightCount}/{METRIC_META.length})
                </button>
              </div>

              {rateTab === "left" ? (
                <RatingControls
                  sideLabel="Voice A"
                  ratings={leftRatings}
                  tags={leftTags}
                  onChangeRating={(k, v) => updateRating("left", k, v)}
                  onToggleTag={(t) => toggleTag("left", t)}
                />
              ) : (
                <RatingControls
                  sideLabel="Voice B"
                  ratings={rightRatings}
                  tags={rightTags}
                  onChangeRating={(k, v) => updateRating("right", k, v)}
                  onToggleTag={(t) => toggleTag("right", t)}
                />
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="eval-note" className="text-xs font-medium text-[var(--ink-muted)]">
                Note{" "}
                <span className="text-[var(--ink-soft)]">
                  (optional, kept private)
                </span>
              </label>
              <textarea
                id="eval-note"
                rows={2}
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Natural pacing, or awkward pronunciation on a name…"
                className="w-full resize-none rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-soft)]"
              />
            </div>

            {missingHint && (
              <p className="flex items-center gap-1.5 text-xs text-[var(--ink-muted)]">
                <Lock className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
                {missingHint}
              </p>
            )}

            {leftRatings.overall !== null &&
              rightRatings.overall !== null &&
              preferred !== "" &&
              ((leftRatings.overall <= 2 &&
                rightRatings.overall <= 2 &&
                preferred !== "none") ||
                (preferred === "left" && rightRatings.overall > leftRatings.overall) ||
                (preferred === "right" && leftRatings.overall > rightRatings.overall)) && (
                <p
                  role="status"
                  className="rounded-xl border border-[#ebd7a7] bg-[var(--amber-soft)] px-3.5 py-2.5 text-xs text-[var(--amber)] leading-relaxed"
                >
                  {leftRatings.overall <= 2 && rightRatings.overall <= 2
                    ? "Both takes are rated 2★ or lower — consider tapping “Tie / Neither” if neither sounded good."
                    : preferred === "left"
                      ? `Heads up: your overall stars favor Voice B (${rightRatings.overall}/5 vs ${leftRatings.overall}/5), while your pick is Voice A.`
                      : `Heads up: your overall stars favor Voice A (${leftRatings.overall}/5 vs ${rightRatings.overall}/5), while your pick is Voice B.`}
                </p>
              )}

            {error && <p className="text-sm text-red-700">{error}</p>}

            <button
              type="button"
              id="submit-eval-btn"
              disabled={!canSubmit}
              onClick={handleSubmit}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--ink)] px-6 py-4 text-base font-medium text-white hover:bg-[var(--accent)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />{" "}
                  {openingReveal ? "Opening results…" : "Submitting…"}
                </>
              ) : (
                <>
                  Reveal the winner <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </section>
        )}
      </main>
    </div>
  );
}
