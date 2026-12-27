# Voxona

**An AI voice lab** for blind A/B listening and downloadable speech across **all 11 Sarvam Bulbul languages** (`Hindi`, `Telugu`, `Tamil`, `Kannada`, `Malayalam`, `Bengali`, `Gujarati`, `Marathi`, `Punjabi`, `Odia`, `English (India)`).

Built for the **Sarvam AI Year-End Hackathon (Beta Testers Track)** — answering one question with real listener data: **where does `bulbul:v4-pro` actually sound more human, and where does it still fail?**

- **Live app:** https://voxona-five.vercel.app/
- **API:** https://voxona.onrender.com (`/health`, `/api/health/providers`, `/docs`)
- **Demo video (< 2 min):** *Add Loom / YouTube link here before final submission*

---

## Sarvam AI Products Used (3 — Live in Production)

1. **Bulbul TTS — `bulbul:v4-pro` live (`sarvamai==0.1.54a1`)**, **`bulbul:v4-flash`**, and **`bulbul:v3`** — `bulbul:v4-pro` is the **anchor in every new comparison** (`timeout=90`, exact 12 official English emotion/sound tags, `request_id` & `warnings` logging, automatic `400` speaker fallback). 48 kHz studio speech, number/English normalization, 42 SDK-verified personas (126 mappings across all 11 languages), plus user-tunable **speed (pace)**, **pitch**, **loudness**, **expressiveness (temperature)**, and **sample rate**.
2. **Sarvam 105B Conversations** (`sarvam-105b-conversations`) — powers `POST /api/script` to write crisp (≤15 s) Voxona scripts and refine user prompts with **mood-matched Bulbul v4 Pro tags** (preserving valid English tags, stripping invalid cues, fixing missing spacing).
3. **Mayura Translate** (`mayura:v1`) — powers `POST /api/translate` with **tag-preserving chunk translation** (`mode="modern-colloquial"`, `output_script="spoken-form-in-native"`, auto-detection, speaker gender agreement). Splits English Pro tags out before translation so `<happy>` and `[LAUGH]` are **never** mangled by the translator.

*Optional cross-provider challenger:* when `ELEVENLABS_API_KEY` is configured, Voxona pairs constant **`bulbul:v4-pro`** randomly against **`bulbul:v4-flash`**, **`bulbul:v3`**, **`eleven_v3`** (with automatic `<angle>` → `[bracket]` tag translation + discrete Natural stability), and **`eleven_flash_v2_5`** while keeping every model pair **strictly separated** on `/dashboard`.

---

## User Flow (`Generate · Choose · Download`)

| Route | Screen | What happens |
| --- | --- | --- |
| `/` | Home | 14-pill `V` rising splash → rotating outlined `VOXONA` wordmark (8 textures at `1.1×`) → scroll letter-rise steps → scroll-zoom `Generate free` |
| `/generate` | Studio | Single-page picker: **11 languages**, **Female/Male voices**, **Prompt script** (`Try sample` / `Refine text` / `Translate` / `New`), **1-tap 12 Pro tag chips**, collapsible **Voice settings**, consent & `Generate` |
| `/evaluate` | Blind A/B | **CSPRNG 50/50** A/B order (`secrets.SystemRandom`), random UUID audio URLs, no autoplay, hidden labels, preference pick + **5 mandatory un-defaulted star ratings** (`quality`, `language`, `slang`, `pronunciation`, `overall`) + optional failure tags & private note |
| `/reveal` | Reveal | Pure-white falling snow + **interactive wipe-to-reveal snow** covering both model names, evaluation-gated **WAV / MP3 download** (`403` before submit), **1-tap Share result** button, and `+50` illustrative wallet credits |
| `/dashboard` | Results | `V × Sarvam` logo lockup, **smart default pair tab** (opens the highest-count `bulbul:v4-pro` pair instead of an empty tab), separate pair switcher tabs, **leading model card**, `preliminary` warning below 30 comparisons, Recharts dimension/category charts, language/voice splits, failure tags, up to **3 anonymized losses**, and `Generate free` CTA |

---

## Architecture

