export type LanguageInfo = {
  code: string;
  name: string;
  native: string;
};

export type VoiceInfo = {
  id: string;
  name: string;
};

export type MetricKey =
  | "quality"
  | "language"
  | "slang"
  | "pronunciation"
  | "emotion"
  | "pacing"
  | "overall";

export type Ratings = Record<MetricKey, number>;

export type FailureTag =
  | "name"
  | "number"
  | "robotic"
  | "pause"
  | "emotion"
  | "english_word"
  | "code_mix"
  | "slang"
  | "too_fast"
  | "too_slow"
  | "glitch"
  | "other";

export type PromptItem = {
  id: string | null;
  language: string;
  category: string;
  text: string;
};

export type BlindPairResponse =
  | {
      done: true;
      total: number;
    }
  | {
      done: false;
      comparison_id: string;
      prompt: PromptItem;
      progress?: number;
      total?: number;
      left_url: string;
      right_url: string;
      download_unlocked: boolean;
      remaining_today?: number;
    };

export type SubmitPayload = {
  comparison_id: string;
  tester_id: string;
  preferred: "left" | "right" | "none";
  left: Ratings;
  right: Ratings;
  left_tags: FailureTag[];
  right_tags: FailureTag[];
  note: string;
};

export type SubmitResponse = {
  left_model: string;
  right_model: string;
  download_unlocked: boolean;
  left_download_allowed: boolean;
  right_download_allowed: boolean;
  left_download_url: string | null;
  right_download_url: string | null;
  credits_awarded: number;
  credit_balance: number;
};

export type WalletResponse = {
  balance: number;
  credits_per_eval: number;
  evaluations_completed: number;
  share_model: string;
  history: { delta: number; reason: string; created_at: string }[];
};

export type ModelStats = {
  win_rate: number;
} & Record<MetricKey, number>;

export type GroupStats = {
  count: number;
  no_preference: number;
  models: Record<string, ModelStats>;
};

export type LossExample = {
  submitted_at: string;
  voice: string;
  language: string;
  category: string;
  text: string;
  winner: string;
  loser: string;
  loser_tags: string[];
  ratings: Record<string, Partial<Ratings>>;
  model_a_url: string | null;
  model_b_url: string | null;
};

export type DashboardResponse = GroupStats & {
  testers: number;
  insight: string;
  preliminary: boolean;
  languages: Record<string, GroupStats>;
  categories: Record<string, GroupStats>;
  voices: Record<string, GroupStats>;
  failures: Record<string, Record<string, number>>;
  losses: LossExample[];
  recent: {
    submitted_at: string;
    voice: string;
    preferred: string;
    ratings: Record<string, Partial<Ratings>>;
    tags: Record<string, string[]>;
    prompt: { language: string; category: string; text: string };
  }[];
};

export const METRIC_META: { key: MetricKey; label: string; hint: string }[] = [
  { key: "quality", label: "Quality", hint: "Clarity & naturalness" },
  { key: "language", label: "Language", hint: "Fluency & accent" },
  { key: "slang", label: "Slang & mix", hint: "Code-mix & casual tone" },
  { key: "pronunciation", label: "Pronunciation", hint: "Names, numbers, words" },
  { key: "emotion", label: "Emotion", hint: "Feeling & expression" },
  { key: "pacing", label: "Pacing", hint: "Speed & pauses" },
  { key: "overall", label: "Overall", hint: "Total impression" },
];

export const FAILURE_TAGS: { id: FailureTag; label: string }[] = [
  { id: "name", label: "Name" },
  { id: "number", label: "Number" },
  { id: "slang", label: "Slang" },
  { id: "code_mix", label: "Code-mix" },
  { id: "english_word", label: "English word" },
  { id: "robotic", label: "Robotic" },
  { id: "pause", label: "Awkward pause" },
  { id: "emotion", label: "Flat emotion" },
  { id: "too_fast", label: "Too fast" },
  { id: "too_slow", label: "Too slow" },
  { id: "glitch", label: "Glitch" },
  { id: "other", label: "Other" },
];

export const FALLBACK_LANGUAGES: LanguageInfo[] = [
  { code: "hi", name: "Hindi", native: "हिन्दी" },
  { code: "te", name: "Telugu", native: "తెలుగు" },
  { code: "ta", name: "Tamil", native: "தமிழ்" },
  { code: "kn", name: "Kannada", native: "ಕನ್ನಡ" },
  { code: "ml", name: "Malayalam", native: "മലയാളം" },
  { code: "bn", name: "Bengali", native: "বাংলা" },
  { code: "gu", name: "Gujarati", native: "ગુજરાતી" },
  { code: "mr", name: "Marathi", native: "मराठी" },
  { code: "pa", name: "Punjabi", native: "ਪੰਜਾਬੀ" },
  { code: "od", name: "Odia", native: "ଓଡ଼ିଆ" },
  { code: "en", name: "English (India)", native: "English" },
];

export const SAMPLE_SCRIPTS: Record<string, string> = {
  hi: "यार, आज traffic बहुत brutal था, इसलिए मेरी meeting 10 min late हो गई।",
  te: "బ్రో, ఈరోజు deadline చాలా tight ఉంది, కాసేపు chill అయ్యి మళ్ళీ call చేద్దాం.",
  ta: "மச்சான், இன்னைக்கு traffic செம tight, meeting 10 நிமிஷம் late ஆகும்.",
  kn: "ಗುರು, ಇವತ್ತು deadline ತುಂಬಾ tight ಇದೆ, ಆಮೇಲೆ coffee ಕುಡಿಯೋಣ.",
  ml: "അളിയാ, ഇന്നത്തെ traffic കാരണം ഞാൻ 15 മിനിറ്റ് late ആയി.",
  bn: "দাদা, আজকে office-এ খুব চাপ, meeting টা cancel করে দাও না!",
  gu: "ભાઈ, આજે traffic બહુ જ છે, એટલે હું 10 min late પહોંચીશ.",
  mr: "अरे, आजचा meeting cancel झाला आहे, संध्याकाळी चाय प्यायला भेटूया!",
  pa: "ਯਾਰ, ਅੱਜ traffic ਬੜਾ crazy ਸੀ, ਮੈਂ just 10 ਮਿੰਟ late ਹੋਇਆ।",
  od: "ଭାଇ, ଆଜି office ରେ ବହୁତ କାମ ଅଛି, call ଟା ପରେ କରିବା।",
  en: "Dr. Srinivas Kulkarni's order #804291 is ₹2,499.50 and arrives in 15 minutes.",
};
