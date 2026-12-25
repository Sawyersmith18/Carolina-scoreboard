"""Build events.csv, rounds.csv, holes.csv for the Carolina López-Chacarra results dashboard.

Sources merged (raw/):
  lpga_events.json + lpga_cards.txt   LPGA.com results + hole-by-hole scorecards (2025-26)
  let_cards.json                      LET player profile + OCS scorecards (2025-26)
  wagr_events_*.txt                   WAGR event history: every counted amateur/college/junior event,
                                      final place and round scores (2017-2025)
  clippd_2324.txt, clippd_2425.txt    Clippd Scoreboard hole-by-hole cards (Wake Forest 2023-25)
  anwa2025_espn.txt                   ESPN hole-by-hole for the 2025 Augusta National Women's Amateur
  anwa_archive.txt                    anwagolf.com live-scoring feeds (Wayback Machine) for ANWA 2022 + 2024 (R1-R2)
  golfstat_cards_*.txt, golfstat_other.txt
                                      Golfstat hole-by-hole (Wake Forest 2021-23, ANNIKA 2023, 2021 Spirit Intl)
  match_play.txt                      her individual match results (golfstat match pages + Clippd)
  manual_events.csv                   hand-entered results (Spanish federation junior events, Santander Golf Tour)
  golfbox_cards.txt                   GolfBox (EGA live scoring): European Ladies' Amateur 2021/2023 and
                                      stroke-play qualifying rounds of EGA team championships 2019-2025
  career_map.json                     items found nowhere else (LPGA Q-Series stages)
"""
import csv, json, os, re, sys
from datetime import date

ROOT = sys.argv[1] if len(sys.argv) > 1 else "."
RAW, OUT = os.path.join(ROOT, "raw"), os.path.join(ROOT, "data")
os.makedirs(OUT, exist_ok=True)

# Another player's dashboard (player.json with "build": {"data": "generic"}) builds from its own raw formats.
import player as _player
_cfg = _player.load(ROOT)
if _player.get(_cfg, "build.data") == "generic":
    import build_data_generic
    build_data_generic.main(ROOT, _cfg)
    sys.exit(0)

LPGA_URL = "https://www.lpga.com/athletes/carolina-chacarra/104972/results"
LET_URL = "https://ladieseuropeantour.com/player-profiles/912803/"
WAGR_URL = "https://www.wagr.com/playerprofile/carolina-lopez-chacarra-coto-27688"
CLIPPD_URL = "https://scoreboard.clippd.com/players/24688"

events, rounds, holes = [], [], []

def pos_num(p):
    m = re.match(r"T?(\d+)$", str(p or ""))
    return int(m.group(1)) if m else ""

def d(s):
    return date.fromisoformat(s)

def season_label(start, category):
    y, m = int(start[:4]), int(start[5:7])
    if category == "College":
        return f"{y}-{str(y + 1)[2:]}" if m >= 7 else f"{y - 1}-{str(y)[2:]}"
    return str(y)

def split_card(s):
    v = s.split(",")
    return v[0:9] + v[10:19]

RESULT = {-3: "Albatross", -2: "Eagle", -1: "Birdie", 0: "Par", 1: "Bogey"}

def add_round(eid, rnd, rdate, course, pars, scores, yards=None, putts=None, fw=None, gir=None, sg=None,
              team=False, source="", url=""):
    pars = [int(p) for p in pars]; scores = [int(s) for s in scores]
    assert len(pars) == 18 and len(scores) == 18, (eid, rnd)
    tot, par = sum(scores), sum(pars)
    diffs = [s - p for s, p in zip(scores, pars)]
    r = {"event_id": eid, "round": rnd, "date": rdate, "course": course, "team_score": "Y" if team else "",
         "par": par, "score": tot, "to_par": tot - par, "front": sum(scores[:9]), "back": sum(scores[9:]),
         "eagles": sum(1 for x in diffs if x <= -2), "birdies": sum(1 for x in diffs if x == -1),
         "pars": sum(1 for x in diffs if x == 0), "bogeys": sum(1 for x in diffs if x == 1),
         "doubles_plus": sum(1 for x in diffs if x >= 2),
         "putts": "", "fairways": "", "fairways_possible": "", "gir": "",
         "sg_total": "", "sg_ott": "", "sg_app": "", "sg_arg": "", "sg_putt": "",
         "holes_available": "Y", "source": source, "source_url": url}
    pv = split_card(putts) if putts else [""] * 18
    fv = split_card(fw) if fw else [""] * 18
    gv = split_card(gir) if gir else [""] * 18
    if putts: r["putts"] = sum(int(x) for x in pv if x.strip())
    if fw:
        r["fairways"] = sum(1 for x in fv if x.upper() == "Y"); r["fairways_possible"] = sum(1 for x in fv if x.upper() in ("Y", "N"))
    if gir: r["gir"] = sum(1 for x in gv if x.upper() == "Y")
    if sg and sg.strip("|"):
        r["sg_total"], r["sg_ott"], r["sg_app"], r["sg_arg"], r["sg_putt"] = sg.split("|")
    rounds.append(r)
    yv = [int(y) for y in yards] if yards else [""] * 18
    for i in range(18):
        holes.append({"event_id": eid, "round": rnd, "hole": i + 1, "par": pars[i], "yards": yv[i], "score": scores[i],
                      "to_par": diffs[i], "result": RESULT.get(diffs[i], "Double+" if diffs[i] >= 2 else "Eagle"),
                      "putts": pv[i], "fairway": fv[i].upper(), "gir": gv[i].upper(), "team_score": "Y" if team else ""})
    return r

