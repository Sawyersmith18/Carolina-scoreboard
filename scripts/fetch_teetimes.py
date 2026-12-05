"""Tee times and groups: who she played with in every pro round, and the tee sheet for her next start.

  python scripts/fetch_teetimes.py                  # her next start, then past pro events not yet stored (5 minutes at most)
  python scripts/fetch_teetimes.py --next           # only her next start (quick; the Tee times workflow runs this every few hours)
  python scripts/fetch_teetimes.py --minutes 20     # a longer backfill of past events
  python scripts/fetch_teetimes.py --due            # only say whether an event is near (the off-season check)

Writes
  raw/teetimes/<event_id>.json.gz  every player's tee time, starting tee and group in each round (stored once per event)
  raw/next_tee.json                her next start: each published round's tee time, starting tee, playing partners,
                                   the course's time zone and who shows it on TV (rewritten only when something changes)
Sources
  LPGA events and majors: ESPN. The leaderboard feed gives every player's tee time per round in one call
    (site.web.api.espn.com/apis/site/v2/sports/golf/leaderboard?league=lpga&event=ID); the core API adds the
    starting tee (1 or 10), which tells apart the two groups that go off at the same minute on split tees
    (sports.core.api.espn.com/v2/sports/golf/leagues/lpga/events/ID/competitions/ID/competitors/PID/linescores).
  LET: the OCS scores feed the LET site loads (time_Rn local, tee_Rn starting tee, match_Rn group number).
Runs in the GitHub Action (the scoring sites are blocked from the Claude workspace).
"""
import argparse, csv, difflib, gzip, json, os, re, time
from datetime import date, datetime, timedelta, timezone
from common import get_json, load_json, log, ROOT, RAW
import fetch_fields as FF

TEE = os.path.join(RAW, "teetimes")
HER_ESPN = "5201213"
SITEWEB = "https://site.web.api.espn.com/apis/site/v2/sports/golf/leaderboard"
SITE = "https://site.api.espn.com/apis/site/v2/sports/golf/lpga"
CORE = "https://sports.core.api.espn.com/v2/sports/golf/leagues/lpga"
OCS = "https://api.euro.ocs-software.com/let/cache/let"


def tz_at(lat, lon):
    try:
        from timezonefinder import TimezoneFinder
        return TimezoneFinder().timezone_at(lat=float(lat), lng=float(lon))
    except Exception:   # noqa: BLE001
        return None


def to_utc(day_iso, hhmm, tzname):
    if not (day_iso and hhmm and tzname): return None
    from zoneinfo import ZoneInfo
    h, m = hhmm.split(":")[:2]
    dt = datetime.fromisoformat(f"{day_iso}T{int(h):02d}:{m[:2]}").replace(tzinfo=ZoneInfo(tzname))
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")


def is_her(name):
    return bool(re.search(r"chacarra", name or "", re.I))


# ---------------------------------------------------------------- ESPN (LPGA events and majors)
def espn_board(espn_id):
    js = get_json(f"{SITEWEB}?league=lpga&event={espn_id}")
    ev = (js.get("events") or [{}])[0]
    comp = (ev.get("competitions") or [{}])[0]
    players = []
    for c in comp.get("competitors") or []:
        st = c.get("status") or {}
        rounds = {}
        for ls in c.get("linescores") or []:
            if ls.get("teeTime") and ls.get("period"): rounds[str(ls["period"])] = {"t": ls["teeTime"]}
        if st.get("teeTime") and st.get("period"):
            r = rounds.setdefault(str(st["period"]), {"t": st["teeTime"]})
            if st.get("startHole"): r["s"] = int(st["startHole"])
        players.append({"id": str(c.get("id")), "name": (c.get("athlete") or {}).get("displayName", ""), "rounds": rounds})
    tv = sorted({(b.get("media") or {}).get("name") for b in comp.get("broadcasts") or [] if (b.get("media") or {}).get("name")})
    return ev, players, tv


def espn_start_tees(espn_id, pid):
    """Starting tee (1 or 10) per round for one player, from the core API."""
    comp = f"{CORE}/events/{espn_id}/competitions/{espn_id}"
    out = {}
    for it in get_json(f"{comp}/competitors/{pid}/linescores?lang=en").get("items", []):
        if it.get("period") and it.get("startTee"): out[str(it["period"])] = int(it["startTee"])
    return out


