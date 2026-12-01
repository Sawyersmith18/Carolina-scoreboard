"""Who she is up against: world rankings and tour standings at the time of each event, and the entry
lists of her next starts.

  1. Rolex Rankings, the full list for the week of every stored event (and this week)
       rolexrankings.com/core/rankings/list?count=3000&date=YYYY-MM-DD  -> raw/rolex_weeks/<date>.json.gz
  2. Race to CME Globe points, per tournament, for every LPGA season she has played
       lpga.com/-/statistics/tournamentSelect?year=Y and .../statstable?...&tournamentId=T  -> raw/cme/<year>.json
     (the standings going into an event are the sum of the points from the tournaments before it)
  4. Her Rolex Ranking points event by event, and the points every finishing position paid there
       rolexrankings.com/core/player/detail and /core/event/detail  -> raw/rolex_events.json
  5. LPGA season stats for every player (strokes gained, driving, greens, sand saves, putts, scoring)
       lpga.com statstable  -> raw/lpga_stats/<year>.json
  3. Entry lists of her announced next starts (raw/upcoming.json)
       LPGA: ESPN's competitor list for the event; LET: the round-1 draw feed  -> raw/upcoming_fields.json
Run: python3 scripts/fetch_strength.py   (scripts/update.py runs it every week)
     python3 scripts/fetch_strength.py rolex   (only the Rolex Rankings parts: the Rolex site refuses GitHub's
     servers, so run this on your own computer now and then and commit raw/rolex_weeks and raw/rolex_events.json)
"""
import csv, gzip, json, os, re, sys, time
from datetime import date, timedelta
from concurrent.futures import ThreadPoolExecutor
from common import ROOT, RAW, get_json, get_text, load_json, save_json, log

ROLEX = "https://www.rolexrankings.com"
LPGA = "https://www.lpga.com/-/statistics"
CME_TABLE = "162ac4c4-eccb-4237-ab37-4df94aa99e13"
ESPN = "https://sports.core.api.espn.com/v2/sports/golf/leagues/lpga"
OCS = "https://api.euro.ocs-software.com/let/cache/let"
WEEKS = os.path.join(RAW, "rolex_weeks")
DEADLINE = time.time() + 10 * 60      # whatever is not fetched in 10 minutes waits for next week's run


BLOCKED = set()     # hosts that refused us this run (403): stop asking them


def blocked(host, ex=None):
    if ex is not None and "403" in str(ex):
        if host not in BLOCKED: log(f"  {host} refused the request (403); skipping it for the rest of this run. Run 'python3 scripts/fetch_strength.py {'rolex' if 'rolex' in host else ''}' on your own computer to fill it in.")
        BLOCKED.add(host)
    return host in BLOCKED


def late(what):
    if time.time() < DEADLINE: return False
    log(f"  {what}: time budget used up; the rest waits for the next run"); return True


def save_if_changed(name, obj, stamp):
    """Write raw/<name> only when something other than its date stamp changed (no commit, no deploy for nothing)."""
    old = load_json(name, None)
    if isinstance(old, dict) and {k: v for k, v in old.items() if k != stamp} == {k: v for k, v in obj.items() if k != stamp}:
        return False
    save_json(name, obj); return True


def monday(d):
    return d - timedelta(days=d.weekday())


# ---------------------------------------------------------------- 1. Rolex Rankings
def parse_rolex(js):
    """-> (publish_date, [[name, country, rank, avg_points], ...])"""
    wk = (js.get("week") or {}).get("publish_date", "")
    out = []
    for i in (js.get("list") or {}).get("items") or []:
        if not i.get("rank"): continue
        out.append([f"{i.get('name_first', '')} {i.get('name_last', '')}".strip(), i.get("country_code", ""), i["rank"], i.get("points_average")])
    return wk, out


def rolex_week(d):
    js = get_json(f"{ROLEX}/core/rankings/list?count=3000&date={d.isoformat()}", tries=2, referer=f"{ROLEX}/rankings")
    return parse_rolex(js)


