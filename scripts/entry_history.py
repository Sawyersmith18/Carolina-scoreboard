"""Entry history for the "Will she get in?" planner badges (raw/entry/).

Collects what decides how deep a field goes, so scripts/entry_odds.py can turn a player's place in line into a chance:
  1. LET: every 2026 LET field (round-1 draw from the LET scoring feed, codes from raw/schedule_let.json).
     Compared with the 2025 Q-School finishing order it shows how far into Category 16 (Q-School 21-50) each field went.
  2. Epson Tour: the 2026 start-of-season priority list and the 2027 draft list (PDFs from epsontour.com),
     and every 2026 Epson field, so each field's depth can be read as "everyone down to No. X got in".
Run in GitHub Actions (the tour sites are not reachable from every machine):
  python scripts/entry_history.py [--probe]
--probe prints what the Epson endpoints answer, to find the results feed.
--summarize only rebuilds scripts/entry_depth.json (the small summary the dashboards read) from raw/entry/."""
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
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "entry_depth.json")
    with open(path, "w", encoding="utf-8") as f: json.dump(out, f, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    log(f"entry: wrote scripts/entry_depth.json ({len(out.get('let_2026', {}).get('events', []))} LET, {len(out.get('epson_2026', {}).get('events', []))} Epson events)")


def probe_live():
    """Where the newest lists and entry lists live (run once from Actions with --probe-live)."""
    def show(u, kind="text", ref=None):
        try:
            t = get_text(u, tries=1, headers={"Accept": "application/json, text/html, */*", "Referer": ref or u.split("/-/")[0] + "/"})
            log(f"PROBE {u}\n  {len(t)} chars: {t[:300]!r}")
            for m in sorted(set(re.findall(r"/-/media/files/[^\"'\s>]*?(?:priority|reshuffle|entry|field|qualif)[^\"'\s>]*?\.pdf", t, re.I)))[:30]: log(f"  pdf {m}")
            for m in sorted(set(re.findall(r"https?://[a-z0-9.-]*ocs[^\"'\s>]{0,120}", t)))[:20]: log(f"  ocs {m}")
            for m in sorted(set(re.findall(r'"(/-/[a-z]+/[a-zA-Z]+)\?', t)))[:30]: log(f"  api {m}")
            return t
        except Exception as ex:   # noqa: BLE001
            log(f"PROBE {u}: {ex}")
        finally:
            time.sleep(PAUSE)
    # Epson: pages that may link the newest priority list
    for u in [f"{EPSON}/players/priority-list", f"{EPSON}/priority-list", f"{EPSON}/players", f"{EPSON}/membership", f"{EPSON}/players/eligibility",
              f"{EPSON}/-/players/prioritylist?year=2027", f"{EPSON}/-/players/priorityList?year=2026"]:
        show(u)
    # LPGA: priority list page, tournament list, field / commitments, local qualifying
    L = "https://www.lpga.com"
    for u in [f"{L}/players/priority-list", f"{L}/athletes/priority-list", f"{L}/-/tournaments/list?year=2026", f"{L}/tournaments/local-qualifying-information/results",
              f"{L}/tournaments/local-qualifying-information/schedule"]:
        show(u)
    lst = None
    try: lst = get_json(f"{L}/-/tournaments/list?year=2026", tries=1, referer=L + "/")["result"]
    except Exception as ex: log(f"lpga list: {ex}")   # noqa: E701,BLE001
    codes = [t["tournamentCode"] for m in (lst or {}).get("months", []) for t in m.get("list", []) if t.get("tournamentCode")]
    log(f"lpga 2026 codes: {codes[:40]}")
    c = codes[len(codes) // 2] if codes else "CHNA"
    for path in ["field", "fields", "entries", "entrylist", "commitments", "pairings", "teetimes", "alternates", "qualifiers", "localqualifying"]:
        show(f"{L}/-/tournaments/{path}?code={c}&year=2026")
    # LET: Order of Merit and entry-list feeds on the scoring service
    for u in [f"{OCS}/2026/2026-oom-PT.json", f"{OCS}/2026/oom-PT.json", f"{OCS}/2026/2026-PT-oom.json", f"{OCS}/oom/2026-PT.json",
              f"{OCS}/2026/2026-1904-entries.json", f"{OCS}/2026/2026-1904-entrylist.json", f"{OCS}/2026/2026-1904-entry.json", f"{OCS}/2026/2026-1904-field.json",
              "https://ladieseuropeantour.com/order-of-merit?id=&oom=PT", "https://ladieseuropeantour.com/tournaments"]:
        show(u, ref="https://ladieseuropeantour.com/")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--probe", action="store_true")
    ap.add_argument("--summarize", action="store_true", help="only rebuild scripts/entry_depth.json")
    ap.add_argument("--probe-live", action="store_true", help="find the live list and entry feeds, then stop")
    ap.add_argument("--skip-let", action="store_true", help="keep the stored LET fields")
    a = ap.parse_args()
    if a.summarize: summarize(); return
    if a.probe_live: probe_live(); return
    if a.probe: probe()
    if not a.skip_let:
        lf = let_fields(2026)
        if sum(1 for e in lf["events"].values() if e["names"]) >= 5: save("let_fields_2026.json", lf)
    el = epson_lists()
    if el: save("epson_priority_lists.json", el)
    try:
        ef = epson_fields(2026)
        if sum(1 for e in ef["events"].values() if e["names"]) >= 5: save("epson_fields_2026.json", ef)
    except Exception as ex:   # noqa: BLE001
        log(f"entry: Epson fields not readable ({ex})")
    summarize()


if __name__ == "__main__":
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    main()