def fetch_espn_event(espn_id):
    ev, players, tv = espn_board(espn_id)
    def one(p):
        try:
            for rn, s in espn_start_tees(espn_id, p["id"]).items(): p["rounds"].setdefault(rn, {})["s"] = s
        except Exception:   # noqa: BLE001
            pass
        return p
    players = FF.pmap(one, [p for p in players if p["rounds"]])
    return {"source": "ESPN", "espn_id": espn_id, "players": [p for p in players if p["rounds"]]}


# ---------------------------------------------------------------- LET (OCS)
def let_feed(season, code, ns=(4, 3, 2, 5, 1)):
    for n in ns:
        try:
            js = get_json(f"{OCS}/{season}/{season}-{code}-scores-P*{n}ESC0{n}.json", tries=2, referer="https://ladieseuropeantour.com/")
            if ((js.get("scores") or {}).get("scores_entry")): return js
        except Exception:   # noqa: BLE001
            continue
    return None


def parse_let_tees(js, tzname):
    players = []
    for e in (js.get("scores") or {}).get("scores_entry") or []:
        rounds = {}
        for rn in range(1, 7):
            t = str(e.get(f"time_R{rn}") or "")
            if ":" not in t: continue
            d = str(js.get(f"date_R{rn}") or "")
            day = None
            if re.match(r"\d\d/\d\d/\d\d", d): dd, mm, yy = d.split("/"); day = f"20{yy}-{mm}-{dd}"
            r = {"l": t, "d": day}
            u = to_utc(day, t, tzname)
            if u: r["t"] = u
            if str(e.get(f"tee_R{rn}") or "").isdigit(): r["s"] = int(e[f"tee_R{rn}"])
            if str(e.get(f"match_R{rn}") or "").isdigit(): r["g"] = int(e[f"match_R{rn}"])
            if e.get(f"pft_dur_R{rn}"): r["dur"] = e[f"pft_dur_R{rn}"]
            rounds[str(rn)] = r
        if rounds:
            players.append({"id": str(e.get("member_no", "")), "name": re.sub(r"\s*\([A-Z]{3}\)$", "", e.get("name", "")).strip(), "rounds": rounds})
    return players


# ---------------------------------------------------------------- groups
def group_of(players, me, rn):
    """Everyone in her group that round: same group number (LET), or same tee time and starting tee."""
    r = me["rounds"].get(rn) or {}
    out = []
    for p in players:
        if p is me: continue
        q = p["rounds"].get(rn) or {}
        if r.get("g") is not None and q.get("g") is not None:
            if q["g"] == r["g"]: out.append(p)
        elif r.get("t") and q.get("t") == r["t"] and (r.get("s") is None or q.get("s") is None or q["s"] == r["s"]):
            out.append(p)
    return out


def events():
    with open(os.path.join(ROOT, "data", "events.csv"), newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def save_gz(eid, obj):
    os.makedirs(TEE, exist_ok=True)
    with gzip.open(os.path.join(TEE, eid + ".json.gz"), "wt", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))