def stored_weeks():
    return {f[:10] for f in os.listdir(WEEKS)} if os.path.isdir(WEEKS) else set()


def event_dates():
    """Monday of the week of every event with a stored field, from 2006 (when the ranking began)."""
    have = {f.split(".")[0] for f in os.listdir(os.path.join(RAW, "field"))} if os.path.isdir(os.path.join(RAW, "field")) else set()
    out = set()
    for r in csv.DictReader(open(os.path.join(ROOT, "data", "events.csv"), encoding="utf-8")):
        if r["event_id"] in have and r["date"] >= "2006-02-20":
            out.add(monday(date.fromisoformat(r["date"])))
    return sorted(out)


def fetch_rolex(max_new=200):
    os.makedirs(WEEKS, exist_ok=True)
    have = stored_weeks()
    want = [monday(date.today())] + [d for d in event_dates() if d.isoformat() not in have]
    n = 0
    for d in want[:max_new]:
        if late("rolex weeks") or blocked("rolexrankings.com"): break
        try:
            wk, rows = rolex_week(d)
        except Exception as ex:   # noqa: BLE001
            if blocked("rolexrankings.com", ex): break
            log(f"  rolex {d}: not readable ({ex})"); continue
        if not rows: continue
        # file under the requested Monday (and the publish date, if it differs, so both lookups hit)
        for key in {d.isoformat(), wk or d.isoformat()}:
            with gzip.open(os.path.join(WEEKS, f"{key}.json.gz"), "wt", encoding="utf-8") as g:
                json.dump({"week": wk, "rows": rows}, g)
        n += 1
    log(f"rolex: {n} week(s) stored ({len(stored_weeks())} in all)")


# ---------------------------------------------------------------- 2. Race to CME Globe
def parse_cme_rows(js):
    """statstable -> [[name, rank, points], ...]"""
    out = []
    for r in ((js.get("result") or {}).get("rows") or []):
        f = {x.get("fieldName"): x for x in r.get("fields", [])}
        p = (f.get("PlayerId") or {}).get("player") or {}
        name = f"{p.get('firstName', '')} {p.get('lastName', '')}".strip()
        pts = (f.get("cme_points") or {}).get("value")
        rk = (f.get("cme_points_rank") or {}).get("value")
        if name and pts is not None: out.append([name, rk, pts])
    return out


def fetch_cme(seasons):
    os.makedirs(os.path.join(RAW, "cme"), exist_ok=True)
    for y in seasons:
        path = os.path.join(RAW, "cme", f"{y}.json")
        old = json.load(open(path)) if os.path.exists(path) else {"season": y, "tournaments": []}
        done = {t["id"] for t in old["tournaments"] if t.get("rows")}
        try:
            lst = get_json(f"{LPGA}/tournamentSelect?year={y}", referer="https://www.lpga.com/stats-and-rankings/race-to-cme-globe/rankings")
        except Exception as ex:   # noqa: BLE001
            log(f"  cme {y}: tournament list not readable ({ex})"); continue
        ts = [{"id": t["value"], "name": t.get("text", "")} for t in lst.get("result") or [] if t.get("value")]
        keep = {t["id"]: t for t in old["tournaments"]}
        for t in ts:
            if t["id"] in done: t["rows"] = keep[t["id"]]["rows"]; continue   # a finished event's points don't change
            if late(f"cme {y}"): t["rows"] = []; continue
            try:
                js = get_json(f"{LPGA}/statstable?year={y}&tableId={CME_TABLE}&tournamentId={t['id']}", tries=2,
                              referer="https://www.lpga.com/stats-and-rankings/race-to-cme-globe/rankings")
                t["rows"] = parse_cme_rows(js)
            except Exception as ex:   # noqa: BLE001
                log(f"  cme {y} {t['name']}: not readable ({ex})"); t["rows"] = []
        standings = old.get("standings") or []
        if y >= date.today().year or not standings:   # the official season table (its totals are the ones LPGA.com shows)
            try:
                standings = parse_cme_rows(get_json(f"{LPGA}/statstable?year={y}&tableId={CME_TABLE}&tournamentId=", tries=2,
                                                    referer="https://www.lpga.com/stats-and-rankings/race-to-cme-globe/rankings"))
            except Exception as ex:   # noqa: BLE001
                log(f"  cme {y} standings: not readable ({ex})")
        save_if_changed(f"cme/{y}.json", {"season": y, "fetched": date.today().isoformat(), "standings": standings, "tournaments": ts}, "fetched")
        log(f"cme {y}: {sum(1 for t in ts if t.get('rows'))} of {len(ts)} tournaments with points")


