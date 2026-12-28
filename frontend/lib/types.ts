export type LanguageInfo = {
  code: string;
  name: string;
  native: string;
};

export type VoiceInfo = {
  id: string;
  name: string;
  gender: "female" | "male";
  style: string;
  emotion: string;
};

export type MetricKey =
  | "quality"
  | "language"
  | "slang"
  | "pronunciation"
  | "overall";

export type Ratings = Record<MetricKey, number>;
export type RatingsState = Record<MetricKey, number | null>;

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
  left_provider?: "sarvam" | "elevenlabs";
  right_provider?: "sarvam" | "elevenlabs";
  left_format?: "wav" | "mp3";
  right_format?: "wav" | "mp3";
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

export type WinnerSummary = {
  model: string | null;
  runner_up: string | null;
  win_rate: number;
  runner_up_win_rate: number;
  avg_overall: number;
  runner_up_overall: number;
  tied: boolean;
  based_on: "win_rate" | "overall" | "tie" | "both_low" | "split";
  reason?: string;
};

export type ModelPairSummary = {
  anchor: string;
  challenger: string;
  count: number;
  testers?: number;
};

export type MatchupSummary = {
  anchor: string;
  challenger: string;
  involves_anchor: boolean;
  count: number;
  testers: number;
  anchor_wins: number;
  challenger_wins: number;
  ties: number;
  anchor_win_rate: number;
  challenger_win_rate: number;
  tie_rate: number;
  anchor_overall: number;
  challenger_overall: number;
  winner: string | null;
};

export type LeaderboardModel = {
  model: string;
  provider: "sarvam" | "elevenlabs";
  comparisons: number;
  wins: number;
  ties: number;
  losses: number;
  win_rate: number;
} & Record<MetricKey, number>;

