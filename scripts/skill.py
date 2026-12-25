"""Form-tracking skill ratings with uncertainty, and the field-wide prediction model -> data/skill.json

The method follows what Data Golf publishes about its own model (datagolf.com/blog): put every score on
one scale by taking out how hard each round played, then track each player's level through time rather
than averaging it, and give every player her own round-to-round spread.

1. Adjusted strokes gained. A round's difficulty is estimated from everyone who played it, with each
   player's level at that time taken out (iterated with step 2), so a strong field and a weak field land
   on one scale. 0 = the average player in an LPGA field; +1 = a stroke a round better than her.
   College and amateur fields connect to pro fields only through players who play both, so their scale
   is pulled into line using how those players do in their first round after switching.
2. Skill with uncertainty: a Kalman filter per player. A player's level drifts a little with every round
   she plays and with every day that passes, and each round is a noisy reading of it. The drift rates are
   fitted by how well every round was predicted before it was played. Two extra readings: each LPGA
   player's season strokes gained (from every LPGA round she played, not only the ones stored here), and
   for "now" her Rolex Ranking.
3. The field model, fitted on every stored round:
   a. how hard a round plays for the average LPGA player: course card, tour, turf, weather, round
      (ridge regression, checked by leaving each event out in turn);
   b. what moves a player off her tracked level on the day: recent form, rest, experience, how sure the
      level is, wind, driving distance against course length (ridge and gradient boosting, both tested
      on later seasons; used only if they beat the tracked level alone in every test season);
   c. her own adjustments on top (tour, turf, length, weather, course history), each shrunk hard.
4. Back-tests: the old ratings and the new ones both predict every round and every pro event before it
   was played, then are scored on what happened.

Standard library + numpy (+ scikit-learn for the gradient-boosting check). Run after ratings.py and model.py.
"""
import csv, glob, gzip, json, math, os, random
from collections import defaultdict
from datetime import date, datetime, timezone
import numpy as np
from common import ROOT, RAW, HER_NAME, SHARED, log, data_date, data_rows, field_files, shared_raw
import ratings as RTG
import model as MDL

QR_GRID = [0.0, 0.004, 0.012, 0.025]               # skill variance added per round played
QD_GRID = [0.0, 0.0005, 0.001, 0.0015, 0.0025]     # skill variance added per day
P0_SCALE = 0.6         # newcomers' starting uncertainty, as a share of the spread seen in first rounds (validated 2024-26)
CLIP = 2.0             # a blow-up round moves a level by at most 2 standard deviations' worth
R_SHRINK = 40          # rounds before a player's own spread counts in full
TAU_PERSONAL = 0.35    # prior sd of each of her personal adjustments (strokes per unit)
TAU_COURSE = 0.6       # prior sd of a course-history effect
TIERS = ["lpga", "let", "college", "amateur", "team"] + (["mini"] if SHARED else [])   # mini tours: only where a player has them (the joint fit)
PRO = ("lpga", "let")
BLEND = 0.5            # her score to par: half the field engine, half her hole-by-hole model (best in the 2025-26 back-tests)


def rows(name):
    p = os.path.join(ROOT, "data", name)
    return list(csv.DictReader(open(p, encoding="utf-8"))) if os.path.exists(p) else []


# ---------------------------------------------------------------- data
def two_course_shift(js):
    """Events played over two courses the same day (LET Final Qualifier): what to add to a score so that everyone is on her course."""
    by = defaultdict(list); hers = {}
    for p in js["players"]:
        for rn, r in p["rounds"].items():
            if not r.get("c") or (r.get("score") or 0) < 50: continue
            by[(int(rn), r["c"])].append(r["score"])
            if RTG.key(p.get("name")) == "HER": hers[int(rn)] = r["c"]
    mean = {k: sum(v) / len(v) for k, v in by.items()}
    return {(rn, c): mean[(rn, hers[rn])] - m for (rn, c), m in mean.items() if rn in hers}


def load():
    ev = {e["event_id"]: e for e in data_rows("events.csv")}
    rnd = {(r["event_id"], int(r["round"])): r for r in data_rows("rounds.csv")}
    fpar = {(r["event_id"], int(r["round"])): int(float(r["field_par"])) for r in data_rows("field_rounds.csv") if r.get("field_par")}
    wx = {}
    for folder in ([os.path.join(SHARED, "raw")] if SHARED else []) + [RAW]:
        try: wx.update(json.load(open(os.path.join(folder, "weather.json"), encoding="utf-8")))
        except (FileNotFoundError, ValueError): pass
    card = defaultdict(list)
    for h in data_rows("holes.csv"):
        if h["team_score"] != "Y": card[(h["event_id"], int(h["round"]))].append(h)
    obs, names, er_meta = [], {}, {}
    for f in field_files(model=True):
        with gzip.open(f, "rt", encoding="utf-8") as g: js = json.load(g)
        eid = js["event_id"]; e = ev.get(eid)
        if not e or not e.get("date"): continue
        d0 = date.fromisoformat(e["date"])
        cnt = defaultdict(int)
        for p in js["players"]:
            for rn, r in p["rounds"].items():
                if 50 <= (r.get("score") or 0): cnt[int(rn)] += 1
        shift = two_course_shift(js)
        seen = set()
        for p in js["players"]:
            k = RTG.key(p.get("name"))
            if not k: continue
            if len(p.get("name", "")) > len(names.get(k, "")): names[k] = " ".join(p["name"].split())
            for rn_, r in p["rounds"].items():
                rn, s = int(rn_), r.get("score") or 0
                if not (50 <= s and cnt[rn] >= 10) or (k, rn) in seen: continue
                seen.add((k, rn))
                her = rnd.get((eid, rn))
                day = date.fromisoformat(her["date"]) if her and her.get("date") else date.fromordinal(d0.toordinal() + rn - 1)
                obs.append({"k": k, "eid": eid, "rn": rn, "s": s + shift.get((rn, r.get("c")), 0), "day": day.toordinal()})
        for rn in cnt:
            if (eid, rn) in er_meta: continue
            her = rnd.get((eid, rn))
            par = fpar.get((eid, rn)) or js.get("par") or (int(her["par"]) if her and her.get("par") else None)
            hs = card.get((eid, rn), [])
            yards = sum(int(h["yards"]) for h in hs) if len(hs) == 18 and all(h["yards"] for h in hs) else None
            w = (wx.get(eid) or [])
            course = MDL.round_course(her, e)
            er_meta[(eid, rn)] = {"par": int(par) if par else None, "yards": yards, "tier": MDL.tier(e), "turf": MDL.turf(e, course),
                                  "wx": w[rn - 1] if len(w) >= rn else None, "rn": rn, "ck": MDL.ckey(course), "date": e["date"]}
    names["HER"] = HER_NAME
    obs.sort(key=lambda o: (o["day"], o["rn"]))
    return ev, obs, names, er_meta


