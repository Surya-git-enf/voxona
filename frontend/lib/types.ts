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
  | "emotion"
  | "pacing"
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

// Seasonal Christmas & New Year 2026-27 Gen Z scripts using natural punctuation & expressive phrasing
// (zero inline tags so both bulbul:v4-flash and bulbul:v3 perform them naturally without reading tags aloud).
export const SAMPLE_SCRIPTS: Record<string, string> = {
  hi: "अरे भाई... दो हज़ार छब्बीस खत्म होने वाला है, और मेरा resolution अभी तक load हो रहा है?! हाहा, buffering चल रही है भाई! पिछले साल भी बोला था — gym जाऊंगा, सुबह छह बजे उठूंगा... सच्ची बताऊं? रजाई ने जाने ही नहीं दिया! पर NO, 2027 में पक्का lock-in है — full aura, zero बहाने!",
  te: "అరె మామా... ఈ డిసెంబర్ చలికి బ్లాంకెట్ నుండి బయటికి రావడం? నా వల్ల కాదు రా! ఎవ్వరూ plans అడగొద్దు... నేనైతే hibernation లో ఉన్నా. కాకపోతే — వేడి వేడి చికెన్ బిర్యానీ తెస్తే మాత్రం, ఒక్క చెయ్యి బయటికి తీస్తా! హహ, లేకపోతే జనవరి రెండు వరకు safe bed, happy life, అంతే!",
  ta: "டேய் மச்சான்! இந்த நியூ இயருக்கு நாம வேற லெவல்ல இறங்கறோம்! Goals set பண்ணிட்டேன், apps uninstall பண்ணிட்டேன்... ஒரு ரெண்டு நாளைக்கு மட்டும்தான்! ஹஹ, சும்மா சொன்னேன் பா! இந்த குளிருல சூடா ஒரு coffee இல்லாம ஒரு அடி கூட வைக்க முடியாது — இருந்தாலும், 2027 நம்மதுதான்! மாஸ் காட்டுவோம்!",
  kn: "ಗುರು... ಈ ಡಿಸೆಂಬರ್ ಚಳಿ ತಡ್ಕೊಳ್ಳೋಕೆ ಆಗ್ತಿಲ್ಲ! ರಜಾಯಿ ಒಳಗಿಂದ ಎದ್ದು code ಬರೆಯೋದು? ಸಖತ್ ಕಷ್ಟಪ್ಪಾ... ಆದ್ರೂ, ಒಂದು ಕಪ್ ಬಿಸಿ filter coffee ಸಿಕ್ಕಿದ್ರೆ, ಈಗಲೇ start ಮಾಡ್ತೀನಿ! ಹಹ, 2027 ರಲ್ಲಿ ನಾವೇ ಕಿಂಗ್‌ಗಳು — full vibe ಅಷ್ಟೇ!",
  ml: "എടാ... ഈ വോക്സോണ AI ശരിക്കും പൊളിയാണോ?! അയ്യോ, ഇതെന്താ ഇത്ര clear! ഹഹ, ഒന്ന് ചുമ്മാ test ചെയ്തു നോക്കിയതാ... സംഭവം വേറെ level! ഈ തണുപ്പത്ത് പുറത്തു പോകണ്ട — blanket-ൽ ഇരുന്ന് തന്നെ 2027 plan ചെയ്യാം. സീൻ കോൺട്രാ!",
  bn: "ওরে ভাই... ছাব্বিশ তো গেল, এবার সাতাশের পালা! হাহা, ভাবছি নতুন বছরে একদম serious হয়ে যাব... হ্যাঁ, ঠিক আছে, পরশু থেকেই diet শুরু! আজকে বরং একটু বিরিয়ানি আর মিষ্টি দই হয়ে যাক — শীতের রাতে লেপের তলায় বসেই হবে সব বড় plan! কাউকে বলিস না কিন্তু...",
  gu: "અરે ભાઈ! નવું વર્ષ આવે છે અને આપણો plan એકદમ ready છે! Gym જવાનું, coding કરવાનું, time પર સૂવાનું... હા, સાચી વાત — ખાલી બોલવાનું જ! હહ, આ ઠંડીમાં તો ગરમ ઊંધિયું અને ચા મળે એટલે બસ! જોજે, ૨૦૨૭માં આપણે ધૂમ મચાવીશું!",
  mr: "अरे मित्रा... या थंडीत सकाळी लवकर उठणं म्हणजे थेट युद्धच आहे! Alarm वाजतो आणि मी snooze करून पुन्हा झोपतो... हह, काय करणार, रजाईचं प्रेमच तसं आहे! पण ऐक — 2027 मध्ये आपण कडक comeback करणार आहोत! Full energy, zero tension — चल एक मस्त चहा मारूया!",
  pa: "ਓਏ ਵੀਰੇ! ਦੋ ਹਜ਼ਾਰ ਛੱਬੀ ਜਾਣ ਵਾਲਾ ਤੇ ਠੰਡ ਨੇ ਪੂਰਾ ਜ਼ੋਰ ਲਾਇਆ ਹੋਇਆ! ਹਾਹਾ, ਕੰਬਲ ਵਿੱਚੋਂ ਨਿਕਲਣ ਨੂੰ ਦਿਲ ਹੀ ਨਹੀਂ ਕਰਦਾ... ਲੋਕ ਕਹਿੰਦੇ ਨਵੇਂ ਸਾਲ ਤੇ gym ਲਾਵਾਂਗੇ — ਤੇ ਮੈਂ ਕਹਿਣਾ ਗਰਮਾ-ਗਰਮ ਪਰੌਂਠੇ ਖਾਵਾਂਗੇ! ਪਰ tension ਨਾ ਲੈ, 2027 ਵਿੱਚ ਆਪਾਂ ਪੂਰਾ ਗੱਡ ਦੇਣਾ — full swag, no breaks!",
  od: "ଭାଇ... 2026 ଶେଷ ହେବାକୁ ବସିଲା, ଆଉ ଏହି ଶୀତରେ କମ୍ବଳ ଛାଡ଼ିବାକୁ? ମୋଟେ ଇଚ୍ଛା ହେଉନି! ସମସ୍ତେ କହୁଛନ୍ତି gym ଯିବା, diet କରିବା... ହାହା, ଆରେ ଆଗ ଗରମ ଚା ଆଉ ଚିକେନ୍ ପକୋଡ଼ା ତ ଆଣ! ହେଲେ 2027 ରେ ପକ୍କା comeback ହେବ — full energy, no excuses!",
  en: "Yo, listen up — I am NOT taking any 2026 trauma into 2027! Wait... lower your voice... Haha, I just said I'm entering my founder era, drinking water, and sleeping before 3 AM. Yeah, okay, we've heard that one before... NO, for real this time! New year, zero bugs, pure aura. Let's go!",
};

