"""Summarise the stored fields (raw/field/*.json.gz) into two tables the model and dashboard use.

  data/field_rounds.csv  event_id, round, players, field_mean, field_sd, field_par, her_score, sg_field
                         sg_field = field average minus her score (positive = she beat the field)
  data/field_holes.csv   event_id, round, hole, par, players, field_to_par, birdie_rate, bogey_rate, her_score

Run after fetch_fields.py: python3 scripts/field_stats.py
"""
import csv, glob, gzip, json, os, re, statistics as st, unicodedata
from collections import defaultdict
from common import ROOT, RAW, local_events, log

HER = {"104972", "5201213", "390386", "396644", "912803", "self"}   # "self": her row in fields stored by build_data_generic.py


def _generic():
    try: return (json.load(open(os.path.join(ROOT, "player.json"), encoding="utf-8")).get("build") or {}).get("data") == "generic"
    except Exception: return False   # noqa: BLE001


GENERIC = _generic()   # another player's dashboard (Caroline): only her own "self" row is her; Carolina is an opponent there


AM_TAG = re.compile(r"\s*\((a|am)\)\s*", re.I)


def load_turned_pro():
    """scripts/turned_pro.json: players tagged (a) at their last meeting with her who have since turned pro.
    Keys are name_key() forms ('l woad'); values say when and where they turned pro."""
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), "turned_pro.json")
    try: return {k: v for k, v in json.load(open(p, encoding="utf-8")).items() if not k.startswith("_")}
    except FileNotFoundError: return {}


def turned_pro_since(tp, k, last):
    return k in tp


def is_her(p):
    if GENERIC: return str(p.get("id")) == "self"
    return str(p.get("id")) in HER or "chacarra" in (p.get("name") or "").lower()


def name_key(n):
    """'Woad, Lottie' / 'Lottie Woad' / 'L. Woad' -> 'l woad' so the same player matches across sources."""
    n = re.sub(r"(&hellip;|\u2026)\s*$", "", n or "").rstrip(" -")   # names cut short on results pages
    n = unicodedata.normalize("NFKD", n).encode("ascii", "ignore").decode().lower().replace("'", "").strip()
    n = re.sub(r"\(.*?\)|\b(am|a)\b$", "", n).strip()
    if "," in n: last, first = [x.strip() for x in n.split(",", 1)]; n = f"{first} {last}"
    t = re.sub(r"[^a-z0-9 ]+", " ", n).split()   # digits stay: the LPGA tells same-name players apart as 'Lee5' / 'Lee6'
    t = [x for x in t if not x.isdigit()]
    return f"{t[0][0]} {t[-1]}" if len(t) >= 2 else ""


def full_key(n):
    """'Lucrezia Rossettin' -> 'lucrezia rossettin' (first and last word, no initials)."""
    k = name_key(n)
    if not k: return ""
    n = re.sub(r"(&hellip;|\u2026)\s*$", "", n or "").rstrip(" -")
    n = unicodedata.normalize("NFKD", n).encode("ascii", "ignore").decode().lower().replace("'", "").strip()
    n = re.sub(r"\(.*?\)|\b(am|a)\b$", "", n).strip()
    if "," in n: last, first = [x.strip() for x in n.split(",", 1)]; n = f"{first} {last}"
    t = [x for x in re.sub(r"[^a-z0-9 ]+", " ", n).split() if not x.isdigit()]
    return f"{t[0]} {t[-1]}"


def _norm(n):
    n = unicodedata.normalize("NFKD", n or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"\s+", " ", re.sub(r"\s*\((a|am)\)\s*", " ", n)).strip()


def load_aliases():
    """scripts/name_aliases.json: other spellings of one player -> the name to use (nicknames, compound names)."""
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), "name_aliases.json")
    try: raw = json.load(open(p, encoding="utf-8"))
    except FileNotFoundError: return {}
    return {_norm(k): v for k, v in raw.items() if not k.startswith("_")}


ALIASES = load_aliases()


