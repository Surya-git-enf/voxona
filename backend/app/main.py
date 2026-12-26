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
import uuid
from collections import Counter, defaultdict, deque
from datetime import datetime, timedelta, timezone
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
    GLOBAL_DAILY_GEN_LIMIT,
    MAX_GEN_CHARS,
    MODELS,
    SCRIPT_MODEL,
    SUPABASE_URL,
    TTS_ENABLE_PREPROCESSING,
    TTS_LOUDNESS,
    TTS_PACE,
    TTS_PITCH,
    TTS_SAMPLE_RATE,
    TTS_TEMPERATURE,
    USER_DAILY_GEN_LIMIT,
    USES_PRO_TAGS,
    db,
    get_sarvam_client,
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

# Matches inline emotion tags (<happy>, <whisper>) and sound tags ([LAUGH], [SIGH])
_TAG_PATTERN = re.compile(r"<[a-zA-Z_ -]{1,24}>|\[[a-zA-Z_ -]{1,24}\]")


def prepare_text_for_model(text: str, model: str) -> str:
    """Keep emotion/sound tags for bulbul:v4-pro; strip them for v4-flash/v3 so they aren't read aloud."""
    if model == "bulbul:v4-pro":
        return text.strip()
    cleaned = _TAG_PATTERN.sub(" ", text)
    return re.sub(r"\s{2,}", " ", cleaned).strip()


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


class GenerateRequest(BaseModel):
    tester_id: UUID
    language: LanguageCode
    voice: str
    text: str = Field(min_length=3, max_length=500)
    pace: float | None = Field(default=None, ge=0.5, le=2.0)
    pitch: float | None = Field(default=None, ge=-0.5, le=0.5)
    loudness: float | None = Field(default=None, ge=0.1, le=2.5)
    temperature: float | None = Field(default=None, ge=0.01, le=1.0)
    sample_rate: SampleRate | None = None
    enable_preprocessing: bool | None = None


class ScriptRequest(BaseModel):
    language: LanguageCode
    mode: Literal["generate", "refine"]
    text: str = Field("", max_length=500)
    vibe: Literal["seasonal", "genz", "ad", "story", "funny"] = "seasonal"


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
    pace: float | None = None,
    pitch: float | None = None,
    loudness: float | None = None,
    temperature: float | None = None,
    sample_rate: int | None = None,
    enable_preprocessing: bool | None = None,
) -> bytes:
    prepared = prepare_text_for_model(text, model)
    kwargs = {
        "text": prepared or text,
        "language_code": f"{language}-IN",
        "model": model,
        "speaker": speaker,
        "speech_sample_rate": sample_rate if sample_rate is not None else TTS_SAMPLE_RATE,
        "pace": pace if pace is not None else TTS_PACE,
        "pitch": pitch if pitch is not None else TTS_PITCH,
        "loudness": loudness if loudness is not None else TTS_LOUDNESS,
    }
    if model == "bulbul:v4-pro":
        kwargs["request_options"] = {"timeout_in_seconds": 90}
    else:
        kwargs["enable_preprocessing"] = (
            enable_preprocessing if enable_preprocessing is not None else TTS_ENABLE_PREPROCESSING
        )
        kwargs["temperature"] = temperature if temperature is not None else TTS_TEMPERATURE
    r = sarvam.text_to_speech.convert(**kwargs)
    return base64.b64decode(r.audios[0])


@app.get("/health")
def health():
    return {"ok": True}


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
    }


@app.get("/api/languages")
def languages():
    return LANGUAGES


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


def _clean_script_output(raw: str, allow_tags: bool, max_chars: int = 420) -> str:
    text = raw.strip()
    if text.startswith("```"):
        text = re.sub(r"^```[a-zA-Z]*\s*|\s*```$", "", text).strip()
    if len(text) >= 2 and text[0] in ('"', "'", "“") and text[-1] in ('"', "'", "”"):
        text = text[1:-1].strip()
    if not allow_tags:
        text = _TAG_PATTERN.sub(" ", text)
    # Remove choppy ellipses / excessive punctuation that make Bulbul sound robotic
    text = text.replace("...", ",").replace("…", ",")
    text = re.sub(r"[!?]{2,}", "!", text)
    text = re.sub(r",\s*,+", ",", text)
    text = re.sub(r"\s+([,!?।.])", r"\1", text)
    text = re.sub(r"\s{2,}", " ", text).strip()
    if len(text) > max_chars:
        cut = text[:max_chars].rsplit(" ", 1)[0]
        text = (cut or text[:max_chars]).rstrip(",;:-— ") + "."
    return text


