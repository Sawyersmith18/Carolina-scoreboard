"""Entry history for the "Will she get in?" planner badges (raw/entry/).

Collects what decides how deep a field goes, so scripts/entry_odds.py can turn a player's place in line into a chance:
  1. LET: every 2026 LET field (round-1 draw from the LET scoring feed, codes from raw/schedule_let.json).
     Compared with the 2025 Q-School finishing order it shows how far into Category 16 (Q-School 21-50) each field went.
  2. Epson Tour: the 2026 start-of-season priority list and the 2027 draft list (PDFs from epsontour.com),
     and every 2026 Epson field, so each field's depth can be read as "everyone down to No. X got in".
Run in GitHub Actions (the tour sites are not reachable from every machine):
  python scripts/entry_history.py [--probe]
--probe prints what the Epson endpoints answer, to find the results feed.
--summarize only rebuilds scripts/entry_depth.json (the small summary the dashboards read) from raw/entry/.
--live only refreshes scripts/entry_live.json: the newest Epson priority list (her number and category), her LET
exemption category, Order of Merit place and entry status at each LET event."""
import argparse, gzip, json, os, re, subprocess, sys, tempfile, time, urllib.request
from common import ROOT, RAW, get_json, get_text, load_json, log

OUT = os.path.join(RAW, "entry")
OCS = "https://api.euro.ocs-software.com/let/cache/let"
EPSON = "https://www.epsontour.com"
EPSON_LISTS = {
    "2026-start": "https://www.epsontour.com/-/media/files/priority-list/2026/2026epson-tour-plstart-of-seasonfinal011626.pdf",
    "2026-aug": "https://www.epsontour.com/-/media/files/epson-tour/priority-list/2026/2026_epson-tour_priority-list_v29_08-24-26.pdf",
    "2027-draft": "https://www.epsontour.com/-/media/files/epson-tour/priority-list/2027/2027_epson-tour_priority-list_v00_start-of-season_draft.pdf",
}
PAUSE = 1.5


def save(name, obj):
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=1, sort_keys=True)
    log(f"entry: wrote raw/entry/{name}")


def clean(n):
    return re.sub(r"\s*\((?:[A-Z]{3}|a|am|AM)\)\s*$", "", n or "").strip()


# ---------------------------------------------------------------- LET
def let_fields(season=2026):
    sched = load_json("schedule_let.json", {}) or {}
    evs = [e for e in sched.get("events", []) if e.get("code") and str(sched.get("season")) == str(season)]
    out = {}
    for e in evs:
        names = []
        for n in (1, 2):
            try:
                js = get_json(f"{OCS}/{season}/{season}-{e['code']}-scores-P*{n}ESC0{n}.json", tries=2, referer="https://ladieseuropeantour.com/")
                names = [clean(x.get("name")) for x in (js.get("scores") or {}).get("scores_entry") or [] if clean(x.get("name"))]
            except Exception:   # noqa: BLE001
                names = []
            if names: break
            time.sleep(PAUSE)
        out[e["code"]] = {"ev": e["ev"], "d": e["d"], "type": e.get("type"), "field": e.get("field"), "names": names}
        log(f"  let {e['d']} {e['ev']}: {len(names)} players")
        time.sleep(PAUSE)
    return {"season": season, "source": "LET scoring feed (OCS), round-1 draw", "events": out}


