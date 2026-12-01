"""Tests for the rankings / entry-list parsers and the player ratings (no network).

  python3 tests/test_strength.py
"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import fetch_strength as fs
import ratings as rt


def ok(cond, msg):
    if not cond: raise AssertionError(msg)
    print("ok ", msg)


# Rolex Rankings list (shape of /core/rankings/list)
js = {"week": {"id": 1232, "publish_date": "2025-08-04"},
      "list": {"items": [{"id": 5394, "name_first": "Nelly", "name_last": "Korda", "country_code": "USA", "rank": 1, "points_average": 12.33},
                         {"id": 12313, "name_first": "Carolina", "name_last": "Lopez-Chacarra", "country_code": "ESP", "rank": 641, "points_average": 0.1},
                         {"id": 1, "name_first": "No", "name_last": "Rank", "rank": None}]}}
wk, rows = fs.parse_rolex(js)
ok(wk == "2025-08-04" and len(rows) == 2 and rows[0] == ["Nelly Korda", "USA", 1, 12.33], "Rolex list -> week and ranked rows")
R = rt.Rolex({"week": wk, "rows": rows})
ok(R.get("Korda, Nelly") == (1, 12.33) and R.get("Carolina López-Chacarra Coto") == (641, 0.1), "Rolex lookup by name across spellings")
R2 = rt.Rolex({"week": "x", "rows": [["Hyojoo Kim", "KOR", 7, 7.1]]})
ok(R2.get("Hyo Joo Kim") == (7, 7.1), "Rolex lookup when a name is split differently")

# lpga.com statstable rows (Race to CME Globe, one tournament)
st = {"result": {"rows": [{"fields": [{"fieldName": "cme_points_rank", "value": 1},
                                      {"fieldName": "PlayerId", "value": 1, "player": {"firstName": "Hyo Joo", "lastName": "Kim"}},
                                      {"fieldName": "cme_points", "value": 500}]},
                          {"fields": [{"fieldName": "cme_points_rank", "value": 2},
                                      {"fieldName": "PlayerId", "value": 2, "player": {"firstName": "Nelly", "lastName": "Korda"}},
                                      {"fieldName": "cme_points", "value": 320}]}]}}
ok(fs.parse_cme_rows(st) == [["Hyo Joo Kim", 1, 500], ["Nelly Korda", 2, 320]], "CME statstable -> name, rank, points")

# LET round-1 feed before play: names only
draw = {"scores": {"scores_entry": [{"name": "Anna Huang (CAN)", "score_R1": ""}, {"name": "Carolina Lopez-Chacarra (ESP)"}]}}
ok(fs.parse_let_draw(draw) == ["Anna Huang", "Carolina Lopez-Chacarra"], "LET draw -> entry list")

# name keys
ok(rt.key("Lopez-Chacarra, Carolina") == "HER" and rt.key("Carolina López-Chacarra Coto") == "HER", "her name in every spelling")
ok(rt.key("Lottie Woad (a)") == rt.key("Woad, Lottie") == "lottie woad", "amateur tag and Last, First")
ok(rt.h2h_key("Anna Huang") == "a huang", "head-to-head key matches field_stats")
# LPGA season stat table and Rolex event points
tab = {"result": {"title": "SG Total", "rows": [{"fields": [{"fieldName": "strokes_gained_rank", "value": 121},
        {"fieldName": "PlayerId", "player": {"firstName": "Carolina", "lastName": "Chacarra"}}, {"fieldName": "strokes_gained_putting_average", "value": 0.49}]}]}}
t = fs.parse_stat_table(tab)
ok(t["title"] == "SG Total" and t["rows"][0][0] == "Carolina Chacarra" and t["rows"][0][1]["strokes_gained_putting_average"] == 0.49, "LPGA stat table -> name and values")
ev = {"event": {"tournament_name": "The Standard Portland Classic", "tour": "LPGA", "start_date": "2026-08-13"},
      "list": {"items": [{"pos": "1", "sort_pos": 1, "points": 31.5}, {"pos": "2T", "sort_pos": 2, "points": 15.75}]}}
e = fs.parse_event_points(ev)
ok(e["tour"] == "LPGA" and e["points"][1] == [2, "2T", 15.75], "Rolex event detail -> points by finishing position")

# travel distance
import insights
ok(abs(insights.km((40.4, -3.7), (41.9, -87.6)) - 6730) < 60, "Madrid to Chicago is about 6,730 km")
# LET member list: world ranks of every ranked member
mem = {"MEMBERS": {"PLAYER": [{"FORENAME_1": "Carolina", "SURNAME": "Lopez Chacarra", "FULL_NAME": "Carolina Chacarra", "NAT": "ESP", "OWGR": "321"},
                              {"FORENAME_1": "Carla", "SURNAME": "Tejedo Mulet", "FULL_NAME": "Carla Tejedo Mulet", "NAT": "ESP", "OWGR": "160"},
                              {"FORENAME_1": "No", "SURNAME": "Rank", "FULL_NAME": "No Rank", "OWGR": ""}]}}
rows = fs.parse_let_members(mem)
ok(rows == [["Carla Tejedo Mulet", "ESP", 160, None], ["Carolina Lopez Chacarra", "ESP", 321, None]], "LET member list -> ranked members")
ok(rt.Rolex({"week": "w", "rows": rows}).get("Carolina López-Chacarra") == (321, None), "her rank found in the LET list")
# LPGA profile rank, profile links
ok(fs.parse_world_rank('..\\"worldRank\\":321,\\"worldRankImage') == 321 and fs.parse_world_rank('"worldRank":1,') == 1, "world rank from an LPGA profile")
links = fs.parse_profile_links({"result": {"rows": [{"fields": [{"player": {"firstName": "Nelly", "lastName": "Korda", "profileLink": {"href": "/athletes/nelly-korda/98350/overview"}}}]}]}})
ok(links == {"Nelly Korda": "/athletes/nelly-korda/98350/overview"}, "profile links from a stat table")

# a browser-saved Rolex snapshot dropped in raw/rolex_inbox is imported (run in a scratch raw folder)
import gzip, json, subprocess, tempfile, shutil
tmp = tempfile.mkdtemp()
os.makedirs(os.path.join(tmp, "rolex_inbox"))
json.dump({"points": []}, open(os.path.join(tmp, "rankings.json"), "w"))
snap = {"week": "2026-11-30", "rows": [["Nelly Korda", "USA", 1, 12.33], ["Carolina Chacarra", "ESP", 321, 0.38]],
        "player": {"id": 12313}, "her": [{"id": 6200, "year": 2026, "week": 33, "points": 0.96}],
        "events": {"6200": {"name": "Portland", "tour": "LPGA", "points": [[1, "1", 31.5]]}}}
with gzip.open(os.path.join(tmp, "rolex_inbox", "rolex_snapshot_2026-11-30.json.gz"), "wt") as g: json.dump(snap, g)
r = subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, 'scripts'); import fetch_strength as f; f.import_rolex_inbox()"],
                   cwd=ROOT, env={**os.environ, "CC_RAW": tmp}, capture_output=True, text=True)
wk = json.load(gzip.open(os.path.join(tmp, "rolex_weeks", "2026-11-30.json.gz"), "rt"))
rk = json.load(open(os.path.join(tmp, "rankings.json")))
ev = json.load(open(os.path.join(tmp, "rolex_events.json")))
ok(len(wk["rows"]) == 2 and rk["points"][0]["rank"] == 321 and ev["events"]["6200"]["points"][0][2] == 31.5
   and os.path.exists(os.path.join(tmp, "rolex_inbox", "done_rolex_snapshot_2026-11-30.json.gz")), "Rolex snapshot imported from the inbox")
shutil.rmtree(tmp)
print("all strength tests passed")