TRUNC = re.compile(r"\s*(&hellip;|\u2026|\.\.\.)\s*$")
NAME_MAP = {}   # filled by resolve_names(): spelling in a field file -> the spelling this player is keyed by


def canon(name):
    """The name to key and show this player by (aliases, cut-off and double-surname spellings resolved; '(a)' kept)."""
    am = " (a)" if AM_TAG.search(name or "") else ""
    a = ALIASES.get(_norm(name))
    if a: return a + am
    m, hops = name, 0
    while _norm(m) in NAME_MAP and hops < 3: m = NAME_MAP[_norm(m)]; hops += 1   # cut-off -> full -> short surname form
    if m == name: m = re.sub(r"\s*&hellip;\s*$", "\u2026", name)                    # unresolved cut-off: show an ellipsis
    else: m += am
    return m


def _toks(n):
    n = unicodedata.normalize("NFKD", re.sub(r"\(.*?\)", " ", n or "")).encode("ascii", "ignore").decode().lower().replace("'", "")
    return [t for t in re.sub(r"[^a-z0-9 ]+", " ", AM_TAG.sub(" ", n)).split() if not t.isdigit()]


def resolve_names(files):
    """Spellings of one player that the initial+surname key would split:
    - names cut short on results pages ('M. Villanueva Aperri&hellip;'): the one full name starting the same way
    - both surnames vs the first ('Carla Tejedo Mulet' / 'Carla Tejedo', 'Annabelle Pancake-Webb' / 'Annabelle Pancake'):
      merged when the first names match exactly, the two never share an event, and only one long form points at the short one."""
    seen, evs = {}, defaultdict(set)
    for f in files:
        with gzip.open(f, "rt", encoding="utf-8") as g: js = json.load(g)
        if team_board(js): continue
        for p in js["players"]:
            if is_her(p): continue
            n = p.get("name") or ""
            if ALIASES.get(_norm(n)): n = ALIASES[_norm(n)]
            seen.setdefault(_norm(n), n); evs[_norm(n)].add(js["event_id"])
    out = {}
    full = {k: _toks(v) for k, v in seen.items() if not TRUNC.search(v)}
    # cut-off names
    for k, v in seen.items():
        if not TRUNC.search(v): continue
        t = _toks(TRUNC.sub("", v).rstrip("-"))
        if len(t) < 2: continue
        head, rest = t[0], " ".join(t[1:])
        cand = {seen[k2] for k2, t2 in full.items() if len(t2) >= 2 and t2[0][0] == head[0] and " ".join(t2[1:]).startswith(rest)}
        if len(cand) == 1: out[k] = cand.pop()
    # double surnames
    short = {(t[0], t[-1]): k for k, t in full.items() if len(t) == 2}
    longs = defaultdict(list)
    for k, t in full.items():
        if len(t) >= 3 and (t[0], t[-2]) in short: longs[(t[0], t[-2])].append(k)
    for key, ks in longs.items():
        tgt = short[key]
        if len({" ".join(full[k]) for k in ks}) == 1 and not any(evs[k] & evs[tgt] for k in ks):
            for k in ks: out[k] = seen[tgt]
    return out


COUNTRIES = set("""austria belgium denmark england finland france germany iceland ireland italy netherlands norway poland portugal
scotland slovakia slovenia spain sweden switzerland wales hungary estonia lithuania latvia croatia greece turkey ukraine russia
luxembourg serbia romania bulgaria israel""".split()) | {"czech republic", "great britain", "northern ireland", "slovak republic"}


def team_board(js):
    """GolfBox team championships give one row per country, not per player: no use for fields or head-to-head."""
    names = [_norm(p.get("name")) for p in js["players"]]
    return bool(names) and sum(n in COUNTRIES for n in names) >= 0.6 * len(names)


def whole_key(n):
    """Every word of the name: the last resort for players who share first and last name words."""
    n = re.sub(r"(&hellip;|\u2026)\s*$", "", n or "")
    if "," in n: last, first = n.split(",", 1); n = f"{first} {last}"   # 'Woad, Lottie' is the same player as 'Lottie Woad'
    return " ".join(_toks(n))


