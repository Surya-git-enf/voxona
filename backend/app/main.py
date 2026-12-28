import base64
import csv
import io
import json
import os
import random
import re
import secrets
import threading
import time
import unicodedata
import uuid
from collections import Counter, defaultdict, deque
from datetime import datetime, timedelta, timezone
from difflib import SequenceMatcher
from typing import Literal
from uuid import UUID

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .db import (
    ALLOW_DOWNLOAD_MODELS,
    ANCHOR_MODEL,
    CHALLENGER_MODELS,
    CREDITS_PER_EVAL,
    ELEVENLABS_VOICE_FEMALE,
    ELEVENLABS_VOICE_MALE,
    GLOBAL_DAILY_GEN_LIMIT,
    MAX_GEN_CHARS,
    MODELS,
    SCRIPT_MODEL,
    STT_MODEL,
    SUPABASE_URL,
    TRANSLATE_MODEL,
    TTS_ENABLE_PREPROCESSING,
    TTS_LOUDNESS,
    TTS_PACE,
    TTS_PITCH,
    TTS_SAMPLE_RATE,
    TTS_TEMPERATURE,
    USER_DAILY_GEN_LIMIT,
    USES_PRO_TAGS,
    db,
    get_elevenlabs_api_key,
    get_sarvam_client,
    is_elevenlabs_model,
)

app = FastAPI(title="Voxona API")

origins = [
    o.strip().rstrip("/")
    for o in os.getenv("ALLOWED_ORIGINS", "").split(",")
    if o.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

_BACKEND_DIR = os.path.join(os.path.dirname(__file__), "..")
with open(os.path.join(_BACKEND_DIR, "voices.json"), encoding="utf-8") as f:
    VOICES = json.load(f)
with open(os.path.join(_BACKEND_DIR, "prompts.json"), encoding="utf-8") as f:
    _PROMPTS = json.load(f)
with open(os.path.join(_BACKEND_DIR, "stress_tests.json"), encoding="utf-8") as f:
    STRESS_TESTS = json.load(f)
VOXONA_FALLBACKS = {
    p["language"]: p["text"] for p in _PROMPTS if p.get("category") == "voxona"
}

METRICS = ["quality", "language", "slang", "pronunciation", "overall"]

LanguageCode = Literal["hi", "te", "ta", "kn", "ml", "bn", "gu", "mr", "pa", "od", "en"]

LANGUAGES = [
    {"code": "hi", "name": "Hindi", "native": "हिन्दी"},
    {"code": "te", "name": "Telugu", "native": "తెలుగు"},
    {"code": "ta", "name": "Tamil", "native": "தமிழ்"},
    {"code": "kn", "name": "Kannada", "native": "ಕನ್ನಡ"},
    {"code": "ml", "name": "Malayalam", "native": "മലയാളം"},
    {"code": "bn", "name": "Bengali", "native": "বাংলা"},
    {"code": "gu", "name": "Gujarati", "native": "ગુજરાતી"},
    {"code": "mr", "name": "Marathi", "native": "मराठी"},
    {"code": "pa", "name": "Punjabi", "native": "ਪੰਜਾਬੀ"},
    {"code": "od", "name": "Odia", "native": "ଓଡ଼ିଆ"},
    {"code": "en", "name": "English (India)", "native": "English"},
]

LANGUAGE_NAMES = {l["code"]: l["name"] for l in LANGUAGES}

Tag = Literal[
    "name",
    "number",
    "robotic",
    "pause",
    "emotion",
    "english_word",
    "code_mix",
    "slang",
    "too_fast",
    "too_slow",
    "glitch",
    "other",
]

import hashlib
import logging
import secrets

logger = logging.getLogger("voxona")
_AB_RNG = secrets.SystemRandom()


def _shuffle_pair(pair: list[str] | tuple[str, str]) -> tuple[str, str]:
    """Cryptographically fair 50/50 A/B placement (never biases bigger/smaller model to A or B)."""
    items = [pair[0], pair[1]]
    if _AB_RNG.getrandbits(1):
        return items[1], items[0]
    return items[0], items[1]

# Exact 12 official Bulbul v4 Pro tags (English only, regardless of script language)
PRO_EMOTION_TAGS = ["happy", "sad", "angry", "fear", "confused", "lust", "whisper", "shout"]
PRO_SOUND_TAGS = ["LAUGH", "CRY", "SIGH", "COUGH"]
_PRO_EMOTION_SET = set(PRO_EMOTION_TAGS)
_PRO_SOUND_SET = set(PRO_SOUND_TAGS)

# Optional intensity level aliases for custom tags like [LAUGH--LOW] or [MOANING-HIGH]
_LEVEL_MAP = {
    "low": "low",
    "soft": "low",
    "mild": "low",
    "subtle": "low",
    "quiet": "low",
    "1": "low",
    "med": "med",
    "medium": "med",
    "mid": "med",
    "normal": "med",
    "2": "med",
    "high": "high",
    "max": "high",
    "strong": "high",
    "loud": "high",
    "intense": "high",
    "heavy": "high",
    "3": "high",
}

# Friendly emotion/sound aliases -> official supported Bulbul v4 Pro tags (never spoken aloud!)
_EMOTION_ALIASES = {
    "happy": "happy", "joy": "happy", "joyful": "happy", "excited": "happy",
    "cheerful": "happy", "smile": "happy", "proud": "happy", "playful": "happy",
    "sad": "sad", "grief": "sad", "lonely": "sad", "down": "sad",
    "heartbroken": "sad", "hurt": "sad", "upset": "sad",
    "angry": "angry", "mad": "angry", "furious": "angry", "rage": "angry",
    "annoyed": "angry", "frustrated": "angry",
    "fear": "fear", "scared": "fear", "panic": "fear", "terrified": "fear",
    "nervous": "fear", "anxious": "fear", "afraid": "fear",
    "confused": "confused", "puzzled": "confused", "doubt": "confused",
    "curious": "confused", "surprised": "confused", "shocked": "confused",
    "lust": "lust", "romantic": "lust", "seductive": "lust", "sensual": "lust",
    "flirty": "lust", "passionate": "lust",
    "whisper": "whisper", "whispering": "whisper", "whispers": "whisper",
    "secret": "whisper", "soft": "whisper", "hush": "whisper",
    "shout": "shout", "shouting": "shout", "shouts": "shout",
    "yell": "shout", "scream": "shout", "screaming": "shout", "loud": "shout",
}
_SOUND_ALIASES = {
    "laugh": "LAUGH", "laughing": "LAUGH", "laughs": "LAUGH",
    "chuckle": "LAUGH", "chuckles": "LAUGH", "giggle": "LAUGH", "haha": "LAUGH", "lol": "LAUGH",
    "cry": "CRY", "crying": "CRY", "sob": "CRY", "sobbing": "CRY", "weep": "CRY", "tears": "CRY",
    "sigh": "SIGH", "sighing": "SIGH", "sighs": "SIGH", "exhale": "SIGH", "yawn": "SIGH",
    "moan": "SIGH", "moaning": "SIGH", "moans": "SIGH",
    "groan": "SIGH", "groaning": "SIGH", "groans": "SIGH",
    "gasp": "SIGH", "gasping": "SIGH", "gasps": "SIGH",
    "cough": "COUGH", "coughing": "COUGH", "coughs": "COUGH",
}

_ENERGETIC_TAGS = {"happy", "angry", "shout", "LAUGH"}
_SOFT_DEEP_TAGS = {"whisper", "sad", "CRY", "fear", "lust", "SIGH"}

# Map Bulbul v4 Pro tags -> ElevenLabs v3 official lowercase [bracket] audio tags
_ELEVEN_V3_EMOTION_MAP = {
    "happy": "[happy]",
    "sad": "[sad]",
    "angry": "[angry]",
    "fear": "[nervously]",
    "confused": "[curious]",
    "lust": "[softly]",
    "whisper": "[whispers]",
    "shout": "[shouts]",
}
_ELEVEN_V3_SOUND_MAP = {
    "LAUGH": "[laughs]",
    "CRY": "[crying]",
    "SIGH": "[sighs]",
    "COUGH": "[coughs]",
}
_ELEVEN_V3_LEVEL_MAP = {
    ("LAUGH", "low"): "[chuckles]",
    ("LAUGH", "med"): "[laughs]",
    ("LAUGH", "high"): "[laughs]",
    ("happy", "low"): "[warmly]",
    ("happy", "med"): "[happy]",
    ("happy", "high"): "[excited]",
    ("sad", "low"): "[softly]",
    ("sad", "med"): "[sad]",
    ("sad", "high"): "[sad]",
    ("whisper", "low"): "[softly]",
    ("whisper", "med"): "[whispers]",
    ("whisper", "high"): "[whispers]",
    ("moan", "high"): "[gasps]",
    ("moaning", "high"): "[gasps]",
    ("gasp", "high"): "[gasps]",
    ("gasping", "high"): "[gasps]",
    ("groan", "high"): "[sighs]",
    ("groaning", "high"): "[sighs]",
}
_ELEVEN_V3_ALLOWED = {
    "happy", "sad", "angry", "nervously", "curious", "softly", "whispers", "shouts",
    "laughs", "crying", "sighs", "coughs", "chuckles", "gasps", "excited", "tired",
    "calmly", "warmly", "playfully", "sarcastically",
}

# Matches inline emotion tags (<happy>, <happy-high>, </sad>) and sound tags ([LAUGH], [LAUGH--LOW], [MOANING-HIGH])
_TAG_PATTERN = re.compile(r"</?[a-zA-Z0-9_ :-]{1,32}>|\[/?[a-zA-Z0-9_ :-]{1,32}\]")

# Matches parenthetical/asterisk stage directions like (shouting), (whispering), *laughs*
# Restricted to known cue words so real prose like "(India)" or "(2026)" is untouched.
_STAGE_WORDS = (
    r"(?:happy|sad|angry|fear|fearful|scared|confused|lust|whisper(?:ing|s)?|"
    r"shout(?:ing|s)?|scream(?:ing|s)?|yell(?:ing|s)?|laugh(?:ing|s)?|chuckle(?:s|ing)?|"
    r"cry(?:ing|s)?|sob(?:bing|s)?|sigh(?:ing|s)?|cough(?:ing|s)?|gasp(?:ing|s)?|"
    r"moan(?:ing|s)?|groan(?:ing|s)?|"
    r"excited|sarcastic|playful|dramatic|tired|proud|warm(?:ly)?|soft(?:ly)?|"
    r"nervous(?:ly)?|cheerful(?:ly)?|calm(?:ly)?|surprised|pause|silence|echo|yawn(?:ing|s)?)"
)
_STAGE_DIRECTION_PATTERN = re.compile(
    rf"\(\s*{_STAGE_WORDS}\s*\)|\*\s*{_STAGE_WORDS}\s*\*",
    re.IGNORECASE,
)


def _parse_tag_with_level(raw: str) -> tuple[bool, str, str, str, str]:
    """Parse `<happy-high>` or `[LAUGH--LOW]` -> (is_close, bracket, raw_base, canonical, level)."""
    if len(raw) < 3:
        return False, "", "", "", "med"
    bracket = "angle" if raw.startswith("<") and raw.endswith(">") else "square" if raw.startswith("[") and raw.endswith("]") else ""
    if not bracket:
        return False, "", "", "", "med"
    inner = raw[1:-1].strip()
    is_close = inner.startswith("/")
    body = (inner[1:] if is_close else inner).strip()

    # Split optional intensity suffix on -, --, _, or : (e.g. LAUGH--LOW, happy-high, CRY_3)
    parts = re.split(r"(?:--+|[-_:])", body, maxsplit=1)
    raw_base = parts[0].strip().lower()
    level = "med"
    if len(parts) == 2:
        cand = parts[1].strip().lower()
        if cand in _LEVEL_MAP:
            level = _LEVEL_MAP[cand]
        else:
            # Unknown suffix -> keep full token so unknown random text isn't falsely treated as a tag
            return is_close, bracket, body.lower(), "", "med"

    if bracket == "angle":
        canonical = _EMOTION_ALIASES.get(raw_base, "")
        if not canonical and raw_base in _SOUND_ALIASES and not is_close:
            # Allow accidental <laugh-low> to resolve cleanly to [LAUGH]
            canonical = _SOUND_ALIASES[raw_base]
            bracket = "square"
        return is_close, bracket, raw_base, canonical, level

    # Square bracket: prefer sound aliases first, else map emotion aliases cleanly
    canonical = _SOUND_ALIASES.get(raw_base, "")
    if canonical:
        return is_close, "square", raw_base, canonical, level
    emo = _EMOTION_ALIASES.get(raw_base, "")
    if emo:
        return is_close, "angle", raw_base, emo, level
    return is_close, "square", raw_base, "", level


def _canonicalize_level_tag(match: re.Match) -> str:
    """Keep valid tags with optional intensity suffix intact across Mayura translation."""
    raw = match.group(0)
    is_close, bracket, _raw_base, canonical, level = _parse_tag_with_level(raw)
    if not canonical:
        return ""
    if is_close:
        return f"</{canonical}>" if bracket == "angle" and canonical in _PRO_EMOTION_SET else ""
    suffix = f"-{level.upper()}" if bracket == "square" and level != "med" else f"-{level}" if level != "med" else ""
    # Preserve original moan/groan nuance for ElevenLabs v3 high intensity
    if _raw_base in ("moan", "moaning", "groan", "groaning", "gasp", "gasping") and level != "med":
        return f"[{_raw_base.upper()}-{level.upper()}]"
    if bracket == "angle" and canonical in _PRO_EMOTION_SET:
        return f"<{canonical}{suffix}>"
    if canonical in _PRO_SOUND_SET:
        return f"[{canonical}{suffix}]"
    return ""


def _extract_intensity_adjustments(text: str) -> tuple[float, float, float, bool]:
    """Derive subtle (pace_delta, pitch_delta, loudness_delta, has_high) from intensity tags."""
    pace_d = 0.0
    pitch_d = 0.0
    loud_d = 0.0
    has_high = False
    low_count = 0
    high_energetic = 0
    high_soft = 0
    high_whisper = 0

    for m in _TAG_PATTERN.finditer(text):
        is_close, _bracket, raw_base, canonical, level = _parse_tag_with_level(m.group(0))
        if is_close or not canonical:
            continue
        if level == "low":
            low_count += 1
        elif level == "high":
            has_high = True
            if canonical == "whisper":
                high_whisper += 1
            elif canonical in _ENERGETIC_TAGS:
                high_energetic += 1
            elif canonical in _SOFT_DEEP_TAGS or raw_base in ("moan", "moaning", "groan", "groaning"):
                high_soft += 1

    if high_energetic > 0:
        pace_d += 0.08
        pitch_d += 0.06
        loud_d += 0.25
    elif high_whisper > 0:
        pace_d -= 0.06
        pitch_d -= 0.04
        loud_d -= 0.14
    elif high_soft > 0:
        pace_d -= 0.06
        pitch_d -= 0.06
        loud_d += 0.12
    elif low_count > 0:
        pace_d -= 0.06
        pitch_d -= 0.02
        loud_d -= 0.18

    return pace_d, pitch_d, loud_d, has_high


def _filter_pro_tag(match: re.Match) -> str:
    is_close, bracket, _raw_base, canonical, _level = _parse_tag_with_level(match.group(0))
    if not canonical:
        return " "
    if bracket == "angle" and canonical in _PRO_EMOTION_SET:
        return f"</{canonical}>" if is_close else f"<{canonical}>"
    if canonical in _PRO_SOUND_SET and not is_close:
        return f"[{canonical}]"
    return " "


def _filter_eleven_v3_tag(match: re.Match) -> str:
    """Translate official/level tags to ElevenLabs v3 [bracket] tags; strip everything else."""
    raw = match.group(0)
    is_close, _bracket, raw_base, canonical, level = _parse_tag_with_level(raw)
    if is_close:
        return " "  # ElevenLabs v3 has no closing tags
    if (raw_base, level) in _ELEVEN_V3_LEVEL_MAP:
        return _ELEVEN_V3_LEVEL_MAP[(raw_base, level)]
    if canonical:
        if (canonical, level) in _ELEVEN_V3_LEVEL_MAP:
            return _ELEVEN_V3_LEVEL_MAP[(canonical, level)]
        if canonical in _ELEVEN_V3_EMOTION_MAP:
            return _ELEVEN_V3_EMOTION_MAP[canonical]
        if canonical in _ELEVEN_V3_SOUND_MAP:
            return _ELEVEN_V3_SOUND_MAP[canonical]
    if raw_base in _ELEVEN_V3_ALLOWED:
        return f"[{raw_base}]"
    return " "


# Heal mangled emotion tags produced by naive translators (e.g. "=,happy>" -> "<happy>")
_CORRUPTED_TAG_PATTERN = re.compile(
    r"[=,;\s]*(?:<|=|,|\s)+(happy|sad|angry|fear|confused|lust|whisper|shout)\s*>",
    re.IGNORECASE,
)


def _heal_corrupted_tags(text: str) -> str:
    def _repl(m: re.Match) -> str:
        word = m.group(1).lower()
        return f" <{word}> "

    return _CORRUPTED_TAG_PATTERN.sub(_repl, text)


def _normalize_tag_spacing(text: str) -> str:
    # Ensure a single space after opening/closing angle tags and around sound tags (including -LEVEL suffixes)
    out = re.sub(r"(</?[a-zA-Z0-9_-]+>)(?=\S)", r"\1 ", text)
    out = re.sub(r"(?<!\s)(\[[a-zA-Z0-9_-]+\])", r" \1", out)
    out = re.sub(r"(\[[a-zA-Z0-9_-]+\])(?=\S)", r"\1 ", out)
    out = re.sub(r"\s+([,!?।.])", r"\1", out)
    return re.sub(r"\s{2,}", " ", out).strip()


def prepare_text_for_model(text: str, model: str) -> str:
    """Keep only valid emotion/sound tags for each model; never let any model speak tag words."""
    # Heal mangled tags like "=,happy>" and remove (shouting) / *laughs* stage directions
    base = _STAGE_DIRECTION_PATTERN.sub(" ", _heal_corrupted_tags(text))
    if model == "bulbul:v4-pro":
        cleaned = _TAG_PATTERN.sub(_filter_pro_tag, base)
        return _normalize_tag_spacing(cleaned)
    if model in ("eleven_v3", "eleven_v4"):
        cleaned = _TAG_PATTERN.sub(_filter_eleven_v3_tag, base)
        return _normalize_tag_spacing(cleaned)
    cleaned = _TAG_PATTERN.sub(" ", base)
    return re.sub(r"\s{2,}", " ", cleaned).strip()


def has_spoken_words(text: str) -> bool:
    """Prevent sending tag-only text (returns 400 on Bulbul v4 Pro)."""
    stripped = _STAGE_DIRECTION_PATTERN.sub(" ", _heal_corrupted_tags(text))
    stripped = _TAG_PATTERN.sub(" ", stripped)
    return bool(stripped.strip())


# Simple in-memory per-IP rate limiter (sliding 60s window)
_RATE_LOCK = threading.Lock()
_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)