_VOXONA_ANGLES = [
    "generating two voices reading the same line side by side, rating the one that sounds human, and downloading the clean WAV free",
    "testing real Indian accents, names, numbers, and natural code-mixed English across eleven languages with zero sign-up",
    "helping creators and developers pick the most natural voice for reels, ads, and voice apps before downloading the audio",
    "comparing how naturally two voice models handle everyday speech, clear pauses, and pronunciation",
    "turning a single line of text into studio-clear Indian speech in seconds, picking your favorite take, and saving it free",
]


@app.post("/api/script")
def write_or_refine_script(req: ScriptRequest, request: Request):
    check_rate_limit(f"script:{client_ip(request)}", 20)
    lang_name = LANGUAGE_NAMES[req.language]
    raw_text = req.text.strip()

    if req.mode == "refine" and len(raw_text) < 2:
        raise HTTPException(400, "Enter some text first to refine it.")

    tag_rule = (
        "You may include at most 1–2 subtle Bulbul v4 Pro tags like <happy> or <warm> if natural."
        if USES_PRO_TAGS
        else (
            "Do NOT include ANY bracket tags, angle tags, emojis, ALL-CAPS words, '...', '—', or '?!'. "
            "Use ONLY clean natural punctuation: commas for short breaths and periods (or । for Hindi/Marathi/Bengali/Punjabi/Odia) "
            "between short sentences. That makes text-to-speech sound warm and human instead of choppy or robotic."
        )
    )

    if req.mode == "generate":
        angle = random.choice(_VOXONA_ANGLES)
        system_msg = (
            f"You write ultra-clean, natural spoken voice-over lines about Voxona, an AI voice lab with Sarvam AI. "
            f"Language: {lang_name}. Write Indic words strictly in native {lang_name} script (keep English words like Voxona, audio, download, voice in Latin letters only where natural). "
            f"STRICT LENGTH: 1 to 2 short sentences that take 8 to 15 seconds to speak aloud (roughly 95 to 165 characters). "
            f"Tone: warm, calm, clear, confident, and human — like a real studio narrator or friendly creator. NO slang spam, NO holidays/Christmas/New Year, NO exaggerated hype. "
            f"{tag_rule} "
            f"Return ONLY the spoken line with zero quotes, labels, or explanations."
        )
        user_msg = f"Write one crisp 12-second {lang_name} voice line about Voxona focusing on: {angle}."
        temp = 0.7
        out_cap = 280
    else:
        system_msg = (
            f"You are a voice-over prompt editor preparing {lang_name} text for Sarvam Bulbul text-to-speech so it sounds warm, natural, and human — never robotic. "
            f"Keep the user's exact meaning and language (native {lang_name} script for Indic words, Latin script for English words). "
            f"Fix run-on sentences, remove robotic filler, strip any bracket/angle cues or emojis, replace choppy '...' or '!!!' with clean commas and short sentences, and keep it concise (ideally under 15 seconds spoken). "
            f"{tag_rule} "
            f"Return ONLY the refined spoken text with zero quotes or explanations."
        )
        user_msg = f"Refine this text so it sounds like a real human speaking:\n{raw_text}"
        temp = 0.45
        out_cap = 420

    sarvam = get_sarvam_client()
    if sarvam is None:
        if req.mode == "generate":
            fallback = _clean_script_output(
                VOXONA_FALLBACKS.get(req.language, VOXONA_FALLBACKS["en"]),
                allow_tags=USES_PRO_TAGS,
                max_chars=out_cap,
            )
            return {"text": fallback, "model": "curated", "mode": req.mode, "tags_used": USES_PRO_TAGS}
        raise HTTPException(503, "Script refiner is not configured on this server.")

    try:
        resp = sarvam.chat.completions_v2(
            model=SCRIPT_MODEL,
            messages=[
                {"role": "system", "content": system_msg},
                {"role": "user", "content": user_msg},
            ],
            temperature=temp,
            max_tokens=160 if req.mode == "generate" else 220,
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
    except Exception as e:
        if req.mode == "generate":
            fallback = _clean_script_output(
                VOXONA_FALLBACKS.get(req.language, VOXONA_FALLBACKS["en"]),
                allow_tags=USES_PRO_TAGS,
                max_chars=out_cap,
            )
            return {"text": fallback, "model": "curated-fallback", "mode": req.mode, "tags_used": USES_PRO_TAGS}
        raise HTTPException(502, f"Could not refine script right now: {e}") from e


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

    v = find_voice(req.language, req.voice)
    if not v:
        raise HTTPException(400, "Unknown voice for this language")
    challenger = random.choice(CHALLENGER_MODELS)
    pair = [ANCHOR_MODEL, challenger]
    for m in pair:
        if not v.get(m):
            raise HTTPException(503, f"Speaker not configured for {m} on voice {req.voice}")

    sarvam = get_sarvam_client()
    if sarvam is None:
        raise HTTPException(503, "Live generation is not enabled on this server")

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

    left, right = random.sample(pair, 2)
    synth_opts = {
        "pace": req.pace,
        "pitch": req.pitch,
        "loudness": req.loudness,
        "temperature": req.temperature,
        "sample_rate": req.sample_rate,
        "enable_preprocessing": req.enable_preprocessing,
    }
    try:
        left_audio = _synth_tts(sarvam, text, req.language, left, v[left], **synth_opts)
        right_audio = _synth_tts(sarvam, text, req.language, right, v[right], **synth_opts)
    except Exception as e:
        raise HTTPException(502, f"Voice synthesis failed: {e}") from e

    # Random UUID filenames keep model identity hidden before submit
    left_name = f"{uuid.uuid4()}.wav"
    right_name = f"{uuid.uuid4()}.wav"
    db.storage.from_("audio").upload(left_name, left_audio, {"content-type": "audio/wav"})
    db.storage.from_("audio").upload(right_name, right_audio, {"content-type": "audio/wav"})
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
                "category": "custom",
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
        "prompt": {"id": None, "language": req.language, "category": "custom", "text": text},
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

    return {
        "left_model": l,
        "right_model": r,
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

    url = c.get("left_url") if side == "left" else c.get("right_url")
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

    filename = f"voxona-{side}.wav"
    return Response(
        content=resp.content,
        media_type="audio/wav",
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


def rows() -> list[dict]:
    data = (
        db.table("comparisons")
        .select("*, prompts(language, category, text)")
        .not_.is_("submitted_at", "null")
        .order("submitted_at", desc=True)
        .limit(1000)
        .execute()
        .data
    )
    return [c for c in data if {c["left_model"], c["right_model"]} == set(MODELS)]


def stats(data: list[dict]) -> dict:
    n = len(data)
    out = {
        "count": n,
        "no_preference": sum(c["preferred"] == "none" for c in data) / n if n else 0,
        "models": {},
    }
    for m in MODELS:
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


def group(data: list[dict], key: str) -> dict:
    names = {prompt_meta(c)[key] for c in data if prompt_meta(c)[key]}
    return {g: stats([c for c in data if prompt_meta(c)[key] == g]) for g in sorted(names)}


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
def dashboard():
    data = rows()
    a, b = MODELS
    cats = group(data, "category")
    gap = {k: v["models"][a]["win_rate"] - v["models"][b]["win_rate"] for k, v in cats.items()}
    total = stats(data)
    winner = None
    insight = "No comparisons yet."
    if data:
        a_wr, b_wr = total["models"][a]["win_rate"], total["models"][b]["win_rate"]
        a_ov, b_ov = total["models"][a]["overall"], total["models"][b]["overall"]
        if a_wr > b_wr:
            winner = {
                "model": a,
                "runner_up": b,
                "win_rate": round(a_wr, 4),
                "runner_up_win_rate": round(b_wr, 4),
                "avg_overall": a_ov,
                "runner_up_overall": b_ov,
                "tied": False,
                "based_on": "win_rate",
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
            }
        if gap:
            best, worst = max(gap, key=gap.get), min(gap, key=gap.get)
            lead_text = (
                f"{winner['model']} leads ({winner['win_rate']:.0%} wins, {winner['avg_overall']:.2f}/5 overall)"
                if not winner["tied"]
                else f"{a} and {b} are tied ({a_wr:.0%} wins each, {a_ov:.2f}/5 overall)"
            )
            insight = (
                f"{lead_text} across {len(data)} comparisons. "
                f"{a} vs {b} gap is highest on {best} ({gap[best]*100:+.0f} pts) "
                f"and lowest on {worst} ({gap[worst]*100:+.0f} pts)."
            )
    return {
        **total,
        "testers": len({c["tester_id"] for c in data}),
        "winner": winner,
        "insight": insight,
        "preliminary": len(data) < 30,
        "languages": group(data, "language"),
        "categories": cats,
        "voices": {
            v: stats([c for c in data if c["voice"] == v])
            for v in sorted({c["voice"] for c in data})
        },
        "failures": {m: dict(Counter(t for c in data for t in c.get("tags", {}).get(m, []))) for m in MODELS},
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
    for c in rows():
        meta = prompt_meta(c)
        for m in MODELS:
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
        headers={"Content-Disposition": "attachment; filename=voxora.csv"},
    )