def add_score_only_round(eid, rnd, rdate, course, score, source, url, par=""):
    rounds.append({"event_id": eid, "round": rnd, "date": rdate, "course": course, "team_score": "",
                   "par": par, "score": int(score), "to_par": int(score) - int(par) if par else "", "front": "", "back": "", "eagles": "", "birdies": "",
                   "pars": "", "bogeys": "", "doubles_plus": "", "putts": "", "fairways": "", "fairways_possible": "",
                   "gir": "", "sg_total": "", "sg_ott": "", "sg_app": "", "sg_arg": "", "sg_putt": "",
                   "holes_available": "N", "source": source, "source_url": url})

def event_row(**k):
    base = {"event_id": "", "date": "", "end": "", "season": "", "category": "", "tour": "", "status": "",
            "event": "", "course": "", "location": "", "position": "", "pos_num": "", "made_cut": "", "win": "",
            "field_size": "", "rounds_played": "", "r1": "", "r2": "", "r3": "", "r4": "", "total": "", "to_par": "",
            "money_usd": "", "money_eur": "", "partner": "", "data_level": "", "note": "", "source": "", "source_url": "",
            "wagr_event_id": "", "clippd_id": "", "match_record": "", "era": "", "team_type": "",
            "date_precision": "", "city": "", "state": "", "country": "", "iso_n": "", "local": ""}
    base.update(k)
    base["season"] = season_label(base["date"], base["category"])
    base["pos_num"] = pos_num(base["position"])
    return base

# ---------------- LPGA ----------------
cards = {}
for line in open(os.path.join(RAW, "lpga_cards.txt")):
    m = re.match(r"(\S+) R(\d) P:(\d{18}) S:([\d,]+) (\d+)/(\d+)=(\d+)", line.strip())
    if not m: continue
    key, rn, pars, sc, o, i, t = m.groups()
    assert sum(map(int, sc.split(","))) == int(t)
    cards.setdefault(key, {})[int(rn)] = (list(pars), sc.split(","))
let = json.load(open(os.path.join(RAW, "let_cards.json")))
let_by_lpga = {"SCOT-2026": "SCOT2026", "BRIT-2026": "BRIT2026"}
let_by_lpga.update({c["lpga_key"]: k for k, c in let.items() if c.get("lpga_key")})   # added by update_let.py
covered_wagr = {"USOP-2025": "263200", "MGAN-2025": "264898", "PORT-2025": "265242"}
for e in json.load(open(os.path.join(RAW, "lpga_events.json"))):
    key = e["key"]; code, yr = key.split("-"); eid = f"{yr}-lpga-{code.lower()}"
    cat = "Major" if e.get("major") else "LPGA"
    letc = let.get(let_by_lpga.get(key, ""))
    ey = letc["yards"].split(",") if letc else (e["yards"].split(",") if e.get("yards") else None)
    for rn, (pars, sc) in sorted(cards.get(key, {}).items()):
        lr = letc["rounds"].get(str(rn)) if letc else None
        add_round(eid, rn, e["start"], e["course"], pars, sc, yards=ey,
                  putts=lr and lr.get("putts"), fw=lr and lr.get("fw"), gir=lr and lr.get("gir"),
                  team=bool(e.get("team")), source="LPGA.com scorecards" + (" + LET stats" if letc else ""), url=LPGA_URL)
    rs = e["scores"]
    if not cards.get(key):   # added from ESPN without lpga.com scorecards
        for i, sc in enumerate(rs):
            add_score_only_round(eid, i + 1, e["start"], e["course"], sc, "ESPN", "https://www.espn.com/golf/player/_/id/5201213")
    note = e.get("note", "")
    if key == "USOP-2025": note = "Played as an amateur (low-amateur contention); WAGR lists T36."
    events.append(event_row(event_id=eid, date=e["start"], end=e["end"], category=cat, tour=e["tour"],
        status="Amateur" if e.get("amateur") else ("Amateur" if yr == "2025" else "Professional"),
        event=e["name"], course=e["course"], location=e["loc"], position=e["pos"],
        made_cut="N" if e["pos"] == "MC" else "Y", rounds_played=len(rs),
        r1=rs[0], r2=rs[1] if len(rs) > 1 else "", r3=rs[2] if len(rs) > 2 else "", r4=rs[3] if len(rs) > 3 else "",
        total=e["total"], to_par=e["toPar"], money_usd=e.get("money", ""), partner=e.get("partner", ""),
        data_level="Hole-by-hole" if cards.get(key) else "Round scores", note=note, source="LPGA.com results + scorecards (ESPN cross-check)" if cards.get(key) else "ESPN results",
        source_url=LPGA_URL, wagr_event_id=covered_wagr.get(key, "")))

# ---------------- LET-only ----------------
let_only = {"PIF2026": ("2026-let-pif", ""), "HUL2026": ("2026-let-hulencourt", ""),
            "LASELLA2025": ("2025-let-lasella", "265504"), "LETQS2025": ("2025-let-qschool", "")}
# events appended later by scripts/update_let.py carry their own event id
for k, c in let.items():
    if k not in let_only and c.get("eid") and c.get("name"):
        let_only[k] = (c["eid"], c.get("wagr_event_id", ""))
