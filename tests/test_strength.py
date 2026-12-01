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
print("all strength tests passed")
