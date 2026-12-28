import base64
import copy
import os
import sys
import types
import uuid
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

# Ensure backend/ is importable and dummy env vars exist before importing app.main
BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))
os.environ.setdefault("SUPABASE_URL", "https://demo.supabase.co")
os.environ.setdefault("SUPABASE_SERVICE_KEY", "test-service-key")
os.environ.setdefault("ADMIN_KEY", "secret-admin-key")
os.environ.setdefault("ALLOWED_ORIGINS", "http://localhost:3000, https://voxora.vercel.app")
os.environ.setdefault("MODEL_A", "bulbul:v4-flash")
os.environ.setdefault("MODEL_B", "bulbul:v3")
os.environ.setdefault("USER_DAILY_GEN_LIMIT", "2")
os.environ.setdefault("GLOBAL_DAILY_GEN_LIMIT", "5")
os.environ.setdefault("CREDITS_PER_EVAL", "50")


class FakeQuery:
    def __init__(self, store, table):
        self.store = store
        self.table = table
        self.op = "select"
        self.payload = None
        self.filters = []
        self._order_col = None
        self._order_desc = False
        self._limit = None
        self._select_cols = "*"

    def select(self, cols="*"):
        self.op = "select"
        self._select_cols = cols
        return self

    def insert(self, data):
        self.op = "insert"
        self.payload = data
        return self

    def upsert(self, data):
        self.op = "upsert"
        self.payload = data
        return self

    def update(self, data):
        self.op = "update"
        self.payload = data
        return self

    def eq(self, col, val):
        self.filters.append(lambda r: str(r.get(col)) == str(val))
        return self

    def gte(self, col, val):
        self.filters.append(lambda r: (r.get(col) or "") >= val)
        return self

    def order(self, col, desc=False):
        self._order_col = col
        self._order_desc = desc
        return self

    def limit(self, n):
        self._limit = n
        return self

    @property
    def not_(self):
        parent = self

        class NotFilter:
            def is_(self, col, val):
                if val == "null":
                    parent.filters.append(lambda r: r.get(col) is not None)
                return parent

        return NotFilter()

    def is_(self, col, val):
        if val == "null":
            self.filters.append(lambda r: r.get(col) is None)
        return self

    def execute(self):
        rows = self.store.setdefault(self.table, [])
        if self.op == "select":
            matched = [copy.deepcopy(r) for r in rows if all(f(r) for f in self.filters)]
            if self._order_col:
                matched.sort(key=lambda r: r.get(self._order_col) or "", reverse=self._order_desc)
            if self._limit is not None:
                matched = matched[: self._limit]
            if "prompts(" in self._select_cols and self.table == "comparisons":
                prompts = {p["id"]: p for p in self.store.get("prompts", [])}
                for r in matched:
                    pid = r.get("prompt_id")
                    r["prompts"] = copy.deepcopy(prompts.get(pid)) if pid else None
            return SimpleNamespace(data=matched)

        if self.op == "insert":
            items = self.payload if isinstance(self.payload, list) else [self.payload]
            inserted = []
            for item in items:
                if self.table == "credit_ledger":
                    cid = item.get("comparison_id")
                    if cid and any(e.get("comparison_id") == cid for e in rows):
                        raise ValueError("duplicate comparison_id")
                row = copy.deepcopy(item)
                row.setdefault("id", str(uuid.uuid4()))
                from datetime import datetime, timezone
                row.setdefault("created_at", datetime.now(timezone.utc).isoformat())
                rows.append(row)
                inserted.append(copy.deepcopy(row))
            return SimpleNamespace(data=inserted)

        if self.op == "upsert":
            items = self.payload if isinstance(self.payload, list) else [self.payload]
            pk = "tester_id" if self.table == "tester_profiles" else "id"
            out = []
            for item in items:
                existing = next((r for r in rows if r.get(pk) == item.get(pk)), None)
                if existing:
                    existing.update(copy.deepcopy(item))
                    out.append(copy.deepcopy(existing))
                else:
                    row = copy.deepcopy(item)
                    rows.append(row)
                    out.append(copy.deepcopy(row))
            return SimpleNamespace(data=out)

        if self.op == "update":
            updated = []
            for r in rows:
                if all(f(r) for f in self.filters):
                    r.update(copy.deepcopy(self.payload))
                    updated.append(copy.deepcopy(r))
            return SimpleNamespace(data=updated)

        raise AssertionError(f"Unsupported op: {self.op}")


class FakeStorageBucket:
    def __init__(self, blobs):
        self.blobs = blobs

    def upload(self, name, content, opts=None):
        self.blobs[name] = content

    def get_public_url(self, name):
        return f"https://demo.supabase.co/storage/v1/object/public/audio/{name}"


class FakeDB:
    def __init__(self):
        self.store = {
            "prompts": [
                {"id": "hi1", "language": "hi", "category": "names", "text": "श्रीनिवासन कल आएँगे।"},
                {"id": "hi2", "language": "hi", "category": "code-mixed", "text": "यार meeting cancel हो गई।"},
            ],
            "clips": [
                {"prompt_id": "hi1", "model": "bulbul:v4-flash", "voice": "ritu-hi", "url": "https://demo.supabase.co/storage/v1/object/public/audio/a1.wav"},
                {"prompt_id": "hi1", "model": "bulbul:v3", "voice": "ritu-hi", "url": "https://demo.supabase.co/storage/v1/object/public/audio/b1.wav"},
                {"prompt_id": "hi2", "model": "bulbul:v4-flash", "voice": "ritu-hi", "url": "https://demo.supabase.co/storage/v1/object/public/audio/a2.wav"},
                {"prompt_id": "hi2", "model": "bulbul:v3", "voice": "ritu-hi", "url": "https://demo.supabase.co/storage/v1/object/public/audio/b2.wav"},
            ],
            "comparisons": [],
            "custom_jobs": [],
            "credit_ledger": [],
            "tester_profiles": [],
        }
        self.blobs = {"a1.wav": b"RIFFfakewav1", "b1.wav": b"RIFFfakewav2"}
        self.storage = SimpleNamespace(from_=lambda bucket: FakeStorageBucket(self.blobs))

    def table(self, name):
        return FakeQuery(self.store, name)


class FakeSarvam:
    def __init__(self):
        self.calls = []
        self.call_kwargs = []
        self.chat_calls = []
        self.chat_reply = "Wait... are we seriously skipping gym again?! Haha, fine — 2027 starts tomorrow!"
        self.chat_fail = False
        self.translate_calls = []
        self.text_to_speech = SimpleNamespace(convert=self._convert)
        self.chat = SimpleNamespace(completions_v2=self._chat_v2)
        self.text = SimpleNamespace(translate=self._translate)

    def _translate(self, **kwargs):
        self.translate_calls.append(kwargs)
        return SimpleNamespace(
            translated_text="Voxona पर दो आवाज़ें साथ सुनिए और बेहतर आवाज़ चुनिए।",
            source_language_code="en-IN",
        )

    def _convert(
        self,
        *,
        text,
        language_code,
        model,
        speaker,
        speech_sample_rate=None,
        pace=None,
        pitch=None,
        loudness=None,
        enable_preprocessing=None,
        temperature=None,
        request_options=None,
    ):
        self.calls.append((text, language_code, model, speaker))
        self.call_kwargs.append(
            {
                "text": text,
                "language_code": language_code,
                "model": model,
                "speaker": speaker,
                "speech_sample_rate": speech_sample_rate,
                "pace": pace,
                "pitch": pitch,
                "loudness": loudness,
                "enable_preprocessing": enable_preprocessing,
                "temperature": temperature,
                "request_options": request_options,
            }
        )
        audio = base64.b64encode(f"RIFF-{model}-{speaker}".encode()).decode()
        return SimpleNamespace(audios=[audio])

    def _chat_v2(self, *, model, messages, temperature=None, max_tokens=None, request_options=None):
        self.chat_calls.append((model, messages, temperature, max_tokens))
        if self.chat_fail:
            raise RuntimeError("LLM timeout")
        return SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content=self.chat_reply))]
        )