for k, (eid, wid) in let_only.items():
    c = let[k]; rs = []
    for rn in sorted(c.get("rounds", {}), key=int):
        lr = c["rounds"][rn]
        if "courses" in c:
            cc = c["courses"][lr["course"]]; pars, yards, cname = cc["par"].split(","), cc["yards"].split(","), cc["name"]
        else:
            pars, yards, cname = c["par"].split(","), c["yards"].split(","), c["course"]
        r = add_round(eid, int(rn), c["start"], cname, pars, split_card(lr["score"]), yards=yards, putts=lr.get("putts"),
                      fw=lr.get("fw"), gir=lr.get("gir"), sg=lr.get("sg"), source="LET scorecards (OCS)", url=LET_URL)
        rs.append(r["score"])
    if not rs:   # result line only (scorecards not published)
        rs = list(c.get("scores", []))
        for i, sc in enumerate(rs):
            add_score_only_round(eid, i + 1, c["start"], c["course"], sc, "LET results (OCS)", LET_URL)
    assert sum(rs) == c["total"], (k, rs, c["total"])
    is_q = "Q-School" in c["tour"]
    note = c.get("note", "")
    if k == "LASELLA2025": note = "Played as an amateur (WAGR-counted)."
    rr = (rs + ["", "", "", ""])[:4]
    events.append(event_row(event_id=eid, date=c["start"], end=c["end"], category="Q-School" if is_q else "LET",
        tour=c["tour"], status="Amateur" if k == "LASELLA2025" else "Professional", event=c["name"], course=c["course"],
        location=c["loc"], position=c["pos"], made_cut="N" if c["pos"] == "MC" else "Y", win="Y" if c["pos"] == "1" else "",
        rounds_played=len(rs), r1=rr[0], r2=rr[1], r3=rr[2], r4=rr[3], total=c["total"], to_par=c["toPar"],
        money_eur=c.get("money_eur", "") if not is_q else "", data_level="Hole-by-hole" if c.get("rounds") else "Round scores",
        note=note, source="Ladies European Tour profile + scorecards", source_url=LET_URL, wagr_event_id=wid))

# ---------------- Clippd (college hole-by-hole + match play) ----------------
clippd_events, clippd_cards, clippd_mp = {}, {}, []
for fn in ("clippd_2324.txt", "clippd_2425.txt", "anwa2025_espn.txt", "anwa_archive.txt", "rfeg_mitarjeta.txt"):
    for line in open(os.path.join(RAW, fn)):
        p = line.rstrip("\n").split("|")
        if p[0] == "E": clippd_events[p[1]] = p
        elif p[0] == "C": clippd_cards.setdefault(p[1], []).append(p)
        elif p[0] == "M": clippd_mp.append(p)

# Golfstat (results.golfstat.com) - G = event header, C = card keyed gs<tid>
MON = {m: i + 1 for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split())}
def gs_dates(h):
    m = re.search(r"(\d{1,2})/(\d{1,2})/(\d{4}) - (\d{1,2})/(\d{1,2})/(\d{4})", h)
    if m:
        a = date(int(m[3]), int(m[1]), int(m[2])); b = date(int(m[6]), int(m[4]), int(m[5])); return a, b
    m = re.search(r"([A-Z][a-z]{2}) (\d{1,2})-(?:([A-Z][a-z]{2}) )?(\d{1,2}), (\d{4})", h)
    a = date(int(m[5]), MON[m[1]], int(m[2])); b = date(int(m[5]), MON[m[3] or m[1]], int(m[4])); return a, b
gs_events, gs_cards = {}, {}
for fn in sorted(f for f in os.listdir(RAW) if f.startswith("golfstat_cards_")) + ["golfstat_other.txt"]:
    for line in open(os.path.join(RAW, fn)):
        p = line.rstrip("\n").split("|")
        if p[0] == "G":
            a, b = gs_dates(p[2])
            name = re.sub(r" Par \d+ - .*", "", p[2]); course, _, title = name.partition(" - ")
            lm = re.search(r"Yards (.+?),? (?:US|USA)\b", p[2]) or re.search(r"Yards (.+?, Bahamas)", p[2])
            gs_events[p[1]] = {"tid": p[1], "start": a, "end": b, "course": course, "title": title,
                               "loc": lm.group(1).strip() if lm else ""}
        elif p[0] == "C":
            for idx in (4, 5):
                v = [int(x) for x in p[idx].split(",")]
                assert sum(v[:9]) == v[9] and sum(v[10:19]) == v[19] and v[9] + v[19] == v[20], (p[1], p[2], idx)
            gs_cards.setdefault(p[1], []).append(p)
GS_URL = "https://results.golfstat.com/public/leaderboards/gsnav.cfm?pg=player&tid={}"
# GolfBox (EGA live scoring) - GB = header (cid|wagr id|...), C = card keyed by WAGR event id
gb_meta = {}
for line in open(os.path.join(RAW, "golfbox_cards.txt")):
    p = line.rstrip("\n").split("|")
    if p[0] == "GB": gb_meta[p[2]] = {"cid": p[1], "course": p[5], "team": p[6] if len(p) > 6 and p[6].startswith("team") else "", "seed": p[7] if len(p) > 7 else ""}
    elif p[0] == "C":
        for idx in (4, 5):
            v = [int(x) for x in p[idx].split(",")]
            assert sum(v[:9]) == v[9] and sum(v[10:19]) == v[19] and v[9] + v[19] == v[20], (p[1], p[2], idx)
        clippd_cards.setdefault(p[1], []).append(p)
CARD_SRC = {"256539": ("ESPN scorecard", "https://www.espn.com/golf/player/scorecards/_/id/5201213/tournamentId/401756479"),
            "232217": ("anwagolf.com scoring feed (Wayback Machine archive)", "https://web.archive.org/web/20240406162506/https://www.anwagolf.com/en_US/scores/feeds/2024/scores.json"),
            "73879": ("anwagolf.com scoring feed (Wayback Machine archive)", "https://web.archive.org/web/20220826183018/https://www.anwagolf.com/en_US/scores/feeds/2022/scores.json")}
CARD_SRC["54746"] = ("RFEG live scoring (mitarjeta.golf)", "https://mitarjeta.golf/ficha/6493")
CARD_SRC["60850"] = ("RFEG live scoring (mitarjeta.golf)", "https://mitarjeta.golf/ficha/7250")
for k, m in gb_meta.items():
    CARD_SRC[k] = ("GolfBox (EGA live scoring)", f"https://scores.golfbox.dk/Handlers/LeaderboardHandler/GetLeaderboard/CompetitionId/{m['cid']}/language/2057/")

# ---------------- WAGR ----------------
TEAM_WORDS = ("Team Championship", "Vagliano", "Patsy Hankins", "Palmer Cup", "Federaciones", "Interautonomico",
              "Inter Autonomico", "Quadrangular", "Espirito Santo", "Match Championship")
