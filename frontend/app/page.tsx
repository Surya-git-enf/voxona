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
  Shuffle,
  Sparkles,
  Wand2,
} from "lucide-react";
import { AudioPlayerCard } from "@/components/AudioPlayerCard";
import { DashboardView } from "@/components/DashboardView";
import { RatingControls } from "@/components/RatingControls";
import { SnowOverlay } from "@/components/SnowOverlay";
import {
  fetchLanguages,
  fetchNextBenchmark,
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

type Screen = "welcome" | "setup" | "choose" | "evaluate" | "reveal" | "dashboard";

const EMPTY_RATINGS: RatingsState = {
  quality: null,
  language: null,
  slang: null,
  pronunciation: null,
  emotion: null,
  pacing: null,
  overall: null,
};

const MAX_CHARS = 500;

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

  // Setup state
  const [languages, setLanguages] = useState<LanguageInfo[]>(FALLBACK_LANGUAGES);
  const [language, setLanguage] = useState("hi");
  const [voices, setVoices] = useState<VoiceInfo[]>([]);
  const [voice, setVoice] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [experienceLevel, setExperienceLevel] = useState("");
  const [consent, setConsent] = useState(false);
  const [loadingVoices, setLoadingVoices] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceReload, setVoiceReload] = useState(0);

  // Choose state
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

  // Initialize anonymous tester UUID and saved unlock state
  useEffect(() => {
    const id = getOrCreateTesterId();
    setTesterId(id);
    setHasCompleted(getHasCompletedEval());
    setConsent(getHasConsented());

    fetchLanguages()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) setLanguages(list);
      })
      .catch(() => {
        // fallback list already set
      });

    if (id) {
      fetchWallet(id)
        .then((w) => setWalletBalance(w.balance))
        .catch(() => {
          // ignore wallet fetch error before backend wakes up
        });
    }
  }, []);

  // Load voices whenever selected language changes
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

  async function handleGenerateSample() {
    setError(null);
    setScriptBusy("generate");
    try {
      const res = await requestScript({ language, mode: "generate", vibe: "seasonal" });
      setCustomText(res.text);
      setScriptModelLabel(
        res.model === "sarvam-105b-conversations"
          ? "Written by Sarvam 105B Conversations"
          : "Seasonal script loaded"
      );
    } catch {
      setCustomText(SAMPLE_SCRIPTS[language] || SAMPLE_SCRIPTS.hi);
      setScriptModelLabel("Seasonal script loaded");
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

  async function handleSetupSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!voice) {
      setError("Please wait for voices to load and choose one.");
      return;
    }
    if (!consent) {
      setError("Please accept the consent checkbox to continue.");
      return;
    }
    setBusy(true);
    try {
      await saveProfile({
        tester_id: testerId,
        display_name: displayName.trim(),
        experience_level: experienceLevel,
        consent_accepted: true,
      });
      setHasConsented();
      setScreen("choose");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save setup. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateCustom(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBenchmarkDoneMsg(null);
    const trimmed = customText.trim();
    if (trimmed.length < 3) {
      setError("Enter at least 3 characters.");
      return;
    }
    setBusy(true);
    try {
      const res = await generateCustomPair({
        tester_id: testerId,
        language,
        voice,
        text: trimmed,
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
    setBusy(true);
    try {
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
      setError("Please star every category on both Voice A and Voice B before downloading.");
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
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur-sm">
        <div className="max-w-4xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setScreen(hasCompleted ? "choose" : "welcome")}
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
            {hasCompleted && (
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
                <strong className="font-medium text-[var(--ink)]">11 languages</strong>. Star
                quality, language, slang, and pronunciation — then keep the take you love.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 sm:gap-3 border-y border-[var(--border)] py-5 text-center sm:text-left animate-fade-in">
              <div className="space-y-1">
                <div className="font-mono text-[11px] text-[var(--accent)] tabular-nums">01</div>
                <div className="text-base font-semibold text-[var(--ink)]">Generate</div>
                <p className="text-[11px] text-[var(--ink-soft)] leading-snug">
                  Type a line or load a seasonal script
                </p>
              </div>
              <div className="space-y-1">
                <div className="font-mono text-[11px] text-[var(--accent)] tabular-nums">02</div>
                <div className="text-base font-semibold text-[var(--ink)]">Choose</div>
                <p className="text-[11px] text-[var(--ink-soft)] leading-snug">
                  Hear A vs B with hidden labels &amp; star both
                </p>
              </div>
              <div className="space-y-1">
                <div className="font-mono text-[11px] text-[var(--accent)] tabular-nums">03</div>
                <div className="text-base font-semibold text-[var(--ink)]">Download</div>
                <p className="text-[11px] text-[var(--ink-soft)] leading-snug">
                  Reveal models, save WAV &amp; earn credits
                </p>
              </div>
            </div>

            <div className="space-y-3 animate-fade-in">
              <button
                type="button"
                id="welcome-start-btn"
                onClick={() => setScreen("setup")}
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

        {/* 2. SETUP & CONSENT */}
        {screen === "setup" && (
          <form
            onSubmit={handleSetupSubmit}
            className="max-w-xl mx-auto px-4 py-8 sm:py-12 space-y-8 animate-fade-in"
          >
            <div className="space-y-2">
              <h1 className="font-serif text-3xl font-medium tracking-tight text-[var(--ink)]">
                Choose language &amp; voice
              </h1>
              <p className="text-sm text-[var(--ink-muted)]">
                Each voice is generated by two Bulbul models placed in random A / B order. Model
                names stay hidden until you submit.
              </p>
            </div>

            {/* 11-language grid */}
            <div className="space-y-2.5">
              <label className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-soft)]">
                Language ({languages.length})
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {languages.map((lang) => {
                  const active = lang.code === language;
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      id={`lang-${lang.code}`}
                      onClick={() => setLanguage(lang.code)}
                      className={[
                        "rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer",
                        active
                          ? "border-[var(--ink)] bg-[var(--ink)] text-white"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--border-strong)]",
                      ].join(" ")}
                    >
                      <div className="text-sm font-medium leading-tight">{lang.native}</div>
                      <div
                        className={[
                          "text-[11px] mt-0.5",
                          active ? "text-white/75" : "text-[var(--ink-soft)]",
                        ].join(" ")}
                      >
                        {lang.name}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Grouped Female / Male voice picker with emotion tags */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-soft)]">
                  Voice ({voices.length})
                </label>
                {voices.length > 0 && voices.length < 4 && (
                  <span className="text-[11px] text-[var(--ink-soft)]">
                    All {voices.length} Sarvam voices in {currentLang?.name}
                  </span>
                )}
              </div>

              {loadingVoices ? (
                <div className="flex items-center gap-2 text-sm text-[var(--ink-muted)] py-2">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading voices…
                </div>
              ) : voices.length === 0 ? (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 space-y-2">
                  <p className="text-xs text-[var(--ink-muted)]">
                    Could not load voices from API
                    {voiceError ? ` (${voiceError})` : ""}. If you just deployed on Vercel, add
                    your Vercel URL to <span className="font-mono">ALLOWED_ORIGINS</span> on Render
                    and redeploy.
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
                <div className="space-y-3">
                  {femaleVoices.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-medium text-[var(--ink-soft)]">Female</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {femaleVoices.map((v) => {
                          const active = v.id === voice;
                          return (
                            <button
                              key={v.id}
                              type="button"
                              id={`voice-${v.id}`}
                              onClick={() => setVoice(v.id)}
                              className={[
                                "flex items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-left transition-colors cursor-pointer",
                                active
                                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--border-strong)]",
                              ].join(" ")}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <Mic className="h-4 w-4 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-sm font-medium truncate">{v.name}</div>
                                  <div className="text-[11px] opacity-75 truncate">{v.style}</div>
                                </div>
                              </div>
                              {v.emotion && (
                                <span
                                  className={[
                                    "rounded-full px-2 py-0.5 text-[10px] font-medium shrink-0",
                                    active
                                      ? "bg-[var(--accent)]/15 text-[var(--accent)]"
                                      : "bg-[var(--surface-muted)] text-[var(--ink-muted)]",
                                  ].join(" ")}
                                >
                                  {v.emotion}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {maleVoices.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-medium text-[var(--ink-soft)]">Male</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {maleVoices.map((v) => {
                          const active = v.id === voice;
                          return (
                            <button
                              key={v.id}
                              type="button"
                              id={`voice-${v.id}`}
                              onClick={() => setVoice(v.id)}
                              className={[
                                "flex items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-left transition-colors cursor-pointer",
                                active
                                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--border-strong)]",
                              ].join(" ")}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <Mic className="h-4 w-4 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-sm font-medium truncate">{v.name}</div>
                                  <div className="text-[11px] opacity-75 truncate">{v.style}</div>
                                </div>
                              </div>
                              {v.emotion && (
                                <span
                                  className={[
                                    "rounded-full px-2 py-0.5 text-[10px] font-medium shrink-0",
                                    active
                                      ? "bg-[var(--accent)]/15 text-[var(--accent)]"
                                      : "bg-[var(--surface-muted)] text-[var(--ink-muted)]",
                                  ].join(" ")}
                                >
                                  {v.emotion}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Optional profile */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--border)]">
              <div className="space-y-1.5">
                <label
                  htmlFor="display-name"
                  className="text-xs font-medium text-[var(--ink-muted)]"
                >
                  Display name <span className="text-[var(--ink-soft)]">(optional)</span>
                </label>
                <input
                  id="display-name"
                  type="text"
                  maxLength={60}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Surya"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-soft)]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="experience-level"
                  className="text-xs font-medium text-[var(--ink-muted)]"
                >
                  Experience <span className="text-[var(--ink-soft)]">(optional)</span>
                </label>
                <select
                  id="experience-level"
                  value={experienceLevel}
                  onChange={(e) => setExperienceLevel(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--ink)]"
                >
                  <option value="">Prefer not to say</option>
                  <option value="casual">Everyday listener</option>
                  <option value="creator">Content creator</option>
                  <option value="developer">Developer / AI builder</option>
                  <option value="linguist">Language expert</option>
                </select>
              </div>
            </div>

            {/* Mandatory consent */}
            <label className="flex items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 cursor-pointer">
              <input
                id="consent-checkbox"
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-1 h-4 w-4 accent-[var(--accent)] shrink-0"
              />
              <span className="text-xs text-[var(--ink-muted)] leading-relaxed">
                I agree to review audio takes honestly. I understand that{" "}
                <strong className="text-[var(--ink)]">
                  aggregated, anonymized results may be shared with paying companies
                </strong>{" "}
                benchmarking voice models. No personal account is created; only a random ID is
                saved in this browser.
              </span>
            </label>

            {error && <p className="text-sm text-red-700">{error}</p>}

            <button
              type="submit"
              id="setup-continue-btn"
              disabled={busy || !voice || !consent}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--ink)] px-6 py-4 text-base font-medium text-white hover:bg-[var(--accent)] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Saving…
                </>
              ) : (
                <>
                  Continue <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        )}

        {/* 3. CHOOSE: CREATE YOUR VOICE COMPARISON (PRIMARY) OR BENCHMARK */}
        {screen === "choose" && (
          <section className="max-w-xl mx-auto px-4 py-8 sm:py-12 space-y-6 animate-fade-in">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-mono text-[var(--ink-muted)]">
                {currentLang?.native} · {currentVoice?.name || voice}
                {currentVoice?.emotion ? ` · ${currentVoice.emotion}` : ""}
              </div>
              <button
                type="button"
                onClick={() => setScreen("setup")}
                className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
              >
                Change
              </button>
            </div>

            <div className="space-y-1.5">
              <h1 className="font-serif text-3xl font-medium tracking-tight text-[var(--ink)]">
                Create your voice comparison
              </h1>
              <p className="text-sm text-[var(--ink-muted)]">
                Type a line for your reel, ad, or New Year wish. Hear Voice A and Voice B, star
                both, and download the take you like best.
              </p>
            </div>

            <form
              onSubmit={handleGenerateCustom}
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="custom-script" className="text-sm font-semibold text-[var(--ink)]">
                  Your script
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
                rows={5}
                maxLength={MAX_CHARS}
                value={customText}
                onChange={(e) => {
                  setCustomText(e.target.value);
                  if (scriptModelLabel) setScriptModelLabel(null);
                }}
                placeholder={`Write in native ${currentLang?.name || ""} script, or tap Try sample for a fresh seasonal New Year script…`}
                className="w-full resize-none rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-base text-[var(--ink)] placeholder:text-[var(--ink-soft)] leading-relaxed"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-soft)]">
                <span>
                  {scriptModelLabel
                    ? scriptModelLabel
                    : remainingToday !== null
                      ? `${remainingToday} custom pairs left today`
                      : "Script writer: Sarvam 105B Conversations · punctuation-tuned for natural speech"}
                </span>
                <span className="font-mono tabular-nums">
                  {customText.length}/{MAX_CHARS}
                </span>
              </div>

              <button
                type="submit"
                id="generate-pair-btn"
                disabled={busy || customText.trim().length < 3}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--ink)] px-5 py-3.5 text-sm font-medium text-white hover:bg-[var(--accent)] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {busy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Generating Voice A &amp; B…
                  </>
                ) : (
                  <>
                    Generate Voice A &amp; B <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-5 space-y-3">
              <div className="space-y-1">
                <div className="text-sm font-semibold text-[var(--ink)]">
                  Or try a seasonal benchmark prompt
                </div>
                <p className="text-xs text-[var(--ink-muted)]">
                  Compare tricky names, numbers, slang, and festive emotion without using your
                  daily generation limit.
                </p>
              </div>
              <button
                type="button"
                id="load-benchmark-btn"
                onClick={handleNextBenchmark}
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-3 text-sm font-medium text-[var(--ink)] hover:border-[var(--ink)] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Shuffle className="h-4 w-4" />
                Load benchmark prompt
              </button>
              {benchmarkDoneMsg && (
                <p className="text-xs text-[var(--ink-muted)] pt-1">{benchmarkDoneMsg}</p>
              )}
            </div>

            {error && <p className="text-sm text-red-700">{error}</p>}
          </section>
        )}

        {/* 4. LISTEN & RATE (LABELS HIDDEN, RANDOM A/B, MANDATORY STARS) */}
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
            <div className="space-y-3">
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

            {/* Compact mobile tabs with live completion count */}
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
                placeholder="e.g. Great emotion shift, or awkward pronunciation on 2027…"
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

        {/* 5. REVEAL, SNOWFALL, DOWNLOAD & CREDITS */}
        {screen === "reveal" && reveal && (
          <>
            <SnowOverlay />
            <section className="relative z-20 max-w-2xl mx-auto px-4 py-10 sm:py-12 space-y-7 animate-fade-in">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#cce3da] bg-[var(--sage-soft)] px-5 py-4">
                <div className="flex items-center gap-2.5 text-[var(--sage)]">
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold">
                      Models revealed · Ready to download
                    </div>
                    <div className="text-xs opacity-85">
                      Thanks for your honest review — enjoy the season!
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
                      "rounded-2xl border p-4 space-y-3 bg-[var(--surface)]",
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
                    <div className="font-mono text-base font-semibold text-[var(--ink)]">
                      {item.model}
                    </div>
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

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-3 text-xs text-[var(--ink-muted)] leading-relaxed">
                <strong className="text-[var(--ink)]">Credit model:</strong> When companies fund
                voice evaluations on Voxona, 50% of the evaluation value returns to reviewers as
                free TTS credits. Payouts are not active in this preview.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  id="reveal-another-btn"
                  onClick={() => {
                    resetEvalState();
                    setScreen("choose");
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--ink)] px-5 py-3.5 text-sm font-medium text-white hover:bg-[var(--accent)] transition-colors cursor-pointer"
                >
                  Generate another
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

        {/* 6. DASHBOARD (frontend-unlocked after 1+ review) */}
        {screen === "dashboard" && <DashboardView onBack={() => setScreen("choose")} />}
      </main>
    </div>
  );
}
