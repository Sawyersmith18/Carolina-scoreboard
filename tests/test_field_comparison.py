"""Offline regression tests for the dashboard field comparison widget."""
import gzip, json, os, sys, tempfile
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(__file__)), "scripts"))
# Explicit field comparison contract: independent of legacy model and H2H inputs.
import field_stats as fs
from unittest.mock import patch
assert fs.comparison_result("x", "1", 70, [71, 70, 75], 18, "test")["sg18"] == 2
assert fs.comparison_result("x", "1", 35, [36, 35, 40], 9, "test")["sg18"] == 4
assert fs.comparison_result("x", "1", 40, [35, 36, 37], 9, "test")["sg18"] == -8
assert fs.comparison_result("x", "1", 35, [35, 36, 34, 35], 9, "test")["pct"] == .5
assert fs.comparison_result("x", "1", 35, [36, 40], 9, "test") is None
assert fs.comparison_score({"score": 135}, 18) == 135
assert fs.comparison_score({"score": 65}, 9) == 65
assert fs.comparison_score({"score": 35}, 18) is None
assert fs.comparison_score({"score": 35, "holes": [4] * 8}, 9) is None
assert fs.comparison_length({"score": "51", "par": "33"}, {}, {}, None) == 9
assert fs.comparison_length({"score": "59", "par": "72"}, {}, {}, None) == 18
with tempfile.TemporaryDirectory() as t:
    os.makedirs(os.path.join(t, "data")); os.makedirs(os.path.join(t, "raw"))
    fixtures = {}
    paths = []
    for eid in ["full", "partial", "duplicate", "mismatch", "courses", "short", "cut"]:
        fixtures[(eid,"1")] = {"score": "35" if eid == "short" else "70", "par": "35" if eid == "short" else "72"}
        own = 35 if eid == "short" else 70
        players = [{"id":"self","name":"Subject","rounds":{"1":{"score":71 if eid == "mismatch" else own,"c":"A"}}}]
        players += [{"id":str(i),"name":f"Opponent {i}","rounds":{"1":{"score":own+i,"c":"A" if i<4 else "B"}}} for i in range(1,5)]
        if eid == "duplicate": players.append(players[-1])
        js = {"event_id":eid, "players":players}
        if eid == "partial": js["partial"] = True
        if eid == "cut": js.update(missing_cut=True,cut_after=2)
        if eid != "courses":
            for player in players:
                player["rounds"]["1"].pop("c",None)
        else: js["pars"] = {"A":[4]*18,"B":[4]*18}
        path = os.path.join(t,"raw",eid+".json.gz"); paths.append(path)
        with gzip.open(path,"wt") as f: json.dump(js,f)
    with open(os.path.join(t,"data","events.csv"),"w") as f:
        f.write("event_id,field_size\n"+"".join(e+",5\n" for e,_ in fixtures))
    with patch.object(fs,"ROOT",t),patch.object(fs,"RAW",os.path.join(t,"raw")),patch.object(fs,"GENERIC",True):
        c = fs.build_comparisons(fixtures,{},paths,[])
    by_id = {r["id"]:r for r in c["rounds"]}
    assert set(by_id) == {"full","courses","short"}, c
    assert by_id["courses"]["n"] == 3 and by_id["courses"]["sg18"] == 2
    assert by_id["short"]["sg18"] == 5 and by_id["full"]["sg18"] == 2.5
    assert len(c["excluded"]) == 4
print("all field-comparison contract tests passed")
