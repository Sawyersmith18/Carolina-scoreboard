"""Collect the whole field (every player's scores) for the events she played.

  python scripts/fetch_fields.py                    # fetch what's missing, ~25 minutes at most
  python scripts/fetch_fields.py --max-minutes 90   # longer backfill
  python scripts/fetch_fields.py --only 2026-lpga-port --force
  python scripts/fetch_fields.py --list             # show which source each event will use

Each event is saved to raw/field/<event_id>.json.gz once, so later runs only fetch new events.
Runs inside the GitHub Action (the scoring sites are blocked from the Claude workspace).

Sources, tried in this order for each event:
  1. lpga.com results + scorecards: every player's hole-by-hole (LPGA events with a known code).
       lpga.com/-/tournaments/results?code=CODE&year=YYYY        -> entries with entryId and round scores
       lpga.com/-/tournaments/scorecard?tournamentId=..&roundNum=..&entryId=..
  2. ESPN core API: every player's round scores, and holes where ESPN has them
     (LPGA events, majors, the Augusta National Women's Amateur 2021-2025).
       site.api.espn.com/apis/site/v2/sports/golf/lpga/scoreboard?dates=YYYYMMDD   -> event id
       sports.core.api.espn.com/v2/sports/golf/leagues/lpga/events/ID/competitions/ID/competitors
  3. GolfBox (European Golf Association): one leaderboard JSON holds every player's holes.
  4. Golfstat (college, 2021-23): the leaderboard lists every player's scorecard id; each card comes from
       results.golfstat.com/cfc/javascriptCallsPL.cfc?method=getEmbeddedScorecardsAllRounds&argumentCollection={tid,pcid,...}
  5. LET (OCS): api.euro.ocs-software.com/let/cache/let/{season}/{season}-{code}-scores-P*4ESC04.json, the feed
     the LET site's own leaderboard loads: every player's hole-by-hole, tee times and stats.
Not covered yet: Clippd (college 2023-25, needs a browser) and WAGR-only events (round scores per field).
"""
import argparse, csv, difflib, gzip, json, os, re, time, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime
from common import get_json, get_text, load_json, log, ROOT, RAW

FIELD = os.path.join(RAW, "field")
LPGA = "https://www.lpga.com/-/tournaments"
CORE = "https://sports.core.api.espn.com/v2/sports/golf/leagues/lpga"
SITE = "https://site.api.espn.com/apis/site/v2/sports/golf/lpga"
GOLFBOX = "https://scores.golfbox.dk/Handlers/LeaderboardHandler/GetLeaderboard/CompetitionId/{cid}/language/2057/"
GOLFBOX_CLASS = "https://scores.golfbox.dk/Handlers/LeaderboardHandler/GetLeaderboard/CompetitionId/{cid}/ClassId/{cls}/RoundNumber/0/language/2057/"
GOLFSTAT = "https://results.golfstat.com/public/leaderboards"
OCS = "https://api.euro.ocs-software.com/let/cache/let"
WORKERS = 6

# GolfBox competition ids from the EGA event pages (see data/SOURCES.md), keyed by event name + year.
GOLFBOX_IDS = {("European Ladies' Amateur", 2021): 3041648, ("European Ladies' Amateur", 2023): 4108038,
               ("European Girls' Team", 2019): 2076268, ("European Girls' Team", 2020): 2649015,
               ("European Ladies' Team", 2020): 2631380, ("European Ladies' Team", 2021): 3021783,
               ("European Ladies' Team", 2022): 3552862, ("European Ladies' Team", 2023): 4083475,
               ("European Ladies' Team", 2025): 5183949,
               # boys and girls in one competition: "competition/girls' class", as the EGA leaderboard asks for it
               ("European Young Masters", 2018): "1656181/1734976", ("European Young Masters", 2019): "2091279/2134175"}


