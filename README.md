# Voxora
Blind A/B listening lab for Sarvam voice models.

Frontend (Vercel) -> FastAPI (Render) -> Supabase (Postgres + audio)
scripts/generate.py -> Sarvam TTS -> Supabase

## Run
1. Run backend/schema.sql in the Supabase SQL editor.
2. cd backend && cp .env.example .env   (fill it in)
3. pip install -r requirements.txt
4. python -m scripts.generate
5. uvicorn app.main:app --reload   (docs at /docs)

## Render
Root directory: backend
Build: pip install -r requirements.txt
Start: uvicorn app.main:app --host 0.0.0.0 --port $PORT
Add the .env values as environment variables.