```mermaid
flowchart LR
    U["User (Mobile / Desktop)"]
    FE["Next.js App Router (Vercel)\n/ · /generate · /evaluate · /reveal · /dashboard"]
    API["FastAPI Backend (Render)\nsarvamai==0.1.54a1"]
    PRO["Sarvam Bulbul v4 Pro (Anchor)\n12 official tags · 90s timeout"]
    TTS["Sarvam Bulbul v4 Flash / v3\n(48 kHz · preprocessing)"]
    LLM["Sarvam 105B Conversations\n(/api/script — mood-matched)"]
    TR["Sarvam Mayura v1\n(/api/translate — tag-preserving)"]
    EL["Optional ElevenLabs\n(eleven_v3 / eleven_flash_v2_5)"]
    DB["Supabase\n(Postgres + public audio bucket)"]
    GEN["scripts/generate.py\n(Offline benchmark clips)"]

    U --> FE --> API
    API --> DB
    API -->|"Every comparison"| PRO
    API -->|"Random challenger"| TTS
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

## `bulbul:v4-pro` Integration (Live Anchor)

`bulbul:v4-pro` is live in production and set as the **anchor in every new comparison**:
1. **SDK pinned:** `sarvamai==0.1.54a1` in `backend/requirements.txt` with `timeout=90` (Pro can take `>60s`).
2. **Default pair pool:** `bulbul:v4-pro` (anchor) vs random challenger from `bulbul:v4-flash`, `bulbul:v3` (+ `eleven_v3`, `eleven_flash_v2_5` when `ELEVENLABS_API_KEY` is set).
3. **Strict 12 official tags:** only English `<happy>`, `<sad>`, `<angry>`, `<fear>`, `<confused>`, `<lust>`, `<whisper>`, `<shout>` (optional closing `</sad>`) and `[LAUGH]`, `[CRY]`, `[SIGH]`, `[COUGH]` (never closed) are passed to Pro; stage directions like `(shouting)` / `*laughs*` and unknown tags are stripped so **no model speaks tag names aloud**.
4. **Pro-safe voices + fallback:** `backend/voices.json` maps all **126 speaker slots** to SDK-verified IDs (and retries once with `aparna_en_companion` / `shubh_en_narration_gentle` if Pro rejects a Flash-only speaker with `400`).
5. **Diagnostics:** logs `request_id` and `warnings` returned by Pro; exposes non-secret `GET /api/health/providers`; surfaces `422` cleanly if Pro is not yet enabled on an API key.
6. If beta terms restrict public downloads of `v4-pro`, set `ALLOW_DOWNLOAD_MODELS=bulbul:v4-flash,bulbul:v3`.

## Privacy, Integrity & Licensing

- **Zero model bias before submit:** audio URLs use random UUID filenames, A/B placement uses OS-CSPRNG 50/50 shuffle (`secrets.SystemRandom`), and labels stay hidden until evaluation submit.
- **No fabricated stats:** dashboard shows real comparisons only, flags `< 30` comparisons as *preliminary*, and never mixes different model pairs.
- **ElevenLabs free tier:** clips from ElevenLabs free plan are for personal/non-commercial evaluation with attribution required.
- **Anonymized public API:** `/api/dashboard` omits `tester_id` and private `note`; `/api/export` requires `X-Admin-Key`.

## Real Beta Findings & Bug Reports

| # | Area | What we caught in real testing | How Voxona fixed it |
| --- | --- | --- | --- |
| 1 | **`mayura:v1` + Pro tags** | Sending `<happy> You came back! [LAUGH]` to `mayura:v1` literally translated tags to Telugu words: **`"లెస్ దాన్ హ్యాపీ గ్రేటర్ దాన్ ... లాఫ్"`** (*"less than happy greater than ... laugh"*), breaking `bulbul:v4-pro`. | Split tags out before calling `mayura:v1` (`_split_tags_and_text`), translate spoken chunks only, re-stitch exact English tags verbatim, and heal corrupted `=,happy>` patterns. |
| 2 | **Cross-model tag leakage** | Passing `<shout>` / `</sad>` to `eleven_v3` or `(shouting)` / `*laughs*` to any model caused models to literally speak `"shouting"` out loud. | Per-model tag adapter: strict 12 tags on `bulbul:v4-pro`, `<angle>` → `[bracket]` conversion + discrete Natural `stability=0.5` on `eleven_v3`, full stripping on Flash/v3, and stage-direction stripping everywhere. |
| 3 | **Flash-only voices on Pro** | 39 Dec 2026 Odia/Telugu/Kannada/Tamil/Malayalam voices work on Flash only and return `400` on `bulbul:v4-pro`. | Mapped `bulbul:v4-pro` slots in `voices.json` to SDK-verified Pro voices + automatic single retry fallback (`aparna_en_companion` / `shubh_en_narration_gentle`). |
| 4 | **Robotic default TTS** | Omitting `enable_preprocessing` (default `False`) and `speech_sample_rate` (default `22050 Hz` vs `48000 Hz`), plus choppy ellipses, made voices sound flat/robotic. | Defaulted to `48 kHz` + `enable_preprocessing=True` + `temperature=0.65`, clean punctuation, and warm conversational personas. |
| 5 | **Prompt tag mood mismatch** | `sarvam-105b-conversations` repeatedly inserted `[SIGH]` right before upbeat CTAs and stripped tags when `refine` rules contradicted tag rules. | Added mood-matched recipes (`_VOXONA_TAG_MOODS`), explicit `PRESERVE` instructions for `refine`, and automatic space normalization (`<happy>Voxona` → `<happy> Voxona`). |

- **Audio dataset:** *53 curated prompts (including 11 crisp ≤15 s Voxona prompts across all 11 languages), 42 verified voices (126 model mappings).*
- **Live dashboard & loss examples:** https://voxona-five.vercel.app/dashboard (auto-opens the highest-count `bulbul:v4-pro` pair; keeps all historical pairs separate).