def events():
    with open(os.path.join(ROOT, "data", "events.csv"), newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def path(eid):
    return os.path.join(FIELD, eid + ".json.gz")


def save(eid, obj):
    os.makedirs(FIELD, exist_ok=True)
    with gzip.open(path(eid), "wt", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))


def load(eid):
    with gzip.open(path(eid), "rt", encoding="utf-8") as f:
        return json.load(f)


def pmap(fn, items):
    with ThreadPoolExecutor(WORKERS) as ex:
        return list(ex.map(fn, items))


def to_int(v):
    """Pull a stroke count out of the many shapes feeds use: 4, '4', {'Value': 4}, {'Score': {'Value': 4}}."""
    if isinstance(v, bool): return None
    if isinstance(v, (int, float)): return int(v) if 1 <= v <= 15 else None
    if isinstance(v, str): return int(v) if v.strip().isdigit() and 1 <= int(v) <= 15 else None
    if isinstance(v, dict):
        for k in ("Score", "Strokes", "Value", "value", "score", "strokes", "Result"):
            if k in v:
                x = to_int(v[k])
                if x is not None: return x
    return None


# ---------------------------------------------------------------- 1. lpga.com
def lpga_code(e, codes):
    key = (e["source_url"] or "")
    m = re.match(r"\d{4}-lpga-(\w+)", e["event_id"])
    if m and m[1].upper() in codes.values(): return m[1].upper()
    norm = re.sub(r"[^a-z0-9 ]+", " ", re.sub(r"\(.*?\)", "", e["event"].lower()))
    best = max(codes, key=lambda k: difflib.SequenceMatcher(None, norm, k).ratio(), default=None)
    return codes[best] if best and difflib.SequenceMatcher(None, norm, best).ratio() >= 0.6 else None


def parse_lpga_results(res):
    out = []
    for en in res.get("entries", []):
        pl = en.get("player") or {}
        sc = [int(x) for x in en.get("scores") or [] if str(x).isdigit()]
        out.append({"id": str(pl.get("playerId") or en.get("entryId")), "name": " ".join(x for x in (pl.get("firstName"), pl.get("lastName")) if x) or pl.get("name", ""),
                    "entry": en.get("entryId"), "pos": en.get("position", ""), "amateur": bool(pl.get("isAmateur")),
                    "rounds": {str(i + 1): {"score": s} for i, s in enumerate(sc)}})
    return out


def parse_lpga_card(sc):
    c = (sc.get("result", {}).get("scorecards") or [None])[0]
    if not c: return None, None
    pars = [h["par"] for h in c["holes"]][:18]
    byh = {s["holeNum"]: s["score"] for s in c["scores"]}
    holes = [int(byh[h]) if str(byh.get(h, "")).isdigit() else None for h in range(1, 19)]
    return pars, holes


def fetch_lpga(e, code):
    year = e["date"][:4]
    res = get_json(f"{LPGA}/results?code={code}&year={year}", referer="https://www.lpga.com/")["result"]
    tid = res["tournament"]["tournamentId"]
    players = parse_lpga_results(res)
    jobs = [(p, rn) for p in players for rn in p["rounds"] if p.get("entry")]

    def card(job):
        p, rn = job
        try:
            pars, holes = parse_lpga_card(get_json(f"{LPGA}/scorecard?tournamentId={tid}&roundNum={rn}&entryId={p['entry']}", referer="https://www.lpga.com/"))
            return job, pars, holes
        except Exception:   # noqa: BLE001
            return job, None, None
    par = None
    for (p, rn), pars, holes in pmap(card, jobs):
        if holes and all(holes): p["rounds"][rn]["holes"] = holes
        if pars and len(pars) == 18: par = par or pars
    for p in players:   # lpga.com can return round 1's card for later rounds: keep a card only if it adds up to its own round
        r1 = p["rounds"].get("1", {}).get("holes")
        for rn, r in p["rounds"].items():
            h = r.get("holes")
            if h and (sum(h) != r.get("score") or (rn != "1" and h == r1)): del r["holes"]
    return {"source": "lpga.com", "par": par, "players": players}