def season_stats():
    """LPGA season strokes gained and driving distance for every LPGA player, by season."""
    out = {}
    for f in sorted(glob.glob(os.path.join(shared_raw("lpga_stats"), "*.json"))):
        js = json.load(open(f, encoding="utf-8"))
        T = js.get("tables", {})
        rounds = {RTG.key(n): (v.get("approach_the_green_rounds_played") or 0) for n, v in (T.get("gir") or {}).get("rows", [])}
        dd = {RTG.key(n): v.get("drive_distance_average") for n, v in (T.get("drive") or {}).get("rows", [])}
        sg = {}
        for n, v in (T.get("sg") or {}).get("rows", []):
            k = RTG.key(n)
            if k and v.get("strokes_gained_average") is not None: sg[k] = (float(v["strokes_gained_average"]), rounds.get(k) or 40, n)
        fetched = js.get("fetched") or f"{js['season']}-12-31"
        out[int(js["season"])] = {"sg": sg, "dd": {k: x for k, x in dd.items() if x}, "day": min(date(int(js["season"]), 12, 31), date.fromisoformat(fetched)).toordinal()}
    return out


# ---------------------------------------------------------------- Kalman filter
def kalman(seq, qr, qd, R, m0, P0, smooth=False, clip=None):
    """seq: [(day, y, R_override_or_None)] in order. Returns per step (mu_prior, P_prior, mu_post, P_post),
    the log-likelihood of the real rounds, and the smoothed track when asked.
    clip: a blow-up round moves the level by at most `clip` standard deviations' worth."""
    x, P, last, out, ll = m0, P0, None, [], 0.0
    for day, y, Ro in seq:
        if last is not None: P += (qr if Ro is None else 0.0) + qd * max(0, day - last)
        mp, Pp = x, P
        Rt = R if Ro is None else Ro
        S = Pp + Rt
        if Ro is None: ll += -0.5 * (math.log(2 * math.pi * S) + (y - mp) ** 2 / S)
        K = Pp / S
        e = y - mp
        if clip and Ro is None: e = max(-clip * math.sqrt(S), min(clip * math.sqrt(S), e))
        x, P = mp + K * e, (1 - K) * Pp
        out.append((mp, Pp, x, P)); last = day
    if not smooth or not out: return out, ll, None
    n = len(seq); xs, Ps = [0.0] * n, [0.0] * n
    xs[-1], Ps[-1] = out[-1][2], out[-1][3]
    for t in range(n - 2, -1, -1):
        Ppn = out[t + 1][1]
        C = out[t][3] / Ppn if Ppn > 0 else 0.0
        xs[t] = out[t][2] + C * (xs[t + 1] - out[t + 1][0])
        Ps[t] = out[t][3] + C * C * (Ps[t + 1] - Ppn)
    return out, ll, (xs, Ps)


