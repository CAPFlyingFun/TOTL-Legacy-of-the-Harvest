#!/usr/bin/env python3
"""Offline tests for scripts/sounds.py: a fake ElevenLabs, never a real request, never a credit."""
import json
import os
import shutil
import sys
import tempfile
import urllib.error

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sounds  # noqa: E402


def setup(spec):
    d = tempfile.mkdtemp()
    os.makedirs(os.path.join(d, "sounds"))
    sounds.LIST = os.path.join(d, "sounds", "sfx-list.json")
    sounds.RECORD = os.path.join(d, "sounds", "generated.json")
    sounds.OUT_DIR = os.path.join(d, "public", "audio", "sfx")
    with open(sounds.LIST, "w") as fh:
        json.dump(spec, fh)
    return d


SPEC = {"model": "m", "outputFormat": "mp3_44100_128", "promptInfluence": 0.5, "sounds": [
    {"id": "a", "prompt": "pop", "seconds": 0.5},
    {"id": "b", "prompt": "hum", "seconds": 4, "loop": True},
]}


def test_makes_only_what_is_missing_or_changed():
    d = setup(SPEC)
    calls = []
    fake = lambda p: (calls.append(p["id"]) or b"ID3audio", 20)
    assert sounds.main(["generate"], send=fake) == 0 and calls == ["a", "b"]
    assert sounds.main(["generate"], send=fake) == 0 and calls == ["a", "b"]   # nothing new: no request
    spec = json.loads(json.dumps(SPEC)); spec["sounds"][1]["prompt"] = "louder hum"
    with open(sounds.LIST, "w") as fh:
        json.dump(spec, fh)
    assert sounds.main(["generate"], send=fake) == 0 and calls == ["a", "b", "b"]   # only the changed one
    rec = json.load(open(sounds.RECORD))
    assert rec["b"]["prompt"] == "louder hum" and rec["b"]["credits"] == 20 and rec["b"]["loop"] is True
    shutil.rmtree(d)


def test_a_failure_keeps_what_was_already_made():
    d = setup(SPEC)
    def fake(p):
        if p["id"] == "b":
            raise urllib.error.HTTPError("u", 422, "bad", {}, None)
        return b"ID3audio", 10
    assert sounds.main(["generate"], send=fake) == 1
    assert os.path.exists(os.path.join(sounds.OUT_DIR, "a.mp3"))
    assert "a" in json.load(open(sounds.RECORD)) and "b" not in json.load(open(sounds.RECORD))
    shutil.rmtree(d)


def test_plan_never_requests():
    d = setup(SPEC)
    def fake(p):
        raise AssertionError("plan must not request")
    assert sounds.main(["plan"], send=fake) == 0
    shutil.rmtree(d)


def test_bad_length_is_caught_before_any_request():
    d = setup({"sounds": [{"id": "x", "prompt": "boom", "seconds": 45}]})
    try:
        sounds.main(["plan"]); raise AssertionError("should refuse")
    except SystemExit as e:
        assert "0.5-30" in str(e)
    shutil.rmtree(d)


def test_the_real_list_is_valid():
    real = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "sounds", "sfx-list.json")
    ps = sounds.plans(json.load(open(real)))
    assert len(ps) == len({p["id"] for p in ps}) > 0


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn(); print("ok", name)
