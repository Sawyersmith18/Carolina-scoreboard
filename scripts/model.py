"""Fit the hole-by-hole prediction model and write data/model.json.

The dashboard's Predictor runs this model in the browser. Three models share one
set of features, fitted on her individual hole-by-hole rounds:
  * expected strokes to par on a hole (weighted ridge regression)
  * chance of birdie or better on a hole (weighted ridge logistic regression)
  * chance of bogey or worse on a hole (same)
Recent golf counts more: each hole is weighted by 0.5 ** (age in years / HALF_LIFE).

It also stores:
  * a shrunken course effect (how much better or worse she scores at a course
    than the features predict) and her record on every hole she has played
  * a course library (pars, yards, location, turf) for the courses she has
    played with full cards, used to pre-fill the Predictor
  * a made-cut curve for pro events (chance of making the cut by 36-hole score)
  * a back-test: trained on everything before 2026, scored on her 2026 rounds

Weather terms join the model on their own once raw/weather.json covers enough
holes (scripts/weather.py fills it in the scheduled update). Standard library +
numpy only. Run: python3 scripts/model.py
"""
from common import SCHOOL, data_date, player_config
import csv, json, math, os, re
from collections import defaultdict
from datetime import date
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CFG = player_config().get("model", {})   # player.json "model": settings for a player whose golf looks different (see README, Prediction model)
HALF_LIFE = CFG.get("half_life", 2.0)     # years
RIDGE = CFG.get("ridge", 2.0)
COURSE_K = CFG.get("course_k", 54)        # holes of evidence before a course effect counts in full
YEAR_KEEP = CFG.get("year_keep", 1.0)     # share of its weight a round keeps for every calendar year back, on top of the half-life
ERA_KEEP = CFG.get("era_keep", 1.0)       # and for every era back: pro, then college and amateur, then junior and school golf
TAPER = YEAR_KEEP < 1 or ERA_KEEP < 1     # with these on, a course effect or a hole record from long ago fades out as well
ERA_RANK = {"Junior": 0, "Pro tours": 2}  # everything else (college, amateur, national team) sits between
ROLLING = CFG.get("rolling_backtest", False)   # refit before every 2026 event instead of once on 1 January
MIN_WEATHER_HOLES = 300
LINKS_RE = re.compile(r"Dundonald|Lytham|Portmarnock|Prince's|Hunstanton|County Down|Hillside|Panmure|Bandon|Conwy|St George|Royal Hague|Tralee|Troon|Carnoustie|St Andrews|Kingsbarns", re.I)
WARM_STATES = {"FL", "TX", "AZ", "LA", "MS", "AL", "GA", "SC", "HI", "NV"}
YARD_MEAN = {3: 160.0, 4: 380.0, 5: 500.0}