# Inject fake supabase module before importing app.main
fake_supabase = types.ModuleType("supabase")
fake_supabase.create_client = lambda url, key: FakeDB()
sys.modules["supabase"] = fake_supabase

import app.main as main_mod  # noqa: E402


@pytest.fixture(autouse=True)
def reset_state(monkeypatch):
    fake_db = FakeDB()
    fake_sarvam = FakeSarvam()
    monkeypatch.setattr(main_mod, "db", fake_db)
    monkeypatch.setattr(main_mod, "get_sarvam_client", lambda: fake_sarvam)
    monkeypatch.setattr(main_mod, "ALLOW_DOWNLOAD_MODELS", None)
    main_mod._RATE_BUCKETS.clear()

    def fake_httpx_get(url, timeout=30.0):
        name = url.rsplit("/", 1)[-1]
        data = fake_db.blobs.get(name)
        if data is None:
            return SimpleNamespace(status_code=404, content=b"")
        return SimpleNamespace(status_code=200, content=data)

    monkeypatch.setattr(main_mod.httpx, "get", fake_httpx_get)
    return fake_db, fake_sarvam


def sample_rating(score=4):
    return {
        "quality": score,
        "language": score,
        "slang": score,
        "pronunciation": score,
        "overall": score,
    }


def test_health_and_voices():
    client = TestClient(main_mod.app)
    assert client.get("/health").json() == {"ok": True}
    hi_voices = client.get("/api/voices", params={"language": "hi"}).json()
    assert [v["id"] for v in hi_voices] == ["ritu-hi", "simran-hi", "ratan-hi", "shubh-hi"]
    assert all(v["gender"] in ("female", "male") and v["emotion"] for v in hi_voices)
    te_voices = client.get("/api/voices", params={"language": "te"}).json()
    assert [v["id"] for v in te_voices] == ["kavitha-te", "pooja-te", "charan-te", "raviteja-te"]


def test_all_11_languages_and_odia_code(reset_state):
    _, fake_sarvam = reset_state
    client = TestClient(main_mod.app)
    langs = client.get("/api/languages").json()
    codes = [l["code"] for l in langs]
    assert codes == ["hi", "te", "ta", "kn", "ml", "bn", "gu", "mr", "pa", "od", "en"]
    expected = {"bn": 3, "gu": 3}
    for code in codes:
        vs = client.get("/api/voices", params={"language": code}).json()
        assert len(vs) == expected.get(code, 4), f"Unexpected voice count for {code}: {vs}"
        assert all({"id", "name", "gender", "style", "emotion"} <= set(v.keys()) for v in vs)

    # Verify Odia uses language_code="od-IN" while speaker ID uses "_or_"
    r = client.post(
        "/api/generate",
        json={
            "tester_id": str(uuid.uuid4()),
            "language": "od",
            "voice": "barsha-od",
            "text": "ଭାଇ, ଆଜି office ରେ ବହୁତ କାମ ଅଛି।",
        },
    )
    assert r.status_code == 200
    assert all(c[1] == "od-IN" for c in fake_sarvam.calls)
    assert any("_or_" in c[3] for c in fake_sarvam.calls)


def test_emotion_tags_and_ab_randomization(reset_state):
    raw = "<happy> Yo! [LAUGH] <excited> Happy New Year 2027! [YAWN] </sad> <whisper> Don't tell anyone. [/LAUGH]"
    pro = main_mod.prepare_text_for_model(raw, "bulbul:v4-pro")
    assert "<happy>" in pro
    assert "[LAUGH]" in pro
    assert "</sad>" in pro
    assert "<whisper>" in pro
    assert "<excited>" not in pro
    assert "[YAWN]" not in pro
    assert "[/LAUGH]" not in pro
    flash = main_mod.prepare_text_for_model(raw, "bulbul:v4-flash")
    v3 = main_mod.prepare_text_for_model(raw, "bulbul:v3")
    assert "<" not in flash and "[" not in flash and "Happy New Year 2027!" in flash
    assert "<" not in v3 and "[" not in v3

    # Verify both left/right model orderings occur over 40 draws
    fake_db = reset_state[0]
    client = TestClient(main_mod.app)
    tid = str(uuid.uuid4())
    orders = set()
    for _ in range(40):
        client.get("/api/next", params={"tester_id": tid, "language": "hi", "voice": "ritu-hi"})
        last = fake_db.store["comparisons"][-1]
        orders.add((last["left_model"], last["right_model"]))
        main_mod._RATE_BUCKETS.clear()
    assert orders == {
        ("bulbul:v4-flash", "bulbul:v3"),
        ("bulbul:v3", "bulbul:v4-flash"),
    }


def test_profile_requires_consent():
    client = TestClient(main_mod.app)
    tid = str(uuid.uuid4())
    r = client.post("/api/profile", json={"tester_id": tid, "display_name": "Surya", "experience_level": "creator", "consent_accepted": False})
    assert r.status_code == 400
    r2 = client.post("/api/profile", json={"tester_id": tid, "display_name": "Surya", "experience_level": "creator", "consent_accepted": True})
    assert r2.status_code == 200


def test_generate_blind_eval_download_gate_and_credits(reset_state):
    _, fake_sarvam = reset_state
    client = TestClient(main_mod.app)
    tid = str(uuid.uuid4())

    # Rejects over max chars (500)
    too_long = "अ" * 501
    assert client.post("/api/generate", json={"tester_id": tid, "language": "hi", "voice": "ritu-hi", "text": too_long}).status_code in (400, 422)

    # Generates blind A/B pair using language_code (not target_language_code)
    g = client.post("/api/generate", json={"tester_id": tid, "language": "hi", "voice": "ritu-hi", "text": "यार, यह demo बहुत smooth है!"})
    assert g.status_code == 200
    body = g.json()
    assert "left_model" not in body and "right_model" not in body
    assert "bulbul" not in body["left_url"] and "bulbul" not in body["right_url"]
    assert body["download_unlocked"] is False
    assert body["remaining_today"] == 1
    assert len(fake_sarvam.calls) == 2
    assert all(c[1] == "hi-IN" for c in fake_sarvam.calls)
    for kw in fake_sarvam.call_kwargs:
        assert kw["speech_sample_rate"] == 48000
        assert kw["enable_preprocessing"] is True
        assert kw["pace"] == 1.0
        assert kw["temperature"] == 0.45

    cid = body["comparison_id"]

    # Download blocked before evaluation submit
    dl_blocked = client.get(f"/api/download/{cid}/left", params={"tester_id": tid})
    assert dl_blocked.status_code == 403

    # Submit evaluation -> unlocks download + reveals models + awards 50 credits
    sub = client.post(
        "/api/submit",
        json={
            "comparison_id": cid,
            "tester_id": tid,
            "preferred": "left",
            "left": sample_rating(5),
            "right": sample_rating(3),
            "left_tags": [],
            "right_tags": ["slang", "robotic"],
            "note": "private tester note",
        },
    )
    assert sub.status_code == 200
    sbody = sub.json()
    assert sbody["download_unlocked"] is True
    assert sbody["credits_awarded"] == 50
    assert sbody["credit_balance"] == 50
    assert {sbody["left_model"], sbody["right_model"]} == {"bulbul:v4-flash", "bulbul:v3"}

    # Replay submit returns 409 and does NOT double-credit
    replay = client.post(
        "/api/submit",
        json={
            "comparison_id": cid,
            "tester_id": tid,
            "preferred": "left",
            "left": sample_rating(5),
            "right": sample_rating(3),
        },
    )
    assert replay.status_code == 409
    wallet = client.get("/api/wallet", params={"tester_id": tid}).json()
    assert wallet["balance"] == 50
    assert wallet["evaluations_completed"] == 1

    # Download now succeeds
    dl_ok = client.get(f"/api/download/{cid}/left", params={"tester_id": tid})
    assert dl_ok.status_code == 200
    assert "attachment" in dl_ok.headers["content-disposition"]
    assert dl_ok.content.startswith(b"RIFF-")

    # Dashboard hides tester_id and note, shows preliminary warning
    dash = client.get("/api/dashboard").json()
    dash_text = str(dash)
    assert tid not in dash_text
    assert "private tester note" not in dash_text
    assert dash["preliminary"] is True
    assert dash["count"] == 1
    assert dash["winner"]["model"] == sbody["left_model"]
    assert dash["winner"]["tied"] is False
    assert dash["winner"]["win_rate"] == 1.0

    # Export requires X-Admin-Key
    assert client.get("/api/export").status_code == 401
    exp = client.get("/api/export", headers={"X-Admin-Key": "secret-admin-key"})
    assert exp.status_code == 200
    assert "quality,language,slang,pronunciation,overall" in exp.text
    assert "private tester note" in exp.text