NOTES = {"224376": "Spain won the title.", "74650": "International team won.", "258569": "International team won.",
         "57176": "Continent of Europe won.", "77931": "Team Spain finished 5th.",
         "218848": "Individual runner-up (to Carla Tejedo Mulet).", "223470": "Wake Forest won the NCAA team title (first in program history).",
         "73448": "First college win; closing 62, program-record 197 (-19).", "66196": "Second straight college win.",
         "263742": "4th career college win; Wake Forest won the regional.", "236410": "3rd career college win (won by 4).",
         "259647": "Stroke-play qualifying 70-70; won R64 (vs O'Keefe, 19 holes) and R32; lost R16 to Lau 5&4. WAGR final place 9.",
         "256539": "First ANWA cut (5th appearance); closing 68 at Augusta National.",
         "263767": "Missed the 54-hole individual cut (Clippd: CUT); WAGR final place 79.",
         "223964": "Withdrew after an opening 85 (R&A 2023 results book, page 56).",
         "52911": "Won (stroke-play qualifying 70, then match play).", "41720": "Won (stroke-play qualifying, then match play)."}
COURSES = {"256539": ("Champions Retreat GC / Augusta National GC", "Evans & Augusta, GA"),
           "232217": ("Champions Retreat GC", "Evans, GA"), "73879": ("Champions Retreat GC", "Evans, GA")}

wagr_rows = []
# Hand-stored cards for WAGR events (raw/manual_cards.txt rows whose id is wagr-<id>, e.g. USGA scoring)
WAGR_MANUAL = {}
for _line in open(os.path.join(RAW, "manual_cards.txt"), encoding="utf-8"):
    _p = _line.rstrip("\n").split("|")
    if _p[0] == "C" and _p[1].startswith("wagr-"):
        _wrap = lambda v: ",".join(v.split(",")[:9] + ["-"] + v.split(",")[9:]) if v else ""
        WAGR_MANUAL.setdefault(_p[1][5:], []).append((["C", _p[1], _p[2], "", _wrap(_p[4]), _wrap(_p[5]), _wrap(_p[6])], _p[7], _p[8]))
# Finishes WAGR lists as a place although she withdrew (approved by Sawyer)
WAGR_FINISH = {"223964": "WD"}
for fn in sorted(f for f in os.listdir(RAW) if f.startswith("wagr_events_")):
    for line in open(os.path.join(RAW, fn)):
        p = line.rstrip("\n").split("|")
        if p[0] == "W": wagr_rows.append(p)

covered = {e["wagr_event_id"] for e in events if e["wagr_event_id"]}
used_clippd, used_gs = set(), set()
for p in wagr_rows:
    _, wid, name, s, e_, country, city, org, typ, fmt, sp, mp, fin, tot, rr, field = p[:16]
    if wid in covered: continue
    fin = WAGR_FINISH.get(wid, fin)
    is_team = any(w in name for w in TEAM_WORDS) or fin == "Participant"
    if typ == "Collegiate" and not is_team and "University" not in name: cat = "College"
    elif is_team: cat = "Team / National team"
    elif "University" in name: cat = "International"
    elif typ == "Junior": cat = "Junior"
    else: cat = "Amateur"
    if "Match Championship" in name: cat = "College"
    rr_list = [x for x in rr.split("-") if x] if rr else []
    sp_i = int(sp or 0)
    made_cut = ""
    if fin in ("WD", "DQ"): pass   # no cut result
    elif fin != "Participant" and fmt == "Strokeplay" and sp_i and len(rr_list) < sp_i: made_cut = "N"
    elif fin != "Participant" and "Matchplay" in fmt and fin.isdigit() and int(fin) > 64: made_cut = "N"
    elif fin != "Participant" and rr_list: made_cut = "Y"
    eid = f"wagr-{wid}"
    # attach Clippd / ESPN hole-by-hole by date (±3 days) for college + ANWA
    cid = None
    for k, ce in clippd_events.items():
        if k in used_clippd: continue
        if ce[1] == "256539" and wid == "256539": cid = k; break
        if len(ce) > 4 and re.match(r"\d{4}-\d\d-\d\d", ce[3] or "") and abs((d(ce[3]) - d(s)).days) <= 3 and cat == "College":
            cid = k; break
    course, loc = COURSES.get(wid, ("", country))
    if not course and wid in gb_meta: course = gb_meta[wid]["course"]
    lvl = "Round scores" if rr_list else ("Match play – details to collect" if fin == "Participant" else "Finish only")
    src, url = "WAGR event history", WAGR_URL
    cards_for = clippd_cards.get(cid or wid, [])
    if cid: used_clippd.add(cid)
    card_src, card_url = CARD_SRC.get(wid, ("Clippd Scoreboard", CLIPPD_URL))
    gs = None
    if not cards_for and wid in WAGR_MANUAL:
        cards_for = [c for c, _, _ in WAGR_MANUAL[wid]]
        card_src, card_url = WAGR_MANUAL[wid][0][1], WAGR_MANUAL[wid][0][2]
    if not cards_for and rr_list:   # Golfstat fallback (2021-23 college, ANNIKA 2023, Spirit 2021)
        for tid, ge in gs_events.items():
            if tid in used_gs: continue
            if abs((ge["start"] - d(s)).days) <= 3 and len(gs_cards.get("gs" + tid, [])) == len(rr_list):
                gs = ge; used_gs.add(tid); break
        if gs:
            cards_for = gs_cards["gs" + gs["tid"]]
            card_src, card_url = "Golfstat scorecards", GS_URL.format(gs["tid"])
            course = course or gs["course"]
            if gs["loc"]: loc = gs["loc"]
    if cards_for:
        ce = clippd_events.get(cid, [])
        if ce and len(ce) > 6: course, loc = ce[5] or course, ce[6] or loc
        for c in sorted(cards_for, key=lambda c: int(c[2])):
            yards = split_card(c[6]) if len(c) > 6 and c[6] else None
            add_round(eid, int(c[2]), s, c[3] or course, split_card(c[4]), split_card(c[5]), yards=yards,
                      source=card_src, url=card_url)
        lvl = "Hole-by-hole"
        carded = {int(c[2]) for c in cards_for}
        missing = [i + 1 for i in range(len(rr_list)) if i + 1 not in carded] if wid in WAGR_MANUAL else []
        for i in missing: add_score_only_round(eid, i, s, course, rr_list[i - 1], "WAGR", WAGR_URL)   # only some rounds have a card
        if missing:
            at = [i for i, r in enumerate(rounds) if r["event_id"] == eid]
            for i, r in zip(at, sorted((rounds[i] for i in at), key=lambda r: r["round"])): rounds[i] = r
        got = [r["score"] for r in rounds if r["event_id"] == eid]
        if not rr_list and wid in gb_meta:   # team championship: only her stroke-play qualifying rounds
            rr_list = [str(x) for x in got]
            if not course: course = gb_meta[wid]["course"]
            seed = re.search(r"(\d+)", gb_meta[wid]["seed"]).group(1)
            ordn = seed + ("st" if seed.endswith("1") and seed != "11" else "nd" if seed.endswith("2") and seed != "12" else "rd" if seed.endswith("3") and seed != "13" else "th")
            q = f"Her stroke-play qualifying rounds {'-'.join(rr_list)}; Spain was {ordn} after stroke play. Team match-play results still to collect."
            tot = str(sum(got))
            NOTES[wid] = (NOTES.get(wid, "") + " " + q).strip()
        assert got == [int(x) for x in rr_list], (wid, got, rr_list)
        src = "WAGR (finish) + " + card_src
        if gs: url = card_url
    else:
        for i, sc in enumerate(rr_list):
            add_score_only_round(eid, i + 1, s, course, sc, "WAGR", WAGR_URL)
    to_par = ""
    if cards_for and not missing: to_par = sum(r["to_par"] for r in rounds if r["event_id"] == eid)
    events.append(event_row(event_id=eid, date=s, end=e_, category=cat, tour=org, status="Amateur", event=name,
        course=course, location=loc, position=fin, made_cut=made_cut, win="Y" if fin == "1" else "",
        field_size=field if fin != "Participant" and typ != "Pro" else "", rounds_played=len(rr_list) or "",
        r1=rr_list[0] if len(rr_list) > 0 else "", r2=rr_list[1] if len(rr_list) > 1 else "",
        r3=rr_list[2] if len(rr_list) > 2 else "", r4=rr_list[3] if len(rr_list) > 3 else "",
        total=tot if tot not in ("0", "") else "", to_par=to_par, data_level=lvl, note=NOTES.get(wid, ""),
        source=src, source_url=url, wagr_event_id=wid, clippd_id=cid or ""))

