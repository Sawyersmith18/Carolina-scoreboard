"""Pull LET results for a player whose events live in raw/manual_events.csv (the generic build: Caroline).

  python scripts/let_manual.py                    # LET events that have started and are recent or not yet filled, and her next start's tee sheet
  python scripts/let_manual.py --only <event_id>  # one event, even if already filled
  python scripts/let_manual.py --dry-run          # say what would change, write nothing

Needs player.json build.let_member (her LET member number, e.g. "913275"); without it the script does nothing.
Runs in the GitHub Action: the LET's scoring host (api.euro.ocs-software.com) is blocked from the Claude workspace.

For each event in manual_events.csv whose tour starts with "LET" and which has started:
  1. her season feed  {OCS}/{season}/{season}-players-{member}  gives the LET tournament code (matched on the start date)
     and, once the tour posts it, the official result (final_pos, total, to par)
  2. the scores feed the LET leaderboard loads  {OCS}/{season}/{season}-{code}-scores-P*{n}ESC0{n}.json  (latest round)
     gives every player's hole scores, tee time, starting tee, group and, on two-course events, each round's course
  3. writes
       raw/field/<event_id>.json.gz   the whole field (completed rounds only), her row marked "self";
                                      two-course events carry each round's course ("c") and each course's pars ("pars")
       raw/manual_events.csv          her row: status, position, rounds, total, to par; while the event is under way
                                      the note starts "Live: after round N ..." and that prefix goes when the result is final
       raw/manual_cards.txt           her hole-by-hole card for every completed round
       raw/next_tee.json              her next start's tee times and playing partners, once the draw is out
       raw/let_status.json            what was found, for the log
"""
import argparse, csv, gzip, io, json, os, re, sys
from datetime import date, datetime, timedelta, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import get_json, load_json, log, ROOT, RAW
import player

OCS = "https://api.euro.ocs-software.com/let/cache/let"
REF = "https://ladieseuropeantour.com/"
CFG = player.load(ROOT)
MEMBER = str(player.get(CFG, "build.let_member", "") or "")
LIVE = re.compile(r"^Live: [^.]*\.\s*")


# ---------------------------------------------------------------- small helpers
def iso(ddmmyy):
    m = re.match(r"(\d\d)/(\d\d)/(\d\d)", ddmmyy or "")
    return f"20{m[3]}-{m[2]}-{m[1]}" if m else None


def ints(s):
    return [int(x) if x.strip().lstrip("-").isdigit() else None for x in str(s or "").split(",")[:18]]


def clean_name(n, e=None):
    am = bool(re.search(r"\(a\)", n or "", re.I)) or str((e or {}).get("pro_ind") or "").strip().lower() == "am" or str((e or {}).get("amateur_ind") or "").strip() == "+"
    n = re.sub(r"\s*\([A-Za-z]{1,3}\)", "", n or "").strip()
    return n + (" (a)" if am else "")


def to_par(v):
    v = str(v or "").strip()
    return 0 if v.lower() in ("par", "e", "0") else int(v) if re.fullmatch(r"[+-]?\d+", v) else None


def season_feed(season):
    try:
        f = get_json(f"{OCS}/{season}/{season}-players-{MEMBER}", tries=2, referer=REF)
    except Exception as ex:   # noqa: BLE001
        log(f"let: no season feed for {season}: {ex}"); return []
    t = (f.get("tourns") or {}).get("tourn_details") or []
    return t if isinstance(t, list) else [t]


def scores_feed(season, code, top=6):
    """The newest round's board: it carries every earlier round too, and the next round's draw once it is out."""
    for n in range(top, 0, -1):
        try:
            js = get_json(f"{OCS}/{season}/{season}-{code}-scores-P*{n}ESC0{n}.json", tries=2, referer=REF)
        except Exception:   # noqa: BLE001
            continue
        if (js.get("scores") or {}).get("scores_entry"): return n, js
    return None, None


def entries(js):
    """Player rows only: the board also carries blank separator rows (the qualifying line)."""
    e = (js.get("scores") or {}).get("scores_entry") or []
    return [x for x in (e if isinstance(e, list) else [e]) if str(x.get("name") or "").strip()]


