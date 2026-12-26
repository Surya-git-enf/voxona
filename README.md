# Voxona

**An AI voice lab** for blind A/B listening and downloadable speech across **all 11 Sarvam Bulbul languages** (`Hindi`, `Telugu`, `Tamil`, `Kannada`, `Malayalam`, `Bengali`, `Gujarati`, `Marathi`, `Punjabi`, `Odia`, `English (India)`).

Built for the **Sarvam AI Year-End Hackathon (Beta Testers Track)** — answering one question with real listener data: **which voice model actually sounds more human, and where does it still fail?**

- **Live app:** https://voxona-five.vercel.app/
- **API:** https://voxona.onrender.com (`/health`, `/docs`)

---

## Sarvam AI Products Used (3)

1. **Bulbul TTS** (`bulbul:v4-flash`, `bulbul:v3`, and ready for `bulbul:v4-pro` early access) — 48 kHz studio speech, number/English normalization, 42 SDK-verified personas (126 mappings across all 11 languages), plus user-tunable **speed (pace)**, **pitch**, **loudness**, **expressiveness (temperature)**, and **sample rate**.
2. **Sarvam 105B Conversations** (`sarvam-105b-conversations`) — powers `POST /api/script` to write crisp (≤15 s) Voxona sample scripts and refine user prompts with clean natural punctuation (no choppy ellipses or unsupported tags).
3. **Mayura Translate** (`mayura:v1`) — powers `POST /api/translate` with `mode="modern-colloquial"`, `output_script="spoken-form-in-native"`, auto-detection, and speaker gender agreement so users can type in English (or any language) and translate straight into natural spoken Indian script.

*Optional cross-provider challenger:* when `ELEVENLABS_API_KEY` is configured, Voxona pairs constant **`bulbul:v4-flash`** randomly against **`bulbul:v3`**, **`eleven_v3`**, and **`eleven_flash_v2_5`** while keeping every model pair **strictly separated** on `/dashboard`.

---

## User Flow (`Generate · Choose · Download`)

| Route | Screen | What happens |
| --- | --- | --- |
| `/` | Home | Centered blur-to-sharp `Voxona` intro splash → overview → `Generate free` |
| `/generate` | Studio | Single-page picker: **11 languages**, **Female/Male voices**, **Prompt script** (`Try sample` / `Refine text` / `Translate` / `New`), collapsible **Voice settings**, consent & `Generate` |
| `/evaluate` | Blind A/B | Random A/B order, random UUID audio URLs, no autoplay, hidden labels, preference pick + **5 mandatory un-defaulted star ratings** (`quality`, `language`, `slang`, `pronunciation`, `overall`) + optional failure tags & private note |
| `/reveal` | Reveal | Pure-white falling snow + **interactive wipe-to-reveal snow** covering both model names, evaluation-gated **WAV / MP3 download** (`403` before submit), and `+50` illustrative wallet credits |
| `/dashboard` | Results | `Voxona × Sarvam AI` lockup, **model pair switcher tabs**, **leading model card**, `preliminary` warning below 30 comparisons, Recharts dimension/category charts, language/voice splits, failure tags, up to **3 anonymized losses**, and `Generate free` CTA |

---

## Architecture

```mermaid
flowchart LR
    U["User (Mobile / Desktop)"]
    FE["Next.js App Router (Vercel)\n/ · /generate · /evaluate · /reveal · /dashboard"]
    API["FastAPI Backend (Render)"]
    TTS["Sarvam Bulbul TTS\n(v4-flash vs v3 / v4-pro)"]
    LLM["Sarvam 105B Conversations\n(/api/script)"]
    TR["Sarvam Mayura v1\n(/api/translate)"]
    EL["Optional ElevenLabs\n(eleven_v3 / eleven_flash_v2_5)"]
    DB["Supabase\n(Postgres + public audio bucket)"]
    GEN["scripts/generate.py\n(Offline benchmark clips)"]

    U --> FE --> API
    API --> DB
    API -->|"POST /api/generate"| TTS
    API -.->|"if ELEVENLABS_API_KEY set"| EL
    API -->|"POST /api/script"| LLM
    API -->|"POST /api/translate"| TR
    GEN --> TTS
    GEN --> DB
```