# ---------------------------------------------------------------- 2. ESPN
def espn_find(e):
    d = e["date"].replace("-", "")
    js = get_json(f"{SITE}/scoreboard?dates={d}")
    best, score = None, 0
    for ev in js.get("events", []):
        r = difflib.SequenceMatcher(None, re.sub(r"\(.*?\)", "", e["event"]).lower(), ev.get("name", "").lower()).ratio()
        if ev.get("date", "")[:10] <= e["end"] and r > score: best, score = ev.get("id"), r
    return best if score >= 0.45 else None


def parse_espn_linescores(ls):
    rounds = {}
    for it in ls.get("items", []):
        v = it.get("value") or 0
        if v <= 0: continue
        holes = sorted(it.get("linescores") or [], key=lambda h: h.get("period", 0))
        hv = [to_int(h.get("value")) for h in holes]
        r = {"score": int(v)}
        if len(hv) == 18 and all(hv): r["holes"] = hv
        if it.get("teeTime"): r["tee"] = it["teeTime"]
        rounds[str(it.get("period"))] = r
    return rounds


def fetch_espn(e, espn_id):
    comp = f"{CORE}/events/{espn_id}/competitions/{espn_id}"
    lst = get_json(f"{comp}/competitors?limit=400&lang=en")
    ids = [re.search(r"competitors/(\d+)", it["$ref"])[1] for it in lst.get("items", []) if "$ref" in it]

    yr = e["date"][:4]

    def one(aid):
        try: p = {"id": aid, "rounds": parse_espn_linescores(get_json(f"{comp}/competitors/{aid}/linescores?lang=en"))}
        except Exception: return None   # noqa: BLE001
        try: p["name"] = get_json(f"{CORE}/seasons/{yr}/athletes/{aid}?lang=en").get("displayName", "")
        except Exception: pass   # noqa: BLE001
        return p
    players = [p for p in pmap(one, ids) if p and p["rounds"]]
    par = None
    try:
        ev = get_json(f"{CORE}/events/{espn_id}?lang=en")
        cref = ((ev.get("courses") or [{}])[0] or {}).get("$ref")
        if cref:
            holes = sorted(get_json(cref).get("holes", []), key=lambda h: h["number"])
            par = [h.get("shotsToPar") for h in holes][:18] or None
    except Exception:   # noqa: BLE001
        pass
    return {"source": "ESPN", "espn_id": espn_id, "par": par, "players": players}


# ---------------------------------------------------------------- 3. GolfBox
def walk_golfbox(js):
    """Find every entry with per-hole scores anywhere in a GolfBox leaderboard JSON."""
    players = {}

    def name_of(d):
        for k in ("Name", "FullName", "PlayerName", "DisplayName"):
            if isinstance(d.get(k), str): return d[k]
        fn, ln = d.get("FirstName"), d.get("LastName")
        return f"{fn or ''} {ln or ''}".strip() if (fn or ln) else None

    def visit(node, owner, rnd):
        if isinstance(node, dict):
            nm = name_of(node)
            if nm and ("Rounds" in node or "EntryRounds" in node or "HoleScores" in node): owner = (node.get("MemberID") or node.get("EntryId") or node.get("ID") or nm, nm)
            for k, v in node.items():
                m = re.fullmatch(r"R(\d)", str(k))
                if k == "HoleScores" and isinstance(v, dict) and owner:
                    hv = [to_int(v.get(f"H{h}")) for h in range(1, 19)]
                    if all(hv):
                        p = players.setdefault(str(owner[0]), {"id": str(owner[0]), "name": owner[1], "rounds": {}})
                        p["rounds"][str(rnd or 1)] = {"score": sum(hv), "holes": hv}
                else:
                    visit(v, owner, int(m[1]) if m else rnd)
        elif isinstance(node, list):
            for v in node: visit(v, owner, rnd)
    visit(js, None, None)
    return list(players.values())