def is_her(e):
    return str(e.get("member_no") or e.get("id") or "") == MEMBER


def courses(js):
    """{course id: {"name", "yards"}} for two-course events (empty for one course)."""
    out = {}
    ce = (js.get("courses") or {}).get("courses_entry") or []
    for c in (ce if isinstance(ce, list) else [ce]):
        cid = c.get("course_X_id") or c.get("course_X_code")
        if not cid: continue
        name = next((v for k, v in c.items() if re.search(r"name", k, re.I) and isinstance(v, str) and v.strip()), cid)
        yards = next((ints(v) for k, v in c.items() if re.search(r"length_yards", k, re.I)), None)
        out[cid] = {"name": name, "yards": yards if yards and all(yards) and len(yards) == 18 else None}
    return out


def round_pars(e, rn):
    """A round's pars from that player's own card: hole score minus hole score to par."""
    sc, vp = ints(e.get(f"hole_scores_R{rn}")), ints(e.get(f"hole_vspars_R{rn}"))
    if len(sc) == 18 and len(vp) == 18 and all(x is not None for x in sc + vp):
        p = [a - b for a, b in zip(sc, vp)]
        if all(3 <= x <= 6 for x in p): return p
    return None


def tee_iso(t):
    m = re.match(r"(\d{1,2}):(\d\d)", t or "")
    return "T%02d:%s" % (int(m[1]), m[2]) if m else None


def to_utc(day_iso, hhmm, tzname):
    if not (day_iso and hhmm and tzname): return None
    from zoneinfo import ZoneInfo
    h, m = hhmm.split(":")[:2]
    dt = datetime.fromisoformat(f"{day_iso}T{int(h):02d}:{m[:2]}").replace(tzinfo=ZoneInfo(tzname))
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")


# ---------------------------------------------------------------- the field
def build_field(js, ev, code):
    multi = js.get("multi_course") == "Y"
    cs = courses(js) if multi else {}
    pars = {}
    players = []
    ents = entries(js)
    posn = {}
    for e in ents: posn[e.get("pos")] = posn.get(e.get("pos"), 0) + 1
    for e in ents:
        rounds = {}
        for rn in range(1, 7):
            sc = str(e.get(f"score_R{rn}") or "")
            if not sc.isdigit() or str(e.get(f"status_R{rn}") or "C") != "C": continue
            r = {"score": int(sc)}
            hv = ints(e.get(f"hole_scores_R{rn}"))
            if len(hv) == 18 and all(hv): r["holes"] = hv
            t = tee_iso(e.get(f"time_R{rn}"))
            if t: r["tee"] = t
            if str(e.get(f"tee_R{rn}") or "").isdigit(): r["s"] = int(e[f"tee_R{rn}"])
            if str(e.get(f"match_R{rn}") or "").isdigit(): r["g"] = int(e[f"match_R{rn}"])
            if multi and e.get(f"course_R{rn}"):
                r["c"] = e[f"course_R{rn}"]
                if r["c"] not in pars:
                    p = round_pars(e, rn)
                    if p: pars[r["c"]] = p
            rounds[str(rn)] = r
        pos = str(e.get("pos") or "")
        if pos.isdigit() and posn.get(pos, 0) > 1: pos = "T" + pos
        players.append({"id": "self" if is_her(e) else str(e.get("member_no") or ""), "name": clean_name(e.get("name"), e), "pos": pos, "rounds": rounds})
    par = [x for x in ints(js.get("course_par")) if x] if not multi else None
    out = {"event_id": ev["event_id"], "event": ev["event"], "date": ev["date"], "source": "LET (OCS)", "tourn": code,
           "par": par if par and len(par) == 18 else None, "players": players, "fetched": date.today().isoformat()}
    if multi:
        out["pars"] = pars
        out["courses"] = {k: v["name"] for k, v in cs.items()} or {k: k for k in pars}
    return out


