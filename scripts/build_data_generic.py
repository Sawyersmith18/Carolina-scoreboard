"""Build data/*.csv for a player whose raw/ folder holds WAGR, Clippd, Golfstat, BlueGolf and hand-entered results.

build_data.py hands over to this file when player.json sets "build": {"data": "generic"}. Carolina's build
(no player.json) never comes here. It writes the same files as build_data.py:

  data/events.csv, rounds.csv, holes.csv, matches.csv
  raw/field/<event_id>.json.gz   every stored leaderboard, in the shape field_stats.py reads, so the
                                 head-to-head and vs-the-field views work (field data only, never her results)

Sources read from raw/ (each is optional):
  wagr_events_*.txt         W rows: WAGR event history
  clippd_*.txt              E/C rows: Clippd Scoreboard events and hole-by-hole cards
  golfstat_cards_*.txt      G/C rows: Golfstat headers and cards (matched to WAGR events by date)
  bluegolf_ijga.txt         junior results (IJGA / MAJGT), with *_cards.txt (S rows) and *_fields.txt (L rows)
  wapt_*.txt                P/S/X rows, with wapt_*_fields.txt (F rows)
  jwgc.txt, ilpga_iwo.txt, nxxt_*.txt   P rows, optional C cards, F fields
  manual_events.csv, manual_cards.txt, fields_manual.txt, fields_holes_*.txt (hole-by-hole fields typed from results pages)
  match_play.txt            X rows: her individual matches
"""
import csv, glob, gzip, json, os, re
from datetime import date, timedelta