def check_rate_limit(key: str, limit: int, window_seconds: int = 60) -> None:
    now = time.monotonic()
    with _RATE_LOCK:
        bucket = _RATE_BUCKETS[key]
        while bucket and now - bucket[0] > window_seconds:
            bucket.popleft()
        if len(bucket) >= limit:
            raise HTTPException(429, "Too many requests — please wait a moment and try again.")
        bucket.append(now)


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


class Rating(BaseModel):
    quality: int = Field(ge=1, le=5)
    language: int = Field(ge=1, le=5)
    slang: int = Field(ge=1, le=5)
    pronunciation: int = Field(ge=1, le=5)
    overall: int = Field(ge=1, le=5)
    # Optional legacy fields so older cached clients do not fail validation
    emotion: int | None = Field(default=None, ge=1, le=5)
    pacing: int | None = Field(default=None, ge=1, le=5)


class Submit(BaseModel):
    comparison_id: UUID
    tester_id: UUID
    preferred: Literal["left", "right", "none"]
    left: Rating
    right: Rating
    left_tags: list[Tag] = []
    right_tags: list[Tag] = []
    note: str = Field("", max_length=500)


SampleRate = Literal[8000, 16000, 22050, 24000, 32000, 44100, 48000]


GenCategory = Literal[
    "custom",
    "names",
    "numbers",
    "code-mixed",
    "emotion-tag",
    "sound-tag",
    "multilang",
]


class GenerateRequest(BaseModel):
    tester_id: UUID
    language: LanguageCode
    voice: str
    text: str = Field(min_length=3, max_length=500)
    category: GenCategory = "custom"
    pace: float | None = Field(default=None, ge=0.5, le=2.0)
    pitch: float | None = Field(default=None, ge=-0.5, le=0.5)
    loudness: float | None = Field(default=None, ge=0.1, le=2.5)
    temperature: float | None = Field(default=None, ge=0.01, le=1.0)
    sample_rate: SampleRate | None = None
    enable_preprocessing: bool | None = None


class MultiLangRequest(BaseModel):
    tester_id: UUID
    text: str = Field(min_length=3, max_length=400)
    languages: list[LanguageCode] = Field(min_length=2, max_length=3)
    gender: Literal["female", "male"] = "female"
    pace: float | None = Field(default=None, ge=0.5, le=2.0)
    pitch: float | None = Field(default=None, ge=-0.5, le=0.5)
    loudness: float | None = Field(default=None, ge=0.1, le=2.5)
    sample_rate: SampleRate | None = None


class ScriptRequest(BaseModel):
    language: LanguageCode
    mode: Literal["generate", "refine"]
    text: str = Field("", max_length=500)
    vibe: Literal["seasonal", "genz", "ad", "story", "funny"] = "seasonal"


