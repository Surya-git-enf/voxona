"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Bug,
  Check,
  Globe2,
  Languages,
  Loader2,
  Mic,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Wand2,
} from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { MultiLangPanel } from "@/components/MultiLangPanel";
import { VoiceMicButton } from "@/components/VoiceMicButton";
import { WaveformLoader, WaveformOverlay } from "@/components/WaveformLoader";
import {
  fetchLanguages,
  fetchNextBenchmark,
  fetchPublicConfig,
  fetchStressTests,
  fetchVoices,
  generateCustomPair,
  requestScript,
  requestTranslate,
  saveProfile,
  type StressTestItem,
} from "@/lib/api";
import { saveActivePair } from "@/lib/session";
import {
  getHasConsented,
  getOrCreateTesterId,
  setHasConsented,
} from "@/lib/tester";
import {
  FALLBACK_LANGUAGES,
  SAMPLE_SCRIPTS,
  refineScriptLocally,
  type LanguageInfo,
  type VoiceInfo,
} from "@/lib/types";

const MAX_CHARS = 500;
const SAMPLE_RATES = [8000, 16000, 22050, 24000, 32000, 44100, 48000];
const DEFAULT_VOICE_SETTINGS = {
  pace: 1.0,
  pitch: 0.0,
  loudness: 1.0,
  temperature: 0.45,
  sampleRate: 48000,
  enablePreprocessing: true,
};

type StudioMode = "single" | "bughunt" | "multilang";

