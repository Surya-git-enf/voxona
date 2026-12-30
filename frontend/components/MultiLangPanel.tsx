"use client";

import { useRef, useState } from "react";
import { ArrowRight, Check, Download, Globe2, Loader2, Lock, Trophy } from "lucide-react";
import { AudioPlayerCard } from "@/components/AudioPlayerCard";
import { RatingControls } from "@/components/RatingControls";
import { VoiceMicButton } from "@/components/VoiceMicButton";
import { WaveformOverlay } from "@/components/WaveformLoader";
import {
  generateMultiLang,
  submitMultiLangRatings,
  type MultiLangRateResponse,
  type MultiLangResultItem,
} from "@/lib/api";
import {
  METRIC_META,
  type LanguageInfo,
  type MetricKey,
  type Ratings,
  type RatingsState,
} from "@/lib/types";

const MAX_CHARS = 400;
const EMPTY_RATINGS: RatingsState = {
  quality: null,
  language: null,
  slang: null,
  pronunciation: null,
  overall: null,
};

type CueLevel = "low" | "med" | "high";

function formatCue(raw: string, isAngle: boolean, level: CueLevel): string {
  if (level === "med") return isAngle ? `<${raw}>` : `[${raw}]`;
  return isAngle ? `<${raw}-${level}>` : `[${raw}-${level.toUpperCase()}]`;
}

function isFullyRated(r: RatingsState): r is Ratings {
  return METRIC_META.every((m) => r[m.key] !== null);
}

type MultiLangPanelProps = {
  testerId: string;
  languages: LanguageInfo[];
  dailyLimit: number | null;
  proTagsEnabled: boolean;
  proEmotionTags: string[];
  proSoundTags: string[];
  consent: boolean;
  consentSaved: boolean;
  onConsentChange: (checked: boolean) => void;
  ensureConsentSaved: () => Promise<boolean>;
  pace: number;
  pitch: number;
  loudness: number;
  sampleRate: number;
};