def fetch_golfbox(e, cid):
    c, _, cls = str(cid).partition("/")
    js = get_json(GOLFBOX_CLASS.format(cid=c, cls=cls) if cls else GOLFBOX.format(cid=c), referer="https://scores.golfbox.dk/")
    return {"source": "GolfBox", "competition": cid, "par": None, "players": walk_golfbox(js)}


# ---------------------------------------------------------------- 4. Golfstat
def cells(row_html):
    return [re.sub(r"<[^>]+>|&nbsp;", " ", c).strip() for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", row_html, re.S)]


def eighteen(vals):
    n = [int(v) for v in vals if v.isdigit()]
    if len(n) >= 21: return n[:9] + n[10:19]          # 9, OUT, 9, IN, TOT
    if len(n) in (18, 19, 20): return n[:18]
    return None


def parse_golfstat_cards(html):
    """Embedded scorecards HTML -> (par list, {round: {score, holes, tee}}).

    Golfstat lays a card out as rows of <div> cells (older pages used <table> rows): a header
    "Round: 3 - Course - Event - Tee Time: 8:45 - Start Hole: 2", then Hole / Yardage / Par / Score rows.
    Rounds come newest first, so the round number is read from each header, never counted."""
    if "<tr" in html and "Round:" not in html:               # old table layout
        par, rounds, rn = None, {}, 0
        for row in re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.S):
            c = cells(row)
            if not c: continue
            lab = c[0].lower()
            if lab.startswith("par") and not par: par = eighteen(c[1:])
            elif re.match(r"(score|rd|round|r)\s*\d*$", lab):
                h = eighteen(c[1:])
                if h:
                    m = re.search(r"\d+", lab); rn = int(m[0]) if m else rn + 1
                    rounds[str(rn)] = {"score": sum(h), "holes": h}
        return par, rounds
    text = re.sub(r"</div>|</td>|<br\s*/?>", "|", html)
    text = re.sub(r"<[^>]+>|&nbsp;", " ", text)
    toks = [re.sub(r"\s+", " ", t).strip() for t in text.split("|")]
    toks = [t for t in toks if t]
    par, rounds, rn, tee, i = None, {}, None, None, 0
    while i < len(toks):
        t = toks[i]
        m = re.match(r"Round:\s*(\d+)", t)
        if m:
            rn = m[1]; tm = re.search(r"Tee Time:\s*(\d{1,2}):(\d\d)", t)
            tee = "T%02d:%s" % (int(tm[1]), tm[2]) if tm else None
        elif t in ("Par", "Score") and rn:
            vals = toks[i + 1:i + 22]
            h = eighteen(vals)
            if h:
                if t == "Par": par = par or h
                else:
                    r = {"score": sum(h), "holes": h}
                    if tee: r["tee"] = tee
                    rounds[rn] = r
                i += 21
        i += 1
    return par, rounds


def golfstat_players(html):
    """Scorecard ids (pcid) in leaderboard order, with the player name from the link or row they sit in."""
    seen, ids, names = set(), [], {}
    for m in re.finditer(r"getScorecard\(\s*'?(\d+)'?\s*,\s*'?(\d+)'?\s*,\s*'?(\d+)'?", html):
        pc = m[3]
        if pc in seen: continue
        seen.add(pc); ids.append(pc)
        after = html[m.end(): m.end() + 400]
        nm = re.search(r">\s*([^<>]{3,60}?)\s*</a>", after) or re.search(r"class=\"name\"[^>]*>\s*([^<]{3,60})", after)
        if nm: names[pc] = re.sub(r"\s+", " ", nm[1]).strip()
    return ids, names