export type DashboardOverview = {
  anchor: string;
  total_comparisons: number;
  anchor_comparisons: number;
  total_testers: number;
  matchups: MatchupSummary[];
  models_leaderboard: LeaderboardModel[];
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
  default_anchor?: string;
  total_comparisons?: number;
  total_testers?: number;
  active_pair?: { anchor: string; challenger: string };
  pairs?: ModelPairSummary[];
  overview?: DashboardOverview;
  testers: number;
  winner?: WinnerSummary | null;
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

// Crisp ~10–15 second Voxona scripts using clean punctuation (no tags or choppy ellipses).
export const SAMPLE_SCRIPTS: Record<string, string> = {
  hi: "Voxona में दो आवाज़ें साथ सुनिए, बेहतर आवाज़ को स्टार दीजिए, और वही साफ audio अपने काम के लिए फ्री डाउनलोड कीजिए।",
  te: "Voxona లో రెండు voice లను పక్కపక్కనే వినండి, మీకు నచ్చిన దానికి stars ఇవ్వండి, వెంటనే clean audio ఉచితంగా download చేసుకోండి.",
  ta: "Voxona-வில் இரண்டு குரல்களை அருகருகே கேளுங்கள். உங்களுக்குப் பிடித்த குரலைத் தேர்ந்தெடுத்து, அந்த audio-வை இலவசமாக download செய்யுங்கள்.",
  kn: "Voxona ನಲ್ಲಿ ಎರಡು ಧ್ವನಿಗಳನ್ನು ಒಟ್ಟಿಗೆ ಕೇಳಿ, ಉತ್ತಮವಾದದ್ದನ್ನು ಆಯ್ಕೆ ಮಾಡಿ, ಮತ್ತು ಆ ಸ್ಪಷ್ಟ audio ಅನ್ನು ಉಚಿತವಾಗಿ download ಮಾಡಿ.",
  ml: "Voxona-യിൽ രണ്ട് ശബ്ദങ്ങൾ അടുത്തടുത്ത് കേൾക്കൂ, മികച്ചത് തിരഞ്ഞെടുക്കൂ, ആ വ്യക്തമായ audio സൗജന്യമായി download ചെയ്യൂ.",
  bn: "Voxona-তে দুটি কণ্ঠ একসঙ্গে শুনুন, ভালোটি বেছে নিন, আর পরিষ্কার audio টি বিনামূল্যে download করে নিন।",
  gu: "Voxona પર બે અવાજ સાથે સાંભળો, તમને ગમે તે પસંદ કરો, અને સાફ audio મફતમાં download કરી લો.",
  mr: "Voxona वर दोन आवाज एकत्र ऐका, आवडलेल्या आवाजाला स्टार द्या, आणि स्वच्छ audio मोफत download करा.",
  pa: "Voxona 'ਤੇ ਦੋ ਆਵਾਜ਼ਾਂ ਇਕੱਠੀਆਂ ਸੁਣੋ, ਜੋ ਵਧੀਆ ਲੱਗੇ ਉਸ ਨੂੰ ਚੁਣੋ, ਅਤੇ ਸਾਫ਼ audio ਮੁਫ਼ਤ download ਕਰੋ।",
  od: "Voxona ରେ ଦୁଇଟି କଣ୍ଠ ଏକାଠି ଶୁଣନ୍ତୁ, ଭଲ କଣ୍ଠଟିକୁ ବାଛନ୍ତୁ, ଆଉ ସଫା audio ମାଗଣାରେ download କରନ୍ତୁ।",
  en: "On Voxona, listen to two voices reading your line side by side. Rate the one that sounds human, then download the clean audio free.",
};

const SPOKEN_CUE_MAP: Record<string, string> = {
  "[laughing]": "Haha,",
  "[laugh]": "Haha,",
  "[laughs]": "Haha,",
  "[sigh]": "Well,",
  "[sighs]": "Well,",
  "[whisper]": "Listen,",
  "[whispering]": "Listen,",
  "[whispers]": "Listen,",
  "[tired]": "",
  "[excited]": "",
  "[happy]": "",
  "[sarcastic]": "",
  "[sad]": "",
  "[dramatic]": "Honestly,",
  "[proud]": "",
  "[confident]": "",
  "[playful]": "",
  "[surprised]": "Wait,",
  "[curious]": "",
  "[shouting]": "",
  "[fast]": "",
};

/**
 * Local fallback refiner (used only if /api/script is unreachable):
 * keeps EVERY emotion/sound/level tag verbatim (e.g. [LAUGH--LOW], [MOANING-HIGH], <happy-high>)
 * and cleans choppy punctuation on the spoken words around them.
 */
export function refineScriptLocally(raw: string, maxChars = 420): string {
  const input = raw.trim();
  if (!input) return "";

  const tagRe = /<\/?[a-zA-Z0-9_ :-]{1,32}>|\[\/?[a-zA-Z0-9_ :-]{1,32}\]/g;
  const parts: string[] = [];
  let pos = 0;
  let match: RegExpExecArray | null;

  const cleanChunk = (chunk: string) =>
    chunk
      .replace(/\.\.\.|…/g, ",")
      .replace(/[!?]{2,}/g, "!")
      .replace(/,\s*,+/g, ",")
      .replace(/\s+/g, " ")
      .replace(/\s+([,!?।.])/g, "$1")
      .trim();

  while ((match = tagRe.exec(input)) !== null) {
    if (match.index > pos) {
      const cleaned = cleanChunk(input.slice(pos, match.index));
      if (cleaned) parts.push(cleaned);
    }
    parts.push(match[0].trim());
    pos = match.index + match[0].length;
  }
  if (pos < input.length) {
    const cleaned = cleanChunk(input.slice(pos));
    if (cleaned) parts.push(cleaned);
  }

  let text = parts
    .join(" ")
    .replace(/\s+([,!?।.])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (!/[.!?।>\]]$/.test(text) && text.length < maxChars) {
    text += ".";
  }

  if (text.length > maxChars) {
    const cut = text.slice(0, maxChars).replace(/<\/?[a-zA-Z0-9_-]*$|\[\/?[a-zA-Z0-9_-]*$/, "");
    text = cut.trim();
  }
  return text;
}