export function MultiLangPanel({
  testerId,
  languages,
  dailyLimit,
  proTagsEnabled,
  proEmotionTags,
  proSoundTags,
  consent,
  consentSaved,
  onConsentChange,
  ensureConsentSaved,
  pace,
  pitch,
  loudness,
  sampleRate,
}: MultiLangPanelProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [text, setText] = useState("");
  const [cueLevel, setCueLevel] = useState<CueLevel>("med");
  const [selectedLangs, setSelectedLangs] = useState<string[]>(["hi", "te", "ta"]);
  const [gender, setGender] = useState<"female" | "male">("female");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<MultiLangResultItem[]>([]);
  const [activeAudio, setActiveAudio] = useState("");
  const [remainingToday, setRemainingToday] = useState<number | null>(null);
  const [ratingsByLang, setRatingsByLang] = useState<Record<string, RatingsState>>({});
  const [rateBusy, setRateBusy] = useState(false);
  const [rateError, setRateError] = useState<string | null>(null);
  const [ratingResult, setRatingResult] = useState<MultiLangRateResponse | null>(null);

  function toggleLang(code: string) {
    setError(null);
    setSelectedLangs((prev) => {
      if (prev.includes(code)) {
        return prev.filter((c) => c !== code);
      }
      if (prev.length >= 3) {
        return prev;
      }
      return [...prev, code];
    });
  }

  function insertCue(cue: string) {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : text.length;
    const end = el ? el.selectionEnd : text.length;
    const before = text.slice(0, start);
    const after = text.slice(end);
    const prefix = before.length > 0 && !before.endsWith(" ") && !before.endsWith("\n") ? " " : "";
    const suffix = after.startsWith(" ") || after.startsWith("\n") ? "" : " ";
    const insertion = `${prefix}${cue}${suffix}`;
    const next = `${before}${insertion}${after}`;
    if (next.length > MAX_CHARS) return;
    setText(next);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const pos = start + insertion.length;
      el.setSelectionRange(pos, pos);
    });
  }

  function updateLangRating(code: string, key: MetricKey, value: number) {
    setRatingsByLang((prev) => ({
      ...prev,
      [code]: { ...(prev[code] || EMPTY_RATINGS), [key]: value },
    }));
  }

  const allLanguagesRated =
    results.length > 0 &&
    results.every((item) => isFullyRated(ratingsByLang[item.language] || EMPTY_RATINGS));

  async function handleRun(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setRateError(null);
    setRatingResult(null);
    if (text.trim().length < 3) {
      setError("Write a short line first.");
      return;
    }
    if (selectedLangs.length < 2) {
      setError("Pick 2 or 3 languages.");
      return;
    }
    setBusy(true);
    try {
      const ok = await ensureConsentSaved();
      if (!ok) {
        setBusy(false);
        return;
      }
      const res = await generateMultiLang({
        tester_id: testerId,
        text: text.trim(),
        languages: selectedLangs,
        gender,
        pace,
        pitch,
        loudness,
        sample_rate: sampleRate,
      });
      setResults(res.items);
      const initial: Record<string, RatingsState> = {};
      for (const item of res.items) {
        initial[item.language] = { ...EMPTY_RATINGS };
      }
      setRatingsByLang(initial);
      setRemainingToday(res.remaining_today);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Couldn't create those voices right now. Please try again."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitRatings() {
    if (!allLanguagesRated) {
      setRateError("Please star all 5 categories for every language.");
      return;
    }
    setRateBusy(true);
    setRateError(null);
    try {
      const payloadRatings: Record<string, Ratings> = {};
      for (const item of results) {
        const r = ratingsByLang[item.language];
        if (!r || !isFullyRated(r)) return;
        payloadRatings[item.language] = r;
      }
      const res = await submitMultiLangRatings({
        tester_id: testerId,
        gender,
        source_text: text.trim(),
        ratings: payloadRatings,
      });
      setRatingResult(res);
    } catch (err) {
      setRateError(
        err instanceof Error ? err.message : "Couldn't save your ratings right now. Please retry."
      );
    } finally {
      setRateBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {busy && (
        <WaveformOverlay
          label={`Speaking in ${selectedLangs.length} languages…`}
        />
      )}
      <form
        onSubmit={handleRun}
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-5"
      >
        {/* 1. One line */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="multilang-text"
              className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-soft)]"
            >
              1. Your line
            </label>
            <button
              type="button"
              onClick={() => setText("<happy> Welcome to Voxona! Pick a voice and hear how natural it sounds. [LAUGH]")}
              className="text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
            >
              Try example
            </button>
          </div>
          <div className="relative">
            <textarea
              ref={textareaRef}
              id="multilang-text"
              rows={3}
              maxLength={MAX_CHARS}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Write or tap the blue mic to speak…"
              className="w-full resize-none rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 pr-14 text-base text-[var(--ink)] placeholder:text-[var(--ink-soft)] leading-relaxed"
            />
            <VoiceMicButton
              id="ml-mic-btn"
              language="auto"
              onTranscript={(transcript) => {
                setError(null);
                setText((prev) => {
                  const base = prev.trim();
                  const next = base ? `${base} ${transcript}` : transcript;
                  return next.slice(0, MAX_CHARS);
                });
              }}
              onError={(msg) => setError(msg)}
              className="absolute top-2.5 right-2.5"
            />
          </div>

          {proTagsEnabled && (proEmotionTags.length > 0 || proSoundTags.length > 0) && (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <div
                  className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] p-0.5 mr-0.5"
                  role="radiogroup"
                  aria-label="Emotion intensity"
                >
                  {(["low", "med", "high"] as const).map((lvl) => {
                    const active = cueLevel === lvl;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setCueLevel(lvl)}
                        className={[
                          "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide transition-colors cursor-pointer",
                          active
                            ? "bg-[var(--accent)] text-white"
                            : "text-[var(--ink-muted)] hover:text-[var(--ink)]",
                        ].join(" ")}
                      >
                        {lvl}
                      </button>
                    );
                  })}
                </div>
                {proEmotionTags.map((tag) => {
                  const chip = formatCue(tag, true, cueLevel);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => insertCue(chip)}
                      className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 font-mono text-[10px] text-[var(--ink-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer"
                    >
                      {chip}
                    </button>
                  );
                })}
                {proSoundTags.map((tag) => {
                  const chip = formatCue(tag, false, cueLevel);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => insertCue(chip)}
                      className="rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 font-mono text-[10px] text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer"
                    >
                      {chip}
                    </button>
                  );
                })}
              </div>
              <p className="text-[10px] text-[var(--ink-soft)]">
                Pick a level &amp; mood, or type custom cues like [LAUGH--LOW] or [MOANING-HIGH]
              </p>
            </div>
          )}

          <div className="flex items-center justify-between text-[11px] text-[var(--ink-soft)]">
            <span>
              {typeof remainingToday === "number"
                ? `${remainingToday} daily sessions left`
                : dailyLimit
                  ? "Uses 1 daily session"
                  : "1 daily session"}
            </span>
            <span className="font-mono tabular-nums">
              {text.length}/{MAX_CHARS}
            </span>
          </div>
        </div>

        {/* 2. Pick up to 3 languages */}
        <div className="space-y-2 pt-3 border-t border-[var(--border)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-soft)]">
              2. Choose languages
            </span>
            <span className="font-mono text-[11px] text-[var(--accent)] tabular-nums">
              {selectedLangs.length} / 3 picked
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {languages.map((lang) => {
              const active = selectedLangs.includes(lang.code);
              const disabled = !active && selectedLangs.length >= 3;
              return (
                <button
                  key={lang.code}
                  type="button"
                  id={`ml-lang-${lang.code}`}
                  disabled={disabled}
                  onClick={() => toggleLang(lang.code)}
                  className={[
                    "inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                    active
                      ? "border-[var(--ink)] bg-[var(--ink)] text-white"
                      : disabled
                        ? "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--ink-soft)] opacity-55 cursor-not-allowed"
                        : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--border-strong)]",
                  ].join(" ")}
                >
                  {active && <Check className="h-3 w-3" />}
                  {lang.native}
                  <span className={active ? "text-white/75 text-[11px]" : "text-[var(--ink-soft)] text-[11px]"}>
                    {lang.name === "English (India)" ? "EN" : lang.code.toUpperCase()}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Voice style */}
        <div className="space-y-2 pt-3 border-t border-[var(--border)]">
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-soft)]">
            3. Voice style
          </span>
          <div className="grid grid-cols-2 rounded-xl bg-[var(--surface-muted)] p-1">
            {(["female", "male"] as const).map((g) => (
              <button
                key={g}
                type="button"
                id={`ml-gender-${g}`}
                onClick={() => setGender(g)}
                className={[
                  "rounded-lg py-2 text-xs font-semibold capitalize transition-colors cursor-pointer",
                  gender === g
                    ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                    : "text-[var(--ink-muted)]",
                ].join(" ")}
              >
                {g} voice
              </button>
            ))}
          </div>
        </div>

        {!consentSaved ? (
          <label className="flex items-start gap-2.5 pt-2 border-t border-[var(--border)] text-xs text-[var(--ink-muted)] leading-relaxed cursor-pointer">
            <input
              id="ml-consent-checkbox"
              type="checkbox"
              checked={consent}
              onChange={(e) => onConsentChange(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[var(--accent)] shrink-0"
            />
            <span>
              <strong className="text-[var(--ink)]">
                Anonymous ratings may be shared
              </strong>{" "}
              to improve voice AI.
            </span>
          </label>
        ) : (
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--sage)]">
            <Check className="h-3.5 w-3.5" /> Ready to go
          </div>
        )}

        {error && <p className="text-xs sm:text-sm text-red-700">{error}</p>}

        <button
          type="submit"
          id="ml-generate-btn"
          disabled={busy || selectedLangs.length < 2 || text.trim().length < 3 || !consent}
          className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--ink)] px-5 py-4 text-base font-medium text-white hover:bg-[var(--accent)] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          {busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Speaking in {selectedLangs.length} languages…
            </>
          ) : (
            <>
              <Globe2 className="h-4 w-4" /> Speak in {selectedLangs.length} languages{" "}
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      {results.length > 0 && (
        <div className="space-y-4 animate-fade-in">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-semibold text-[var(--ink)]">
              {ratingResult
                ? "Your language ranking"
                : `Listen & rate all ${results.length} languages`}
            </h2>
            <span className="text-[11px] text-[var(--ink-soft)]">
              {gender === "female" ? "Female" : "Male"} voice
            </span>
          </div>

          {ratingResult && (
            <div
              id="ml-winner-card"
              className="rounded-2xl border border-[var(--accent)]/30 bg-[var(--surface)] p-4 sm:p-5 space-y-3"
            >
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
                <Trophy className="h-3.5 w-3.5" />
                Best performing language
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="font-serif text-2xl font-medium text-[var(--ink)]">
                  {results.find((r) => r.language === ratingResult.best_language)?.name ||
                    ratingResult.best_language.toUpperCase()}
                </div>
                <div className="font-mono text-sm font-semibold text-[var(--accent)] tabular-nums">
                  {ratingResult.ranking[0]?.avg_score.toFixed(1)} / 5 avg
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                {ratingResult.ranking.map((row, idx) => {
                  const meta = results.find((r) => r.language === row.language);
                  return (
                    <div
                      key={row.language}
                      className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                    >
                      <span className="font-medium text-[var(--ink)]">
                        #{idx + 1} {meta?.name || row.language.toUpperCase()}
                      </span>
                      <span className="font-mono tabular-nums text-[var(--ink-muted)]">
                        {row.avg_score.toFixed(1)}/5
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {results.map((item) => {
            const isBest = ratingResult?.best_language === item.language;
            const rankEntry = ratingResult?.ranking.find((r) => r.language === item.language);
            return (
              <div
                key={item.language}
                className={[
                  "rounded-2xl border bg-[var(--surface)] p-4 space-y-3",
                  isBest ? "border-[var(--accent)]/50" : "border-[var(--border)]",
                ].join(" ")}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[var(--ink)]">{item.name}</span>
                    <span className="text-xs text-[var(--ink-soft)]">{item.native}</span>
                    {isBest && (
                      <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                        Best rated
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                    {rankEntry ? `${rankEntry.avg_score.toFixed(1)}/5 · ` : ""}
                    {item.voice_name}
                  </span>
                </div>

                <p className="text-sm text-[var(--ink)] leading-relaxed bg-[var(--bg)] rounded-xl border border-[var(--border)] px-3.5 py-2.5">
                  {item.translated_text}
                </p>

                <AudioPlayerCard
                  id={`ml-play-${item.language}`}
                  label={item.name}
                  src={item.audio_url}
                  isActive={activeAudio === item.language}
                  listened={true}
                  compact
                  onPlayRequest={setActiveAudio}
                  onListened={() => {}}
                />

                {!ratingResult ? (
                  <RatingControls
                    sideLabel={item.name}
                    ratings={ratingsByLang[item.language] || EMPTY_RATINGS}
                    showTags={false}
                    onChangeRating={(key, val) => updateLangRating(item.language, key, val)}
                  />
                ) : item.download_allowed ? (
                  <a
                    href={item.audio_url}
                    download={`voxona-${item.language}.wav`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--ink)] px-4 py-2.5 text-xs font-medium text-white hover:bg-[var(--accent)] transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" /> Download WAV
                  </a>
                ) : (
                  <p className="text-[11px] text-[var(--ink-soft)] text-center">
                    Download unavailable for this take.
                  </p>
                )}
              </div>
            );
          })}

          {!ratingResult && (
            <div className="space-y-2.5">
              {!allLanguagesRated && (
                <p className="flex items-center gap-1.5 text-xs text-[var(--ink-muted)] px-1">
                  <Lock className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
                  Rate all 5 categories on every language to unlock downloads.
                </p>
              )}
              {rateError && <p className="text-xs sm:text-sm text-red-700 px-1">{rateError}</p>}
              <button
                type="button"
                id="ml-submit-ratings-btn"
                disabled={!allLanguagesRated || rateBusy}
                onClick={handleSubmitRatings}
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--ink)] px-5 py-4 text-base font-medium text-white hover:bg-[var(--accent)] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {rateBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Saving ratings…
                  </>
                ) : (
                  <>
                    See best language &amp; unlock downloads <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