# ---------------------------------------------------------------- Epson priority lists
def pdf_text(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as r: data = r.read()
    with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
        f.write(data); f.flush()
        return subprocess.run(["pdftotext", "-layout", f.name, "-"], capture_output=True, text=True, check=True).stdout


def parse_priority_list(text):
    """'128.  Carolina Chacarra' rows, each under the category heading ('C. Final Qualifying: ...') above it."""
    rows, cat = [], None
    for line in text.splitlines():
        m = re.match(r"\s*([A-O])\.\s+([A-Z][^:]{2,60}):", line)
        if m: cat = m.group(1)
        for num, name in re.findall(r"(\d{1,3})\.\s+([A-Z][^\d*]+?)(?=\s{2,}\d{1,3}\.|\s*\*|\s*$)", line):
            nm = re.sub(r"\s+", " ", name).strip()
            if nm and not re.search(r"Priority|Members|Players|List|Category|Tour", nm):
                rows.append({"n": int(num), "name": nm, "cat": cat, "flag": "medical" if "*" in line.split(nm, 1)[-1][:4] else ""})
    seen, out = set(), []
    for r in sorted(rows, key=lambda r: r["n"]):
        if r["n"] in seen: continue
        seen.add(r["n"]); out.append(r)
    return out


def epson_lists():
    out = {}
    for k, url in EPSON_LISTS.items():
        try:
            rows = parse_priority_list(pdf_text(url))
            out[k] = {"url": url, "players": rows}
            log(f"  epson list {k}: {len(rows)} players; categories " + ", ".join(f"{c} {sum(1 for r in rows if r['cat'] == c)}" for c in sorted({r['cat'] for r in rows if r['cat']})))
        except Exception as ex:   # noqa: BLE001
            log(f"  epson list {k}: not readable ({ex})")
        time.sleep(PAUSE)
    return out


# ---------------------------------------------------------------- Epson fields
def epson_events(year=2026):
    """Tournament ids from the Epson stats picker (the same service lpga.com uses)."""
    js = get_json(f"{EPSON}/-/statistics/tournamentSelect?year={year}", tries=2, referer=f"{EPSON}/stats")
    return [{"id": t["value"], "name": t.get("text", "")} for t in js.get("result") or [] if t.get("value")]


def epson_fields(year=2026):
    """Every Epson field of the season: who teed up (round-1 starters) and how they got in, where the feed says."""
    lst = get_json(f"{EPSON}/-/tournaments/list?year={year}", tries=2, referer=f"{EPSON}/tournaments")["result"]
    evs = [t for m in lst.get("months", []) for t in m.get("list", []) if t.get("tournamentCode")]
    out = {}
    for t in evs:
        code = t["tournamentCode"]
        try:
            res = get_json(f"{EPSON}/-/tournaments/results?code={code}&year={year}", tries=2, referer=f"{EPSON}/")["result"] or {}
        except Exception as ex:   # noqa: BLE001
            log(f"  epson {code}: no results ({ex})"); time.sleep(PAUSE); continue
        names, kinds = [], {}
        for en in res.get("entries", []) or []:
            pl = en.get("player") or {}
            n = " ".join(x for x in (pl.get("firstName"), pl.get("lastName")) if x) or pl.get("name", "")
            sc = [x for x in en.get("scores") or [] if str(x).isdigit()]
            if n and sc: names.append(n)
            for k in ("entryType", "exemptCategory", "category", "qualifier", "status"):
                if en.get(k) not in (None, ""): kinds[k] = kinds.get(k, 0) + 1
        tour = res.get("tournament") or {}
        out[code] = {"ev": t.get("name"), "dates": t.get("dateRange"), "start": tour.get("startDate") or tour.get("tournamentStartDate"), "names": names}
        log(f"  epson {code} {t.get('name')} {t.get('dateRange')}: {len(names)} starters" + (f"; entry fields {kinds}" if kinds else "") + ("" if names or not res else f"; result keys {list(res)[:12]}"))
        if not out.get("_shown") and res.get("entries"):
            out["_shown"] = True; log("  sample entry: " + json.dumps(res["entries"][0])[:700])
        time.sleep(PAUSE)
    out.pop("_shown", None)
    return {"season": year, "source": "epsontour.com results", "events": out}


def probe():
    try:
        ms = (get_json(f"{OCS}/profiles/index_LET", tries=2, referer="https://ladieseuropeantour.com/players").get("MEMBERS") or {}).get("PLAYER") or []
        from collections import Counter
        log(f"PROBE LET members: {len(ms)}; keys {sorted({k for m in ms for k in m})}")
        for t in ("912803", "913275"): log("  " + json.dumps(next((m for m in ms if m.get("REFNO") == t), None), ensure_ascii=False))
        for k in ("EXEMPT_DESC", "EXEMPT", "EXEMPT_CODE", "STATUS", "MEMBER"):
            c = Counter(str(m.get(k)) for m in ms if k in m)
            if c: log(f"  {k}: " + json.dumps(sorted(c.items()), ensure_ascii=False)[:5000])
    except Exception as ex:   # noqa: BLE001
        log(f"PROBE LET members: {ex}")
    try:
        rows = let_oom(2026); log(f"PROBE LET Order of Merit: {len(rows)} rows, {rows[:3]}")
        by = {}
        for m in ms: by.setdefault(m.get("EXEMPT_DESC"), []).append(m)
        for k in ("10: Top 70 Reshuffle", "14: Re-Ranking", "16: #21-50 Qualifying-School"):
            for m in (by.get(k) or [])[:4]: log(f"PROBE place {m.get('FULL_NAME')} [{k}]: {json.dumps(let_place(m.get('REFNO'), ms, rows))}")
    except Exception as ex:   # noqa: BLE001
        log(f"PROBE LET Order of Merit: {ex}")
    try:
        for ev in lpga_field_names("2026-11-12"):
            log(f"PROBE ESPN LPGA {ev['date']} {ev['name']}: {len(ev['names'])} names, e.g. {ev['names'][:4]}")
    except Exception as ex:   # noqa: BLE001
        log(f"PROBE ESPN LPGA: {ex}")
    tries = [f"{EPSON}/-/statistics/tournamentSelect?year=2026",
             f"{EPSON}/-/tournaments/schedule?year=2026",
             f"{EPSON}/-/tournaments/list?year=2026",
             f"{EPSON}/tournaments?year=2026",
             f"{EPSON}/-/tournaments/results?code=ABC&year=2026"]
    for u in tries:
        try:
            t = get_text(u, tries=1, headers={"Accept": "application/json, text/html", "Referer": EPSON + "/"})
            log(f"PROBE {u}\n  {len(t)} chars: {t[:600]!r}")
            for m in sorted(set(re.findall(r"/tournaments/20\d\d/[a-z0-9-]+", t)))[:40]: log(f"  link {m}")
            for m in sorted(set(re.findall(r'"code"\s*:\s*"([^"]+)"', t)))[:40]: log(f"  code {m}")
        except Exception as ex:   # noqa: BLE001
            log(f"PROBE {u}: {ex}")
        time.sleep(PAUSE)


# ---------------------------------------------------------------- summary for the build (scripts/entry_depth.json)
def nkey(n):
    import unicodedata
    n = unicodedata.normalize("NFKD", n or "").encode("ascii", "ignore").decode().lower()
    t = re.sub(r"\((a|am)\)", " ", n)
    t = re.sub(r"[^a-z ]", " ", t).split()
    return f"{t[0][0]} {t[-1]}" if len(t) > 1 else " ".join(t)


def summarize():
    """How deep each 2026 field went: LET into Q-School Category 16, Epson down the January priority list."""
    out = {"note": "Built by scripts/entry_history.py --summarize from raw/entry/. LET: how far into Q-School Category 16 (2025 Q-School 21-50, in finishing order) each 2026 field went. Epson: how far down the January 2026 priority list each 2026 field went (90th percentile of the list numbers of the players who teed up)."}
    qs_path = os.path.join(RAW, "field", "2025-let-qschool.json.gz")
    lf = load_json(os.path.join("entry", "let_fields_2026.json"), None)
    if lf and os.path.exists(qs_path):
        with gzip.open(qs_path, "rt", encoding="utf-8") as g: qs = json.load(g)
        pn = lambda p: int(re.sub(r"\D", "", str(p.get("pos") or "999")) or 999)
        back = lambda p: [p["rounds"][k]["score"] for k in sorted(p["rounds"], key=int)][::-1]
        c16 = [nkey(p["name"]) for p in sorted((p for p in qs["players"] if 21 <= pn(p) <= 50), key=lambda p: (pn(p), back(p)))]
        c12 = {nkey(p["name"]) for p in qs["players"] if pn(p) <= 20}
        ev = []
        for e in sorted(lf["events"].values(), key=lambda e: e["d"]):
            ks = {nkey(n) for n in e["names"]}
            ranks = [i + 1 for i, k in enumerate(c16) if k in ks]
            ev.append({"ev": e["ev"], "d": e["d"], "starters": len(e["names"]), "c16_in": len(ranks), "c16_deepest": max(ranks) if ranks else 0,
                       "c16_ranks": ranks, "c12_in": sum(1 for k in c12 if k in ks)})
        out["let_2026"] = {"c16_size": len(c16), "c12_size": len(c12), "events": ev}
    el = load_json(os.path.join("entry", "epson_priority_lists.json"), None)
    ef = load_json(os.path.join("entry", "epson_fields_2026.json"), None)
    if el and ef and el.get("2026-start"):
        jan = {nkey(p["name"]): p for p in el["2026-start"]["players"]}
        ev = []
        for code, e in ef["events"].items():
            ns = sorted(jan[k]["n"] for k in map(nkey, e["names"]) if k in jan)
            if not ns: continue
            ev.append({"ev": e["ev"], "dates": e["dates"], "code": code, "starters": len(e["names"]), "p90": ns[int(0.9 * (len(ns) - 1))],
                       "c_in": sum(1 for k in map(nkey, e["names"]) if k in jan and jan[k]["cat"] == "C"), "off_list": sum(1 for k in map(nkey, e["names"]) if k not in jan)})
        cats = lambda rows: {c: sum(1 for r in rows if r["cat"] == c) for c in sorted({r["cat"] for r in rows if r["cat"]})}
        out["epson_2026"] = {"events": ev, "list_sizes": {k: len(v["players"]) for k, v in el.items()}, "categories": {k: cats(v["players"]) for k, v in el.items()},
                             "urls": {k: v["url"] for k, v in el.items()}}
        out["epson_lists"] = {k: {nkey(p["name"]): [p["n"], p["cat"]] for p in v["players"]} for k, v in el.items()}
    lp = load_json(os.path.join("entry", "lpga_2025.json"), None)
    if lp: out["lpga_reshuffle"] = lpga_reshuffle_summary(lp)
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "entry_depth.json")
    with open(path, "w", encoding="utf-8") as f: json.dump(out, f, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    log(f"entry: wrote scripts/entry_depth.json ({len(out.get('let_2026', {}).get('events', []))} LET, {len(out.get('epson_2026', {}).get('events', []))} Epson events)")


def words_of(s):
    return {w for w in re.sub(r"[^a-z ]", " ", (s or "").lower()).split() if len(w) > 3 and w not in ("lpga", "championship", "classic", "open", "presented", "women")}


def _plan_events():
    try:
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "planner_2027.json"), encoding="utf-8") as f: return json.load(f)["events"]
    except (FileNotFoundError, ValueError, KeyError):
        return []