# ---------------------------------------------------------------- her row and cards
def her_result(js, ev, td):
    me = next((e for e in entries(js) if is_her(e)), None)
    if not me: return None
    multi = js.get("multi_course") == "Y"
    cs = courses(js) if multi else {}
    yards1 = [x for x in ints(js.get("course_length_yards")) if x] if not multi else None
    done, cards = [], []
    for rn in range(1, 7):
        sc = str(me.get(f"score_R{rn}") or "")
        if not sc.isdigit() or str(me.get(f"status_R{rn}") or "C") != "C": continue
        done.append(int(sc))
        hv, p = ints(me.get(f"hole_scores_R{rn}")), round_pars(me, rn)
        if len(hv) == 18 and all(hv) and p:
            c = me.get(f"course_R{rn}") if multi else None
            yd = (cs.get(c) or {}).get("yards") if c else (yards1 if yards1 and len(yards1) == 18 else None)
            cards.append({"rn": rn, "date": iso(js.get(f"date_R{rn}")) or ev["date"], "pars": p, "scores": hv, "yards": yd,
                          "course": (cs.get(c) or {}).get("name") if c else None})
    final = bool(td and td.get("result_found") == "Y")
    pos = str(me.get("pos") or "")
    same = sum(1 for e in entries(js) if str(e.get("pos")) == pos)
    if final and td.get("final_pos"):
        fp = td["final_pos"]; pos = ("T" + fp.rstrip("=")) if fp.endswith("=") else fp
    elif pos.isdigit() and same > 1: pos = "T" + pos
    tp = to_par(td.get("t_vspar")) if final and td.get("t_vspar") else to_par(me.get("vspar"))
    mc = ""
    if final: mc = "N" if re.match(r"(MC|CUT)", pos, re.I) or td.get("cut") == "Y" else ("" if re.match(r"(WD|RTD|DQ)", pos, re.I) else "Y")
    return {"final": final, "rounds": done, "pos": pos, "to_par": tp, "made_cut": mc, "cards": cards,
            "total": int(td["t_score"]) if final and str(td.get("t_score", "")).isdigit() else (sum(done) if done else None)}


def rewrite_row(path, eid, fn):
    """Change one row of a CSV in place; every other line is left byte for byte."""
    raw = open(path, "rb").read().decode("utf-8")
    nl = "\r\n" if "\r\n" in raw else "\n"
    lines = raw.split(nl)
    head = next(csv.reader([lines[0]]))
    for i, ln in enumerate(lines):
        if not ln.startswith(eid + ","): continue
        row = dict(zip(head, next(csv.reader([ln]))))
        new = fn(dict(row))
        if new == row: return False
        buf = io.StringIO(); csv.writer(buf, lineterminator="").writerow([new.get(h, "") for h in head])
        lines[i] = buf.getvalue()
        open(path, "wb").write(nl.join(lines).encode("utf-8"))
        return True
    return False


def board_url(season, code, n):
    from urllib.parse import quote
    inner = f"https://info.ladieseuropeantour.com/tic/tmscores.cgi?tourn={code}~season={season}~params=P*{n}ESC0{n}~"
    return f"https://ladieseuropeantour.com/reports-page?url={quote(inner, safe='~')}&id={season}&code={code}&title=Round%20{n}%20Scoreboard"


def apply_row(m, res, code, n):
    rs = res["rounds"]
    if not rs: return m
    m = dict(m)
    m["status"] = "Professional"
    m["position"] = res["pos"]
    m["made_cut"] = res["made_cut"]
    m["rounds"] = str(len(rs))
    for i, k in enumerate(("r1", "r2", "r3", "r4")): m[k] = str(rs[i]) if i < len(rs) else ""
    m["total"] = str(res["total"]) if res["total"] is not None else ""
    m["to_par"] = ("+%d" % res["to_par"] if res["to_par"] > 0 else str(res["to_par"])) if res["to_par"] is not None else ""
    note = LIVE.sub("", m.get("note") or "")
    if not res["final"]:
        tp = m["to_par"] if m["to_par"] not in ("0", "") else "even par"
        note = f"Live: after round {len(rs)}, {res['pos']} at {tp} ({'-'.join(map(str, rs))}). " + note
    m["note"] = note.strip()
    m["source"] = f"LET scoring (OCS feed, tournament {code})"
    m["source_url"] = board_url(m["date"][:4], code, n)
    return m


