"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  Coins,
  Download,
  Loader2,
  Lock,
  Mic,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Wand2,
} from "lucide-react";
import { AudioPlayerCard } from "@/components/AudioPlayerCard";
import { DashboardView } from "@/components/DashboardView";
import { RatingControls } from "@/components/RatingControls";
import { SnowOverlay } from "@/components/SnowOverlay";
import { SnowScratchReveal } from "@/components/SnowScratchReveal";
import {
  fetchLanguages,
  fetchNextBenchmark,
  fetchPublicConfig,
  fetchVoices,
  fetchWallet,
  generateCustomPair,
  requestScript,
  resolveDownloadUrl,
  saveProfile,
  submitEvaluation,
} from "@/lib/api";
import {
  getHasCompletedEval,
  getHasConsented,
  getOrCreateTesterId,
  setHasCompletedEval,
  setHasConsented,
} from "@/lib/tester";
import {
  FALLBACK_LANGUAGES,
  METRIC_META,
  SAMPLE_SCRIPTS,
  refineScriptLocally,
  type FailureTag,
  type LanguageInfo,
  type MetricKey,
  type PromptItem,
  type Ratings,
  type RatingsState,
  type SubmitResponse,
  type VoiceInfo,
} from "@/lib/types";

type Screen = "welcome" | "lab" | "evaluate" | "reveal" | "dashboard";

const EMPTY_RATINGS: RatingsState = {
  quality: null,
  language: null,
  slang: null,
  pronunciation: null,
  overall: null,
};

const MAX_CHARS = 500;
const SAMPLE_RATES = [8000, 16000, 22050, 24000, 32000, 44100, 48000];
const DEFAULT_VOICE_SETTINGS = {
  pace: 1.0,
  pitch: 0.0,
  loudness: 1.0,
  temperature: 0.65,
  sampleRate: 48000,
  enablePreprocessing: true,
};

function countRated(r: RatingsState): number {
  return METRIC_META.filter((m) => r[m.key] !== null).length;
}

function isFullyRated(r: RatingsState): r is Ratings {
  return METRIC_META.every((m) => r[m.key] !== null);
}

