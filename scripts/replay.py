"""Win-probability replay, "one shot better" and margins, from the stored fields (raw/field/*.json.gz).

For every event where the whole field's scores are stored:

  replay   her chance to win, finish top 10 and make the cut, after every hole (when every player's
           hole-by-hole card is stored) or after every round. Scoreboard-only model: everyone is treated as
           equally good from that point on, so the line shows how the scoreboard itself moved. Each player's
           remaining holes are a normal spread (variance per hole taken from that event's own scores), and
           the chance of finishing ahead of everyone is summed over her possible totals. Players are compared
           after the same number of holes. The last point is what actually happened.
  margins  strokes inside or outside the cut line, the top-10 total and the winning total.
  onebetter  places gained with one, two and three fewer strokes, cuts she would have made, and (where the
           Rolex Rankings points table for the event is stored) the world-ranking points it was worth.

Writes data/replay.json. Run after field_stats.py (field_stats.py calls it).
"""
import csv, glob, gzip, json, math, os, statistics as st
from collections import Counter, defaultdict
from datetime import date
from common import ROOT, RAW, log
from field_stats import is_her

SQ2 = math.sqrt(2)
GRID = [i / 5 for i in range(-20, 21)]                      # her total: mean +/- 4 sd in 41 steps
GW = [math.exp(-z * z / 2) for z in GRID]; _s = sum(GW); GW = [w / _s for w in GW]


def Phi(z):
    return 0.5 * (1 + math.erf(z / SQ2))


def chances(me, others, sd, n_top=10):
    """P(she has the lowest total), P(at most n_top-1 players beat her). others: {score: count}."""
    if sd <= 1e-9:
        better = sum(n for s, n in others.items() if s < me - 1e-9)
        tied = sum(n for s, n in others.items() if abs(s - me) <= 1e-9)
        return (1.0 / (tied + 1) if better == 0 else 0.0), (1.0 if better <= n_top - 1 else 0.0)
    pw = pt = 0.0
    for z, w in zip(GRID, GW):
        x = me + z * sd
        logp = 0.0; m = v = 0.0
        for s, n in others.items():
            q = Phi((x - s) / sd)   # P(this player's final total is lower than x)
            logp += n * math.log(max(1 - q, 1e-300)); m += n * q; v += n * q * (1 - q)
        pw += w * math.exp(logp)
        pt += w * (Phi((n_top - 0.5 - m) / math.sqrt(v)) if v > 1e-9 else (1.0 if m <= n_top - 0.5 else 0.0))
    return pw, pt


def load_points():
    """Rolex Rankings points by finishing position for her events (Carolina's dashboard only)."""
    p = os.path.join(RAW, "rolex_events.json")
    if not os.path.exists(p): return []
    js = json.load(open(p, encoding="utf-8"))
    out = []
    for e in js.get("events", {}).values():
        if e.get("start") and e.get("points"):
            tab = {}
            for sp, _, pts in e["points"]:
                if sp: tab[int(sp)] = pts
            out.append((e["start"], e.get("tour", ""), tab))
    return out