# ---------------------------------------------------------------- 3. entry lists of her next starts
def espn_field(espn_id):
    comp = f"{ESPN}/events/{espn_id}/competitions/{espn_id}"
    lst = get_json(f"{comp}/competitors?limit=400&lang=en")
    ids = [re.search(r"competitors/(\d+)", it["$ref"])[1] for it in lst.get("items", []) if "$ref" in it]
    yr = date.today().year

    def one(aid):
        try: return get_json(f"{ESPN}/seasons/{yr}/athletes/{aid}?lang=en").get("displayName", "")
        except Exception: return ""   # noqa: BLE001
    with ThreadPoolExecutor(8) as ex:
        return [n for n in ex.map(one, ids) if n]


def parse_let_draw(js):
    """Round-1 feed before play: everyone in the draw, scores or not."""
    out = []
    for e in (js.get("scores") or {}).get("scores_entry") or []:
        n = re.sub(r"\s*\([A-Z]{3}\)$", "", e.get("name", "")).strip()
        if n: out.append(n)
    return out


def let_field(season, code):
    for n in (1, 2):
        try:
            names = parse_let_draw(get_json(f"{OCS}/{season}/{season}-{code}-scores-P*{n}ESC0{n}.json", referer="https://ladieseuropeantour.com/"))
            if names: return names
        except Exception:   # noqa: BLE001
            continue
    return []


def fetch_upcoming():
    up = load_json("upcoming.json", {})
    out = {"checked": date.today().isoformat(), "events": []}
    for tour in ("LPGA", "LET"):
        for ev in up.get(tour, []):
            names, src = [], ""
            try:
                if ev.get("espn"): names, src = espn_field(ev["espn"]), "ESPN entry list"
                elif ev.get("code"): names, src = let_field(ev["start"][:4], ev["code"]), "LET draw"
            except Exception as ex:   # noqa: BLE001
                log(f"  entry list {ev.get('name')}: not readable ({ex})")
            out["events"].append({**ev, "tour": tour, "field": names, "field_src": src})
            log(f"upcoming {ev.get('name')}: {len(names)} entries" if names else f"upcoming {ev.get('name')}: entry list not out yet")
    save_if_changed("upcoming_fields.json", out, "checked")


# ---------------------------------------------------------------- 4. her Rolex points by event, and what each finish paid
def parse_event_points(js):
    ev = js.get("event") or {}
    pts = [[i.get("sort_pos"), i.get("pos", ""), i.get("points") or 0] for i in (js.get("list") or {}).get("items") or []]
    return {"name": ev.get("tournament_name", ""), "tour": ev.get("tour", ""), "start": ev.get("start_date", ""), "end": ev.get("end_date", ""), "points": pts}