def test_benchmark_next_and_losses(reset_state):
    client = TestClient(main_mod.app)
    tid = str(uuid.uuid4())
    nxt = client.get("/api/next", params={"tester_id": tid, "language": "hi", "voice": "ritu-hi"}).json()
    assert nxt["done"] is False
    assert "left_model" not in nxt
    cid = nxt["comparison_id"]

    # Force MODEL_A to lose so losses[] is populated
    fake_db = reset_state[0]
    row = next(r for r in fake_db.store["comparisons"] if r["id"] == cid)
    loser_side = "left" if row["left_model"] == "bulbul:v4-flash" else "right"
    winner_side = "right" if loser_side == "left" else "left"

    client.post(
        "/api/submit",
        json={
            "comparison_id": cid,
            "tester_id": tid,
            "preferred": winner_side,
            "left": sample_rating(5 if winner_side == "left" else 2),
            "right": sample_rating(5 if winner_side == "right" else 2),
            "left_tags": ["name"] if loser_side == "left" else [],
            "right_tags": ["name"] if loser_side == "right" else [],
        },
    )

    dash = client.get("/api/dashboard").json()
    assert len(dash["losses"]) == 1
    assert dash["losses"][0]["winner"] == "bulbul:v3"
    assert dash["losses"][0]["loser"] == "bulbul:v4-flash"
    assert dash["losses"][0]["loser_tags"] == ["name"]
    assert dash["losses"][0]["model_a_url"] is not None
    assert dash["losses"][0]["model_b_url"] is not None


def test_daily_generation_limit_and_download_allowlist(monkeypatch):
    client = TestClient(main_mod.app)
    tid = str(uuid.uuid4())
    assert client.post("/api/generate", json={"tester_id": tid, "language": "hi", "voice": "ritu-hi", "text": "नमस्ते दोस्त एक"}).status_code == 200
    assert client.post("/api/generate", json={"tester_id": tid, "language": "hi", "voice": "ritu-hi", "text": "नमस्ते दोस्त दो"}).status_code == 200
    r3 = client.post("/api/generate", json={"tester_id": tid, "language": "hi", "voice": "ritu-hi", "text": "नमस्ते दोस्त तीन"})
    assert r3.status_code == 429

    # Block downloads if model is not in ALLOW_DOWNLOAD_MODELS
    monkeypatch.setattr(main_mod, "ALLOW_DOWNLOAD_MODELS", {"bulbul:v3"})
    tid2 = str(uuid.uuid4())
    g = client.post(
        "/api/generate",
        json={"tester_id": tid2, "language": "hi", "voice": "ritu-hi", "text": "नमस्ते चार"},
    ).json()
    cid2 = g["comparison_id"]
    s2 = client.post(
        "/api/submit",
        json={
            "comparison_id": cid2,
            "tester_id": tid2,
            "preferred": "left",
            "left": sample_rating(4),
            "right": sample_rating(4),
        },
    ).json()
    blocked_side = "left" if s2["left_model"] == "bulbul:v4-flash" else "right"
    assert client.get(f"/api/download/{cid2}/{blocked_side}", params={"tester_id": tid2}).status_code == 403
    assert main_mod.is_download_allowed("bulbul:v3") is True
    assert main_mod.is_download_allowed("bulbul:v4-flash") is False
    assert main_mod.is_download_allowed("bulbul:v4-pro") is False


def test_script_writer_and_refiner(reset_state, monkeypatch):
    _, fake_sarvam = reset_state
    client = TestClient(main_mod.app)

    # Empty refine rejected
    assert client.post("/api/script", json={"language": "hi", "mode": "refine", "text": "  "}).status_code == 400

    # Generate strips tags and cleans choppy ellipses / '?!' when USES_PRO_TAGS is False
    monkeypatch.setattr(main_mod, "USES_PRO_TAGS", False)
    fake_sarvam.chat_reply = '"<excited> Listen... Voxona lets you compare two voices?! [LAUGH] Pick your favorite."'
    g = client.post("/api/script", json={"language": "en", "mode": "generate"})
    assert g.status_code == 200
    body = g.json()
    assert body["model"] == "sarvam-105b-conversations"
    assert body["tags_used"] is False
    assert "<" not in body["text"] and "[" not in body["text"]
    assert "..." not in body["text"] and "?!" not in body["text"]
    assert "Listen, Voxona lets you compare two voices! Pick your favorite." == body["text"]
    assert "Voxona" in fake_sarvam.chat_calls[-1][1][0]["content"]

    # Refine preserves user tags verbatim and ONLY sends plain spoken words to sarvam-105b-conversations
    fake_sarvam.chat_calls.clear()
    fake_sarvam.chat_reply = "We are testing Voxona tonight, and comparing both voices side by side."
    r = client.post(
        "/api/script",
        json={"language": "en", "mode": "refine", "text": "[excited] we are testing voxona tonight... comparing both voices!!!"},
    )
    assert r.status_code == 200
    assert r.json()["text"] == "[excited] We are testing Voxona tonight, and comparing both voices side by side."
    assert r.json()["tags_used"] is True
    assert fake_sarvam.chat_calls[-1][0] == "sarvam-105b-conversations"
    assert "[excited]" not in fake_sarvam.chat_calls[-1][1][1]["content"]

    # Custom level tags like [LAUGH--LOW], [MOANING-HIGH], <happy-high> stay byte-for-byte verbatim
    fake_sarvam.chat_calls.clear()
    fake_sarvam.chat_reply = "Clean polished line."
    r2 = client.post(
        "/api/script",
        json={
            "language": "en",
            "mode": "refine",
            "text": "<happy-high> hey friend... [LAUGH--LOW] wait [MOANING-HIGH] nice!!",
        },
    )
    assert r2.status_code == 200
    refined2 = r2.json()["text"]
    assert "<happy-high>" in refined2
    assert "[LAUGH--LOW]" in refined2
    assert "[MOANING-HIGH]" in refined2
    assert all(
        "<" not in call[1][1]["content"] and "[" not in call[1][1]["content"]
        for call in fake_sarvam.chat_calls
    )

    # Pro mode keeps only the 12 official tags and strips invented ones
    monkeypatch.setattr(main_mod, "USES_PRO_TAGS", True)
    fake_sarvam.chat_reply = "<happy> <excited> Try Voxona today. [LAUGH] [YAWN] [/LAUGH]"
    p = client.post("/api/script", json={"language": "en", "mode": "generate"})
    assert p.status_code == 200
    assert p.json()["tags_used"] is True
    assert "<happy>" in p.json()["text"] and "[LAUGH]" in p.json()["text"]
    assert "<excited>" not in p.json()["text"] and "[YAWN]" not in p.json()["text"] and "[/LAUGH]" not in p.json()["text"]

    # Generate falls back gracefully to curated short Voxona prompt on LLM error
    monkeypatch.setattr(main_mod, "USES_PRO_TAGS", False)
    fake_sarvam.chat_fail = True
    fb = client.post("/api/script", json={"language": "hi", "mode": "generate"})
    assert fb.status_code == 200
    assert fb.json()["model"] == "curated-fallback"
    assert "<" not in fb.json()["text"] and "[" not in fb.json()["text"]
    assert "..." not in fb.json()["text"]
    assert "Voxona" in fb.json()["text"]
    assert 40 < len(fb.json()["text"]) <= 200