LPGA_NOT_FULL = re.compile(r"chevron|u\.s\. women|kpmg|evian|aig|tour championship|match play|crown|grant thornton|tournament of champions", re.I)


def lpga_reshuffle_summary(d):
    """One LPGA season: when the reshuffles fell, and how many full fields conditional members got into
    afterwards, by the points they had at the reshuffle. Also what a finish is worth in points."""
    import statistics as st
    ev = sorted(d["events"], key=lambda e: e.get("start") or "")
    L = d["lists"]
    fp = lambda p: float(str(p.get("pts") or 0).replace(",", "") or 0)
    full = lambda e: sum(1 for p in e["players"] if p["started"]) >= 132 and not LPGA_NOT_FULL.search(e["name"])
    snaps, cum = [], {}
    for e in ev:
        for p in e["players"]: k = nkey(p["name"]); cum[k] = cum.get(k, 0) + fp(p)
        snaps.append(dict(cum))
    def reshuffle_at(lst):   # the event after which the re-seeded category's order matches the points order
        ks = [nkey(r["name"]) for r in lst["players"] if r["cat"] == 13]
        ok = [i for i in range(len(ev)) if sum(1 for k in ks if snaps[i].get(k, 0) > 0) >= len(ks) / 2]   # once most of them have points
        return max(ok, key=lambda i: sum(a == b for a, b in zip(sorted(ks, key=lambda k: -snaps[i].get(k, 0)), ks)))
    i1 = reshuffle_at(L["reshuffle1"])
    i2 = next((i for i, e in enumerate(ev) if e["name"].startswith("AIG")), len(ev) - 1)
    start = {nkey(r["name"]): r for r in L["start"]["players"]}
    c15 = min(r["n"] for r in L["start"]["players"] if r["cat"] == 15)
    cond = [k for k, r in start.items() if r["n"] >= c15]
    starts = lambda k, evs: sum(1 for e in evs for p in e["players"] if p["started"] and nkey(p["name"]) == k)
    def bands(i, j):
        win = [e for e in ev[i + 1:j + 1] if full(e)]
        rows = [(snaps[i].get(k, 0), starts(k, win) / max(1, len(win))) for k in cond]
        out = []
        for lo, hi, lab in ((0.001, 25, "1-24"), (25, 50, "25-49"), (50, 1e9, "50+")):
            g = [r for r in rows if lo <= r[0] < hi]
            if g: out.append({"points": lab, "players": len(g), "share": round(min(1.0, st.median(r[1] for r in g)), 2)})
        return {"after": ev[i]["name"], "dates": ev[i].get("dates"), "full_fields_until_next": len(win), "bands": out}
    bypos = {}
    for e in ev:
        if not full(e): continue
        for p in e["players"]:
            m = re.sub(r"\D", "", str(p.get("pos") or ""))
            if m and fp(p) > 0: bypos.setdefault(int(m), []).append(fp(p))
    return {"season": d["season"], "first": bands(i1, i2), "second": bands(i2, len(ev) - 1),
            "points_by_finish": {str(k): round(st.median(bypos[k])) for k in (1, 5, 10, 15, 20, 30, 40, 50, 65) if bypos.get(k)},
            "full_fields_before_first": sum(1 for e in ev[:i1 + 1] if full(e))}