export default function GeneratePage() {
  const router = useRouter();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [mode, setMode] = useState<StudioMode>("single");
  const [testerId, setTesterId] = useState("");
  const [languages, setLanguages] = useState<LanguageInfo[]>(FALLBACK_LANGUAGES);
  const [language, setLanguage] = useState("hi");
  const [voices, setVoices] = useState<VoiceInfo[]>([]);
  const [voice, setVoice] = useState("");
  const [stressTests, setStressTests] = useState<StressTestItem[]>([]);
  const [activeStress, setActiveStress] = useState<StressTestItem | null>(null);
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
  const [proTagsEnabled, setProTagsEnabled] = useState(false);
  const [proEmotionTags, setProEmotionTags] = useState<string[]>([]);
  const [proSoundTags, setProSoundTags] = useState<string[]>([]);
  const [cueLevel, setCueLevel] = useState<"low" | "med" | "high">("med");

  const [customText, setCustomText] = useState("");
  const [busy, setBusy] = useState(false);
  const [openingNext, setOpeningNext] = useState(false);
  const [tabSwitching, setTabSwitching] = useState(false);
  const tabSwitchTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (tabSwitchTimerRef.current) {
        window.clearTimeout(tabSwitchTimerRef.current);
      }
    };
  }, []);
  const [scriptBusy, setScriptBusy] = useState<"generate" | "refine" | "translate" | null>(null);
  const [scriptModelLabel, setScriptModelLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [benchmarkDoneMsg, setBenchmarkDoneMsg] = useState<string | null>(null);

  useEffect(() => {
    setTesterId(getOrCreateTesterId());
    const saved = getHasConsented();
    setConsent(saved);
    setConsentSaved(saved);

    fetchLanguages()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) setLanguages(list);
      })
      .catch(() => {});

    fetchPublicConfig()
      .then((cfg) => {
        setDailyLimit(cfg.user_daily_limit);
        setPace(cfg.defaults.pace);
        setPitch(cfg.defaults.pitch);
        setLoudness(cfg.defaults.loudness);
        setTemperature(cfg.defaults.temperature);
        setSampleRate(cfg.defaults.sample_rate);
        setEnablePreprocessing(cfg.defaults.enable_preprocessing);
        setProTagsEnabled(Boolean(cfg.pro_tags_enabled));
        setProEmotionTags(Array.isArray(cfg.pro_emotion_tags) ? cfg.pro_emotion_tags : []);
        setProSoundTags(Array.isArray(cfg.pro_sound_tags) ? cfg.pro_sound_tags : []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    router.prefetch("/evaluate");
  }, [router]);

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
              : "Couldn't connect right now. Please try again."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingVoices(false);
      });

    fetchStressTests(language)
      .then((list) => {
        if (cancelled) return;
        setStressTests(Array.isArray(list) ? list : []);
        setActiveStress(null);
      })
      .catch(() => {
        if (!cancelled) setStressTests([]);
      });

    return () => {
      cancelled = true;
    };
  }, [language, voiceReload]);

  const currentLang = useMemo(
    () => languages.find((l) => l.code === language) || languages[0],
    [languages, language]
  );

  const currentVoice = useMemo(() => voices.find((v) => v.id === voice), [voices, voice]);
  const femaleVoices = useMemo(() => voices.filter((v) => v.gender !== "male"), [voices]);
  const maleVoices = useMemo(() => voices.filter((v) => v.gender === "male"), [voices]);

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
      setScriptModelLabel("Ready to read");
    } catch {
      setCustomText(SAMPLE_SCRIPTS[language] || SAMPLE_SCRIPTS.hi);
      setScriptModelLabel("Sample ready");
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
      setScriptModelLabel("Polished for natural speech");
    } catch {
      setCustomText(refineScriptLocally(trimmed, MAX_CHARS));
      setScriptModelLabel("Polished for natural speech");
    } finally {
      setScriptBusy(null);
    }
  }

  async function handleTranslate() {
    const trimmed = customText.trim();
    if (!trimmed) return;
    setError(null);
    setScriptBusy("translate");
    try {
      const gender =
        currentVoice?.gender === "male"
          ? "Male"
          : currentVoice?.gender === "female"
            ? "Female"
            : undefined;
      const res = await requestTranslate({
        text: trimmed,
        target_language: language,
        source_language: "auto",
        speaker_gender: gender,
      });
      setCustomText(res.text);
      setScriptModelLabel(`Translated to ${currentLang?.name || language}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't translate right now. Please try again.");
    } finally {
      setScriptBusy(null);
    }
  }

  function insertTag(tag: string) {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : customText.length;
    const end = el ? el.selectionEnd : customText.length;
    const before = customText.slice(0, start);
    const after = customText.slice(end);
    const prefix = before.length > 0 && !before.endsWith(" ") && !before.endsWith("\n") ? " " : "";
    const suffix = after.startsWith(" ") || after.startsWith("\n") ? "" : " ";
    const insertion = `${prefix}${tag}${suffix}`;
    const next = `${before}${insertion}${after}`;
    if (next.length > MAX_CHARS) return;
    setCustomText(next);
    if (scriptModelLabel) setScriptModelLabel(null);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const pos = start + insertion.length;
      el.setSelectionRange(pos, pos);
    });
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
    let navigating = false;
    try {
      const ok = await ensureConsentSaved();
      if (!ok) {
        return;
      }
      const res = await generateCustomPair({
        tester_id: testerId,
        language,
        voice,
        text: trimmed,
        category: mode === "bughunt" && activeStress ? activeStress.category : "custom",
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
      saveActivePair({
        comparisonId: res.comparison_id,
        prompt: res.prompt,
        progress: null,
        leftUrl: res.left_url,
        rightUrl: res.right_url,
        voiceName: currentVoice?.name || voice,
        voiceId: voice,
        remainingToday: typeof res.remaining_today === "number" ? res.remaining_today : null,
      });
      navigating = true;
      setOpeningNext(true);
      router.push("/evaluate");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation failed. Please retry.");
    } finally {
      if (!navigating) {
        setBusy(false);
        setOpeningNext(false);
      }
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
    let navigating = false;
    try {
      const ok = await ensureConsentSaved();
      if (!ok) {
        return;
      }
      const res = await fetchNextBenchmark(testerId, language, voice);
      if (res.done) {
        setBenchmarkDoneMsg(
          res.total === 0
            ? `No ready-made prompts for ${currentVoice?.name || voice} (${currentLang?.name}) yet. Write your own line above.`
            : `You've tried all ${res.total} ready-made prompts for ${currentVoice?.name || voice}. Write your own line or pick another voice.`
        );
        return;
      }
      saveActivePair({
        comparisonId: res.comparison_id,
        prompt: res.prompt,
        progress: res.progress && res.total ? { current: res.progress, total: res.total } : null,
        leftUrl: res.left_url,
        rightUrl: res.right_url,
        voiceName: currentVoice?.name || voice,
        voiceId: voice,
        remainingToday: null,
      });
      navigating = true;
      setOpeningNext(true);
      router.push("/evaluate");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load a prompt right now. Please try again.");
    } finally {
      if (!navigating) {
        setBusy(false);
        setOpeningNext(false);
      }
    }
  }

  const hasCustomInput = customText.trim().length > 0;

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader />
      {busy && (
        <WaveformOverlay
          label={openingNext ? "Opening comparison…" : "Generating Voice A & B…"}
        />
      )}

      <main className="flex-1">
        <div className="max-w-2xl mx-auto px-4 py-7 sm:py-10 space-y-6 animate-fade-in">
          <div className="flex items-center gap-2 text-[11px] font-medium text-[var(--ink-soft)] overflow-x-auto pb-0.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ink)] px-2.5 py-0.5 text-white shrink-0">
              <span className="font-mono text-[10px]">1</span> Create
            </span>
            <span aria-hidden="true">→</span>
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 shrink-0">
              <span className="font-mono text-[10px]">2</span> Listen blind
            </span>
            <span aria-hidden="true">→</span>
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 shrink-0">
              <span className="font-mono text-[10px]">3</span> Reveal &amp; save
            </span>
          </div>

          <div className="space-y-3">
            <div className="space-y-1">
              <h1 className="font-serif text-3xl font-medium tracking-tight text-[var(--ink)]">
                {mode === "bughunt"
                  ? "Bug Hunt"
                  : mode === "multilang"
                    ? "One line, three languages"
                    : "Create & compare"}
              </h1>
              <p className="text-sm text-[var(--ink-muted)]">
                {mode === "bughunt"
                  ? "Real names, prices, and emotion — hear what holds up."
                  : mode === "multilang"
                    ? "One line, spoken naturally across three languages."
                    : "Write a line and hear it come to life in two voices."}
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Choose mode"
              className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--surface-muted)] p-1 border border-[var(--border)]"
            >
              {(
                [
                  { id: "single", label: "Single", icon: Sparkles },
                  { id: "bughunt", label: "Bug Hunt", icon: Bug },
                  { id: "multilang", label: "3 Languages", icon: Globe2 },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = mode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`mode-tab-${tab.id}`}
                    aria-selected={active}
                    onClick={() => {
                      if (tab.id === mode) return;
                      setMode(tab.id);
                      setError(null);
                      setTabSwitching(true);
                      if (tabSwitchTimerRef.current) {
                        window.clearTimeout(tabSwitchTimerRef.current);
                      }
                      tabSwitchTimerRef.current = window.setTimeout(() => {
                        setTabSwitching(false);
                        tabSwitchTimerRef.current = null;
                      }, 380);
                    }}
                    className={[
                      "inline-flex items-center justify-center gap-1.5 rounded-lg py-2 px-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap",
                      active
                        ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                        : "text-[var(--ink-muted)] hover:text-[var(--ink)]",
                    ].join(" ")}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {tabSwitching ? (
            <div className="py-16 flex items-center justify-center">
              <WaveformLoader size="md" />
            </div>
          ) : mode === "multilang" ? (
            <MultiLangPanel
              testerId={testerId}
              languages={languages}
              dailyLimit={dailyLimit}
              proTagsEnabled={proTagsEnabled}
              proEmotionTags={proEmotionTags}
              proSoundTags={proSoundTags}
              consent={consent}
              consentSaved={consentSaved}
              onConsentChange={setConsent}
              ensureConsentSaved={ensureConsentSaved}
              pace={pace}
              pitch={pitch}
              loudness={loudness}
              sampleRate={sampleRate}
            />
          ) : (
            <form onSubmit={handleGenerateCustom} className="space-y-6">
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4">
            {/* 1. Language selector */}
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

            {/* 2. Voice selector */}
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
                    Couldn&apos;t load voices right now
                    {voiceError ? ` — ${voiceError}` : ""}. Please try again.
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

            {/* Optional 1-tap Bug Hunt challenges */}
            {mode === "bughunt" && (
              <div className="space-y-2 pt-3 border-t border-[var(--border)]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-soft)]">
                    Pick a tricky test
                  </span>
                  {activeStress && (
                    <span className="text-[11px] font-medium text-[var(--accent)]">
                      {activeStress.label}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {stressTests.map((item) => {
                    const active = activeStress?.id === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        id={`stress-${item.id}`}
                        onClick={() => {
                          setActiveStress(item);
                          setCustomText(item.text);
                          setScriptModelLabel(null);
                          setError(null);
                        }}
                        className={[
                          "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                          active
                            ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                            : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)]",
                        ].join(" ")}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
                {activeStress?.listen_for && (
                  <p className="rounded-lg bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--ink-muted)]">
                    <strong className="font-semibold text-[var(--ink)]">Listen for:</strong>{" "}
                    {activeStress.listen_for}
                  </p>
                )}
              </div>
            )}

            {/* 3. Prompt script box */}
            <div className="space-y-2.5 pt-3 border-t border-[var(--border)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="custom-script"
                  className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-soft)]"
                >
                  3. Prompt script
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {hasCustomInput && (
                    <>
                      <button
                        type="button"
                        id="translate-script-btn"
                        disabled={scriptBusy !== null}
                        onClick={handleTranslate}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs font-medium text-[var(--ink-muted)] hover:border-[var(--border-strong)] disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        {scriptBusy === "translate" ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Languages className="h-3.5 w-3.5" />
                        )}
                        Translate
                      </button>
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
                    </>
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

              <div className="relative">
                <textarea
                  ref={textareaRef}
                  id="custom-script"
                  rows={4}
                  maxLength={MAX_CHARS}
                  value={customText}
                  onChange={(e) => {
                    setCustomText(e.target.value);
                    if (scriptModelLabel) setScriptModelLabel(null);
                  }}
                  placeholder={`Write in ${currentLang?.name || "your language"} or tap the blue mic to speak…`}
                  className="w-full resize-none rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 pr-14 text-base text-[var(--ink)] placeholder:text-[var(--ink-soft)] leading-relaxed"
                />
                <VoiceMicButton
                  id="single-mic-btn"
                  language={language}
                  onTranscript={(transcript) => {
                    setError(null);
                    setCustomText((prev) => {
                      const base = prev.trim();
                      const next = base ? `${base} ${transcript}` : transcript;
                      return next.slice(0, MAX_CHARS);
                    });
                    setScriptModelLabel("Transcribed from your voice");
                  }}
                  onError={(msg) => setError(msg)}
                  className="absolute top-2.5 right-2.5"
                />
              </div>

              {proTagsEnabled && (proEmotionTags.length > 0 || proSoundTags.length > 0) && (
                <div className="space-y-1.5" aria-label="Tone and reaction cues">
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
                      const chip = cueLevel === "med" ? `<${tag}>` : `<${tag}-${cueLevel}>`;
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => insertTag(chip)}
                          className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 font-mono text-[10px] text-[var(--ink-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer"
                        >
                          {chip}
                        </button>
                      );
                    })}
                    {proSoundTags.map((tag) => {
                      const chip =
                        cueLevel === "med" ? `[${tag}]` : `[${tag}-${cueLevel.toUpperCase()}]`;
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => insertTag(chip)}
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

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-soft)]">
                <span>
                  {scriptModelLabel
                    ? scriptModelLabel
                    : dailyLimit
                      ? `${dailyLimit} daily sessions`
                      : "Write naturally for best results"}
                </span>
                <span className="font-mono tabular-nums">
                  {customText.length}/{MAX_CHARS}
                </span>
              </div>
            </div>

            {/* Optional collapsible voice settings */}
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
                    ({pace.toFixed(2)}× ·{" "}
                    {(sampleRate / 1000).toFixed(sampleRate % 1000 === 0 ? 0 : 1)} kHz)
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
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-[var(--ink-soft)]">
                      Accent &amp; pronunciation preset
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: "clear", label: "Clear", temp: 0.3, paceVal: 0.96 },
                          { id: "balanced", label: "Balanced", temp: 0.45, paceVal: 1.0 },
                          { id: "expressive", label: "Expressive", temp: 0.7, paceVal: 1.02 },
                        ] as const
                      ).map((preset) => {
                        const active = Math.abs(temperature - preset.temp) < 0.06;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              setTemperature(preset.temp);
                              setPace(preset.paceVal);
                            }}
                            className={[
                              "rounded-lg border py-1.5 text-xs font-medium transition-colors cursor-pointer",
                              active
                                ? "border-[var(--ink)] bg-[var(--ink)] text-white"
                                : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:border-[var(--border-strong)]",
                            ].join(" ")}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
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
                            {sr === 48000
                              ? "48 kHz (studio)"
                              : sr === 44100
                                ? "44.1 kHz (CD)"
                                : `${sr / 1000} kHz`}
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
                </div>
              )}
            </div>

            {/* Compact consent */}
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
                    <strong className="text-[var(--ink)]">
                      Aggregated, anonymous ratings may be shared
                    </strong>{" "}
                    with partner companies improving voice AI.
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
                <Check className="h-3.5 w-3.5" /> Saved on this device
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
                  <Loader2 className="h-4 w-4 animate-spin" />{" "}
                  {openingNext ? "Opening comparison…" : "Generating Voice A & B…"}
                </>
              ) : (
                <>
                  Generate <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="text-sm font-semibold text-[var(--ink)]">
                Try a ready-made prompt
              </div>
              <p className="text-xs text-[var(--ink-muted)]">
                Instant listening — always free.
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
              Surprise me
            </button>
            {benchmarkDoneMsg && (
              <p className="w-full text-xs text-[var(--ink-muted)] pt-1">{benchmarkDoneMsg}</p>
            )}
          </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