# Clippd events with no WAGR counterpart (East Lake Cup stroke play, match-play events)
for k, ce in clippd_events.items():
    if k in used_clippd or k == "256539": continue
    _, cid, name, s, e_, course, loc, pos, tp = ce
    eid = f"clippd-{cid}"
    for c in sorted(clippd_cards.get(cid, []), key=lambda c: int(c[2])):
        add_round(eid, int(c[2]), s, c[3] or course, split_card(c[4]), split_card(c[5]),
                  yards=split_card(c[6]) if c[6] else None, source="Clippd Scoreboard", url=CLIPPD_URL)
    rs = [r["score"] for r in rounds if r["event_id"] == eid]
    events.append(event_row(event_id=eid, date=s, end=e_, category="College", tour="NCAA (not WAGR-counted)", status="Amateur",
        event=name, course=course, location=loc, position=pos, made_cut="Y", rounds_played=len(rs),
        r1=rs[0] if rs else "", total=sum(rs) if rs else "", to_par=sum(r["to_par"] for r in rounds if r["event_id"] == eid),
        data_level="Hole-by-hole", note="Not counted by WAGR; found on Clippd.", source="Clippd Scoreboard",
        source_url=CLIPPD_URL, clippd_id=cid))
for m in clippd_mp:
    _, cid, name, s, e_, course, loc, note = m
    events.append(event_row(event_id=f"clippd-{cid}", date=s, end=e_, category="College", tour="NCAA match play",
        status="Amateur", event=name, course=course, location=loc, position="Match play",
        data_level="Match play – details to collect", note=note, source="Clippd Scoreboard",
        source_url=f"https://scoreboard.clippd.com/tournaments/{cid}", clippd_id=cid))

# ---------------- Manual events (non-WAGR junior / Spanish federation results) ----------------
MANUAL_CARDS = {}
for line in open(os.path.join(RAW, "manual_cards.txt"), encoding="utf-8"):
    p = line.rstrip("\n").split("|")
    if p[0] == "C": MANUAL_CARDS.setdefault(p[1], []).append(p)