def test_public_config_and_voice_settings(reset_state):
    _, fake_sarvam = reset_state
    client = TestClient(main_mod.app)

    cfg = client.get("/api/config")
    assert cfg.status_code == 200
    body = cfg.json()
    assert 48000 in body["sample_rates"]
    assert body["defaults"]["sample_rate"] == 48000
    assert body["defaults"]["pace"] == 1.0
    assert "bulbul" not in str(body)

    tid = str(uuid.uuid4())
    # Out-of-range pace rejected
    bad = client.post(
        "/api/generate",
        json={"tester_id": tid, "language": "hi", "voice": "ritu-hi", "text": "नमस्ते दोस्त", "pace": 3.5},
    )
    assert bad.status_code == 422

    # Valid custom overrides forwarded identically to both models
    ok = client.post(
        "/api/generate",
        json={
            "tester_id": tid,
            "language": "hi",
            "voice": "ritu-hi",
            "text": "नमस्ते दोस्त",
            "pace": 1.15,
            "pitch": -0.1,
            "loudness": 1.3,
            "temperature": 0.45,
            "sample_rate": 24000,
            "enable_preprocessing": False,
        },
    )
    assert ok.status_code == 200
    assert len(fake_sarvam.call_kwargs) == 2
    for kw in fake_sarvam.call_kwargs:
        assert kw["pace"] == 1.15
        assert kw["pitch"] == -0.1
        assert kw["loudness"] == 1.3
        assert kw["temperature"] == 0.45
        assert kw["speech_sample_rate"] == 24000
        assert kw["enable_preprocessing"] is False


def test_elevenlabs_routing_and_dashboard_pairs(reset_state, monkeypatch):
    fake_db, _ = reset_state
    client = TestClient(main_mod.app)

    monkeypatch.setattr(main_mod, "get_elevenlabs_api_key", lambda: "el-test-key")
    monkeypatch.setattr(main_mod, "CHALLENGER_MODELS", ["eleven_v3"])
    main_mod._EL_VOICE_CACHE.clear()

    el_posts = []

    def fake_el_get(url, headers=None, timeout=20.0):
        if "api.elevenlabs.io/v1/voices" in url:
            return SimpleNamespace(
                status_code=200,
                json=lambda: {
                    "voices": [
                        {"voice_id": "v-fem-1", "labels": {"gender": "female"}},
                        {"voice_id": "v-male-1", "labels": {"gender": "male"}},
                    ]
                },
                text="",
            )
        name = url.rsplit("/", 1)[-1]
        data = fake_db.blobs.get(name)
        if data is None:
            return SimpleNamespace(status_code=404, content=b"")
        return SimpleNamespace(status_code=200, content=data)

    def fake_el_post(url, params=None, headers=None, json=None, timeout=45.0):
        el_posts.append({"url": url, "params": params, "json": json})
        return SimpleNamespace(status_code=200, content=b"ID3fakemp3audio", text="")

    monkeypatch.setattr(main_mod.httpx, "get", fake_el_get)
    monkeypatch.setattr(main_mod.httpx, "post", fake_el_post)

    tid = str(uuid.uuid4())
    g = client.post(
        "/api/generate",
        json={
            "tester_id": tid,
            "language": "hi",
            "voice": "ritu-hi",
            "text": "नमस्ते Voxona",
            "pace": 1.1,
        },
    )
    assert g.status_code == 200
    body = g.json()
    assert len(el_posts) == 1
    assert el_posts[0]["url"].endswith("/v-fem-1")
    assert el_posts[0]["json"]["model_id"] == "eleven_v3"
    assert el_posts[0]["params"]["output_format"] == "mp3_44100_128"
    assert body["left_url"].endswith(".mp3") or body["right_url"].endswith(".mp3")

    cid = body["comparison_id"]
    sub = client.post(
        "/api/submit",
        json={
            "comparison_id": cid,
            "tester_id": tid,
            "preferred": "left",
            "left": sample_rating(5),
            "right": sample_rating(3),
        },
    )
    assert sub.status_code == 200
    sbody = sub.json()
    el_side = "left" if sbody["left_model"] == "eleven_v3" else "right"
    assert sbody[f"{el_side}_provider"] == "elevenlabs"
    assert sbody[f"{el_side}_format"] == "mp3"

    dl = client.get(f"/api/download/{cid}/{el_side}", params={"tester_id": tid})
    assert dl.status_code == 200
    assert "audio/mpeg" in dl.headers["content-type"]
    assert ".mp3" in dl.headers["content-disposition"]

    # Dashboard shows separate pair entry without mixing v3 and eleven_v3
    dash = client.get("/api/dashboard", params={"challenger": "eleven_v3"}).json()
    assert dash["active_pair"] == {"anchor": "bulbul:v4-flash", "challenger": "eleven_v3"}
    assert dash["count"] == 1
    assert any(p["challenger"] == "eleven_v3" and p["count"] == 1 for p in dash["pairs"])


def test_translate_mayura(reset_state):
    _, fake_sarvam = reset_state
    client = TestClient(main_mod.app)

    r = client.post(
        "/api/translate",
        json={
            "text": "Listen to two voices on Voxona and pick the better one.",
            "target_language": "hi",
            "source_language": "auto",
            "speaker_gender": "Female",
        },
    )
    assert r.status_code == 200
    body = r.json()
    assert body["model"] == "mayura:v1"
    assert body["target_language_code"] == "hi-IN"
    assert "Voxona" in body["text"]
    call = fake_sarvam.translate_calls[-1]
    assert call["mode"] == "modern-colloquial"
    assert call["output_script"] == "spoken-form-in-native"
    assert call["speaker_gender"] == "Female"

    # English target omits spoken-form-in-native
    r_en = client.post(
        "/api/translate",
        json={"text": "नमस्ते", "target_language": "en"},
    )
    assert r_en.status_code == 200
    assert "output_script" not in fake_sarvam.translate_calls[-1]

    # Empty & tag-only text rejected
    assert client.post("/api/translate", json={"text": "   ", "target_language": "te"}).status_code == 400
    assert client.post("/api/translate", json={"text": "<happy> [LAUGH]", "target_language": "te"}).status_code == 400

    # Tags are NEVER sent to mayura:v1; mangled "=,happy>" is healed to "<happy>"
    fake_sarvam.translate_calls.clear()
    rt = client.post(
        "/api/translate",
        json={
            "text": "=,happy>You came back! [LAUGH] I knew you would.",
            "target_language": "te",
            "speaker_gender": "Female",
        },
    )
    assert rt.status_code == 200
    sent_inputs = [c["input"] for c in fake_sarvam.translate_calls]
    assert sent_inputs == ["You came back!", "I knew you would."]
    assert all("<" not in s and "[" not in s and "happy" not in s.lower() for s in sent_inputs)
    out_text = rt.json()["text"]
    assert out_text.startswith("<happy> ")
    assert " [LAUGH] " in out_text
    assert "=,happy>" not in out_text