def opp_key(n, amb):
    k = name_key(n)
    if k in amb: k = full_key(n)
    if k in amb: k = whole_key(n)    # still shared inside one event (two different Maria Torres, Yu-Sang / Yu-Chiang Hou)
    return k


def ambiguous_keys(files):
    """Initial+surname keys shared by two different players in one event (sisters such as Lorena and
    Lucrezia Rossettin). For these, opponents are told apart by their full first name."""
    amb = set()
    for f in files:
        with gzip.open(f, "rt", encoding="utf-8") as g: js = json.load(g)
        seen = defaultdict(set)
        if team_board(js): continue
        for p in js["players"]:
            nm = canon(p.get("name")); k, fk = name_key(nm), full_key(nm)
            if k and len(fk.split()[0]) > 1: seen[k].add(fk)
        amb |= {k for k, v in seen.items() if len(v) > 1}
    # second level: players in one event who still share a first+last key
    for f in files:
        with gzip.open(f, "rt", encoding="utf-8") as g: js = json.load(g)
        if team_board(js): continue
        seen = defaultdict(dict)
        for p in js["players"]:
            if is_her(p): continue
            nm = canon(p.get("name")); k = name_key(nm)
            if not k: continue
            seen[full_key(nm) if k in amb else k][whole_key(nm)] = (k, full_key(nm))
        for k, v in seen.items():
            if len(v) > 1: amb |= {k} | {x for ks in v.values() for x in ks}
    return amb


def tee_minutes(t):
    m = re.search(r"T(\d\d):(\d\d)", t or "")
    return int(m[1]) * 60 + int(m[2]) if m else None


def bounce(cards_pars):
    """(chances, birdie-or-better after a bogey-or-worse, chances for a second bogey, bogey after bogey)."""
    ch = bb = 0
    for holes, pars in cards_pars:
        for i in range(1, 18):
            if holes[i - 1] > pars[i - 1]:
                ch += 1; bb += holes[i] < pars[i]
    return ch, bb


def season_head_to_head():
    """Opt-in historical partial boards are individual comparisons, not field samples."""
    boards, distinct = {}, set()
    if not GENERIC:
        return boards, distinct
    for path in sorted(glob.glob(os.path.join(RAW, "*.json"))):
        if not os.path.basename(path).startswith("barrington_"):
            continue
        with open(path, encoding="utf-8") as f:
            season = json.load(f)
        if not season.get("head_to_head"):
            continue
        distinct.update(season.get("h2h_distinct_keys", []))
        for eid, ev in season.get("events", {}).items():
            if ev.get("coverage") == "partial" and ev.get("leaderboard"):
                boards[eid] = (season["player"], ev)
    return boards, distinct


def comparison_result(eid, rn, her, opponents, length, source):
    """One verified comparison. Positive is better. Percentile gives half-credit to ties."""
    n = len(opponents)
    if n < 3 or length not in (9, 18):
        return None
    gain = st.mean(opponents) - her
    return {"id": eid, "rn": int(rn), "n": n, "holes": length,
            "sg": round(gain, 6), "sg18": round(gain * 18 / length, 6),
            "m": round(st.mean(opponents), 6), "sc": her,
            "pct": round((sum(v > her for v in opponents) + .5 * sum(v == her for v in opponents)) / n, 6),
            "source": source}


def comparison_length(me, own, mine, par):
    """Prefer known card/par lengths; use the established sub-60 heuristic only if unknown."""
    for size in (len(mine), len(own.get("holes") or []), len(par or [])):
        if size in (9, 18): return size
    if me.get("par"):
        return 9 if int(me["par"]) < 50 else 18
    return 9 if int(me["score"]) < 60 else 18


def comparison_score(row, length):
    """Use the completed leaderboard total; do not require an optional hole card to agree."""
    score = row.get("score")
    if not isinstance(score, int) or isinstance(score, bool) or score < length: return None
    card = row.get("holes")
    if card:
        if len(card) != length or any(not isinstance(s, int) or s <= 0 for s in card):
            return None
    # A score-only sub-50 total is not a reliable 18-hole result.
    elif length == 18 and score < 50:
        return None
    return score