const SPOKEN_CUE_MAP: Record<string, string> = {
  "[laughing]": "Haha,",
  "[laugh]": "Haha,",
  "[laughs]": "Haha,",
  "[sigh]": "Ugh...",
  "[sighs]": "Ugh...",
  "[whisper]": "Wait...",
  "[whispering]": "Wait...",
  "[whispers]": "Wait...",
  "[tired]": "Ugh...",
  "[excited]": "",
  "[happy]": "",
  "[sarcastic]": "Yeah right —",
  "[sad]": "",
  "[dramatic]": "Honestly —",
  "[proud]": "",
  "[confident]": "",
  "[playful]": "",
  "[surprised]": "Wait —",
  "[curious]": "",
  "[shouting]": "",
  "[fast]": "",
};

/**
 * Local fallback refiner (used only if /api/script is unreachable):
 * converts bracket/angle cues into natural spoken phrasing + punctuation with zero tags left.
 */
export function refineScriptLocally(raw: string, maxChars = 500): string {
  let text = raw.replace(/\s+/g, " ").trim();
  if (!text) return "";

  text = text.replace(/\[[a-zA-Z_ -]{1,24}\]/g, (match) => {
    const mapped = SPOKEN_CUE_MAP[match.toLowerCase()];
    return mapped !== undefined ? mapped : " ";
  });
  text = text.replace(/<[a-zA-Z_ -]{1,24}>/g, " ");

  text = text
    .replace(/\s+/g, " ")
    .replace(/\s+([,!?।])/g, "$1")
    .replace(/\.{4,}/g, "...")
    .replace(/!{2,}/g, "!")
    .trim();

  if (!/[.!?।]$/.test(text) && text.length < maxChars) {
    text += "!";
  }

  return text.slice(0, maxChars).trim();
}