class Skill:
    """Adjusted scores + per-player Kalman tracks, fitted together."""

    def __init__(self, obs, er_meta, stats=None):
        self.obs, self.meta, self.stats = obs, er_meta, stats or {}
        self.by_p, self.by_er = defaultdict(list), defaultdict(list)
        for i, o in enumerate(obs):
            self.by_p[o["k"]].append(i); self.by_er[(o["eid"], o["rn"])].append(i)
        self.p0s, self.clip, self.link = P0_SCALE, CLIP, None
        self.qr, self.qd, self.R, self.Ri, self.delta, self.switch = 0.004, 0.0015, 7.0, {}, 0.0, {}

    def am(self, i):
        o = self.obs[i]
        return self.meta[(o["eid"], o["rn"])]["tier"] not in PRO

    def first_tier(self, k):
        o = self.obs[self.by_p[k][0]]
        return self.meta[(o["eid"], o["rn"])]["tier"]

    def fit(self, iters=6):
        obs = self.obs
        a = defaultdict(float); d = {}
        for _ in range(15):      # start: static levels (alternating least squares, light shrinkage)
            for er, ix in self.by_er.items(): d[er] = sum(obs[i]["s"] + a[obs[i]["k"]] for i in ix) / len(ix)
            for k, ix in self.by_p.items(): a[k] = sum(d[(obs[i]["eid"], obs[i]["rn"])] - obs[i]["s"] for i in ix) / (len(ix) + 3)
        self.d = d
        for it in range(iters + 2):
            if it == iters: self._link_stats()            # season strokes gained join once the scale has settled
            self._center(); self._priors()
            if it in (0, iters - 1, iters + 1): self._grid()
            self._run(smooth=True)
            self._player_R()
            num, den = defaultdict(float), defaultdict(float)
            for i, o in enumerate(obs):   # each round's difficulty, with every player's level at the time taken out
                er = (o["eid"], o["rn"]); w = 1.0 / (self.Ri.get(o["k"], self.R) + self.Ps[i])
                num[er] += w * (o["s"] + self.xs[i]); den[er] += w
            self.d = {er: num[er] / den[er] for er in num}
            g = self._switch_gap(); self.delta += g
            self.d = {er: v - (g if self.meta[er]["tier"] not in PRO else 0.0) for er, v in self.d.items()}
        self._center(); self._priors(); self.ll = self._run(smooth=True)
        return self

    def _center(self):
        y = [self.d[(o["eid"], o["rn"])] - o["s"] for o in self.obs]
        lp = [v for v, o in zip(y, self.obs) if self.meta[(o["eid"], o["rn"])]["tier"] == "lpga"]
        c = -(sum(lp) / len(lp)) if lp else -(sum(y) / len(y))
        self.d = {er: v + c for er, v in self.d.items()}
        self.y = [v + c for v in y]

    def _switch_gap(self):
        """How far the amateur scale sits from the pro one: the first round after a switch against the level
        carried over, pooled both ways (amateur to pro, and back)."""
        num = den = 0.0
        self.switch = {}
        for direction in ("am->pro", "pro->am"):
            r = []
            for k, ix in self.by_p.items():
                prev = None
                for i in ix:
                    g = "am" if self.am(i) else "pro"
                    if prev and prev != g and f"{prev}->{g}" == direction: r.append(self.y[i] - self.mp[i])
                    prev = g
            if len(r) >= 5:
                m = sum(r) / len(r); se2 = (sum((x - m) ** 2 for x in r) / (len(r) - 1)) / len(r)
                num += (-m if direction == "am->pro" else m) / se2; den += 1 / se2
                self.switch[direction] = [len(r), round(m, 3), round(math.sqrt(se2), 3)]
        return 0.7 * num / den if den else 0.0

    def _priors(self):
        """Where a newcomer starts, by the type of event she first appears in."""
        first = defaultdict(list)
        for k, ix in self.by_p.items(): first[self.first_tier(k)].append(self.y[ix[0]])
        allf = [v for vs in first.values() for v in vs]
        g_m = sum(allf) / len(allf)
        self.prior = {}
        for t in TIERS:
            vs = first.get(t, []); n = len(vs)
            m = (sum(vs) + 20 * g_m) / (n + 20) if n else g_m
            v = (sum((x - m) ** 2 for x in vs) / n) if n > 5 else float(np.var(allf))
            self.prior[t] = (m, max(0.3, (v - self.R) * self.p0s))

    def _seq(self, k):
        s = [(self.obs[i]["day"], self.y[i], None, i) for i in self.by_p[k]]
        if self.link:
            a, b, v = self.link
            for season, st in self.stats.items():
                x = st["sg"].get(k)
                if x: s.append((st["day"], a + b * x[0], v + self.R / max(10, x[1]) * 1.5, None))
            s.sort(key=lambda z: (z[0], z[3] is None))
        return s

    def _run(self, smooth=False, qr=None, qd=None):
        qr = self.qr if qr is None else qr; qd = self.qd if qd is None else qd
        n = len(self.obs)
        self.mp, self.Pp, self.xf, self.Pf, self.xs, self.Ps = ([0.0] * n for _ in range(6))
        self.track = {}
        ll = 0.0
        for k, ix in self.by_p.items():
            m0, P0 = self.prior[self.first_tier(k)]
            seq = self._seq(k)
            out, l, sm = kalman([(d, y, Ro) for d, y, Ro, _ in seq], qr, qd, self.Ri.get(k, self.R), m0, P0, smooth, self.clip)
            ll += l
            tr = []
            for j, (d, y, Ro, i) in enumerate(seq):
                tr.append((d, out[j][2], out[j][3], i))
                if i is None: continue
                self.mp[i], self.Pp[i], self.xf[i], self.Pf[i] = out[j]
                if sm: self.xs[i], self.Ps[i] = sm[0][j], sm[1][j]
            self.track[k] = tr
        return ll

    def _grid(self):
        best = None
        for qr in QR_GRID:
            for qd in QD_GRID:
                ll = self._run(qr=qr, qd=qd)
                if best is None or ll > best[0]: best = (ll, qr, qd)
        self.ll, self.qr, self.qd = best

    def _player_R(self):
        """Pooled round-to-round spread, then each player's own, shrunk towards it."""
        e = [(self.y[i] - self.mp[i]) ** 2 - self.Pp[i] for i in range(len(self.obs))]
        self.R = max(3.0, sum(e) / len(e))
        self.Ri = {k: min(2.5 * self.R, max(0.45 * self.R, (sum(e[i] for i in ix) + R_SHRINK * self.R) / (len(ix) + R_SHRINK)))
                   for k, ix in self.by_p.items()}

    def _link_stats(self):
        """Map LPGA season strokes gained onto this scale: players' tracked level mid-season against it."""
        if not self.stats: return
        self._run(smooth=True)
        xs, ys, ws = [], [], []
        for season, st in self.stats.items():
            mid = date(season, 7, 1).toordinal()
            for k, (sg, n, _) in st["sg"].items():
                ix = [i for i in self.by_p.get(k, []) if abs(self.obs[i]["day"] - mid) < 150]
                if len(ix) < 6: continue
                i = min(ix, key=lambda i: abs(self.obs[i]["day"] - mid))
                xs.append(sg); ys.append(self.xs[i]); ws.append(self.Ps[i])
        if len(xs) < 20: return
        b, a = np.polyfit(xs, ys, 1)
        res = np.array(ys) - (a + b * np.array(xs))
        v = max(0.1, float(np.var(res) - np.mean(ws)))
        self.link = (float(a), float(b), v)
        self.link_n = len(xs)

    def state_at(self, k, day):
        """Level and its uncertainty for player k going into `day`, from readings before that day only."""
        tr = self.track.get(k)
        if not tr:
            m0, P0 = self.prior["lpga"]
            for season in sorted(self.stats, reverse=True):     # an LPGA player with no stored rounds
                x = self.stats[season]["sg"].get(k)
                if x and self.link and self.stats[season]["day"] < day:
                    a, b, v = self.link
                    return a + b * x[0], v + self.R / max(10, x[1]) * 1.5 + self.qd * (day - self.stats[season]["day"]), 0, None
            return m0, P0, 0, None
        prev = [t for t in tr if t[0] < day]
        n = sum(1 for t in prev if t[3] is not None)
        if not prev:
            m0, P0 = self.prior[self.first_tier(k)]
            return m0, P0, 0, None
        d, x, P, _ = prev[-1]
        return x, P + self.qd * (day - d), n, d


# ---------------------------------------------------------------- the field model
D_FEATS = ["let", "college", "amateur", "team", "par", "yd", "yd_na", "warm", "transition", "links", "wind", "rain", "heat", "wx_na", "late"] + (["mini"] if SHARED else [])


def wxv(w):
    if not w: return {"wx_na": 1}
    return {"wind": (w["w"] - 15) / 10, "rain": float((w.get("r") or 0) > 2), "heat": (w["t"] - 22) / 10}


def dfeat(m):
    v = {m["tier"]: 1, m["turf"]: 1, "late": float(m["rn"] >= 3), "par": (m["par"] or 72) - 72}
    if m.get("yards"): v["yd"] = max(-6, min(6, (m["yards"] - 6500) / 100))
    else: v["yd_na"] = 1
    v.update(wxv(m.get("wx")))
    return [1.0] + [float(v.get(f, 0)) for f in D_FEATS]


def ridge(X, y, lam, w=None):
    w = np.ones(len(y)) if w is None else w
    A = X.T @ (X * w[:, None]) + lam * np.diag([0] + [1] * (X.shape[1] - 1))
    return np.linalg.solve(A, X.T @ (w * y))


def difficulty_model(sk, before=None):
    """How hard a round plays for the average LPGA player, to par, from what is known beforehand."""
    ers = [er for er in sk.by_er if sk.meta[er]["par"] and (before is None or date.fromisoformat(sk.meta[er]["date"]).toordinal() < before)]
    X = np.array([dfeat(sk.meta[er]) for er in ers]); t = np.array([sk.d[er] - sk.meta[er]["par"] for er in ers])
    w = np.array([min(1.0, len(sk.by_er[er]) / 60) for er in ers])
    b = ridge(X, t, 2.0, w)
    if before is not None: return b
    eids = sorted({er[0] for er in ers}); err, err0 = [], []
    for e in eids:      # leave each event out in turn
        tr = np.array([er[0] != e for er in ers])
        bb = ridge(X[tr], t[tr], 2.0, w[tr])
        base = {}
        for tier in TIERS:
            msk = tr & np.array([sk.meta[er]["tier"] == tier for er in ers])
            base[tier] = float(t[msk].mean()) if msk.any() else float(t[tr].mean())
        for j in np.where(~tr)[0]:
            err.append(t[j] - X[j] @ bb); err0.append(t[j] - base[sk.meta[ers[j]]["tier"]])
    rmse = lambda a_: float(np.sqrt(np.mean(np.square(a_))))
    return {"feats": D_FEATS, "coef": [round(float(x), 4) for x in b], "n": len(ers), "events": len(eids),
            "cv_rmse": round(rmse(err), 2), "cv_rmse_tier_avg": round(rmse(err0), 2), "sd": round(rmse(err), 3)}