def fetch_golfstat(e, tid):
    html = get_text(f"{GOLFSTAT}/gsnav.cfm?pg=player&tid={tid}")
    ids, names = golfstat_players(html)
    if not ids: raise RuntimeError(f"Golfstat: no scorecard links on the leaderboard page ({len(html)} bytes)")

    def one(pcid):
        # the page's own call: /cfc/ at the site root, arguments passed as one JSON argumentCollection
        args = json.dumps({"tid": int(tid), "pcid": int(pcid), "returnJSON": 1, "showImage": 0, "bg": "05643A"})
        url = ("https://results.golfstat.com/cfc/javascriptCallsPL.cfc?method=getEmbeddedScorecardsAllRounds"
               "&returnFormat=json&argumentCollection=" + urllib.parse.quote(args))
        try:
            js = get_json(url, referer=f"{GOLFSTAT}/gsnav.cfm?pg=player&tid={tid}")
            par, rounds = parse_golfstat_cards(js.get("CONTENT") or js.get("content") or "")
            return {"id": pcid, "name": names.get(pcid, ""), "rounds": rounds}, par
        except Exception: return None, None   # noqa: BLE001
    out, par = [], None
    for p, pr in pmap(one, ids):
        if p and p["rounds"]: out.append(p); par = par or pr
    if not out: raise RuntimeError(f"Golfstat: {len(ids)} scorecard links but no cards came back")
    return {"source": "Golfstat", "tid": tid, "par": par, "players": out}


# ---------------------------------------------------------------- 5. LET (OCS)
def parse_let_scores(js):
    """LET results feed -> (par, players). Every player's hole-by-hole and tee time per round."""
    par = [int(x) for x in (js.get("course_par") or "").split(",") if x.strip().isdigit()][:18] or None
    out = []
    for e in (js.get("scores") or {}).get("scores_entry") or []:
        rounds = {}
        for rn in range(1, 7):
            sc = str(e.get(f"score_R{rn}", ""))
            if not sc.isdigit(): continue
            hv = [int(x) if x.strip().isdigit() else None for x in str(e.get(f"hole_scores_R{rn}", "")).split(",")[:18]]
            r = {"score": int(sc)}
            if len(hv) == 18 and all(hv): r["holes"] = hv
            t = e.get(f"time_R{rn}") or ""
            if ":" in t: r["tee"] = "T%02d:%s" % (int(t.split(":")[0]), t.split(":")[1][:2])
            rounds[str(rn)] = r
        if rounds:
            out.append({"id": str(e.get("member_no", "")), "name": re.sub(r"\s*\([A-Z]{3}\)$", "", e.get("name", "")), "pos": e.get("pos", ""), "rounds": rounds})
    return par, out


def fetch_let(e, tourn):
    """{season}/{season}-{tourn}-scores-P*{n}ESC0{n}.json is the final-round results feed the LET site loads."""
    if not tourn: raise RuntimeError("no LET tournament code")
    season = e["date"][:4]
    for n in (4, 3, 2, 5):
        url = f"{OCS}/{season}/{season}-{tourn}-scores-P*{n}ESC0{n}.json"
        try: js = get_json(url, tries=2, referer="https://ladieseuropeantour.com/")
        except Exception: continue   # noqa: BLE001
        par, players = parse_let_scores(js)
        if players: return {"source": "LET (OCS)", "tourn": tourn, "par": par, "players": players}
    raise RuntimeError(f"no LET results feed for tournament {tourn} {season}")


# ---------------------------------------------------------------- planning
def parse_anwa_feed(js):
    """anwagolf.com scores.json -> players with round totals and hole-by-hole (rounds 1-2 Champions Retreat, 3 Augusta National)."""
    out = []
    for p in ((js.get("data") or {}).get("player") or []):
        rounds = {}
        for rn in (1, 2, 3):
            r = p.get(f"round{rn}") or {}
            sc = [x for x in (r.get("scores") or []) if x is not None]
            if r.get("total") and len(sc) == 18 and sum(sc) == r["total"]:
                rounds[str(rn)] = {"score": r["total"], "holes": sc}
            elif r.get("total") and r.get("roundStatus") == "Finished":
                rounds[str(rn)] = {"score": r["total"]}
        if rounds:
            out.append({"id": str(p.get("id", "")), "name": p.get("full_name") or "", "pos": p.get("pos", ""), "rounds": rounds})
    return out


