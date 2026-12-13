"""Summarise the stored fields (raw/field/*.json.gz) into two tables the model and dashboard use.

  data/field_rounds.csv  event_id, round, players, field_mean, field_sd, field_par, her_score, sg_field
                         sg_field = field average minus her score (positive = she beat the field)
  data/field_holes.csv   event_id, round, hole, par, players, field_to_par, birdie_rate, bogey_rate, her_score

Run after fetch_fields.py: python3 scripts/field_stats.py
"""
import csv, glob, gzip, json, os, re, statistics as st, unicodedata
from collections import defaultdict
from common import ROOT, RAW, log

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
    n = unicodedata.normalize("NFKD", n or "").encode("ascii", "ignore").decode().lower().strip()
    n = re.sub(r"\(.*?\)|\b(am|a)\b$", "", n).strip()
    if "," in n: last, first = [x.strip() for x in n.split(",", 1)]; n = f"{first} {last}"
    t = re.sub(r"[^a-z ]+", " ", n).split()
    return f"{t[0][0]} {t[-1]}" if len(t) >= 2 else ""


def full_key(n):
    """'Lucrezia Rossettin' -> 'lucrezia rossettin' (first and last word, no initials)."""
    k = name_key(n)
    if not k: return ""
    n = unicodedata.normalize("NFKD", n or "").encode("ascii", "ignore").decode().lower().strip()
    n = re.sub(r"\(.*?\)|\b(am|a)\b$", "", n).strip()
    if "," in n: last, first = [x.strip() for x in n.split(",", 1)]; n = f"{first} {last}"
    t = re.sub(r"[^a-z ]+", " ", n).split()
    return f"{t[0]} {t[-1]}"


def ambiguous_keys(files):
    """Initial+surname keys shared by two different players in one event (sisters such as Lorena and
    Lucrezia Rossettin). For these, opponents are told apart by their full first name."""
    amb = set()
    for f in files:
        with gzip.open(f, "rt", encoding="utf-8") as g: js = json.load(g)
        seen = defaultdict(set)
        for p in js["players"]:
            k, fk = name_key(p.get("name")), full_key(p.get("name"))
            if k and len(fk.split()[0]) > 1: seen[k].add(fk)
        amb |= {k for k, v in seen.items() if len(v) > 1}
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


def main():
    rnd_rows = {(r["event_id"], r["round"]): r for r in csv.DictReader(open(os.path.join(ROOT, "data", "rounds.csv"), encoding="utf-8")) if r["team_score"] != "Y"}
    holes = defaultdict(dict)
    for h in csv.DictReader(open(os.path.join(ROOT, "data", "holes.csv"), encoding="utf-8")):
        if h["team_score"] != "Y": holes[(h["event_id"], h["round"])][int(h["hole"])] = (int(h["par"]), int(h["score"]))
    fr, fh = [], []
    h2h = {}
    summ = {}
    files = sorted(glob.glob(os.path.join(RAW, "field", "*.json.gz")))
    amb = ambiguous_keys(files)
    for f in files:
        with gzip.open(f, "rt", encoding="utf-8") as g: js = json.load(g)
        eid = js["event_id"]
        players = [p for p in js["players"] if not is_her(p)]
        me_p = next((p for p in js["players"] if is_her(p)), None)
        evb = [0, 0, 0, 0]   # field chances, field bounces, her chances, her bounces
        rounds = sorted({rn for p in js["players"] for rn in p["rounds"]}, key=int)
        everyone = players
        for rn in rounds:
            # two-course events (LET Q-School): her round is measured against the players on her course that day
            my_c = ((me_p or {}).get("rounds", {}).get(rn) or {}).get("c")
            players = [p for p in everyone if (p["rounds"].get(rn) or {}).get("c") == my_c] if my_c else everyone
            par18 = (js.get("pars") or {}).get(my_c) if my_c else js.get("par")
            sc = [p["rounds"][rn]["score"] for p in players if rn in p["rounds"] and 50 <= p["rounds"][rn]["score"] <= 110]
            if len(sc) < 10: continue
            me = rnd_rows.get((eid, rn))
            her = int(me["score"]) if me and me["score"] else None
            par = (sum(par18) if par18 and len(par18) == 18 else (int(me["par"]) if me and me["par"] else None))
            mean = st.mean(sc)
            # her draw: morning or afternoon half of the field by tee time, and how much easier her half played
            wave, gain = "", ""
            my_tee = tee_minutes(((me_p or {}).get("rounds", {}).get(rn) or {}).get("tee"))
            tees = [(tee_minutes(p["rounds"][rn].get("tee")), p["rounds"][rn]["score"]) for p in players if rn in p["rounds"] and p["rounds"][rn].get("tee")]
            tees = [(t, x) for t, x in tees if t is not None and 50 <= x <= 110]
            if my_tee is not None and len(tees) >= 20:
                med = st.median(t for t, _ in tees)
                early = [x for t, x in tees if t <= med]; late = [x for t, x in tees if t > med]
                if early and late:
                    wave = "early" if my_tee <= med else "late"
                    gain = round((st.mean(late) - st.mean(early)) * (1 if wave == "early" else -1), 3)
            fr.append({"event_id": eid, "round": rn, "players": len(sc), "field_mean": round(mean, 3), "field_sd": round(st.pstdev(sc), 3),
                       "field_par": par or "", "her_score": her if her is not None else "", "sg_field": round(mean - her, 3) if her is not None else "",
                       "her_wave": wave, "wave_gain": gain})
            # stroke-play head-to-head: every other player she shared this round with
            if her is not None:
                for p in everyone:   # over a whole event everyone plays both courses, so head-to-head counts every round
                    if rn not in p["rounds"]: continue
                    k = name_key(p.get("name"))
                    if not k: continue
                    if k in amb: k = full_key(p.get("name"))   # two players share this initial+surname somewhere
                    o = p["rounds"][rn]["score"]
                    if not 50 <= o <= 110: continue
                    # "(a)" is amateur status at that one event; the label follows her latest meeting with the player
                    am = bool(p.get("amateur")) or bool(AM_TAG.search(p["name"]))
                    bare = re.sub(r"\s+", " ", AM_TAG.sub(" ", p["name"])).strip()
                    when = (me or {}).get("date") or ""
                    rec = h2h.setdefault(k, {"name": bare, "ev": {}, "last": "", "am": False})
                    if len(bare) > len(rec["name"]): rec["name"] = bare
                    if when >= rec["last"]: rec["last"], rec["am"] = when, am
                    e = rec["ev"].setdefault(eid, [0, 0, 0, 0, 0])   # rounds, her strokes, opp strokes, her better, opp better
                    e[0] += 1; e[1] += her; e[2] += o; e[3] += her < o; e[4] += o < her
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