class TranslateRequest(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    target_language: LanguageCode
    source_language: Literal["auto", "hi", "te", "ta", "kn", "ml", "bn", "gu", "mr", "pa", "od", "en"] = "auto"
    speaker_gender: Literal["Male", "Female"] | None = None


class ProfileRequest(BaseModel):
    tester_id: UUID
    display_name: str = Field("", max_length=60)
    experience_level: Literal["", "casual", "creator", "developer", "linguist"] = ""
    consent_accepted: bool


def admin(x_admin_key: str = Header("")):
    key = os.getenv("ADMIN_KEY")
    if not key or not secrets.compare_digest(x_admin_key.encode(), key.encode()):
        raise HTTPException(401, "Admins only")


def find_voice(language: str, voice_id: str) -> dict | None:
    return next((v for v in VOICES if v["id"] == voice_id and v["language"] == language), None)


def is_download_allowed(model: str) -> bool:
    if ALLOW_DOWNLOAD_MODELS is None:
        return True
    return model in ALLOW_DOWNLOAD_MODELS


def wallet_balance(tester_id: str) -> tuple[int, list[dict]]:
    entries = (
        db.table("credit_ledger")
        .select("delta, reason, created_at")
        .eq("tester_id", tester_id)
        .order("created_at", desc=True)
        .limit(50)
        .execute()
        .data
    )
    balance = sum(int(e["delta"]) for e in entries)
    return balance, entries


def prompt_meta(c: dict) -> dict:
    p = c.get("prompts")
    if p:
        return {
            "language": p.get("language", ""),
            "category": p.get("category", ""),
            "text": p.get("text", ""),
        }
    return {
        "language": c.get("language") or "",
        "category": c.get("category") or "custom",
        "text": c.get("custom_text") or "",
    }


def _synth_tts(
    sarvam,
    text: str,
    language: str,
    model: str,
    speaker: str,
    *,
    gender: str = "female",
    pace: float | None = None,
    pitch: float | None = None,
    loudness: float | None = None,
    temperature: float | None = None,
    sample_rate: int | None = None,
    enable_preprocessing: bool | None = None,
) -> bytes:
    prepared = prepare_text_for_model(text, model)
    if not has_spoken_words(prepared):
        raise ValueError("Add spoken words along with any emotion or sound tags.")

    base_pace = pace if pace is not None else TTS_PACE
    base_pitch = pitch if pitch is not None else TTS_PITCH
    base_loudness = loudness if loudness is not None else TTS_LOUDNESS
    if model == "bulbul:v4-pro":
        pace_d, pitch_d, loud_d, _ = _extract_intensity_adjustments(text)
        base_pace = round(max(0.5, min(2.0, float(base_pace) + pace_d)), 2)
        base_pitch = round(max(-0.5, min(0.5, float(base_pitch) + pitch_d)), 2)
        base_loudness = round(max(0.1, min(2.5, float(base_loudness) + loud_d)), 2)

    kwargs = {
        "text": prepared,
        "language_code": f"{language}-IN",
        "model": model,
        "speaker": speaker,
        "speech_sample_rate": sample_rate if sample_rate is not None else TTS_SAMPLE_RATE,
        "pace": base_pace,
        "pitch": base_pitch,
        "loudness": base_loudness,
    }
    if model == "bulbul:v4-pro":
        kwargs["request_options"] = {"timeout_in_seconds": 90}
    else:
        kwargs["enable_preprocessing"] = (
            enable_preprocessing if enable_preprocessing is not None else TTS_ENABLE_PREPROCESSING
        )
        kwargs["temperature"] = temperature if temperature is not None else TTS_TEMPERATURE

    try:
        r = sarvam.text_to_speech.convert(**kwargs)
    except Exception as err:
        err_s = str(err)
        status_code = getattr(err, "status_code", None)
        # Official v4-pro docs: 422 means Pro isn't enabled on this API key yet
        if model == "bulbul:v4-pro" and (status_code == 422 or "422" in err_s or "status_code=422" in err_s):
            raise RuntimeError(
                "Bulbul v4 Pro returned 422 (not enabled on this Sarvam API key yet)."
            ) from err
        # Official v4-pro docs: 39 Dec-2026 Flash-only voices return 400 on Pro -> retry once with guaranteed Pro voice
        fallback_spk = "shubh_en_narration_gentle" if (gender or "").lower() == "male" else "aparna_en_companion"
        is_400 = status_code == 400 or "400" in err_s
        if (
            model == "bulbul:v4-pro"
            and is_400
            and ("speaker" in err_s.lower() or "voice" in err_s.lower())
            and speaker != fallback_spk
        ):
            logger.warning("bulbul:v4-pro rejected speaker %s for %s; retrying with %s", speaker, language, fallback_spk)
            kwargs["speaker"] = fallback_spk
            r = sarvam.text_to_speech.convert(**kwargs)
        else:
            raise

    req_id = getattr(r, "request_id", None)
    warnings = getattr(r, "warnings", None)
    if warnings:
        logger.warning("TTS warnings model=%s request_id=%s warnings=%s", model, req_id, warnings)
    elif model == "bulbul:v4-pro" and req_id:
        logger.info("bulbul:v4-pro ok request_id=%s speaker=%s lang=%s", req_id, kwargs["speaker"], language)

    return base64.b64decode(r.audios[0])


_EL_VOICE_CACHE: dict[tuple[str, str], str] = {}
_EL_CACHE_LOCK = threading.Lock()


def _resolve_elevenlabs_voice(api_key: str, gender: str) -> str:
    """Resolve an ElevenLabs voice ID from env override or GET /v1/voices (safe for new accounts)."""
    target = (gender or "female").lower()
    env_override = (
        os.getenv("ELEVENLABS_VOICE_MALE", "").strip()
        if target == "male"
        else os.getenv("ELEVENLABS_VOICE_FEMALE", "").strip()
    )
    if env_override:
        return env_override

    key_fp = hashlib.sha256(api_key.encode("utf-8")).hexdigest()[:12]
    cache_key = (key_fp, target)
    with _EL_CACHE_LOCK:
        if cache_key in _EL_VOICE_CACHE:
            return _EL_VOICE_CACHE[cache_key]

    resp = httpx.get(
        "https://api.elevenlabs.io/v1/voices",
        headers={"xi-api-key": api_key},
        timeout=20.0,
    )
    if resp.status_code != 200:
        hint = ""
        if resp.status_code == 401 and "voices_read" in resp.text:
            hint = (
                " Enable Voices -> Read (voices_read) and Text to Speech -> Access on your "
                "ElevenLabs API key, then trigger Save & Redeploy on Render — or set "
                "ELEVENLABS_VOICE_FEMALE / ELEVENLABS_VOICE_MALE env vars to skip lookup."
            )
        raise RuntimeError(f"ElevenLabs voices lookup failed ({resp.status_code}): {resp.text[:200]}{hint}")

    voices_list = resp.json().get("voices") or []
    if not voices_list:
        raise RuntimeError("No voices available on this ElevenLabs account")

    matched = next(
        (v for v in voices_list if str((v.get("labels") or {}).get("gender", "")).lower() == target),
        voices_list[0],
    )
    voice_id = matched["voice_id"]
    with _EL_CACHE_LOCK:
        _EL_VOICE_CACHE[cache_key] = voice_id
    return voice_id


# ElevenLabs Flash v2.5 (32 langs) & Multilingual v2 (29 langs) only support hi, ta, en among our 11 languages.
# Eleven v3 (85 langs) & Eleven v4 (90+ langs) cover all 11 Sarvam languages.
_ELEVEN_LIMITED_LANG_MODELS = {
    "eleven_flash_v2_5": {"hi", "ta", "en"},
    "eleven_turbo_v2_5": {"hi", "ta", "en"},
    "eleven_multilingual_v2": {"hi", "ta", "en"},
}


def _model_supports_language(model: str, language: str) -> bool:
    allowed = _ELEVEN_LIMITED_LANG_MODELS.get(model)
    return True if allowed is None else language in allowed


def _is_elevenlabs_fallbackable_error(err: Exception) -> bool:
    s = str(err).lower()
    return any(
        tok in s
        for tok in (
            "401",
            "403",
            "voices_read",
            "missing_permissions",
            "quota_exceeded",
            "unauthorized",
            "unsupported_language",
        )
    )


def _synth_elevenlabs(
    api_key: str,
    text: str,
    language: str,
    model: str,
    gender: str,
    *,
    pace: float | None = None,
    temperature: float | None = None,
) -> bytes:
    """Synthesize speech via ElevenLabs REST API (mp3_44100_128 works on Free & paid tiers)."""
    voice_id = _resolve_elevenlabs_voice(api_key, gender)
    prepared = prepare_text_for_model(text, model)
    if not has_spoken_words(prepared):
        raise ValueError("Add spoken words along with any emotion or sound tags.")

    speed_val = pace if pace is not None else TTS_PACE
    speed_clamped = max(0.7, min(1.2, float(speed_val)))
    temp_val = temperature if temperature is not None else TTS_TEMPERATURE

    if model in ("eleven_v3", "eleven_v4"):
        # Eleven v3 uses discrete stability modes: 0.0 (Creative), 0.5 (Natural), 1.0 (Robust/monotone)
        # Default 0.5 avoids robotic monotone delivery; switch to 0.0 for HIGH intensity tags.
        _, _, _, has_high_intensity = _extract_intensity_adjustments(text)
        if temp_val >= 0.85 or has_high_intensity:
            stability = 0.0
        elif temp_val <= 0.25:
            stability = 1.0
        else:
            stability = 0.5
        voice_settings: dict = {"stability": stability, "similarity_boost": 0.75}
    else:
        stability = round(max(0.0, min(1.0, 1.0 - float(temp_val) * 0.65)), 2)
        voice_settings = {
            "stability": stability,
            "similarity_boost": 0.75,
            "speed": speed_clamped,
        }

    payload: dict = {
        "text": prepared,
        "model_id": model,
        "voice_settings": voice_settings,
    }
    # ElevenLabs Multilingual v2 rejects language_code
    if model != "eleven_multilingual_v2":
        payload["language_code"] = "or" if language == "od" else language

    resp = httpx.post(
        f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}",
        params={"output_format": "mp3_44100_128"},
        headers={"xi-api-key": api_key, "Content-Type": "application/json"},
        json=payload,
        timeout=45.0,
    )
    if resp.status_code != 200:
        raise RuntimeError(f"ElevenLabs TTS failed ({resp.status_code}): {resp.text[:240]}")
    return resp.content


@app.get("/health")
def health():
    return {"ok": True}


@app.get("/api/health/providers")
def health_providers(request: Request):
    """Non-secret diagnostic check for configured TTS providers."""
    check_rate_limit(f"healthp:{client_ip(request)}", 12)
    sarvam_ok = bool(os.getenv("SARVAM_API_KEY", "").strip())
    el_key = get_elevenlabs_api_key()
    el_status: dict = {"configured": bool(el_key)}
    if el_key:
        female_ov = bool(os.getenv("ELEVENLABS_VOICE_FEMALE", "").strip())
        male_ov = bool(os.getenv("ELEVENLABS_VOICE_MALE", "").strip())
        el_status["voice_overrides"] = {"female": female_ov, "male": male_ov}
        try:
            resp = httpx.get(
                "https://api.elevenlabs.io/v1/voices",
                headers={"xi-api-key": el_key},
                timeout=10.0,
            )
            el_status["voices_http_status"] = resp.status_code
            el_status["ok"] = resp.status_code == 200 or (female_ov and male_ov)
            if resp.status_code == 200:
                el_status["voices_count"] = len(resp.json().get("voices") or [])
            else:
                el_status["missing_voices_read"] = "voices_read" in resp.text
        except Exception as exc:
            el_status["ok"] = False
            el_status["error"] = type(exc).__name__
    return {"sarvam_configured": sarvam_ok, "elevenlabs": el_status}


@app.get("/api/config")
def public_config():
    """Public UI configuration (never exposes secret keys or hidden model IDs)."""
    return {
        "max_chars": MAX_GEN_CHARS,
        "user_daily_limit": USER_DAILY_GEN_LIMIT,
        "sample_rates": [8000, 16000, 22050, 24000, 32000, 44100, 48000],
        "defaults": {
            "pace": TTS_PACE,
            "pitch": TTS_PITCH,
            "loudness": TTS_LOUDNESS,
            "temperature": TTS_TEMPERATURE,
            "sample_rate": TTS_SAMPLE_RATE,
            "enable_preprocessing": TTS_ENABLE_PREPROCESSING,
        },
        "challenger_count": len(CHALLENGER_MODELS),
        "pro_tags_enabled": USES_PRO_TAGS,
        "pro_emotion_tags": PRO_EMOTION_TAGS if USES_PRO_TAGS else [],
        "pro_sound_tags": PRO_SOUND_TAGS if USES_PRO_TAGS else [],
    }


@app.get("/api/languages")
def languages():
    return LANGUAGES


@app.get("/api/stress-tests")
def stress_tests(language: LanguageCode):
    return [
        {
            "id": item["id"],
            "language": item["language"],
            "category": item["category"],
            "label": item["label"],
            "text": item["text"],
            "listen_for": item.get("listen_for", ""),
        }
        for item in STRESS_TESTS
        if item["language"] == language
    ]


@app.get("/api/voices")
def voices(language: LanguageCode):
    return [
        {
            "id": v["id"],
            "name": v["name"],
            "gender": v.get("gender", "female"),
            "style": v.get("style", ""),
            "emotion": v.get("emotion", ""),
        }
        for v in VOICES
        if v["language"] == language
    ]


def _split_exact_tags_and_text(raw: str) -> list[tuple[str, str]]:
    """Split input keeping every user tag verbatim (e.g. [LAUGH--LOW], [MOANING-HIGH], <happy-high>)."""
    parts: list[tuple[str, str]] = []
    pos = 0
    for m in _TAG_PATTERN.finditer(raw):
        if m.start() > pos:
            chunk = raw[pos : m.start()].strip()
            if chunk:
                parts.append(("text", chunk))
        parts.append(("tag", m.group(0).strip()))
        pos = m.end()
    if pos < len(raw):
        chunk = raw[pos:].strip()
        if chunk:
            parts.append(("text", chunk))
    return parts


def _clean_plain_chunk(raw: str) -> str:
    """Clean a refined spoken-text chunk without allowing the LLM to inject or alter tags."""
    text = raw.strip()
    if text.startswith("```"):
        text = re.sub(r"^```[a-zA-Z]*\s*|\s*```$", "", text).strip()
    if len(text) >= 2 and text[0] in ('"', "'", "“") and text[-1] in ('"', "'", "”"):
        text = text[1:-1].strip()
    text = text.replace("...", ",").replace("…", ",")
    text = re.sub(r"[!?]{2,}", "!", text)
    text = re.sub(r",\s*,+", ",", text)
    text = _STAGE_DIRECTION_PATTERN.sub(" ", _heal_corrupted_tags(text))
    text = _TAG_PATTERN.sub(" ", text)
    text = re.sub(r"\s+([,!?।.])", r"\1", text)
    return re.sub(r"\s{2,}", " ", text).strip()