def write_cards(path, eid, cards, code, url=""):
    raw = open(path, "rb").read().decode("utf-8") if os.path.exists(path) else "# C|event_id|round|date|pars (18)|scores (18)|yards (18)|source|url\n"
    nl = "\r\n" if "\r\n" in raw else "\n"
    keep = [ln for ln in raw.split(nl) if not ln.startswith(f"C|{eid}|")]
    while keep and keep[-1] == "": keep.pop()
    src = f"LET scoring (OCS feed, tournament {code})"
    for c in cards:
        keep.append("|".join(["C", eid, str(c["rn"]), c["date"], ",".join(map(str, c["pars"])), ",".join(map(str, c["scores"])),
                              ",".join(map(str, c["yards"])) if c.get("yards") else "", src + (f", {c['course']}" if c.get("course") else ""), url]))
    new = nl.join(keep) + nl
    if new == raw: return False
    open(path, "wb").write(new.encode("utf-8"))
    return True


# ---------------------------------------------------------------- her next start: tee times and partners
def next_tee(js, ev, code, tzname):
    me = next((e for e in entries(js) if is_her(e)), None)
    if not me: return {"event": None, "rounds": []}
    def tees(e):
        out = {}
        for rn in range(1, 7):
            t = str(e.get(f"time_R{rn}") or "")
            if ":" not in t: continue
            out[rn] = {"t": to_utc(iso(js.get(f"date_R{rn}")), t, tzname), "s": int(e[f"tee_R{rn}"]) if str(e.get(f"tee_R{rn}") or "").isdigit() else None,
                       "g": int(e[f"match_R{rn}"]) if str(e.get(f"match_R{rn}") or "").isdigit() else None, "dur": e.get(f"pft_dur_R{rn}") or None,
                       "c": e.get(f"course_R{rn}") or None}
        return out
    mine, everyone = tees(me), [(clean_name(e.get("name"), e), tees(e)) for e in entries(js) if not is_her(e)]
    cs = courses(js)
    rounds = []
    for rn, r in sorted(mine.items()):
        if not r["t"]: continue
        grp = [n for n, t in everyone if rn in t and ((r["g"] is not None and t[rn]["g"] == r["g"] and t[rn]["c"] == r["c"]) or
                                                      (r["g"] is None and t[rn]["t"] == r["t"] and t[rn]["s"] == r["s"]))]
        rounds.append({"rn": rn, "t": r["t"], "start": r["s"], "group": r["g"], "dur": r["dur"],
                       "course": (cs.get(r["c"]) or {}).get("name") if r["c"] else None, "partners": [{"name": n} for n in grp]})
    return {"event": ev["event"], "tour": "LET", "start": ev["date"], "end": ev.get("end") or None, "course": ev.get("course"),
            "tz": tzname, "code": code, "tv": [], "rounds": rounds}


def tz_for(ev):
    up = load_json("upcoming.json", {}) or {}
    for lst in (v for k, v in up.items() if k != "checked"):
        for u in lst:
            if u.get("start") == ev["date"] and u.get("tz"): return u["tz"]
    try:
        from timezonefinder import TimezoneFinder
        for lst in (v for k, v in up.items() if k != "checked"):
            for u in lst:
                if u.get("start") == ev["date"] and u.get("lat") is not None: return TimezoneFinder().timezone_at(lat=u["lat"], lng=u["lon"])
    except Exception:   # noqa: BLE001
        pass
    return None