SHORT_COURSES = {"Golf Park Madrid", "Golf Negralejo", "Golf Colmenar Viejo"}   # par-3 and nine-hole set-ups
short_rounds = []
for m in csv.DictReader(open(os.path.join(RAW, "manual_events.csv"))):
    eid = m["event_id"]
    rs = [m[k] for k in ("r1", "r2", "r3", "r4") if m[k]]
    if eid in MANUAL_CARDS:
        rs = []
        for p in sorted(MANUAL_CARDS[eid], key=lambda x: int(x[2])):
            r = add_round(eid, int(p[2]), p[3], m["course"], p[4].split(","), p[5].split(","), yards=[y for y in p[6].split(",") if y] or None, source=p[7], url=p[8])
            rs.append(str(r["score"]))
    else:
        for i, sc in enumerate(rs):
            # nine-hole and short-course scores are not 18-hole rounds: they go to data/short_rounds.csv, which only the round count reads
            if int(sc) < 60 or m["course"] in SHORT_COURSES:
                short_rounds.append({"event_id": eid, "round": i + 1, "score": int(sc)}); continue
            add_score_only_round(eid, i + 1, m["date"], m["course"], sc, m["source"], m["source_url"], m.get("par", ""))
    events.append(event_row(event_id=eid, date=m["date"], end=m["end"], category=m["category"], tour=m["tour"],
        status=m["status"], event=m["event"], course=m["course"], location=m["location"], position=m["position"],
        made_cut=m["made_cut"], win="Y" if m["position"] == "1" else "", rounds_played=m["rounds"] or (len(rs) or ""),
        r1=rs[0] if len(rs) > 0 else "", r2=rs[1] if len(rs) > 1 else "", r3=rs[2] if len(rs) > 2 else "",
        r4=rs[3] if len(rs) > 3 else "", total=m["total"], to_par=m["to_par"],
        data_level=("Hole-by-hole" if eid in MANUAL_CARDS else "Round scores") if rs else "Finish only", note=m["note"], source=m["source"], source_url=m["source_url"],
        era=m["era"], team_type=m["team_type"], date_precision=m["date_precision"], local=m.get("local", "")))

# ---------------- Match play (her individual matches) ----------------
GS_MP_EVENTS = {"gs-24898": dict(date="2022-04-16", end="2022-04-17", event="ACC Match Play Championship",
                                 course="The Reserve Golf Club of Pawleys Island", location="Pawleys Island, SC"),
                "gs-27117": dict(date="2022-10-11", end="2022-10-11", event="Jackson T. Stephens Cup – Match Play",
                                 course="Seminole Golf Club", location="Juno Beach, FL")}
for eid, k in GS_MP_EVENTS.items():
    events.append(event_row(event_id=eid, category="College", tour="NCAA match play", status="Amateur",
        position="Match play", source="Golfstat match play", source_url=GS_URL.format(eid[3:]).replace("pg=player", "pg=match"), **k))
matches = []
ev_by_id = {e["event_id"]: e for e in events}
for line in open(os.path.join(RAW, "match_play.txt")):
    if not line.startswith("X|"): continue
    _, ref, rnd, team_res, team_score, opp, opp_team, res, outc, src = line.rstrip("\n").split("|")
    e = ev_by_id[ref]
    m = re.match(r"(golfstat|Clippd|mitarjeta|fvgolf|ega|palmer|usga|fgm) (\w+)", src)
    EGA = {"egtc19": "https://ega-golf.ch/sites/ega/files/egtc_19_complete_results_0.pdf",
           "jvt19": "https://ega-golf.ch/sites/ega/files/junior_match_results_2019_1.pdf",
           "eltc20": "https://golf.ee/wp-content/uploads/2024/10/2020_naiskondlik_em.pdf",
           "egtc20": "https://ega-golf.ch/sites/ega/files/egtc_2020_complete_results.pdf",
           "eltc21": "https://ega-golf.ch/sites/ega/files/eltc_2021_complete_results.pdf",
           "eltc22": "https://www.ega-golf.ch/sites/ega/files/complete_results_14.pdf",
           "eltc23": "https://www.ega-golf.ch/sites/default/files/results_-_ladies.pdf",
           "eltc25": "https://ega-golf.ch/sites/ega/files/ckeditor/results_3.pdf",
           "vt25": "https://ega-golf.ch/sites/ega/files/ckeditor/results%20VT.pdf",
           "pht25": "https://ega-golf.ch/sites/ega/files/ckeditor/PHT%20results%202025.pdf"}
    PALMER = {"2022": "https://en.wikipedia.org/wiki/2022_Arnold_Palmer_Cup", "2025": "https://arnoldpalmercup.com/2025"}
    FVG = {"2019": "https://www.fvgolf.com/wp-content/uploads/2019/08/1564935977-Cuadro-Final-Copa-Federaci%C3%B3n-2019-1.pdf",
           "palmares": "https://www.fvgolf.com/wp-content/uploads/2021/02/1612461871-Palmares-Copa-FVG.pdf"}
    url = (f"https://fedgolfmadrid.com/noticia/x/{m[2]}" if m[1] == "fgm" else f"https://championships.usga.org/uswomensamateur/{m[2]}/scoring.html" if m[1] == "usga" else FVG[m[2]] if m[1] == "fvgolf" else EGA[m[2]] if m[1] == "ega" else PALMER[m[2]] if m[1] == "palmer" else GS_URL.format(m[2]).replace("pg=player", "pg=match") if m[1] == "golfstat"
           else f"https://mitarjeta.golf/torneos/clasificacion/{m[2]}" if m[1] == "mitarjeta"
           else f"https://scoreboard.clippd.com/tournaments/{m[2]}/scoring/round")
    ts = team_score
    mm = re.match(r"(\d+)-(\d+)-(\d+)$", team_score)
    if mm:   # golfstat gives the winning team's W-L-H; convert to Wake Forest points - opponent points
        w_, l_, h_ = (int(x) for x in mm.groups())
        a, b = w_ + h_ / 2, l_ + h_ / 2
        if team_res == "L": a, b = b, a
        ts = f"{a:g}-{b:g}"
    team_score = ts
    matches.append({"match_id": f"{ref}-{sum(1 for m in matches if m['event_id'] == ref) + 1}", "event_id": ref, "date": e["date"], "event": e["event"], "season": e["season"], "match_round": rnd,
                    "opponent": opp, "opponent_team": opp_team, "result": res, "outcome": outc,
                    "team_result": {"W": "Won", "L": "Lost"}.get(team_res, ""), "team_score": team_score,
                    "source": {"mitarjeta": "RFEG live scoring", "fvgolf": "Basque Golf Federation", "ega": "EGA results", "palmer": "Arnold Palmer Cup", "usga": "USGA championship scoring", "fgm": "Madrid Golf Federation"}.get(m[1], m[1]), "source_url": url})