def build_comparisons(rnd_rows, holes, files, legacy):
    """Widget-specific comparisons; keep legacy field/model and opponent tables unchanged."""
    events = {r["event_id"]: r for r in csv.DictReader(open(os.path.join(ROOT, "data", "events.csv"), encoding="utf-8"))}
    eligible = {k: v for k, v in rnd_rows.items() if v.get("score") and int(v["score"]) > 0}
    why = {k: "no field leaderboard" for k in eligible}
    results = {}
    stored = set()
    for path in files:
        with gzip.open(path, "rt", encoding="utf-8") as f: js = json.load(f)
        eid = js["event_id"]
        stored.add(eid)
        if team_board(js): continue
        # Feed placeholders with no identity or scores are not entrants.
        players = [p for p in js["players"] if p.get("name") or p.get("rounds")]
        own_rows = [p for p in players if is_her(p)]
        expected = int(events.get(eid, {}).get("field_size") or 0)
        for (key, rn), me in eligible.items():
            if key != eid: continue
            k = (eid, rn)
            if len(own_rows) != 1:
                why[k] = "player missing or duplicated in leaderboard"; continue
            own = own_rows[0].get("rounds", {}).get(rn, {})
            her = int(me["score"])
            if own.get("score") != her:
                why[k] = "player score mismatch"; continue
            postcut = bool(js.get("missing_cut") and int(rn) > int(js.get("cut_after") or 0) > 0)
            if js.get("partial") or (not postcut and (js.get("missing_cut") or expected > len(players))):
                why[k] = "partial field"; continue
            course = own.get("c")
            if js.get("pars") and not course:
                why[k] = "course assignment missing"; continue
            par = (js.get("pars") or {}).get(course) if course else js.get("par")
            length = comparison_length(me, own, holes.get(k, {}), par)
            if comparison_score(own, length) != her:
                why[k] = "incomplete player card"; continue
            # Require unique participant identities, then compare only the same course/round.
            ids = [str(p.get("id")) if p.get("id") not in (None, "") else whole_key(p.get("name")) for p in players]
            if not all(ids) or len(set(ids)) != len(ids):
                why[k] = "duplicate or missing opponent identity"; continue
            opponents = []
            for p in players:
                if is_her(p): continue
                row = p.get("rounds", {}).get(rn)
                if not row or (course and row.get("c") != course): continue
                sc = comparison_score(row, length)
                if sc is not None: opponents.append(sc)
            result = comparison_result(eid, rn, her, opponents, length, "leaderboard")
            if result:
                # Hole-based waterfall is intentionally stricter than round totals.
                # A hole card can be inconsistent even when the source total is authoritative.
                cards = [p["rounds"][rn] for p in players if not is_her(p) and rn in p.get("rounds", {})
                         and (not course or p["rounds"][rn].get("c") == course) and p["rounds"][rn].get("holes")]
                mine = holes.get(k, {})
                result["hole_ok"] = (length == 18 and len(mine) == 18 and sum(v[1] for v in mine.values()) == her
                                     and len(cards) >= 10 and all(len(c["holes"]) == 18 and all(isinstance(v, int) and v > 0 for v in c["holes"])
                                         and sum(c["holes"]) == c.get("score") for c in cards))
                results[k] = result
            else: why[k] = "fewer than three comparable opponents"
    # The historical nine-hole sheets are explicitly marked complete or partial.
    if GENERIC:
        for path in sorted(glob.glob(os.path.join(RAW, "barrington_*.json"))):
            with open(path, encoding="utf-8") as f: season = json.load(f)
            for eid, ev in season.get("events", {}).items():
                k = (eid, "1")
                if k not in eligible or eid in stored or not ev.get("leaderboard"): continue
                if "partial" in ev.get("coverage", ""):
                    why[k] = "partial field"; continue
                if ev.get("coverage") != "nine-hole complete" or ev.get("holes") != 9: continue
                her = int(eligible[k]["score"])
                board = ev["leaderboard"]
                keys = [whole_key(p.get("name")) for p in board]
                mine = [p for p in board if full_key(p.get("name")) == full_key(season["player"])]
                if not all(keys) or len(set(keys)) != len(keys) or len(mine) != 1 or mine[0].get("score") != her:
                    why[k] = "duplicate identity or player score mismatch"; continue
                opp = [comparison_score(p, 9) for p in board if p is not mine[0]]
                if any(v is None for v in opp):
                    why[k] = "incomplete field scores"; continue
                result = comparison_result(eid, "1", her, opp, 9, "complete historical sheet")
                if result: results[k] = result
    # Published aggregate fields are still useful, but cannot establish percentiles.
    for row in legacy:
        k = (row["event_id"], str(row["round"]))
        if k in results or k not in eligible or k[0] in stored or row["sg_field"] == "": continue
        me = eligible[k]
        if comparison_length(me, {}, holes.get(k, {}), None) != 18: continue
        if int(row["players"]) < 3: continue
        results[k] = {"id": k[0], "rn": int(k[1]), "n": int(row["players"]), "holes": 18,
                      "sg": float(row["sg_field"]), "sg18": float(row["sg_field"]), "m": float(row["field_mean"]),
                      "sc": int(me["score"]), "pct": None, "source": "published field average"}
    return {"rounds": list(results.values()), "excluded": [{"id": k[0], "rn": int(k[1]), "reason": reason}
                                                         for k, reason in why.items() if k not in results]}