def _clean_script_output(raw: str, allow_tags: bool, max_chars: int = 420) -> str:
    text = raw.strip()
    if text.startswith("```"):
        text = re.sub(r"^```[a-zA-Z]*\s*|\s*```$", "", text).strip()
    if len(text) >= 2 and text[0] in ('"', "'", "“") and text[-1] in ('"', "'", "”"):
        text = text[1:-1].strip()
    # Remove choppy ellipses / excessive punctuation that make Bulbul sound robotic
    text = text.replace("...", ",").replace("…", ",")
    text = re.sub(r"[!?]{2,}", "!", text)
    text = re.sub(r",\s*,+", ",", text)
    if not allow_tags:
        text = _STAGE_DIRECTION_PATTERN.sub(" ", _heal_corrupted_tags(text))
        text = _TAG_PATTERN.sub(" ", text)
        text = re.sub(r"\s+([,!?।.])", r"\1", text)
        text = re.sub(r"\s{2,}", " ", text).strip()
    else:
        text = prepare_text_for_model(text, "bulbul:v4-pro")
    if len(text) > max_chars:
        cut = text[:max_chars].rsplit(" ", 1)[0]
        text = (cut or text[:max_chars]).rstrip(",;:-— ") + "."
        # Never leave a dangling unclosed tag if truncated
        text = re.sub(r"</?[a-zA-Z0-9_-]*$|\[/?[a-zA-Z0-9_-]*$", "", text).strip()
    return text


_VOXONA_ANGLES = [
    "generating two voices reading the same line side by side, rating the one that sounds human, and downloading the clean WAV free",
    "testing real Indian accents, names, numbers, and natural code-mixed English across eleven languages with zero sign-up",
    "helping creators and developers pick the most natural voice for reels, ads, and voice apps before downloading the audio",
    "comparing how naturally two voice models handle everyday speech, clear pauses, and pronunciation",
    "turning a single line of text into studio-clear Indian speech in seconds, picking your favorite take, and saving it free",
]

# Emotion-matched direction recipes so tags always fit the sentence meaning
_VOXONA_TAG_MOODS = [
    (
        "warm and upbeat — start with `<happy> ` and use NO sound tag",
        "`<happy> Hear two voices read your line side by side on Voxona, pick the human take, and download it free.`",
    ),
    (
        "playful and amused — start with `<happy> ` and optionally place `[LAUGH]` ONLY after a lighthearted phrase (NEVER `[SIGH]`)",
        "`<happy> Stop guessing which AI voice sounds human! [LAUGH] Test both side by side on Voxona and save the winner.`",
    ),
    (
        "friendly insider tip — start with `<whisper> ` for a soft, intriguing opening, no sound tag",
        "`<whisper> Little creator tip, compare two voices blind on Voxona before you publish your next reel.`",
    ),
    (
        "relatable curiosity turning upbeat — start with `<confused> ` for a quick question, then `<happy> ` for the answer, no `[SIGH]`",
        "`<confused> Why do so many AI voices still sound flat? <happy> Try Voxona and hear the difference in seconds.`",
    ),
    (
        "mild tiredness turning relieved — start with `[SIGH] ` or `<sad> ` ONLY on the tired opening, close `</sad>` if used, then switch to `<happy> `",
        "`<sad> Tired of wasting takes on robotic voices?</sad> <happy> Compare two takes free on Voxona and download the best.`",
    ),
]


@app.post("/api/script")
def write_or_refine_script(req: ScriptRequest, request: Request):
    check_rate_limit(f"script:{client_ip(request)}", 20)
    lang_name = LANGUAGE_NAMES[req.language]
    raw_text = req.text.strip()

    if req.mode == "refine" and len(raw_text) < 2:
        raise HTTPException(400, "Enter some text first to refine it.")

    mood_instruction, mood_example = random.choice(_VOXONA_TAG_MOODS)
    if USES_PRO_TAGS:
        tag_rule_gen = (
            "TAG RULES (strict — Bulbul v4 Pro): "
            "Use ONLY these 12 English tags regardless of output language: "
            "emotions `<happy>`, `<sad>`, `<angry>`, `<fear>`, `<confused>`, `<lust>`, `<whisper>`, `<shout>` (optional close e.g. `</sad>`); "
            "sounds `[LAUGH]`, `[CRY]`, `[SIGH]`, `[COUGH]` (never closed). "
            "ALWAYS write tags in English (never translate them), ALWAYS put a space after each tag (e.g. `<happy> Voxona...`). "
            "NEVER invent tags like `<excited>`, `<warm>`, `(shouting)`, or `[YAWN]`. "
            "CRITICAL: match every tag to the real emotion of the words — NEVER put `[SIGH]`, `[CRY]`, or `[COUGH]` in a cheerful or promotional line. "
            f"For THIS line use: {mood_instruction}. "
            f"Style example (translate vibe, do not copy verbatim): {mood_example}"
        )
    else:
        tag_rule_gen = (
            "Do NOT include ANY bracket tags, angle tags, parenthetical cues, emojis, ALL-CAPS words, '...', '—', or '?!'. "
            "Use ONLY clean natural punctuation: commas for short breaths and periods (or । for Hindi/Marathi/Bengali/Punjabi/Odia) "
            "between short sentences. That makes text-to-speech sound warm and human instead of choppy or robotic."
        )

    if req.mode == "refine":
        sarvam = get_sarvam_client()
        if sarvam is None:
            raise HTTPException(503, "Script refiner is not configured on this server.")

        segments = _split_exact_tags_and_text(raw_text)
        text_indices = [i for i, (kind, _) in enumerate(segments) if kind == "text"]
        if not text_indices:
            raise HTTPException(400, "Add spoken words along with your tags to refine.")
        if len(text_indices) > 8:
            raise HTTPException(400, "Please keep to 8 or fewer tagged sections when refining.")

        system_msg = (
            f"You are a voice-over copy editor polishing {lang_name} spoken text so it sounds warm, natural, and human when read aloud. "
            f"Keep the user's exact meaning and language (native {lang_name} script for Indic words, Latin script for English words). "
            f"Fix awkward phrasing, run-on words, spelling mistakes, and robotic filler; replace choppy '...' or '!!!' with clean commas and natural punctuation. "
            f"CRITICAL: Do NOT add, output, or invent ANY <angle>, [bracket], (parenthetical), or *asterisk* tags — return ONLY the polished plain spoken words with zero quotes or explanations."
        )

        try:
            out_parts: list[str] = []
            had_tags = any(kind == "tag" for kind, _ in segments)
            for kind, val in segments:
                if kind == "tag":
                    # Preserve every single user tag byte-for-byte verbatim!
                    out_parts.append(val)
                    continue
                resp = sarvam.chat.completions_v2(
                    model=SCRIPT_MODEL,
                    messages=[
                        {"role": "system", "content": system_msg},
                        {"role": "user", "content": f"Polish this spoken phrase cleanly:\n{val}"},
                    ],
                    temperature=0.35,
                    max_tokens=180,
                    request_options={"timeout_in_seconds": 25},
                )
                refined_chunk = _clean_plain_chunk(resp.choices[0].message.content or "")
                out_parts.append(refined_chunk if refined_chunk else val)

            joined = _normalize_tag_spacing(" ".join(p for p in out_parts if p))
            if not joined:
                raise ValueError("Empty response from script model")
            return {
                "text": joined,
                "model": SCRIPT_MODEL,
                "mode": req.mode,
                "tags_used": had_tags,
            }
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(502, f"Could not refine script right now: {e}") from e

    # mode == "generate"
    angle = random.choice(_VOXONA_ANGLES)
    system_msg = (
        f"You write crisp, natural spoken voice-over lines about Voxona, an AI voice lab with Sarvam AI. "
        f"Output language: {lang_name}. Write Indic words strictly in native {lang_name} script (keep English words like Voxona, audio, download, voice in Latin letters only where natural). "
        f"STRICT LENGTH: 1 to 2 short sentences that take 8 to 15 seconds to speak aloud (roughly 95 to 175 characters excluding tags). "
        f"Tone: warm, clear, natural, and human — like a real studio creator. NO slang spam, NO holidays/Christmas/New Year, NO exaggerated hype. "
        f"{tag_rule_gen} "
        f"Return ONLY the spoken line with zero quotes, labels, or explanations."
    )
    user_msg = f"Write one crisp 12-second {lang_name} voice line about Voxona focusing on: {angle}."
    temp = 0.7
    out_cap = 300

    sarvam = get_sarvam_client()
    if sarvam is None:
        fallback = _clean_script_output(
            VOXONA_FALLBACKS.get(req.language, VOXONA_FALLBACKS["en"]),
            allow_tags=USES_PRO_TAGS,
            max_chars=out_cap,
        )
        return {"text": fallback, "model": "curated", "mode": req.mode, "tags_used": USES_PRO_TAGS}

    try:
        resp = sarvam.chat.completions_v2(
            model=SCRIPT_MODEL,
            messages=[
                {"role": "system", "content": system_msg},
                {"role": "user", "content": user_msg},
            ],
            temperature=temp,
            max_tokens=180,
            request_options={"timeout_in_seconds": 25},
        )
        content = resp.choices[0].message.content or ""
        cleaned = _clean_script_output(content, allow_tags=USES_PRO_TAGS, max_chars=out_cap)
        if len(cleaned) < 5:
            raise ValueError("Empty response from script model")
        return {
            "text": cleaned,
            "model": SCRIPT_MODEL,
            "mode": req.mode,
            "tags_used": USES_PRO_TAGS,
        }
    except Exception:
        fallback = _clean_script_output(
            VOXONA_FALLBACKS.get(req.language, VOXONA_FALLBACKS["en"]),
            allow_tags=USES_PRO_TAGS,
            max_chars=out_cap,
        )
        return {"text": fallback, "model": "curated-fallback", "mode": req.mode, "tags_used": USES_PRO_TAGS}


def _split_tags_and_text(raw: str) -> list[tuple[str, str]]:
    """Split input into ('tag', canonical_english_tag_with_level) and ('text', spoken_chunk) segments."""
    healed = _STAGE_DIRECTION_PATTERN.sub(" ", _heal_corrupted_tags(raw))
    parts: list[tuple[str, str]] = []
    pos = 0
    for m in _TAG_PATTERN.finditer(healed):
        if m.start() > pos:
            chunk = healed[pos : m.start()].strip()
            if chunk:
                parts.append(("text", chunk))
        filtered = _canonicalize_level_tag(m).strip()
        if filtered:
            parts.append(("tag", filtered))
        pos = m.end()
    if pos < len(healed):
        chunk = healed[pos:].strip()
        if chunk:
            parts.append(("text", chunk))
    return parts


def _translate_preserving_tags(
    sarvam,
    raw: str,
    target_language: str,
    source_language: str = "auto",
    speaker_gender: str | None = None,
) -> tuple[str, str, str]:
    """Translate spoken text via mayura:v1 while keeping valid English Pro tags verbatim."""
    src = "auto" if source_language == "auto" else f"{source_language}-IN"
    dst = f"{target_language}-IN"

    segments = _split_tags_and_text(raw)
    text_indices = [i for i, (kind, _) in enumerate(segments) if kind == "text"]
    if not text_indices:
        raise ValueError("Add spoken words along with any tone or reaction cues.")
    if len(text_indices) > 6:
        raise ValueError("Please keep to 6 or fewer tagged sections.")

    detected_src = src
    out_parts: list[str] = []
    for kind, val in segments:
        if kind == "tag":
            out_parts.append(val)
            continue
        kwargs: dict = {
            "input": val,
            "source_language_code": src,
            "target_language_code": dst,
            "model": TRANSLATE_MODEL,
            "mode": "modern-colloquial",
            "request_options": {"timeout_in_seconds": 25},
        }
        if speaker_gender in ("Male", "Female"):
            kwargs["speaker_gender"] = speaker_gender
        if target_language != "en":
            kwargs["output_script"] = "spoken-form-in-native"

        resp = sarvam.text.translate(**kwargs)
        piece = (resp.translated_text or "").strip()
        if not piece:
            raise ValueError("Empty translation returned")
        detected_src = getattr(resp, "source_language_code", detected_src)
        out_parts.append(piece)

    translated = _normalize_tag_spacing(" ".join(out_parts))
    if len(translated) > MAX_GEN_CHARS:
        translated = translated[:MAX_GEN_CHARS]
        translated = re.sub(r"</?[a-zA-Z]*$|\[/?[a-zA-Z]*$", "", translated).strip()
    return translated, detected_src, dst


@app.post("/api/translate")
def translate_text(req: TranslateRequest, request: Request):
    check_rate_limit(f"translate:{client_ip(request)}", 20)
    raw = req.text.strip()
    if not raw:
        raise HTTPException(400, "Enter some text first to translate.")
    if not has_spoken_words(raw):
        raise HTTPException(400, "Add spoken words along with any tone or reaction cues.")

    sarvam = get_sarvam_client()
    if sarvam is None:
        raise HTTPException(503, "Translator is not configured on this server.")

    try:
        translated, detected_src, dst = _translate_preserving_tags(
            sarvam,
            raw,
            req.target_language,
            source_language=req.source_language,
            speaker_gender=req.speaker_gender,
        )
        return {
            "text": translated,
            "model": TRANSLATE_MODEL,
            "source_language_code": detected_src,
            "target_language_code": dst,
        }
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    except Exception as e:
        raise HTTPException(502, f"Could not translate text right now: {e}") from e


