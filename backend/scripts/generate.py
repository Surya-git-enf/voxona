"""Run from backend/:
  python -m scripts.generate                   # all languages & voices
  python -m scripts.generate --one-voice       # 1 voice per language (saves credits!)
  python -m scripts.generate --langs hi,te,ta  # selected languages only
"""
import argparse
import base64
import json
import pathlib
import time
import uuid

from app.db import (
    MODELS,
    TTS_ENABLE_PREPROCESSING,
    TTS_PACE,
    TTS_SAMPLE_RATE,
    TTS_TEMPERATURE,
    db,
    get_sarvam_client,
)
from app.main import prepare_text_for_model

ROOT = pathlib.Path(__file__).resolve().parent.parent


def synth(client, prompt: dict, model: str, speaker: str) -> bytes:
    prepared = prepare_text_for_model(prompt["text"], model)
    kwargs = {
        "text": prepared or prompt["text"],
        "language_code": f"{prompt['language']}-IN",
        "model": model,
        "speaker": speaker,
        "speech_sample_rate": TTS_SAMPLE_RATE,
        "pace": TTS_PACE,
    }
    if model == "bulbul:v4-pro":
        kwargs["request_options"] = {"timeout_in_seconds": 90}
    else:
        kwargs["enable_preprocessing"] = TTS_ENABLE_PREPROCESSING
        kwargs["temperature"] = TTS_TEMPERATURE
    last_err = None
    for attempt in range(4):
        try:
            r = client.text_to_speech.convert(**kwargs)
            if getattr(r, "warnings", None):
                print(f"  WARN {prompt['id']} {model} req={getattr(r, 'request_id', '')}: {r.warnings}")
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
    parser = argparse.ArgumentParser(description="Pre-generate blind benchmark audio clips")
    parser.add_argument("--langs", default="", help="Comma-separated language codes (e.g. hi,te)")
    parser.add_argument("--one-voice", action="store_true", help="Only generate the first voice per language")
    args = parser.parse_args()

    client = get_sarvam_client()
    if client is None:
        raise SystemExit("SARVAM_API_KEY is missing in .env")

    selected_langs = {x.strip() for x in args.langs.split(",") if x.strip()} or None
    prompts = json.loads((ROOT / "prompts.json").read_text(encoding="utf-8"))
    voices = json.loads((ROOT / "voices.json").read_text(encoding="utf-8"))

    if selected_langs:
        prompts = [p for p in prompts if p["language"] in selected_langs]
        voices = [v for v in voices if v["language"] in selected_langs]

    if args.one_voice:
        seen = set()
        picked = []
        for v in voices:
            if v["language"] not in seen:
                seen.add(v["language"])
                picked.append(v)
        voices = picked

    # Verify every selected voice has a speaker mapping for both configured models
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
                audio_bytes = synth(client, p, model, speaker)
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
