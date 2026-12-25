"""Run from backend/:  python -m scripts.generate"""
import base64, json, os, time, uuid
from sarvamai import SarvamAI
from app.db import db, MODELS

client = SarvamAI(api_subscription_key=os.environ["SARVAM_API_KEY"])

def synth(prompt, model, speaker):
    for attempt in range(4):
        try:
            r = client.text_to_speech.convert(
                text=prompt["text"], target_language_code=prompt["language"] + "-IN",
                model=model, speaker=speaker)
            return base64.b64decode(r.audios[0])
        except Exception:
            if attempt == 3:
                raise
            time.sleep(2 ** attempt)

prompts = json.load(open("prompts.json", encoding="utf-8"))
voices = json.load(open("voices.json", encoding="utf-8"))
db.table("prompts").upsert(prompts).execute()
for p in prompts:
    for v in (v for v in voices if v["language"] == p["language"]):
        for model in MODELS:
            if db.table("clips").select("id").eq("prompt_id", p["id"]).eq("model", model).eq("voice", v["id"]).execute().data:
                continue
            name = f"{uuid.uuid4()}.wav"  # random name keeps the model hidden
            db.storage.from_("audio").upload(name, synth(p, model, v[model]), {"content-type": "audio/wav"})
            db.table("clips").insert({"prompt_id": p["id"], "model": model, "voice": v["id"],
                                      "url": db.storage.from_("audio").get_public_url(name)}).execute()
            print("ok", p["id"], v["id"], model)
