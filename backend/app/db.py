import os
from dotenv import load_dotenv
from supabase import create_client

load_dotenv()

SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
db = create_client(SUPABASE_URL, os.environ["SUPABASE_SERVICE_KEY"])

ANCHOR_MODEL = os.getenv("MODEL_A", "bulbul:v4-pro").strip()
_default_model_b = os.getenv("MODEL_B", "bulbul:v4-flash").strip()

ELEVENLABS_API_KEY = os.getenv("ELEVENLABS_API_KEY", "").strip()
_raw_el_models = os.getenv("ELEVENLABS_MODELS", "eleven_v3,eleven_flash_v2_5")
ELEVENLABS_MODELS = [m.strip() for m in _raw_el_models.split(",") if m.strip()][:2]
ELEVENLABS_VOICE_FEMALE = os.getenv("ELEVENLABS_VOICE_FEMALE", "").strip()
ELEVENLABS_VOICE_MALE = os.getenv("ELEVENLABS_VOICE_MALE", "").strip()

_raw_challengers = os.getenv("CHALLENGER_MODELS", "").strip()
if _raw_challengers:
    CHALLENGER_MODELS = [
        m.strip() for m in _raw_challengers.split(",") if m.strip() and m.strip() != ANCHOR_MODEL
    ]
else:
    CHALLENGER_MODELS = []
    for _cm in (_default_model_b, "bulbul:v3"):
        if _cm and _cm != ANCHOR_MODEL and _cm not in CHALLENGER_MODELS:
            CHALLENGER_MODELS.append(_cm)
    if ELEVENLABS_API_KEY:
        for _em in ELEVENLABS_MODELS:
            if _em != ANCHOR_MODEL and _em not in CHALLENGER_MODELS:
                CHALLENGER_MODELS.append(_em)

if not CHALLENGER_MODELS:
    CHALLENGER_MODELS = [_default_model_b]

MODELS = [ANCHOR_MODEL, CHALLENGER_MODELS[0]]


def is_elevenlabs_model(model: str) -> bool:
    return model.startswith("eleven_")


# Sarvam LLM tuned for fast, colloquial spoken Indic dialogue (no reasoning overhead)
SCRIPT_MODEL = os.getenv("SCRIPT_MODEL", "sarvam-105b-conversations")
TRANSLATE_MODEL = os.getenv("TRANSLATE_MODEL", "mayura:v1")
STT_MODEL = os.getenv("STT_MODEL", "saaras:v4")
USES_PRO_TAGS = ANCHOR_MODEL == "bulbul:v4-pro" or "bulbul:v4-pro" in CHALLENGER_MODELS

# Studio-quality TTS defaults (per Sarvam Bulbul best practices — REST supports up to 48kHz)
TTS_SAMPLE_RATE = int(os.getenv("TTS_SAMPLE_RATE", "48000"))
TTS_ENABLE_PREPROCESSING = os.getenv("TTS_ENABLE_PREPROCESSING", "true").lower() not in ("0", "false", "no")
TTS_TEMPERATURE = float(os.getenv("TTS_TEMPERATURE", "0.45"))
TTS_PACE = float(os.getenv("TTS_PACE", "1.0"))
TTS_PITCH = float(os.getenv("TTS_PITCH", "0.0"))
TTS_LOUDNESS = float(os.getenv("TTS_LOUDNESS", "1.0"))

# Matches bulbul:v4-pro max limit (500 chars including tags)
MAX_GEN_CHARS = int(os.getenv("MAX_GEN_CHARS", "500"))
USER_DAILY_GEN_LIMIT = int(os.getenv("USER_DAILY_GEN_LIMIT", "10"))
GLOBAL_DAILY_GEN_LIMIT = int(os.getenv("GLOBAL_DAILY_GEN_LIMIT", "200"))
CREDITS_PER_EVAL = int(os.getenv("CREDITS_PER_EVAL", "50"))

_raw_dl = os.getenv("ALLOW_DOWNLOAD_MODELS", "").strip()
ALLOW_DOWNLOAD_MODELS = {m.strip() for m in _raw_dl.split(",") if m.strip()} if _raw_dl else None


def get_elevenlabs_api_key() -> str | None:
    key = os.getenv("ELEVENLABS_API_KEY", "").strip()
    return key or None


def get_sarvam_client():
    api_key = os.getenv("SARVAM_API_KEY", "").strip()
    if not api_key:
        return None
    from sarvamai import SarvamAI

    # Bulbul v4 Pro can take >60s; official docs recommend timeout=90
    return SarvamAI(api_subscription_key=api_key, timeout=90)