---

## API Endpoints

- `GET /health` — Health check
- `GET /api/config` — Public defaults (`max_chars`, `user_daily_limit`, `sample_rates`, TTS defaults; never exposes secrets or hidden model IDs)
- `GET /api/languages` — All 11 supported languages
- `GET /api/voices?language=<code>` — Expressive Female/Male voice options with style & emotion labels
- `POST /api/script` — Write or refine a natural ≤15 s script with `sarvam-105b-conversations`
- `POST /api/translate` — Colloquial speech-ready translation with `mayura:v1` (`source_language="auto"`, voice gender agreement)
- `POST /api/profile` — Save optional display name, experience level, and consent
- `GET /api/next?tester_id=<uuid>&language=<code>&voice=<id>` — Next pre-generated benchmark pair (random A/B order)
- `POST /api/generate` — Synthesize custom pair (`bulbul:v4-flash` vs random challenger, identical voice controls applied to both)
- `POST /api/submit` — Save 5-star evaluation, reveal models, unlock download & credit ledger entry
- `GET /api/download/{comparison_id}/{left|right}?tester_id=<uuid>` — Evaluation-gated `.wav` / `.mp3` download (`403` before submit)
- `GET /api/wallet?tester_id=<uuid>` — Credit balance & history
- `GET /api/dashboard?challenger=<model>` — Public anonymized pair-scoped stats, `winner`, `pairs`, failure tags & up to 3 `MODEL_A` losses (no `tester_id` or `note`)
- `GET /api/export` — Full CSV export across all pairs (`X-Admin-Key` header required)

---

## Local Setup & Testing

### 1. Supabase SQL (run in order in SQL Editor)
1. `backend/schema.sql`
2. `backend/002_voices.sql`
3. `backend/003_eval_download_credits.sql`

### 2. Backend (FastAPI)
```bash
cd backend
cp .env.example .env   # add your keys (never commit .env)
pip install -r requirements.txt
uvicorn app.main:app --reload
pytest -v tests/test_api.py
```

Optional benchmark pre-generation (uses `bulbul:v4-flash` + `bulbul:v3` at 48 kHz with preprocessing):
```bash
cd backend
python -m scripts.generate --one-voice
python -m scripts.generate --langs hi,te
```

### 3. Frontend (Next.js App Router)
```bash
cd frontend
cp .env.example .env.local   # NEXT_PUBLIC_API_URL=https://voxona.onrender.com
npm install
npm run dev
npm run build
```

---

## Environment Variables (`backend/.env` / Render)

| Variable | Required | Default / Notes |
| --- | --- | --- |
| `SARVAM_API_KEY` | Yes (live features) | Sarvam Indus API key (Bulbul, 105B, Mayura) |
| `SUPABASE_URL` | Yes | Supabase project URL |
| `SUPABASE_SERVICE_KEY` | Yes | Supabase `service_role` / secret key (never exposed to browser) |
| `ALLOWED_ORIGINS` | Yes | Comma-separated origins, no trailing slash |
| `ADMIN_KEY` | For `/api/export` | Secret matched via `X-Admin-Key` |
| `MODEL_A` | No | `bulbul:v4-pro` (anchor — included in every comparison) |
| `MODEL_B` | No | `bulbul:v4-flash` (default challenger alongside `bulbul:v3`) |
| `CHALLENGER_MODELS` | No | Optional comma-separated challenger pool (e.g. `bulbul:v3,bulbul:v4-pro`) |
| `ELEVENLABS_API_KEY` | No | Optional; enables `eleven_v3` & `eleven_flash_v2_5` as random challengers |
| `ELEVENLABS_MODELS` | No | `eleven_v3,eleven_flash_v2_5` |
| `ELEVENLABS_VOICE_FEMALE` / `ELEVENLABS_VOICE_MALE` | No | Optional voice ID overrides (otherwise auto-fetched from `GET /v1/voices`) |
| `SCRIPT_MODEL` | No | `sarvam-105b-conversations` |
| `TRANSLATE_MODEL` | No | `mayura:v1` |
| `TTS_SAMPLE_RATE` | No | `48000` (REST supports 8–48 kHz) |
| `TTS_ENABLE_PREPROCESSING` | No | `true` |
| `TTS_TEMPERATURE` | No | `0.65` |
| `TTS_PACE` / `TTS_PITCH` / `TTS_LOUDNESS` | No | `1.0` / `0.0` / `1.0` |
| `MAX_GEN_CHARS` | No | `500` (matches `bulbul:v4-pro` limit) |
| `USER_DAILY_GEN_LIMIT` | No | `10` pairs/user/24h |
| `GLOBAL_DAILY_GEN_LIMIT` | No | `200` pairs/24h |
| `CREDITS_PER_EVAL` | No | `50` (illustrative credit ledger) |
| `ALLOW_DOWNLOAD_MODELS` | No | Optional comma-separated download allowlist |

