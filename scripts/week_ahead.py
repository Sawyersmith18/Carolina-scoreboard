"""The week-ahead course card's data, built from the player's next starts and scripts/course_library.json.

    python scripts/week_ahead.py [ROOT]          print the cards as JSON
    python scripts/week_ahead.py [ROOT] --check  print one line per missing piece of data (nothing when all is in place)

Next starts, in the order the dashboard's own week-ahead card (app.js nextEvent) picks them:
  1. raw/upcoming.json entries she is entered in, matched to the LPGA/LET schedule when the dates line up;
  2. otherwise the first regular LPGA event on raw/schedule_2027.json.
An upcoming.json entry may carry "courses" (a list of names, for events played over several courses),
"first" (a line about why the start matters to her) and "place".

build_site.py embeds the next few cards as window.WEEK_AHEAD; site/week-course.js shows the first one
whose "until" date has not passed. Run --check by hand to see what is missing (a course not in the library,
a venue still TBA, no start on file). Nothing here calls Claude or any paid service.
"""
import datetime
import json
import os
import re
import sys
import unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
LIB = os.path.join(HERE, "course_library.json")
DROP = {"golf", "club", "country", "cc", "gc", "gcc", "g", "the", "and", "of", "at", "course", "resort", "hotel"}


def norm(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower().replace("&", " and ")
    return " ".join(w for w in re.split(r"[^a-z0-9]+", s) if w and w not in DROP)


def library():
    lib = json.load(open(LIB, encoding="utf-8"))
    idx = {norm(k): k for k in lib["courses"]}
    for a, k in lib.get("aliases", {}).items():
        idx[norm(a)] = k
    return lib, idx


def raw(root, name, default):
    p = os.path.join(root, "raw", name)
    return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else default


def pdate(s):
    return datetime.date.fromisoformat(s[:10])


def schedule(root):
    """The LPGA 2027 schedule, the 2027 Epson Tour schedule, plus the LET list (2026 dates moved to 2027 until the 2027 LET schedule is out), as app.js builds it."""
    out = [dict(e, tour="LPGA") for e in raw(root, "schedule_2027.json", {}).get("events", []) if e.get("type") != "team"]
    out += [dict(e, tour="LET", d=re.sub(r"^2026", "2027", e["d"]), end=re.sub(r"^2026", "2027", e.get("end", "") or "")) for e in raw(root, "schedule_let.json", {}).get("events", [])]
    out += [dict(e, tour="Epson") for e in raw(root, "schedule_epson.json", {}).get("events", [])]
    return sorted(out, key=lambda e: e["d"])


def next_start(root, day, manual):
    """(schedule event or None, upcoming entry or None) for the start the dashboard shows on `day`."""
    up = raw(root, "upcoming.json", {})
    ents = sorted((x for k, v in up.items() if k != "checked" for x in v), key=lambda x: x["start"])
    # a manually kept player shows a start until it ends; the LPGA/LET fetcher's dashboard moves on once it starts
    u = next((x for x in ents if (x.get("end") or x["start"]) >= day.isoformat()) if manual else (x for x in ents if x["start"] >= day.isoformat()), None)
    sch = [e for e in schedule(root) if e["d"] >= day.isoformat()]
    if u:
        m = next((e for e in sch if abs((pdate(e["d"]) - pdate(u["start"])).days) < 4), None)
        return m, u
    return next((e for e in sch if e["tour"] == "LPGA" and e.get("type") == "regular"), None), None


def card(root, day, lib, idx, manual, append):
    """One card dict plus the list of things missing for it, or (None, [why]) when there is no next start."""
    ev, u = next_start(root, day, manual)
    if not ev and not u:
        return None, ["No next start on file. Add her next event (name, dates, tour, place and course) to raw/upcoming.json."]
    name = (u or {}).get("name") or ev["ev"]
    start = (u or {}).get("start") or ev["d"]
    end = (u or {}).get("end") or (ev or {}).get("end") or start
    names = (u or {}).get("courses") or [((u or {}).get("course") or (ev or {}).get("course") or "")]
    E = lib.get("events", {}).get(name, {})
    W = {"event": name, "tour": (u or {}).get("tour") or ev["tour"], "start": start, "end": end,
         "place": (u or {}).get("loc") or (u or {}).get("place") or (ev or {}).get("loc", ""),
         "until": end if manual else start, "courses": []}
    if append:
        W["append"] = True
    if not u:
        W["label"] = "Likely next start"
    lat, lon = (u or {}).get("lat", (ev or {}).get("lat")), (u or {}).get("lon", (ev or {}).get("lon"))
    missing = []
    for n in names:
        k = idx.get(norm(n))
        if not n or norm(n) in ("tba", "tbd"):
            missing.append(f"{name} ({start}): the venue is not on file yet. Add it to the schedule (or raw/upcoming.json), then add the course to scripts/course_library.json.")
            continue
        if not k:
            missing.append(f"{name} ({start}): no details for {n}. Add it to scripts/course_library.json in Sawyersmith18/carolina-scoreboard (designer, year opened, par, length, a short history and big events).")
            continue
        c = dict(lib["courses"][k], name=k)
        W["courses"].append(c)
        if lat is None and c.get("lat") is not None:
            lat, lon = c["lat"], c["lon"]
    if lat is None:
        missing.append(f"{name} ({start}): no coordinates for the weather. Add lat and lon to the course in scripts/course_library.json.")
    else:
        W["lat"], W["lon"] = lat, lon
    for f in ("format", "next", "sources"):
        if E.get(f):
            W[f] = E[f]
    if (u or {}).get("first") or E.get("first"):
        W["first"] = (u or {}).get("first") or E.get("first")
    return W, missing


def build(root, today=None, cfg=None, n=3):
    """The next `n` cards (each start the dashboard will show before the next rebuild) and what is missing for the first two."""
    cfg = cfg if cfg is not None else (json.load(open(os.path.join(root, "player.json"), encoding="utf-8")) if os.path.exists(os.path.join(root, "player.json")) else {})
    manual = cfg.get("build", {}).get("data") == "generic"     # results kept by hand, not fetched
    opt = cfg.get("site", {}).get("week_ahead")
    append = not (isinstance(opt, dict) and opt.get("append") is False)
    lib, idx = library()
    day = today or datetime.date.today()
    cards, missing = [], []
    if manual:   # a start that has ended but is still listed: its result has to be typed in
        up = raw(root, "upcoming.json", {})
        for x in (x for k, v in up.items() if k != "checked" for x in v):
            if (x.get("end") or x["start"]) < day.isoformat():
                missing.append(f"{x['name']} ended {x.get('end') or x['start']}: enter her result (raw/manual_events.csv, plus cards in raw/manual_cards.txt), then remove it from raw/upcoming.json.")
    for i in range(n):
        W, miss = card(root, day, lib, idx, manual, append)
        if i < 2:
            missing += miss
        if not W:
            if cards:          # no start after the ones on file yet: only a problem once nothing is left
                missing = [m for m in missing if not m.startswith("No next start")]
            if not cards:
                cards.append({"none": "No start announced yet.", "append": append})
            break
        cards.append(W)
        day = pdate(W["until"]) + datetime.timedelta(days=1)
    return cards, list(dict.fromkeys(missing))


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    root = os.path.abspath(args[0] if args else os.path.join(HERE, ".."))
    cards, missing = build(root)
    if "--check" in sys.argv:
        print("\n".join(missing))
    else:
        print(json.dumps(cards, indent=1, ensure_ascii=False))