# ---------------------------------------------------------------- live status (scripts/entry_live.json), refreshed every run
TRACK = [{"who": "Carolina López-Chacarra", "let": "912803", "epson": "Carolina Chacarra"},
         {"who": "Caroline Smith", "let": "913275", "epson": "Caroline Smith"}]
LIVE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "entry_live.json")


def newest_epson_list(year):
    """The newest priority list the Epson Tour links from its players page: (url, label)."""
    html = get_text(f"{EPSON}/players", tries=2)
    paths = sorted(set(re.findall(r"/-/media/files/[^\"'\s>]*?priority-list[^\"'\s>]*?\.pdf", html, re.I)))
    def rank(u):
        y = re.search(r"/(20\d\d)/", u); v = re.search(r"_v(\d+)", u); d = re.search(r"(\d\d)-(\d\d)-(\d\d)\.pdf$", u)
        return (int(y.group(1)) if y else 0, int(v.group(1)) if v else -1, d.groups() if d else ())
    paths = [u for u in paths if rank(u)[0] >= year] or paths
    if not paths: return None, None
    u = max(paths, key=rank)
    return EPSON + u if u.startswith("/") else u, os.path.basename(u)


ESPN_SB = "https://site.api.espn.com/apis/site/v2/sports/golf/lpga/scoreboard"