P_FEATS = ["mu", "unc", "exp", "form", "rest", "rust", "home", "wind", "mu_wind", "dd_len", "late", "let", "college", "amateur", "team"]


def dd_z(stats, k, season):
    for s in (season - 1, season, season + 1):
        x = (stats.get(s) or {}).get("dd", {}).get(k)
        if x: return (x - 255) / 10
    return None


def pfeat_rows(sk):
    """One row per round: what was known about the player before the event started."""
    X, tgt, info = [], [], []
    for k, ix in sk.by_p.items():
        ftier = sk.first_tier(k)
        hist, ev_res, last_day, cur_e, start = [], [], None, None, None
        for i in ix:
            o = sk.obs[i]
            if o["eid"] != cur_e:
                hist.extend(ev_res); ev_res = []
                cur_e = o["eid"]
                mu, P, n_before, _ = sk.state_at(k, o["day"])
                start = (mu, P, n_before, o["day"], last_day)
            mu, P, n_before, d0, prev = start
            m = sk.meta[(o["eid"], o["rn"])]
            form = [r for _, r in hist[-4:]]
            rest = (d0 - prev) if prev else 400
            w = wxv(m.get("wx"))
            dz = dd_z(sk.stats, k, int(m["date"][:4]))
            yl = ((m["yards"] - 6500) / 100) if m.get("yards") else None
            v = {"mu": mu, "unc": math.sqrt(P), "exp": math.log1p(n_before), "form": (sum(form) / len(form)) if form else 0.0,
                 "rest": min(rest, 400) / 100, "rust": float(rest > 120), "home": float(m["tier"] == ftier),
                 "wind": w.get("wind", 0.0), "mu_wind": mu * w.get("wind", 0.0), "dd_len": (dz * yl) if (dz is not None and yl is not None) else 0.0,
                 "late": float(o["rn"] >= 3), m["tier"]: 1.0}
            X.append([float(v.get(f, 0)) for f in P_FEATS]); tgt.append(sk.y[i] - mu); info.append((i, k, o["day"]))
            ev_res.append((o["day"], sk.y[i] - sk.mp[i])); last_day = o["day"]
    return np.array(X), np.array(tgt), info


def field_models(X, t, info, cut_day, end_day):
    """Ridge and gradient boosting on what moves a player off her tracked level; trained before cut_day,
    scored on the season after."""
    day = np.array([d for _, _, d in info])
    tr, te = day < cut_day, (day >= cut_day) & (day < end_day)
    mu_, sd_ = X[tr].mean(0), X[tr].std(0) + 1e-9
    Z = lambda A: np.column_stack([np.ones(len(A)), (A - mu_) / sd_])
    b = ridge(Z(X[tr]), t[tr], 50.0)
    rmse = lambda a_: float(np.sqrt(np.mean(np.square(a_))))
    res = {"kalman": round(rmse(t[te]), 4), "ridge": round(rmse(t[te] - Z(X[te]) @ b), 4), "n_train": int(tr.sum()), "n_test": int(te.sum()), "gbm": None}
    try:
        from sklearn.ensemble import HistGradientBoostingRegressor
        g = HistGradientBoostingRegressor(max_iter=250, learning_rate=0.04, max_leaf_nodes=15, min_samples_leaf=80, l2_regularization=1.0, random_state=0)
        g.fit(X[tr], t[tr]); res["gbm"] = round(rmse(t[te] - g.predict(X[te])), 4)
    except Exception as ex:   # noqa: BLE001  (scikit-learn missing: ridge only)
        res["gbm_note"] = str(ex)[:80]
    return res


# ---------------------------------------------------------------- back-tests
def static_pred(sk, k, day, half_life=2.0, K=6.0):
    """The old ratings' way: a weighted average of every earlier round, recent ones counting more."""
    ix = [i for i in sk.by_p.get(k, []) if sk.obs[i]["day"] < day]
    m0, _ = sk.prior[sk.first_tier(k)] if k in sk.by_p else sk.prior["lpga"]
    sw = sr = 0.0
    for i in ix:
        w = 0.5 ** ((day - sk.obs[i]["day"]) / 365.25 / half_life); sw += w; sr += w * sk.y[i]
    return (sr + K * m0) / (sw + K)


def backtest(sk, X, info, season):
    """Before every event of `season`: each player's adjusted score from earlier rounds only."""
    cut = date(season, 1, 1).toordinal(); end = date(season + 1, 1, 1).toordinal()
    pr_k, pr_s, act, her, ers, sds = [], [], [], [], [], []
    start_of = {}
    for (i, k, d), x in zip(info, X):
        if not (cut <= d < end): continue
        o = sk.obs[i]
        key = (k, o["eid"])
        if key not in start_of: start_of[key] = d
        mu, unc = x[P_FEATS.index("mu")], x[P_FEATS.index("unc")]
        pr_k.append(mu); pr_s.append(static_pred(sk, k, start_of[key])); act.append(sk.y[i]); her.append(k == "HER")
        ers.append((o["eid"], o["rn"])); sds.append(math.sqrt(unc ** 2 + sk.Ri.get(k, sk.R)))
    if not act: return None
    pk, ps, a, sd_ = np.array(pr_k), np.array(pr_s), np.array(act), np.array(sds)
    rmse = lambda p, m=None: float(np.sqrt(np.mean(np.square((a - p)[m] if m is not None else a - p))))
    grp = defaultdict(list)
    for j, er in enumerate(ers): grp[er].append(j)
    rng = random.Random(1); hit_k = hit_s = tot = 0
    for js in grp.values():      # every pair of players in the same round: who does the rating pick?
        pairs = [(js[p], js[q]) for p in range(len(js)) for q in range(p + 1, len(js))]
        for p, q in (rng.sample(pairs, 400) if len(pairs) > 400 else pairs):
            if a[p] == a[q]: continue
            win = a[p] > a[q]; tot += 1
            hit_k += (pk[p] > pk[q]) == win; hit_s += (ps[p] > ps[q]) == win
    hm = np.array(her)
    return {"season": season, "rounds": int(len(a)), "rmse_new": round(rmse(pk), 3), "rmse_old": round(rmse(ps), 3),
            "pairs": tot, "pick_new": round(hit_k / tot, 3), "pick_old": round(hit_s / tot, 3),
            "cover80": round(float(np.mean(np.abs(a - pk) <= 1.2816 * sd_)), 3),
            "her_rounds": int(hm.sum()), "her_rmse_new": round(rmse(pk, hm), 3) if hm.any() else None, "her_rmse_old": round(rmse(ps, hm), 3) if hm.any() else None}


