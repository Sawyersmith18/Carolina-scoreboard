"""Rate every player in the stored fields, measure how strong each field was, and test whether field
strength changes how she scores.

Model: a player's round score = how hard that round played (one value per event and round) + the
player's skill + noise. Both are fitted together (alternating least squares), so a player who only
plays strong fields is not flattered and missed cuts don't skew the later rounds. Recent golf counts
more (half-life 2 years). Players with few rounds are pulled towards a prior from their Rolex
Ranking average points at the time (or the unranked average), so a rating needs evidence to move.

Lower rating = better (strokes per round against an average player in the stored data).

Writes data/ratings.json (site payload: field strength by event, her rating, the field-strength test,
typical fields by tour, CME points by finish, and the rated entry lists of her next starts) and
data/player_ratings.csv (every player).
Run: python3 scripts/ratings.py   (after fetch_strength.py and field_stats.py)
"""
import csv, glob, gzip, json, math, os, re, statistics as st, unicodedata
from collections import defaultdict
from datetime import date, timedelta
from common import ROOT, RAW, HER_NAME, load_json, log, data_date, data_rows, field_files, shared_raw

HALF_LIFE = 2.0      # years
K = 6.0              # prior weight, in rounds
MAJORS = ("chevron", "u.s. women's open", "us women's open", "kpmg", "evian", "aig women's open", "women's british")


def toks(n):
    n = unicodedata.normalize("NFKD", n or "").encode("ascii", "ignore").decode().lower().strip()
    n = re.sub(r"\(.*?\)|\b(am|a)\b$", "", n).strip()
    if "," in n: last, first = [x.strip() for x in n.split(",", 1)]; n = f"{first} {last}"
    return re.sub(r"[^a-z ]+", " ", n).split()


HER_KEY = None if "chacarra" in toks(HER_NAME) else (toks(HER_NAME)[0], toks(HER_NAME)[-1])   # another player's dashboard: first and last name


def key(n):
    t = toks(n)
    if HER_KEY is None:
        if any(x == "chacarra" for x in t) and "carolina" in t: return "HER"
    elif len(t) >= 2 and (t[0], t[-1]) == HER_KEY: return "HER"
    return f"{t[0]} {t[-1]}" if len(t) >= 2 else ""


def key2(n):
    return "".join(sorted("".join(toks(n))))


def h2h_key(n):
    t = toks(n)
    return f"{t[0][0]} {t[-1]}" if len(t) >= 2 else ""


def monday(d):
    return d - timedelta(days=d.weekday())


def load_week(d):
    for back in range(0, 15):
        p = os.path.join(shared_raw("rolex_weeks"), f"{(monday(d) - timedelta(days=7 * back)).isoformat()}.json.gz")
        if os.path.exists(p):
            with gzip.open(p, "rt", encoding="utf-8") as g: return json.load(g)
    return None


class Rolex:
    """Rolex Ranking lookups by name for one week."""
    def __init__(self, wk):
        self.week = (wk or {}).get("week", "")
        self.by1, self.by2 = {}, {}
        for name, cc, rk, avg in (wk or {}).get("rows", []):
            self.by1.setdefault(key(name), (rk, avg)); self.by2.setdefault(key2(name), (rk, avg))

    def get(self, name):
        return self.by1.get(key(name)) or self.by2.get(key2(name))


def events_meta():
    return {r["event_id"]: r for r in data_rows("events.csv")}


def cme_tables():
    """Race to CME Globe: points by finish (regular events and majors) and the standings before every tournament."""
    reg, maj = defaultdict(list), defaultdict(list)
    before = {}      # tournament id -> {key: (rank, points)} going into it
    current = {}
    for f in sorted(glob.glob(os.path.join(shared_raw("cme"), "*.json"))):
        js = json.load(open(f, encoding="utf-8"))
        tot = defaultdict(float)
        for t in js.get("tournaments", []):
            stand = sorted(tot.items(), key=lambda kv: -kv[1])
            before[str(t["id"])] = {k: (i + 1, round(v, 1)) for i, (k, v) in enumerate(stand)}
            rows = t.get("rows") or []
            is_major = any(m in t.get("name", "").lower() for m in MAJORS)
            for name, rk, pts in rows:
                tot[key(name)] += float(pts or 0)
                if rk and pts and "tour championship" not in t.get("name", "").lower():
                    (maj if is_major else reg)[int(rk)].append(float(pts))
        current = {k: (i + 1, round(v, 1)) for i, (k, v) in enumerate(sorted(tot.items(), key=lambda kv: -kv[1]))}
        if js.get("standings"):   # the official table wins where it is stored
            current = {key(n): (rk, pts) for n, rk, pts in js["standings"]}
    table = lambda d: [round(st.median(d[r]), 1) if d.get(r) else 0 for r in range(1, 81)]
    return {"regular": table(reg), "major": table(maj)} if reg else None, before, current