# ---------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    if not MEMBER: log("let: no build.let_member in player.json; nothing to do"); return
    mpath = os.path.join(RAW, "manual_events.csv")
    if not os.path.exists(mpath): log("let: no manual_events.csv"); return
    today = date.today()
    evs = [m for m in csv.DictReader(open(mpath, encoding="utf-8")) if (m.get("tour") or "").startswith("LET")]
    fdir = os.path.join(RAW, "field")
    def stored_source(eid):
        p = os.path.join(fdir, eid + ".json.gz")
        if not os.path.exists(p): return None
        with gzip.open(p, "rt", encoding="utf-8") as g: return json.load(g).get("source")
    todo = []
    for m in evs:
        start = date.fromisoformat(m["date"])
        end = date.fromisoformat(m["end"]) if m.get("end") else start
        if a.only: (todo.append(m) if m["event_id"] in a.only else None); continue
        if start > today + timedelta(days=10): continue
        if start <= today and (m["status"] == "Upcoming" or stored_source(m["event_id"]) != "LET (OCS)" or end >= today - timedelta(days=3)): todo.append(m)
        elif m["status"] == "Upcoming": todo.append(m)   # starts within ten days: only the tee sheet
    if not todo: log("let: nothing due"); return
    tds = {}
    for season in sorted({m["date"][:4] for m in todo}):
        for td in season_feed(season):
            d = iso(td.get("tourn_start"))
            if d: tds[d] = td
    status, nt = load_json("let_status.json", {}) or {}, None
    for m in sorted(todo, key=lambda x: x["date"]):
        eid, td = m["event_id"], tds.get(m["date"])
        if not td:
            log(f"let {eid}: no tournament on {m['date']} in her season feed"); status[eid] = {"ok": False, "why": "not in her season feed", "when": today.isoformat()}; continue
        code = td.get("tourn_code")
        n, js = scores_feed(m["date"][:4], code)
        if not js:
            log(f"let {eid}: no scores feed yet for {code}"); status[eid] = {"ok": False, "code": code, "why": "no scores feed", "when": today.isoformat()}; continue
        start = date.fromisoformat(m["date"]); end = date.fromisoformat(m["end"]) if m.get("end") else start
        started = start <= today or a.only
        if start - timedelta(days=10) <= today <= end and nt is None and td.get("result_found") != "Y":   # her next or current start: the watch guide's tee sheet
            nt = next_tee(js, m, code, tz_for(m))
        if not started: status[eid] = {"ok": True, "code": code, "draw": bool(nt and nt["rounds"]), "when": today.isoformat()}; continue
        fld = build_field(js, m, code)
        res = her_result(js, m, td)
        nd = sum(1 for p in fld["players"] if p["rounds"])
        nh = sum(1 for p in fld["players"] for r in p["rounds"].values() if r.get("holes"))
        log(f"let {eid} ({code}, board R{n}): {len(fld['players'])} players, {nd} with a completed round, {nh} hole-by-hole rounds"
            + (f"; her: {res['pos']} {'-'.join(map(str, res['rounds']))}{' (final)' if res['final'] else ''}, {len(res['cards'])} cards" if res else "; she is not on the board"))
        status[eid] = {"ok": True, "code": code, "board": n, "players": len(fld["players"]), "cards": nh, "final": bool(res and res["final"]), "when": today.isoformat()}
        if a.dry_run: continue
        if nd >= 10:
            os.makedirs(fdir, exist_ok=True)
            with gzip.GzipFile(os.path.join(fdir, eid + ".json.gz"), "wb", mtime=0) as g:
                g.write(json.dumps(fld, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode())
        if res and res["rounds"]:
            if rewrite_row(mpath, eid, lambda row: apply_row(row, res, code, n)): log(f"  her row updated: {res['pos']}")
            if res["cards"] and write_cards(os.path.join(RAW, "manual_cards.txt"), eid, res["cards"], code, board_url(m["date"][:4], code, n)): log(f"  {len(res['cards'])} cards written")
    if not a.dry_run:
        with open(os.path.join(RAW, "let_status.json"), "w", encoding="utf-8") as f: json.dump(status, f, indent=1, sort_keys=True)
        old = load_json("next_tee.json", None)
        new = nt if nt is not None else ({"event": None, "rounds": []} if old is None or old.get("event") else None)
        if new is not None and {k: v for k, v in (old or {}).items() if k != "fetched"} != new:
            new["fetched"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
            with open(os.path.join(RAW, "next_tee.json"), "w", encoding="utf-8") as f: json.dump(new, f, ensure_ascii=False, indent=1)
            log("let next tee: " + (f"{new['event']}: " + "; ".join(f"R{r['rn']} {r['t']} tee {r['start']} with " + ", ".join(p['name'] for p in r['partners']) for r in new["rounds"]) if new.get("event") else "none"))


if __name__ == "__main__":
    main()