OUT_TXT = {"W": "won", "L": "lost", "H": "halved", "NC": "unfinished"}
for e in events:
    ms = [m for m in matches if m["event_id"] == e["event_id"]]
    e["match_record"] = ""
    if not ms: continue
    w, l, h = (sum(1 for m in ms if m["outcome"] == x) for x in ("W", "L", "H"))
    e["match_record"] = f"{w}-{l}-{h}"
    e["data_level"] = "Match results"
    def one(m):
        t = (f"{m['match_round']}: {OUT_TXT[m['outcome']]} vs {m['opponent']} (margin not published)" if m["result"] == "margin n/a"
             else f"{m['match_round']}: {OUT_TXT[m['outcome']]} {m['result']} vs {m['opponent']}" if m["outcome"] in ("W", "L")
             else f"{m['match_round']}: {m['result']} vs {m['opponent']}")
        if m["opponent_team"]: t += f" ({m['opponent_team']}"
        if m["team_result"] and m["team_score"]: t += f"; Wake Forest {m['team_result'].lower()} {m['team_score']}"
        return t + (")" if m["opponent_team"] else "")
    detail = "; ".join(one(m) for m in ms)
    e["note"] = e["note"].replace(" Team match-play results still to collect.", "").replace("Team match-play results still to collect.", "").strip()
    keep = e["note"] if e["note"] and "to confirm" not in e["note"] and not e["note"].startswith("Singles match vs") else ""
    e["note"] = (keep + " " if keep else "") + f"Her matches (W-L-H {w}-{l}-{h}): {detail}."

# ---------------- Q-Series stages ----------------
for c in json.load(open(os.path.join(RAW, "career_map.json"))):
    if not c["id"].startswith("2025-lpga-qs"): continue
    qr = c.get("r") or []
    for i, sc in enumerate(qr):
        add_score_only_round(c["id"], i + 1, c["date"], c.get("course", ""), sc, c.get("source", ""), c.get("url", ""))
    rr = {f"r{i + 1}": v for i, v in enumerate(qr)} if qr else {"r4": c.get("r4", "")}
    events.append(event_row(event_id=c["id"], date=c["date"], end=c.get("end", ""), category="Q-School", tour="LPGA Q-Series",
        status="Professional" if c["id"] == "2025-lpga-qsf" else "Amateur", event=c["event"], course=c.get("course", ""),
        location=c.get("loc", ""), position=c.get("pos", ""), made_cut="Y", total=c.get("total", ""), rounds_played=len(qr) or "",
        to_par=c.get("toPar", ""), data_level="Round scores" if qr else "Finish only", **rr, note=c.get("note", ""), source=c.get("source", ""), source_url=c.get("url", "")))

# ---------------- Derived: era, team type, map location ----------------
LOC_OVERRIDE = {  # event_id -> location, where the source only gives a country
    "wagr-235173": "Tulsa, OK", "wagr-259647": "Bandon, OR", "wagr-234626": "Lake Forest, IL",
    "wagr-222573": "Evans, GA", "wagr-68359": "Evans, GA", "wagr-223470": "Scottsdale, AZ",
    "wagr-74650": "Vandœuvres, Switzerland", "wagr-258569": "Ridgeland, SC",
    "clippd-231382": "Raleigh, NC", "clippd-231104": "Palos Verdes Estates, CA", "clippd-231611": "Dallas, TX",
    "wagr-77931": "Paris, France", "wagr-218848": "Turin, Italy", "wagr-262085": "Singapore",
    "wagr-226353": "Dallas, TX", "wagr-226235": "Golf, IL",
}
COURSE_OVERRIDE = {"wagr-226353": "Trinity Forest Golf Club", "wagr-226235": "Glen View Club"}
CATEGORY_OVERRIDE = {"wagr-69797": "Team / National team"}   # Spirit International: Spain national team
SPAIN_TEAM = ("European Ladies' Team", "European Girls' Team", "Espirito Santo", "Spirit International",
              "Match Quadrangular", "World University", "Evian")