def main():
    meta = events_meta()
    today = data_date()          # recency counts back from her latest round (stable reruns)
    now = date.today()           # rankings and entry lists are looked up as of today
    files = field_files(model=True)
    obs = []          # (player key, event, round, score, weight)
    names = {}
    ev_players = defaultdict(set)
    ev_date, ev_rolex_of = {}, {}
    for f in files:
        with gzip.open(f, "rt", encoding="utf-8") as g: js = json.load(g)
        eid = js["event_id"]
        m = meta.get(eid)
        d = date.fromisoformat((m or {}).get("date") or js.get("date") or "2020-01-01")
        ev_date[eid] = d
        w = 0.5 ** (max(0, (today - d).days) / 365.25 / HALF_LIFE)
        rcount = defaultdict(int)
        for p in js["players"]:
            for rn, r in p["rounds"].items():
                if 50 <= (r.get("score") or 0): rcount[rn] += 1
        for p in js["players"]:
            k = key(p.get("name"))
            if not k: continue
            if len(p.get("name", "")) > len(names.get(k, "")): names[k] = re.sub(r"\s+", " ", p["name"]).strip()
            for rn, r in p["rounds"].items():
                s = r.get("score") or 0
                if 50 <= s and rcount[rn] >= 10:
                    obs.append((k, eid, rn, s, w)); ev_players[eid].add(k)
    if not obs:
        log("ratings: no stored fields"); return
    names["HER"] = HER_NAME

    # priors from the Rolex Ranking at the time of each player's latest event
    weeks = {}
    latest = {}
    for k, eid, rn, s, w in obs:
        if k not in latest or ev_date[eid] > ev_date[latest[k]]: latest[k] = eid
    prior_x = {}
    for k, eid in latest.items():
        d = ev_date[eid]
        wk = weeks.get(monday(d))
        if wk is None and d.year >= 2006:
            wk = weeks[monday(d)] = Rolex(load_week(d))
        got = wk.get(names.get(k, k)) if wk else None
        if not got:   # no ranking stored for that week yet: use the latest one
            if "latest" not in weeks: weeks["latest"] = Rolex(load_week(now))
            got = weeks["latest"].get(names.get(k, k))
        if got and got[0]: prior_x[k] = math.log(float(got[0]))   # world rank (the LET list carries ranks, not points)

    # alternating least squares with a prior that is refitted each pass
    c = defaultdict(float)
    a = defaultdict(float)
    by_er = defaultdict(list); by_p = defaultdict(list)
    for i, (k, eid, rn, s, w) in enumerate(obs):
        by_er[(eid, rn)].append(i); by_p[k].append(i)
    pa, pb, unr = 0.0, 0.0, 0.0
    for it in range(25):
        for er, ix in by_er.items():
            c[er] = st.fmean(obs[i][3] - a[obs[i][0]] for i in ix)
        for k, ix in by_p.items():
            sw = sum(obs[i][4] for i in ix)
            sr = sum(obs[i][4] * (obs[i][3] - c[(obs[i][1], obs[i][2])]) for i in ix)
            pr = pa + pb * prior_x[k] if k in prior_x else unr
            a[k] = (sr + K * pr) / (sw + K)
        # refit the prior on well-sampled players
        good = [k for k, ix in by_p.items() if sum(obs[i][4] for i in ix) >= 8]
        xs = [(prior_x[k], a[k]) for k in good if k in prior_x]
        if len(xs) >= 20:
            mx, my = st.fmean(x for x, _ in xs), st.fmean(y for _, y in xs)
            vx = sum((x - mx) ** 2 for x, _ in xs)
            pb = sum((x - mx) * (y - my) for x, y in xs) / vx if vx else 0.0
            pa = my - pb * mx
        un = [a[k] for k in good if k not in prior_x]
        if un: unr = st.fmean(un)
    res = [o[3] - c[(o[1], o[2])] - a[o[0]] for o in obs]
    sd = st.pstdev(res)
    is_pro = lambda e: meta.get(e, {}).get("status") == "Professional" or meta.get(e, {}).get("tour") in ("LPGA", "LET")
    sd_pro = st.pstdev([r for r, o in zip(res, obs) if is_pro(o[1])] or res)
    n_by = {k: len(ix) for k, ix in by_p.items()}

    # field strength per event, Rolex and CME at the time
    cme, cme_before, cme_now = cme_tables()
    lpga_ev = load_json("lpga_events.json", [])
    tid_of = {}
    for r in meta.values():
        if r["tour"] == "LPGA" or r["category"] == "LPGA":
            e = next((x for x in lpga_ev if x["start"] == r["date"]), None)
            if e and e.get("tid"): tid_of[r["event_id"]] = str(e["tid"])
    events = {}
    for eid, ks in ev_players.items():
        if len(ks) < 20: continue
        starters = [k for k in ks if k != "HER" and any(obs[o][1] == eid and obs[o][2] == "1" for o in by_p[k])] or [k for k in ks if k != "HER"]
        rs = sorted(round(a[k], 2) for k in starters)
        d = ev_date[eid]
        wk = weeks.get(monday(d))
        if wk is None and d.year >= 2006: wk = weeks[monday(d)] = Rolex(load_week(d))
        rk = []
        top = []
        for k in starters:
            g = wk.get(names[k]) if wk else None
            if g: rk.append(g[0])
            top.append((a[k], k, g[0] if g else None))
        top.sort()
        cb = cme_before.get(tid_of.get(eid, ""), {})
        her_g = wk.get(HER_NAME) if wk else None
        m = meta.get(eid, {})
        events[eid] = {"str": round(st.fmean(rs), 2), "top20": round(st.fmean(rs[:20]), 2), "n": len(rs),
                       "rolex_top100": sum(1 for x in rk if x <= 100), "rolex_top50": sum(1 for x in rk if x <= 50),
                       "rolex_week": wk.week if wk else "", "her_rolex": her_g[0] if her_g else None,
                       "her_cme": cb.get("HER", [None])[0] if cb else None,
                       "tour": m.get("tour", ""), "cat": m.get("category", ""), "event": m.get("event", ""), "date": d.isoformat(),
                       "major": any(x in m.get("event", "").lower() for x in MAJORS),
                       "best": [{"name": names[k], "r": round(r, 2), "rolex": rr, "cme": (cb.get(k) or [None])[0] if cb else None} for r, k, rr in top[:12]],
                       "ratings": rs}

    # does field strength change her score? her residual vs the field's mean rating, pro events and all
    her_rows = [(o[1], res[i]) for i, o in enumerate(obs) if o[0] == "HER"]
    def fit(rows):
        xs = [(events[e]["str"], r) for e, r in rows if e in events]
        if len(xs) < 15: return None
        mx, my = st.fmean(x for x, _ in xs), st.fmean(y for _, y in xs)
        vx = sum((x - mx) ** 2 for x, _ in xs)
        b = sum((x - mx) * (y - my) for x, y in xs) / vx
        e2 = sum((y - my - b * (x - mx)) ** 2 for x, y in xs) / (len(xs) - 2)
        se = math.sqrt(e2 / vx)
        return {"slope": round(b, 3), "se": round(se, 3), "rounds": len(xs), "events": len({e for e, _ in rows if e in events}),
                "spread": round(max(x for x, _ in xs) - min(x for x, _ in xs), 2)}
    pro = [(e, r) for e, r in her_rows if meta.get(e, {}).get("status") == "Professional" or meta.get(e, {}).get("tour") in ("LPGA", "LET")]
    # her level in pro fields only: the scale linking college and pro fields is loose, so the simulator uses this
    hp = [(i, o) for i, o in enumerate(obs) if o[0] == "HER" and (meta.get(o[1], {}).get("status") == "Professional" or meta.get(o[1], {}).get("tour") in ("LPGA", "LET"))]
    sw = sum(o[4] for _, o in hp)
    her_pro = sum(o[4] * (o[3] - c[(o[1], o[2])]) for _, o in hp) / sw if hp else a["HER"]
    def her_tour(t):   # her level on one tour, pulled towards her pro level when rounds are few
        xs = [o for _, o in hp if meta.get(o[1], {}).get("tour") == t]
        w_ = sum(o[4] for o in xs)
        return round((sum(o[4] * (o[3] - c[(o[1], o[2])]) for o in xs) + K * her_pro) / (w_ + K), 2), len(xs)
    effect = {"all": fit(her_rows), "pro": fit(pro)}

    # rated entry lists of her next starts
    rolex_now = Rolex(load_week(now))
    h2h = json.load(open(os.path.join(ROOT, "data", "field_h2h.json"), encoding="utf-8")) if os.path.exists(os.path.join(ROOT, "data", "field_h2h.json")) else {}
    by2 = {key2(names[k]): k for k in a}
    upcoming = []
    for ev in load_json("upcoming_fields.json", {}).get("events", []):
        rows = []
        for n in ev.get("field", []):
            k = key(n)
            if k == "HER": continue
            k = k if k in a else by2.get(key2(n), k)
            g = rolex_now.get(n)
            if k in a: r, src = a[k], "data"
            elif g and g[0]: r, src = pa + pb * math.log(float(g[0])), "ranking"
            else: r, src = unr, "unknown"
            hh = h2h.get(h2h_key(n))
            rec = None
            if hh:
                ev_ = hh["ev"].values()
                rec = [sum(x[0] for x in ev_), sum(x[3] for x in ev_), sum(x[4] for x in ev_), round((sum(x[2] for x in ev_) - sum(x[1] for x in ev_)) / max(1, sum(x[0] for x in ev_)), 2)]
            rows.append({"name": n, "r": round(r, 2), "src": src, "n": n_by.get(k, 0), "rolex": g[0] if g else None,
                         "cme": (cme_now.get(k) or [None])[0], "h2h": rec})
        rows.sort(key=lambda x: x["r"])
        upcoming.append({k: ev.get(k) for k in ("name", "start", "end", "tour", "field_src")} | {"field": rows})

    out = {"built": today.isoformat(), "half_life": HALF_LIFE, "k": K, "sd_round": round(sd, 3), "sd_pro": round(sd_pro, 3),
           "her": {"r": round(a["HER"], 2), "r_pro": round(her_pro, 2), "n_pro": len(hp), "r_lpga": her_tour("LPGA")[0], "n_lpga": her_tour("LPGA")[1], "r_let": her_tour("LET")[0], "n_let": her_tour("LET")[1], "n": n_by.get("HER", 0), "rolex_now": (rolex_now.get(HER_NAME) or [None])[0],
                   "cme_now": (cme_now.get("HER") or [None])[0]},
           "prior": {"a": round(pa, 3), "b": round(pb, 3), "unranked": round(unr, 3)},
           "players": len(a), "rounds": len(obs), "rolex_weeks": sum(1 for w in weeks.values() if w.week),
           "effect": effect, "cme_points": cme, "events": events, "upcoming": upcoming,
           "upcoming_checked": load_json("upcoming_fields.json", {}).get("checked", "")}
    with open(os.path.join(ROOT, "data", "ratings.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(ROOT, "data", "player_ratings.csv"), "w", newline="", encoding="utf-8") as f:
        wr = csv.writer(f); wr.writerow(["player", "rating", "rounds", "rolex_prior_log_avg"])
        for k in sorted(a, key=lambda k: a[k]):
            wr.writerow([names.get(k, k), round(a[k], 3), n_by.get(k, 0), round(prior_x[k], 3) if k in prior_x else ""])
    e = effect.get("pro") or effect.get("all") or {}
    log(f"ratings: {len(a)} players from {len(obs)} rounds; her {a['HER']:+.2f} ({n_by.get('HER', 0)} rounds), in pro fields {her_pro:+.2f} ({len(hp)}); sd {sd:.2f}; "
        f"field-strength slope {e.get('slope')} ± {e.get('se')} ({e.get('rounds')} rounds)")


if __name__ == "__main__":
    main()
