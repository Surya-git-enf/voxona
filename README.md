# Voxora

Blind A/B listening lab & downloadable voice studio for **Sarvam Bulbul** text-to-speech across **all 11 supported languages** (`Hindi`, `Telugu`, `Tamil`, `Kannada`, `Malayalam`, `Bengali`, `Gujarati`, `Marathi`, `Punjabi`, `Odia`, `English (India)`).

Built for the **Sarvam AI Year-End Hackathon (Beta Testers Track)** — comparing **`bulbul:v4-pro` vs `bulbul:v4-flash`** (and `bulbul:v4-flash` vs `bulbul:v3` until early access is enabled on your account).

## How It Works

1. **Generate or pick a prompt:** Users enter their own text in any of the 11 languages (capped to protect credits) *or* evaluate pre-generated benchmark prompts (42 prompts across all 11 languages).
2. **Blind A/B listen:** Both models synthesize the same voice persona behind random UUID `.wav` URLs. **No model names are shown before submit.**
3. **Evaluate:** Users rate both clips (1–5) on **quality**, **language**, **slang**, **pronunciation**, **emotion**, **pacing**, and **overall**, choose a winner (`A` / `B` / `No preference`), and tag failures.
4. **Unlock free download & credits:** Submitting reveals which model generated A vs B, unlocks `.wav` download (`GET /api/download/{id}/{side}` returns `403` until submitted), and records wallet credits (50% value flywheel model — illustrative, no cash payments in MVP).
5. **Real dashboard:** Aggregated win rates, category/voice/language splits, failure tags, and up to **3 anonymized examples where `MODEL_A` lost** — with a `preliminary` flag below 30 comparisons.

## Architecture

```mermaid
flowchart LR
    U["User (Browser / Mobile)"]
    FE["Frontend (Next.js / Vercel)"]
    API["Voxora API (FastAPI / Render)"]
    TTS["Sarvam Bulbul TTS\n(MODEL_A vs MODEL_B)"]
    DB["Supabase\n(Postgres + public audio bucket)"]
    GEN["scripts/generate.py\n(Offline benchmark pre-gen)"]

    U --> FE --> API
    API --> DB
    API -->|"POST /api/generate (capped)"| TTS
    GEN --> TTS
    GEN --> DB
```

## Setup (Backend)

### 1. Supabase SQL (run in order in SQL Editor)
1. `backend/schema.sql`
2. `backend/002_voices.sql` *(adds `voice` column; clears old test rows/clips)*
3. `backend/003_eval_download_credits.sql` *(additive: custom prompts, download URLs, `tester_profiles`, `custom_jobs`, `credit_ledger`)*

### 2. Local install & environment
```bash
cd backend
cp .env.example .env   # fill in your keys (never commit .env)
pip install -r requirements.txt
```

### 3. Optional: Pre-generate benchmark clips
```bash
cd backend
python -m scripts.generate --one-voice       # 1 voice per language (84 clips across all 11 languages)
python -m scripts.generate --langs hi,te     # selected languages only
python -m scripts.generate                   # all 11 languages x 2 voices (168 clips)
```
*(Users can already generate & evaluate their own text in any of the 11 languages via `POST /api/generate` without pre-generating every voice!)*

### 4. Run API & tests
```bash
cd backend
uvicorn app.main:app --reload   # docs at /docs
pytest -v tests/test_api.py
```

## Switching to `bulbul:v4-pro` vs `bulbul:v4-flash`

`backend/voices.json` already includes verified `bulbul:v4-pro`, `bulbul:v4-flash`, and `bulbul:v3` mappings (`sarvamai>=0.1.53`).

Once Sarvam enables `bulbul:v4-pro` on your account:
1. Set `MODEL_A=bulbul:v4-pro` and `MODEL_B=bulbul:v4-flash` in `.env` and Render.
2. Re-run `python -m scripts.generate` (only generates the new model pair; `/api/dashboard` never mixes different model pairs).
3. If Sarvam's beta terms restrict public downloads of `v4-pro`, set `ALLOW_DOWNLOAD_MODELS=bulbul:v4-flash`.

## Environment Variables (`backend/.env`)

| Variable | Required | Description |
| --- | --- | --- |
| `SARVAM_API_KEY` | For `generate.py` & `/api/generate` | Sarvam Indus API key |
| `SUPABASE_URL` | Yes | Supabase project URL |
| `SUPABASE_SERVICE_KEY` | Yes | Supabase `service_role` / secret key |
| `ALLOWED_ORIGINS` | Yes | Comma-separated frontend URLs |
| `MODEL_A` | No | Default `bulbul:v4-flash` |
| `MODEL_B` | No | Default `bulbul:v3` |
| `ADMIN_KEY` | For `/api/export` | Secret checked via `X-Admin-Key` header |
| `MAX_GEN_CHARS` | No | Default `200` |
| `USER_DAILY_GEN_LIMIT` | No | Default `3` live pairs/user/24h |
| `GLOBAL_DAILY_GEN_LIMIT` | No | Default `50` live pairs/24h |
| `CREDITS_PER_EVAL` | No | Default `50` |
| `ALLOW_DOWNLOAD_MODELS` | No | Optional comma-separated download allowlist |

## API Endpoints

- `GET /health` — Health check
- `GET /api/languages` — All 11 supported languages
- `GET /api/voices?language=<code>` — Expressive Female/Male voice options with style & emotion metadata
- `POST /api/script` — AI script writer & refiner powered by **`sarvam-105b-conversations`** (`mode`: `"generate"` | `"refine"`, punctuation-tuned for natural speech on `bulbul:v4-flash`/`v3`)
- `POST /api/profile` — Save optional name, experience level, and consent
- `GET /api/next?tester_id=<uuid>&language=<code>&voice=<id>` — Next benchmark pair (random A/B order)
- `POST /api/generate` — Generate capped voice pair from custom text (random A/B order)
- `POST /api/submit` — Submit mandatory star ratings, reveal models, unlock WAV download & award credits
- `GET /api/download/{comparison_id}/{left|right}?tester_id=<uuid>` — Evaluation-gated `.wav` download (`403` before submit)
- `GET /api/wallet?tester_id=<uuid>` — Credit balance & history
- `GET /api/dashboard` — Public anonymized stats, failure tags, and up to 3 `MODEL_A` losses (no `tester_id` or `note`)
- `GET /api/export` — Full CSV export (`X-Admin-Key` required)

## Render Deploy (Backend)

- **Root Directory:** `backend`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Env Vars:** Set the values from `backend/.env.example` (`ALLOWED_ORIGINS` must include your Vercel URL, comma-separated with no trailing slash).

## Frontend & Vercel Deploy

```bash
cd frontend
cp .env.example .env.local   # NEXT_PUBLIC_API_URL=https://voxona.onrender.com
npm install
npm run dev
```

On **Vercel**:
- **Root Directory:** `frontend`
- **Framework Preset:** Next.js
- **Env Var:** `NEXT_PUBLIC_API_URL` = `https://voxona.onrender.com`
- After Vercel gives you a URL, add it to Render's `ALLOWED_ORIGINS` (e.g. `http://localhost:3000,https://your-app.vercel.app`) and redeploy Render.

