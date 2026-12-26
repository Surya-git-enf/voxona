"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Coins,
  Download,
  Loader2,
  Lock,
  Mic,
  Shuffle,
  Sparkles,
} from "lucide-react";
import { AudioPlayerCard } from "@/components/AudioPlayerCard";
import { DashboardView } from "@/components/DashboardView";
import { RatingControls } from "@/components/RatingControls";
import {
  fetchLanguages,
  fetchNextBenchmark,
  fetchVoices,
  fetchWallet,
  generateCustomPair,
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
  SAMPLE_SCRIPTS,
  type FailureTag,
  type LanguageInfo,
  type MetricKey,
  type PromptItem,
  type Ratings,
  type SubmitResponse,
  type VoiceInfo,
} from "@/lib/types";

type Screen = "welcome" | "setup" | "choose" | "evaluate" | "reveal" | "dashboard";

const DEFAULT_RATINGS: Ratings = {
  quality: 3,
  language: 3,
  slang: 3,
  pronunciation: 3,
  emotion: 3,
  pacing: 3,
  overall: 3,
};

const MAX_CHARS = 200;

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
  const [error, setError] = useState<string | null>(null);
  const [benchmarkDoneMsg, setBenchmarkDoneMsg] = useState<string | null>(null);

  // Active blind evaluation state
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
  const [leftRatings, setLeftRatings] = useState<Ratings>({ ...DEFAULT_RATINGS });
  const [rightRatings, setRightRatings] = useState<Ratings>({ ...DEFAULT_RATINGS });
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

  function resetEvalState() {
    setListened({ left: false, right: false });
    setActiveAudio("");
    setPreferred("");
    setLeftRatings({ ...DEFAULT_RATINGS });
    setRightRatings({ ...DEFAULT_RATINGS });
    setLeftTags([]);
    setRightTags([]);
    setNote("");
    setRateTab("left");
    setReveal(null);
    setError(null);
    setBenchmarkDoneMsg(null);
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
      setError("Please play both Clip A and Clip B before submitting.");
      return;
    }
    if (!preferred) {
      setError("Please choose Clip A, Clip B, or No preference.");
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
      setError(err instanceof Error ? err.message : "Could not submit evaluation.");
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

  const canSubmit = listened.left && listened.right && preferred !== "" && !busy;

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
            Voxora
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
          <section className="max-w-xl mx-auto px-4 py-12 sm:py-20 space-y-10 animate-fade-in">
            <div className="space-y-4">
              <h1 className="font-serif text-4xl sm:text-5xl font-medium leading-[1.1] tracking-tight text-[var(--ink)]">
                Blind voice lab for Indian speech.
              </h1>
              <p className="text-base sm:text-lg text-[var(--ink-muted)] leading-relaxed">
                Generate audio across <strong>11 Indian-ready languages</strong> (Hindi, Telugu,
                Tamil &amp; 8 more), compare two unnamed voices side-by-side, and rate quality,
                slang, and pronunciation to <strong>unlock your free WAV download</strong>.
              </p>
            </div>

            <div className="space-y-3 border-y border-[var(--border)] py-6">
              <div className="flex items-start gap-4">
                <span className="font-mono text-xs text-[var(--accent)] pt-0.5 tabular-nums">
                  01
                </span>
                <div>
                  <div className="text-sm font-semibold text-[var(--ink)]">
                    Type your script or pick a prompt
                  </div>
                  <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                    Works for reels, voiceovers, IVR lines, and code-mixed slang in 11 languages.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-4">
                <span className="font-mono text-xs text-[var(--accent)] pt-0.5 tabular-nums">
                  02
                </span>
                <div>
                  <div className="text-sm font-semibold text-[var(--ink)]">
                    Listen blindly — no model names
                  </div>
                  <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                    Hear Clip A and Clip B in random order and rate naturalness, language, slang,
                    and pronunciation.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-4">
                <span className="font-mono text-xs text-[var(--accent)] pt-0.5 tabular-nums">
                  03
                </span>
                <div>
                  <div className="text-sm font-semibold text-[var(--ink)]">
                    Unlock free WAV download + credits
                  </div>
                  <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                    Submit to reveal which model generated each clip, download the audio, and earn
                    wallet credits.
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                id="welcome-start-btn"
                onClick={() => setScreen("setup")}
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--ink)] px-6 py-4 text-base font-medium text-white hover:bg-[var(--accent)] transition-colors cursor-pointer"
              >
                Start listening
                <ArrowRight className="h-4 w-4" />
              </button>
              <p className="text-center text-xs text-[var(--ink-soft)]">
                No sign-up required. Built for the Sarvam AI Year-End Hackathon (Bulbul models).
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
                Each voice is rendered on two unnamed Sarvam Bulbul models so comparisons stay
                completely blind.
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

            {/* Voice selector */}
            <div className="space-y-2.5">
              <label className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-soft)]">
                Voice
              </label>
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
                <div className="grid grid-cols-2 gap-2">
                  {voices.map((v) => {
                    const active = v.id === voice;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        id={`voice-${v.id}`}
                        onClick={() => setVoice(v.id)}
                        className={[
                          "flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium transition-colors cursor-pointer",
                          active
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                            : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--border-strong)]",
                        ].join(" ")}
                      >
                        <Mic className="h-4 w-4 shrink-0" />
                        <span>{v.name}</span>
                      </button>
                    );
                  })}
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
                I agree to evaluate audio clips honestly. I understand that{" "}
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

        {/* 3. CHOOSE: CREATE YOUR OWN AUDIO (PRIMARY) OR BENCHMARK */}
        {screen === "choose" && (
          <section className="max-w-xl mx-auto px-4 py-8 sm:py-12 space-y-6 animate-fade-in">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-mono text-[var(--ink-muted)]">
                {currentLang?.native} · {currentVoice?.name || voice}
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
                Create a blind voice pair
              </h1>
              <p className="text-sm text-[var(--ink-muted)]">
                Type the line you want for your video, ad, or note. Hear both unnamed models, rate
                them, and download the winner free.
              </p>
            </div>

            <form
              onSubmit={handleGenerateCustom}
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="custom-script" className="text-sm font-semibold text-[var(--ink)]">
                  Your text
                </label>
                <button
                  type="button"
                  onClick={() => setCustomText(SAMPLE_SCRIPTS[language] || SAMPLE_SCRIPTS.hi)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" /> Try sample
                </button>
              </div>

              <textarea
                id="custom-script"
                rows={4}
                maxLength={MAX_CHARS}
                value={customText}
                onChange={(e) => setCustomText(e.target.value)}
                placeholder={`Write in native ${currentLang?.name || ""} script for best quality (English words for code-mix are fine)…`}
                className="w-full resize-none rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-base text-[var(--ink)] placeholder:text-[var(--ink-soft)] leading-relaxed"
              />

              <div className="flex items-center justify-between text-xs text-[var(--ink-soft)]">
                <span>
                  {remainingToday !== null
                    ? `${remainingToday} custom pairs left today`
                    : "Tip: native script sounds much more natural"}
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
                    <Loader2 className="h-4 w-4 animate-spin" /> Generating Clip A &amp; B…
                  </>
                ) : (
                  <>
                    Generate blind pair <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-5 space-y-3">
              <div className="space-y-1">
                <div className="text-sm font-semibold text-[var(--ink)]">
                  Or rate a benchmark prompt
                </div>
                <p className="text-xs text-[var(--ink-muted)]">
                  Help compare tricky names, numbers, emotion, and slang across models without
                  using daily generation quota.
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

        {/* 4. BLIND LISTEN & RATE */}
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
                Script spoken by both clips
              </div>
              <p className="text-lg sm:text-xl text-[var(--ink)] leading-relaxed">{prompt.text}</p>
            </div>

            {/* Blind players — NO autoplay, NO model names */}
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <AudioPlayerCard
                  id="clip-a"
                  label="Clip A"
                  sublabel="Unnamed model"
                  src={leftUrl}
                  isActive={activeAudio === "clip-a"}
                  listened={listened.left}
                  highlight={preferred === "left"}
                  onPlayRequest={setActiveAudio}
                  onListened={() => setListened((p) => ({ ...p, left: true }))}
                />
                <AudioPlayerCard
                  id="clip-b"
                  label="Clip B"
                  sublabel="Unnamed model"
                  src={rightUrl}
                  isActive={activeAudio === "clip-b"}
                  listened={listened.right}
                  highlight={preferred === "right"}
                  onPlayRequest={setActiveAudio}
                  onListened={() => setListened((p) => ({ ...p, right: true }))}
                />
              </div>
              {(!listened.left || !listened.right) && (
                <p className="flex items-center gap-1.5 text-xs text-[var(--ink-muted)]">
                  <Lock className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Listen to both Clip A and Clip B to unlock submission &amp; download.
                </p>
              )}
            </div>

            {/* Preference */}
            <div className="space-y-2.5">
              <div className="text-sm font-semibold text-[var(--ink)]">
                Which clip sounded better overall?
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "left", label: "Clip A" },
                    { id: "none", label: "No preference" },
                    { id: "right", label: "Clip B" },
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

            {/* Compact mobile tabs for rating Clip A & Clip B */}
            <div className="space-y-3">
              <div className="grid grid-cols-2 rounded-xl bg-[var(--surface-muted)] p-1">
                <button
                  type="button"
                  onClick={() => setRateTab("left")}
                  className={[
                    "rounded-lg py-2 text-sm font-medium transition-colors cursor-pointer",
                    rateTab === "left"
                      ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                      : "text-[var(--ink-muted)]",
                  ].join(" ")}
                >
                  Rate Clip A {leftTags.length > 0 ? `(${leftTags.length})` : ""}
                </button>
                <button
                  type="button"
                  onClick={() => setRateTab("right")}
                  className={[
                    "rounded-lg py-2 text-sm font-medium transition-colors cursor-pointer",
                    rateTab === "right"
                      ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                      : "text-[var(--ink-muted)]",
                  ].join(" ")}
                >
                  Rate Clip B {rightTags.length > 0 ? `(${rightTags.length})` : ""}
                </button>
              </div>

              {rateTab === "left" ? (
                <RatingControls
                  sideLabel="Clip A"
                  ratings={leftRatings}
                  tags={leftTags}
                  onChangeRating={(k, v) => updateRating("left", k, v)}
                  onToggleTag={(t) => toggleTag("left", t)}
                />
              ) : (
                <RatingControls
                  sideLabel="Clip B"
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
                Private note <span className="text-[var(--ink-soft)]">(optional, never shown on public dashboard)</span>
              </label>
              <textarea
                id="eval-note"
                rows={2}
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Mispronounced ₹1,250 or sounded robotic on the English word…"
                className="w-full resize-none rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-soft)]"
              />
            </div>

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

        {/* 5. REVEAL, DOWNLOAD & CREDITS */}
        {screen === "reveal" && reveal && (
          <section className="max-w-2xl mx-auto px-4 py-10 sm:py-12 space-y-7 animate-fade-in">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#cce3da] bg-[var(--sage-soft)] px-5 py-4">
              <div className="flex items-center gap-2.5 text-[var(--sage)]">
                <CheckCircle2 className="h-5 w-5 shrink-0" />
                <div>
                  <div className="text-sm font-semibold">Models revealed · Download unlocked</div>
                  <div className="text-xs opacity-85">Thank you for rating blindly.</div>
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
                    label: "Clip A",
                    model: reveal.left_model,
                    url: leftUrl,
                    downloadUrl: resolveDownloadUrl(reveal.left_download_url),
                    allowed: reveal.left_download_allowed,
                    picked: preferred === "left",
                  },
                  {
                    side: "right" as const,
                    label: "Clip B",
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
              <strong className="text-[var(--ink)]">Credit model (vision):</strong> When companies
              fund voice evaluations on Voxora, 50% of the evaluation value returns to testers as
              free TTS credits. No cash payments are active in this hackathon build.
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
                Create or rate another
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
        )}

        {/* 6. DASHBOARD (frontend-unlocked after 1+ rating) */}
        {screen === "dashboard" && (
          <DashboardView onBack={() => setScreen("choose")} />
        )}
      </main>
    </div>
  );
}