def lpga_field_names(day_iso):
    """Players in the LPGA field of the event starting around this date (ESPN posts the field before play)."""
    js = get_json(f"{ESPN_SB}?dates={day_iso.replace('-', '')}", tries=2)
    out = []
    for ev in js.get("events") or []:
        names = [((c.get("athlete") or {}).get("displayName") or "") for comp in ev.get("competitions") or [] for c in comp.get("competitors") or []]
        out.append({"name": ev.get("name"), "date": (ev.get("date") or "")[:10], "names": [n for n in names if n]})
    return out


def let_oom(season):
    """The LET Order of Merit: [{ref, name, pos, pts}]."""
    js = get_json(f"{OCS}/{season}/{season}-ooms-oom-PT.json", tries=2, referer="https://ladieseuropeantour.com/order-of-merit")
    best = []
    def walk(o):   # the player rows are the longest list of records in the feed
        nonlocal best
        if isinstance(o, list):
            if len(o) > len(best) and all(isinstance(x, dict) for x in o): best = o
            for x in o: walk(x)
        elif isinstance(o, dict):
            for x in o.values(): walk(x)
    walk(js)
    if best and "playerno" not in best[0]: log(f"entry live: Order of Merit row keys {sorted(best[0])}: {json.dumps(best[0])[:500]}")
    out = []
    for r in best:
        pos = re.sub(r"\D", "", str(r.get("pos") or r.get("position") or ""))
        ref = str(r.get("playerno") or "")
        pts = re.sub(r"[^\d.]", "", str(r.get("oom_value") or "0")) or "0"
        if pos: out.append({"ref": ref, "name": r.get("name") or r.get("full_name") or "", "pos": int(pos), "pts": float(pts)})
    return out