def parse_anwa_history(js):
    """anwagolf.com/en_US/json/gen/history/{year}.json -> every player's round totals (no holes)."""
    out = []
    for p in ((js.get("history") or {}).get("data") or []):
        rounds = {str(rn): {"score": int(p[f"round{rn}"])} for rn in (1, 2, 3, 4) if str(p.get(f"round{rn}", "")).isdigit()}
        if rounds: out.append({"id": "", "name": p.get("name", ""), "pos": p.get("position", ""), "rounds": rounds})
    return out


def fetch_anwa(e):
    """ANWA fields. Hole-by-hole from the ANWA's live-scoring feed as the Wayback Machine archived it (2022, 2024, 2025);
    otherwise every player's round totals from the ANWA's own past-results page feed (all years)."""
    yr = e["date"][:4]
    feed = f"anwagolf.com/en_US/scores/feeds/{yr}/scores.json"
    try:
        caps = get_json(f"https://web.archive.org/cdx/search/cdx?url={feed}&output=json&filter=statuscode:200&limit=-1")
        if caps and len(caps) >= 2:
            ts = caps[-1][1]
            players = parse_anwa_feed(get_json(f"https://web.archive.org/web/{ts}id_/https://www.{feed}"))
            if len(players) >= 10:
                # the archived feed is a snapshot; take finished rounds from it and totals for the rest from the results page
                try:
                    hist = {p["name"].lower(): p for p in parse_anwa_history(get_json(f"https://www.anwagolf.com/en_US/json/gen/history/{yr}.json", referer="https://www.anwagolf.com/"))}
                    for p in players:
                        h = hist.get(p["name"].lower())
                        if h:
                            p["pos"] = h["pos"]
                            for rn, r in h["rounds"].items(): p["rounds"].setdefault(rn, r)
                except Exception: pass   # noqa: BLE001
                return {"source": f"anwagolf.com feed (Wayback {ts})", "par": None, "players": players}
    except Exception: pass   # noqa: BLE001
    players = parse_anwa_history(get_json(f"https://www.anwagolf.com/en_US/json/gen/history/{yr}.json", referer="https://www.anwagolf.com/"))
    return {"source": "anwagolf.com past results", "par": None, "players": players}


def plan(e, codes, let_codes):
    eid, ev, yr = e["event_id"], e["event"], int(e["date"][:4])
    if e["category"] in ("LPGA", "Major") or e["tour"].startswith("LPGA"):
        c = lpga_code(e, codes)
        steps = ([("lpga.com", c)] if c else []) + [("ESPN", None)]
        return steps
    if "Augusta National" in ev: return [("ANWA", None), ("ESPN", None)]
    for (name, y), cid in GOLFBOX_IDS.items():
        if ev.startswith(name) and y == yr: return [("GolfBox", cid)]
    m = re.search(r"pg=player&tid=(\d+)", e["source_url"])
    if m: return [("Golfstat", m[1])]
    if e["category"] in ("LET", "Q-School") and e["tour"].startswith("LET"):
        t = let_codes.get(eid)
        return [("LET", t)] if t else ([("LET", None)] if not let_codes else [])
    return []


def let_codes_by_event():
    """LET tournament codes come from her season feed (tourn_start dd/mm/yy -> tourn_code)."""
    out = {}
    evs = [e for e in events() if e["tour"].startswith("LET")]   # LET events and LET Q-School
    for season in sorted({e["date"][:4] for e in evs}):
        try: feed = get_json(f"{OCS}/{season}/{season}-players-912803")
        except Exception: continue   # noqa: BLE001
        t = (feed.get("tourns") or {}).get("tourn_details") or []
        for td in (t if isinstance(t, list) else [t]):
            dd, mm, yy = (td.get("tourn_start") or "0/0/0").split("/")
            iso = f"20{yy}-{mm}-{dd}"
            for e in evs:
                if e["date"] == iso: out[e["event_id"]] = td.get("tourn_code")
    return out