---

## Deployment

- **Render (Backend):** Root Directory `backend`, Build `pip install -r requirements.txt`, Start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, Health `/health`. *(Works on Free tier; expect ~30–50 s cold start after 15 min idle.)*
- **Vercel (Frontend):** Root Directory `frontend`, Framework Next.js, Env `NEXT_PUBLIC_API_URL=https://voxona.onrender.com`.

## Switching to `bulbul:v4-pro` (Beta Testers Access)

`bulbul:v4-pro` is now wired in directly against the official preview docs:
1. **SDK pinned:** `sarvamai==0.1.54a1` in `backend/requirements.txt` with `timeout=90` (Pro can take `>60s`).
2. **Default challenger pool:** `bulbul:v4-flash` vs `bulbul:v4-pro` and `bulbul:v3` (override via `CHALLENGER_MODELS` or `MODEL_B`).
3. **Strict 12 official tags:** only English `<happy>`, `<sad>`, `<angry>`, `<fear>`, `<confused>`, `<lust>`, `<whisper>`, `<shout>` (optional closing `</sad>`) and `[LAUGH]`, `[CRY]`, `[SIGH]`, `[COUGH]` (never closed) are passed to Pro; all other tags are stripped so they are never read aloud. Non-Pro models strip all tags automatically.
4. **Pro-safe voices + fallback:** `backend/voices.json` maps all 126 speaker slots to SDK-verified IDs (and retries once with `aparna_en_companion` / `shubh_en_narration_gentle` if Pro rejects a Flash-only speaker with `400`).
5. **Diagnostics:** logs `request_id` and `warnings` returned by Pro, and surfaces `422` cleanly if Pro is not yet enabled on the API key.
6. If beta terms restrict public downloads of `v4-pro`, set `ALLOW_DOWNLOAD_MODELS=bulbul:v4-flash,bulbul:v3`.

## Privacy, Integrity & Licensing

- **Zero model bias before submit:** audio URLs use random UUID filenames, A/B order is shuffled, and labels stay hidden until evaluation submit.
- **No fabricated stats:** dashboard shows real comparisons only, flags `< 30` comparisons as *preliminary*, and never mixes different model pairs.
- **ElevenLabs free tier:** clips from ElevenLabs free plan are for personal/non-commercial evaluation with attribution required.
- **Anonymized public API:** `/api/dashboard` omits `tester_id` and private `note`; `/api/export` requires `X-Admin-Key`.

## What We Found (Live Findings — Update Before Submission)

- **Why earlier TTS sounded robotic:** omitting `enable_preprocessing` (default `False`), omitting `speech_sample_rate` (default `22050 Hz` vs `48000 Hz`), using choppy ellipses/ALL-CAPS, and picking over-dramatic personas. Switching to `48 kHz` + preprocessing + clean punctuation + conversational personas significantly improved naturalness.
- **Audio dataset:** *53 curated prompts (including 11 crisp ≤15 s Voxona prompts across all 11 languages), 42 verified voices (126 model mappings).*
- **Current dashboard snapshot:** check https://voxona-five.vercel.app/dashboard for live win rates, failure tags, and worst-case losses.
