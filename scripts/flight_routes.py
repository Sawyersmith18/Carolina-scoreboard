"""Recorded flight routes: raw/flights.json says how she actually got to an event, e.g.
    {"trips": [{"to": "<event_id>", "route": ["St. Petersburg, FL", "ORD", "EWR", "RAK"], "note": "..."}]}
A trip can instead say where she went after an event, e.g. home:
    {"from": "<event_id>", "route": ["RAK", "EWR", "ORD", "Inverness, IL"]}   (stored under the key "after:<event_id>")
Each stop is a home base name (player.json "home_bases", or raw/home_bases.json) or an airport code from
scripts/airports.json. The Travel widget (insights.py) and the flight map (build_site.py) follow these routes
instead of a straight line from the previous event."""
import json, os

HERE = os.path.dirname(os.path.abspath(__file__))


def _json(path, default):
    try:
        with open(path, encoding="utf-8") as f: return json.load(f)
    except (FileNotFoundError, ValueError):
        return default


def home_bases(root):
    cfg = _json(os.path.join(root, "player.json"), {})
    return cfg.get("home_bases") or _json(os.path.join(root, "raw", "home_bases.json"), {}).get("bases", [])


def load(root, log=print):
    """{event_id: [{"name", "lat", "lon", "tz", "ctry", "kind": "home" | "via", "code"?}]}"""
    trips = _json(os.path.join(root, "raw", "flights.json"), {}).get("trips", [])
    if not trips: return {}
    air = {k: v for k, v in _json(os.path.join(HERE, "airports.json"), {}).items() if not k.startswith("_")}
    homes = home_bases(root)
    out = {}
    for t in trips:
        pts = []
        for s in t.get("route", []):
            s_ = str(s).strip()
            hb = next((b for b in homes if b["name"].lower() == s_.lower() or b["name"].split(",")[0].lower() == s_.lower()), None)
            if hb:
                pts.append({"name": hb["name"], "lat": hb["lat"], "lon": hb["lon"], "tz": hb.get("tz"), "ctry": hb.get("ctry"), "kind": "home"})
            elif s_.upper() in air:
                n, la, lo, tz, c = air[s_.upper()]
                pts.append({"name": f"{n} ({s_.upper()})", "code": s_.upper(), "lat": la, "lon": lo, "tz": tz, "ctry": c, "kind": "via"})
            else:
                log(f"flights.json: unknown stop {s_!r} on the way to {t.get('to') or 'home from ' + str(t.get('from'))}; add it to scripts/airports.json or the home bases")
        if t.get("to") and pts: out[t["to"]] = pts
        elif t.get("from") and pts: out["after:" + t["from"]] = pts
    return out