def let_place(ref, members, oom):
    """Where a member stands on the LET's own order of entry. The tour fills its fields category by category (1 to 20),
    so her overall place is everyone in a higher category plus her place inside her own.
    Categories 10 and 14 are in Order of Merit order; in the others only the number ahead and the size are known here.
    'rerank' is the same count if the tour re-ranked today: the top 70 on the Order of Merit go to category 10 and
    everyone else in 14 to 20 with points goes to 14 in Order of Merit order. Categories 1 to 9 and 11 to 13 don't move."""
    cn = lambda m: int((re.match(r"(\d+)", m.get("EXEMPT_DESC") or "") or [0, 0])[1] or 0)
    cats = {str(m.get("REFNO")): cn(m) for m in members if cn(m)}
    pos = {r["ref"]: r["pos"] for r in oom if r["pts"] > 0}
    mine = cats.get(str(ref))
    if not mine: return None
    size = lambda f: sum(1 for c in cats.values() if f(c))
    out = {"cat": mine, "ahead": size(lambda c: c < mine), "size": size(lambda c: c == mine), "members": len(cats), "oom": pos.get(str(ref))}
    if mine in (10, 14) and out["oom"]:
        out["rank"] = 1 + sum(1 for r, c in cats.items() if c == mine and pos.get(r, 10**6) < out["oom"]); out["overall"] = out["ahead"] + out["rank"]
    me = out["oom"]
    if me and mine >= 10 and mine not in (11, 12, 13):
        up = {r for r, c in cats.items() if (c == 10 or c >= 14) and pos.get(r, 999) <= 70}
        if me <= 70: n, ahead = 10, size(lambda c: c < 10); group = up
        else:
            n = 14; group = {r for r, c in cats.items() if (c == 10 or c >= 14) and r in pos and r not in up}
            ahead = size(lambda c: c < 10 or c in (11, 12, 13)) + len(up)
        rank = 1 + sum(1 for r in group if pos[r] < me)
        out["rerank"] = {"cat": n, "rank": rank, "size": len(group), "overall": ahead + rank}
    return out