def fetch_rolex_events(pid=12313):
    if blocked("rolexrankings.com"): return
    try:
        det = get_json(f"{ROLEX}/core/player/detail?count=300&id={pid}", tries=2, referer=f"{ROLEX}/players/{pid}")
    except Exception as ex:   # noqa: BLE001
        blocked("rolexrankings.com", ex); log(f"rolex events: her history not readable ({ex})"); return
    items = (det.get("list") or {}).get("items") or []
    old = load_json("rolex_events.json", {"her": [], "events": {}})
    evs = old.get("events", {})
    for i in items:
        k = str(i["id"])
        if k in evs and evs[k].get("points"): continue
        if late("rolex events") or blocked("rolexrankings.com"): break
        try:
            evs[k] = parse_event_points(get_json(f"{ROLEX}/core/event/detail?count=300&id={k}", tries=2, referer=f"{ROLEX}/events/{k}"))
        except Exception as ex:   # noqa: BLE001
            if blocked("rolexrankings.com", ex): break
            log(f"  rolex event {k}: not readable ({ex})")
    her = [{"id": i["id"], "name": i.get("name", ""), "tour": i.get("tour", ""), "year": i.get("year"), "week": i.get("week_num"),
            "pos": i.get("pos", ""), "points": i.get("points") or 0, "rank_after": i.get("rank_after")} for i in items]
    save_if_changed("rolex_events.json", {"fetched": date.today().isoformat(), "player": det.get("player", {}), "her": her, "events": evs}, "fetched")
    log(f"rolex events: {len(her)} of her events, {sum(1 for e in evs.values() if e.get('points'))} points tables")


# ---------------------------------------------------------------- 5. LPGA season stats for every player (her part of the game against the tour)
STAT_TABLES = {"sg": "299e3094-a7ec-40a9-8ace-7b2721af6e02", "drive": "3397ed12-0dd3-4f8a-b316-da9975bcbe78",
               "gir": "4c9def7b-e7c7-49b7-ad4c-5ee782bfeedc", "sand": "6223ca47-e67a-43b0-8135-b8cf0fbd93c2",
               "putts": "c1023e31-fd8c-4450-ac4a-8908f7cf773e", "scoring": "67d8e94b-96a8-4a69-958a-dc6aa0b2f0bf"}


def parse_stat_table(js):
    """statstable -> {"title", "rows": [[name, {field: value}], ...]}"""
    res = js.get("result") or {}
    rows = []
    for r in res.get("rows") or []:
        name, vals = "", {}
        for f in r.get("fields", []):
            if f.get("player"): name = f"{f['player'].get('firstName', '')} {f['player'].get('lastName', '')}".strip()
            elif f.get("fieldName"): vals[f["fieldName"]] = f.get("value")
        if name: rows.append([name, vals])
    return {"title": res.get("title", ""), "rows": rows}


def fetch_lpga_stats(seasons):
    os.makedirs(os.path.join(RAW, "lpga_stats"), exist_ok=True)
    for y in seasons:
        path = os.path.join(RAW, "lpga_stats", f"{y}.json")
        if os.path.exists(path) and y < date.today().year and json.load(open(path)).get("tables", {}).get("sg"): continue   # past seasons are final
        tables = {}
        for k, tid in STAT_TABLES.items():
            if late("lpga stats"): break
            try:
                tables[k] = parse_stat_table(get_json(f"{LPGA}/statstable?year={y}&tableId={tid}&tournamentId=", tries=2,
                                                      referer="https://www.lpga.com/stats-and-rankings"))
            except Exception as ex:   # noqa: BLE001
                log(f"  lpga stats {y} {k}: not readable ({ex})")
        if tables:
            save_if_changed(f"lpga_stats/{y}.json", {"season": y, "fetched": date.today().isoformat(), "tables": tables}, "fetched")
            log(f"lpga stats {y}: " + ", ".join(f"{k} {len(v['rows'])}" for k, v in tables.items()))


# ---------------------------------------------------------------- 6. this week's world ranking from the LET member list
LET_MEMBERS = "https://api.euro.ocs-software.com/let/cache/let/profiles/index_LET"


def parse_let_members(js):
    """LET member list -> [[name, nationality, world rank, None]] for every ranked member (the list carries OWGR = Rolex rank)."""
    out = []
    for p in ((js.get("MEMBERS") or {}).get("PLAYER") or []):
        try: rk = int(p.get("OWGR") or 0)
        except ValueError: rk = 0
        if rk > 0:
            name = f"{p.get('FORENAME_1', '')} {p.get('SURNAME', '')}".strip() or p.get("FULL_NAME", "")
            out.append([name, p.get("NAT", ""), rk, None])
    return sorted(out, key=lambda r: r[2])