def sim_event(mu, sS, sR, n_rounds, cut_n, rng, n_sim):
    lvl = mu[None, :] + sS[None, :] * rng.standard_normal((n_sim, len(mu)))
    r12 = 2 * lvl + sR[None, :] * math.sqrt(2) * rng.standard_normal((n_sim, len(mu)))
    made = r12 >= (-np.sort(-r12, axis=1)[:, cut_n - 1][:, None]) if cut_n else np.ones_like(r12, bool)
    tot = np.where(made, r12 + (n_rounds - 2) * lvl + sR[None, :] * math.sqrt(max(n_rounds - 2, 0)) * rng.standard_normal((n_sim, len(mu))), -1e9)
    order = -np.sort(-tot, axis=1)
    return made.mean(0), (tot >= order[:, 9][:, None]).mean(0), (tot >= order[:, 0][:, None]).mean(0)


def event_backtest(sk, seasons, n_sim=4000):
    """Every pro event of those seasons simulated before it started: the old way (one fixed rating per
    player, one spread for everyone) and the new way (tracked level, its uncertainty, each player's own
    spread). Scored on who made the cut, finished top 10 and won (Brier score: lower is better)."""
    rng = np.random.default_rng(7)
    by_e = defaultdict(lambda: defaultdict(dict))
    for i, o in enumerate(sk.obs): by_e[o["eid"]][o["k"]][o["rn"]] = i
    out = {"old": defaultdict(list), "new": defaultdict(list), "flat": defaultdict(list)}
    her = []
    n_ev = 0
    for eid, pl in by_e.items():
        m1 = sk.meta.get((eid, 1))
        if not m1 or m1["tier"] not in PRO or int(m1["date"][:4]) not in seasons: continue
        nr = max(len(r) for r in pl.values())
        ks = [k for k, r in pl.items() if 1 in r and 2 in r]
        if nr < 3 or len(ks) < 30: continue
        full = [k for k in ks if len(pl[k]) == nr]
        cut_n = len(full) if len(full) < len(ks) - 5 else 0
        tot = {k: sum(sk.obs[pl[k][r]]["s"] for r in pl[k]) for k in full}
        pos = {k: 1 + sum(1 for v in tot.values() if v < tot[k]) for k in full}
        y = {"cut": np.array([k in tot for k in ks], float), "top10": np.array([pos.get(k, 999) <= 10 for k in ks], float), "win": np.array([pos.get(k, 999) == 1 for k in ks], float)}
        day0 = min(sk.obs[pl[k][1]]["day"] for k in ks)
        st_ = [sk.state_at(k, day0) for k in ks]
        mu_n = np.array([s_[0] for s_ in st_]); sS_n = np.sqrt([s_[1] for s_ in st_]); sR_n = np.sqrt([sk.Ri.get(k, sk.R) for k in ks])
        mu_o = np.array([static_pred(sk, k, day0) for k in ks])
        for name, args in (("old", (mu_o, 0 * mu_o, np.full(len(ks), math.sqrt(sk.R)))), ("new", (mu_n, sS_n, sR_n)), ("flat", (0 * mu_o, 0 * mu_o, np.full(len(ks), math.sqrt(sk.R))))):
            p = dict(zip(("cut", "top10", "win"), sim_event(*args, nr, cut_n, rng, n_sim)))
            for o_ in ("cut", "top10", "win"):
                if o_ == "cut" and not cut_n: continue
                out[name][o_].extend(((p[o_] - y[o_]) ** 2).tolist())
            if name == "new" and "HER" in ks:
                j = ks.index("HER"); her.append({"eid": eid, "cut": round(float(p["cut"][j]), 3), "top10": round(float(p["top10"][j]), 3), "made": bool(y["cut"][j]), "pos": pos.get("HER")})
        n_ev += 1
    res = {"events": n_ev, "seasons": list(seasons), "her": her}
    for name in out:
        for k, v in out[name].items(): res[f"{k}_{name}"] = round(float(np.mean(v)), 5)
    return res


def her_topar_backtest(sk, season):
    """Her rounds that season, predicted to par before the event: the new engine against the old hole model."""
    ev, holes, fld = MDL.load()
    feats = MDL.features(holes)
    by_round = defaultdict(list)
    for h in holes:
        if int(h["date"][:4]) == season: by_round[(h["eid"], h["rn"])].append(h)
    her_ev = defaultdict(list)
    for i in sk.by_p.get("HER", []): her_ev[sk.obs[i]["eid"]].append(sk.obs[i]["day"])
    act, p_old, p_new = [], [], []
    test = [hs for (eid, rn), hs in by_round.items() if len(hs) == 18 and (eid, rn) in sk.meta and eid in her_ev and sk.meta[(eid, rn)]["par"]]
    for cut_d, batch in MDL.backtest_batches(test, date(season, 1, 1)):
        cut = cut_d.toordinal()
        b = difficulty_model(sk, before=cut)
        hl = her_layer(sk, {}, before=cut)
        train = [h for h in holes if date.fromisoformat(h["date"]).toordinal() < cut]
        mt = MDL.fit(train, feats, cut_d)
        # the field's hole averages as the dashboard would have had them: earlier events at that course only
        fa = defaultdict(list)
        for h in train:
            if h.get("fld") is not None: fa[(h["ck"], h["hole"], h["par"])].append(h["fld"])
        for hs in batch:
            eid, rn = hs[0]["eid"], hs[0]["rn"]; m = sk.meta[(eid, rn)]
            hs2 = []
            for h in sorted(hs, key=lambda x: x["hole"]):
                h = dict(h); v = fa.get((h["ck"], h["hole"], h["par"]))
                if v: h["fld"] = sum(v) / len(v)
                else: h.pop("fld", None)
                hs2.append(h)
            mu = sk.state_at("HER", min(her_ev[eid]))[0]
            pers = float(np.array(hfeat(m)) @ np.array(hl["coef"])) + hl["course"].get(m["ck"], [0])[0]
            p_new.append(float(np.array(dfeat(m)) @ b) - mu - pers)
            p_old.append(MDL.predict_round(mt, hs2, feats))
            act.append(sum(h["tp"] for h in hs))
    if len(act) < 5: return None
    a = np.array(act); p_mix = BLEND * np.array(p_new) + (1 - BLEND) * np.array(p_old)
    mae = lambda p: round(float(np.mean(np.abs(a - np.array(p)))), 2)
    return {"season": season, "rounds": len(act), "mae_new": mae(p_new), "mae_old": mae(p_old), "mae_mix": mae(p_mix), "mean_actual": round(float(a.mean()), 2),
            "mean_new": round(float(np.mean(p_new)), 2), "mean_old": round(float(np.mean(p_old)), 2), "mean_mix": round(float(p_mix.mean()), 2),
            "res_mix": [round(float(x), 2) for x in a - p_mix]}


# ---------------------------------------------------------------- her personal layer
H_FEATS = ["let", "warm", "transition", "links", "yd", "wind", "heat", "rain", "late"] + (["mini"] if SHARED else [])