def test_bulbul_v4_pro_guards_and_fallback(reset_state, monkeypatch):
    fake_db, fake_sarvam = reset_state
    client = TestClient(main_mod.app)

    # 1. Public config exposes exact 12 official tags without leaking model IDs
    monkeypatch.setattr(main_mod, "USES_PRO_TAGS", True)
    cfg = client.get("/api/config").json()
    assert cfg["pro_tags_enabled"] is True
    assert len(cfg["pro_emotion_tags"]) == 8
    assert len(cfg["pro_sound_tags"]) == 4
    assert "bulbul" not in str(cfg)

    # 2. Tag-only text rejected with 400 before consuming daily quota or calling TTS
    tid = str(uuid.uuid4())
    tag_only = client.post(
        "/api/generate",
        json={"tester_id": tid, "language": "en", "voice": "ritu-en", "text": "<happy> [LAUGH]"},
    )
    assert tag_only.status_code == 400
    assert len(fake_sarvam.calls) == 0
    assert len(fake_db.store["custom_jobs"]) == 0

    # 3. Pro 400 speaker-rejection retries once with aparna_en_companion / shubh_en_narration_gentle
    seen_speakers = []

    class ProFallbackSarvam:
        def __init__(self):
            self.calls = []
            self.text_to_speech = SimpleNamespace(convert=self._convert)

        def _convert(self, **kwargs):
            seen_speakers.append((kwargs["model"], kwargs["speaker"]))
            self.calls.append(kwargs)
            if kwargs["model"] == "bulbul:v4-pro" and kwargs["speaker"] != "aparna_en_companion":
                err = RuntimeError("400 Invalid speaker for bulbul:v4-pro")
                err.status_code = 400
                raise err
            audio = base64.b64encode(b"RIFF-pro-ok").decode()
            return SimpleNamespace(
                audios=[audio],
                request_id="req_test_123",
                warnings=["Tag normalized"],
            )

    pro_client = ProFallbackSarvam()
    monkeypatch.setattr(main_mod, "get_sarvam_client", lambda: pro_client)
    monkeypatch.setattr(main_mod, "CHALLENGER_MODELS", ["bulbul:v4-pro"])
    out = client.post(
        "/api/generate",
        json={
            "tester_id": tid,
            "language": "te",
            "voice": "kavitha-te",
            "text": "<happy> You came back! [LAUGH]",
        },
    )
    assert out.status_code == 200
    pro_calls = [c for c in pro_client.calls if c["model"] == "bulbul:v4-pro"]
    assert len(pro_calls) == 2
    assert pro_calls[-1]["speaker"] == "aparna_en_companion"
    assert pro_calls[-1]["request_options"] == {"timeout_in_seconds": 90}
    assert "enable_preprocessing" not in pro_calls[-1]
    assert "temperature" not in pro_calls[-1]
    assert "<happy>" in pro_calls[-1]["text"] and "[LAUGH]" in pro_calls[-1]["text"]

    # 4. Pro 422 surfaces clear access error
    class Pro422Sarvam:
        def __init__(self):
            self.text_to_speech = SimpleNamespace(convert=self._convert)

        def _convert(self, **kwargs):
            if kwargs["model"] == "bulbul:v4-pro":
                err = RuntimeError("Not enabled")
                err.status_code = 422
                raise err
            return SimpleNamespace(audios=[base64.b64encode(b"RIFF-flash-ok").decode()])

    monkeypatch.setattr(main_mod, "get_sarvam_client", lambda: Pro422Sarvam())
    r422 = client.post(
        "/api/generate",
        json={"tester_id": str(uuid.uuid4()), "language": "hi", "voice": "ritu-hi", "text": "नमस्ते Voxona"},
    )
    assert r422.status_code == 502
    assert "422" in r422.json()["detail"]
    assert "not enabled" in r422.json()["detail"].lower()


def test_elevenlabs_v3_tags_health_and_fallback(reset_state, monkeypatch):
    _, fake_sarvam = reset_state
    client = TestClient(main_mod.app)

    # 1. Stage directions like (shouting) / *laughs* stripped across ALL models; prose "(India)" kept
    raw = "<happy> (shouting) Hello Voxona (India)! [LAUGH] *sighs* <shouting> Welcome </sad> [/LAUGH]"
    pro = main_mod.prepare_text_for_model(raw, "bulbul:v4-pro")
    el_v3 = main_mod.prepare_text_for_model(raw, "eleven_v3")
    el_flash = main_mod.prepare_text_for_model(raw, "eleven_flash_v2_5")
    b_flash = main_mod.prepare_text_for_model(raw, "bulbul:v4-flash")

    for s in (pro, el_v3, el_flash, b_flash):
        assert "shouting" not in s.lower()
        assert "sighs" not in s.lower() or s is el_v3  # only allowed as bracketed tag on v3
        assert "(India)" in s

    # On ElevenLabs v3: angle tags converted to [bracket], zero '<' or '>' remain
    assert "<" not in el_v3 and ">" not in el_v3
    assert "[happy]" in el_v3 and "[laughs]" in el_v3
    assert "[shouting]" not in el_v3
    assert "[/LAUGH]" not in el_v3
    # On Flash models: zero tags remain
    assert "<" not in el_flash and "[" not in el_flash
    assert "<" not in b_flash and "[" not in b_flash

    # 2. eleven_v3 sends discrete Natural stability=0.5 and omits unsupported speed
    monkeypatch.setattr(main_mod, "get_elevenlabs_api_key", lambda: "el-key-v3")
    monkeypatch.setattr(main_mod, "CHALLENGER_MODELS", ["eleven_v3"])
    main_mod._EL_VOICE_CACHE.clear()
    captured = []

    def fake_get_ok(url, headers=None, timeout=20.0):
        if "v1/voices" in url:
            return SimpleNamespace(
                status_code=200,
                json=lambda: {"voices": [{"voice_id": "v1", "labels": {"gender": "female"}}]},
                text="",
            )
        return SimpleNamespace(status_code=200, content=b"RIFF")

    def fake_post_ok(url, params=None, headers=None, json=None, timeout=45.0):
        captured.append(json)
        return SimpleNamespace(status_code=200, content=b"ID3mp3", text="")

    monkeypatch.setattr(main_mod.httpx, "get", fake_get_ok)
    monkeypatch.setattr(main_mod.httpx, "post", fake_post_ok)
    tid = str(uuid.uuid4())
    r = client.post(
        "/api/generate",
        json={"tester_id": tid, "language": "en", "voice": "simran-en", "text": "<shout> Hello there (shouting)"},
    )
    assert r.status_code == 200
    assert captured[0]["voice_settings"]["stability"] == 0.5
    assert "speed" not in captured[0]["voice_settings"]
    assert "<" not in captured[0]["text"] and "shouting" not in captured[0]["text"].lower()
    assert "[shouts]" in captured[0]["text"]

    # 3. Health providers endpoint reports status without leaking keys
    hp = client.get("/api/health/providers")
    assert hp.status_code == 200
    assert hp.json()["elevenlabs"]["ok"] is True
    assert "el-key-v3" not in hp.text

    # 4. On 401 voices_read, falls back honestly to bulbul:v3 and records ACTUAL model ID
    monkeypatch.setattr(main_mod, "get_elevenlabs_api_key", lambda: "el-bad-key")

    def fake_get_401(url, headers=None, timeout=20.0):
        if "v1/voices" in url:
            return SimpleNamespace(
                status_code=401,
                text='{"detail":{"status":"missing_permissions","message":"missing voices_read"}}',
            )
        return SimpleNamespace(status_code=200, content=b"RIFF")

    monkeypatch.setattr(main_mod.httpx, "get", fake_get_401)
    hp_bad = client.get("/api/health/providers").json()
    assert hp_bad["elevenlabs"]["ok"] is False
    assert hp_bad["elevenlabs"]["missing_voices_read"] is True

    g_fb = client.post(
        "/api/generate",
        json={"tester_id": str(uuid.uuid4()), "language": "hi", "voice": "ritu-hi", "text": "नमस्ते Voxona"},
    )
    assert g_fb.status_code == 200
    cid_fb = g_fb.json()["comparison_id"]
    sub_fb = client.post(
        "/api/submit",
        json={
            "comparison_id": cid_fb,
            "tester_id": g_fb.json()["comparison_id"] and reset_state[0].store["comparisons"][-1]["tester_id"],
            "preferred": "left",
            "left": sample_rating(4),
            "right": sample_rating(4),
        },
    )
    assert sub_fb.status_code == 200
    assert {sub_fb.json()["left_model"], sub_fb.json()["right_model"]} == {"bulbul:v4-flash", "bulbul:v3"}
    assert any(c[2] == "bulbul:v3" for c in fake_sarvam.calls)


