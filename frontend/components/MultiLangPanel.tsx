"use client";

import { useRef, useState } from "react";
import { ArrowRight, Check, Download, Globe2, Loader2 } from "lucide-react";
import { AudioPlayerCard } from "@/components/AudioPlayerCard";
import {
  generateMultiLang,
  type MultiLangResultItem,
} from "@/lib/api";
import type { LanguageInfo } from "@/lib/types";

const MAX_CHARS = 400;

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
  const [selectedLangs, setSelectedLangs] = useState<string[]>(["hi", "te", "ta"]);
  const [gender, setGender] = useState<"female" | "male">("female");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<MultiLangResultItem[]>([]);
  const [activeAudio, setActiveAudio] = useState("");
  const [remainingToday, setRemainingToday] = useState<number | null>(null);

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

  async function handleRun(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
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

  return (
    <div className="space-y-5">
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
          <textarea
            ref={textareaRef}
            id="multilang-text"
            rows={3}
            maxLength={MAX_CHARS}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Write once in English or any Indian language…"
            className="w-full resize-none rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-base text-[var(--ink)] placeholder:text-[var(--ink-soft)] leading-relaxed"
          />

          {proTagsEnabled && (proEmotionTags.length > 0 || proSoundTags.length > 0) && (
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-1">
                {proEmotionTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => insertCue(`<${tag}>`)}
                    className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 font-mono text-[10px] text-[var(--ink-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer"
                  >
                    &lt;{tag}&gt;
                  </button>
                ))}
                {proSoundTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => insertCue(`[${tag}]`)}
                    className="rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 font-mono text-[10px] text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer"
                  >
                    [{tag}]
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-[var(--ink-soft)]">
                Tap to add a cue — kept in every language automatically
              </p>
            </div>
          )}

          <div className="flex items-center justify-between text-[11px] text-[var(--ink-soft)]">
            <span>
              {typeof remainingToday === "number"
                ? `${remainingToday} free tries left today`
                : dailyLimit
                  ? `Counts as 1 of your ${dailyLimit} daily tries`
                  : "Counts as 1 daily try"}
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
              I agree that{" "}
              <strong className="text-[var(--ink)]">
                anonymous results may be shared to improve voice quality
              </strong>
              . No account is created.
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
              <Loader2 className="h-4 w-4 animate-spin" /> Creating {selectedLangs.length} voices…
            </>
          ) : (
            <>
              <Globe2 className="h-4 w-4" /> Create {selectedLangs.length} voices{" "}
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      {results.length > 0 && (
        <div className="space-y-3 animate-fade-in">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-semibold text-[var(--ink)]">
              Your {results.length} languages are ready
            </h2>
            <span className="text-[11px] text-[var(--ink-soft)]">
              {gender === "female" ? "Female" : "Male"} voice
            </span>
          </div>
          {results.map((item) => (
            <div
              key={item.language}
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-sm font-semibold text-[var(--ink)]">{item.name}</span>
                  <span className="ml-2 text-xs text-[var(--ink-soft)]">{item.native}</span>
                </div>
                <span className="font-mono text-[11px] text-[var(--ink-muted)]">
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

              {item.download_allowed ? (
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
          ))}
        </div>
      )}
    </div>
  );
}