def run(max_minutes, only=None, force=False, list_only=False):
    t0 = time.time()
    codes = load_json("lpga_codes.json", {}) or {}
    letc = {} if list_only else let_codes_by_event()
    todo = [e for e in events() if (not only or e["event_id"] in only)]
    status = load_json("field_status.json", {})
    done = n_new = 0
    for e in sorted(todo, key=lambda x: x["date"], reverse=True):
        eid, steps = e["event_id"], plan(e, codes, letc)
        if list_only:
            if steps: log(f"  {eid:24} {e['event'][:44]:44} -> {', '.join(s for s, _ in steps)}")
            continue
        if not steps: continue
        st_ = status.get(eid, {})
        totals_only = st_.get("source") in ("Clippd", "anwagolf.com past results")   # retried in case cards appear
        if os.path.exists(path(eid)) and not force and not totals_only: done += 1; continue
        # don't hammer sources that had nothing last time: totals-only events are re-tried monthly, failures fortnightly
        last = st_.get("retried") if totals_only else (st_.get("when") if st_.get("ok") is False else None)
        if last and not force and (date.today() - date.fromisoformat(last)).days < (28 if totals_only else 14): continue
        if (time.time() - t0) / 60 > max_minutes: log("  time budget used; the next run continues"); break
        got, errs = None, []
        for src, arg in steps:
            try:
                if src == "lpga.com": got = fetch_lpga(e, arg)
                elif src == "ESPN":
                    eid_espn = espn_find(e)
                    if not eid_espn: raise RuntimeError("event not found on ESPN scoreboard")
                    got = fetch_espn(e, eid_espn)
                elif src == "GolfBox": got = fetch_golfbox(e, arg)
                elif src == "Golfstat": got = fetch_golfstat(e, arg)
                elif src == "LET": got = fetch_let(e, arg)
                elif src == "ANWA": got = fetch_anwa(e)
                if got and len(got["players"]) >= 10: break
                errs.append(f"{src}: only {len(got['players']) if got else 0} players"); got = None
            except Exception as ex:   # noqa: BLE001
                errs.append(f"{src}: {ex}")
        if got and os.path.exists(path(eid)) and totals_only and not any(r.get("holes") for p in got["players"] for r in p["rounds"].values()):
            status[eid]["retried"] = date.today().isoformat()
            log(f"  = {eid}: still round totals only; keeping what is stored"); continue
        if got:
            got.update(event_id=eid, event=e["event"], date=e["date"], fetched=date.today().isoformat())
            save(eid, got); n_new += 1
            nh = sum(1 for p in got["players"] for r in p["rounds"].values() if r.get("holes"))
            status[eid] = {"ok": True, "source": got["source"], "players": len(got["players"]), "starters": sum(1 for p in got["players"] if p["rounds"]), "cards": nh, "when": got["fetched"]}
            log(f"  + {eid}: {got['source']}, {len(got['players'])} players, {nh} hole-by-hole rounds")
        elif os.path.exists(path(eid)):
            if eid in status: status[eid]["retried"] = date.today().isoformat()
            log(f"  = {eid}: no hole-by-hole source yet; keeping the Clippd round scores")
        else:
            status[eid] = {"ok": False, "errors": errs[-3:], "when": date.today().isoformat()}
            log(f"  ! {eid}: " + " | ".join(errs))
    if not list_only:
        from common import save_json
        save_json("field_status.json", status)
        log(f"Field data: {n_new} new event(s), {done} already stored.")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--max-minutes", type=float, default=25)
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--list", action="store_true")
    a = ap.parse_args()
    run(a.max_minutes, a.only, a.force, a.list)
