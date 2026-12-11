#!/usr/bin/env python3
"""
TOTL sound effects from ElevenLabs (v0.3.71).

Reads sounds/sfx-list.json and makes each sound into public/audio/sfx/<id>.mp3.
What was made, from which prompt, is kept in sounds/generated.json: a sound is only
requested again when its prompt, length, loop, model or format changes (or with --force),
so running this twice never spends credits twice.

The ElevenLabs request is the one from TMB-Story's tmbaudio/elevenlabs.py (the same
discipline: the key is read from the environment, here only, and never printed or written).

  python3 scripts/sounds.py plan                 # what would be made (free, no request)
  python3 scripts/sounds.py generate             # make the missing / changed ones
  python3 scripts/sounds.py generate --force     # make them all again
  python3 scripts/sounds.py generate --only rapid-gun-shot,paint-splat
"""
import argparse
import hashlib
import json
import os
import sys
import time
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIST = os.path.join(ROOT, "sounds", "sfx-list.json")
RECORD = os.path.join(ROOT, "sounds", "generated.json")
OUT_DIR = os.path.join(ROOT, "public", "audio", "sfx")
SFX_API = "https://api.elevenlabs.io/v1/sound-generation"
RETRYABLE = (429, 500, 502, 503, 504)
ATTEMPTS = 4


def load_json(path, fallback):
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh)
    except FileNotFoundError:
        return fallback


def save_json(path, data):
    tmp = path + ".part"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=2, sort_keys=True)
        fh.write("\n")
    os.replace(tmp, path)


def plans(spec):
    """Every sound in the list, with its settings filled in and its fingerprint."""
    seen = set()
    out = []
    for s in spec["sounds"]:
        sid = s["id"]
        if sid in seen:
            raise SystemExit("sfx-list.json: '%s' is listed twice" % sid)
        seen.add(sid)
        if not s.get("prompt"):
            raise SystemExit("sfx-list.json: '%s' has no prompt (refusing to invent one)" % sid)
        secs = s.get("seconds")
        if secs is not None and not (0.5 <= float(secs) <= 30):
            # ElevenLabs refuses these (HTTP 422): caught here, before any request
            raise SystemExit("sfx-list.json: '%s' asks for %ss; ElevenLabs allows 0.5-30" % (sid, secs))
        p = {
            "id": sid,
            "group": s.get("group", ""),
            "prompt": s["prompt"],
            "seconds": secs,
            "loop": bool(s.get("loop", False)),
            "model": s.get("model", spec.get("model")),
            "outputFormat": s.get("outputFormat", spec.get("outputFormat", "mp3_44100_128")),
            "promptInfluence": s.get("promptInfluence", spec.get("promptInfluence", 0.3)),
        }
        key = json.dumps({k: p[k] for k in ("prompt", "seconds", "loop", "model", "outputFormat", "promptInfluence")}, sort_keys=True)
        p["fingerprint"] = hashlib.sha256(key.encode("utf-8")).hexdigest()[:16]
        out.append(p)
    return out


def needs(p, record, force):
    """Why this sound must be made, or None when the file on disk is current."""
    if force:
        return "forced"
    path = os.path.join(OUT_DIR, p["id"] + ".mp3")
    if not os.path.exists(path):
        return "missing"
    had = record.get(p["id"])
    if not had or had.get("fingerprint") != p["fingerprint"]:
        return "changed"
    return None


def api_key():
    k = os.environ.get("ELEVENLABS_API_KEY", "").strip()
    if not k:
        raise SystemExit("ELEVENLABS_API_KEY is not set (it is a repository secret; run this from the Action)")
    return k


