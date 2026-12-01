"""Tests for the field collector's parsers and the field -> model pipeline (no network).

  python3 tests/test_fields.py
"""
import gzip, json, os, random, shutil, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import fetch_fields as ff


def ok(cond, msg):
    if not cond: raise AssertionError(msg)
    print("ok ", msg)


# lpga.com shapes (as used by update_lpga.py)
res = {"entries": [{"entryId": 11, "position": "T5", "scores": [70, "71"], "player": {"playerId": 9, "firstName": "A", "lastName": "B"}},
                   {"entryId": 12, "position": "CUT", "scores": [75, 76], "player": {"playerId": 104972, "firstName": "Carolina", "lastName": "Chacarra"}}]}
ps = ff.parse_lpga_results(res)
ok(len(ps) == 2 and ps[0]["rounds"]["2"]["score"] == 71 and ps[0]["name"] == "A B", "lpga.com results -> players and round scores")
card = {"result": {"scorecards": [{"holes": [{"par": 4}] * 18, "scores": [{"holeNum": h, "score": 4 if h != 3 else 3} for h in range(1, 19)]}]}}
par, holes = ff.parse_lpga_card(card)
ok(len(par) == 18 and holes[2] == 3 and sum(holes) == 71, "lpga.com scorecard -> 18 holes")

# ESPN core linescores: rounds with and without nested holes
ls = {"items": [{"value": 70, "period": 1, "teeTime": "2026-08-13T13:10Z", "linescores": [{"period": h, "value": 4 if h > 2 else 3} for h in range(1, 19)]},
                {"value": 73, "period": 2, "linescores": []}, {"value": 0, "period": 3}]}
r = ff.parse_espn_linescores(ls)
ok(r["1"]["score"] == 70 and len(r["1"]["holes"]) == 18 and "holes" not in r["2"] and "3" not in r and r["1"]["tee"], "ESPN linescores -> rounds, holes, tee time")

# GolfBox: individual and team layouts, scores as objects
ind = {"Entries": {"E1": {"FirstName": "Ana", "LastName": "Ruiz", "MemberID": "77", "Rounds": {"R1": {"HoleScores": {f"H{h}": {"Score": {"Value": 4}} for h in range(1, 19)}},
                                                                                             "R2": {"HoleScores": {f"H{h}": {"Value": "5"} for h in range(1, 19)}}}}}}
team = {"Classes": {"C1": {"Leaderboard": {"Teams": {"T1": {"Name": "Spain", "Rounds": {"R1": {"EntryRounds": {"E9": {"Name": "Carolina Lopez-Chacarra Coto", "HoleScores": {f"H{h}": 4 for h in range(1, 19)}}}}}}}}}}}
g1, g2 = ff.walk_golfbox(ind), ff.walk_golfbox(team)
ok(len(g1) == 1 and g1[0]["rounds"]["1"]["score"] == 72 and g1[0]["rounds"]["2"]["score"] == 90, "GolfBox individual leaderboard")
ok(len(g2) == 1 and g2[0]["rounds"]["1"]["score"] == 72 and "Chacarra" in g2[0]["name"], "GolfBox team leaderboard (player inside team)")

# Golfstat embedded scorecard HTML
row = lambda lab, v: "<tr><td>" + lab + "</td>" + "".join(f"<td>{x}</td>" for x in v) + "</tr>"
nine = [4, 4, 3, 5, 4, 4, 3, 5, 4]
html = "<table>" + row("Hole", list(range(1, 10)) + ["Out"] + list(range(10, 19)) + ["In", "Tot"]) + row("Par", nine + [36] + nine + [36, 72]) + \
       row("Score", [3] + nine[1:] + [35] + nine + [36, 71]) + "</table><table>" + row("Par", nine + [36] + nine + [36, 72]) + row("Score", nine + [36] + nine + [36, 72]) + "</table>"
par, rounds = ff.parse_golfstat_cards(html)
ok(len(par) == 18 and rounds["1"]["score"] == 71 and rounds["2"]["score"] == 72, "Golfstat scorecards HTML -> par and two rounds")
# current Golfstat layout: <div> cells, rounds newest first, tee time in the round header
cell = lambda v: "".join(f'<div style="display:inline-block">{x}</div>' for x in v)
drow = lambda lab, v: f'<div><div style="display:inline-block">{lab}</div>{cell(v)}</div>'
card = lambda rn, tee, sc: (f'<div><div style="display:inline-block">Round: {rn} - Eagle Creek - UCF Challenge - Tee Time: {tee} - Start Hole: 1</div></div>'
                            + drow("Hole", list(range(1, 10)) + ["OUT"] + list(range(10, 19)) + ["IN", "TOT"])
                            + drow("Yardage", [400] * 9 + [3600] + [400] * 9 + [3600, 7200])
                            + drow("Par", nine + [36] + nine + [36, 72]) + drow("Score", sc[:9] + [sum(sc[:9])] + sc[9:] + [sum(sc[9:]), sum(sc)])
                            + drow("To Par", ["E"] * 21))
html2 = '<div>Carolina Lopez-Chacarra (Wake Forest - Player 4 ) -</div>' + card(2, "8:45", [3] + nine[1:] + nine) + card(1, "10:18", nine + nine[:8] + [6])
par2, r2 = ff.parse_golfstat_cards(html2)
ok(len(par2) == 18 and r2["2"]["score"] == 71 and r2["1"]["score"] == 74 and r2["2"]["tee"] == "T08:45" and r2["1"]["holes"][17] == 6, "Golfstat div-layout cards -> rounds by header number, tee times")
anwa = {"data": {"player": [
    {"id": "1", "full_name": "Lottie Woad", "pos": "1", "round1": {"total": 68, "roundStatus": "Finished", "scores": [3, 4, 3, 4, 4, 3, 4, 3, 5, 4, 3, 4, 4, 4, 4, 4, 3, 5]},
     "round3": {"total": None, "roundStatus": "Playing", "scores": [4, 4, 4] + [None] * 15}},
    {"id": "2", "full_name": "Carolina Lopez-Chacarra", "pos": "T9", "round1": {"total": 70, "roundStatus": "Finished", "scores": [4] * 16 + [3, 3]}}]}}
