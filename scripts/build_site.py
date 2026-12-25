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
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import player as _player
CFG = _player.load(ROOT)   # {} for Carolina: every overlay below is then a no-op


def site_file(name):
    """A page file with this player's overlays from player.json applied (site.replace / site.hide / site.move / site.css)."""
    txt = open(os.path.join(SITE, name), encoding="utf-8").read()
    if name == "planner.js":
        # Shared LET calendar labels for both single-file dashboards.
        with open(os.path.join(ROOT, "scripts", "let_planner_labels.json"), encoding="utf-8") as labels:
            for old, new in json.load(labels):
                if txt.count(old) != 1:
                    raise ValueError(f"Planner calendar template changed near {old[:40]}")
                txt = txt.replace(old, new)
    S = CFG.get("site", {})
    for f, old, new in S.get("replace", []):
        if f == name:
            if old not in txt: print(f"WARNING: player.json replace not found in {name}: {old[:60]!r}")
            txt = txt.replace(old, new)
    if name == "index.html":
        for sec, after in S.get("move", []):
            txt = _move_section(txt, sec, after)
    if name == "styles.css":
        hide = S.get("hide", [])
        if hide: txt += "\n/* player.json: hidden */\n" + ",".join(h if h[0] in "#.[" else "#" + h for h in hide) + "{display:none!important}\n"
        if S.get("css"): txt += "\n/* player.json */\n" + S["css"] + "\n"
        # Temporarily hide Caroline’s LA28 shortcut while the ranking data is sparse.
        if CFG.get("name") == "Caroline Smith":
            txt += "\n#jump button[data-jump=olympics]{display:none!important}\n"
    return txt


def _section_span(txt, sec):
    m = re.search(r'<section\b[^>]*\bid="%s"' % re.escape(sec), txt)
    if not m: return None
    depth, i = 0, m.start()
    for t in re.finditer(r"<(/?)section\b", txt[m.start():]):
        depth += -1 if t.group(1) else 1
        if depth == 0:
            end = m.start() + t.end() + txt[m.start() + t.end():].index(">") + 1
            return m.start(), end
    return None


def _move_section(txt, sec, after):
    a, b = _section_span(txt, sec) or (None, None)
    if a is None: print("WARNING: section not found:", sec); return txt
    block = txt[a:b]; txt = txt[:a] + txt[b:]
    span = _section_span(txt, after)
    if not span: print("WARNING: section not found:", after); return txt[:a] + block + txt[a:]
    return txt[:span[1]] + "\n" + block + txt[span[1]:]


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
    rs = [num(e[k]) for k in ("r1", "r2", "r3", "r4", "r5", "r6") if e.get(k) not in (None, "")]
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
    if e.get("local") == "Y": events[-1]["lj"] = 1   # local junior day: counts in titles, finishes and rounds, not in strokes against the field, the model or travel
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
    elif len(hs) == 9 or (item["sc"] and item["sc"] < 60):   # a 9-hole round: kept out of 18-hole stats (none for Carolina)
        item["n9"] = 1
        if len(hs) == 9:
            item["start9"] = int(hs[0]["hole"])
            item["p9"] = "".join(h["par"] for h in hs)
            item["s9"] = ",".join(h["score"] for h in hs)
            if all(h["yards"] for h in hs): item["y9"] = ",".join(h["yards"] for h in hs)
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
let_schedule = raw_json("schedule_let_2027.json", {})
if let_schedule:
    # The planner also allows weeks and locations that cannot support a course prediction.
    let_schedule["events"] = [e for e in let_schedule["events"] if not e.get("week_only") and e.get("course") != "TBC"]
# player.json "site": {"predictor": "course"} = this page gets the Course predictor and nothing else that runs on the ratings.
# Its schedules come from the shared repository (CC_SHARED) and stay out of D.schedule, which would switch other widgets on.
PREDICTOR_ONLY = CFG.get("site", {}).get("predictor") == "course"
def shared_json(name):
    p_ = os.path.join(os.environ.get("CC_SHARED") or ROOT, "raw", name)
    return json.load(open(p_, encoding="utf-8")) if os.path.exists(p_) else {}
def predictor_data():
    """The predictor's own data, trimmed to the LPGA and LET fields its cut chances use."""
    sk, rt = data_json("skill.json", None), data_json("ratings.json", None)
    if sk: sk = {**sk, "compare": {}, "partners": None, "her": {**sk["her"], "series": []}}
    if rt: rt = {**rt, "events": {k: v for k, v in rt["events"].items() if v["tour"] in ("LPGA", "LET")}, "upcoming": []}
    sl = shared_json("schedule_let_2027.json")
    if sl: sl["events"] = [e for e in sl["events"] if not e.get("week_only") and e.get("course") != "TBC"]
    return {"skill": sk, "ratings": rt, "predictor_only": True, "predict_schedule": {"schedule": shared_json("schedule_2027.json"), "schedule_let": sl, "schedule_epson": shared_json("schedule_epson.json")}}