def hfeat(m):
    v = {m["tier"]: 1, m["turf"]: 1, "late": float(m["rn"] >= 3)}
    if m.get("yards"): v["yd"] = max(-6, min(6, (m["yards"] - 6500) / 100)) / 2
    v.update(wxv(m.get("wx")))
    return [float(v.get(f, 0)) for f in H_FEATS]


def her_layer(sk, field_adj, before=None):
    """Her own adjustments on top of the field model, each pulled hard towards zero (a prior of ±TAU)."""
    ix = [i for i in sk.by_p.get("HER", []) if before is None or sk.obs[i]["day"] < before]
    if len(ix) < 10: return {"feats": H_FEATS, "coef": [0.0] * len(H_FEATS), "se": [0.0] * len(H_FEATS), "intercept": 0.0, "course": {}, "rounds": len(ix)}
    X = np.array([hfeat(sk.meta[(sk.obs[i]["eid"], sk.obs[i]["rn"])]) for i in ix])
    t = np.array([sk.y[i] - sk.mp[i] - field_adj.get(i, 0.0) for i in ix])
    cks = [sk.meta[(sk.obs[i]["eid"], sk.obs[i]["rn"])]["ck"] for i in ix]
    R = sk.Ri.get("HER", sk.R)
    lam = R / TAU_PERSONAL ** 2
    Xc = np.column_stack([np.ones(len(t)), X]); pen = np.diag([0.0] + [lam] * X.shape[1])
    b = np.linalg.solve(Xc.T @ Xc + pen, Xc.T @ t)
    se = np.sqrt(np.diag(np.linalg.inv(Xc.T @ Xc / R + pen / R)))
    res = t - Xc @ b
    Kc = R / TAU_COURSE ** 2
    ce = defaultdict(lambda: [0.0, 0])
    for r, ck in zip(res, cks): ce[ck][0] += r; ce[ck][1] += 1
    course = {ck: [round(s / (n + Kc), 3), n] for ck, (s, n) in ce.items() if ck}
    return {"feats": H_FEATS, "coef": [round(float(x), 3) for x in b[1:]], "se": [round(float(x), 3) for x in se[1:]],
            "intercept": round(float(b[0]), 3), "course": course, "rounds": len(t), "tau": TAU_PERSONAL, "tau_course": TAU_COURSE, "k_course": round(Kc, 1)}


# ---------------------------------------------------------------- playing partners
def tee_groups(sheet):
    """{round: [[player names in one group], ...]} from a stored tee sheet (raw/teetimes)."""
    out = defaultdict(lambda: defaultdict(list))
    for p in sheet.get("players", []):
        for rn, r in p.get("rounds", {}).items():
            if r.get("g") is not None: gk = ("g", r["g"])
            elif r.get("t"): gk = ("t", r["t"], r.get("s"))
            else: continue
            out[rn][gk].append(p["name"])
    res = {}
    for rn, gs in out.items():
        # a tee time without starting tees can hold two groups (split tees): only keep groups of 2-4
        res[rn] = [g for g in gs.values() if 2 <= len(g) <= 4]
    return res


def partners_analysis(sk, names):
    """Who she played with, and whether the company moves scores: hers, and every player's in the stored fields."""
    from zoneinfo import ZoneInfo
    sheets = {}
    for f in sorted(glob.glob(os.path.join(RAW, "teetimes", "*.json.gz"))):
        with gzip.open(f, "rt", encoding="utf-8") as g: js = json.load(g)
        sheets[js["event_id"]] = js
    if not sheets: return None
    idx = {(o["k"], o["eid"], o["rn"]): i for i, o in enumerate(sk.obs)}
    start = {}
    for i, o in enumerate(sk.obs):
        kk = (o["k"], o["eid"]); start[kk] = min(start.get(kk, o["day"]), o["day"])
    lvl = {}
    def level(k, eid):
        if (k, eid) not in lvl: lvl[(k, eid)] = sk.state_at(k, start[(k, eid)])[0] if (k, eid) in start else None
        return lvl[(k, eid)]
    field_rows, her_rounds = [], []
    for eid, js in sheets.items():
        tee_of = {}
        for p in js.get("players", []):
            for rn, r in p.get("rounds", {}).items(): tee_of[(RTG.key(p["name"]), rn)] = r
        for rn, groups in tee_groups(js).items():
            for g in groups:
                ks = [RTG.key(n) for n in g]
                info = []
                for k in ks:
                    i = idx.get((k, eid, int(rn)))
                    L = level(k, eid)
                    info.append((k, i, L))
                for j, (k, i, L) in enumerate(info):
                    others = [x for x in info if x[0] != k and x[2] is not None]
                    if i is None or L is None or not others: continue
                    pm = sum(x[2] for x in others) / len(others)
                    res = sk.y[i] - L
                    ores = [sk.y[x[1]] - x[2] for x in others if x[1] is not None]
                    field_rows.append((int(rn), pm - L, res, sum(ores) / len(ores) if ores else None, k == "HER"))
                    if k == "HER":
                        r = tee_of.get(("HER", rn)) or {}
                        loc = r.get("l")
                        if not loc and r.get("t") and js.get("tz"):
                            loc = datetime.strptime(r["t"], "%Y-%m-%dT%H:%MZ").replace(tzinfo=timezone.utc).astimezone(ZoneInfo(js["tz"])).strftime("%H:%M")
                        her_rounds.append({"eid": eid, "rn": int(rn), "date": date.fromordinal(sk.obs[i]["day"]).isoformat(), "tee": loc, "start": r.get("s"),
                                           "her": sk.obs[i]["s"], "her_y": rnd(sk.y[i]), "her_lvl": rnd(L), "res": rnd(res), "gap": rnd(pm - L),
                                           "with": [{"name": names.get(x[0], x[0]), "score": sk.obs[x[1]]["s"] if x[1] is not None else None, "lvl": rnd(x[2])} for x in others]})
    if not her_rounds: return None

    def fit(rows):
        if len(rows) < 8: return None
        X = np.array([r[1] for r in rows]); Y = np.array([r[2] for r in rows])
        b, a = np.polyfit(X, Y, 1)
        e = Y - (a + b * X); se = math.sqrt(float(np.sum(e ** 2)) / (len(Y) - 2) / float(np.sum((X - X.mean()) ** 2)))
        return {"slope": rnd(b, 3), "se": rnd(se, 3), "n": len(rows)}
    def bucket(rows):
        out = []
        for lab, f in (("stronger", lambda g: g >= 0.75), ("similar", lambda g: -0.75 < g < 0.75), ("weaker", lambda g: g <= -0.75)):
            v = [r[2] for r in rows if f(r[1])]
            if v: out.append({"k": lab, "n": len(v), "res": rnd(np.mean(v)), "se": rnd(np.std(v) / math.sqrt(len(v))) if len(v) > 1 else None})
        return out
    early = [r for r in field_rows if r[0] <= 2]          # rounds 1-2: groups are drawn, not set by the leaderboard
    her = [r for r in field_rows if r[4]]
    pair = [(r[2], r[3]) for r in field_rows if r[3] is not None]
    pair_h = [(r[2], r[3]) for r in her if r[3] is not None]
    corr = lambda ps: rnd(float(np.corrcoef([a_ for a_, _ in ps], [b_ for _, b_ in ps])[0, 1]), 3) if len(ps) > 8 else None
    # who she has played with most
    freq = defaultdict(lambda: {"n": 0, "better": 0, "worse": 0, "diff": 0.0})
    for r in her_rounds:
        for w in r["with"]:
            if w["score"] is None: continue
            f = freq[w["name"]]; f["n"] += 1; f["diff"] += w["score"] - r["her"]
            f["better"] += r["her"] < w["score"]; f["worse"] += r["her"] > w["score"]
    top = sorted(freq.items(), key=lambda kv: (-kv[1]["n"], kv[0]))[:15]
    return {"events": len(sheets), "rounds": sorted(her_rounds, key=lambda r: (r["date"], r["rn"]), reverse=True),
            "her_fit": fit(her), "her_buckets": bucket(her), "field_fit": fit(early), "field_buckets": bucket(early), "field_rows": len(early),
            "corr_field": corr(pair), "corr_her": corr(pair_h),
            "often": [{"name": n, "n": f["n"], "better": f["better"], "worse": f["worse"], "diff": rnd(f["diff"] / f["n"])} for n, f in top]}