def rows(name):
    with open(os.path.join(ROOT, "data", name), newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def tier(e):
    c, t = e["category"], e["tour"]
    if c == "Mini tour" or "pre-qualifying" in e["event"].lower(): return "mini"   # Epson-feeder tours and LPGA pre-qualifying
    if c in ("LPGA", "Major") or "LPGA" in t: return "lpga"
    if c in ("LET", "Q-School"): return "let"
    if c == "College": return "college"
    if c in ("Team / National team", "International"): return "team"
    return "amateur"


def round_course(r, e):
    """The course of a round. Some scorecards name the tee set ("2026 ANNIKA WAPT Tees") instead: then the event's course."""
    c = (r or {}).get("course") or ""
    return c if c and not re.search(r"\bWAPT\b|\bANNIKA\b", c) else e["course"]


def turf(e, course):
    """Turf zone estimated from location. Not published anywhere, so this is a guess:
    links by course name; warm-season (Bermuda/paspalum) in hot climates; cool-season
    (bent/poa/rye/fescue) up north; a transition band between."""
    if LINKS_RE.search(course or "") or LINKS_RE.search(e["course"] or ""): return "links"
    try: lat = abs(float(e["lat"]))
    except ValueError: return "cool"
    if e["country"] == "United States":
        if e["state"] in WARM_STATES: return "warm"
        if lat < 37: return "transition"
        return "cool"
    if lat < 30: return "warm"
    if lat < 38: return "transition"
    return "cool"


def ckey(s):
    s = re.sub(r"\(.*?\)", "", s or "").lower()
    s = re.sub(r"golf (club|course)|country club|g&cc|gc|cc|golf|club|the ", " ", s)
    return re.sub(r"[^a-z]+", " ", s).strip()


FEATS_BASE = ["par4", "par5", "yd3", "yd4", "yd5", "lpga", "let", "amateur", "team", "links", "warm", "transition", "late"]
FEATS_WX = ["wind", "rain", "heat"]
FEATS_FIELD = ["fld", "fld_na"]
MIN_FIELD_HOLES = 200


def features(holes):
    """Which terms the hole model uses: weather and field averages wait for enough holes (or stay off, if player.json says so)."""
    n_wx = sum(1 for h in holes if h["wx"]); n_fld = sum(1 for h in holes if h.get("fld") is not None)
    base = FEATS_BASE
    if any(h["tier"] == "mini" for h in holes):   # a mini-tour player: that tour instead of the national team
        base = [f for f in FEATS_BASE if f != "team"] + ["mini"]
    return (base
            + (FEATS_WX if n_wx >= MIN_WEATHER_HOLES and CFG.get("weather", True) else [])
            + (FEATS_FIELD if n_fld >= MIN_FIELD_HOLES and CFG.get("field", True) else []))


def featurize(h, feats):
    p = h["par"]; y = h["yards"]
    if y: y = min(max(y, YARD_MEAN[p] - 75), YARD_MEAN[p] + 75)   # keep odd yardages from extrapolating
    v = {"par4": p == 4, "par5": p == 5, "yd_na": y is None,
         "yd3": (y - YARD_MEAN[3]) / 25 if (p == 3 and y) else 0, "yd4": (y - YARD_MEAN[4]) / 25 if (p == 4 and y) else 0,
         "yd5": (y - YARD_MEAN[5]) / 25 if (p == 5 and y) else 0,
         h["tier"]: True, h["turf"]: True, "late": h["rn"] >= 3,
         "fld": h.get("fld") or 0, "fld_na": h.get("fld") is None}
    if h.get("wx"):
        w = h["wx"]; v.update({"wind": (w["w"] - 15) / 10, "rain": w["r"] > 2, "heat": (w["t"] - 22) / 10})
    return [1.0] + [float(v.get(f, 0) or 0) for f in feats]


def ridge(X, y, w, lam=RIDGE):
    W = w[:, None]
    A = X.T @ (X * W) + lam * np.diag([0] + [1] * (X.shape[1] - 1))
    return np.linalg.solve(A, X.T @ (w * y))


def logit(X, y, w, lam=RIDGE, iters=30):
    b = np.zeros(X.shape[1]); P = lam * np.diag([0] + [1] * (X.shape[1] - 1))
    for _ in range(iters):
        p = 1 / (1 + np.exp(-(X @ b)))
        g = X.T @ (w * (y - p)) - P @ b
        H = X.T @ (X * (w * p * (1 - p))[:, None]) + P
        step = np.linalg.solve(H, g); b += step
        if np.abs(step).max() < 1e-7: break
    return b


def load():
    ev = {e["event_id"]: e for e in rows("events.csv")}
    rnd = {(r["event_id"], r["round"]): r for r in rows("rounds.csv")}
    try: wx = json.load(open(os.path.join(ROOT, "raw", "weather.json")))
    except (FileNotFoundError, ValueError): wx = {}
    fld = {}
    try:
        for r in rows("field_holes.csv"):
            fld[(r["event_id"], int(r["round"]), int(r["hole"]))] = (float(r["field_to_par"]), int(r["par"]), int(r["players"]))
    except FileNotFoundError:
        pass
    holes = []
    for h in rows("holes.csv"):
        if h["team_score"] == "Y": continue
        e = ev[h["event_id"]]
        if not CFG.get("school", True) and e["category"] in SCHOOL: continue
        r = rnd.get((h["event_id"], h["round"]), {})
        course = round_course(r, e)
        rn = int(h["round"]); w = (wx.get(h["event_id"]) or [])
        holes.append({"eid": h["event_id"], "rn": rn, "hole": int(h["hole"]), "par": int(h["par"]),
                      "yards": float(h["yards"]) if h["yards"] else None, "tp": int(h["to_par"]),
                      "date": r.get("date") or e["date"], "era": ERA_RANK.get(e["era"], 1), "tier": tier(e), "turf": turf(e, course),
                      "course": course, "ck": ckey(course), "wx": w[rn - 1] if len(w) >= rn else None,
                      "lat": e["lat"], "lon": e["lon"], "country": e["country"], "state": e["state"]})
        f = fld.get((h["event_id"], rn, int(h["hole"])))
        if f and f[1] == int(h["par"]): holes[-1]["fld"] = f[0]
    return ev, holes, fld


def weight(h, ref, era):
    """What one hole counts for on the date `ref`, when she had reached era number `era`."""
    w = age_w(h["date"], ref)
    if TAPER: w *= YEAR_KEEP ** max(0, ref.year - int(h["date"][:4])) * ERA_KEEP ** max(0, era - h["era"])
    return w


def weights(holes, ref):
    era = max(h["era"] for h in holes)
    return np.array([weight(h, ref, era) for h in holes])


def age_w(d, ref):
    y = (ref - date.fromisoformat(d)).days / 365.25
    return 0.5 ** (max(y, 0) / HALF_LIFE)


def fit(holes, feats, ref):
    X = np.array([featurize(h, feats) for h in holes]); w = weights(holes, ref)
    tp = np.array([h["tp"] for h in holes], float)
    b_tp = ridge(X, tp, w)
    b_bir = logit(X, (tp < 0).astype(float), w)
    b_bog = logit(X, (tp > 0).astype(float), w)
    resid = tp - X @ b_tp
    ce = defaultdict(lambda: [0.0, 0.0, 0])
    for h, r, wi in zip(holes, resid, w):
        c = ce[h["ck"]]; c[0] += wi * r; c[1] += wi; c[2] += 1
    course_eff = {k: round(s / (wsum + COURSE_K * (1 if TAPER else wsum / n)) , 4) for k, (s, wsum, n) in ce.items()}
    return {"tp": b_tp, "bir": b_bir, "bog": b_bog, "course": course_eff}


def predict_round(m, hs, feats):
    X = np.array([featurize(h, feats) for h in hs])
    return float((X @ m["tp"]).sum() + sum(m["course"].get(h["ck"], 0) for h in hs))


def backtest_batches(rounds, cut):
    """[(train on golf before this date, rounds to predict)]: once on `cut`, or before every event when ROLLING."""
    if not ROLLING: return [(cut, rounds)]
    start = {}
    for hs in rounds: start[hs[0]["eid"]] = min(start.get(hs[0]["eid"], "9"), hs[0]["date"])
    return [(date.fromisoformat(d), [hs for hs in rounds if hs[0]["eid"] == e]) for e, d in start.items()]


def main():
    ev, holes, fld = load()
    today = data_date()   # weights count back from her latest round, so reruns are identical
    n_wx = sum(1 for h in holes if h["wx"])
    n_fld = sum(1 for h in holes if h.get("fld") is not None)
    feats = features(holes)
    m = fit(holes, feats, today)

    # rounds (complete 18-hole cards)
    by_round = defaultdict(list)
    for h in holes: by_round[(h["eid"], h["rn"])].append(h)
    by_round = {k: sorted(v, key=lambda x: x["hole"]) for k, v in by_round.items() if len(v) == 18}

    # residual spread of round totals over the last three years
    res = [sum(x["tp"] for x in hs) - predict_round(m, hs, feats) for hs in by_round.values()
           if (today - date.fromisoformat(hs[0]["date"])).days < 3 * 365]
    sd_round = float(np.std(res)) if len(res) > 5 else 3.0

    # back-test: fit before 2026, score 2026 rounds
    cut = date(2026, 1, 1)
    train = [h for h in holes if date.fromisoformat(h["date"]) < cut]
    test = [hs for hs in by_round.values() if date.fromisoformat(hs[0]["date"]) >= cut]
    bt = None
    if train and test:
        act, pm, pb, pbir = [], [], [], []
        for c, batch in backtest_batches(test, cut):
            tr = [h for h in holes if date.fromisoformat(h["date"]) < c]
            mt = fit(tr, feats, c)
            wts = weights(tr, c)
            base_hole = {p: float(np.average([h["tp"] for h in tr if h["par"] == p], weights=[wi for h, wi in zip(tr, wts) if h["par"] == p])) for p in (3, 4, 5)}
            act += [sum(x["tp"] for x in hs) for hs in batch]
            pm += [predict_round(mt, hs, feats) for hs in batch]
            pb += [sum(base_hole[x["par"]] for x in hs) for hs in batch]
            pbir.append(1 / (1 + np.exp(-(np.array([featurize(x, feats) for hs in batch for x in hs]) @ mt["bir"]))))
        pbir = np.concatenate(pbir)
        mae = lambda a, b: float(np.mean(np.abs(np.array(a) - np.array(b))))
        yb = np.array([x["tp"] < 0 for hs in test for x in hs], float)
        bt = {"rounds": len(test), "mae_model": round(mae(act, pm), 2), "mae_baseline": round(mae(act, pb), 2),
              "mean_actual": round(float(np.mean(act)), 2), "mean_pred": round(float(np.mean(pm)), 2),
              "corr": round(float(np.corrcoef(act, pm)[0, 1]), 2) if len(test) > 2 else None,
              "birdie_rate_pred": round(float(pbir.mean()), 3), "birdie_rate_actual": round(float(yb.mean()), 3),
              "sd_pred": round(float(np.std(np.array(act) - np.array(pm))), 3)}
        if ROLLING: bt["rolling"] = True

    # hole history and course library
    hist = defaultdict(lambda: {"n": 0, "s": 0, "b": 0, "bo": 0, "r": 0.0, "par": 0})
    lib = {}
    era_now = max(h["era"] for h in holes)
    for (eid, rn), hs in sorted(by_round.items(), key=lambda kv: kv[1][0]["date"]):
        h0 = hs[0]; k = h0["ck"]
        for h in hs:
            r = hist[f"{k}|{h['hole']}"]; r["n"] += 1; r["s"] += h["tp"]; r["b"] += h["tp"] < 0; r["bo"] += h["tp"] > 0
            r["par"] = h["par"]
            r["r"] = round(r["r"] + h["tp"] - float(np.array(featurize(h, feats)) @ m["tp"]) - m["course"].get(k, 0), 4)
            if TAPER:   # the same record with each round's weight: what the prediction uses (the page shows the plain counts)
                wt = weight(h, today, era_now); z = r.setdefault("w", [0.0, 0.0, 0.0, 0.0])
                res = h["tp"] - float(np.array(featurize(h, feats)) @ m["tp"]) - m["course"].get(k, 0)
                r["w"] = [round(a + wt * b, 5) for a, b in zip(z, (1, res, h["tp"] < 0, h["tp"] > 0))]
        e = ev[eid]
        old = lib.get(k, {})
        yards = [int(h["yards"]) for h in hs] if all(h["yards"] for h in hs) else old.get("yards")
        lib[k] = {"name": h0["course"], "loc": e["location"], "lat": float(e["lat"]) if e["lat"] else None,
                  "lon": float(e["lon"]) if e["lon"] else None, "pars": [h["par"] for h in hs], "yards": yards,
                  "turf": h0["turf"], "rounds": old.get("rounds", 0) + 1, "last": h0["date"], "tier": h0["tier"]}

    # field difficulty of every hole at each course (averaged over stored events and rounds)
    fc = defaultdict(lambda: [0.0, 0, 0, 0])
    ck_of = {}
    for (eid, rn), hs in by_round.items(): ck_of[eid] = hs[0]["ck"]
    for e in ev.values():
        ck_of.setdefault(e["event_id"], ckey(e["course"]))
    for (eid, rn, hole), (ftp, par, n) in fld.items():
        k = f"{ck_of.get(eid, '')}|{hole}"
        c = fc[k]; c[0] += ftp; c[1] += 1; c[2] = par; c[3] += n
    field_course = {k: {"fa": round(v[0] / v[1], 3), "rounds": v[1], "par": v[2], "players": v[3]} for k, v in fc.items() if v[1]}

    # made-cut curve for pro events: logistic on 36-hole score to par
    rnd = defaultdict(dict)
    for r in rows("rounds.csv"):
        if r["to_par"] and r["team_score"] != "Y": rnd[r["event_id"]][int(r["round"])] = int(r["to_par"])
    cx, cy = [], []
    for e in ev.values():
        if e["era"] == "Pro tours" and e["made_cut"] in ("Y", "N") and "team" not in e["event"].lower() and 1 in rnd[e["event_id"]] and 2 in rnd[e["event_id"]]:
            cx.append(rnd[e["event_id"]][1] + rnd[e["event_id"]][2]); cy.append(e["made_cut"] == "Y")
    cutm = None
    if len(cx) >= 8:
        b = logit(np.column_stack([np.ones(len(cx)), np.array(cx, float) / 4]), np.array(cy, float), np.ones(len(cx)), lam=0.5)
        cutm = {"b0": round(float(b[0]), 4), "b1": round(float(b[1]) / 4, 4), "n": len(cx), "made": int(sum(cy))}

    out = {"built": today.isoformat(), "half_life_years": HALF_LIFE, **({"year_keep": YEAR_KEEP, "era_keep": ERA_KEEP} if TAPER else {}), "features": feats, "yard_mean": YARD_MEAN,
           "coef": {k: [round(float(x), 5) for x in m[k]] for k in ("tp", "bir", "bog")},
           "course_effect": {k: v for k, v in m["course"].items() if abs(v) > 0.003},
           "sd_round": round(sd_round, 3), "sd_pred": max(round(sd_round, 3), (bt or {}).get("sd_pred", 0)), "holes_used": len(holes), "rounds_used": len(by_round),
           "weather_holes": n_wx, "weather_active": "wind" in feats, "min_weather_holes": MIN_WEATHER_HOLES,
           "field_holes": n_fld, "field_active": "fld" in feats, **({"mini": True} if "mini" in feats else {}), **({"off": [k for k in ("weather", "field", "school") if not CFG.get(k, True)]} if CFG else {}), "min_field_holes": MIN_FIELD_HOLES, "field_course": field_course,
           "backtest": bt, "cut": cutm,
           "history": {k: v for k, v in hist.items()}, "courses": lib,
           "turf_by_event": {e["event_id"]: turf(e, e["course"]) for e in ev.values()}}
    with open(os.path.join(ROOT, "data", "model.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"model: {len(holes)} holes, {len(by_round)} rounds, {len(lib)} courses, sd {sd_round:.2f}, weather holes {n_wx}; backtest {bt}; cut {cutm}")


if __name__ == "__main__":
    main()