def main():
    meta = {r["event_id"]: r for r in csv.DictReader(open(os.path.join(ROOT, "data", "events.csv"), encoding="utf-8"))}
    pts_tables = load_points()
    out = []
    for f in sorted(glob.glob(os.path.join(RAW, "field", "*.json.gz"))):
        with gzip.open(f, "rt", encoding="utf-8") as g: js = json.load(g)
        eid = js["event_id"]; m = meta.get(eid)
        if not m: continue
        ps = [p for p in js["players"] if p.get("rounds")]
        me = next((p for p in ps if is_her(p)), None)
        if not me or len(ps) < 8: continue
        def sc(p, rn):
            r = p["rounds"].get(rn); s = r and r.get("score")
            return s if s and 45 <= s <= 130 else None
        rounds = sorted({rn for p in ps for rn in p["rounds"]}, key=int)
        nplayed = Counter(sum(1 for rn in rounds if sc(p, rn)) for p in ps)
        nfull = max(k for k in nplayed)
        if nfull < 1: continue
        R = rounds[:nfull]
        full = [p for p in ps if all(sc(p, rn) for rn in R)]
        # cut: a sizeable group stopped after the same number of rounds
        cut_after = None
        short = [(k, n) for k, n in nplayed.items() if 0 < k < nfull and n >= max(3, 0.12 * len(ps))]
        if short: cut_after = max(short, key=lambda kn: kn[1])[0]
        tot = lambda p, k: sum(sc(p, rn) for rn in R[:k]) if all(sc(p, rn) for rn in R[:k]) else None
        # a cut marked only in the positions (e.g. stroke-play qualifying where everyone played the same rounds)
        mc = lambda p: str(p.get("pos") or "").strip().upper() in ("MC", "CUT", "DNQ", "FTQ")
        if not cut_after and sum(1 for p in full if mc(p)) >= max(3, 0.12 * len(full)) and any(not mc(p) for p in full):
            cut_after = nfull
            full = [p for p in full if not mc(p)]
        her_full = me in full
        rec = {"e": eid, "ev": m["event"], "d": m["date"], "season": m["season"], "era": m["era"], "tour": m["tour"],
               "pos": m["position"], "n": len(ps), "rounds": nfull}
        # ---------------- margins ----------------
        mg = {}
        if cut_after:
            made = [p for p in full] if cut_after == nfull else [p for p in ps if tot(p, nfull) is not None]
            line = max(tot(p, cut_after) for p in made)
            mine = tot(me, cut_after)
            if mine is not None: mg["cut"] = line - mine          # >= 0 made it with that many to spare
            rec["cut_after"] = cut_after; rec["made"] = len(made)
        match_play = bool((m.get("match_record") or "").strip())   # stroke-play qualifying for a match-play event
        if match_play: rec["mp"] = 1
        if her_full and not match_play:
            hers = tot(me, nfull)
            others = sorted(tot(p, nfull) for p in full if p is not me)
            if len(others) >= 10: mg["top10"] = others[8] - hers   # 9th-best of the others = the 10th-place total; >= 0 inside the top 10
            if others: mg["win"] = others[0] - hers               # > 0 won by; 0 tied; < 0 behind
            # ---------------- one shot better ----------------
            now = 1 + sum(1 for t in others if t < hers)
            ob = {"now": now, "gain": [now - (1 + sum(1 for t in others if t < hers - k)) for k in (1, 2, 3)]}
            tab = None
            if pts_tables and m["tour"] in ("LPGA", "LET"):
                for st_, tr, t in pts_tables:
                    if abs((date.fromisoformat(st_[:10]) - date.fromisoformat(m["date"])).days) <= 4: tab = t; break
            if tab:
                pnow = tab.get(now, 0)
                ob["pts"] = [round(tab.get(now - gn, pnow) - pnow, 2) for gn in ob["gain"]]
            rec["ob"] = ob
        elif cut_after and "cut" in mg and not her_full:
            rec["ob"] = {"now": None, "cut_shots": -mg["cut"]}
        rec["mg"] = mg
        # ---------------- replay ----------------
        allr = [sc(p, rn) for p in ps for rn in R if sc(p, rn)]
        var_r = st.pvariance(allr) if len(allr) > 5 else 9.0
        per_round_var = []
        for rn in R:
            xs = [sc(p, rn) for p in ps if sc(p, rn)]
            if len(xs) > 5: per_round_var.append(st.pvariance(xs))
        v = 0.75 * (st.fmean(per_round_var) if per_round_var else var_r) / 18   # luck per hole (some of the spread is skill)
        total_holes = 18 * nfull
        pts = []
        prev = {id(p): 0 for p in ps}
        for i, rn in enumerate(R):
            if not sc(me, rn): break
            active = [p for p in ps if sc(p, rn)]
            def card(p):   # a usable hole-by-hole card: 18 holes that add up to the round score
                hs = p["rounds"][rn].get("holes") or []
                return hs if len(hs) == 18 and all(isinstance(x, int) and x > 0 for x in hs) and sum(hs) == sc(p, rn) else None
            have_holes = [p for p in active if card(p)]
            hole_mode = len(have_holes) >= 0.8 * len(active) and card(me) is not None
            steps = range(1, 19) if hole_mode else [18]
            for h in steps:
                cur = {}
                for p in active:
                    hs = card(p) if hole_mode else None
                    part = sum(hs[:h]) if hs else sc(p, rn) * h / 18
                    cur[id(p)] = prev[id(p)] + part
                done = 18 * i + h
                me_s = cur[id(me)]
                grp = Counter(round(s * 2) / 2 for k, s in cur.items() if k != id(me))
                sd = math.sqrt(max(total_holes - done, 0) * v)
                pw, pt = chances(me_s, grp, sd)
                pc = None
                if cut_after and i < cut_after:
                    sdc = math.sqrt(max(18 * cut_after - done, 0) * v)
                    _, pc = chances(me_s, grp, sdc, n_top=rec["made"])
                pos = 1 + sum(1 for k, s in cur.items() if k != id(me) and s < me_s - 1e-9)
                pts.append([i + 1, h, round(100 * pw, 1), round(100 * pt, 1), None if pc is None else round(100 * pc, 1), pos])
            for p in active: prev[id(p)] += sc(p, rn)
        # the final point is the real outcome
        if pts:
            last = pts[-1]
            pn = m["pos_num"]
            if her_full and not match_play:
                last[2] = 100.0 if m["win"] in ("1", "True", "true", "Y") or (pn == "1") else 0.0
                if pn and pn.isdigit(): last[3] = 100.0 if int(pn) <= 10 else 0.0
            if cut_after and i + 1 >= cut_after:
                for q in pts:
                    if q[0] == cut_after and q[1] == 18: q[4] = 100.0 if her_full else 0.0
        rec["rp"] = pts
        out.append(rec)
    out.sort(key=lambda r: r["d"])
    with open(os.path.join(ROOT, "data", "replay.json"), "w", encoding="utf-8") as f:
        json.dump({"built": date.today().isoformat(), "events": out}, f, ensure_ascii=False, separators=(",", ":"))
    log(f"replay: {len(out)} events, {sum(len(r['rp']) for r in out)} checkpoints")


if __name__ == "__main__":
    main()
