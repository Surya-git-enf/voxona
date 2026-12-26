import os
from dotenv import load_dotenv
from supabase import create_client

load_dotenv()

SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
db = create_client(SUPABASE_URL, os.environ["SUPABASE_SERVICE_KEY"])

MODELS = [
    os.getenv("MODEL_A", "bulbul:v4-flash"),
    os.getenv("MODEL_B", "bulbul:v3"),
]

# Sarvam LLM tuned for fast, colloquial spoken Indic dialogue (no reasoning overhead)
SCRIPT_MODEL = os.getenv("SCRIPT_MODEL", "sarvam-105b-conversations")
USES_PRO_TAGS = "bulbul:v4-pro" in MODELS

# Studio-quality TTS defaults (per Sarvam Bulbul best practices — REST supports up to 48kHz)
TTS_SAMPLE_RATE = int(os.getenv("TTS_SAMPLE_RATE", "48000"))
TTS_ENABLE_PREPROCESSING = os.getenv("TTS_ENABLE_PREPROCESSING", "true").lower() not in ("0", "false", "no")
TTS_TEMPERATURE = float(os.getenv("TTS_TEMPERATURE", "0.65"))
TTS_PACE = float(os.getenv("TTS_PACE", "1.0"))

# Matches bulbul:v4-pro max limit (500 chars including tags)
MAX_GEN_CHARS = int(os.getenv("MAX_GEN_CHARS", "500"))
USER_DAILY_GEN_LIMIT = int(os.getenv("USER_DAILY_GEN_LIMIT", "3"))
GLOBAL_DAILY_GEN_LIMIT = int(os.getenv("GLOBAL_DAILY_GEN_LIMIT", "50"))
CREDITS_PER_EVAL = int(os.getenv("CREDITS_PER_EVAL", "50"))

_raw_dl = os.getenv("ALLOW_DOWNLOAD_MODELS", "").strip()
ALLOW_DOWNLOAD_MODELS = {m.strip() for m in _raw_dl.split(",") if m.strip()} if _raw_dl else None


def get_sarvam_client():
    api_key = os.getenv("SARVAM_API_KEY", "").strip()
    if not api_key:
        return None
    from sarvamai import SarvamAI

    return SarvamAI(api_subscription_key=api_key)