def test_v4_pro_anchor_shuffle_and_historical_pairs(reset_state, monkeypatch):
    fake_db, _ = reset_state
    client = TestClient(main_mod.app)

    # 1. Fair CSPRNG shuffle places v4-pro on BOTH Voice A and Voice B
    orders = {main_mod._shuffle_pair(["bulbul:v4-pro", "bulbul:v3"]) for _ in range(50)}
    assert orders == {("bulbul:v4-pro", "bulbul:v3"), ("bulbul:v3", "bulbul:v4-pro")}

    # 2. When ANCHOR_MODEL is bulbul:v4-pro, historical v4-flash vs v3 rows remain viewable in their own tab
    fake_db.store["comparisons"].append(
        {
            "id": str(uuid.uuid4()),
            "tester_id": str(uuid.uuid4()),
            "prompt_id": None,
            "voice": "ritu-hi",
            "language": "hi",
            "category": "custom",
            "custom_text": "नमस्ते Voxona",
            "left_model": "bulbul:v4-flash",
            "right_model": "bulbul:v3",
            "left_url": "https://demo/a.wav",
            "right_url": "https://demo/b.wav",
            "submitted_at": "2026-12-26T10:00:00+00:00",
            "preferred": "left",
            "ratings": {
                "bulbul:v4-flash": sample_rating(5),
                "bulbul:v3": sample_rating(3),
            },
            "tags": {"bulbul:v4-flash": [], "bulbul:v3": []},
        }
    )
    monkeypatch.setattr(main_mod, "ANCHOR_MODEL", "bulbul:v4-pro")
    monkeypatch.setattr(main_mod, "CHALLENGER_MODELS", ["bulbul:v4-flash", "bulbul:v3"])

    # No v4-pro data yet -> smart default picks highest-count pair (v4-flash vs v3, count=1) instead of empty tab
    dash_default = client.get("/api/dashboard").json()
    assert dash_default["active_pair"] == {"anchor": "bulbul:v4-flash", "challenger": "bulbul:v3"}
    assert dash_default["count"] == 1
    assert any(
        p["anchor"] == "bulbul:v4-pro" and p["challenger"] == "bulbul:v4-flash" and p["count"] == 0
        for p in dash_default["pairs"]
    )

    # Once a v4-pro pair has data, default prefers v4-pro
    fake_db.store["comparisons"].append(
        {
            "id": str(uuid.uuid4()),
            "tester_id": str(uuid.uuid4()),
            "prompt_id": None,
            "voice": "ritu-hi",
            "language": "hi",
            "category": "custom",
            "custom_text": "नमस्ते Voxona",
            "left_model": "bulbul:v4-pro",
            "right_model": "bulbul:v4-flash",
            "left_url": "https://demo/p.wav",
            "right_url": "https://demo/f.wav",
            "submitted_at": "2026-12-26T10:05:00+00:00",
            "preferred": "left",
            "ratings": {
                "bulbul:v4-pro": sample_rating(5),
                "bulbul:v4-flash": sample_rating(4),
            },
            "tags": {"bulbul:v4-pro": [], "bulbul:v4-flash": []},
        }
    )
    dash_pro = client.get("/api/dashboard").json()
    assert dash_pro["active_pair"] == {"anchor": "bulbul:v4-pro", "challenger": "bulbul:v4-flash"}
    assert dash_pro["count"] == 1
    assert dash_pro["total_comparisons"] == 2
    assert dash_pro["total_testers"] >= 1
    ov = dash_pro["overview"]
    assert ov["total_comparisons"] == 2
    assert ov["anchor_comparisons"] == 1
    pair_map = {(m["anchor"], m["challenger"]): m for m in ov["matchups"]}
    assert pair_map[("bulbul:v4-pro", "bulbul:v4-flash")]["involves_anchor"] is True
    assert pair_map[("bulbul:v4-pro", "bulbul:v4-flash")]["count"] == 1
    assert pair_map[("bulbul:v4-flash", "bulbul:v3")]["involves_anchor"] is False
    assert pair_map[("bulbul:v4-flash", "bulbul:v3")]["count"] == 1
    lb_models = {row["model"] for row in ov["models_leaderboard"]}
    assert {"bulbul:v4-pro", "bulbul:v4-flash", "bulbul:v3"}.issubset(lb_models)

    dash_hist = client.get(
        "/api/dashboard",
        params={"anchor": "bulbul:v4-flash", "challenger": "bulbul:v3"},
    ).json()
    assert dash_hist["active_pair"] == {"anchor": "bulbul:v4-flash", "challenger": "bulbul:v3"}
    assert dash_hist["count"] == 1
    assert dash_hist["winner"]["model"] == "bulbul:v4-flash"

    # 3. Verify db.py default anchor is bulbul:v4-pro when MODEL_A/MODEL_B env vars are unset
    import importlib
    old_a = os.environ.pop("MODEL_A", None)
    old_b = os.environ.pop("MODEL_B", None)
    old_c = os.environ.pop("CHALLENGER_MODELS", None)
    try:
        import app.db as db_mod
        importlib.reload(db_mod)
        assert db_mod.ANCHOR_MODEL == "bulbul:v4-pro"
        assert "bulbul:v4-flash" in db_mod.CHALLENGER_MODELS
        assert "bulbul:v3" in db_mod.CHALLENGER_MODELS
    finally:
        if old_a is not None:
            os.environ["MODEL_A"] = old_a
        if old_b is not None:
            os.environ["MODEL_B"] = old_b
        if old_c is not None:
            os.environ["CHALLENGER_MODELS"] = old_c
        importlib.reload(db_mod)