@app.post("/api/generate-multilang")
def generate_multilang(req: MultiLangRequest, request: Request):
    """Translate one line into 2-3 Indian languages preserving English cues and synthesize each. Counts as 1 daily try."""
    check_rate_limit(f"multilang:{client_ip(request)}", 8)
    raw = req.text.strip()
    if len(raw) < 3:
        raise HTTPException(400, "Enter at least 3 characters.")
    if not has_spoken_words(raw):
        raise HTTPException(400, "Add spoken words along with any tone or reaction cues.")

    # Preserve order while deduplicating target languages
    target_langs: list[str] = []
    for code in req.languages:
        if code not in target_langs:
            target_langs.append(code)
    if len(target_langs) < 2 or len(target_langs) > 3:
        raise HTTPException(400, "Pick 2 or 3 different languages.")

    sarvam = get_sarvam_client()
    if sarvam is None:
        raise HTTPException(503, "Voice generation is not available right now.")

    since = (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat()
    user_jobs = (
        db.table("custom_jobs")
        .select("id")
        .eq("tester_id", str(req.tester_id))
        .gte("created_at", since)
        .execute()
        .data
    )
    if len(user_jobs) >= USER_DAILY_GEN_LIMIT:
        raise HTTPException(
            429,
            f"Daily limit reached ({USER_DAILY_GEN_LIMIT} tries/day). Come back tomorrow or try a ready-made prompt!",
        )
    global_jobs = (
        db.table("custom_jobs")
        .select("id")
        .gte("created_at", since)
        .execute()
        .data
    )
    if len(global_jobs) >= GLOBAL_DAILY_GEN_LIMIT:
        raise HTTPException(429, "Daily capacity reached right now. Please try again shortly.")

    lang_map = {l["code"]: l for l in LANGUAGES}
    speaker_gender_title = "Male" if req.gender == "male" else "Female"
    items: list[dict] = []
    model_id = ANCHOR_MODEL
    download_ok = is_download_allowed(model_id)

    try:
        for code in target_langs:
            lang_voices = [v for v in VOICES if v["language"] == code]
            chosen = next(
                (v for v in lang_voices if v.get("gender", "female").lower() == req.gender),
                lang_voices[0] if lang_voices else None,
            )
            if not chosen or not chosen.get(model_id):
                raise HTTPException(503, f"No voice ready for {code}.")

            translated, _, _ = _translate_preserving_tags(
                sarvam,
                raw,
                code,
                source_language="auto",
                speaker_gender=speaker_gender_title,
            )
            audio_bytes = _synth_tts(
                sarvam,
                translated,
                code,
                model_id,
                chosen[model_id],
                gender=req.gender,
                pace=req.pace,
                pitch=req.pitch,
                loudness=req.loudness,
                sample_rate=req.sample_rate,
            )
            fname = f"{uuid.uuid4()}.wav"
            db.storage.from_("audio").upload(fname, audio_bytes, {"content-type": "audio/wav"})
            audio_url = db.storage.from_("audio").get_public_url(fname)
            meta = lang_map.get(code, {"code": code, "name": code.upper(), "native": code.upper()})
            items.append(
                {
                    "language": code,
                    "name": meta["name"],
                    "native": meta["native"],
                    "voice_name": chosen["name"],
                    "translated_text": translated,
                    "audio_url": audio_url,
                    "download_allowed": download_ok,
                }
            )
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    except Exception as e:
        raise HTTPException(502, f"Couldn't generate right now: {e}") from e

    # Count the entire 3-language run as 1 daily try
    db.table("custom_jobs").insert(
        {
            "tester_id": str(req.tester_id),
            "comparison_id": None,
            "language": target_langs[0],
            "voice": "multilang",
            "char_count": len(raw),
        }
    ).execute()

    return {
        "items": items,
        "requires_rating": True,
        "remaining_today": max(0, USER_DAILY_GEN_LIMIT - len(user_jobs) - 1),
        "user_daily_limit": USER_DAILY_GEN_LIMIT,
    }


class MultiLangRateRequest(BaseModel):
    tester_id: UUID
    gender: Literal["female", "male"] = "female"
    source_text: str = Field(default="", max_length=420)
    ratings: dict[str, Rating]


@app.post("/api/multilang-rate")
def rate_multilang(req: MultiLangRateRequest, request: Request):
    """Save 5-star ratings for 2-3 languages (no preference/tags/notes) and rank the best performer."""
    check_rate_limit(f"mlrate:{client_ip(request)}", 20)
    if len(req.ratings) < 2 or len(req.ratings) > 3:
        raise HTTPException(400, "Rate 2 or 3 languages.")

    valid_codes = {l["code"] for l in LANGUAGES}
    for code in req.ratings:
        if code not in valid_codes:
            raise HTTPException(400, f"Unsupported language code: {code}")

    ranking: list[dict] = []
    ratings_payload: dict[str, dict] = {}
    for code, r in req.ratings.items():
        avg_score = round(
            (r.quality + r.language + r.slang + r.pronunciation + r.overall) / 5.0,
            2,
        )
        ratings_payload[code] = {
            "quality": r.quality,
            "language": r.language,
            "slang": r.slang,
            "pronunciation": r.pronunciation,
            "overall": r.overall,
            "avg_score": avg_score,
        }
        ranking.append(
            {
                "language": code,
                "overall": r.overall,
                "avg_score": avg_score,
            }
        )

    ranking.sort(key=lambda x: (x["overall"], x["avg_score"]), reverse=True)
    best_language = ranking[0]["language"]
    now = datetime.now(timezone.utc).isoformat()

    # Store safely in comparisons with left_model == right_model == "multilang"
    # so all_submitted_rows() excludes it from 1v1 model-pair stats & leaderboards.
    db.table("comparisons").insert(
        {
            "tester_id": str(req.tester_id),
            "prompt_id": None,
            "left_model": "multilang",
            "right_model": "multilang",
            "preferred": best_language,
            "ratings": ratings_payload,
            "tags": {},
            "note": "",
            "voice": req.gender,
            "language": best_language,
            "category": "multilang",
            "custom_text": req.source_text.strip()[:420],
            "submitted_at": now,
        }
    ).execute()

    return {
        "ok": True,
        "best_language": best_language,
        "ranking": ranking,
        "download_unlocked": True,
    }


MAX_STT_AUDIO_BYTES = 5 * 1024 * 1024  # 5 MB safety cap (<= 30s REST limit)

_MIME_TO_EXT = {
    "audio/webm": "webm",
    "audio/mp4": "mp4",
    "audio/x-m4a": "m4a",
    "audio/m4a": "m4a",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/wave": "wav",
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/ogg": "ogg",
    "audio/opus": "opus",
    "audio/flac": "flac",
}


def _plain_spoken_reference(text: str) -> str:
    """Remove emotion/sound tags and stage directions to get actual spoken reference text."""
    base = _STAGE_DIRECTION_PATTERN.sub(" ", _heal_corrupted_tags(text or ""))
    base = _TAG_PATTERN.sub(" ", base)
    return re.sub(r"\s{2,}", " ", base).strip()


def _normalize_for_accuracy(text: str) -> str:
    s = unicodedata.normalize("NFC", text or "").lower()
    # Keep letters/marks/numbers from all Indic & Latin scripts plus spaces
    cleaned_chars = [
        ch
        if unicodedata.category(ch)[0] in ("L", "M", "N") or ch.isspace()
        else " "
        for ch in s
    ]
    return re.sub(r"\s+", " ", "".join(cleaned_chars)).strip()


def _word_edit_distance(ref_words: list[str], hyp_words: list[str]) -> int:
    if not ref_words:
        return len(hyp_words)
    if not hyp_words:
        return len(ref_words)
    prev = list(range(len(hyp_words) + 1))
    for i, rw in enumerate(ref_words, start=1):
        curr = [i]
        for j, hw in enumerate(hyp_words, start=1):
            cost = 0 if rw == hw else 1
            curr.append(min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost))
        prev = curr
    return prev[-1]


def _compute_word_accuracy(reference: str, transcript: str) -> dict:
    """Compute transparent WER-based word accuracy + character similarity (0-100%)."""
    ref_norm = _normalize_for_accuracy(reference)
    hyp_norm = _normalize_for_accuracy(transcript)
    if not ref_norm:
        return {"accuracy": 0.0, "word_accuracy": 0.0, "similarity": 0.0}
    if not hyp_norm:
        return {"accuracy": 0.0, "word_accuracy": 0.0, "similarity": 0.0}
    ref_words = ref_norm.split()
    hyp_words = hyp_norm.split()
    dist = _word_edit_distance(ref_words, hyp_words)
    word_acc = max(0.0, 1.0 - (dist / max(len(ref_words), 1))) * 100.0
    sim = SequenceMatcher(None, ref_norm, hyp_norm).ratio() * 100.0
    blended = round((0.5 * word_acc) + (0.5 * sim), 1)
    return {
        "accuracy": blended,
        "word_accuracy": round(word_acc, 1),
        "similarity": round(sim, 1),
    }


def _guess_audio_mime(url: str) -> tuple[str, str]:
    low = (url or "").lower().split("?", 1)[0]
    if low.endswith(".mp3"):
        return "audio/mpeg", "clip.mp3"
    if low.endswith(".ogg") or low.endswith(".opus"):
        return "audio/ogg", "clip.ogg"
    if low.endswith(".mp4") or low.endswith(".m4a"):
        return "audio/mp4", "clip.mp4"
    return "audio/wav", "clip.wav"


class TranscribeRequest(BaseModel):
    audio_base64: str = Field(min_length=16, max_length=7_500_000)
    mime_type: str = Field(default="audio/webm", max_length=80)
    language: str = Field(default="auto", max_length=12)


@app.post("/api/transcribe")
def transcribe_audio(req: TranscribeRequest, request: Request):
    """Mic-to-Script via Sarvam Saaras v4 (codemix mode across all 11 Indian languages)."""
    check_rate_limit(f"stt:{client_ip(request)}", 15)
    sarvam = get_sarvam_client()
    if sarvam is None:
        raise HTTPException(503, "Voice input is not available right now.")

    raw_b64 = req.audio_base64.strip()
    if "," in raw_b64 and raw_b64.startswith("data:"):
        raw_b64 = raw_b64.split(",", 1)[1]
    try:
        audio_bytes = base64.b64decode(raw_b64, validate=False)
    except Exception as e:
        raise HTTPException(400, "Could not decode recorded audio.") from e

    if len(audio_bytes) < 256:
        raise HTTPException(400, "Recording was too short — please speak for a second or two.")
    if len(audio_bytes) > MAX_STT_AUDIO_BYTES:
        raise HTTPException(413, "Recording is too large (keep it under 25 seconds).")

    clean_mime = req.mime_type.split(";", 1)[0].strip().lower()
    if clean_mime not in _MIME_TO_EXT:
        clean_mime = "audio/webm"
    filename = f"mic.{_MIME_TO_EXT[clean_mime]}"

    lang_raw = (req.language or "auto").strip().lower()
    valid_codes = {l["code"] for l in LANGUAGES}
    lang_code = f"{lang_raw}-IN" if lang_raw in valid_codes else "unknown"

    try:
        resp = sarvam.speech_to_text.transcribe(
            file=(filename, audio_bytes, clean_mime),
            model=STT_MODEL,
            mode="codemix",
            language_code=lang_code,
            request_options={"timeout_in_seconds": 30},
        )
    except Exception as e:
        raise HTTPException(502, f"Couldn't transcribe right now: {e}") from e

    transcript = (getattr(resp, "transcript", None) or "").strip()
    if not transcript:
        raise HTTPException(422, "No speech detected — try speaking a little closer to the mic.")

    detected_full = getattr(resp, "language_code", None) or lang_code
    detected_short = detected_full.split("-", 1)[0] if isinstance(detected_full, str) and "-" in detected_full else None
    return {
        "transcript": transcript,
        "language_code": detected_short if detected_short in valid_codes else None,
        "language_probability": getattr(resp, "language_probability", None),
        "model": STT_MODEL,
    }