def fetch_let_ranks():
    """Stores this week's ranks of every LET member as a Rolex week (the Rolex site itself refuses GitHub's servers).
    Built up week by week, this also becomes the 'ranking at the time' for future events."""
    try:
        rows = parse_let_members(get_json(LET_MEMBERS, tries=2, referer="https://ladieseuropeantour.com/players"))
    except Exception as ex:   # noqa: BLE001
        log(f"let ranks: member list not readable ({ex})"); return
    if not rows: log("let ranks: no ranked members in the list"); return
    os.makedirs(WEEKS, exist_ok=True)
    wk = monday(date.today()).isoformat()
    p = os.path.join(WEEKS, f"{wk}.json.gz")
    if os.path.exists(p):
        with gzip.open(p, "rt", encoding="utf-8") as g: old = json.load(g)
        if old.get("source") != "LET member list" and len(old.get("rows", [])) >= len(rows): return   # a full Rolex list is better
        if old.get("rows") == rows: return
    curve = {k: old[k] for k in ("avg_curve", "avg_curve_source") if os.path.exists(p) and k in old}
    with gzip.open(p, "wt", encoding="utf-8") as g:
        json.dump({"week": wk, "source": "LET member list", "rows": rows, **curve}, g)
    log(f"let ranks: {len(rows)} ranked LET members for the week of {wk}")


# ---------------------------------------------------------------- 7. this week's world rank of every LPGA player (from their LPGA.com profiles)
def parse_profile_links(js):
    """statstable -> {name: profile path} for every player listed."""
    out = {}
    for r in ((js.get("result") or {}).get("rows") or []):
        for f in r.get("fields", []):
            p = f.get("player")
            if p and (p.get("profileLink") or {}).get("href"):
                out[f"{p.get('firstName', '')} {p.get('lastName', '')}".strip()] = p["profileLink"]["href"]
    return out


def parse_world_rank(text):
    m = re.search(r'worldRank\\?"\s*:\s*(\d+)', text or "")
    return int(m[1]) if m else None


def fetch_lpga_ranks():
    """Each LPGA player's profile shows her Rolex Ranking. Asking for the page's data form (RSC) is ~70 KB a player,
    about 15 MB for the whole tour; ranks are merged into this week's ranking file next to the LET members'."""
    y = date.today().year
    p0 = os.path.join(WEEKS, f"{monday(date.today()).isoformat()}.json.gz")
    if os.path.exists(p0):   # the ranking changes once a week (Mondays): one pull per week is enough
        with gzip.open(p0, "rt", encoding="utf-8") as g: src0 = json.load(g).get("source", "")
        if "LPGA.com" in src0 or src0.startswith("Rolex Rankings"): log("lpga ranks: already stored for this week"); return
    try:
        links = parse_profile_links(get_json(f"{LPGA}/statstable?year={y}&tableId={CME_TABLE}&tournamentId=", tries=2,
                                             referer="https://www.lpga.com/stats-and-rankings/race-to-cme-globe/rankings"))
    except Exception as ex:   # noqa: BLE001
        log(f"lpga ranks: player list not readable ({ex})"); return
    if not links: return

    def one(item):
        name, href = item
        if late("lpga ranks"): return name, None
        try:
            return name, parse_world_rank(get_text("https://www.lpga.com" + href, tries=2, headers={"RSC": "1"}))
        except Exception:   # noqa: BLE001
            return name, None
    with ThreadPoolExecutor(6) as ex:
        got = [(n, r) for n, r in ex.map(one, links.items()) if r]
    if not got: log("lpga ranks: no ranks read"); return
    os.makedirs(WEEKS, exist_ok=True)
    wk = monday(date.today()).isoformat()
    p = os.path.join(WEEKS, f"{wk}.json.gz")
    old = {"week": wk, "source": "LET member list", "rows": []}
    if os.path.exists(p):
        with gzip.open(p, "rt", encoding="utf-8") as g: old = json.load(g)
    if old.get("source", "").startswith("Rolex Rankings"): return   # a full list from the Rolex site itself is better
    have = {r[0] for r in old["rows"]}
    rows = old["rows"] + [[n, "", r, None] for n, r in got if n not in have]
    rows.sort(key=lambda r: r[2])
    if rows != old["rows"]:
        with gzip.open(p, "wt", encoding="utf-8") as g:
            json.dump({**{k: old[k] for k in ("avg_curve", "avg_curve_source") if k in old}, "week": wk, "source": "LET member list + LPGA.com profiles", "rows": rows}, g)
    log(f"lpga ranks: {len(got)} of {len(links)} LPGA players' world ranks for the week of {wk}")