# ---------------------------------------------------------------- main
def main():
    ev, obs, names, er_meta = load()
    if not obs: log("skill: no stored fields"); return
    stats = season_stats()
    today = data_date(); now = date.today(); now_o = now.toordinal()
    sk = Skill(obs, er_meta, stats).fit()
    dm = difficulty_model(sk)
    log(f"skill: {len(sk.by_p)} players, {len(obs)} rounds; drift per round {sk.qr}, per day {sk.qd}; round spread sd {math.sqrt(sk.R):.2f}; "
        f"amateur scale moved {sk.delta:+.2f} ({sk.switch}); season-SG link {sk.link}; difficulty CV rmse {dm['cv_rmse']} (tier average {dm['cv_rmse_tier_avg']})")

    # the field model: does anything beat the tracked level alone, season after season?
    X, t, info = pfeat_rows(sk)
    cmp = {s: field_models(X, t, info, date(s, 1, 1).toordinal(), date(s + 1, 1, 1).toordinal()) for s in (2024, 2025, 2026)}
    ridge_wins = all(v["ridge"] < v["kalman"] for v in cmp.values())
    gbm_wins = all(v["gbm"] is not None and v["gbm"] < min(v["kalman"], v["ridge"]) for v in cmp.values())
    used = "ridge" if ridge_wins else "kalman"
    log("skill: field model, test rmse by season " + "; ".join(f"{s}: level alone {v['kalman']}, ridge {v['ridge']}, boosting {v['gbm']}" for s, v in cmp.items()) + f" -> using {used}" + (" (boosting also won every season but is not exportable to the page)" if gbm_wins else ""))
    mu_, sd_ = X.mean(0), X.std(0) + 1e-9
    bf = ridge(np.column_stack([np.ones(len(t)), (X - mu_) / sd_]), t, 50.0)
    coef_raw = bf[1:] / sd_
    field_adj = {i: float(((x - mu_) / sd_) @ bf[1:] + bf[0]) for (i, _, _), x in zip(info, X)} if used == "ridge" else {}

    bts = [x for x in (backtest(sk, X, info, s) for s in (2024, 2025, 2026)) if x]
    for x in bts: log(f"skill: back-test {x['season']}: rmse {x['rmse_new']} vs old {x['rmse_old']}; picks the better of two {x['pick_new']:.1%} vs {x['pick_old']:.1%}; 80% band holds {x['cover80']:.0%}; her {x['her_rmse_new']} vs {x['her_rmse_old']} ({x['her_rounds']} rounds)")
    evb = event_backtest(sk, (2024, 2025, 2026))
    log(f"skill: event back-test, {evb['events']} pro events: cut Brier {evb.get('cut_new')} vs old {evb.get('cut_old')} (no skill {evb.get('cut_flat')}); top 10 {evb.get('top10_new')} vs {evb.get('top10_old')} ({evb.get('top10_flat')}); win {evb.get('win_new')} vs {evb.get('win_old')} ({evb.get('win_flat')})")
    tpb = [x for x in (her_topar_backtest(sk, s) for s in (2025, 2026)) if x]
    for x in tpb: log(f"skill: her score to par {x['season']} ({x['rounds']} rounds): typical miss {x['mae_new']} field engine, {x['mae_old']} hole model, {x['mae_mix']} combined")

    hl = her_layer(sk, field_adj)
    out = build_payload(sk, names, ev, dm, hl, cmp, used, coef_raw, bts, evb, tpb, now_o, today)
    out["partners"] = partners_analysis(sk, names)
    if out["partners"]:
        P = out["partners"]; log(f"skill: playing partners: {len(P['rounds'])} of her rounds with a known group in {P['events']} events; her slope {P['her_fit']}, field (rounds 1-2) {P['field_fit']}")
    with open(os.path.join(ROOT, "data", "skill.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    h = out["her"]
    log(f"skill: her level now {h['mu']:+.2f} ± {h['sd']:.2f} vs the average LPGA-field player (round spread {h['sd_round']:.2f}); wrote data/skill.json")


def rnd(x, n=2): return None if x is None else round(float(x), n)


def build_payload(sk, names, ev, dm, hl, cmp, used, coef_raw, bts, evb, tpb, now_o, today):
    trip = lambda k, day: (lambda s: [rnd(s[0]), rnd(math.sqrt(s[1])), rnd(math.sqrt(sk.Ri.get(k, sk.R)))])(sk.state_at(k, day))
    # rating "now": the Rolex Ranking as one more reading for every ranked player
    rolex = RTG.Rolex(RTG.load_week(date.fromordinal(now_o)))
    pts = []
    for k in sk.by_p:
        g = rolex.get(names.get(k, k))
        if g and g[0]:
            mu, P, n, _ = sk.state_at(k, now_o)
            if P < 0.35: pts.append((math.log(g[0]), mu, P))
    rank_link = None
    if len(pts) >= 15:
        xs = np.array([p[0] for p in pts]); ys = np.array([p[1] for p in pts])
        b, a = np.polyfit(xs, ys, 1); v = max(0.15, float(np.var(ys - (a + b * xs)) - np.mean([p[2] for p in pts])))
        rank_link = (float(a), float(b), v)

    def now_state(k, name=None):
        mu, P, n, _ = sk.state_at(k, now_o) if k else (None, None, 0, None)
        g = rolex.get(name or names.get(k, k))
        if rank_link and g and g[0]:
            a, b, v = rank_link; m_r = a + b * math.log(g[0])
            if mu is None or (k not in sk.by_p and P is not None and P > v): return m_r, v, 0, "ranking"
            post = 1 / (1 / P + 1 / v); return post * (mu / P + m_r / v), post, n, "data+ranking"
        return mu, P, n, "data" if k in sk.by_p else "season stats"

    her_mu, her_P, her_n, _ = sk.state_at("HER", now_o)
    series = []
    for i in sk.by_p.get("HER", []):
        o = sk.obs[i]
        series.append([date.fromordinal(o["day"]).isoformat(), rnd(sk.y[i]), rnd(sk.mp[i]), rnd(math.sqrt(sk.Pp[i])), rnd(sk.xf[i]), rnd(math.sqrt(sk.Pf[i])), o["eid"], o["rn"]])
    met = defaultdict(int)
    her_ev = {sk.obs[i]["eid"] for i in sk.by_p.get("HER", [])}
    for k, ix in sk.by_p.items():
        if k != "HER": met[k] = len({sk.obs[i]["eid"] for i in ix} & her_ev)
    recent = lambda k: sum(1 for i in sk.by_p[k] if now_o - sk.obs[i]["day"] < 730)
    strong = sorted((k for k in sk.by_p if k != "HER" and recent(k) >= 12), key=lambda k: -sk.state_at(k, now_o)[0])[:15]
    most = sorted(met, key=lambda k: -met[k])[:25]
    compare = {}
    for k in dict.fromkeys(strong + most):
        pts_ = []
        for d, x, P, i in sk.track[k]:
            if i is None: continue
            row = [date.fromordinal(d).isoformat(), rnd(x), rnd(math.sqrt(P)), sk.obs[i]["eid"]]
            if pts_ and pts_[-1][3] == row[3]: pts_[-1] = row
            else: pts_.append(row)
        compare[names.get(k, k)] = {"met": met.get(k, 0), "strong": k in strong, "pts": [p[:3] for p in pts_]}

    # fields for the simulator: pro events, each player's level going in ("then") and today ("now")
    rt = json.load(open(os.path.join(ROOT, "data", "ratings.json"), encoding="utf-8")) if os.path.exists(os.path.join(ROOT, "data", "ratings.json")) else {}
    events = {}
    for eid, e in (rt.get("events") or {}).items():
        if (eid, 1) not in sk.by_er or e.get("tour") not in ("LPGA", "LET"): continue
        ks = sorted({sk.obs[i]["k"] for i in sk.by_er[(eid, 1)]} - {"HER"})
        if len(ks) < 20: continue
        day0 = min(sk.obs[i]["day"] for i in sk.by_er[(eid, 1)])
        then = sorted((trip(k, day0) + [k] for k in ks), key=lambda r: -r[0])
        nowl = sorted(([rnd(s[0]), rnd(math.sqrt(s[1])), rnd(math.sqrt(sk.Ri.get(k, sk.R))), k] for k in ks for s in [now_state(k)]), key=lambda r: -r[0])
        old_best = {b["name"]: b for b in e.get("best", [])}
        best = [{"name": names.get(r[3], r[3]), "mu": r[0], "sd": r[1], "rolex": old_best.get(names.get(r[3], r[3]), {}).get("rolex"), "cme": old_best.get(names.get(r[3], r[3]), {}).get("cme")} for r in then[:12]]
        best_now = [{"name": names.get(r[3], r[3]), "mu": r[0], "sd": r[1]} for r in nowl[:12]]
        events[eid] = {"then": [r[:3] for r in then], "now": [r[:3] for r in nowl], "best": best, "best_now": best_now,
                       "her_then": trip("HER", day0) if "HER" in sk.by_p else None}

    upcoming = []
    for u in (rt.get("upcoming") or []):
        rows_ = []
        for p in u.get("field", []):
            k = RTG.key(p["name"])
            mu, P, n, src = now_state(k, p["name"])
            if mu is None or src == "season stats" and k not in sk.by_p and not any(k in s["sg"] for s in sk.stats.values()):
                m0, P0 = sk.prior["lpga"]; mu, P, src = m0, P0, "unknown"
            rows_.append({"name": p["name"], "mu": rnd(mu), "sd": rnd(math.sqrt(P)), "sr": rnd(math.sqrt(sk.Ri.get(k, sk.R))), "src": src, "n": n,
                          "rolex": p.get("rolex"), "cme": p.get("cme"), "h2h": p.get("h2h")})
        rows_.sort(key=lambda r: -r["mu"])
        upcoming.append({kk: u.get(kk) for kk in ("name", "start", "end", "tour", "field_src")} | {"field": rows_})

    h_mu, h_P, _, h_src = now_state("HER", HER_NAME)
    active = [s for k in sk.by_p if k != "HER" and recent(k) >= 12 and any(sk.meta[(sk.obs[i]["eid"], sk.obs[i]["rn"])]["tier"] in PRO for i in sk.by_p[k][-12:]) for s in [now_state(k)]]
    pct = float(np.mean([s[0] < h_mu for s in active])) if active else None
    return {
        "built": today.isoformat(), "now": date.fromordinal(now_o).isoformat(),
        "method": {"qr": sk.qr, "qd": sk.qd, "sd_round": rnd(math.sqrt(sk.R), 3), "p0_scale": sk.p0s, "clip": sk.clip,
                   "drift_year_sd": rnd(math.sqrt(sk.qd * 365.25), 2),
                   "amateur_shift": rnd(sk.delta), "switch": sk.switch, "priors": {k: [rnd(a), rnd(math.sqrt(b))] for k, (a, b) in sk.prior.items()},
                   "season_link": [rnd(x, 3) for x in sk.link] if sk.link else None, "season_link_n": getattr(sk, "link_n", 0),
                   "rank_link": [rnd(x, 3) for x in rank_link] if rank_link else None, "players": len(sk.by_p), "rounds": len(sk.obs),
                   "events": len({o["eid"] for o in sk.obs}), "seasons_sg": sorted(sk.stats)},
        "her": {"mu": rnd(h_mu), "sd": rnd(math.sqrt(h_P)), "mu_data": rnd(her_mu), "sd_data": rnd(math.sqrt(her_P)), "src": h_src,
                "sd_round": rnd(math.sqrt(sk.Ri.get("HER", sk.R))), "n": her_n, "pct_active": rnd(pct, 3), "n_active": len(active), "series": series},
        "compare": compare,
        "difficulty": dm,
        "field": {"cmp": cmp, "used": used, "feats": P_FEATS, "coef": [rnd(c, 4) for c in coef_raw]},
        "personal": hl,
        "backtest": {"rounds": bts, "events": evb, "her_topar": [{k: v for k, v in x.items() if k != "res_mix"} for x in tpb],
                     "mix_sd": rnd(float(np.std([r for x in tpb for r in x["res_mix"]])), 3) if tpb else None, "blend": BLEND},
        "events": events, "upcoming": upcoming,
    }


if __name__ == "__main__":
    main()
