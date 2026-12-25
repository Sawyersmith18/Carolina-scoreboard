"""Situational and travel splits from the stored fields.

Pressure: her strokes gained against the field (field mean minus her score, per round) in different
situations: opening rounds, final rounds, the round after she sits inside the top 10, the second round
when she starts it near the cut line, and the round after a bad one. Positions come from the stored
field's running totals, so every event with a full field counts (pro, college and amateur).

Travel: for every event with a map location, the great-circle distance from the previous event she
played, an estimated flight time (or drive under 400 km), time zones crossed (from longitude), and
days between events, with her strokes gained against the field that week.

Writes data/insights.json. Run: python3 scripts/insights.py   (after field_stats.py)
"""
import csv, glob, gzip, json, math, os, statistics as st
from collections import defaultdict
from datetime import date
from common import ROOT, RAW, log, field_files, junior_fields
from ratings import key

CUTS = {"LPGA": 65, "LET": 60}


def km(a, b):
    (la1, lo1), (la2, lo2) = a, b
    p1, p2 = math.radians(la1), math.radians(la2)
    dp, dl = p2 - p1, math.radians(lo2 - lo1)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))


def summarize(xs):
    if not xs: return None
    return {"n": len(xs), "sg": round(st.fmean(xs), 2), "se": round(st.pstdev(xs) / math.sqrt(len(xs)), 2) if len(xs) > 1 else None}