payload = {"leaderboards": __import__("leaderboards").build(ROOT, events, CFG) if CFG.get("site", {}).get("leaderboards", True) else {}, "field": {"comparison": data_json("field_comparison.json", None), "rounds": field_rounds, "holes": field_holes, "h2h": h2h, "bounce": data_json("field_summary.json", {}).get("bounce", {}),
                     "status": raw_json("field_status.json", {})},
           "schedule": raw_json("schedule_2027.json", {}), "schedule_epson": raw_json("schedule_epson.json", None), "planner": json.load(open(os.path.join(ROOT, "scripts", "planner_2027.json"), encoding="utf-8")) if os.path.exists(os.path.join(ROOT, "scripts", "planner_2027.json")) else None, "player_name": CFG.get("name") or "Carolina López-Chacarra", "home_bases": CFG.get("home_bases") or raw_json("home_bases.json", {}).get("bases", []), "routes": __import__("flight_routes").load(ROOT, print), "olympics": raw_json("olympics.json", {}), "rolex_points": raw_json("rolex_points.json", {}), "rivalry": raw_json("rivalry.json", {"rounds": []}), "let_oom": raw_json("let_oom_2026.json", {}), "schedule_let": let_schedule,
           "cme_by_event": [{"key": e["key"], "pts": e["cme"]} for e in raw_json("lpga_events.json", []) if e.get("cme") and not e["key"].startswith("GLBI")], "rankings": raw_json("rankings.json", {}), "insights": data_json("insights.json", None), "skill": data_json("skill.json", None), "next_tee": raw_json("next_tee.json", None), "rolex_events": raw_json("rolex_events.json", None), "lpga_stats": lpga_stats(), "rolex_avgs": rolex_avgs(), "model": model, "ratings": (json.load(open(os.path.join(ROOT, "data", "ratings.json"), encoding="utf-8")) if os.path.exists(os.path.join(ROOT, "data", "ratings.json")) else None), "built": built, "events": events, "rounds": rounds, "matches": matches, "short": [{"id": r["event_id"], "rn": int(r["round"]), "sc": int(r["score"])} for r in rows("short_rounds.csv")] if os.path.exists(os.path.join(ROOT, "data", "short_rounds.csv")) else [], "upcoming": upcoming,
           "upcoming_checked": up.get("checked", {}), "standings": raw_json("standings.json", {}),
           "weather": raw_json("weather.json", {}), "notes": raw_json("notes.json", {}),
           "grass": __import__("grass").for_events(rows("events.csv")), "architects": __import__("architects").for_page(ROOT, rows("events.csv")), "maps": __import__("hole_maps").for_page(ROOT, rows("events.csv"), rows("holes.csv"), rows("rounds.csv"))}
if PREDICTOR_ONLY: payload.update(predictor_data())
# the planner's "Will she get in?" badges: her status on each tour against how deep 2026 fields went
try:
    payload["entry"] = __import__("entry_odds").compute(ROOT, payload.get("planner"))
except Exception as _ex:   # noqa: BLE001
    print(f"entry odds: skipped ({_ex})"); payload["entry"] = None
# Tour status by season: each season's status is kept in data/status_seasons.json, so past years stay viewable
try:
    _sp = os.path.join(ROOT, "data", "status_seasons.json")
    _ss = json.load(open(_sp, encoding="utf-8")) if os.path.exists(_sp) else {}
    _stand = payload.get("standings") or {}
    if _stand.get("items"):   # the hand-copied season-end standings (with the LPGA stats) belong to their season
        _y = str(_stand.get("season") or (_stand.get("as_of") or "")[:4])
        _ss[_y] = {"as_of": _stand.get("as_of"), "final": True, "tours": {}}
        for it in _stand["items"]:
            _ss[_y]["tours"].setdefault(it["tour"], {"lines": []})["lines"].append({k: it.get(k) for k in ("k", "v", "s", "url")})
    _en = payload.get("entry")
    if _en and _en.get("status"):
        _y = str(_en.get("season"))
        _ss[_y] = {"as_of": _en.get("as_of"), "final": False,
                   "tours": {x["tour"]: {k: x.get(k) for k in ("route", "text", "live", "reshuffle", "viz")} for x in _en["status"]}}
    if _ss:
        os.makedirs(os.path.dirname(_sp), exist_ok=True)
        with open(_sp, "w", encoding="utf-8") as _f: json.dump(_ss, _f, ensure_ascii=False, indent=1, sort_keys=True)
    payload["status_seasons"] = _ss
except Exception as _ex:   # noqa: BLE001
    print(f"status seasons: skipped ({_ex})"); payload["status_seasons"] = {}