_ACCURACY_LOCK = threading.Lock()
_ACCURACY_CACHE: dict[str, dict] = {}


class CheckAccuracyRequest(BaseModel):
    comparison_id: UUID
    tester_id: UUID


def _run_pair_accuracy_check(sarvam, row: dict) -> dict:
    """Run (or return cached) Saaras v4 round-trip pronunciation check for a submitted comparison."""
    cid = str(row["id"])
    with _ACCURACY_LOCK:
        cached = _ACCURACY_CACHE.get(cid)
    if cached:
        return cached

    meta = prompt_meta(row)
    reference = _plain_spoken_reference(meta.get("text", ""))
    if not reference:
        raise ValueError("No reference text available for this comparison.")

    left_url = row.get("left_url")
    right_url = row.get("right_url")
    if not left_url or not right_url:
        raise FileNotFoundError("Audio clips unavailable for accuracy check.")

    lang_raw = (meta.get("language") or "unknown").strip().lower()
    valid_codes = {l["code"] for l in LANGUAGES}
    lang_code = f"{lang_raw}-IN" if lang_raw in valid_codes else "unknown"

    def _eval_side(url: str, model_name: str) -> dict:
        audio_resp = httpx.get(url, timeout=20.0)
        if audio_resp.status_code != 200 or not audio_resp.content:
            raise RuntimeError(f"Could not fetch clip for {model_name}")
        mime, fname = _guess_audio_mime(url)
        stt_resp = sarvam.speech_to_text.transcribe(
            file=(fname, audio_resp.content, mime),
            model=STT_MODEL,
            mode="transcribe",
            language_code=lang_code,
            request_options={"timeout_in_seconds": 30},
        )
        heard = (getattr(stt_resp, "transcript", None) or "").strip()
        scores = _compute_word_accuracy(reference, heard)
        return {
            "model": model_name,
            "transcript": heard,
            **scores,
        }

    left_res = _eval_side(left_url, row["left_model"])
    right_res = _eval_side(right_url, row["right_model"])

    if left_res["accuracy"] > right_res["accuracy"]:
        more_accurate = "left"
    elif right_res["accuracy"] > left_res["accuracy"]:
        more_accurate = "right"
    else:
        more_accurate = "tie"

    payload = {
        "comparison_id": cid,
        "submitted_at": row.get("submitted_at"),
        "voice": row.get("voice"),
        "reference": reference,
        "language": lang_raw,
        "stt_model": STT_MODEL,
        "left": left_res,
        "right": right_res,
        "more_accurate": more_accurate,
    }
    with _ACCURACY_LOCK:
        _ACCURACY_CACHE[cid] = payload
    return payload


@app.post("/api/check-accuracy")
def check_pronunciation_accuracy(req: CheckAccuracyRequest, request: Request):
    """Post-submit round-trip pronunciation check using Sarvam Saaras v4 on both Voice A and B."""
    check_rate_limit(f"acc:{client_ip(request)}", 15)
    res = (
        db.table("comparisons")
        .select("*, prompts(language, category, text)")
        .eq("id", str(req.comparison_id))
        .limit(1)
        .execute()
    )
    if not res.data:
        raise HTTPException(404, "Comparison not found.")
    row = res.data[0]
    if str(row.get("tester_id")) != str(req.tester_id) or not row.get("submitted_at"):
        raise HTTPException(403, "Submit your blind evaluation before checking accuracy.")

    sarvam = get_sarvam_client()
    if sarvam is None:
        raise HTTPException(503, "Pronunciation check is not available right now.")

    try:
        return _run_pair_accuracy_check(sarvam, row)
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    except FileNotFoundError as e:
        raise HTTPException(404, str(e)) from e
    except Exception as e:
        raise HTTPException(502, f"Couldn't check pronunciation right now: {e}") from e


@app.get("/api/dashboard-accuracy")
def dashboard_pronunciation_accuracy(
    request: Request,
    anchor: str | None = None,
    challenger: str | None = None,
    limit: int = 3,
    run: bool = False,
):
    """Anonymized Saaras v4 pronunciation match summary for a single 2-model pair on /dashboard."""
    check_rate_limit(f"dashacc:{client_ip(request)}", 20)
    a = anchor or ANCHOR_MODEL
    b = challenger or (CHALLENGER_MODELS[0] if CHALLENGER_MODELS else MODELS[1])
    cap = max(1, min(5, limit))

    submitted = all_submitted_rows()
    pair_rows = [
        c
        for c in submitted
        if {c.get("left_model"), c.get("right_model")} == {a, b}
        and c.get("left_url")
        and c.get("right_url")
        and _plain_spoken_reference(prompt_meta(c).get("text", ""))
    ]

    samples: list[dict] = []
    if run:
        sarvam = get_sarvam_client()
        if sarvam is None:
            raise HTTPException(503, "Pronunciation check is not available right now.")
        to_check = pair_rows[:cap]
        for row in to_check:
            try:
                res = _run_pair_accuracy_check(sarvam, row)
                samples.append(res)
            except Exception:
                continue
    else:
        with _ACCURACY_LOCK:
            for row in pair_rows:
                cached = _ACCURACY_CACHE.get(str(row["id"]))
                if cached:
                    samples.append(cached)

    # Remap left/right cleanly onto (anchor, challenger) without exposing tester_id or note
    anchor_scores: list[float] = []
    challenger_scores: list[float] = []
    public_samples: list[dict] = []
    for s in samples[:5]:
        left_m = s["left"]["model"]
        a_side = s["left"] if left_m == a else s["right"]
        b_side = s["right"] if left_m == a else s["left"]
        anchor_scores.append(a_side["accuracy"])
        challenger_scores.append(b_side["accuracy"])
        public_samples.append(
            {
                "submitted_at": s.get("submitted_at"),
                "language": s.get("language"),
                "voice": s.get("voice"),
                "reference": s.get("reference"),
                "anchor_accuracy": a_side["accuracy"],
                "challenger_accuracy": b_side["accuracy"],
                "anchor_transcript": a_side["transcript"],
                "challenger_transcript": b_side["transcript"],
            }
        )

    a_avg = round(sum(anchor_scores) / len(anchor_scores), 1) if anchor_scores else None
    b_avg = round(sum(challenger_scores) / len(challenger_scores), 1) if challenger_scores else None
    more_accurate = None
    if a_avg is not None and b_avg is not None:
        more_accurate = a if a_avg > b_avg else b if b_avg > a_avg else "tie"

    return {
        "anchor": a,
        "challenger": b,
        "stt_model": STT_MODEL,
        "checked_count": len(public_samples),
        "total_available": len(pair_rows),
        "anchor_avg_accuracy": a_avg,
        "challenger_avg_accuracy": b_avg,
        "more_accurate": more_accurate,
        "samples": public_samples,
    }


@app.post("/api/profile")
def save_profile(req: ProfileRequest, request: Request):
    check_rate_limit(f"profile:{client_ip(request)}", 20)
    if not req.consent_accepted:
        raise HTTPException(400, "Consent is required to participate")
    now = datetime.now(timezone.utc).isoformat()
    db.table("tester_profiles").upsert(
        {
            "tester_id": str(req.tester_id),
            "display_name": req.display_name.strip() or None,
            "experience_level": req.experience_level or None,
            "consent_accepted_at": now,
            "updated_at": now,
        }
    ).execute()
    return {"ok": True}


@app.get("/api/next")
def next_prompt(request: Request, tester_id: UUID, language: LanguageCode, voice: str):
    check_rate_limit(f"next:{client_ip(request)}", 30)
    if not find_voice(language, voice):
        raise HTTPException(400, "Unknown voice for this language")
    done = {
        r["prompt_id"]
        for r in db.table("comparisons")
        .select("prompt_id")
        .eq("tester_id", str(tester_id))
        .eq("voice", voice)
        .not_.is_("submitted_at", "null")
        .execute()
        .data
        if r.get("prompt_id")
    }
    prompts = db.table("prompts").select("*").eq("language", language).execute().data
    clips = {
        (c["prompt_id"], c["model"]): c["url"]
        for c in db.table("clips").select("*").eq("voice", voice).execute().data
    }
    ready = [p for p in prompts if all((p["id"], m) in clips for m in MODELS)]
    todo = [p for p in ready if p["id"] not in done]
    if not todo:
        return {"done": True, "total": len(ready)}
    p = random.choice(todo)
    left, right = random.sample(MODELS, 2)
    left_url = clips[(p["id"], left)]
    right_url = clips[(p["id"], right)]
    row = (
        db.table("comparisons")
        .insert(
            {
                "tester_id": str(tester_id),
                "prompt_id": p["id"],
                "voice": voice,
                "language": language,
                "category": p["category"],
                "left_model": left,
                "right_model": right,
                "left_url": left_url,
                "right_url": right_url,
            }
        )
        .execute()
        .data[0]
    )
    return {
        "done": False,
        "comparison_id": row["id"],
        "prompt": p,
        "progress": len(ready) - len(todo) + 1,
        "total": len(ready),
        "left_url": left_url,
        "right_url": right_url,
        "download_unlocked": False,
    }


