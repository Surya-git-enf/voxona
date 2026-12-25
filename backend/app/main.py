import csv, io, json, os, random, secrets
from collections import Counter
from datetime import datetime, timezone
from typing import Literal
from uuid import UUID
from fastapi import Depends, FastAPI, Header, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from .db import db, MODELS

app = FastAPI(title="Voxora API")
app.add_middleware(CORSMiddleware, allow_origins=os.getenv("ALLOWED_ORIGINS", "").split(","),
                   allow_methods=["GET", "POST"], allow_headers=["*"])
with open(os.path.join(os.path.dirname(__file__), "..", "voices.json"), encoding="utf-8") as f:
    VOICES = json.load(f)
METRICS = ["naturalness", "pronunciation", "emotion", "pacing", "overall"]

class Rating(BaseModel):
    naturalness: int = Field(ge=1, le=5)
    pronunciation: int = Field(ge=1, le=5)
    emotion: int = Field(ge=1, le=5)
    pacing: int = Field(ge=1, le=5)
    overall: int = Field(ge=1, le=5)

Tag = Literal["name", "number", "robotic", "pause", "emotion", "english_word",
              "code_mix", "too_fast", "too_slow", "glitch", "other"]

class Submit(BaseModel):
    comparison_id: UUID
    tester_id: UUID
    preferred: Literal["left", "right", "none"]
    left: Rating
    right: Rating
    left_tags: list[Tag] = []
    right_tags: list[Tag] = []
    note: str = Field("", max_length=500)

def admin(x_admin_key: str = Header("")):
    key = os.getenv("ADMIN_KEY")
    if not key or not secrets.compare_digest(x_admin_key.encode(), key.encode()):
        raise HTTPException(401, "Admins only")

@app.get("/health")
def health():
    return {"ok": True}

@app.get("/api/voices")
def voices(language: Literal["hi", "te"]):
    return [{"id": v["id"], "name": v["name"]} for v in VOICES if v["language"] == language]

@app.get("/api/next")
def next_prompt(tester_id: UUID, language: Literal["hi", "te"], voice: str):
    if not any(v["id"] == voice and v["language"] == language for v in VOICES):
        raise HTTPException(400, "Unknown voice for this language")
    done = {r["prompt_id"] for r in db.table("comparisons").select("prompt_id")
            .eq("tester_id", str(tester_id)).eq("voice", voice).not_.is_("submitted_at", "null").execute().data}
    prompts = db.table("prompts").select("*").eq("language", language).execute().data
    clips = {(c["prompt_id"], c["model"]): c["url"] for c in db.table("clips").select("*").eq("voice", voice).execute().data}
    ready = [p for p in prompts if all((p["id"], m) in clips for m in MODELS)]
    todo = [p for p in ready if p["id"] not in done]
    if not todo:
        return {"done": True, "total": len(ready)}
    p = random.choice(todo)
    left, right = random.sample(MODELS, 2)
    row = db.table("comparisons").insert({"tester_id": str(tester_id), "prompt_id": p["id"], "voice": voice,
                                          "left_model": left, "right_model": right}).execute().data[0]
    return {"done": False, "comparison_id": row["id"], "prompt": p,
            "progress": len(ready) - len(todo) + 1, "total": len(ready),
            "left_url": clips[(p["id"], left)], "right_url": clips[(p["id"], right)]}

@app.post("/api/submit")
def submit(s: Submit):
    found = db.table("comparisons").select("*").eq("id", str(s.comparison_id)) \
        .eq("tester_id", str(s.tester_id)).execute().data
    if not found:
        raise HTTPException(404, "Comparison not found")
    c = found[0]
    l, r = c["left_model"], c["right_model"]
    saved = db.table("comparisons").update({
        "preferred": {"left": l, "right": r, "none": "none"}[s.preferred],
        "ratings": {l: s.left.model_dump(), r: s.right.model_dump()},
        "tags": {l: s.left_tags, r: s.right_tags}, "note": s.note,
        "submitted_at": datetime.now(timezone.utc).isoformat(),
    }).eq("id", c["id"]).is_("submitted_at", "null").execute().data
    if not saved:
        raise HTTPException(409, "Already submitted")
    return {"left_model": l, "right_model": r}

def rows():
    data = db.table("comparisons").select("*, prompts(language, category, text)") \
        .not_.is_("submitted_at", "null").order("submitted_at", desc=True).limit(1000).execute().data
    return [c for c in data if {c["left_model"], c["right_model"]} == set(MODELS)]

def stats(data):
    n = len(data)
    out = {"count": n, "no_preference": sum(c["preferred"] == "none" for c in data) / n if n else 0, "models": {}}
    for m in MODELS:
        out["models"][m] = {
            "win_rate": sum(c["preferred"] == m for c in data) / n if n else 0,
            **{k: round(sum(c["ratings"][m][k] for c in data) / n, 2) if n else 0 for k in METRICS}}
    return out

def group(data, key):
    names = {c["prompts"][key] for c in data}
    return {g: stats([c for c in data if c["prompts"][key] == g]) for g in names}

@app.get("/api/dashboard")
def dashboard():
    data = rows()
    a, b = MODELS
    cats = group(data, "category")
    gap = {k: v["models"][a]["win_rate"] - v["models"][b]["win_rate"] for k, v in cats.items()}
    total = stats(data)
    insight = "No comparisons yet."
    if data:
        best, worst = max(gap, key=gap.get), min(gap, key=gap.get)
        insight = (f"{a} wins {total['models'][a]['win_rate']:.0%} of {len(data)} comparisons. "
                   f"Win-rate gap over {b} is highest on {best} ({gap[best]*100:+.0f} points) "
                   f"and lowest on {worst} ({gap[worst]*100:+.0f} points).")
    return {**total, "testers": len({c["tester_id"] for c in data}), "insight": insight,
            "preliminary": len(data) < 30, "languages": group(data, "language"), "categories": cats,
            "voices": {v: stats([c for c in data if c["voice"] == v]) for v in {c["voice"] for c in data}},
            "failures": {m: Counter(t for c in data for t in c["tags"][m]) for m in MODELS},
            "recent": [{k: c[k] for k in ("submitted_at", "voice", "preferred", "ratings", "tags", "prompts")}
                       for c in data[:20]]}

def safe(v):  # stop spreadsheet formula injection
    return "'" + v if isinstance(v, str) and v.startswith(("=", "+", "-", "@")) else v

@app.get("/api/export", dependencies=[Depends(admin)])
def export():
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["time", "tester", "language", "category", "voice", "prompt", "preferred", "model",
                *METRICS, "tags", "note"])
    for c in rows():
        for m in MODELS:
            w.writerow([safe(x) for x in [c["submitted_at"], c["tester_id"], c["prompts"]["language"],
                        c["prompts"]["category"], c["voice"], c["prompts"]["text"], c["preferred"], m,
                        *[c["ratings"][m][k] for k in METRICS], json.dumps(c["tags"][m]), c["note"]]])
    return Response(buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": "attachment; filename=voxora.csv"})