def backfill(minutes):
    """Past pro events she played (LPGA, majors, LET) since 2024: every player's tee time and group, once."""
    t0 = time.time()
    status = load_json("teetimes_status.json", {})
    letc = None
    n = 0
    for e in sorted(events(), key=lambda x: x["date"], reverse=True):
        eid = e["event_id"]
        if e["date"] < "2024-01-01" or e["date"] > date.today().isoformat(): continue
        lpga = e["category"] in ("LPGA", "Major") or e["tour"].startswith("LPGA")
        let = e["category"] in ("LET",) and e["tour"].startswith("LET")
        if not (lpga or let) or "team" in e["event"].lower(): continue
        if os.path.exists(os.path.join(TEE, eid + ".json.gz")): continue
        if status.get(eid, {}).get("ok") is False and status[eid].get("when", "") > (date.today() - timedelta(days=14)).isoformat(): continue
        if (time.time() - t0) / 60 > minutes: log("teetimes: time budget used; the next run continues"); break
        tzname = tz_at(e["lat"], e["lon"]) if e.get("lat") else None
        try:
            if lpga:
                espn_id = FF.espn_find(e)
                if not espn_id: raise RuntimeError("not on ESPN")
                obj = fetch_espn_event(espn_id)
            else:
                fld = os.path.join(RAW, "field", eid + ".json.gz")
                code = None
                if os.path.exists(fld):
                    with gzip.open(fld, "rt", encoding="utf-8") as g: code = json.load(g).get("tourn")
                if not code:
                    letc = letc if letc is not None else FF.let_codes_by_event()
                    code = letc.get(eid)
                js = let_feed(e["date"][:4], code) if code else None
                if not js: raise RuntimeError("no LET feed")
                obj = {"source": "LET (OCS)", "tourn": code, "players": parse_let_tees(js, tzname)}
            obj.update({"event_id": eid, "tz": tzname})
            me = next((p for p in obj["players"] if is_her(p["name"])), None)
            if not me: raise RuntimeError("she is not in the tee sheet")
            save_gz(eid, obj); n += 1
            status[eid] = {"ok": True, "when": date.today().isoformat(), "players": len(obj["players"])}
            log(f"teetimes {eid}: {len(obj['players'])} players, her groups: " + "; ".join(f"R{rn} " + ", ".join(p["name"] for p in group_of(obj["players"], me, rn)) for rn in sorted(me["rounds"])))
        except Exception as ex:   # noqa: BLE001
            status[eid] = {"ok": False, "when": date.today().isoformat(), "why": str(ex)[:120]}
            log(f"teetimes {eid}: {ex}")
    with open(os.path.join(RAW, "teetimes_status.json"), "w", encoding="utf-8") as f:
        json.dump(status, f, ensure_ascii=False, indent=1, sort_keys=True)
    return n


# ---------------------------------------------------------------- her next start
def h2h_for(name):
    try:
        h = json.load(open(os.path.join(ROOT, "data", "field_h2h.json"), encoding="utf-8"))
    except (FileNotFoundError, ValueError):
        return None
    t = re.sub(r"[^a-z ]", " ", name.lower()).split()
    rec = h.get(f"{t[0][0]} {t[-1]}") if len(t) >= 2 else None
    if not rec: return None
    ev = rec["ev"].values()
    return [sum(x[0] for x in ev), sum(x[3] for x in ev), sum(x[4] for x in ev)]   # rounds together, she was better, worse


def candidates(today):
    """Her announced starts first, then schedule events starting within ten days (or under way)."""
    out = []
    up = load_json("upcoming.json", {})
    for tour in ("LPGA", "LET"):
        for ev in up.get(tour, []):
            out.append({"tour": tour, "name": ev.get("name"), "start": ev.get("start"), "end": ev.get("end"), "espn": ev.get("espn"), "code": ev.get("code"), "lat": ev.get("lat"), "lon": ev.get("lon"), "course": ev.get("course")})
    for fn, tour in (("schedule_2027.json", "LPGA"), ("schedule_let.json", "LET")):
        s = load_json(fn, {}) or {}
        for ev in s.get("events", []):
            d = ev.get("d", "")
            if s.get("stand_in_for") and str(s.get("season")) != str(today.year): continue   # last year's LET calendar is a stand-in, not a schedule
            out.append({"tour": tour, "name": ev.get("ev"), "start": d, "end": ev.get("end"), "code": ev.get("code"), "lat": ev.get("lat"), "lon": ev.get("lon"), "course": ev.get("course"), "rounds": ev.get("rounds")})
    keep = []
    for c in out:
        if not c.get("start"): continue
        d0 = date.fromisoformat(c["start"]); d1 = date.fromisoformat(c["end"]) if c.get("end") else d0 + timedelta(days=3)
        if d0 - timedelta(days=10) <= today <= d1 + timedelta(days=1): keep.append(c)
    return sorted(keep, key=lambda c: c["start"])