@app.post("/api/generate")
def generate_custom(req: GenerateRequest, request: Request):
    check_rate_limit(f"gen:{client_ip(request)}", 10)
    text = req.text.strip()
    if len(text) < 3:
        raise HTTPException(400, "Enter at least 3 characters")
    if len(text) > MAX_GEN_CHARS:
        raise HTTPException(400, f"Text must be {MAX_GEN_CHARS} characters or fewer")
    if not has_spoken_words(text):
        raise HTTPException(400, "Add spoken words along with any emotion or sound tags.")

    v = find_voice(req.language, req.voice)
    if not v:
        raise HTTPException(400, "Unknown voice for this language")
    eligible_challengers = [m for m in CHALLENGER_MODELS if _model_supports_language(m, req.language)]
    if not eligible_challengers:
        eligible_challengers = [m for m in ("bulbul:v4-flash", "bulbul:v3", "bulbul:v4-pro") if m != ANCHOR_MODEL and v.get(m)]
    challenger = random.choice(eligible_challengers or CHALLENGER_MODELS)
    pair = [ANCHOR_MODEL, challenger]

    el_key = get_elevenlabs_api_key()
    need_sarvam = any(not is_elevenlabs_model(m) for m in pair)
    need_el = any(is_elevenlabs_model(m) for m in pair)

    sarvam = get_sarvam_client() if need_sarvam else None
    if need_sarvam and sarvam is None:
        raise HTTPException(503, "Live generation is not enabled on this server")
    if need_el and not el_key:
        raise HTTPException(503, "ElevenLabs API key is not configured on this server")

    for m in pair:
        if not is_elevenlabs_model(m) and not v.get(m):
            raise HTTPException(503, f"Speaker not configured for {m} on voice {req.voice}")

    since = (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat()
    user_jobs = (
        db.table("custom_jobs")
        .select("id")
        .eq("tester_id", str(req.tester_id))
        .gte("created_at", since)
        .execute()
        .data
    )
    if len(user_jobs) >= USER_DAILY_GEN_LIMIT:
        raise HTTPException(
            429,
            f"Daily limit reached ({USER_DAILY_GEN_LIMIT} custom pairs/day). You can still rate benchmark prompts!",
        )

    global_jobs = (
        db.table("custom_jobs")
        .select("id")
        .gte("created_at", since)
        .execute()
        .data
    )
    if len(global_jobs) >= GLOBAL_DAILY_GEN_LIMIT:
        raise HTTPException(
            429,
            "Global daily generation cap reached. Please try the pre-generated benchmark lab!",
        )

    left, right = _shuffle_pair(pair)
    synth_opts = {
        "pace": req.pace,
        "pitch": req.pitch,
        "loudness": req.loudness,
        "temperature": req.temperature,
        "sample_rate": req.sample_rate,
        "enable_preprocessing": req.enable_preprocessing,
    }
    gender = v.get("gender", "female")

    def _run_model(model_id: str, sv_client) -> tuple[bytes, str, str]:
        if is_elevenlabs_model(model_id):
            data = _synth_elevenlabs(
                el_key,
                text,
                req.language,
                model_id,
                gender,
                pace=req.pace,
                temperature=req.temperature,
            )
            return data, "mp3", "audio/mpeg"
        data = _synth_tts(
            sv_client, text, req.language, model_id, v[model_id], gender=gender, **synth_opts
        )
        return data, "wav", "audio/wav"

    def _run_with_fallback(model_id: str, other_model: str) -> tuple[str, bytes, str, str]:
        try:
            data, ext, ct = _run_model(model_id, sarvam)
            return model_id, data, ext, ct
        except Exception as err:
            if is_elevenlabs_model(model_id) and _is_elevenlabs_fallbackable_error(err):
                sv_client = sarvam or get_sarvam_client()
                if sv_client is not None:
                    for fb_model in ("bulbul:v4-flash", "bulbul:v3", "bulbul:v4-pro"):
                        if fb_model == other_model or not v.get(fb_model):
                            continue
                        try:
                            logger.warning(
                                "ElevenLabs %s unavailable (%s); falling back to %s",
                                model_id,
                                str(err)[:160],
                                fb_model,
                            )
                            data, ext, ct = _run_model(fb_model, sv_client)
                            return fb_model, data, ext, ct
                        except Exception as fb_err:
                            logger.warning("Fallback %s also failed: %s", fb_model, str(fb_err)[:160])
            raise

    try:
        left, left_audio, left_ext, left_ct = _run_with_fallback(left, right)
        right, right_audio, right_ext, right_ct = _run_with_fallback(right, left)
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    except Exception as e:
        raise HTTPException(502, f"Voice synthesis failed: {e}") from e

    # Random UUID filenames keep model identity hidden before submit
    left_name = f"{uuid.uuid4()}.{left_ext}"
    right_name = f"{uuid.uuid4()}.{right_ext}"
    db.storage.from_("audio").upload(left_name, left_audio, {"content-type": left_ct})
    db.storage.from_("audio").upload(right_name, right_audio, {"content-type": right_ct})
    left_url = db.storage.from_("audio").get_public_url(left_name)
    right_url = db.storage.from_("audio").get_public_url(right_name)

    row = (
        db.table("comparisons")
        .insert(
            {
                "tester_id": str(req.tester_id),
                "prompt_id": None,
                "voice": req.voice,
                "language": req.language,
                "category": req.category,
                "custom_text": text,
                "left_model": left,
                "right_model": right,
                "left_url": left_url,
                "right_url": right_url,
            }
        )
        .execute()
        .data[0]
    )

    db.table("custom_jobs").insert(
        {
            "tester_id": str(req.tester_id),
            "comparison_id": row["id"],
            "language": req.language,
            "voice": req.voice,
            "char_count": len(text),
        }
    ).execute()

    return {
        "done": False,
        "comparison_id": row["id"],
        "prompt": {"id": None, "language": req.language, "category": req.category, "text": text},
        "left_url": left_url,
        "right_url": right_url,
        "download_unlocked": False,
        "remaining_today": max(0, USER_DAILY_GEN_LIMIT - len(user_jobs) - 1),
        "user_daily_limit": USER_DAILY_GEN_LIMIT,
    }


@app.post("/api/submit")
def submit(s: Submit, request: Request):
    check_rate_limit(f"submit:{client_ip(request)}", 30)
    found = (
        db.table("comparisons")
        .select("*")
        .eq("id", str(s.comparison_id))
        .eq("tester_id", str(s.tester_id))
        .execute()
        .data
    )
    if not found:
        raise HTTPException(404, "Comparison not found")
    c = found[0]
    l, r = c["left_model"], c["right_model"]
    saved = (
        db.table("comparisons")
        .update(
            {
                "preferred": {"left": l, "right": r, "none": "none"}[s.preferred],
                "ratings": {
                    l: {k: getattr(s.left, k) for k in METRICS},
                    r: {k: getattr(s.right, k) for k in METRICS},
                },
                "tags": {l: s.left_tags, r: s.right_tags},
                "note": s.note,
                "submitted_at": datetime.now(timezone.utc).isoformat(),
            }
        )
        .eq("id", c["id"])
        .is_("submitted_at", "null")
        .execute()
        .data
    )
    if not saved:
        raise HTTPException(409, "Already submitted")

    # Award credits once per comparison (50% value flywheel ledger)
    credits_awarded = CREDITS_PER_EVAL
    try:
        db.table("credit_ledger").insert(
            {
                "tester_id": str(s.tester_id),
                "delta": credits_awarded,
                "reason": "blind_evaluation",
                "comparison_id": str(c["id"]),
            }
        ).execute()
    except Exception:
        credits_awarded = 0

    balance, _ = wallet_balance(str(s.tester_id))
    left_dl_ok = is_download_allowed(l)
    right_dl_ok = is_download_allowed(r)
    left_fmt = "mp3" if is_elevenlabs_model(l) else "wav"
    right_fmt = "mp3" if is_elevenlabs_model(r) else "wav"

    return {
        "left_model": l,
        "right_model": r,
        "left_provider": "elevenlabs" if is_elevenlabs_model(l) else "sarvam",
        "right_provider": "elevenlabs" if is_elevenlabs_model(r) else "sarvam",
        "left_format": left_fmt,
        "right_format": right_fmt,
        "download_unlocked": left_dl_ok or right_dl_ok,
        "left_download_allowed": left_dl_ok,
        "right_download_allowed": right_dl_ok,
        "left_download_url": (
            f"/api/download/{c['id']}/left?tester_id={s.tester_id}" if left_dl_ok else None
        ),
        "right_download_url": (
            f"/api/download/{c['id']}/right?tester_id={s.tester_id}" if right_dl_ok else None
        ),
        "credits_awarded": credits_awarded,
        "credit_balance": balance,
    }


@app.get("/api/download/{comparison_id}/{side}")
def download_clip(
    comparison_id: UUID,
    side: Literal["left", "right"],
    tester_id: UUID,
    request: Request,
):
    check_rate_limit(f"dl:{client_ip(request)}", 40)
    found = (
        db.table("comparisons")
        .select("*")
        .eq("id", str(comparison_id))
        .eq("tester_id", str(tester_id))
        .execute()
        .data
    )
    if not found:
        raise HTTPException(404, "Comparison not found")
    c = found[0]
    if not c.get("submitted_at"):
        raise HTTPException(403, "Complete and submit your evaluation first to unlock download")

    model = c["left_model"] if side == "left" else c["right_model"]
    if not is_download_allowed(model):
        raise HTTPException(403, f"Download is disabled for {model} under preview terms")

    url = c.get("left_url") if side == "left" else c["right_url"]
    if not url and c.get("prompt_id"):
        clip = (
            db.table("clips")
            .select("url")
            .eq("prompt_id", c["prompt_id"])
            .eq("model", model)
            .eq("voice", c["voice"])
            .execute()
            .data
        )
        if clip:
            url = clip[0]["url"]

    if not url or not url.startswith(SUPABASE_URL):
        raise HTTPException(404, "Audio file not found")

    resp = httpx.get(url, timeout=30.0)
    if resp.status_code != 200:
        raise HTTPException(502, "Failed to fetch audio file from storage")

    is_mp3 = url.lower().split("?", 1)[0].endswith(".mp3") or is_elevenlabs_model(model)
    ext = "mp3" if is_mp3 else "wav"
    media = "audio/mpeg" if is_mp3 else "audio/wav"
    filename = f"voxona-{side}.{ext}"
    return Response(
        content=resp.content,
        media_type=media,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/api/wallet")
def wallet(tester_id: UUID, request: Request):
    check_rate_limit(f"wallet:{client_ip(request)}", 40)
    balance, entries = wallet_balance(str(tester_id))
    return {
        "balance": balance,
        "credits_per_eval": CREDITS_PER_EVAL,
        "evaluations_completed": sum(1 for e in entries if e.get("reason") == "blind_evaluation"),
        "share_model": "50% of evaluation value returned as TTS credits",
        "history": entries[:20],
    }


def all_submitted_rows() -> list[dict]:
    raw = (
        db.table("comparisons")
        .select("*, prompts(language, category, text)")
        .not_.is_("submitted_at", "null")
        .order("submitted_at", desc=True)
        .limit(1000)
        .execute()
        .data
    )
    return [c for c in raw if c.get("left_model") != c.get("right_model")]


def rows(pair: tuple[str, str] | None = None) -> list[dict]:
    target = set(pair or MODELS)
    return [c for c in all_submitted_rows() if {c["left_model"], c["right_model"]} == target]


def stats(data: list[dict], pair: tuple[str, str] | None = None) -> dict:
    models_pair = list(pair or MODELS)
    n = len(data)
    out = {
        "count": n,
        "no_preference": sum(c["preferred"] == "none" for c in data) / n if n else 0,
        "models": {},
    }
    for m in models_pair:
        model_stats = {"win_rate": sum(c["preferred"] == m for c in data) / n if n else 0}
        for k in METRICS:
            vals = [
                c["ratings"][m][k]
                for c in data
                if m in c.get("ratings", {}) and k in c["ratings"][m]
            ]
            model_stats[k] = round(sum(vals) / len(vals), 2) if vals else 0
        out["models"][m] = model_stats
    return out


def group(data: list[dict], key: str, pair: tuple[str, str] | None = None) -> dict:
    names = {prompt_meta(c)[key] for c in data if prompt_meta(c)[key]}
    return {g: stats([c for c in data if prompt_meta(c)[key] == g], pair) for g in sorted(names)}


def model_a_losses(data: list[dict], a: str, b: str) -> list[dict]:
    """Return up to 3 anonymized real examples where MODEL_A lost to MODEL_B."""
    losses = [c for c in data if c.get("preferred") == b]
    losses.sort(
        key=lambda c: (
            (c.get("ratings", {}).get(b, {}).get("overall", 0))
            - (c.get("ratings", {}).get(a, {}).get("overall", 0)),
            len(c.get("tags", {}).get(a, [])),
        ),
        reverse=True,
    )
    out = []
    for c in losses[:3]:
        meta = prompt_meta(c)
        a_url = c.get("left_url") if c.get("left_model") == a else c.get("right_url")
        b_url = c.get("left_url") if c.get("left_model") == b else c.get("right_url")
        out.append(
            {
                "submitted_at": c["submitted_at"],
                "voice": c["voice"],
                "language": meta["language"],
                "category": meta["category"],
                "text": meta["text"],
                "winner": b,
                "loser": a,
                "loser_tags": c.get("tags", {}).get(a, []),
                "ratings": c.get("ratings", {}),
                "model_a_url": a_url,
                "model_b_url": b_url,
            }
        )
    return out


@app.get("/api/dashboard")
def dashboard(challenger: str | None = None, anchor: str | None = None):
    submitted = all_submitted_rows()
    default_anchor = ANCHOR_MODEL

    # Canonical pair key: keep configured anchor first if present, else stable sorted tuple
    pair_counts: Counter[tuple[str, str]] = Counter()
    for c in submitted:
        models_set = {c["left_model"], c["right_model"]}
        if len(models_set) != 2:
            continue
        if default_anchor in models_set:
            other = next(m for m in models_set if m != default_anchor)
            pair_counts[(default_anchor, other)] += 1
        elif "bulbul:v4-flash" in models_set:
            other = next(m for m in models_set if m != "bulbul:v4-flash")
            pair_counts[("bulbul:v4-flash", other)] += 1
        else:
            m1, m2 = sorted(models_set)
            pair_counts[(m1, m2)] += 1

    # Ordered list: configured anchor pairs first, then historical pairs with counts
    pair_order: list[tuple[str, str]] = []
    for ch in CHALLENGER_MODELS:
        if ch != default_anchor and (default_anchor, ch) not in pair_order:
            pair_order.append((default_anchor, ch))
    for pk, _ in pair_counts.most_common():
        if pk not in pair_order:
            pair_order.append(pk)

    pairs = [
        {
            "anchor": pa,
            "challenger": pb,
            "count": pair_counts.get((pa, pb), 0),
            "testers": len(
                {
                    c["tester_id"]
                    for c in submitted
                    if {c["left_model"], c["right_model"]} == {pa, pb}
                }
            ),
        }
        for pa, pb in pair_order
    ]

    # Build honest cross-matchup overview (each pair stays separate; leaderboard tracks each model's actual runs)
    all_testers = len({c["tester_id"] for c in submitted})
    matchups: list[dict] = []
    for pa, pb in pair_order:
        pdata = [c for c in submitted if {c["left_model"], c["right_model"]} == {pa, pb}]
        pn = len(pdata)
        pa_wins = sum(c["preferred"] == pa for c in pdata)
        pb_wins = sum(c["preferred"] == pb for c in pdata)
        ties = sum(c["preferred"] == "none" for c in pdata)
        pst = stats(pdata, (pa, pb))
        pa_ov = pst["models"][pa]["overall"]
        pb_ov = pst["models"][pb]["overall"]
        if pn == 0:
            m_winner = None
        elif pa_wins > pb_wins:
            m_winner = pa
        elif pb_wins > pa_wins:
            m_winner = pb
        elif pa_ov > pb_ov:
            m_winner = pa
        elif pb_ov > pa_ov:
            m_winner = pb
        else:
            m_winner = None
        matchups.append(
            {
                "anchor": pa,
                "challenger": pb,
                "involves_anchor": default_anchor in (pa, pb),
                "count": pn,
                "testers": len({c["tester_id"] for c in pdata}),
                "anchor_wins": pa_wins,
                "challenger_wins": pb_wins,
                "ties": ties,
                "anchor_win_rate": round(pa_wins / pn, 4) if pn else 0,
                "challenger_win_rate": round(pb_wins / pn, 4) if pn else 0,
                "tie_rate": round(ties / pn, 4) if pn else 0,
                "anchor_overall": pa_ov,
                "challenger_overall": pb_ov,
                "winner": m_winner,
            }
        )

    model_ids_seen = sorted(
        {m for c in submitted for m in (c["left_model"], c["right_model"]) if m}
    )
    models_leaderboard: list[dict] = []
    for m in model_ids_seen:
        mdata = [c for c in submitted if m in (c["left_model"], c["right_model"])]
        mn = len(mdata)
        wins = sum(c["preferred"] == m for c in mdata)
        ties = sum(c["preferred"] == "none" for c in mdata)
        losses = mn - wins - ties
        entry = {
            "model": m,
            "provider": "elevenlabs" if m.startswith("eleven_") else "sarvam",
            "comparisons": mn,
            "wins": wins,
            "ties": ties,
            "losses": losses,
            "win_rate": round(wins / mn, 4) if mn else 0,
        }
        for k in METRICS:
            vals = [
                c["ratings"][m][k]
                for c in mdata
                if m in c.get("ratings", {}) and k in c["ratings"][m]
            ]
            entry[k] = round(sum(vals) / len(vals), 2) if vals else 0
        models_leaderboard.append(entry)
    models_leaderboard.sort(
        key=lambda x: (x["win_rate"], x["overall"], x["comparisons"]),
        reverse=True,
    )

    anchor_comparisons = sum(
        1 for c in submitted if default_anchor in (c["left_model"], c["right_model"])
    )
    overview = {
        "anchor": default_anchor,
        "total_comparisons": len(submitted),
        "anchor_comparisons": anchor_comparisons,
        "total_testers": all_testers,
        "matchups": matchups,
        "models_leaderboard": models_leaderboard,
    }

    if anchor and challenger:
        matched = next(
            (pk for pk in pair_order if {pk[0], pk[1]} == {anchor, challenger}),
            None,
        )
        active_pair = matched if matched else (anchor, challenger)
    elif challenger:
        matched = next(
            (pk for pk in pair_order if pk[0] == default_anchor and pk[1] == challenger),
            None,
        ) or next((pk for pk in pair_order if pk[1] == challenger), None)
        active_pair = matched if matched else (default_anchor, challenger)
    elif pair_order:
        # Prefer the default anchor (bulbul:v4-pro) pair with the most real reviews;
        # otherwise pick whichever pair has the most real reviews so judges never land on an empty tab.
        anchor_with_data = [pk for pk in pair_order if pk[0] == default_anchor and pair_counts.get(pk, 0) > 0]
        if anchor_with_data:
            active_pair = max(anchor_with_data, key=lambda pk: pair_counts.get(pk, 0))
        else:
            any_with_data = [pk for pk in pair_order if pair_counts.get(pk, 0) > 0]
            active_pair = max(any_with_data, key=lambda pk: pair_counts.get(pk, 0)) if any_with_data else pair_order[0]
    else:
        active_pair = (default_anchor, MODELS[1])

    a, b = active_pair
    data = [c for c in submitted if {c["left_model"], c["right_model"]} == set(active_pair)]
    cats = group(data, "category", active_pair)
    gap = {k: v["models"][a]["win_rate"] - v["models"][b]["win_rate"] for k, v in cats.items()}
    total = stats(data, active_pair)
    winner = None
    insight = "No comparisons yet for this model pair."
    if data:
        a_wr, b_wr = total["models"][a]["win_rate"], total["models"][b]["win_rate"]
        a_ov, b_ov = total["models"][a]["overall"], total["models"][b]["overall"]
        quality_floor = 2.8
        if max(a_ov, b_ov) < quality_floor:
            winner = {
                "model": None,
                "runner_up": None,
                "win_rate": round(a_wr, 4),
                "runner_up_win_rate": round(b_wr, 4),
                "avg_overall": a_ov,
                "runner_up_overall": b_ov,
                "tied": False,
                "based_on": "both_low",
                "reason": (
                    f"Both models averaged below {quality_floor:.1f}/5 overall "
                    f"({a}: {a_ov:.2f}/5, {b}: {b_ov:.2f}/5), so no winner is crowned yet."
                ),
            }
        elif (a_wr > b_wr and b_ov > a_ov) or (b_wr > a_wr and a_ov > b_ov):
            pick_leader = a if a_wr > b_wr else b
            pick_wr = a_wr if a_wr > b_wr else b_wr
            star_leader = a if a_ov > b_ov else b
            star_ov = a_ov if a_ov > b_ov else b_ov
            other_ov = b_ov if a_ov > b_ov else a_ov
            winner = {
                "model": None,
                "runner_up": None,
                "win_rate": round(a_wr, 4),
                "runner_up_win_rate": round(b_wr, 4),
                "avg_overall": a_ov,
                "runner_up_overall": b_ov,
                "tied": False,
                "based_on": "split",
                "reason": (
                    f"{pick_leader} has more direct picks ({pick_wr:.0%}), while "
                    f"{star_leader} has the higher star average ({star_ov:.2f} vs {other_ov:.2f}/5)."
                ),
            }
        elif a_wr > b_wr:
            winner = {
                "model": a,
                "runner_up": b,
                "win_rate": round(a_wr, 4),
                "runner_up_win_rate": round(b_wr, 4),
                "avg_overall": a_ov,
                "runner_up_overall": b_ov,
                "tied": False,
                "based_on": "win_rate",
                "reason": f"{a} leads on direct picks ({a_wr:.0%} vs {b_wr:.0%}) with {a_ov:.2f}/5 overall.",
            }
        elif b_wr > a_wr:
            winner = {
                "model": b,
                "runner_up": a,
                "win_rate": round(b_wr, 4),
                "runner_up_win_rate": round(a_wr, 4),
                "avg_overall": b_ov,
                "runner_up_overall": a_ov,
                "tied": False,
                "based_on": "win_rate",
                "reason": f"{b} leads on direct picks ({b_wr:.0%} vs {a_wr:.0%}) with {b_ov:.2f}/5 overall.",
            }
        elif a_ov > b_ov:
            winner = {
                "model": a,
                "runner_up": b,
                "win_rate": round(a_wr, 4),
                "runner_up_win_rate": round(b_wr, 4),
                "avg_overall": a_ov,
                "runner_up_overall": b_ov,
                "tied": False,
                "based_on": "overall",
                "reason": f"Direct picks are tied ({a_wr:.0%} each); {a} leads on overall stars ({a_ov:.2f} vs {b_ov:.2f}/5).",
            }
        elif b_ov > a_ov:
            winner = {
                "model": b,
                "runner_up": a,
                "win_rate": round(b_wr, 4),
                "runner_up_win_rate": round(a_wr, 4),
                "avg_overall": b_ov,
                "runner_up_overall": a_ov,
                "tied": False,
                "based_on": "overall",
                "reason": f"Direct picks are tied ({b_wr:.0%} each); {b} leads on overall stars ({b_ov:.2f} vs {a_ov:.2f}/5).",
            }
        else:
            winner = {
                "model": None,
                "runner_up": None,
                "win_rate": round(a_wr, 4),
                "runner_up_win_rate": round(b_wr, 4),
                "avg_overall": a_ov,
                "runner_up_overall": b_ov,
                "tied": True,
                "based_on": "tie",
                "reason": f"{a} and {b} are completely tied ({a_wr:.0%} picks, {a_ov:.2f}/5 overall).",
            }
        if gap:
            best, worst = max(gap, key=gap.get), min(gap, key=gap.get)
            lead_text = (
                winner["reason"]
                if winner.get("reason")
                else f"{a} and {b} are tied ({a_wr:.0%} wins each, {a_ov:.2f}/5 overall)"
            )
            insight = (
                f"{lead_text} Across {len(data)} comparisons, "
                f"{a} vs {b} gap is highest on {best} ({gap[best]*100:+.0f} pts) "
                f"and lowest on {worst} ({gap[worst]*100:+.0f} pts)."
            )
    return {
        **total,
        "default_anchor": default_anchor,
        "total_comparisons": len(submitted),
        "total_testers": all_testers,
        "active_pair": {"anchor": a, "challenger": b},
        "pairs": pairs,
        "overview": overview,
        "testers": len({c["tester_id"] for c in data}),
        "winner": winner,
        "insight": insight,
        "preliminary": len(data) < 30,
        "languages": group(data, "language", active_pair),
        "categories": cats,
        "voices": {
            v: stats([c for c in data if c["voice"] == v], active_pair)
            for v in sorted({c["voice"] for c in data})
        },
        "failures": {m: dict(Counter(t for c in data for t in c.get("tags", {}).get(m, []))) for m in active_pair},
        "losses": model_a_losses(data, a, b),
        "recent": [
            {
                "submitted_at": c["submitted_at"],
                "voice": c["voice"],
                "preferred": c["preferred"],
                "ratings": c["ratings"],
                "tags": c["tags"],
                "prompt": prompt_meta(c),
            }
            for c in data[:20]
        ],
    }


@app.get("/api/bug-report")
def bug_report(challenger: str | None = None, anchor: str | None = None):
    """Anonymized Markdown summary of anchor-model losses (zero tester IDs or private notes)."""
    submitted = all_submitted_rows()
    a = anchor or ANCHOR_MODEL
    rows = []
    for c in submitted:
        models_set = {c["left_model"], c["right_model"]}
        if a not in models_set or len(models_set) != 2:
            continue
        other = next(m for m in models_set if m != a)
        if challenger and other != challenger:
            continue
        if c.get("preferred") != other:
            continue
        meta = prompt_meta(c)
        tags = c.get("tags", {}).get(a, [])
        rows.append(
            {
                "language": meta["language"],
                "category": meta["category"],
                "voice": c["voice"],
                "text": meta["text"],
                "winner": other,
                "loser": a,
                "tags": tags,
                "a_url": c.get("left_url") if c["left_model"] == a else c.get("right_url"),
                "b_url": c.get("left_url") if c["left_model"] == other else c.get("right_url"),
            }
        )

    lines = [
        f"# Voxona Beta Report — `{a}` losses",
        "",
        f"Total recorded losses: **{len(rows)}** (anonymized, real listener evaluations only)",
        "",
    ]
    if not rows:
        lines.append("No losses recorded yet for this selection.")
    for idx, r in enumerate(rows[:10], start=1):
        tag_str = ", ".join(f"`{t}`" for t in r["tags"]) if r["tags"] else "none"
        lines.extend(
            [
                f"## {idx}. {r['language'].upper()} · {r['category']} · {r['voice']}",
                f"- **Line:** {r['text']}",
                f"- **Preferred:** `{r['winner']}` over `{r['loser']}`",
                f"- **Tags:** {tag_str}",
                "",
            ]
        )
    return {"anchor": a, "count": len(rows), "markdown": "\n".join(lines).strip()}


def safe(v):  # stop spreadsheet formula injection
    return "'" + v if isinstance(v, str) and v.startswith(("=", "+", "-", "@")) else v


@app.get("/api/export", dependencies=[Depends(admin)])
def export():
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(
        [
            "time",
            "tester",
            "language",
            "category",
            "voice",
            "prompt",
            "preferred",
            "model",
            *METRICS,
            "tags",
            "note",
        ]
    )
    for c in all_submitted_rows():
        meta = prompt_meta(c)
        for m in (c["left_model"], c["right_model"]):
            rating = c.get("ratings", {}).get(m, {})
            w.writerow(
                [
                    safe(x)
                    for x in [
                        c["submitted_at"],
                        c["tester_id"],
                        meta["language"],
                        meta["category"],
                        c["voice"],
                        meta["text"],
                        c["preferred"],
                        m,
                        *[rating.get(k, "") for k in METRICS],
                        json.dumps(c.get("tags", {}).get(m, [])),
                        c.get("note", ""),
                    ]
                ]
            )
    return Response(
        buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=voxona.csv"},
    )
