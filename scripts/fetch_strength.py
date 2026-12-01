"""Who she is up against: world rankings and tour standings at the time of each event, and the entry
lists of her next starts.

  1. Rolex Rankings, the full list for the week of every stored event (and this week)
       rolexrankings.com/core/rankings/list?count=3000&date=YYYY-MM-DD  -> raw/rolex_weeks/<date>.json.gz
  2. Race to CME Globe points, per tournament, for every LPGA season she has played
       lpga.com/-/statistics/tournamentSelect?year=Y and .../statstable?...&tournamentId=T  -> raw/cme/<year>.json
     (the standings going into an event are the sum of the points from the tournaments before it)
  3. Entry lists of her announced next starts (raw/upcoming.json)
       LPGA: ESPN's competitor list for the event; LET: the round-1 draw feed  -> raw/upcoming_fields.json
Run: python3 scripts/fetch_strength.py   (scripts/update.py runs it every week)
"""
import csv, gzip, json, os, re, sys
from datetime import date, timedelta
from concurrent.futures import ThreadPoolExecutor
from common import ROOT, RAW, get_json, load_json, save_json, log

ROLEX = "https://www.rolexrankings.com"
LPGA = "https://www.lpga.com/-/statistics"
CME_TABLE = "162ac4c4-eccb-4237-ab37-4df94aa99e13"
ESPN = "https://sports.core.api.espn.com/v2/sports/golf/leagues/lpga"
OCS = "https://api.euro.ocs-software.com/let/cache/let"
WEEKS = os.path.join(RAW, "rolex_weeks")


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
    js = get_json(f"{ROLEX}/core/rankings/list?count=3000&date={d.isoformat()}", referer=f"{ROLEX}/rankings")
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
    want = [d for d in event_dates() if d.isoformat() not in have] + [monday(date.today())]
    n = 0
    for d in want[:max_new]:
        try:
            wk, rows = rolex_week(d)
        except Exception as ex:   # noqa: BLE001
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
            try:
                js = get_json(f"{LPGA}/statstable?year={y}&tableId={CME_TABLE}&tournamentId={t['id']}",
                              referer="https://www.lpga.com/stats-and-rankings/race-to-cme-globe/rankings")
                t["rows"] = parse_cme_rows(js)
            except Exception as ex:   # noqa: BLE001
                log(f"  cme {y} {t['name']}: not readable ({ex})"); t["rows"] = []
        save_json(f"cme/{y}.json", {"season": y, "fetched": date.today().isoformat(), "tournaments": ts})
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
    save_json("upcoming_fields.json", out)


def lpga_seasons():
    ys = {int(e["start"][:4]) for e in load_json("lpga_events.json", [])}
    ys.add(date.today().year)
    return sorted(y for y in ys if y >= 2025)


def main():
    only = sys.argv[1] if len(sys.argv) > 1 else ""
    if only in ("", "rolex"): fetch_rolex()
    if only in ("", "cme"): fetch_cme(lpga_seasons())
    if only in ("", "upcoming"): fetch_upcoming()


if __name__ == "__main__":
    main()
