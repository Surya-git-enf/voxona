import type {
  BlindPairResponse,
  DashboardResponse,
  LanguageInfo,
  SubmitPayload,
  SubmitResponse,
  VoiceInfo,
  WalletResponse,
} from "./types";

export const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "https://voxona.onrender.com"
).replace(/\/$/, "");

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) {
        message = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
      }
    } catch {
      // keep fallback message
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export function fetchLanguages(): Promise<LanguageInfo[]> {
  return request<LanguageInfo[]>("/api/languages");
}

export function fetchVoices(language: string): Promise<VoiceInfo[]> {
  return request<VoiceInfo[]>(`/api/voices?language=${encodeURIComponent(language)}`);
}

export function saveProfile(payload: {
  tester_id: string;
  display_name: string;
  experience_level: string;
  consent_accepted: boolean;
}): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>("/api/profile", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchNextBenchmark(
  testerId: string,
  language: string,
  voice: string
): Promise<BlindPairResponse> {
  const qs = new URLSearchParams({ tester_id: testerId, language, voice });
  return request<BlindPairResponse>(`/api/next?${qs.toString()}`);
}

export type PublicConfig = {
  max_chars: number;
  user_daily_limit: number;
  sample_rates: number[];
  defaults: {
    pace: number;
    pitch: number;
    loudness: number;
    temperature: number;
    sample_rate: number;
    enable_preprocessing: boolean;
  };
  challenger_count: number;
  pro_tags_enabled?: boolean;
  pro_emotion_tags?: string[];
  pro_sound_tags?: string[];
};

export function fetchPublicConfig(): Promise<PublicConfig> {
  return request<PublicConfig>("/api/config");
}

export function generateCustomPair(payload: {
  tester_id: string;
  language: string;
  voice: string;
  text: string;
  category?: string;
  pace?: number;
  pitch?: number;
  loudness?: number;
  temperature?: number;
  sample_rate?: number;
  enable_preprocessing?: boolean;
}): Promise<BlindPairResponse> {
  return request<BlindPairResponse>("/api/generate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export type StressTestItem = {
  id: string;
  language: string;
  category: string;
  label: string;
  text: string;
  listen_for: string;
};

export function fetchStressTests(language: string): Promise<StressTestItem[]> {
  return request<StressTestItem[]>(
    `/api/stress-tests?language=${encodeURIComponent(language)}`
  );
}

export type MultiLangResultItem = {
  language: string;
  name: string;
  native: string;
  voice_name: string;
  translated_text: string;
  audio_url: string;
  download_allowed: boolean;
};

export type MultiLangResponse = {
  items: MultiLangResultItem[];
  requires_rating?: boolean;
  remaining_today: number;
  user_daily_limit: number;
};

export function generateMultiLang(payload: {
  tester_id: string;
  text: string;
  languages: string[];
  gender: "female" | "male";
  pace?: number;
  pitch?: number;
  loudness?: number;
  sample_rate?: number;
}): Promise<MultiLangResponse> {
  return request<MultiLangResponse>("/api/generate-multilang", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export type MultiLangRateResponse = {
  ok: boolean;
  best_language: string;
  ranking: { language: string; overall: number; avg_score: number }[];
  download_unlocked: boolean;
};

export function submitMultiLangRatings(payload: {
  tester_id: string;
  gender: "female" | "male";
  source_text: string;
  ratings: Record<string, { quality: number; language: number; slang: number; pronunciation: number; overall: number }>;
}): Promise<MultiLangRateResponse> {
  return request<MultiLangRateResponse>("/api/multilang-rate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export type TranscribeResponse = {
  transcript: string;
  language_code: string | null;
  language_probability: number | null;
  model: string;
};

export function transcribeAudio(payload: {
  audio_base64: string;
  mime_type: string;
  language?: string;
}): Promise<TranscribeResponse> {
  return request<TranscribeResponse>("/api/transcribe", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export type AccuracySide = {
  model: string;
  transcript: string;
  accuracy: number;
  word_accuracy: number;
  similarity: number;
};

export type AccuracyCheckResponse = {
  reference: string;
  language: string;
  stt_model: string;
  left: AccuracySide;
  right: AccuracySide;
  more_accurate: "left" | "right" | "tie";
};

export function checkPronunciationAccuracy(payload: {
  comparison_id: string;
  tester_id: string;
}): Promise<AccuracyCheckResponse> {
  return request<AccuracyCheckResponse>("/api/check-accuracy", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export type DashboardAccuracySample = {
  submitted_at: string;
  language: string;
  voice: string;
  reference: string;
  anchor_accuracy: number;
  challenger_accuracy: number;
  anchor_transcript: string;
  challenger_transcript: string;
};

export type DashboardAccuracyResponse = {
  anchor: string;
  challenger: string;
  stt_model: string;
  checked_count: number;
  total_available: number;
  anchor_avg_accuracy: number | null;
  challenger_avg_accuracy: number | null;
  more_accurate: string | null;
  samples: DashboardAccuracySample[];
};

export function fetchDashboardAccuracy(
  anchor: string,
  challenger: string,
  run = false,
  limit = 3
): Promise<DashboardAccuracyResponse> {
  const params = new URLSearchParams({ anchor, challenger, limit: String(limit) });
  if (run) params.set("run", "true");
  return request<DashboardAccuracyResponse>(`/api/dashboard-accuracy?${params.toString()}`);
}

export function fetchBugReport(
  anchor?: string,
  challenger?: string
): Promise<{ anchor: string; count: number; markdown: string }> {
  const params = new URLSearchParams();
  if (anchor) params.set("anchor", anchor);
  if (challenger) params.set("challenger", challenger);
  const qs = params.toString() ? `?${params.toString()}` : "";
  return request(`/api/bug-report${qs}`);
}

export function submitEvaluation(payload: SubmitPayload): Promise<SubmitResponse> {
  return request<SubmitResponse>("/api/submit", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchWallet(testerId: string): Promise<WalletResponse> {
  return request<WalletResponse>(`/api/wallet?tester_id=${encodeURIComponent(testerId)}`);
}

export function fetchDashboard(
  challenger?: string,
  anchor?: string
): Promise<DashboardResponse> {
  const params = new URLSearchParams();
  if (anchor) params.set("anchor", anchor);
  if (challenger) params.set("challenger", challenger);
  const qs = params.toString() ? `?${params.toString()}` : "";
  return request<DashboardResponse>(`/api/dashboard${qs}`);
}

export function resolveDownloadUrl(relativePath: string | null): string | null {
  if (!relativePath) return null;
  if (relativePath.startsWith("http")) return relativePath;
  return `${API_BASE}${relativePath}`;
}

export type ScriptResponse = {
  text: string;
  model: string;
  mode: "generate" | "refine";
  tags_used: boolean;
};

export function requestScript(payload: {
  language: string;
  mode: "generate" | "refine";
  text?: string;
  vibe?: "seasonal" | "genz" | "ad" | "story" | "funny";
}): Promise<ScriptResponse> {
  return request<ScriptResponse>("/api/script", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export type TranslateResponse = {
  text: string;
  model: string;
  source_language_code: string;
  target_language_code: string;
};

export function requestTranslate(payload: {
  text: string;
  target_language: string;
  source_language?: string;
  speaker_gender?: "Male" | "Female";
}): Promise<TranslateResponse> {
  return request<TranslateResponse>("/api/translate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