def test_bug_hunt_and_multilang(reset_state, monkeypatch):
    fake_db, fake_sarvam = reset_state
    client = TestClient(main_mod.app)

    # 1. All 11 languages return curated Bug Hunt stress tests
    for code in ["hi", "te", "ta", "kn", "ml", "bn", "gu", "mr", "pa", "od", "en"]:
        r = client.get("/api/stress-tests", params={"language": code})
        assert r.status_code == 200
        items = r.json()
        assert len(items) >= 4
        assert all({"id", "language", "category", "label", "text", "listen_for"} <= set(i.keys()) for i in items)

    # 2. Bug Hunt category persists onto comparisons row and appears in anonymized /api/bug-report
    tid = str(uuid.uuid4())
    g = client.post(
        "/api/generate",
        json={
            "tester_id": tid,
            "language": "te",
            "voice": "kavitha-te",
            "category": "numbers",
            "text": "జనవరి 15న ₹1,450 టికెట్.",
        },
    )
    assert g.status_code == 200
    assert g.json()["prompt"]["category"] == "numbers"
    cid = g.json()["comparison_id"]

    row = next(r for r in fake_db.store["comparisons"] if r["id"] == cid)
    monkeypatch.setattr(main_mod, "ANCHOR_MODEL", "bulbul:v4-flash")
    loser_side = "left" if row["left_model"] == "bulbul:v4-flash" else "right"
    winner_side = "right" if loser_side == "left" else "left"
    client.post(
        "/api/submit",
        json={
            "comparison_id": cid,
            "tester_id": tid,
            "preferred": winner_side,
            "left": sample_rating(5 if winner_side == "left" else 2),
            "right": sample_rating(5 if winner_side == "right" else 2),
            "left_tags": ["number"] if loser_side == "left" else [],
            "right_tags": ["number"] if loser_side == "right" else [],
            "note": "secret bug note",
        },
    )
    br = client.get("/api/bug-report", params={"anchor": "bulbul:v4-flash"}).json()
    assert br["count"] == 1
    assert "numbers" in br["markdown"]
    assert "number" in br["markdown"]
    assert tid not in br["markdown"]
    assert "secret bug note" not in br["markdown"]

    # 3. 3-Languages translates keeping English cues, synthesizes 3 clips, and counts as ONLY 1 daily try
    fake_sarvam.translate_calls.clear()
    fake_sarvam.calls.clear()
    tid_ml = str(uuid.uuid4())
    # Ensure ANCHOR_MODEL exists in voices.json for all languages (bulbul:v4-flash)
    ml = client.post(
        "/api/generate-multilang",
        json={
            "tester_id": tid_ml,
            "text": "<happy> Welcome to Voxona! [LAUGH]",
            "languages": ["hi", "te", "ta"],
            "gender": "female",
        },
    )
    assert ml.status_code == 200
    body = ml.json()
    assert len(body["items"]) == 3
    assert [it["language"] for it in body["items"]] == ["hi", "te", "ta"]
    assert all("<happy>" in it["translated_text"] and "[LAUGH]" in it["translated_text"] for it in body["items"])
    # Mayura never received '<happy>' or '[LAUGH]'
    assert all("<" not in c["input"] and "[" not in c["input"] for c in fake_sarvam.translate_calls)
    # Counted as ONLY 1 daily job for tid_ml (limit is 2 in test env -> remaining_today == 1)
    assert body["remaining_today"] == 1
    jobs_for_ml = [j for j in fake_db.store["custom_jobs"] if j["tester_id"] == tid_ml]
    assert len(jobs_for_ml) == 1

    # 4. Rejects duplicate-only / <2 languages and tag-only text with 400
    assert client.post(
        "/api/generate-multilang",
        json={"tester_id": tid_ml, "text": "<happy> Hi", "languages": ["hi", "hi"], "gender": "female"},
    ).status_code == 400
    assert client.post(
        "/api/generate-multilang",
        json={"tester_id": tid_ml, "text": "<happy> [LAUGH]", "languages": ["hi", "te"], "gender": "female"},
    ).status_code == 400


def test_elevenlabs_flash_language_guard(reset_state, monkeypatch):
    _, fake_sarvam = reset_state
    client = TestClient(main_mod.app)

    # eleven_flash_v2_5 only supports hi, ta, en among our 11 languages
    for lang in ("hi", "ta", "en"):
        assert main_mod._model_supports_language("eleven_flash_v2_5", lang) is True
        assert main_mod._model_supports_language("eleven_v3", lang) is True
    for lang in ("te", "kn", "ml", "bn", "gu", "mr", "pa", "od"):
        assert main_mod._model_supports_language("eleven_flash_v2_5", lang) is False
        assert main_mod._model_supports_language("eleven_v3", lang) is True

    # Even if CHALLENGER_MODELS is ["eleven_flash_v2_5"], Telugu never calls ElevenLabs Flash v2.5
    monkeypatch.setattr(main_mod, "get_elevenlabs_api_key", lambda: "el-test")
    monkeypatch.setattr(main_mod, "ANCHOR_MODEL", "bulbul:v4-pro")
    monkeypatch.setattr(main_mod, "CHALLENGER_MODELS", ["eleven_flash_v2_5"])
    el_called = []
    monkeypatch.setattr(
        main_mod.httpx,
        "post",
        lambda *a, **kw: el_called.append(a) or SimpleNamespace(status_code=400, text="unsupported_language"),
    )
    g = client.post(
        "/api/generate",
        json={"tester_id": str(uuid.uuid4()), "language": "te", "voice": "kavitha-te", "text": "నమస్కారం Voxona"},
    )
    assert g.status_code == 200
    assert el_called == []
    assert any(c[2] in ("bulbul:v4-flash", "bulbul:v3") for c in fake_sarvam.calls)

    # Defense-in-depth: unsupported_language error string is treated as fallbackable
    assert main_mod._is_elevenlabs_fallbackable_error(
        RuntimeError('400 {"detail":{"status":"unsupported_language"}}')
    ) is True


