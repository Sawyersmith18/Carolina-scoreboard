"""Build the dashboard from data/*.csv.

Writes
  site/data/dashboard-data.js   window.CC_DATA = {...}  (events, rounds with hole arrays, matches)
  dist/index.html               one self-contained file: page + data + libraries + map + photo inlined

site/index.html works on its own (double-click it): it loads the same files with <script src>.
dist/index.html is the one to share, email or publish.

Usage:  python scripts/build_site.py            (from the repo root)
"""
import base64, csv, json, os, re, sys
from collections import defaultdict
from datetime import datetime, timezone

ROOT = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA, SITE, DIST = (os.path.join(ROOT, d) for d in ("data", "site", "dist"))


def rows(name):
    with open(os.path.join(DATA, name), newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def num(v):
    if v in (None, ""): return None
    try:
        f = float(v)
        return int(f) if f.is_integer() else round(f, 2)
    except ValueError:
        return v


FIELD_SIZES = (json.load(open(os.path.join(ROOT, "raw", "field_sizes.json"), encoding="utf-8")).get("events", {})
               if os.path.exists(os.path.join(ROOT, "raw", "field_sizes.json")) else {})
events = []
for e in rows("events.csv"):
    rs = [num(e[k]) for k in ("r1", "r2", "r3", "r4") if e[k] != ""]
    events.append({
        "id": e["event_id"], "d": e["date"], "end": e["end"], "dp": e.get("date_precision") or "day",
        "era": e["era"], "cat": e["category"], "tt": e.get("team_type", ""), "tour": e["tour"], "status": e["status"],
        "ev": e["event"], "course": e["course"], "loc": e["location"], "city": e.get("city", ""), "st": e.get("state", ""),
        "ctry": e.get("country", ""), "iso": num(e.get("iso_n", "")), "season": e["season"],
        "pos": e["position"], "pn": num(e["pos_num"]), "mc": e["made_cut"], "win": e["win"] == "Y",
        "field": num(e["field_size"]), "r": rs, "tot": num(e["total"]), "tp": num(e["to_par"]),
        "usd": num(e["money_usd"]), "eur": num(e["money_eur"]), "partner": e["partner"], "lvl": e["data_level"],
        "note": e["note"], "src": e["source"], "url": e["source_url"], "mr": e.get("match_record", ""),
        "ll": [num(e["lat"]), num(e["lon"])] if e.get("lat") else None,
    })
    a36 = (FIELD_SIZES.get(e["event_id"]) or {}).get("after36")
    if a36: events[-1]["a36"] = a36

holes = defaultdict(list)
for h in rows("holes.csv"):
    holes[(h["event_id"], h["round"])].append(h)

rounds = []
for r in rows("rounds.csv"):
    hs = sorted(holes.get((r["event_id"], r["round"]), []), key=lambda h: int(h["hole"]))
    item = {"id": r["event_id"], "rn": int(r["round"]), "sc": num(r["score"]), "par": num(r["par"]), "tp": num(r["to_par"]),
            "team": r["team_score"] == "Y", "course": r["course"], "src": r["source"]}
    for k in ("putts", "gir", "fairways", "fairways_possible", "sg_total", "sg_ott", "sg_app", "sg_arg", "sg_putt"):
        if r[k] != "": item[k] = num(r[k])
    if len(hs) == 18:
        item["p"] = "".join(h["par"] for h in hs)
        item["s"] = ",".join(h["score"] for h in hs)
        if all(h["yards"] for h in hs): item["y"] = ",".join(h["yards"] for h in hs)
        if any(h["putts"] for h in hs): item["pu"] = ",".join(h["putts"] for h in hs)
        if any(h["gir"] for h in hs): item["gi"] = "".join(h["gir"] or "-" for h in hs)
        if any(h["fairway"] for h in hs): item["fw"] = "".join(h["fairway"] or "-" for h in hs)
    rounds.append(item)

matches = [{k: m[k] for k in ("match_id", "event_id", "date", "event", "season", "match_round", "opponent", "opponent_team",
                               "result", "outcome", "team_result", "team_score", "source", "source_url")}
           for m in rows("matches.csv")]

built = datetime.now(timezone.utc).strftime("%Y-%m-%d")
def raw_json(name, default):
    path = os.path.join(ROOT, "raw", name)
    return json.load(open(path, encoding="utf-8")) if os.path.exists(path) else default


up = raw_json("upcoming.json", {})
upcoming = sorted((x for k, v in up.items() if k != "checked" for x in v if x.get("start", "") >= built), key=lambda x: x["start"])
model = None
try:
    with open(os.path.join(ROOT, "data", "model.json"), encoding="utf-8") as f: model = json.load(f)
except FileNotFoundError: pass
field_rounds = []
if os.path.exists(os.path.join(ROOT, "data", "field_rounds.csv")):
    field_rounds = [{"id": r["event_id"], "rn": int(r["round"]), "n": int(r["players"]), "m": float(r["field_mean"]), "sd": float(r["field_sd"]),
                     "sg": float(r["sg_field"]) if r["sg_field"] else None, "w": r.get("her_wave", ""),
                     "g": float(r["wave_gain"]) if r.get("wave_gain") else None} for r in rows("field_rounds.csv")]
field_holes = {}
if os.path.exists(os.path.join(ROOT, "data", "field_holes.csv")):
    for r in rows("field_holes.csv"):
        field_holes.setdefault(f'{r["event_id"]}|{r["round"]}', [None] * 18)[int(r["hole"]) - 1] = float(r["field_to_par"])
def data_json(name, default):
    p_ = os.path.join(ROOT, "data", name)
    return json.load(open(p_, encoding="utf-8")) if os.path.exists(p_) else default
h2h = [[v["name"], [[eid] + x for eid, x in v["ev"].items()]] for v in data_json("field_h2h.json", {}).values()]
def rolex_avgs():
    """Average points against rank, from the latest week that has points (a snapshot saved from the browser).
    The shape of that curve barely moves, so one snapshot every few months is enough to turn a projected
    average into a rank; the weekly ranks themselves come from the LET list and LPGA.com."""
    import gzip as _gz
    d = os.path.join(ROOT, "raw", "rolex_weeks")
    if not os.path.isdir(d): return None
    for fn in sorted(os.listdir(d), reverse=True):
        with _gz.open(os.path.join(d, fn), "rt", encoding="utf-8") as g: wk = json.load(g)
        if wk.get("avg_curve"):
            return {"week": wk.get("week", fn[:10]), "avg": sorted(wk["avg_curve"], reverse=True)}
        if any(r[3] for r in wk.get("rows", [])):
            return {"week": wk.get("week", fn[:10]), "avg": sorted((r[3] or 0 for r in wk.get("rows", [])), reverse=True)}
    return None


def lpga_stats():
    """LPGA season stat tables, trimmed to the numbers the dashboard uses."""
    keep = {"sg": ["strokes_gained_average", "strokes_gained_tee_to_green_average", "strokes_gained_off_the_tee_average", "strokes_gained_approach_the_green_average",
                   "strokes_gained_around_the_green_average", "strokes_gained_putting_average"],
            "drive": ["drive_distance_average"], "gir": ["greens_in_regulation_percentage"], "sand": ["sand_save_percentage"],
            "putts": ["putts_per_round_average"], "scoring": ["scoring_average_per_round", "scoring_rounds_played"]}
    out = {}
    d = os.path.join(ROOT, "raw", "lpga_stats")
    if not os.path.isdir(d): return None
    for fn in sorted(os.listdir(d)):
        js = json.load(open(os.path.join(d, fn), encoding="utf-8"))
        out[str(js["season"])] = {k: {"title": t["title"], "cols": keep.get(k, []), "rows": [[n, [v.get(c) for c in keep.get(k, [])]] for n, v in t["rows"]]}
                                  for k, t in js.get("tables", {}).items()}
    return out or None
payload = {"field": {"rounds": field_rounds, "holes": field_holes, "h2h": h2h, "bounce": data_json("field_summary.json", {}).get("bounce", {}),
                     "status": raw_json("field_status.json", {})},
           "schedule": raw_json("schedule_2027.json", {}), "olympics": raw_json("olympics.json", {}), "rolex_points": raw_json("rolex_points.json", {}), "rivalry": raw_json("rivalry.json", {"rounds": []}), "let_oom": raw_json("let_oom_2026.json", {}), "schedule_let": raw_json("schedule_let.json", {}),
           "cme_by_event": [{"key": e["key"], "pts": e["cme"]} for e in raw_json("lpga_events.json", []) if e.get("cme") and not e["key"].startswith("GLBI")], "rankings": raw_json("rankings.json", {}), "insights": data_json("insights.json", None), "rolex_events": raw_json("rolex_events.json", None), "lpga_stats": lpga_stats(), "rolex_avgs": rolex_avgs(), "model": model, "ratings": (json.load(open(os.path.join(ROOT, "data", "ratings.json"), encoding="utf-8")) if os.path.exists(os.path.join(ROOT, "data", "ratings.json")) else None), "built": built, "events": events, "rounds": rounds, "matches": matches, "upcoming": upcoming,
           "upcoming_checked": up.get("checked", {}), "standings": raw_json("standings.json", {}),
           "weather": raw_json("weather.json", {}), "notes": raw_json("notes.json", {})}
# "Updated" moves only when the content does, so a run with nothing new rebuilds an identical page (and skips deploying)
import hashlib
_stamp_p = os.path.join(ROOT, "data", "build_stamp.json")
_h = hashlib.sha256(json.dumps({**payload, "built": ""}, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
_site_h = hashlib.sha256("".join(open(os.path.join(SITE, f), encoding="utf-8").read() for f in ("index.html", "app.js", "styles.css")).encode()).hexdigest()
_old = json.load(open(_stamp_p)) if os.path.exists(_stamp_p) else {}
if _old.get("data") == _h and _old.get("site") == _site_h and _old.get("built"):
    payload["built"] = _old["built"]
else:
    json.dump({"data": _h, "site": _site_h, "built": payload["built"]}, open(_stamp_p, "w"))
os.makedirs(os.path.join(SITE, "data"), exist_ok=True)
with open(os.path.join(SITE, "data", "dashboard-data.js"), "w", encoding="utf-8") as f:
    f.write("window.CC_DATA=" + json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + ";\n")

# ---- single-file build: inline local scripts, stylesheet and the portrait ----
html = open(os.path.join(SITE, "index.html"), encoding="utf-8").read()


def inline_script(m):
    src = m.group(1)
    if src.startswith("http"): return m.group(0)
    code = open(os.path.join(SITE, src), encoding="utf-8").read().replace("</script", "<\\/script")
    return "<script>\n" + code + "\n</script>"


html = re.sub(r'<script src="([^"]+)"></script>', inline_script, html)
html = re.sub(r'<link rel="stylesheet" href="(styles\.css)">',
              lambda m: "<style>\n" + open(os.path.join(SITE, m.group(1)), encoding="utf-8").read() + "\n</style>", html)
img = base64.b64encode(open(os.path.join(SITE, "img", "carolina.jpg"), "rb").read()).decode()
html = html.replace('src="img/carolina.jpg"', 'src="data:image/jpeg;base64,' + img + '"')
os.makedirs(DIST, exist_ok=True)
with open(os.path.join(DIST, "index.html"), "w", encoding="utf-8") as f:
    f.write(html)
print(f"dashboard: {len(events)} events, {len(rounds)} rounds, {len(matches)} matches -> dist/index.html "
      f"({os.path.getsize(os.path.join(DIST, 'index.html')) // 1024} KB)")