# ---------------------------------------------------------------- 8. a Rolex snapshot you saved from your browser (raw/rolex_inbox)
def import_rolex_inbox():
    """Files saved by the 'Save Rolex snapshot' bookmark (rolex_snapshot_<date>.json.gz) are dropped in raw/rolex_inbox/.
    Each becomes that week's full ranking list (names, ranks, average points) and refreshes her Rolex event points."""
    inbox = os.path.join(RAW, "rolex_inbox")
    if not os.path.isdir(inbox): return
    for fn in sorted(os.listdir(inbox)):
        if not fn.startswith("rolex_snapshot"): continue
        path = os.path.join(inbox, fn)
        try:
            with (gzip.open(path, "rt", encoding="utf-8") if fn.endswith(".gz") else open(path, encoding="utf-8")) as g: snap = json.load(g)
        except Exception as ex:   # noqa: BLE001
            log(f"rolex inbox: {fn} not readable ({ex})"); continue
        wk = snap.get("week") or fn[15:25]
        os.makedirs(WEEKS, exist_ok=True)
        with gzip.open(os.path.join(WEEKS, f"{wk}.json.gz"), "wt", encoding="utf-8") as g:
            json.dump({"week": wk, "source": "Rolex Rankings (saved from the browser)", "rows": snap.get("rows", [])}, g)
        if snap.get("her"):
            old = load_json("rolex_events.json", {"events": {}})
            evs = {**old.get("events", {}), **{str(k): v for k, v in (snap.get("events") or {}).items()}}
            save_json("rolex_events.json", {"fetched": wk, "player": snap.get("player", {}), "her": snap["her"], "events": evs})
        rk = load_json("rankings.json", {"points": []})
        me = next((r for r in snap.get("rows", []) if "chacarra" in r[0].lower()), None)
        if me and not any(p["system"] == "Rolex" and p["date"] == wk for p in rk["points"]):
            rk["points"] = sorted(rk["points"] + [{"date": wk, "system": "Rolex", "rank": me[2], "avg": me[3], "src": "Rolex Rankings (saved from the browser)",
                                                    "url": "https://www.rolexrankings.com/players/12313"}], key=lambda p: (p["system"], p["date"]))
            save_json("rankings.json", rk)
        os.replace(path, os.path.join(inbox, "done_" + fn))
        log(f"rolex inbox: imported {fn} ({len(snap.get('rows', []))} players, week {wk})")


def lpga_seasons():
    ys = {int(e["start"][:4]) for e in load_json("lpga_events.json", [])}
    ys.add(date.today().year)
    return sorted(y for y in ys if y >= 2025)


def main():
    only = sys.argv[1] if len(sys.argv) > 1 else ""
    if only in ("", "rolex"): fetch_rolex()
    if only in ("", "inbox"): import_rolex_inbox()
    if only in ("", "letranks"): fetch_let_ranks()
    if only in ("", "lpgaranks"): fetch_lpga_ranks()
    if only in ("", "cme"): fetch_cme(lpga_seasons())
    if only in ("", "upcoming"): fetch_upcoming()
    if only in ("", "rolex", "rolexevents"): fetch_rolex_events()
    if only in ("", "stats"): fetch_lpga_stats(lpga_seasons())


if __name__ == "__main__":
    main()