def live_status():
    old = {}
    try: old = json.load(open(LIVE, encoding="utf-8"))
    except (FileNotFoundError, ValueError): pass   # noqa: E701
    from datetime import date
    today = date.today(); season = today.year + (1 if today.month == 12 else 0)
    out = {"checked": today.isoformat(), "season": season, "epson": old.get("epson") or {}, "epson_history": old.get("epson_history") or {},
           "let": old.get("let") or {}, "let_history": old.get("let_history") or {}, "lpga_list": old.get("lpga_list") or {}}
    # Epson: the newest list and where each tracked player sits on it
    try:
        url, label = newest_epson_list(season)
        if url and url != (out["epson"] or {}).get("url"):
            txt = pdf_text(url); rows = parse_priority_list(txt)
            when = re.search(r"([A-Z]{3})[-/](\d\d)[-/](20\d\d)|(\d\d)/([A-Z]{3})/(20\d\d)", txt)
            stamp = "-".join(x for x in (when.groups() if when else ()) if x)
            by = {nkey(r["name"]): r for r in rows}
            pls = {}
            for t in TRACK:
                r = by.get(nkey(t["epson"]))
                if not r: continue
                same = [x["n"] for x in rows if x["cat"] == r["cat"]]   # numbers run on within a category, so a row the PDF text garbles doesn't shift her place
                pls[t["who"]] = {"n": r["n"], "cat": r["cat"], "cat_rank": r["n"] - min(same) + 1, "cat_size": max(same) - min(same) + 1}
                h = out["epson_history"].setdefault(t["who"], [])
                if not h or h[-1]["url"] != url: h.append({"url": url, "label": label, "stamp": stamp, "seen": today.isoformat(), **pls[t["who"]]})
            out["epson"] = {"url": url, "label": label, "stamp": stamp, "seen": today.isoformat(), "players": pls, "size": len(rows)}
            log(f"entry live: Epson list {label} ({stamp}): " + ", ".join(f"{k} No. {v['n']} ({v['cat']})" for k, v in pls.items()))
        else:
            log(f"entry live: Epson list unchanged ({label})")
    except Exception as ex:   # noqa: BLE001
        log(f"entry live: Epson list not readable ({ex})")
    time.sleep(PAUSE)
    # LPGA: the season's priority list, once published under one of its usual names
    try:
        lpl = out.get("lpga_list") or {}
        cands = [f"https://www.lpga.com/-/media/files/priority-list/{season}/{season}-lpga-tour-priority-list{x}.pdf"
                 for x in ("-draft_start-of-season", "_start-of-season", "-start-of-season", "_reshuffle1", "_reshuffle2", "-final_start-of-season")]
        for u in cands:
            if u in (lpl.get("seen_urls") or []): continue
            try: txt = pdf_text(u)
            except Exception: time.sleep(PAUSE); continue   # noqa: BLE001,E701
            from lpga_reshuffle import parse_numeric_list
            rows = parse_numeric_list(txt); by = {nkey(r["name"]): r for r in rows}
            pls = {t["who"]: {"n": by[k]["n"], "cat": by[k]["cat"]} for t in TRACK for k in (nkey(t["who"]), nkey(t["epson"])) if k in by}
            lpl = {"url": u, "label": os.path.basename(u), "seen": today.isoformat(), "players": pls, "seen_urls": (lpl.get("seen_urls") or []) + [u]}
            log(f"entry live: LPGA list {os.path.basename(u)}: " + (", ".join(f"{k} No. {v['n']} (category {v['cat']})" for k, v in pls.items()) or "tracked players not found"))
            time.sleep(PAUSE)
        out["lpga_list"] = lpl
    except Exception as ex:   # noqa: BLE001
        log(f"entry live: LPGA list check failed ({ex})")
    # LET: exemption category from the member list; entries and Order of Merit from each player's season feed
    try:
        mem = {p.get("REFNO"): p for p in ((get_json(f"{OCS}/profiles/index_LET", tries=2, referer="https://ladieseuropeantour.com/players").get("MEMBERS") or {}).get("PLAYER") or [])}
    except Exception as ex:   # noqa: BLE001
        mem = {}; log(f"entry live: LET member list not readable ({ex})")
    oomt = []
    if today.year == season:   # in December the feed still has last season's list and points
        try: oomt = let_oom(season)
        except Exception as ex: log(f"entry live: LET Order of Merit not readable ({ex})")   # noqa: BLE001,E701
    out["let_place"] = old.get("let_place") or {}; out["let_place_history"] = old.get("let_place_history") or {}
    for t in TRACK:
        mid = t["let"]; rec = dict(out["let"].get(mid) or {}); m = mem.get(mid)
        if m:
            rec["category"] = (m.get("EXEMPT_DESC") or "").strip() or None
            h = out["let_history"].setdefault(t["who"], [])
            if rec["category"] and (not h or h[-1]["category"] != rec["category"]): h.append({"category": rec["category"], "seen": today.isoformat()})
        entries, oom = [], None
        for yr in sorted({today.year, season}):
            try:
                f = get_json(f"{OCS}/{yr}/{yr}-players-{mid}", tries=2, referer="https://ladieseuropeantour.com/")
            except Exception:   # noqa: BLE001
                continue
            for e in ((f.get("tourns") or {}).get("tourn_details") or []):
                if isinstance(e, dict) and e.get("tourn_code"):
                    entries.append({k: e.get(k) for k in ("tourn_code", "tourn_name", "tourn_start", "entry_code", "entry_text", "result_found", "final_pos")})
            for o in (((f.get("ooms") or {}).get("tourn_details")) or []):
                if isinstance(o, dict) and o.get("tour") == "LET" and str(yr) == str(season): oom = {"name": o.get("oom_name"), "pos": o.get("pos"), "points": o.get("points"), "cash": o.get("cash")}
            time.sleep(PAUSE)
        pl = let_place(mid, list(mem.values()), oomt) if today.year == season and mem else None
        if pl and today.month < 5 and sum(1 for m in mem.values() if (m.get("EXEMPT_DESC") or "").startswith("14:")) > 20: pl = None   # category 14 only fills at the first re-rank, so this is still last season's list
        if pl:
            out["let_place"][t["who"]] = {**pl, "season": season, "checked": today.isoformat()}
            h = [x for x in out["let_place_history"].get(t["who"], []) if x.get("season") == season]
            row = {**{k: pl.get(k) for k in ("cat", "ahead", "size", "rank", "overall", "oom", "rerank")}, "season": season}
            if not h or {k: v for k, v in h[-1].items() if k != "seen"} != row: h.append({**row, "seen": today.isoformat()})
            out["let_place_history"][t["who"]] = h[-40:]
            log(f"entry live: LET place {t['who']}: category {pl['cat']}, {pl['ahead']} ahead in higher categories, re-rank today {pl.get('rerank')}")
        rec.update({"who": t["who"], "entries": entries, "oom": oom, "checked": today.isoformat()})
        out["let"][mid] = rec
        log(f"entry live: LET {t['who']}: {rec.get('category')}; {len(entries)} entries" + (f"; Order of Merit {oom['pos']}" if oom else ""))
    # LPGA: the posted field of each event in the next ten days (a qualifier or an invitation puts her in it)
    from datetime import timedelta
    pl = _plan_events()
    soon = [e for e in pl if e["tour"] == "LPGA" and today <= date.fromisoformat(e["d"]) <= today + timedelta(days=10)]
    out["lpga_fields"] = {}
    for e in soon:
        try:
            evs = lpga_field_names(e["d"])
        except Exception as ex:   # noqa: BLE001
            log(f"entry live: LPGA field for {e['ev']} not readable ({ex})"); continue
        best = max(evs, key=lambda x: len(words_of(x["name"]) & words_of(e["ev"])), default=None)
        if best and best["names"]:
            ks = {nkey(n) for n in best["names"]}
            out["lpga_fields"][e["key"]] = {"n": len(best["names"]), "espn_name": best["name"], "checked": today.isoformat(),
                                            "in": {t["who"]: nkey(t["epson"]) in ks or nkey(t["who"]) in ks for t in TRACK}}
            log(f"entry live: LPGA {e['ev']}: field of {len(best['names'])}; " + ", ".join(f"{k} {'in' if v else 'not in'}" for k, v in out["lpga_fields"][e["key"]]["in"].items()))
        time.sleep(PAUSE)
    with open(LIVE, "w", encoding="utf-8") as f: json.dump(out, f, ensure_ascii=False, indent=1, sort_keys=True)



def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--probe", action="store_true")
    ap.add_argument("--summarize", action="store_true", help="only rebuild scripts/entry_depth.json")
    ap.add_argument("--live", action="store_true", help="only refresh scripts/entry_live.json (the players' current status)")
    ap.add_argument("--history", action="store_true", help="fetch the 2026 history again (otherwise only what is missing)")
    a = ap.parse_args()
    if a.summarize: summarize(); return
    if a.live: live_status(); return
    if a.probe: probe()
    have = lambda n: os.path.exists(os.path.join(OUT, n))
    if a.history or not have("let_fields_2026.json"):
        lf = let_fields(2026)
        if sum(1 for e in lf["events"].values() if e["names"]) >= 5: save("let_fields_2026.json", lf)
    if a.history or not have("epson_priority_lists.json"):
        el = epson_lists()
        if el: save("epson_priority_lists.json", el)
    if a.history or not have("epson_fields_2026.json"):
        try:
            ef = epson_fields(2026)
            if sum(1 for e in ef["events"].values() if e["names"]) >= 5: save("epson_fields_2026.json", ef)
        except Exception as ex:   # noqa: BLE001
            log(f"entry: Epson fields not readable ({ex})")
    summarize()
    live_status()


if __name__ == "__main__":
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    main()