# "Updated" moves only when the content does, so a run with nothing new rebuilds an identical page (and skips deploying)
import hashlib
_stamp_p = os.path.join(ROOT, "data", "build_stamp.json")
_h = hashlib.sha256(json.dumps({**payload, "built": ""}, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
_site_h = hashlib.sha256("".join(site_file(f) for f in ("index.html", "app.js", "spanish.js", "styles.css", "planner.js", "practice.js", "personal.js", "account.js")).encode()).hexdigest()
_old = json.load(open(_stamp_p)) if os.path.exists(_stamp_p) else {}
if _old.get("data") == _h and _old.get("site") == _site_h and _old.get("built"):
    payload["built"] = _old["built"]
else:
    json.dump({"data": _h, "site": _site_h, "built": payload["built"]}, open(_stamp_p, "w"))
os.makedirs(os.path.join(SITE, "data"), exist_ok=True)
with open(os.path.join(SITE, "data", "dashboard-data.js"), "w", encoding="utf-8") as f:
    f.write("window.CC_DATA=" + json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + ";\n")

# ---- single-file build: inline local scripts, stylesheet and the portrait ----
html = site_file("index.html")


def inline_script(m):
    src = m.group(1)
    if src.startswith("http"): return m.group(0)
    code = (site_file(src) if src in ("app.js", "planner.js") else open(os.path.join(SITE, src), encoding="utf-8").read()).replace("</script", "<\\/script")
    return "<script>\n" + code + "\n</script>"


html = re.sub(r'<script src="([^"]+)"></script>', inline_script, html)
html = re.sub(r'<link rel="stylesheet" href="(styles\.css)">',
              lambda m: "<style>\n" + site_file(m.group(1)) + "\n</style>", html)
extra = list(CFG.get("site", {}).get("scripts", []))   # opt-in add-ons from player.json
if payload["leaderboards"] and "leaderboards.js" not in extra:
    extra.append("leaderboards.js")
# the week-ahead course card: the next few starts with course details from scripts/course_library.json
# (site.week_ahead may still name a hand-made file, e.g. "raw/week_ahead.json"; {"append": false} makes it the whole card)
wk = CFG.get("site", {}).get("week_ahead")
if isinstance(wk, str) and os.path.exists(os.path.join(ROOT, wk)):
    wa = json.load(open(os.path.join(ROOT, wk), encoding="utf-8"))
else:
    import week_ahead
    from datetime import date as _date
    wa = week_ahead.build(ROOT, _date.fromisoformat(built[:10]), CFG)[0]
if wa:
    html = html.replace("</body>", "<script>window.WEEK_AHEAD=" + json.dumps(wa, ensure_ascii=False).replace("</", "<\\/") + ";</script>\n</body>", 1)
    if "week-course.js" not in extra:
        extra.append("week-course.js")
# win-probability replay, one shot better and margins (scripts/replay.py)
rp = os.path.join(ROOT, "data", "replay.json")
if os.path.exists(rp):
    html = html.replace("</body>", "<script>window.REPLAY=" + open(rp, encoding="utf-8").read().replace("</", "<\\/") + ";</script>\n</body>", 1)
    if "replay.js" not in extra:
        extra.append("replay.js")
if extra:
    html = html.replace("</body>", "".join("<script>\n" + open(os.path.join(SITE, f), encoding="utf-8").read().replace("</script", "<\\/script") + "\n</script>\n" for f in extra) + "</body>", 1)
photo = CFG.get("photo", "img/carolina.jpg")
img = base64.b64encode(open(os.path.join(SITE, *photo.split("/")), "rb").read()).decode()
html = html.replace('src="%s"' % photo, 'src="data:image/jpeg;base64,' + img + '"')
# the season planner's PDF maker (jsPDF), kept inert until someone downloads a plan. Added last, before the real
# closing </body>, because the library's own text contains "</body>" and the inserts above replace the first one.
jp = os.path.join(SITE, "vendor", "jspdf.umd.min.js")
if os.path.exists(jp) and os.path.exists(os.path.join(ROOT, "scripts", "planner_2027.json")):
    code = open(jp, encoding="utf-8").read()
    if "</script" not in code.lower() and "<!--" not in code:
        i = html.rfind("</body>")
        html = html[:i] + '<script type="text/plain" id="jspdf-src">' + code + "</script>\n" + html[i:]
os.makedirs(DIST, exist_ok=True)
with open(os.path.join(DIST, "index.html"), "w", encoding="utf-8") as f:
    f.write(html)
print(f"dashboard: {len(events)} events, {len(rounds)} rounds, {len(matches)} matches -> dist/index.html "
      f"({os.path.getsize(os.path.join(DIST, 'index.html')) // 1024} KB)")