export default function HomePage() {
  const [screen, setScreen] = useState<Screen>("welcome");
  const [testerId, setTesterId] = useState("");
  const [hasCompleted, setHasCompleted] = useState(false);
  const [walletBalance, setWalletBalance] = useState<number>(0);

  // Single-page lab state (language + voice + script + consent)
  const [languages, setLanguages] = useState<LanguageInfo[]>(FALLBACK_LANGUAGES);
  const [language, setLanguage] = useState("hi");
  const [voices, setVoices] = useState<VoiceInfo[]>([]);
  const [voice, setVoice] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [experienceLevel, setExperienceLevel] = useState("");
  const [showOptionalProfile, setShowOptionalProfile] = useState(false);
  const [consent, setConsent] = useState(false);
  const [consentSaved, setConsentSaved] = useState(false);
  const [loadingVoices, setLoadingVoices] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceReload, setVoiceReload] = useState(0);

  // Voice tuning settings (collapsed by default)
  const [showSettings, setShowSettings] = useState(false);
  const [pace, setPace] = useState(DEFAULT_VOICE_SETTINGS.pace);
  const [pitch, setPitch] = useState(DEFAULT_VOICE_SETTINGS.pitch);
  const [loudness, setLoudness] = useState(DEFAULT_VOICE_SETTINGS.loudness);
  const [temperature, setTemperature] = useState(DEFAULT_VOICE_SETTINGS.temperature);
  const [sampleRate, setSampleRate] = useState(DEFAULT_VOICE_SETTINGS.sampleRate);
  const [enablePreprocessing, setEnablePreprocessing] = useState(
    DEFAULT_VOICE_SETTINGS.enablePreprocessing
  );
  const [dailyLimit, setDailyLimit] = useState<number | null>(null);

  const [customText, setCustomText] = useState("");
  const [busy, setBusy] = useState(false);
  const [scriptBusy, setScriptBusy] = useState<"generate" | "refine" | null>(null);
  const [scriptModelLabel, setScriptModelLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [benchmarkDoneMsg, setBenchmarkDoneMsg] = useState<string | null>(null);

  // Active comparison state
  const [comparisonId, setComparisonId] = useState("");
  const [prompt, setPrompt] = useState<PromptItem | null>(null);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const [leftUrl, setLeftUrl] = useState("");
  const [rightUrl, setRightUrl] = useState("");
  const [remainingToday, setRemainingToday] = useState<number | null>(null);
  const [activeAudio, setActiveAudio] = useState("");
  const [listened, setListened] = useState<{ left: boolean; right: boolean }>({
    left: false,
    right: false,
  });
  const [preferred, setPreferred] = useState<"left" | "right" | "none" | "">("");
  const [leftRatings, setLeftRatings] = useState<RatingsState>({ ...EMPTY_RATINGS });
  const [rightRatings, setRightRatings] = useState<RatingsState>({ ...EMPTY_RATINGS });
  const [leftTags, setLeftTags] = useState<FailureTag[]>([]);
  const [rightTags, setRightTags] = useState<FailureTag[]>([]);
  const [note, setNote] = useState("");
  const [rateTab, setRateTab] = useState<"left" | "right">("left");

  // Reveal state
  const [reveal, setReveal] = useState<SubmitResponse | null>(null);

  useEffect(() => {
    const id = getOrCreateTesterId();
    setTesterId(id);
    setHasCompleted(getHasCompletedEval());
    const savedConsent = getHasConsented();
    setConsent(savedConsent);
    setConsentSaved(savedConsent);

    fetchLanguages()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) setLanguages(list);
      })
      .catch(() => {
        // fallback list already set
      });

    fetchPublicConfig()
      .then((cfg) => {
        setDailyLimit(cfg.user_daily_limit);
        setPace(cfg.defaults.pace);
        setPitch(cfg.defaults.pitch);
        setLoudness(cfg.defaults.loudness);
        setTemperature(cfg.defaults.temperature);
        setSampleRate(cfg.defaults.sample_rate);
        setEnablePreprocessing(cfg.defaults.enable_preprocessing);
      })
      .catch(() => {
        // keep defaults
      });

    if (id) {
      fetchWallet(id)
        .then((w) => setWalletBalance(w.balance))
        .catch(() => {
          // ignore wallet fetch error before backend wakes up
        });
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadingVoices(true);
    setVoiceError(null);
    setVoice("");
    fetchVoices(language)
      .then((list) => {
        if (cancelled) return;
        setVoices(list);
        if (list.length > 0) setVoice(list[0].id);
      })
      .catch((err) => {
        if (!cancelled) {
          setVoices([]);
          setVoiceError(
            err instanceof Error
              ? err.message
              : "Could not reach API. Check ALLOWED_ORIGINS on Render."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingVoices(false);
      });
    return () => {
      cancelled = true;
    };
  }, [language, voiceReload]);

  const currentLang = useMemo(
    () => languages.find((l) => l.code === language) || languages[0],
    [languages, language]
  );

  const currentVoice = useMemo(
    () => voices.find((v) => v.id === voice),
    [voices, voice]
  );

  const femaleVoices = useMemo(() => voices.filter((v) => v.gender !== "male"), [voices]);
  const maleVoices = useMemo(() => voices.filter((v) => v.gender === "male"), [voices]);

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
      return "Play both Voice A and Voice B to unlock submission & download.";
    }
    if (!preferred) {
      return "Pick Voice A, Voice B, or No preference above.";
    }
    if (!leftComplete) {
      return `Star ${METRIC_META.length - leftCount} remaining ${METRIC_META.length - leftCount === 1 ? "category" : "categories"} on Voice A.`;
    }
    if (!rightComplete) {
      return `Star ${METRIC_META.length - rightCount} remaining ${METRIC_META.length - rightCount === 1 ? "category" : "categories"} on Voice B.`;
    }
    return null;
  }, [listened.left, listened.right, preferred, leftComplete, rightComplete, leftCount, rightCount]);

  function resetEvalState() {
    setListened({ left: false, right: false });
    setActiveAudio("");
    setPreferred("");
    setLeftRatings({ ...EMPTY_RATINGS });
    setRightRatings({ ...EMPTY_RATINGS });
    setLeftTags([]);
    setRightTags([]);
    setNote("");
    setRateTab("left");
    setReveal(null);
    setError(null);
    setBenchmarkDoneMsg(null);
  }

  function openLab() {
    resetEvalState();
    setScreen("lab");
  }

  async function ensureConsentSaved(): Promise<boolean> {
    if (!consent) {
      setError("Please accept the consent checkbox to continue.");
      return false;
    }
    if (!consentSaved) {
      await saveProfile({
        tester_id: testerId,
        display_name: displayName.trim(),
        experience_level: experienceLevel,
        consent_accepted: true,
      });
      setHasConsented();
      setConsentSaved(true);
    }
    return true;
  }

  async function handleGenerateSample() {
    setError(null);
    setScriptBusy("generate");
    try {
      const res = await requestScript({ language, mode: "generate" });
      setCustomText(res.text);
      setScriptModelLabel(
        res.model === "sarvam-105b-conversations"
          ? "Written by Sarvam 105B Conversations"
          : "Sample script loaded"
      );
    } catch {
      setCustomText(SAMPLE_SCRIPTS[language] || SAMPLE_SCRIPTS.hi);
      setScriptModelLabel("Sample script loaded");
    } finally {
      setScriptBusy(null);
    }
  }

  async function handleRefineText() {
    const trimmed = customText.trim();
    if (!trimmed) {
      await handleGenerateSample();
      return;
    }
    setError(null);
    setScriptBusy("refine");
    try {
      const res = await requestScript({ language, mode: "refine", text: trimmed });
      setCustomText(res.text);
      setScriptModelLabel(
        res.model === "sarvam-105b-conversations"
          ? "Refined by Sarvam 105B Conversations"
          : "Refined with natural punctuation"
      );
    } catch {
      setCustomText(refineScriptLocally(trimmed, MAX_CHARS));
      setScriptModelLabel("Refined with natural punctuation");
    } finally {
      setScriptBusy(null);
    }
  }

  async function handleGenerateCustom(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBenchmarkDoneMsg(null);
    if (!voice) {
      setError("Please wait for voices to load and choose one.");
      return;
    }
    const trimmed = customText.trim();
    if (trimmed.length < 3) {
      setError("Enter at least 3 characters (or tap Try sample).");
      return;
    }
    setBusy(true);
    try {
      const ok = await ensureConsentSaved();
      if (!ok) {
        setBusy(false);
        return;
      }
      const res = await generateCustomPair({
        tester_id: testerId,
        language,
        voice,
        text: trimmed,
        pace,
        pitch,
        loudness,
        temperature,
        sample_rate: sampleRate,
        enable_preprocessing: enablePreprocessing,
      });
      if (res.done) {
        setError("Nothing returned — please try again.");
        return;
      }
      resetEvalState();
      setComparisonId(res.comparison_id);
      setPrompt(res.prompt);
      setProgress(null);
      setLeftUrl(res.left_url);
      setRightUrl(res.right_url);
      if (typeof res.remaining_today === "number") setRemainingToday(res.remaining_today);
      setScreen("evaluate");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation failed. Please retry.");
    } finally {
      setBusy(false);
    }
  }

  async function handleNextBenchmark() {
    setError(null);
    setBenchmarkDoneMsg(null);
    if (!voice) {
      setError("Please wait for voices to load and choose one.");
      return;
    }
    setBusy(true);
    try {
      const ok = await ensureConsentSaved();
      if (!ok) {
        setBusy(false);
        return;
      }
      const res = await fetchNextBenchmark(testerId, language, voice);
      if (res.done) {
        setBenchmarkDoneMsg(
          res.total === 0
            ? `No pre-generated benchmark clips for ${currentVoice?.name || voice} (${currentLang?.name}) yet. Generate your own text above instead!`
            : `You finished all ${res.total} benchmark prompts for ${currentVoice?.name || voice}. Generate custom text above or switch voice.`
        );
        return;
      }
      resetEvalState();
      setComparisonId(res.comparison_id);
      setPrompt(res.prompt);
      setProgress(
        res.progress && res.total ? { current: res.progress, total: res.total } : null
      );
      setLeftUrl(res.left_url);
      setRightUrl(res.right_url);
      setScreen("evaluate");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load benchmark prompt.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitEvaluation() {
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
      setError("Please star all 5 categories on both Voice A and Voice B before downloading.");
      return;
    }
    setBusy(true);
    try {
      const res = await submitEvaluation({
        comparison_id: comparisonId,
        tester_id: testerId,
        preferred,
        left: leftRatings,
        right: rightRatings,
        left_tags: leftTags,
        right_tags: rightTags,
        note: note.trim(),
      });
      setReveal(res);
      setWalletBalance(res.credit_balance);
      setHasCompletedEval();
      setHasCompleted(true);
      setActiveAudio("");
      setScreen("reveal");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit review.");
    } finally {
      setBusy(false);
    }
  }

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

  const hasCustomInput = customText.trim().length > 0;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Minimal sticky header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur-sm">
        <div className="max-w-4xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setScreen(hasCompleted ? "lab" : "welcome")}
            className="font-serif text-xl font-medium tracking-tight text-[var(--ink)] cursor-pointer"
          >
            Voxona
          </button>

          <div className="flex items-center gap-2">
            {walletBalance > 0 && (
              <span
                id="wallet-badge"
                className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--ink)] tabular-nums"
              >
                <Coins className="h-3.5 w-3.5 text-[var(--accent)]" />
                {walletBalance} cr
              </span>
            )}
            {hasCompleted && screen !== "dashboard" && (
              <button
                type="button"
                id="nav-dashboard-btn"
                onClick={() => setScreen("dashboard")}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--ink)] hover:border-[var(--border-strong)] cursor-pointer transition-colors"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                Results
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* 1. WELCOME */}
        {screen === "welcome" && (
          <section className="max-w-xl mx-auto px-4 py-12 sm:py-20 space-y-10">
            <div className="space-y-2 text-center sm:text-left">
              <h1 className="hero-blur-zoom font-serif text-6xl sm:text-7xl font-medium leading-[1.02] tracking-tight text-[var(--ink)]">
                Voxona
              </h1>
              <p className="hero-blur-zoom-delay font-sans text-lg sm:text-xl font-normal text-[var(--ink-muted)] tracking-tight">
                an AI voice lab
              </p>
              <p className="pt-4 text-sm sm:text-base text-[var(--ink-muted)] leading-relaxed animate-fade-in">
                Generate two Indian-language voices in random order across{" "}
                <strong className="font-medium text-[var(--ink)]">11 languages</strong>. Rate 5
                quick qualities, wipe the snow to reveal the models, and download the take you love.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 sm:gap-3 border-y border-[var(--border)] py-5 text-center sm:text-left animate-fade-in">
              <div className="space-y-1">
                <div className="font-mono text-[11px] text-[var(--accent)] tabular-nums">01</div>
                <div className="text-base font-semibold text-[var(--ink)]">Generate</div>
                <p className="text-[11px] text-[var(--ink-soft)] leading-snug">
                  Pick language, voice &amp; text on one screen
                </p>
              </div>
              <div className="space-y-1">
                <div className="font-mono text-[11px] text-[var(--accent)] tabular-nums">02</div>
                <div className="text-base font-semibold text-[var(--ink)]">Choose</div>
                <p className="text-[11px] text-[var(--ink-soft)] leading-snug">
                  Hear A vs B with hidden labels &amp; rate 5 stars
                </p>
              </div>
              <div className="space-y-1">
                <div className="font-mono text-[11px] text-[var(--accent)] tabular-nums">03</div>
                <div className="text-base font-semibold text-[var(--ink)]">Download</div>
                <p className="text-[11px] text-[var(--ink-soft)] leading-snug">
                  Wipe snow to reveal models &amp; save WAV
                </p>
              </div>
            </div>

            <div className="space-y-3 animate-fade-in">
              <button
                type="button"
                id="welcome-start-btn"
                onClick={openLab}
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--ink)] px-6 py-4 text-base font-medium text-white hover:bg-[var(--accent)] transition-colors cursor-pointer"
              >
                Generate free
                <ArrowRight className="h-4 w-4" />
              </button>
              <p className="text-center text-xs text-[var(--ink-soft)]">
                No sign-up required · With Sarvam AI
              </p>
            </div>
          </section>
        )}

        {/* 2. SINGLE-PAGE GENERATOR (LANGUAGE + VOICE + PROMPT + GENERATE) */}
        {screen === "lab" && (
          <form
            onSubmit={handleGenerateCustom}
            className="max-w-2xl mx-auto px-4 py-7 sm:py-10 space-y-6 animate-fade-in"
          >
            <div className="space-y-1">
              <h1 className="font-serif text-3xl font-medium tracking-tight text-[var(--ink)]">
                Generate your voice pair
              </h1>
              <p className="text-sm text-[var(--ink-muted)]">
                Choose a language, pick a voice, type a short line, and hear two Bulbul takes in
                random A / B order.
              </p>
            </div>

            {/* Compact Language selector */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4">
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-soft)]">
                  1. Language ({languages.length})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {languages.map((lang) => {
                    const active = lang.code === language;
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        id={`lang-${lang.code}`}
                        onClick={() => setLanguage(lang.code)}
                        className={[
                          "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                          active
                            ? "border-[var(--ink)] bg-[var(--ink)] text-white"
                            : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--border-strong)]",
                        ].join(" ")}
                      >
                        {lang.native}
                        <span
                          className={[
                            "ml-1 text-[11px]",
                            active ? "text-white/75" : "text-[var(--ink-soft)]",
                          ].join(" ")}
                        >
                          {lang.name === "English (India)" ? "EN" : lang.code.toUpperCase()}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Compact Voice selector */}
              <div className="space-y-2 pt-3 border-t border-[var(--border)]">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-soft)]">
                    2. Voice ({voices.length})
                  </label>
                  {currentVoice && (
                    <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                      {currentVoice.name} · {currentVoice.style}
                    </span>
                  )}
                </div>

                {loadingVoices ? (
                  <div className="flex items-center gap-2 text-xs text-[var(--ink-muted)] py-2">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading voices…
                  </div>
                ) : voices.length === 0 ? (
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 space-y-1.5">
                    <p className="text-xs text-[var(--ink-muted)]">
                      Could not load voices from API
                      {voiceError ? ` (${voiceError})` : ""}. Check{" "}
                      <span className="font-mono">ALLOWED_ORIGINS</span> on Render and retry.
                    </p>
                    <button
                      type="button"
                      onClick={() => setVoiceReload((n) => n + 1)}
                      className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      Retry loading voices
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[
                      { group: "Female", items: femaleVoices },
                      { group: "Male", items: maleVoices },
                    ]
                      .filter((g) => g.items.length > 0)
                      .map((g) => (
                        <div key={g.group} className="space-y-1.5">
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--ink-soft)]">
                            {g.group}
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            {g.items.map((v) => {
                              const active = v.id === voice;
                              return (
                                <button
                                  key={v.id}
                                  type="button"
                                  id={`voice-${v.id}`}
                                  onClick={() => setVoice(v.id)}
                                  className={[
                                    "rounded-xl border px-2.5 py-2 text-left transition-colors cursor-pointer min-w-0",
                                    active
                                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                                      : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--border-strong)]",
                                  ].join(" ")}
                                >
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <Mic className="h-3.5 w-3.5 shrink-0" />
                                    <span className="text-xs font-semibold truncate">{v.name}</span>
                                  </div>
                                  <div className="mt-0.5 text-[10px] opacity-75 truncate">
                                    {v.emotion || v.style}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {/* Prompt script box */}
              <div className="space-y-2.5 pt-3 border-t border-[var(--border)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="custom-script"
                    className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-soft)]"
                  >
                    3. Prompt script
                  </label>
                  <div className="flex items-center gap-1.5">
                    {hasCustomInput && (
                      <button
                        type="button"
                        id="new-script-btn"
                        disabled={scriptBusy !== null}
                        onClick={handleGenerateSample}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs font-medium text-[var(--ink-muted)] hover:border-[var(--border-strong)] disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        {scriptBusy === "generate" ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        New
                      </button>
                    )}
                    <button
                      type="button"
                      id="sample-or-refine-btn"
                      disabled={scriptBusy !== null}
                      onClick={handleRefineText}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {scriptBusy === "refine" ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Refining…
                        </>
                      ) : scriptBusy === "generate" && !hasCustomInput ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Writing…
                        </>
                      ) : hasCustomInput ? (
                        <>
                          <Wand2 className="h-3.5 w-3.5" /> Refine text
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-3.5 w-3.5" /> Try sample
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <textarea
                  id="custom-script"
                  rows={4}
                  maxLength={MAX_CHARS}
                  value={customText}
                  onChange={(e) => {
                    setCustomText(e.target.value);
                    if (scriptModelLabel) setScriptModelLabel(null);
                  }}
                  placeholder={`Write in native ${currentLang?.name || ""} script, or tap Try sample for a short Voxona line…`}
                  className="w-full resize-none rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-base text-[var(--ink)] placeholder:text-[var(--ink-soft)] leading-relaxed"
                />

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-soft)]">
                  <span>
                    {scriptModelLabel
                      ? scriptModelLabel
                      : remainingToday !== null
                        ? `${remainingToday}${dailyLimit ? `/${dailyLimit}` : ""} custom pairs left today`
                        : dailyLimit
                          ? `Up to ${dailyLimit} custom pairs/day · Sarvam 105B script writer`
                          : "Script writer: Sarvam 105B Conversations · tuned for natural speech"}
                  </span>
                  <span className="font-mono tabular-nums">
                    {customText.length}/{MAX_CHARS}
                  </span>
                </div>
              </div>

              {/* Optional collapsible voice settings (pace, pitch, loudness, sample rate, temperature) */}
              <div className="pt-3 border-t border-[var(--border)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    id="toggle-voice-settings-btn"
                    onClick={() => setShowSettings((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent)]" />
                    Voice settings
                    <span className="font-mono text-[10px] text-[var(--ink-soft)]">
                      ({pace.toFixed(2)}× · {(sampleRate / 1000).toFixed(sampleRate % 1000 === 0 ? 0 : 1)} kHz)
                    </span>
                  </button>
                  {showSettings && (
                    <button
                      type="button"
                      id="reset-voice-settings-btn"
                      onClick={() => {
                        setPace(DEFAULT_VOICE_SETTINGS.pace);
                        setPitch(DEFAULT_VOICE_SETTINGS.pitch);
                        setLoudness(DEFAULT_VOICE_SETTINGS.loudness);
                        setTemperature(DEFAULT_VOICE_SETTINGS.temperature);
                        setSampleRate(DEFAULT_VOICE_SETTINGS.sampleRate);
                        setEnablePreprocessing(DEFAULT_VOICE_SETTINGS.enablePreprocessing);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ink-soft)] hover:text-[var(--accent)] cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" /> Reset
                    </button>
                  )}
                </div>

                {showSettings && (
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <label className="space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span className="font-medium text-[var(--ink)]">Speed (pace)</span>
                          <span className="font-mono text-[var(--ink-muted)] tabular-nums">
                            {pace.toFixed(2)}×
                          </span>
                        </div>
                        <input
                          id="setting-pace"
                          type="range"
                          min={0.5}
                          max={2.0}
                          step={0.05}
                          value={pace}
                          onChange={(e) => setPace(parseFloat(e.target.value))}
                          className="w-full accent-[var(--accent)]"
                        />
                        <div className="flex justify-between text-[10px] text-[var(--ink-soft)]">
                          <span>0.5× slow</span>
                          <span>2.0× fast</span>
                        </div>
                      </label>

                      <label className="space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span className="font-medium text-[var(--ink)]">Pitch</span>
                          <span className="font-mono text-[var(--ink-muted)] tabular-nums">
                            {pitch > 0 ? `+${pitch.toFixed(2)}` : pitch.toFixed(2)}
                          </span>
                        </div>
                        <input
                          id="setting-pitch"
                          type="range"
                          min={-0.5}
                          max={0.5}
                          step={0.05}
                          value={pitch}
                          onChange={(e) => setPitch(parseFloat(e.target.value))}
                          className="w-full accent-[var(--accent)]"
                        />
                        <div className="flex justify-between text-[10px] text-[var(--ink-soft)]">
                          <span>−0.5 deep</span>
                          <span>+0.5 sharp</span>
                        </div>
                      </label>

                      <label className="space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span className="font-medium text-[var(--ink)]">Loudness</span>
                          <span className="font-mono text-[var(--ink-muted)] tabular-nums">
                            {loudness.toFixed(2)}
                          </span>
                        </div>
                        <input
                          id="setting-loudness"
                          type="range"
                          min={0.1}
                          max={2.5}
                          step={0.1}
                          value={loudness}
                          onChange={(e) => setLoudness(parseFloat(e.target.value))}
                          className="w-full accent-[var(--accent)]"
                        />
                        <div className="flex justify-between text-[10px] text-[var(--ink-soft)]">
                          <span>0.1 quiet</span>
                          <span>2.5 loud</span>
                        </div>
                      </label>

                      <label className="space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span className="font-medium text-[var(--ink)]">Expressiveness</span>
                          <span className="font-mono text-[var(--ink-muted)] tabular-nums">
                            {temperature.toFixed(2)}
                          </span>
                        </div>
                        <input
                          id="setting-temperature"
                          type="range"
                          min={0.01}
                          max={1.0}
                          step={0.05}
                          value={temperature}
                          onChange={(e) => setTemperature(parseFloat(e.target.value))}
                          className="w-full accent-[var(--accent)]"
                        />
                        <div className="flex justify-between text-[10px] text-[var(--ink-soft)]">
                          <span>0.01 steady</span>
                          <span>1.0 varied</span>
                        </div>
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border)]">
                      <label className="flex items-center gap-2 text-xs">
                        <span className="font-medium text-[var(--ink)]">Sample rate</span>
                        <select
                          id="setting-sample-rate"
                          value={sampleRate}
                          onChange={(e) => setSampleRate(Number(e.target.value))}
                          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs text-[var(--ink)]"
                        >
                          {SAMPLE_RATES.map((sr) => (
                            <option key={sr} value={sr}>
                              {sr === 48000 ? "48 kHz (studio)" : sr === 44100 ? "44.1 kHz (CD)" : `${sr / 1000} kHz`}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex items-center gap-2 text-xs text-[var(--ink-muted)] cursor-pointer">
                        <input
                          id="setting-preprocessing"
                          type="checkbox"
                          checked={enablePreprocessing}
                          onChange={(e) => setEnablePreprocessing(e.target.checked)}
                          className="h-3.5 w-3.5 accent-[var(--accent)]"
                        />
                        <span>Normalize numbers &amp; English</span>
                      </label>
                    </div>
                    <p className="text-[10px] text-[var(--ink-soft)]">
                      Applied identically to both Voice A &amp; B for a fair comparison.
                    </p>
                  </div>
                )}
              </div>

              {/* Compact consent (only full checkbox on first visit) */}
              {!consentSaved ? (
                <div className="space-y-2.5 pt-3 border-t border-[var(--border)]">
                  <label className="flex items-start gap-2.5 text-xs text-[var(--ink-muted)] leading-relaxed cursor-pointer">
                    <input
                      id="consent-checkbox"
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => setConsent(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[var(--accent)] shrink-0"
                    />
                    <span>
                      I agree that{" "}
                      <strong className="text-[var(--ink)]">
                        aggregated, anonymized results may be shared with paying companies
                      </strong>{" "}
                      benchmarking voice models. No account is created.
                    </span>
                  </label>

                  <button
                    type="button"
                    onClick={() => setShowOptionalProfile((v) => !v)}
                    className="text-[11px] font-medium text-[var(--ink-soft)] hover:text-[var(--ink)] cursor-pointer"
                  >
                    {showOptionalProfile ? "Hide optional profile" : "+ Add optional name / role"}
                  </button>

                  {showOptionalProfile && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        id="display-name"
                        type="text"
                        maxLength={60}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Display name (optional)"
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--ink)] placeholder:text-[var(--ink-soft)]"
                      />
                      <select
                        id="experience-level"
                        value={experienceLevel}
                        onChange={(e) => setExperienceLevel(e.target.value)}
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--ink)]"
                      >
                        <option value="">Experience (optional)</option>
                        <option value="casual">Everyday listener</option>
                        <option value="creator">Content creator</option>
                        <option value="developer">Developer / AI builder</option>
                        <option value="linguist">Language expert</option>
                      </select>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-[11px] text-[var(--sage)] pt-1">
                  <Check className="h-3.5 w-3.5" /> Consent saved on this browser
                </div>
              )}

              {error && <p className="text-xs sm:text-sm text-red-700">{error}</p>}

              <button
                type="submit"
                id="generate-pair-btn"
                disabled={busy || !voice || !consent || customText.trim().length < 3}
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--ink)] px-5 py-4 text-base font-medium text-white hover:bg-[var(--accent)] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {busy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Generating Voice A &amp; B…
                  </>
                ) : (
                  <>
                    Generate <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>

            {/* Optional benchmark prompt shortcut */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] px-5 py-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="text-sm font-semibold text-[var(--ink)]">
                  Or load a benchmark prompt
                </div>
                <p className="text-xs text-[var(--ink-muted)]">
                  Uses selected language &amp; voice without counting against your daily cap.
                </p>
              </div>
              <button
                type="button"
                id="load-benchmark-btn"
                onClick={handleNextBenchmark}
                disabled={busy || !voice || !consent}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2.5 text-xs sm:text-sm font-medium text-[var(--ink)] hover:border-[var(--ink)] disabled:opacity-50 transition-colors cursor-pointer shrink-0"
              >
                <Shuffle className="h-4 w-4" />
                Load benchmark
              </button>
              {benchmarkDoneMsg && (
                <p className="w-full text-xs text-[var(--ink-muted)] pt-1">{benchmarkDoneMsg}</p>
              )}
            </div>
          </form>
        )}

        {/* 3. LISTEN & RATE (LABELS HIDDEN, RANDOM A/B, 5 MANDATORY STARS) */}
        {screen === "evaluate" && prompt && (
          <section className="max-w-2xl mx-auto px-4 py-8 sm:py-10 space-y-7 animate-fade-in">
            <div className="flex items-center justify-between gap-3">
              <span className="font-mono text-xs uppercase text-[var(--ink-soft)]">
                {prompt.language} · {prompt.category} · {currentVoice?.name || voice}
              </span>
              {progress && (
                <span className="font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                  {progress.current} / {progress.total}
                </span>
              )}
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-1.5">
              <div className="text-[11px] uppercase tracking-wide text-[var(--ink-soft)]">
                Script spoken by both voices
              </div>
              <p className="text-base sm:text-lg text-[var(--ink)] leading-relaxed">{prompt.text}</p>
            </div>

            {/* Side-by-side players — NO autoplay, labels hidden */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <AudioPlayerCard
                id="clip-a"
                label="Voice A"
                sublabel="Hidden until you submit"
                src={leftUrl}
                isActive={activeAudio === "clip-a"}
                listened={listened.left}
                highlight={preferred === "left"}
                onPlayRequest={setActiveAudio}
                onListened={() => setListened((p) => ({ ...p, left: true }))}
              />
              <AudioPlayerCard
                id="clip-b"
                label="Voice B"
                sublabel="Hidden until you submit"
                src={rightUrl}
                isActive={activeAudio === "clip-b"}
                listened={listened.right}
                highlight={preferred === "right"}
                onPlayRequest={setActiveAudio}
                onListened={() => setListened((p) => ({ ...p, right: true }))}
              />
            </div>

            {/* Preference */}
            <div className="space-y-2.5">
              <div className="text-sm font-semibold text-[var(--ink)]">
                Which voice sounded better overall?
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "left", label: "Voice A" },
                    { id: "none", label: "No preference" },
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

            {/* Compact mobile tabs with live 5-rating completion count */}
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

            {/* Optional note */}
            <div className="space-y-1.5">
              <label htmlFor="eval-note" className="text-xs font-medium text-[var(--ink-muted)]">
                Private note{" "}
                <span className="text-[var(--ink-soft)]">
                  (optional, never shown on public dashboard)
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

            {error && <p className="text-sm text-red-700">{error}</p>}

            <button
              type="button"
              id="submit-eval-btn"
              disabled={!canSubmit}
              onClick={handleSubmitEvaluation}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--ink)] px-6 py-4 text-base font-medium text-white hover:bg-[var(--accent)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Submitting…
                </>
              ) : (
                <>
                  Submit &amp; unlock WAV download <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </section>
        )}

        {/* 4. REVEAL — BACKGROUND SNOWFALL + INTERACTIVE WIPE-SNOW ON MODEL NAMES */}
        {screen === "reveal" && reveal && (
          <>
            <SnowOverlay />
            <section className="relative z-20 max-w-2xl mx-auto px-4 py-10 sm:py-12 space-y-7 animate-fade-in">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#cce3da] bg-[var(--sage-soft)]/95 backdrop-blur-[2px] px-5 py-4">
                <div className="flex items-center gap-2.5 text-[var(--sage)]">
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold">
                      Review saved · Wipe snow to reveal models
                    </div>
                    <div className="text-xs opacity-85">
                      Thanks for your honest review. Downloads are unlocked below.
                    </div>
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 font-mono text-xs font-semibold text-[var(--ink)] tabular-nums border border-[#cce3da]">
                  <Coins className="h-3.5 w-3.5 text-[var(--accent)]" />
                  +{reveal.credits_awarded} cr · {reveal.credit_balance} total
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {(
                  [
                    {
                      side: "left" as const,
                      label: "Voice A",
                      model: reveal.left_model,
                      url: leftUrl,
                      downloadUrl: resolveDownloadUrl(reveal.left_download_url),
                      allowed: reveal.left_download_allowed,
                      picked: preferred === "left",
                    },
                    {
                      side: "right" as const,
                      label: "Voice B",
                      model: reveal.right_model,
                      url: rightUrl,
                      downloadUrl: resolveDownloadUrl(reveal.right_download_url),
                      allowed: reveal.right_download_allowed,
                      picked: preferred === "right",
                    },
                  ]
                ).map((item) => (
                  <div
                    key={item.side}
                    className={[
                      "rounded-2xl border p-4 space-y-3 bg-[var(--surface)]/95 backdrop-blur-[2px] shadow-xs",
                      item.picked ? "border-[var(--accent)]" : "border-[var(--border)]",
                    ].join(" ")}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase text-[var(--ink-soft)]">
                        {item.label}
                      </span>
                      {item.picked && (
                        <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]">
                          Your pick
                        </span>
                      )}
                    </div>

                    <SnowScratchReveal id={`snow-reveal-${item.side}`} text={item.model} />

                    <AudioPlayerCard
                      id={`reveal-${item.side}`}
                      label={item.label}
                      src={item.url}
                      isActive={activeAudio === `reveal-${item.side}`}
                      listened={true}
                      compact
                      onPlayRequest={setActiveAudio}
                      onListened={() => {}}
                    />
                    {item.allowed && item.downloadUrl ? (
                      <a
                        id={`download-${item.side}`}
                        href={item.downloadUrl}
                        className={[
                          "w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-medium transition-colors",
                          item.picked
                            ? "bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]"
                            : "bg-[var(--ink)] text-white hover:bg-[var(--accent)]",
                        ].join(" ")}
                      >
                        <Download className="h-4 w-4" /> Download WAV
                      </a>
                    ) : (
                      <p className="text-xs text-[var(--ink-soft)] text-center py-2">
                        Download disabled under model preview terms.
                      </p>
                    )}
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/95 px-4 py-3 text-xs text-[var(--ink-muted)] leading-relaxed">
                <strong className="text-[var(--ink)]">Credit model:</strong> When companies fund
                voice evaluations on Voxona, 50% of the evaluation value returns to reviewers as
                free TTS credits. Payouts are not active in this preview.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  id="reveal-another-btn"
                  onClick={openLab}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--ink)] px-5 py-3.5 text-sm font-medium text-white hover:bg-[var(--accent)] transition-colors cursor-pointer"
                >
                  Generate free again
                </button>
                <button
                  type="button"
                  id="reveal-dashboard-btn"
                  onClick={() => setScreen("dashboard")}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-5 py-3.5 text-sm font-medium text-[var(--ink)] hover:border-[var(--ink)] transition-colors cursor-pointer"
                >
                  <BarChart3 className="h-4 w-4" /> View live dashboard
                </button>
              </div>
            </section>
          </>
        )}

        {/* 5. DASHBOARD (frontend-unlocked after 1+ review) */}
        {screen === "dashboard" && <DashboardView onGenerateFree={openLab} />}
      </main>
    </div>
  );
}
