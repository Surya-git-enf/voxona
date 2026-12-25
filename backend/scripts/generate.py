"""Run from backend/:  python -m scripts.generate"""
import base64
import json
import os
import pathlib
import sys
import time
import uuid

from app.db import MODELS, db, get_sarvam_client

ROOT = pathlib.Path(__file__).resolve().parent.parent
client = get_sarvam_client()
if client is None:
    raise SystemExit("SARVAM_API_KEY is missing in .env")


def synth(prompt: dict, model: str, speaker: str) -> bytes:
    last_err = None
    for attempt in range(4):
        try:
            r = client.text_to_speech.convert(
                text=prompt["text"],
                language_code=f"{prompt['language']}-IN",
                model=model,
                speaker=speaker,
            )
            return base64.b64decode(r.audios[0])
        except Exception as e:
            last_err = e
            if attempt == 3:
                raise RuntimeError(
                    f"Failed synthesizing prompt={prompt['id']} model={model} speaker={speaker}: {e}"
                ) from e
            time.sleep(2 ** attempt)
    raise RuntimeError(str(last_err))


def main() -> None:
    prompts = json.loads((ROOT / "prompts.json").read_text(encoding="utf-8"))
    voices = json.loads((ROOT / "voices.json").read_text(encoding="utf-8"))

    # Verify every voice has a speaker mapping for both configured models before spending credits
    for v in voices:
        for model in MODELS:
            if not v.get(model):
                raise SystemExit(
                    f"Missing speaker mapping in voices.json for voice={v['id']} model={model}"
                )

    db.table("prompts").upsert(prompts).execute()
    created = 0
    skipped = 0

    for p in prompts:
        for v in (v for v in voices if v["language"] == p["language"]):
            for model in MODELS:
                exists = (
                    db.table("clips")
                    .select("id")
                    .eq("prompt_id", p["id"])
                    .eq("model", model)
                    .eq("voice", v["id"])
                    .execute()
                    .data
                )
                if exists:
                    skipped += 1
                    continue

                speaker = v[model]
                audio_bytes = synth(p, model, speaker)
                name = f"{uuid.uuid4()}.wav"  # random filename keeps the model hidden
                db.storage.from_("audio").upload(
                    name, audio_bytes, {"content-type": "audio/wav"}
                )
                url = db.storage.from_("audio").get_public_url(name)
                db.table("clips").insert(
                    {
                        "prompt_id": p["id"],
                        "model": model,
                        "voice": v["id"],
                        "url": url,
                    }
                ).execute()
                created += 1
                print(f"ok {p['id']} {v['id']} {model} ({speaker})")

    print(f"Done: created={created}, skipped={skipped}, models={MODELS}")


if __name__ == "__main__":
    main()