SELECTION = ("Palmer Cup", "Vagliano", "Patsy Hankins")
REGIONAL = ("Federaciones", "Interautonomico", "Inter Autonomico", "Interautonómico")
US_STATES = set("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND "
                "OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split())
ISO = {"Spain": 724, "United States": 840, "England": 826, "Scotland": 826, "Wales": 826, "Northern Ireland": 826,
       "United Kingdom": 826, "Ireland": 372, "France": 250, "Italy": 380, "Sweden": 752, "Finland": 246,
       "Portugal": 620, "Czechia": 203, "Slovakia": 703, "Canada": 124, "Netherlands": 528, "Belgium": 56,
       "United Arab Emirates": 784, "Singapore": 702, "Saudi Arabia": 682, "Morocco": 504, "Mexico": 484,
       "China": 156, "Switzerland": 756, "Bahamas": 44}
def place(loc):
    loc = (loc or "").strip()
    if not loc: return "", "", ""
    parts = [x.strip() for x in loc.split(",")]
    last = parts[-1]
    if last in US_STATES: return ", ".join(parts[:-1]), last, "United States"
    if last == "United States": return "", "", "United States"
    city = ", ".join(parts[:-1]) if len(parts) > 1 else ""
    return city, "", last
VENUES = json.load(open(os.path.join(RAW, "venues.json"), encoding="utf-8"))
for e in events:
    v = VENUES["event_course"].get(e["event_id"])
    if v:
        if not e["course"]: e["course"] = v["course"]
        LOC_OVERRIDE[e["event_id"]] = v["location"]
    e["category"] = CATEGORY_OVERRIDE.get(e["event_id"], e["category"])
    if not e["course"] and e["event_id"] in COURSE_OVERRIDE: e["course"] = COURSE_OVERRIDE[e["event_id"]]
    loc = LOC_OVERRIDE.get(e["event_id"], e["location"])
    if e["event_id"] in LOC_OVERRIDE: e["location"] = loc
    city, st, country = place(loc)
    if e["event_id"] == "wagr-67559": country = "Northern Ireland"   # Royal County Down
    e["city"], e["state"], e["country"] = city, st, country
    e["iso_n"] = ISO.get(country, "")
    ll = VENUES["coords"].get(e["course"])
    e["lat"], e["lon"] = (ll[0], ll[1]) if ll else ("", "")
    if country and not e["iso_n"]: print("WARNING: no ISO code for", country, e["event_id"])
    cat, name = e["category"], e["event"]
    if not e.get("era"):
        e["era"] = ("Pro tours" if cat in ("Major", "LPGA", "LET", "Q-School") else "College" if cat == "College"
                    else "National team" if cat in ("Team / National team", "International") else
                    "Junior" if cat == "Junior" else "Amateur")
    if e["era"] == "National team" and not e.get("team_type"):
        e["team_type"] = ("International selection" if any(w in name for w in SELECTION) else
                          "Madrid regional team" if any(w in name for w in REGIONAL) else "Spain")
    e.setdefault("team_type", ""); e.setdefault("date_precision", "day")
    if not e["date_precision"]: e["date_precision"] = "day"

events.sort(key=lambda e: e["date"], reverse=True)
for e in events:
    if e["data_level"] == "Hole-by-hole":
        got = [r["score"] for r in rounds if r["event_id"] == e["event_id"]]
        listed = [int(e[k]) for k in ("r1", "r2", "r3", "r4") if e[k] != ""]
        if e["event_id"].startswith("clippd-"): continue
        assert got == listed, (e["event_id"], got, listed)

# field size: from the stored full fields (starters) or the results pages, where the source didn't give one
_fs = json.load(open(os.path.join(RAW, "field_sizes.json"), encoding="utf-8")).get("events", {}) if os.path.exists(os.path.join(RAW, "field_sizes.json")) else {}
_st = json.load(open(os.path.join(RAW, "field_status.json"), encoding="utf-8")) if os.path.exists(os.path.join(RAW, "field_status.json")) else {}
for e in events:
    if e.get("field_size"): continue
    if e["event_id"] in _fs: e["field_size"] = _fs[e["event_id"]]["field_size"]
    elif _st.get(e["event_id"], {}).get("ok") and _st[e["event_id"]].get("starters"): e["field_size"] = _st[e["event_id"]]["starters"]
    elif _st.get(e["event_id"], {}).get("ok") and _st[e["event_id"]].get("players"): e["field_size"] = _st[e["event_id"]]["players"]

# WAGR counts only the players it ranks, so its field size can be far too small (39 for an 88-player Madrid Championship).
# Where the full field is stored and has more players with a score, use that count.
import gzip
for e in events:
    fp = os.path.join(RAW, "field", f"{e['event_id']}.json.gz")
    if not e["event_id"].startswith("wagr-") or not e.get("field_size") or not os.path.exists(fp): continue
    with gzip.open(fp, "rt", encoding="utf-8") as g: n = sum(1 for p in json.load(g)["players"] if p.get("rounds"))
    if n > int(e["field_size"]): e["field_size"] = n

# round dates: sources often give only the start date; spread rounds over the event's days.
# ANWA: rounds 1-2 at Champions Retreat (Wed-Thu), practice Friday, final round at Augusta National on Saturday.
import datetime as _dt
_ev = {e["event_id"]: e for e in events}
for r in rounds:
    e = _ev.get(r["event_id"]);
    if not e or not e.get("date"): continue
    try: st = _dt.date.fromisoformat(e["date"]); en = _dt.date.fromisoformat(e["end"]) if e.get("end") else st
    except ValueError: continue
    rn = int(r["round"])
    anwa = "Augusta National Women's Amateur" in e["event"]
    if anwa:
        if rn == 3: r["date"] = en.isoformat(); r["course"] = "Augusta National GC"
        else: r["date"] = (st + _dt.timedelta(days=rn - 1)).isoformat(); r["course"] = r["course"] or "Champions Retreat GC"
    elif r["date"] == e["date"] and rn > 1 and e.get("date_precision", "day") in ("", "day"):
        r["date"] = min(st + _dt.timedelta(days=rn - 1), en).isoformat()

def write(name, rows):
    with open(os.path.join(OUT, name), "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)
    print(name, len(rows))

write("events.csv", events); write("rounds.csv", rounds); write("holes.csv", holes); write("matches.csv", matches); write("short_rounds.csv", short_rounds)

# ---------------- CC vs Sawyer (recreational; its own tables, never mixed into the career stats) ----------------
riv = json.load(open(os.path.join(RAW, "rivalry.json"), encoding="utf-8")).get("rounds", [])
if riv:
    def riv_winner(r):
        if r.get("winner"): return r["winner"]
        if r.get("cc") is not None and r.get("sawyer") is not None and r["format"] == "stroke":
            return "cc" if r["cc"] < r["sawyer"] else "sawyer" if r["sawyer"] < r["cc"] else "tie"
        return ""
    write("rivalry_rounds.csv", [{"id": r["id"], "date": r["date"], "course": r["course"], "format": r["format"],
        "holes": r.get("holes") or "", "par": r.get("par") or "", "cc": r.get("cc") if r.get("cc") is not None else "",
        "sawyer": r.get("sawyer") if r.get("sawyer") is not None else "", "winner": riv_winner(r), "tees": r.get("tees", ""),
        "result": r.get("result", ""), "notes": r.get("notes", "")} for r in riv])
    rh = []
    for r in riv:
        for i, (c, s) in enumerate(zip(r.get("cc_holes") or [], r.get("s_holes") or []), 1):
            ph = r.get("par_holes") or []
            rh.append({"id": r["id"], "date": r["date"], "course": r["course"], "hole": i, "par": ph[i - 1] if len(ph) >= i else "", "cc": c, "sawyer": s})
    if rh: write("rivalry_holes.csv", rh)