def main():
    skip = local_events()   # local junior days are not compared with the field
    rnd_rows = {(r["event_id"], r["round"]): r for r in csv.DictReader(open(os.path.join(ROOT, "data", "rounds.csv"), encoding="utf-8")) if r["team_score"] != "Y" and r["event_id"] not in skip}
    holes = defaultdict(dict)
    for h in csv.DictReader(open(os.path.join(ROOT, "data", "holes.csv"), encoding="utf-8")):
        if h["team_score"] != "Y": holes[(h["event_id"], h["round"])][int(h["hole"])] = (int(h["par"]), int(h["score"]))
    fr, fh = [], []
    h2h = {}
    summ = {}
    files = sorted(glob.glob(os.path.join(RAW, "field", "*.json.gz")))
    NAME_MAP.update(resolve_names(files))
    local = local_events()
    partial_boards, distinct = season_head_to_head()
    amb = ambiguous_keys(files) | distinct
    stored_events = set()
    def record_h2h(eid, rn, her, me, everyone):
        for p in everyone:   # over a whole event everyone plays both courses, so head-to-head counts every round
            if rn not in p["rounds"]: continue
            if not name_key(p.get("name")): continue
            if is_her(p): continue
            k = opp_key(p.get("name"), amb)   # initial+surname; fuller forms only where two players share it
            o = p["rounds"][rn]["score"]
            if not 50 <= o: continue
            # "(a)" is amateur status at that one event; the label follows her latest meeting with the player
            am = bool(p.get("amateur")) or bool(AM_TAG.search(p["name"]))
            bare = re.sub(r"\s+", " ", AM_TAG.sub(" ", p["name"])).strip()
            when = (me or {}).get("date") or ""
            rec = h2h.setdefault(k, {"name": bare, "ev": {}, "last": "", "am": False})
            if len(bare) > len(rec["name"]): rec["name"] = bare
            if when >= rec["last"]: rec["last"], rec["am"] = when, am
            e = rec["ev"].setdefault(eid, [0, 0, 0, 0, 0])   # rounds, her strokes, opp strokes, her better, opp better
            e[0] += 1; e[1] += her; e[2] += o; e[3] += her < o; e[4] += o < her

    for f in files:
        with gzip.open(f, "rt", encoding="utf-8") as g: js = json.load(g)
        eid = js["event_id"]
        stored_events.add(eid)
        if team_board(js): continue
        for p in js["players"]: p["name"] = canon(p.get("name"))
        # WAPT boards list only the players who made the cut: rounds before the cut are not a whole field
        pre_cut = {str(r) for r in range(1, int(js.get("cut_after") or 0) + 1)} if js.get("missing_cut") else set()
        players = [p for p in js["players"] if not is_her(p)]
        me_p = next((p for p in js["players"] if is_her(p)), None)
        evb = [0, 0, 0, 0]   # field chances, field bounces, her chances, her bounces
        rounds = sorted({rn for p in js["players"] for rn in p["rounds"]}, key=int)
        if eid in local:   # a local junior day: head-to-head only
            for rn in rounds:
                own = ((me_p or {}).get("rounds", {}).get(rn) or {}).get("score")
                if own: record_h2h(eid, rn, own, {"date": js.get("date")}, players)
            continue
        everyone = players
        for rn in rounds:
            # two-course events (LET Q-School): her round is measured against the players on her course that day
            my_c = ((me_p or {}).get("rounds", {}).get(rn) or {}).get("c")
            players = [p for p in everyone if (p["rounds"].get(rn) or {}).get("c") == my_c] if my_c else everyone
            par18 = (js.get("pars") or {}).get(my_c) if my_c else js.get("par")
            sc = [p["rounds"][rn]["score"] for p in players if rn in p["rounds"] and 50 <= p["rounds"][rn]["score"]]
            if len(sc) < 10: continue
            me = rnd_rows.get((eid, rn))
            her = int(me["score"]) if me and me["score"] else None
            par = (sum(par18) if par18 and len(par18) == 18 else (int(me["par"]) if me and me["par"] else None))
            mean = st.mean(sc)
            # her draw: morning or afternoon half of the field by tee time, and how much easier her half played
            wave, gain = "", ""
            my_tee = tee_minutes(((me_p or {}).get("rounds", {}).get(rn) or {}).get("tee"))
            tees = [(tee_minutes(p["rounds"][rn].get("tee")), p["rounds"][rn]["score"]) for p in players if rn in p["rounds"] and p["rounds"][rn].get("tee")]
            tees = [(t, x) for t, x in tees if t is not None and 50 <= x]
            if my_tee is not None and len(tees) >= 20:
                med = st.median(t for t, _ in tees)
                early = [x for t, x in tees if t <= med]; late = [x for t, x in tees if t > med]
                if early and late:
                    wave = "early" if my_tee <= med else "late"
                    gain = round((st.mean(late) - st.mean(early)) * (1 if wave == "early" else -1), 3)
            if rn not in pre_cut: fr.append({"event_id": eid, "round": rn, "players": len(sc), "field_mean": round(mean, 3), "field_sd": round(st.pstdev(sc), 3),
                       "field_par": par or "", "her_score": her if her is not None else "", "sg_field": round(mean - her, 3) if her is not None else "",
                       "her_wave": wave, "wave_gain": gain})
            # Stroke-play head-to-head uses every other golfer with a recorded round.
            if her is not None:
                record_h2h(eid, rn, her, me, everyone)
            cards = [p["rounds"][rn]["holes"] for p in players if rn in p["rounds"] and p["rounds"][rn].get("holes")]
            if len(cards) < 10: continue
            mine = holes.get((eid, rn), {})
            pars18 = par18 if par18 and len(par18) == 18 else ([mine[i][0] for i in range(1, 19)] if len(mine) == 18 else None)
            if pars18:
                a, b = bounce([(c, pars18) for c in cards]); evb[0] += a; evb[1] += b
                if len(mine) == 18:
                    a, b = bounce([([mine[i][1] for i in range(1, 19)], pars18)]); evb[2] += a; evb[3] += b
            for i in range(18):
                par_i = (par18[i] if par18 and len(par18) == 18 else (mine.get(i + 1, (None,))[0]))
                if not par_i: continue
                v = [c[i] for c in cards if c[i]]
                fh.append({"event_id": eid, "round": rn, "hole": i + 1, "par": par_i, "players": len(v),
                           "field_to_par": round(st.mean(v) - par_i, 4), "birdie_rate": round(sum(x < par_i for x in v) / len(v), 4),
                           "bogey_rate": round(sum(x > par_i for x in v) / len(v), 4), "her_score": mine.get(i + 1, (0, ""))[1]})
        if evb[0]: summ[eid] = {"fc": evb[0], "fb": evb[1], "hc": evb[2], "hb": evb[3]}
    # The partial leaderboards are a known subset. Never use them for averages,
    # dispersion, replay, or estimated opponent counts; skip if a stored field supersedes them.
    for eid, (player, ev) in partial_boards.items():
        if eid in stored_events:
            continue
        me = rnd_rows.get((eid, "1"))
        if not me or not me.get("score") or int(me["score"]) != ev.get("score"):
            raise ValueError(f"Partial board score does not match round: {eid}")
        rows = ev["leaderboard"]
        mine = [r for r in rows if full_key(r.get("name")) == full_key(player)]
        if len(mine) != 1 or mine[0].get("score") != int(me["score"]):
            raise ValueError(f"Partial board missing matching player: {eid}")
        opponents = [{"name": canon(r["name"]), "rounds": {"1": {"score": r["score"]}}}
                     for r in rows if r.get("name") and full_key(r["name"]) != full_key(player)
                     and isinstance(r.get("score"), int)]
        keys = [opp_key(p["name"], amb) for p in opponents]
        if len(keys) != len(set(keys)):
            raise ValueError(f"Duplicate partial board opponent: {eid}")
        record_h2h(eid, "1", int(me["score"]), me, opponents)
    # events with no stored field yet: per-round averages read from the results pages (raw/field_sizes.json)
    have = {r["event_id"] for r in fr}
    fs = json.load(open(os.path.join(RAW, "field_sizes.json"), encoding="utf-8")).get("events", {}) if os.path.exists(os.path.join(RAW, "field_sizes.json")) else {}
    for eid, ev in fs.items():
        if eid in have: continue
        for rn, x in sorted(ev.get("rounds", {}).items(), key=lambda t: int(t[0])):
            me = rnd_rows.get((eid, rn))
            her = int(me["score"]) if me and me["score"] else None
            fr.append({"event_id": eid, "round": rn, "players": x["players"], "field_mean": x["mean"], "field_sd": x["sd"],
                       "field_par": int(me["par"]) if me and me["par"] else "", "her_score": her if her is not None else "",
                       "sg_field": round(x["mean"] - her, 3) if her is not None else "", "her_wave": "", "wave_gain": ""})
    with open(os.path.join(ROOT, "data", "field_comparison.json"), "w", encoding="utf-8") as f:
        json.dump(build_comparisons(rnd_rows, holes, files, fr), f, separators=(",", ":"))
    turned_pro = load_turned_pro()
    out_h2h = {k: {"name": v["name"] + (" (a)" if v["am"] and not turned_pro_since(turned_pro, k, v["last"]) else ""), "ev": v["ev"]} for k, v in h2h.items()}
    with open(os.path.join(ROOT, "data", "field_h2h.json"), "w", encoding="utf-8") as f:
        json.dump(out_h2h, f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(ROOT, "data", "field_summary.json"), "w", encoding="utf-8") as f:
        json.dump({"bounce": summ}, f, separators=(",", ":"))
    for name, rows, cols in (("field_rounds.csv", fr, ["event_id", "round", "players", "field_mean", "field_sd", "field_par", "her_score", "sg_field", "her_wave", "wave_gain"]),
                             ("field_holes.csv", fh, ["event_id", "round", "hole", "par", "players", "field_to_par", "birdie_rate", "bogey_rate", "her_score"])):
        with open(os.path.join(ROOT, "data", name), "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=cols); w.writeheader(); w.writerows(rows)
    log(f"field stats: {len(files)} events stored, {len(fr)} field rounds, {len(fh)} field holes, {len(h2h)} opponents")
    try:   # win-probability replay, one shot better and margins (data/replay.json)
        import replay; replay.main()
    except Exception as ex:   # noqa: BLE001
        log(f"replay: skipped ({ex})")


if __name__ == "__main__":
    main()
