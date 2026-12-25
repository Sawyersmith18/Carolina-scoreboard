"""Turn raw/clippd_fields.txt and raw/manual_fields.txt (Clippd full-field round scores, to par) into raw/field/<event_id>.json.gz.

Par per round comes from her own round in data/rounds.csv. Run: python3 scripts/import_clippd.py
"""
import csv, gzip, json, os, datetime
from common import ROOT, RAW, log

IDS = {"236560": "wagr-263767", "236566": "wagr-263742", "233820": "wagr-256815", "233464": "wagr-261384",
       "233094": "wagr-256193", "233646": "wagr-255932", "233488": "wagr-254083", "233397": "wagr-236410",
       "233449": "wagr-236423", "233186": "wagr-236285", "233513": "wagr-235850", "232846": "wagr-233246",
       "232812": "wagr-233051", "232392": "wagr-232446", "231053": "clippd-231053", "230810": "wagr-226353",
       "230661": "wagr-226235", "230452": "wagr-226067", "230222": "wagr-225856"}


def tp(v):
    v = v.strip()
    if v == "E": return 0
    try: return int(v)
    except ValueError: return None


def unchanged(eid, js):
    """True when the stored field already says the same (ignoring the fetch date), so reruns don't touch the file."""
    p = os.path.join(RAW, "field", f"{eid}.json.gz")
    if not os.path.exists(p): return False
    with gzip.open(p, "rt", encoding="utf-8") as g: old = json.load(g)
    return {k: v for k, v in old.items() if k != "fetched"} == {k: v for k, v in js.items() if k != "fetched"}


def main():
    pars, dates = {}, {}
    for r in csv.DictReader(open(os.path.join(ROOT, "data", "rounds.csv"), encoding="utf-8")):
        if r["par"]: pars[(r["event_id"], r["round"])] = int(r["par"])
        dates.setdefault(r["event_id"], r["date"])
    for r in csv.DictReader(open(os.path.join(ROOT, "data", "events.csv"), encoding="utf-8")): dates.setdefault(r["event_id"], r["date"])
    os.makedirs(os.path.join(RAW, "field"), exist_ok=True)
    stp = os.path.join(RAW, "field_status.json")
    status = json.load(open(stp)) if os.path.exists(stp) else {}
    n = 0
    for line in open(os.path.join(RAW, "clippd_fields.txt"), encoding="utf-8"):
        if not line.strip() or line.startswith("#"): continue
        cid, body = line.strip().split("#", 1)
        eid = IDS.get(cid)
        if not eid: continue
        players = []
        for rec in body.split(";"):
            p = rec.split(",")
            if len(p) < 3 or not p[0]: continue
            rounds = {}
            for i, v in enumerate(p[2:], 1):
                t, par = tp(v), pars.get((eid, str(i)))
                if t is None or par is None: continue
                rounds[str(i)] = {"score": par + t}
            if rounds: players.append({"id": "", "name": p[0], "pos": p[1], "rounds": rounds})
        if not any("chacarra" in p["name"].lower() for p in players):
            log(f"{eid}: she isn't in the Clippd field, skipped"); continue
        if not any((eid, "1") in pars for _ in [0]):
            log(f"{eid}: no par in rounds.csv, skipped"); continue
        if status.get(eid, {}).get("ok") and status[eid].get("source") != "Clippd": continue   # a hole-by-hole source already won
        js = {"event_id": eid, "source": "Clippd", "clippd_id": cid, "par": None, "players": players,
              "date": dates.get(eid, ""), "fetched": datetime.date.today().isoformat()}
        if unchanged(eid, js): continue
        with gzip.open(os.path.join(RAW, "field", f"{eid}.json.gz"), "wt", encoding="utf-8") as g: json.dump(js, g)
        status[eid] = {"ok": True, "source": "Clippd", "players": len(players), "cards": 0, "when": js["fetched"]}
        n += 1
    # hand-entered fields (raw/manual_fields.txt): F|event_id|source|par|name,pos,r1,r2;...
    for line in open(os.path.join(RAW, "manual_fields.txt"), encoding="utf-8"):
        p = line.rstrip("\n").split("|")
        if p[0] != "F": continue
        eid, src = p[1], p[2]
        if status.get(eid, {}).get("ok") and status[eid].get("source") != src: continue   # a hole-by-hole source already won
        players = []
        for rec in p[4].split(";"):
            q = rec.split(",")
            rounds = {str(i): {"score": int(v)} for i, v in enumerate(q[2:], 1) if v.strip().isdigit()}
            if rounds: players.append({"id": "", "name": q[0], "pos": q[1], "rounds": rounds})
        js = {"event_id": eid, "source": src, "par": None, "players": players, "date": dates.get(eid, ""),
              "fetched": datetime.date.today().isoformat()}
        if unchanged(eid, js): continue
        with gzip.open(os.path.join(RAW, "field", f"{eid}.json.gz"), "wt", encoding="utf-8") as g: json.dump(js, g)
        status[eid] = {"ok": True, "source": src, "players": len(players), "cards": 0, "when": js["fetched"]}
        n += 1
    json.dump(status, open(stp, "w"), indent=1)
    log(f"Clippd: wrote {n} field files")


if __name__ == "__main__":
    main()