ap = ff.parse_anwa_feed(anwa)
ok(len(ap) == 2 and ap[0]["rounds"]["1"]["score"] == 68 and "3" not in ap[0]["rounds"] and sum(ap[1]["rounds"]["1"]["holes"]) == 70, "ANWA scoring feed -> finished rounds only, with holes")
hist = {"history": {"data": [{"position": "1", "name": "Rose Zhang", "round1": "66", "round2": "65", "round3": "76", "round4": ""},
                             {"position": "MC", "name": "Carolina Lopez-Chacarra", "round1": "76", "round2": "78", "round3": "", "round4": ""}]}}
hp = ff.parse_anwa_history(hist)
ok(len(hp) == 2 and hp[0]["rounds"]["3"]["score"] == 76 and set(hp[1]["rounds"]) == {"1", "2"}, "ANWA past-results feed -> round totals, missed cuts keep two rounds")
let = json.load(open(os.path.join(HERE, "fixtures_let_scores_sample.json")))
lpar, lp = ff.parse_let_scores(let)
ok(len(lpar) == 18 and len(lp) == 2 and lp[0]["name"] == "Carolina Chacarra" and lp[0]["rounds"]["2"]["score"] == 65 and sum(lp[0]["rounds"]["2"]["holes"]) == 65 and lp[0]["rounds"]["2"]["tee"] == "T08:18", "LET results feed -> players, holes, tee times (retirements dropped)")
ok(ff.to_int({"Score": {"Value": "3"}}) == 3 and ff.to_int("x") is None and ff.to_int(0) is None, "score extraction from nested shapes")

# pipeline: fake fields for her hole-by-hole events -> field_stats -> model (in a temp copy of the project)
tmp = tempfile.mkdtemp()
try:
    for d in ("scripts", "data", "raw"):
        shutil.copytree(os.path.join(ROOT, d), os.path.join(tmp, d), ignore=shutil.ignore_patterns("field", "__pycache__"))
    import csv
    holes = {}
    for h in csv.DictReader(open(os.path.join(ROOT, "data", "holes.csv"))):
        if h["team_score"] != "Y": holes.setdefault((h["event_id"], h["round"]), {})[int(h["hole"])] = int(h["par"])
    rng = random.Random(1); os.makedirs(os.path.join(tmp, "raw", "field"))
    evs = sorted({k[0] for k in holes})[:25]
    for eid in evs:
        rounds = sorted(r for (e, r) in holes if e == eid)
        par = [holes[(eid, rounds[0])][i] for i in range(1, 19)]
        diff = [rng.choice([-0.2, 0, 0.1, 0.3, 0.5]) for _ in range(18)]
        names = ["Lottie Woad", "Woad, Lottie", "Carla Tejedo", "Rose Zhang"] + [f"Player Number{i}" for i in range(36)]
        players = [{"id": str(i), "name": names[i], "rounds": {r: (lambda hs: {"score": sum(hs), "holes": hs, "tee": f"2025-05-0{r}T{12 + i % 8:02d}:{(i * 7) % 60:02d}Z"})([max(2, round(p + d + rng.gauss(0, 0.8))) for p, d in zip(par, diff)]) for r in rounds}} for i in range(40)]
        players.append({"id": "5201213", "name": "Carolina Lopez-Chacarra", "rounds": {r: {"score": 72, "tee": f"2025-05-0{r}T13:00Z"} for r in rounds}})
        with gzip.open(os.path.join(tmp, "raw", "field", eid + ".json.gz"), "wt") as f:
            json.dump({"event_id": eid, "source": "test", "par": par, "players": players}, f)
    env = dict(os.environ, CC_RAW=os.path.join(tmp, "raw"))
    out = subprocess.run([sys.executable, os.path.join(tmp, "scripts", "field_stats.py")], env=env, capture_output=True, text=True, cwd=tmp)
    ok("25 events stored" in out.stdout + out.stderr, "field_stats summarises stored fields: " + (out.stdout + out.stderr).strip())
    fr = list(csv.DictReader(open(os.path.join(tmp, "data", "field_rounds.csv"))))
    ok(fr and all(r["sg_field"] != "" for r in fr), f"field_rounds.csv has her strokes gained vs field ({len(fr)} rounds)")
    h2h = json.load(open(os.path.join(tmp, "data", "field_h2h.json")))
    ok("l woad" in h2h and len(h2h["l woad"]["ev"]) == 25, "head-to-head merges 'Lottie Woad' and 'Woad, Lottie' into one player")
    ok(any(r["her_wave"] for r in fr), "her early/late draw is worked out from tee times")
    summ = json.load(open(os.path.join(tmp, "data", "field_summary.json")))
    ok(summ["bounce"] and all(v["fc"] > 0 for v in summ["bounce"].values()), "field bounce-back rates per event")
    out = subprocess.run([sys.executable, os.path.join(tmp, "scripts", "model.py")], env=env, capture_output=True, text=True, cwd=tmp)
    m = json.load(open(os.path.join(tmp, "data", "model.json")))
    ok(m["field_active"] and "fld" in m["features"] and m["field_course"], f"model switches on the field term ({m['field_holes']} holes) and builds course hole difficulty")
finally:
    shutil.rmtree(tmp)
print("all field tests passed")