def request(p, timeout=180):
    """One sound. Returns (audio bytes, credits ElevenLabs charged or None)."""
    url = "%s?output_format=%s" % (SFX_API, p["outputFormat"])
    body = {"text": p["prompt"], "prompt_influence": p["promptInfluence"]}
    if p["seconds"] is not None:
        body["duration_seconds"] = float(p["seconds"])
    if p["loop"]:
        body["loop"] = True
    if p["model"]:
        body["model_id"] = p["model"]
    req = urllib.request.Request(url, data=json.dumps(body).encode("utf-8"), method="POST")
    req.add_header("Content-Type", "application/json")
    req.add_header("Accept", "audio/mpeg")
    req.add_header("xi-api-key", api_key())   # never logged
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = resp.read()
        cost = resp.headers.get("character-cost")
    if not data:
        raise RuntimeError("empty audio response")
    return data, (int(float(cost)) if cost else None)


def make(p, send=request, sleep=time.sleep):
    """One sound with retries (only for the kinds of failure a retry can fix)."""
    for attempt in range(1, ATTEMPTS + 1):
        try:
            return send(p)
        except urllib.error.HTTPError as exc:
            if exc.code in (401, 403):
                raise RuntimeError("ElevenLabs refused the key (HTTP %d): check the ELEVENLABS_API_KEY secret" % exc.code)
            if exc.code in (400, 422):
                raise RuntimeError("ElevenLabs rejected '%s' (HTTP %d): the request is wrong, so it was not retried" % (p["id"], exc.code))
            if exc.code not in RETRYABLE or attempt == ATTEMPTS:
                raise RuntimeError("HTTP %d after %d attempt(s) for '%s'" % (exc.code, attempt, p["id"]))
        except (urllib.error.URLError, TimeoutError) as exc:
            if attempt == ATTEMPTS:
                raise RuntimeError("%s after %d attempt(s) for '%s'" % (exc, attempt, p["id"]))
        sleep(2 * 2 ** (attempt - 1))


def main(argv=None, send=request):
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["plan", "generate"])
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--only", default="", help="comma-separated ids")
    a = ap.parse_args(argv)

    spec = load_json(LIST, None)
    if spec is None:
        raise SystemExit("sounds/sfx-list.json is missing")
    record = load_json(RECORD, {})
    every = plans(spec)
    only = {s.strip() for s in a.only.split(",") if s.strip()}
    unknown = only - {p["id"] for p in every}
    if unknown:
        raise SystemExit("not in sfx-list.json: %s" % ", ".join(sorted(unknown)))
    todo = [(p, why) for p in every if (not only or p["id"] in only) for why in [needs(p, record, a.force)] if why]

    secs = sum(float(p["seconds"] or 3) for p, _ in todo)
    print("%d sound(s) in the list, %d to make (%.1f s of audio)" % (len(every), len(todo), secs))
    for p, why in todo:
        print("  %-18s %-8s %5ss%s  %s" % (p["id"], why, p["seconds"], " loop" if p["loop"] else "     ", p["prompt"][:70]))
    if a.cmd == "plan" or not todo:
        return 0

    os.makedirs(OUT_DIR, exist_ok=True)
    made, failed, spent = 0, [], 0
    for p, why in todo:
        try:
            data, cost = make(p, send)
        except RuntimeError as exc:
            print("  FAILED %s: %s" % (p["id"], exc))
            failed.append(p["id"])
            if "refused the key" in str(exc):
                break   # every other request would be refused too
            continue
        path = os.path.join(OUT_DIR, p["id"] + ".mp3")
        with open(path + ".part", "wb") as fh:
            fh.write(data)
        os.replace(path + ".part", path)
        record[p["id"]] = {k: p[k] for k in ("fingerprint", "prompt", "seconds", "loop", "model", "outputFormat", "promptInfluence")}
        record[p["id"]]["credits"] = cost
        record[p["id"]]["made"] = time.strftime("%Y-%m-%d")
        save_json(RECORD, record)   # after EVERY sound: a later failure never loses one already paid for
        made += 1
        spent += cost or 0
        print("  made %-18s %6d bytes  %s credits" % (p["id"], len(data), cost if cost is not None else "?"))
    print("made %d, failed %d, credits charged %d" % (made, len(failed), spent))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