MON = {m: i + 1 for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split())}
RESULT = {-3: "Albatross", -2: "Eagle", -1: "Birdie", 0: "Par", 1: "Bogey"}
US_STATES = set("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND "
                "OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split())
STATE_NAMES = {"Illinois": "IL", "Michigan": "MI", "Indiana": "IN", "Ohio": "OH", "Florida": "FL", "Kentucky": "KY",
               "Texas": "TX", "Wisconsin": "WI", "California": "CA", "Arizona": "AZ", "Georgia": "GA"}
ISO = {"Spain": 724, "United States": 840, "England": 826, "Scotland": 826, "Canada": 124, "Mexico": 484,
       "Bahamas": 44, "Morocco": 504, "Puerto Rico": 630, "France": 250, "Ireland": 372}


def main(ROOT, cfg):
    RAW, OUT = os.path.join(ROOT, "raw"), os.path.join(ROOT, "data")
    os.makedirs(OUT, exist_ok=True)
    B = cfg.get("build", {})
    ME = B.get("name") or cfg.get("name", "")
    me_key = re.sub(r"[^a-z]", "", ME.lower())
    WAGR_URL, CLIPPD_URL = B.get("wagr_url", ""), B.get("clippd_url", "")
    GS_URL = "https://results.golfstat.com/public/leaderboards/gsnav.cfm?pg=player&tid={}"
    COLLEGE_FROM, PRO_FROM = B.get("college_from", "2100-01-01"), B.get("pro_from", "2100-01-01")
    TEAMS = B.get("college_teams", [])   # [{"team": "Wake Forest", "from": "2021-07-01", "to": "2023-07-31"}, ...]
    OV = B.get("event_overrides", {})    # event_id -> {field: value}; "drop_rounds": true clears wrong round scores, "rounds": "73-80" replaces them

    events, rounds, holes, fields = [], [], [], {}

    def lines(*pats):
        for pat in pats:
            for fn in sorted(glob.glob(os.path.join(RAW, pat))):
                for line in open(fn, encoding="utf-8"):
                    if line.strip() and not line.startswith("#"): yield line.rstrip("\n")

    def is_me(name):
        return re.sub(r"\(.*?\)|[^a-z()]", "", (name or "").lower()) == me_key

    def team_on(d_):
        for t in TEAMS:
            if t["from"] <= d_ <= t.get("to", "9999"): return t["team"]
        return ""

    def pos_num(p):
        m = re.match(r"T?(\d+)", str(p or ""))
        return int(m.group(1)) if m else ""

    def season_label(start, category):
        y, m = int(start[:4]), int(start[5:7])
        if category == "College":
            return f"{y}-{str(y + 1)[2:]}" if m >= 7 else f"{y - 1}-{str(y)[2:]}"
        return str(y)

    def c18(v):
        """A card as 18 holes: accepts 18 values or 21 (front 9, out, back 9, in, total). None if any hole is missing."""
        v = v.split(",") if isinstance(v, str) else list(v)
        if len(v) == 21: v = v[0:9] + v[10:19]
        if len(v) != 18 or any(not str(x).strip() for x in v): return None
        return [int(x) for x in v]

    TEAM_FORMATS = {"four-ball", "fourball", "better-ball", "foursomes", "alternate shot", "scramble"}

    def add_round(eid, rnd, rdate, course, pars, scores, yards=None, team=False, source="", url="", start_hole=1):
        tot, par = sum(scores), sum(pars)
        diffs = [s - p for s, p in zip(scores, pars)]
        rounds.append({"event_id": eid, "round": rnd, "date": rdate, "course": course, "team_score": "Y" if team else "",
            "par": par, "score": tot, "to_par": tot - par, "front": sum(scores[:9]) if start_hole == 1 else "", "back": sum(scores[9:]) if len(scores) == 18 else sum(scores) if start_hole == 10 else "",
            "eagles": sum(1 for x in diffs if x <= -2), "birdies": sum(1 for x in diffs if x == -1),
            "pars": sum(1 for x in diffs if x == 0), "bogeys": sum(1 for x in diffs if x == 1),
            "doubles_plus": sum(1 for x in diffs if x >= 2), "putts": "", "fairways": "", "fairways_possible": "", "gir": "",
            "sg_total": "", "sg_ott": "", "sg_app": "", "sg_arg": "", "sg_putt": "",
            "holes_available": "Y", "source": source, "source_url": url})
        for i in range(len(scores)):   # 18 holes, or 9 for a 9-hole round
            holes.append({"event_id": eid, "round": rnd, "hole": i + start_hole, "par": pars[i], "yards": yards[i] if yards else "",
                          "score": scores[i], "to_par": diffs[i], "result": RESULT.get(diffs[i], "Double+" if diffs[i] >= 2 else "Eagle"),
                          "putts": "", "fairway": "", "gir": "", "team_score": "Y" if team else ""})
        return tot

    def add_score_only(eid, rnd, rdate, course, score, source, url, par="", team=False):
        rounds.append({"event_id": eid, "round": rnd, "date": rdate, "course": course, "team_score": "Y" if team else "",
            "par": par, "score": int(score), "to_par": int(score) - int(par) if par else "", "front": "", "back": "",
            "eagles": "", "birdies": "", "pars": "", "bogeys": "", "doubles_plus": "", "putts": "", "fairways": "",
            "fairways_possible": "", "gir": "", "sg_total": "", "sg_ott": "", "sg_app": "", "sg_arg": "", "sg_putt": "",
            "holes_available": "N", "source": source, "source_url": url})

    def event_row(**k):
        base = {"event_id": "", "date": "", "end": "", "season": "", "category": "", "tour": "", "status": "",
                "event": "", "course": "", "location": "", "position": "", "pos_num": "", "made_cut": "", "win": "",
                "field_size": "", "rounds_played": "", "r1": "", "r2": "", "r3": "", "r4": "", "r5": "", "r6": "", "total": "", "to_par": "",
                "money_usd": "", "money_eur": "", "partner": "", "data_level": "", "note": "", "source": "", "source_url": "",
                "wagr_event_id": "", "clippd_id": "", "match_record": "", "era": "", "team_type": "",
                "date_precision": "", "city": "", "state": "", "country": "", "iso_n": ""}
        base.update({a: b for a, b in k.items() if b is not None})
        base["season"] = season_label(base["date"], base["category"])
        base["pos_num"] = pos_num(base["position"])
        if not base["win"] and base["position"] in ("1", "1st"): base["win"] = "Y"
        events.append(base)
        return base

    def rr_cols(rs):
        rs = [str(x) for x in rs] + ["", "", "", "", "", ""]
        return dict(r1=rs[0], r2=rs[1], r3=rs[2], r4=rs[3], r5=rs[4], r6=rs[5])

    def md_dates(txt, year):
        """'Jun 24 - Jun 25' / 'Jul 6' / 'Oct 31 - Nov 1' -> ISO start, end."""
        m = re.findall(r"([A-Z][a-z]{2})[a-z]*\.? (\d{1,2})", txt)
        if not m: return "", ""
        a = date(year, MON[m[0][0]], int(m[0][1])); b = date(year, MON[m[-1][0]], int(m[-1][1]))
        return a.isoformat(), b.isoformat()

    def money(v):
        v = (v or "").replace("$", "").replace(",", "").strip()
        try: return round(float(v), 2) if float(v) else ""
        except ValueError: return ""

    def split_scores(txt):
        """'71-70-72-73--286' -> ([71, 70, 72, 73], 286); '70' -> ([70], 70)."""
        a, _, tot = (txt or "").partition("--")
        rs = [int(x) for x in re.findall(r"\d+", a)]
        return rs, (int(tot) if tot.strip().isdigit() else (sum(rs) if rs else ""))

    def store_field(eid, source, rows_, par=None, extra=None):
        """rows_: list of (pos, name, [round scores]). Kept as raw/field/<eid>.json.gz for field_stats.py."""
        players = []
        for pos, name, rs in rows_:
            rd = {str(i + 1): {"score": int(s)} for i, s in enumerate(rs) if str(s).strip().isdigit() and int(s) > 25}
            players.append({"id": "self" if is_me(name) else "", "name": re.sub(r"\s*\((a|p)\)\s*", " ", name).strip() + (" (a)" if "(a)" in name else ""),
                            "pos": pos, "rounds": rd})
        fields[eid] = {"event_id": eid, "source": source, "par": par, "players": players, **(extra or {})}

    # ---------------- WAGR + college cards ----------------
    clippd_events, clippd_cards = {}, {}
    for line in lines("clippd_*.txt"):
        p = line.split("|")
        if p[0] == "E": clippd_events[p[1]] = p
        elif p[0] == "C": clippd_cards.setdefault(p[1], []).append(p)
    gs_events, gs_cards = {}, {}
    for line in lines("golfstat_cards_*.txt"):
        p = line.split("|")
        if p[0] == "G":
            m = re.search(r"([A-Z][a-z]{2}) (\d{1,2})-(?:([A-Z][a-z]{2}) )?(\d{1,2}), (\d{4})", p[2])
            a = date(int(m[5]), MON[m[1]], int(m[2])); b = date(int(m[5]), MON[m[3] or m[1]], int(m[4]))
            name = re.sub(r" Par \d+ - .*", "", p[2]); course, _, title = name.partition(" - ")
            lm = re.search(r"Yards (.+?),? (?:US|USA)\b", p[2]) or re.search(r"Yards (.+?, Bahamas)", p[2])
            gs_events[p[1]] = {"tid": p[1], "start": a, "end": b, "course": course, "loc": lm.group(1).strip() if lm else ""}
        elif p[0] == "C": gs_cards.setdefault(p[1][2:], []).append(p)
    manual_cards = {}
    for line in lines("manual_cards.txt"):
        p = line.split("|")
        if p[0] in ("C", "C9"): manual_cards.setdefault(p[1], []).append(p)

    used_clippd, used_gs = set(), set()
    clippd_eid = {}   # clippd tournament id -> event id, for the full-field files
    for line in lines("wagr_events_*.txt"):
        p = line.split("|")
        if p[0] != "W": continue
        _, wid, name, s, e_, country, city, org, typ, fmt, sp, mp, fin, tot, rr, field = p[:16]
        eid = f"wagr-{wid}"
        o = OV.get(eid, {})
        cat = o.get("category") or ("College" if typ == "Collegiate" else "Junior" if typ == "Junior" else
                                    "Major" if "Women's Open" in name and "U.S." in name else "Amateur")
        rr_ = o.get("rounds") or ("" if o.get("drop_rounds") else rr)   # "rounds": "73-80" replaces WAGR's round scores
        rr_list = [int(x) for x in rr_.split("-") if x] if rr_ else []
        sp_i = int(sp or 0)
        made_cut = ("N" if fmt == "Strokeplay" and sp_i and len(rr_list) < sp_i or fin in ("MC", "CUT") else
                    "Y" if rr_list or fin.isdigit() else "")
        course, loc, src, url = "", city or country, "WAGR event history", WAGR_URL
        cards, card_src, card_url = [], "", ""
        if cat == "College":
            for k, ce in clippd_events.items():
                if k not in used_clippd and abs((date.fromisoformat(ce[3]) - date.fromisoformat(s)).days) <= 3:
                    used_clippd.add(k); clippd_eid[k] = eid; cards = [(c[2], c[3], c[4], c[5], c[6] if len(c) > 6 else "") for c in clippd_cards.get(k, [])]
                    card_src, card_url = "Clippd Scoreboard", CLIPPD_URL
                    course, loc = ce[5] or course, ce[6] or loc
                    break
        if not cards and rr_list:
            for tid, ge in gs_events.items():
                if tid not in used_gs and abs((ge["start"] - date.fromisoformat(s)).days) <= 3 and len(gs_cards.get(tid, [])) == len(rr_list):
                    used_gs.add(tid); cards = [(c[2], c[3], c[4], c[5], c[6] if len(c) > 6 else "") for c in gs_cards[tid]]
                    card_src, card_url = "Golfstat scorecards", GS_URL.format(tid)
                    course, loc = ge["course"], ge["loc"] or loc
                    break
        if not cards and eid in manual_cards:
            cards = [(c[2], "", c[4], c[5], c[6]) for c in manual_cards[eid]]; card_src, card_url = manual_cards[eid][0][7], manual_cards[eid][0][8]
        got = []
        for rn, cname, par_, sc_, yd_ in sorted(cards, key=lambda c: int(c[0])):
            pars, scs = c18(par_), c18(sc_)
            if pars and scs: got.append(add_round(eid, int(rn), s, cname or course, pars, scs, yards=c18(yd_) if yd_ else None, source=card_src, url=card_url))
        if got:
            assert got == rr_list or not rr_list, (eid, got, rr_list)
            rr_list = rr_list or got
        else:
            for i, sc in enumerate(rr_list): add_score_only(eid, i + 1, s, course, sc, "WAGR", WAGR_URL)
        lvl = "Hole-by-hole" if got else "Round scores" if rr_list else "Finish only"
        r = event_row(event_id=eid, date=s, end=e_, category=cat, tour=org, status="Amateur", event=name, course=course,
            location=loc, position=fin, made_cut=made_cut, field_size=field if fin != "Participant" else "",
            rounds_played=len(rr_list) or "", total=sum(rr_list) if rr_list else (tot if tot not in ("0", "") else ""),
            to_par=sum(x["to_par"] for x in rounds if x["event_id"] == eid and x["holes_available"] == "Y") if got else "",
            data_level=lvl, source=("WAGR (finish) + " + card_src) if got else src, source_url=card_url if got else url,
            wagr_event_id=wid, **rr_cols(rr_list))
        for k, v in o.items():
            if k in r: r[k] = v

    # Clippd events WAGR doesn't count (tri-matches, team events)
    for k, ce in clippd_events.items():
        if k in used_clippd: continue
        _, cid, name, s, e_, course, loc, pos, tp = (ce + [""] * 9)[:9]
        eid = f"clippd-{cid}"; got = []; clippd_eid[cid] = eid
        for c in sorted(clippd_cards.get(cid, []), key=lambda c: int(c[2])):
            pars, scs = c18(c[4]), c18(c[5])
            if pars and scs: got.append(add_round(eid, int(c[2]), s, c[3] or course, pars, scs, yards=c18(c[6]) if len(c) > 6 and c[6] else None, source="Clippd Scoreboard", url=CLIPPD_URL))
        event_row(event_id=eid, date=s, end=e_, category="College", tour="NCAA (not WAGR-counted)", status="Amateur",
            event=name, course=course, location=loc, position=pos, made_cut="Y" if got else "", rounds_played=len(got) or "",
            total=sum(got) if got else "", to_par=sum(x["to_par"] for x in rounds if x["event_id"] == eid) if got else "",
            data_level="Hole-by-hole" if got else "Finish only", note="Not counted by WAGR; found on Clippd.",
            source="Clippd Scoreboard", source_url=f"https://scoreboard.clippd.com/tournaments/{cid}", clippd_id=cid, **rr_cols(got))

    # Clippd full fields (raw/field_clippd_*.txt): every player's round scores to par, made into strokes with
    # the par of her own card for that round.
    for line in lines("field_clippd_*.txt"):
        cid, _, body = line.partition("#")
        eid = clippd_eid.get(cid.strip())
        if not eid or not body: continue
        rpar = {}
        for c in clippd_cards.get(cid.strip(), []):
            p_ = c[4].split(",")
            if p_ and p_[-1].isdigit(): rpar[int(c[2])] = int(p_[-1])
        rows_ = []
        for r in body.split(";"):
            f = r.split(",")
            if len(f) < 3: continue
            rs = []
            for i, v in enumerate(f[2:]):
                v = v.strip(); par = rpar.get(i + 1)
                rs.append(par + (0 if v == "E" else int(v)) if par and re.fullmatch(r"E|[+-]?\d+", v) else "")
            rows_.append((f[1], f[0], rs))
        store_field(eid, "Clippd Scoreboard (full field)", rows_)

    by_id = {e["event_id"]: e for e in events}

    def find_same(start, name_words):
        for e in events:
            if e["date"] and abs((date.fromisoformat(e["date"]) - date.fromisoformat(start)).days) <= 1 and any(w.lower() in e["event"].lower() for w in name_words):
                return e
        return None

    def c9(v):
        """A 9-hole card: 9 values, or 10 (9 holes and the total). None otherwise."""
        v = v.split(",") if isinstance(v, str) else list(v)
        if len(v) == 10: v = v[:9]
        if len(v) != 9 or any(not str(x).strip() for x in v): return None
        return [int(x) for x in v]

    def bluegolf_cards(path, start, eid, src_name, src_url, s_rows):
        got = []
        for p in s_rows.get(path, []):
            yards, pars = c18(p[6]), c18(p[7])
            if pars is None and c9(p[7]):   # 9-hole event
                yards, pars = c9(p[6]), c9(p[7])
                for rp in p[8:]:
                    rn, _, v = rp.partition(":")
                    sc = c9(v)
                    if sc: got.append(add_round(eid, int(rn[1:]), start, "", pars, sc, yards=yards, source=src_name, url=src_url))
                continue
            for rp in p[8:]:
                rn, _, v = rp.partition(":")
                sc = c18(v)
                if sc and pars: got.append(add_round(eid, int(rn[1:]), start, p[3] if not p[3].startswith(("IJGA", "MAJGT", "AWAPT", "Girls")) else "", pars, sc, yards=yards, source=src_name, url=src_url))
        return got

    # ---------------- BlueGolf juniors (IJGA / MAJGT) ----------------
    s_rows = {}
    for line in lines("bluegolf_*_cards.txt", "wapt_*.txt"):
        p = line.split("|")
        if p[0] == "S": s_rows.setdefault(p[1], []).append(p)
    l_rows = {}
    for line in lines("bluegolf_*_fields.txt"):
        p = line.split("|", 2)
        if p[0] == "L" and not p[2].startswith("ERR"): l_rows[p[1]] = p[2]
    for line in lines("bluegolf_ijga.txt"):
        p = line.split("|")
        if len(p) < 9 or not p[0].isdigit(): continue
        yr, dts, name, course, scores, pos, pts, path, cid = p[:9]
        path = path.replace("/leaderboard.htm", "")
        if "--0." in scores: continue   # match-play brackets (Chick Evans) come from WAGR
        start, end = md_dates(dts, int(yr))
        rs, total = split_scores(scores)
        site = path.split("/")[0]; host = re.sub(r"\d+$", "", site)
        url = f"https://{host}.bluegolf.com/bluegolf/{path}/leaderboard.htm"
        same = find_same(start, [w for w in re.findall(r"[A-Z][a-z]{3,}", name)[:2]] or [name])
        eid = same["event_id"] if same else "bg-" + path.split("/")[2]
        if same and same["data_level"] == "Hole-by-hole": continue
        if same:   # WAGR already lists it: add the cards only
            got = bluegolf_cards(path, start, eid, "BlueGolf scorecards", url, s_rows)
            if got:
                rounds[:] = [r for r in rounds if not (r["event_id"] == eid and r["holes_available"] == "N")]
                same.update(data_level="Hole-by-hole", course=same["course"] or course, source=same["source"] + " + BlueGolf scorecards")
            continue
        got = bluegolf_cards(path, start, eid, "BlueGolf scorecards", url, s_rows)
        if not got:
            for i, sc in enumerate(rs): add_score_only(eid, i + 1, start, course, sc, "BlueGolf results", url)
        elif len(got) < len(rs):   # a shortened round (e.g. 9 holes) stays score-only
            for i, sc in enumerate(rs[len(got):], len(got)): add_score_only(eid, i + 1, start, course, sc, "BlueGolf results", url)
        note = re.search(r"\((.*?)\)", name)
        event_row(event_id=eid, date=start, end=end, category="Junior", tour="MAJGT" if host == "majgt" else "IJGA",
            status="Amateur", event=re.sub(r"\s*\(.*?\)", "", name), course=course, location="", position=pos,
            made_cut="Y" if rs else "", rounds_played=len(rs) or "", total=total, data_level="Hole-by-hole" if got and len(got) == len(rs) else "Round scores" if rs else "Finish only",
            to_par=sum(x["to_par"] for x in rounds if x["event_id"] == eid and x["holes_available"] == "Y") if got and len(got) == len(rs) else "",
            note=note.group(1) if note else "", source="BlueGolf (" + host.upper() + ")", source_url=url, **rr_cols(rs))
        if path in l_rows:
            rows_ = []
            for r in l_rows[path].split(";"):
                f = r.split("^")
                rows_.append((f[0], f[1], f[3:-1] if len(f) > 4 else f[3:4]))
            store_field(eid, "BlueGolf leaderboard", rows_)

    # ---------------- Hand-entered events ----------------
    manual = list(csv.DictReader(open(os.path.join(RAW, "manual_events.csv"), encoding="utf-8"))) if os.path.exists(os.path.join(RAW, "manual_events.csv")) else []
    # Season supplements opt in to supplying par and nine-hole splits for score-only rounds.
    score_details = {}
    for path in sorted(glob.glob(os.path.join(RAW, "*_[0-9][0-9][0-9][0-9].json"))):
        with open(path, encoding="utf-8") as stream:
            season = json.load(stream)
        if isinstance(season, dict) and season.get("round_metadata") is True:
            score_details.update(season["events"])
    replaced = set(B.get("replaced_manual_prefixes", []))
    for m in manual:
        eid = m["event_id"]
        if any(eid.startswith(x) for x in replaced) or m["status"] == "Upcoming": continue
        rs = [m[k] for k in ("r1", "r2", "r3", "r4") if m[k]]
        w = find_same(m["date"], [m["event"]])
        if w and w["event_id"].startswith("wagr-") and not manual_cards.get(eid):   # WAGR has it: add what WAGR lacks
            w.update(course=w["course"] or m["course"], location=m["location"] or w["location"],
                     note=w["note"] or m["note"], to_par=w["to_par"] if w["to_par"] != "" else m["to_par"])
            for r in rounds:
                if r["event_id"] == w["event_id"] and not r["course"]: r["course"] = m["course"]
            continue
        got = []
        team = m["team_type"].lower() in TEAM_FORMATS   # better-ball / alternate-shot scores stay out of her individual stats
        for p in sorted(manual_cards.get(eid, []), key=lambda x: int(x[2])):
            if p[0] == "C9":
                pars, scs = [int(x) for x in p[4].split(",")], [int(x) for x in p[5].split(",")]
                yards = [int(x) for x in p[6].split(",")] if p[6] else None
                start_hole = int(p[9])
                if len(pars) != 9 or len(scs) != 9 or (yards is not None and len(yards) != 9) or start_hole not in (1, 10):
                    raise ValueError(f"Invalid nine-hole card for {eid}")
                rn = int(p[2])
                if rn <= len(rs) and sum(scs) != int(rs[rn - 1]):
                    raise ValueError(f"Nine-hole card total conflicts with event score for {eid}")
                got.append(add_round(eid, rn, p[3], m["course"], pars, scs, yards=yards, team=team, source=p[7], url=p[8], start_hole=start_hole))
            else:
                pars, scs = c18(p[4]), c18(p[5])
                if pars and scs:
                    # LET scorecards retain the actual venue in the OCS source suffix.
                    # A multi-course event's combined venue is not a round's course.
                    round_course = m["course"]
                    match = re.fullmatch(r"LET scoring \(OCS feed, tournament [^)]+\), (.+)", p[7])
                    if match and " / " in round_course:
                        round_course = match.group(1).strip()
                        if round_course == "Al Maaden Golf Marrakech":
                            round_course = "Al Maaden GC"
                    got.append(add_round(eid, int(p[2]), p[3], round_course, pars, scs, yards=c18(p[6]) if p[6] else None, team=team, source=p[7], url=p[8]))
        if not got:
            detail = score_details.get(eid, {})
            splits = detail.get("nine_splits") or []
            for i, sc in enumerate(rs):
                add_score_only(eid, i + 1, m["date"], m["course"], sc, m["source"], m["source_url"],
                               par=detail.get("par_per_round") or "", team=team)
                if i < len(splits) and splits[i]:
                    front, back = splits[i]
                    if front + back != int(sc):
                        raise ValueError(f"Invalid nine-hole split for {eid} round {i+1}")
                    rounds[-1].update(front=front, back=back)
        elif len(got) > len(rs): rs = list(got)   # a fifth or sixth round (Q-School) lives on its card
        else:   # cards for some rounds only: keep the other rounds as scores
            carded = {int(p[2]) for p in manual_cards.get(eid, [])}
            for i, sc in enumerate(rs):
                if i + 1 not in carded: add_score_only(eid, i + 1, m["date"], m["course"], sc, m["source"], m["source_url"], team=team)
        cat = m["category"]
        if cat == "Pro": cat = "Q-School" if re.search(r"Q-Series|Q-School", m["tour"]) else "LPGA" if "LPGA" in m["tour"] else "Mini tour"
        event_row(event_id=eid, date=m["date"], end=m["end"], category=cat, tour=m["tour"], status=m["status"], event=m["event"],
            course=m["course"], location=m["location"], position=m["position"], made_cut=m["made_cut"],
            rounds_played=m["rounds"] or (len(rs) or ""), total=m["total"], to_par=m["to_par"],
            data_level=("Hole-by-hole" if got and len(got) == len(rs) else "Round scores") if rs else "Finish only",
            note=m["note"], source=m["source"], source_url=m["source_url"], era="Pro tours" if m["era"] == "Pro" else m["era"],
            team_type=m["team_type"], date_precision=m["date_precision"], **rr_cols(rs))
    def ocs_stored(eid):   # a field let_manual.py pulled from the LET feed (holes, tee times, courses) beats a typed one
        fp = os.path.join(RAW, "field", eid + ".json.gz")
        if not os.path.exists(fp): return False
        with gzip.open(fp, "rt", encoding="utf-8") as g: return json.load(g).get("source") == "LET (OCS)"
    for line in lines("fields_manual.txt"):
        p = line.split("|", 4)
        if p[0] != "F" or ocs_stored(p[1]): continue
        rows_ = []
        for r in p[4].split(";"):
            f = r.split("^")
            rows_.append((f[0], f[1], f[3:-1]))
        store_field(p[1], p[2], rows_)

    # Hole-by-hole fields typed from results pages (raw/fields_holes_*.txt): H header per event round, then
    # pos|name|holes|score rows (holes as 18 characters, 1-9 and a=10, b=11; score may be to par: E, +3, -5)
    hf = {}
    cur = None
    for line in lines("fields_holes_*.txt"):
        p = line.split("|")
        if p[0] == "H":
            par_ = [int(c) for c in p[3]] if len(p) > 3 and len(p[3]) == 18 and p[3].isdigit() else None
            cur = (p[1], p[2], par_)
            hf.setdefault(p[1], {"src": p[4] if len(p) > 4 else "", "par": par_, "order": [], "rows": {}, "rounds": set()})["rounds"].add(p[2])
            continue
        if not cur or len(p) < 4: continue
        eid, rn, par_ = cur
        pos, name, hs, sc = p[0], p[1].strip(), p[2].strip(), p[3].strip()
        hv = [int(c, 36) for c in hs] if len(hs) == 18 and hs.isalnum() else None
        if hv: score = sum(hv)
        elif re.fullmatch(r"\d+", sc): score = int(sc)
        elif par_ and re.fullmatch(r"E|[+-]\d+", sc): score = sum(par_) + (0 if sc == "E" else int(sc))
        else: continue
        ev_ = hf[eid]
        if name not in ev_["rows"]: ev_["order"].append(name); ev_["rows"][name] = {"pos": pos, "rounds": {}}
        r = {"score": score}
        if hv: r["holes"] = hv
        ev_["rows"][name]["rounds"][rn] = r
        ev_["rows"][name]["pos"] = pos
    for eid, ev_ in hf.items():
        last = max(ev_["rounds"], key=int)
        players = []
        for name in ev_["order"]:
            row = ev_["rows"][name]
            players.append({"id": "self" if is_me(name) else "", "name": name, "rounds": row["rounds"],
                            "pos": row["pos"] if last in row["rounds"] else "MC"})
        fields[eid] = {"event_id": eid, "source": ev_["src"] or "results page", "par": ev_["par"], "players": players}

    # ---------------- BlueGolf pro tours and opens (P rows) ----------------
    def iso_range(txt, year=None):
        if ".." in txt: return txt.split("..")
        return md_dates(txt, year)

    def add_p_event(p, kind):
        if kind == "wapt":
            _, dts, name, course, scores, place, pts, mon, path, cid = p[:10]; par = ""
            start, end = md_dates(dts, int(B.get("wapt_year", 2026)))
            host, tour, cat, status = "wapt", "ANNIKA Women's All Pro Tour", "Mini tour", "Professional"
        elif kind == "nxxt":
            _, dts, name, course, scores, place, par, pts, mon, path, cid = p[:11]
            start, end = iso_range(dts); host, tour, cat, status = "nxxtwpt", "NXXT Women's Pro Tour", "Mini tour", "Professional"
        else:
            _, dts, name, course, scores, place, par, path, cid = p[:9]; pts = mon = ""
            start, end = iso_range(dts)
            host = path.split("/")[0].rstrip("0123456789")
            tour = {"jwgc": "Junior World Golf Championships", "ilpga": "Illinois PGA"}.get(host, host)
            cat, status = ("Junior", "Amateur") if host == "jwgc" else ("Amateur", "Amateur")
        if host == "wapt": path = "wapt26/event/" + path if not path.startswith("wapt26/") else path
        url = f"https://{host}.bluegolf.com/bluegolf/{path}/leaderboard.htm"
        rs, total = split_scores(scores if scores != "-" else "")
        if "--" not in scores and rs: total = sum(rs)
        pos = re.sub(r"\s*\(a\)|\s+of \d+", "", place).strip()
        fsize = re.search(r"of (\d+)", place)
        same = find_same(start, ["Women's Open"]) if host == "ilpga" else None
        eid = same["event_id"] if same else f"bg-{path.split('/')[2] if '/event/' in path else path.split('/')[0]}"
        key = path if path in C_ALL else path.replace("wapt26/event/", "")
        got = []
        for c in sorted(C_ALL.get(key, []), key=lambda c: int(c[2])):
            pars, scs = c18(c[3]), c18(c[4])
            if pars and scs: got.append(add_round(eid, int(c[2]), start, course.split(",")[0], pars, scs, yards=c18(c[5]) if len(c) > 5 and c[5] else None, source="BlueGolf scorecards", url=url))
        if not got: got = bluegolf_cards(key, start, eid, "BlueGolf scorecards", url, s_rows)
        if same:
            if got:
                rounds[:] = [r for r in rounds if not (r["event_id"] == eid and r["holes_available"] == "N")]
                same.update(data_level="Hole-by-hole", source=same["source"] + " + BlueGolf scorecards",
                            to_par=sum(x["to_par"] for x in rounds if x["event_id"] == eid))
            return eid, url
        if got and len(got) < len(rs): got = []; rounds[:] = [r for r in rounds if r["event_id"] != eid]
        if not got:
            for i, sc in enumerate(rs): add_score_only(eid, i + 1, start, course.split(" (")[0], sc, "BlueGolf results", url, par=par)
        made = "N" if pos in ("MC", "CUT") else "" if pos in ("WD", "DQ") else "Y"
        event_row(event_id=eid, date=start, end=end, category=cat, tour=tour, status=status, event=name,
            course=re.sub(r"\s*\(.*?\)", "", course).split(",")[0].strip(), location=", ".join(x.strip() for x in re.sub(r"\s*\(.*?\)", "", course).split(",")[1:]).strip(),
            position=pos, made_cut=made, field_size=fsize.group(1) if fsize else "", rounds_played=len(rs) or "",
            total=total if rs else "", to_par=(sum(x["to_par"] for x in rounds if x["event_id"] == eid) if got else (total - int(par) * len(rs) if par and rs else "")),
            money_usd=money(mon), data_level="Hole-by-hole" if got else "Round scores" if rs else "Finish only",
            note=(f"{pts} points" if pts and pts not in ("0", "-") else ""), source="BlueGolf (" + tour + ")", source_url=url, **rr_cols(rs))
        return eid, url

    for pat, kind in (("wapt_*.txt", "wapt"), ("jwgc.txt", "other"), ("ilpga_iwo.txt", "other"), ("nxxt_*.txt", "nxxt")):
        if pat.startswith("wapt"): pfiles = [f for f in glob.glob(os.path.join(RAW, pat)) if not f.endswith("_fields.txt")]
        else: pfiles = glob.glob(os.path.join(RAW, pat))
        P_ALL, C_ALL, F_ALL = [], {}, {}
        for fn in sorted(pfiles) + sorted(glob.glob(os.path.join(RAW, pat.replace(".txt", "_fields.txt")))):
            for line in open(fn, encoding="utf-8"):
                if line.startswith("#") or not line.strip(): continue
                p = line.rstrip("\n").split("|")
                if p[0] == "P": P_ALL.append(p)
                elif p[0] == "C": C_ALL.setdefault(p[1], []).append(p)
                elif p[0] == "F": F_ALL[p[1]] = p
        for p in P_ALL:
            eid, url = add_p_event(p, kind)
            path = p[8] if kind in ("wapt",) else p[9] if kind == "nxxt" else p[7]
            fp = F_ALL.get(path) or F_ALL.get("wapt26/event/" + path)
            if not fp: continue
            rows_ = []
            for r in fp[-1].split(";"):
                f = r.split("^")
                if kind == "wapt": cols = f[2:6]
                elif kind == "nxxt": cols = f[2:5]
                elif path.startswith("jwgc"): cols = f[3:-1]   # pos^name^hometown^R1^R2^R3^total
                else: cols = f[2:-1]                           # pos^name^R1^R2^total
                rows_.append((f[0], f[1], cols))
            # WAPT boards: 'cut/wd 77' = players who missed the cut or withdrew are not listed (no round scores on BlueGolf)
            mc = re.search(r"cut/wd (\d+)", fp[2]) if kind == "wapt" else None
            store_field(eid, "BlueGolf leaderboard", rows_, extra={"missing_cut": int(mc[1]), "cut_after": 2} if mc and int(mc[1]) else None)

    # ---------------- Match play ----------------
    matches = []
    by_id = {e["event_id"]: e for e in events}
    for line in lines("match_play.txt"):
        if not line.startswith("X|"): continue
        _, ref, rnd, team_res, team_score, opp, opp_team, res, outc, src = line.split("|")
        e = by_id.get(ref)
        if not e:   # a dual match known only from its scorecard source: "(IU v Louisville, Shadow Wood CC North, 16 Jan 2024)"
            mm = re.search(r"\((\w+) v ([^,]+), ([^,]+), (\d{1,2}) ([A-Z][a-z]{2}) (\d{4})\)", src)
            if not mm: continue
            dt = date(int(mm[6]), MON[mm[5]], int(mm[4])).isoformat()
            e = event_row(event_id=ref, date=dt, end=dt, category="College", tour="NCAA dual match", status="Amateur",
                          event=f"{team_on(dt) or mm[1]} v {mm[2]}", course=mm[3], position="Match play",
                          data_level="Match results", source="Clippd Scoreboard",
                          source_url=f"https://scoreboard.clippd.com/tournaments/{ref.split('-')[1]}")
            by_id[ref] = e
        url = e["source_url"] if ref.startswith("clippd-") else ""
        matches.append({"match_id": f"{ref}-{sum(1 for x in matches if x['event_id'] == ref) + 1}", "event_id": ref, "date": e["date"],
                        "event": e["event"], "season": e["season"], "match_round": rnd, "opponent": opp, "opponent_team": opp_team,
                        "result": res, "outcome": outc, "team_result": {"W": "Won", "L": "Lost"}.get(team_res, ""),
                        "team_score": team_score, "source": re.split(r" — | \(|;", src)[0].strip(), "source_url": url})
    OUT_TXT = {"W": "won", "L": "lost", "H": "halved", "NC": "unfinished"}
    for e in events:
        ms = [m for m in matches if m["event_id"] == e["event_id"]]
        if not ms: continue
        w, l, h = (sum(1 for m in ms if m["outcome"] == x) for x in ("W", "L", "H"))
        e["match_record"] = f"{w}-{l}-{h}"
        if e["data_level"] in ("Finish only", "Match results"): e["data_level"] = "Match results"
        team = team_on(e["date"])
        def one(m):
            t = f"{m['match_round']}: {OUT_TXT[m['outcome']]} {m['result']} vs {m['opponent']}" if m["outcome"] in ("W", "L") else f"{m['match_round']}: {m['result']} vs {m['opponent']}"
            if m["opponent_team"]: t += f" ({m['opponent_team']}"
            if m["team_result"] and m["team_score"]: t += f"; {team or 'her team'} {m['team_result'].lower()}, {m['team_score']}"
            return t + (")" if m["opponent_team"] else "")
        e["note"] = ((e["note"] + " ") if e["note"] else "") + f"Her matches (W-L-H {w}-{l}-{h}): " + "; ".join(one(m) for m in ms) + "."

    # ---------------- Derived: era, place, field size, round dates ----------------
    def place(loc):
        parts = [x.strip() for x in (loc or "").split(",") if x.strip()]
        if not parts: return "", "", ""
        m_ = re.match(r"(.+?)\s+([A-Z]{2})$", parts[-1])
        if m_ and m_[2] in US_STATES: parts = parts[:-1] + [m_[1], m_[2]]
        last = STATE_NAMES.get(parts[-1], parts[-1])
        if last in US_STATES: return ", ".join(parts[:-1]), last, "United States"
        if last in ("United States", "USA", "US"): return ", ".join(parts[:-1]), "", "United States"
        return (", ".join(parts[:-1]) if len(parts) > 1 else ""), "", last
    venues = json.load(open(os.path.join(RAW, "venues.json"), encoding="utf-8")) if os.path.exists(os.path.join(RAW, "venues.json")) else {}
    for e in events:
        v = (venues.get("event_course") or {}).get(e["event_id"])
        if v:
            e["course"] = e["course"] or v.get("course", "")
            e["location"] = v.get("location") or e["location"]
        e["city"], e["state"], e["country"] = place(e["location"])
        cl = (venues.get("course_location") or {}).get(e["course"])
        if cl and not (e["city"] or e["state"]):   # a town for a course whose source gave none
            e["location"] = cl
            e["city"], e["state"], e["country"] = place(cl)
        if not e["country"] and e["event_id"].startswith(("bg-ijga", "bg-majgt", "man-")): e["country"] = "United States"
        e["iso_n"] = ISO.get(e["country"], "")
        ll = (venues.get("coords") or {}).get(e["course"]) or (venues.get("coords") or {}).get(e["location"])   # course pin, else the town
        e["lat"], e["lon"] = (ll[0], ll[1]) if ll else ("", "")
        if not e["era"]:
            e["era"] = ("Pro tours" if e["status"] == "Professional" or e["date"] >= PRO_FROM else
                        "College" if e["date"] >= COLLEGE_FROM else "Junior")
        e["date_precision"] = e["date_precision"] or "day"
        if e["event_id"] in fields and not e["field_size"]:
            e["field_size"] = sum(1 for p in fields[e["event_id"]]["players"] if p["rounds"])
    # her own row in a stored field must agree with her results
    ev = {e["event_id"]: e for e in events}
    for eid, f in fields.items():
        me = [p for p in f["players"] if p["id"] == "self"]
        e = ev.get(eid)
        if not e: print("WARNING: field with no event", eid); continue
        if not me and e["position"] not in ("WD", "DQ", "MC", "CUT"): print("WARNING: she is not in the stored field", eid)
        if me and e["data_level"] != "Finish only":
            mine = [x["score"] for _, x in sorted(me[0]["rounds"].items(), key=lambda t: int(t[0]))]
            listed = [int(e[k]) for k in ("r1", "r2", "r3", "r4", "r5", "r6") if str(e.get(k, "")).strip()]
            if mine and listed and mine != listed[:len(mine)]: print("WARNING: field rounds differ from her results", eid, mine, listed)
    for e in events:   # player.json event_overrides apply to every source, not only WAGR
        for k, v in OV.get(e["event_id"], {}).items():
            if k in e: e[k] = v
    events.sort(key=lambda e: e["date"], reverse=True)
    for e in events:
        if e["data_level"] == "Hole-by-hole":
            got = [r["score"] for r in rounds if r["event_id"] == e["event_id"]]
            listed = [int(e[k]) for k in ("r1", "r2", "r3", "r4", "r5", "r6") if str(e.get(k, "")).strip()]
            assert got == listed or not listed, (e["event_id"], got, listed)
    for r in rounds:
        e = ev.get(r["event_id"])
        if not e or not e["date"]: continue
        st = date.fromisoformat(e["date"]); en = date.fromisoformat(e["end"]) if e.get("end") else st
        if r["date"] == e["date"] and int(r["round"]) > 1 and e["date_precision"] == "day":
            r["date"] = min(st + timedelta(days=int(r["round"]) - 1), en).isoformat()

    def write(name, rows_, cols=None):
        with open(os.path.join(OUT, name), "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=cols or list(rows_[0].keys())); w.writeheader(); w.writerows(rows_)
        print(name, len(rows_))
    write("events.csv", events); write("rounds.csv", rounds); write("holes.csv", holes)
    write("matches.csv", matches, ["match_id", "event_id", "date", "event", "season", "match_round", "opponent", "opponent_team",
                                   "result", "outcome", "team_result", "team_score", "source", "source_url"])
    fdir = os.path.join(RAW, "field"); os.makedirs(fdir, exist_ok=True)
    for eid, f in fields.items():
        if eid not in ev: continue
        blob = json.dumps(f, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode()
        path = os.path.join(fdir, eid + ".json.gz")
        if os.path.exists(path) and gzip.open(path).read() == blob: continue
        with gzip.GzipFile(path, "wb", mtime=0) as g: g.write(blob)
    print(f"fields stored: {len(fields)}")