def main():
    meta = {r["event_id"]: r for r in csv.DictReader(open(os.path.join(ROOT, "data", "events.csv"), encoding="utf-8"))}
    sit = defaultdict(list)          # situation -> her strokes gained per round
    rows = []
    for f in field_files(model=True):
        with gzip.open(f, "rt", encoding="utf-8") as g: js = json.load(g)
        eid = js["event_id"]; m = meta.get(eid)
        if not m: continue
        me = next((p for p in js["players"] if key(p.get("name")) == "HER"), None)
        if not me: continue
        rounds = sorted({rn for p in js["players"] for rn in p["rounds"]}, key=int)
        ok = lambda p, rn: rn in p["rounds"] and 50 <= (p["rounds"][rn].get("score") or 0)
        running = defaultdict(int)
        prev_pos, prev_sg = None, None
        n_rounds = sum(1 for rn in rounds if ok(me, rn))
        for idx, rn in enumerate(rounds):
            others = [p for p in js["players"] if p is not me and ok(p, rn)]
            if len(others) < 10 or not ok(me, rn): break
            mean = st.fmean(p["rounds"][rn]["score"] for p in others)
            sg = mean - me["rounds"][rn]["score"]
            tags = ["all"]
            if idx == 0: tags.append("opening")
            if idx == n_rounds - 1 and idx > 0: tags.append("final")
            if prev_pos is not None and prev_pos <= 10: tags.append("contention")
            if prev_pos is not None and prev_pos <= 3: tags.append("leading")
            if prev_sg is not None and prev_sg <= -3: tags.append("after_bad")
            if prev_sg is not None and prev_sg >= 3: tags.append("after_great")
            # second round started near the cut line: after R1 she sits within 10 places of the cut number
            cutn = CUTS.get(m["tour"]) or (round(0.45 * (len(others) + 1)) if len(others) > 60 else None)
            if idx == 1 and prev_pos is not None and cutn and abs(prev_pos - cutn) <= 10: tags.append("cut_line")
            rows.append({"e": eid, "r": int(rn), "sg": round(sg, 2), "era": m["era"], "pos_before": prev_pos, "tags": tags})
            # running totals of everyone who has played every round so far
            for p in js["players"]:
                if all(ok(p, r2) for r2 in rounds[:idx + 1]): running[id(p)] = sum(p["rounds"][r2]["score"] for r2 in rounds[:idx + 1])
                else: running.pop(id(p), None)
            mine = running.get(id(me))
            prev_pos = 1 + sum(1 for k, v in running.items() if k != id(me) and v < mine) if mine is not None else None
            prev_sg = sg
    # against her own normal level in that stage of her career (college fields are weaker than LPGA ones)
    era_mean = {e: st.fmean(r["sg"] for r in rows if r["era"] == e) for e in {r["era"] for r in rows}}
    for r in rows:
        r["adj"] = round(r["sg"] - era_mean[r["era"]], 2)
        for t in r["tags"]: sit[t].append(r["adj"])
        r["tags"] = r["tags"][1:]
    labels = {"all": "Every round", "opening": "Opening rounds", "final": "Final rounds", "contention": "Starting a round inside the top 10",
              "leading": "Starting a round inside the top 3", "cut_line": "Second round, starting near the cut line",
              "after_bad": "The round after a bad one (3+ worse than the field)", "after_great": "The round after a great one (3+ better)"}
    pressure = [{"k": k, "label": labels[k], **summarize(sit[k])} for k in labels if sit.get(k)]

    # travel
    evs = [r for r in meta.values() if r.get("lat") and r.get("lon") and r["date"] and r.get("local") != "Y" and r.get("date_precision", "day") in ("", "day")]
    evs.sort(key=lambda r: r["date"])
    sg_by, young = defaultdict(list), junior_fields()
    for r in csv.DictReader(open(os.path.join(ROOT, "data", "field_rounds.csv"), encoding="utf-8")):
        if r["sg_field"] != "" and r["event_id"] not in young: sg_by[r["event_id"]].append((int(r["round"]), float(r["sg_field"])))
    travel = []
    prev = None
    import flight_routes
    routes = flight_routes.load(ROOT, log)   # how she actually got there, where it is recorded (raw/flights.json)
    for r in evs:
        here = (float(r["lat"]), float(r["lon"]))
        if prev:
            rt = (routes.get("after:" + prev[3], []) + routes.get(r["event_id"], [])) or None   # where she went after the last event, then on the way here
            if rt:   # previous venue -> each recorded stop -> this venue; every leg of 400 km or more is a flight
                path = [prev[0]] + [(p["lat"], p["lon"]) for p in rt] + [here]
                legs = [km(a, b) for a, b in zip(path, path[1:])]
                d = sum(legs)
                fh = sum(x / 780 + 0.75 for x in legs if x >= 400)
                fl, nfl = (round(fh, 1) if fh else None), sum(1 for x in legs if x >= 400)
                via = [p["name"] for i, p in enumerate(rt) if p["kind"] == "via" and not (i == len(rt) - 1 and km((p["lat"], p["lon"]), here) < 60)]   # the arrival airport isn't a connection
                frm = prev[2] if rt[0]["kind"] == "via" else rt[0]["name"]
            else:
                d = km(prev[0], here)
                fl = round(d / 780 + 0.75, 1) if d >= 400 else None
                nfl, via, frm = (1 if fl else 0), None, prev[2]
            gap = (date.fromisoformat(r["date"]) - date.fromisoformat(prev[1])).days
            tz = round(abs(((here[1] - prev[0][1] + 180) % 360) - 180) / 15)
            sgs = sorted(sg_by.get(r["event_id"], []))
            travel.append({"e": r["event_id"], "ev": r["event"], "d": r["date"], "from": frm, "km": round(d), "flight_h": fl, "legs": nfl, "via": via,
                           "drive_h": round(d / 85, 1) if d < 400 and not fl else None, "tz": tz, "days": gap, "era": r["era"],
                           "sg": round(st.fmean(x for _, x in sgs), 2) if sgs else None, "sg_r1": sgs[0][1] if sgs else None,
                           "adj_r1": round(sgs[0][1] - era_mean.get(r["era"], 0), 2) if sgs else None})
        prev = (here, r.get("end") or r["date"], r["event"], r["event_id"])
    def bucket(t):
        return "Under 500 km" if t["km"] < 500 else "500–3,000 km" if t["km"] < 3000 else "3,000–7,000 km" if t["km"] < 7000 else "Over 7,000 km"
    tb = defaultdict(list); tzb = defaultdict(list)
    for t in travel:
        if t["sg"] is None or t["days"] > 60: continue
        tb[bucket(t)].append(t["adj_r1"]); tzb["0–2 time zones" if t["tz"] <= 2 else "3–5 time zones" if t["tz"] <= 5 else "6+ time zones"].append(t["adj_r1"])
    order = ["Under 500 km", "500–3,000 km", "3,000–7,000 km", "Over 7,000 km"]
    out = {"era_mean": {k: round(v, 2) for k, v in era_mean.items()}, "pressure": pressure, "rounds": rows, "travel": travel,
           "travel_by_km": [{"k": k, **summarize(tb[k])} for k in order if tb.get(k)],
           "travel_by_tz": [{"k": k, **summarize(tzb[k])} for k in ("0–2 time zones", "3–5 time zones", "6+ time zones") if tzb.get(k)]}
    with open(os.path.join(ROOT, "data", "insights.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    log(f"insights: {len(rows)} rounds in {len(pressure)} situations; {len(travel)} trips")


if __name__ == "__main__":
    main()