def next_lpga(c):
    espn_id = c.get("espn")
    if not espn_id:
        js = get_json(f"{SITE}/scoreboard?dates={c['start'].replace('-', '')}")
        evs = js.get("events") or []
        espn_id = evs[0]["id"] if len(evs) == 1 else next((e["id"] for e in evs if difflib.SequenceMatcher(None, (c["name"] or "").lower(), e.get("name", "").lower()).ratio() > 0.45), None)
    if not espn_id: return None
    ev, players, tv = espn_board(espn_id)
    me = next((p for p in players if p["id"] == HER_ESPN), None)
    if not me: return {"espn_id": espn_id, "entered": False, "tv": tv}
    try:
        for rn, s in espn_start_tees(espn_id, HER_ESPN).items(): me["rounds"].setdefault(rn, {})["s"] = s
    except Exception:   # noqa: BLE001
        pass
    for rn, r in me["rounds"].items():   # starting tees of everyone off at her minute, to split the two tees
        if not r.get("t"): continue
        for p in players:
            q = p["rounds"].get(rn) or {}
            if p is not me and q.get("t") == r["t"] and q.get("s") is None:
                try: q["s"] = espn_start_tees(espn_id, p["id"]).get(rn)
                except Exception: pass   # noqa: BLE001
    return {"espn_id": espn_id, "entered": True, "tv": tv, "players": players, "me": me, "status": (ev.get("status") or {}).get("type", {}).get("detail", "")}


def next_let(c):
    if not c.get("code"): return None
    js = let_feed(c["start"][:4], c["code"], ns=(4, 3, 2, 1))   # the latest round's board carries the newest tee times
    if not js: return None
    players = parse_let_tees(js, c.get("tz"))
    me = next((p for p in players if is_her(p["name"])), None)
    return {"entered": bool(me), "players": players, "me": me, "tv": []}


def fetch_next():
    today = date.today()
    out = {"event": None, "rounds": []}
    for c in candidates(today):
        c["tz"] = tz_at(c["lat"], c["lon"]) if c.get("lat") is not None else None
        try:
            got = next_lpga(c) if c["tour"] == "LPGA" else next_let(c)
        except Exception as ex:   # noqa: BLE001
            log(f"teetimes next {c['name']}: {ex}"); continue
        if not got or not got.get("entered"): continue
        me, players = got["me"], got["players"]
        rounds = []
        for rn in sorted(me["rounds"], key=int):
            r = me["rounds"][rn]
            grp = group_of(players, me, rn)
            t = r.get("t") or to_utc(r.get("d"), r.get("l"), c["tz"])
            if not t: continue
            rounds.append({"rn": int(rn), "t": t, "start": r.get("s"), "group": r.get("g"), "dur": r.get("dur"),
                           "partners": [{"name": p["name"], "h2h": h2h_for(p["name"])} for p in grp]})
        out = {"event": c["name"], "tour": c["tour"], "start": c["start"], "end": c.get("end"), "course": c.get("course"), "tz": c["tz"],
               "espn_id": got.get("espn_id"), "code": c.get("code"), "tv": got.get("tv", []), "rounds": rounds}
        break
    old = load_json("next_tee.json", {})
    if {k: v for k, v in old.items() if k != "fetched"} != out:
        out["fetched"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
        with open(os.path.join(RAW, "next_tee.json"), "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False, indent=1)
        log(f"teetimes next: {out['event'] or 'no start in the next ten days'}; " + "; ".join(f"R{r['rn']} {r['t']} tee {r['start']} with " + ", ".join(p['name'] for p in r['partners']) for r in out["rounds"]))
        return True
    log("teetimes next: unchanged")
    return False


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--next", action="store_true", help="only her next start")
    ap.add_argument("--minutes", type=float, default=5, help="time budget for past events")
    ap.add_argument("--due", action="store_true", help="only say whether an LPGA or LET event is within ten days or under way (due=true/false); fetches nothing")
    a = ap.parse_args()
    if a.due:
        c = candidates(date.today())
        print(f"due={'true' if c else 'false'}")
        log("teetimes due: " + (", ".join(f"{x['name']} ({x['start']})" for x in c) if c else "no LPGA or LET event within ten days: nothing to do"))
        return
    fetch_next()
    if not a.next: backfill(a.minutes)


if __name__ == "__main__":
    main()