def test_intensity_tags_and_multilang_ratings(reset_state, monkeypatch):
    fake_db, fake_sarvam = reset_state
    client = TestClient(main_mod.app)

    raw = "<happy-high> Hello friend! [LAUGH--LOW] Wait... [MOANING-HIGH] that was close."

    # 1. Bulbul v4 Pro gets only valid official tags (no LOW/HIGH/MOANING spoken aloud)
    pro_text = main_mod.prepare_text_for_model(raw, "bulbul:v4-pro")
    assert "<happy>" in pro_text
    assert "[LAUGH]" in pro_text
    assert "[SIGH]" in pro_text
    assert "LOW" not in pro_text.upper()
    assert "HIGH" not in pro_text.upper()
    assert "MOANING" not in pro_text.upper()

    # 2. Flash/v3 strip all intensity tags completely
    flash_text = main_mod.prepare_text_for_model(raw, "bulbul:v4-flash")
    assert "<" not in flash_text and "[" not in flash_text
    assert "MOANING" not in flash_text.upper()
    assert "LOW" not in flash_text.upper()

    # 3. ElevenLabs v3 maps intensity nuances cleanly
    el_text = main_mod.prepare_text_for_model(raw, "eleven_v3")
    assert "[excited]" in el_text
    assert "[chuckles]" in el_text
    assert "[gasps]" in el_text
    assert "LOW" not in el_text.upper() and "MOANING" not in el_text.upper()

    # 4. Intensity adjustments produce real acoustic nudges
    pace_d, pitch_d, loud_d, has_high = main_mod._extract_intensity_adjustments(raw)
    assert has_high is True
    assert loud_d > 0 and pace_d > 0
    low_pace, _, low_loud, low_high = main_mod._extract_intensity_adjustments("[LAUGH--LOW] Haha.")
    assert low_high is False
    assert low_loud < 0 and low_pace < 0

    # 5. Mayura translation preserves level tags without sending tags to translator
    fake_sarvam.translate_calls.clear()
    translated, _, _ = main_mod._translate_preserving_tags(fake_sarvam, raw, "te")
    assert "<happy-high>" in translated
    assert "[LAUGH-LOW]" in translated
    assert "[MOANING-HIGH]" in translated
    assert all("<" not in c["input"] and "[" not in c["input"] for c in fake_sarvam.translate_calls)

    # 6. /api/multilang-rate ranks languages accurately and does NOT pollute 1v1 /api/dashboard
    tid = str(uuid.uuid4())
    res = client.post(
        "/api/multilang-rate",
        json={
            "tester_id": tid,
            "gender": "female",
            "source_text": raw,
            "ratings": {
                "hi": {"quality": 4, "language": 4, "slang": 3, "pronunciation": 4, "overall": 4},
                "te": {"quality": 5, "language": 5, "slang": 5, "pronunciation": 5, "overall": 5},
                "ta": {"quality": 3, "language": 3, "slang": 3, "pronunciation": 3, "overall": 3},
            },
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["ok"] is True
    assert body["download_unlocked"] is True
    assert body["best_language"] == "te"
    assert [r["language"] for r in body["ranking"]] == ["te", "hi", "ta"]

    # Dashboard 1v1 total_comparisons stays 0 (multilang ratings never pollute 1v1 pairs!)
    dash = client.get("/api/dashboard").json()
    assert dash["total_comparisons"] == 0
    assert dash["count"] == 0


def test_saaras_transcribe_and_accuracy_check(reset_state, monkeypatch):
    fake_db, fake_sarvam = reset_state
    client = TestClient(main_mod.app)

    stt_calls = []

    class FakeSTT:
        def __init__(self):
            self.replies = ["Hello friend welcome to Voxona"]

        def transcribe(self, **kwargs):
            stt_calls.append(kwargs)
            txt = self.replies.pop(0) if len(self.replies) > 1 else self.replies[0]
            return SimpleNamespace(
                transcript=txt,
                language_code=kwargs.get("language_code", "te-IN"),
                language_probability=0.98,
                request_id="req_stt_1",
            )

    fake_stt = FakeSTT()
    fake_sarvam.speech_to_text = fake_stt

    # 1. Tiny audio rejected cleanly with 400
    tiny = base64.b64encode(b"1234" * 5).decode()
    assert client.post("/api/transcribe", json={"audio_base64": tiny, "mime_type": "audio/webm"}).status_code == 400

    # 2. Valid audio calls saaras:v4 with codemix mode and proper language code
    audio_b64 = base64.b64encode(b"RIFF" + b"\x00" * 512).decode()
    tr = client.post(
        "/api/transcribe",
        json={"audio_base64": f"data:audio/webm;base64,{audio_b64}", "mime_type": "audio/webm;codecs=opus", "language": "te"},
    )
    assert tr.status_code == 200
    assert tr.json()["transcript"] == "Hello friend welcome to Voxona"
    assert tr.json()["language_code"] == "te"
    assert tr.json()["model"] == "saaras:v4"
    assert stt_calls[-1]["model"] == "saaras:v4"
    assert stt_calls[-1]["mode"] == "codemix"
    assert stt_calls[-1]["language_code"] == "te-IN"

    # 3. /api/check-accuracy is locked (403) before evaluation submit
    tid = str(uuid.uuid4())
    g = client.post(
        "/api/generate",
        json={"tester_id": tid, "language": "en", "voice": "simran-en", "text": "<happy> Hello friend welcome to Voxona!"},
    )
    assert g.status_code == 200
    cid = g.json()["comparison_id"]

    blocked = client.post("/api/check-accuracy", json={"comparison_id": cid, "tester_id": tid})
    assert blocked.status_code == 403

    # Submit evaluation -> unlocks pronunciation accuracy check
    sub = client.post(
        "/api/submit",
        json={
            "comparison_id": cid,
            "tester_id": tid,
            "preferred": "left",
            "left": sample_rating(5),
            "right": sample_rating(3),
            "left_tags": [],
            "right_tags": [],
            "note": "",
        },
    )
    assert sub.status_code == 200

    monkeypatch.setattr(
        main_mod.httpx,
        "get",
        lambda *a, **kw: SimpleNamespace(status_code=200, content=b"RIFF" + b"\x00" * 512),
    )
    fake_stt.replies = [
        "Hello friend welcome to Voxona",  # left: exact match
        "Hello friend something wrong",    # right: partial match
    ]
    acc = client.post("/api/check-accuracy", json={"comparison_id": cid, "tester_id": tid})
    assert acc.status_code == 200
    body = acc.json()
    assert body["stt_model"] == "saaras:v4"
    assert "<happy>" not in body["reference"]
    assert body["more_accurate"] == "left"
    assert body["left"]["accuracy"] == 100.0
    assert body["right"]["accuracy"] < 80.0

    # Cached result is served immediately by /api/dashboard-accuracy with zero tester_id leakage
    row = next(r for r in fake_db.store["comparisons"] if r["id"] == cid)
    da = client.get(
        "/api/dashboard-accuracy",
        params={"anchor": row["left_model"], "challenger": row["right_model"]},
    )
    assert da.status_code == 200
    dbody = da.json()
    assert dbody["checked_count"] == 1
    assert dbody["anchor_avg_accuracy"] == 100.0
    assert dbody["more_accurate"] == row["left_model"]
    assert tid not in str(dbody)


def test_dashboard_fairness_rules(reset_state, monkeypatch):
    fake_db, _ = reset_state
    client = TestClient(main_mod.app)
    monkeypatch.setattr(main_mod, "ANCHOR_MODEL", "bulbul:v4-pro")
    monkeypatch.setattr(main_mod, "CHALLENGER_MODELS", ["bulbul:v4-flash"])

    # 1. Both rated low (<= 2.0/5) -> no trophy winner crowned ("both_low")
    fake_db.store["comparisons"].append(
        {
            "id": str(uuid.uuid4()),
            "tester_id": str(uuid.uuid4()),
            "prompt_id": None,
            "language": "en",
            "category": "custom",
            "custom_text": "Low score test",
            "voice": "simran-en",
            "left_model": "bulbul:v4-pro",
            "right_model": "bulbul:v4-flash",
            "preferred": "bulbul:v4-pro",
            "submitted_at": "2026-12-28T01:00:00+00:00",
            "ratings": {
                "bulbul:v4-pro": sample_rating(2),
                "bulbul:v4-flash": sample_rating(1),
            },
            "tags": {"bulbul:v4-pro": [], "bulbul:v4-flash": []},
        }
    )
    d_low = client.get("/api/dashboard").json()
    assert d_low["winner"]["model"] is None
    assert d_low["winner"]["based_on"] == "both_low"
    assert "below 2.8" in d_low["winner"]["reason"]

    # 2. Split verdict: v4-flash has higher win_rate (2/3 picks) while v4-pro has higher overall stars
    fake_db.store["comparisons"].clear()
    rows = [
        ("bulbul:v4-flash", 3, 4),
        ("bulbul:v4-flash", 3, 4),
        ("bulbul:v4-pro", 5, 2),
    ]
    for idx, (pref, pro_star, flash_star) in enumerate(rows):
        fake_db.store["comparisons"].append(
            {
                "id": str(uuid.uuid4()),
                "tester_id": str(uuid.uuid4()),
                "prompt_id": None,
                "language": "en",
                "category": "custom",
                "custom_text": f"Split test {idx}",
                "voice": "simran-en",
                "left_model": "bulbul:v4-pro",
                "right_model": "bulbul:v4-flash",
                "preferred": pref,
                "submitted_at": f"2026-12-28T02:0{idx}:00+00:00",
                "ratings": {
                    "bulbul:v4-pro": sample_rating(pro_star),
                    "bulbul:v4-flash": sample_rating(flash_star),
                },
                "tags": {"bulbul:v4-pro": [], "bulbul:v4-flash": []},
            }
        )
    d_split = client.get("/api/dashboard").json()
    assert d_split["winner"]["model"] is None
    assert d_split["winner"]["based_on"] == "split"
    assert "direct picks" in d_split["winner"]["reason"]
    assert "star average" in d_split["winner"]["reason"]








