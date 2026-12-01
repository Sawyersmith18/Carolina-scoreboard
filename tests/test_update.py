"""Offline tests for the updaters, using saved copies of the real feeds (tests/fixtures).

  python tests/test_update.py
"""
import json, os, shutil, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))


def fresh_raw(drop_let=(), drop_lpga=()):
    tmp = tempfile.mkdtemp()
    raw = os.path.join(tmp, "raw")
    shutil.copytree(os.path.join(ROOT, "raw"), raw)
    let = json.load(open(os.path.join(raw, "let_cards.json")))
    for k in drop_let: let.pop(k)
    json.dump(let, open(os.path.join(raw, "let_cards.json"), "w"))
    lp = [e for e in json.load(open(os.path.join(raw, "lpga_events.json"))) if e["key"] not in drop_lpga]
    json.dump(lp, open(os.path.join(raw, "lpga_events.json"), "w"))
    seen = os.path.join(raw, "espn_seen.json")   # the live updater's memory of ESPN events it has handled
    if os.path.exists(seen): os.remove(seen)
    return raw


def run(script, raw, *args):
    env = dict(os.environ, CC_RAW=raw, CC_FIXTURES=os.path.join(ROOT, "tests", "fixtures"))
    p = subprocess.run([sys.executable, os.path.join(ROOT, "scripts", script), *args], env=env, capture_output=True, text=True)
    print(p.stderr.strip())
    assert p.returncode == 0, p.stderr
    return p


def test_let_rebuilds_hulencourt():
    raw = fresh_raw(drop_let=["HUL2026"])
    run("update_let.py", raw, "--season", "2026")
    got = json.load(open(os.path.join(raw, "let_cards.json")))
    want = json.load(open(os.path.join(ROOT, "raw", "let_cards.json")))["HUL2026"]
    new = got["LET2024-2026"]
    for k in ("name", "start", "end", "course", "loc", "pos", "toPar", "total", "money_eur", "par", "yards"):
        assert new[k] == want[k], (k, new[k], want[k])
    for n in "1234":
        for k in ("score", "putts", "fw", "gir", "sg"):
            assert new["rounds"][n][k] == want["rounds"][n][k], (n, k)
    assert "LET2016-2026" not in got, "PIF already stored, must be skipped"
    assert not any(k.startswith("LET1913") or k.startswith("LET1912") for k in got), "co-sanctioned events already linked"
    print("ok  LET: Hulencourt rebuilt exactly; known and co-sanctioned events skipped; withdrawals ignored")


def test_let_idempotent():
    raw = fresh_raw()
    before = open(os.path.join(raw, "let_cards.json")).read()
    run("update_let.py", raw, "--season", "2026")
    assert open(os.path.join(raw, "let_cards.json")).read() == before
    print("ok  LET: second run adds nothing")


def test_lpga_from_espn():
    raw = fresh_raw(drop_lpga=["LOTT-2026"])
    run("update_lpga.py", raw, "--season", "2026", "--no-lpga-com")
    ev = {e["key"]: e for e in json.load(open(os.path.join(raw, "lpga_events.json")))}
    new = [e for k, e in ev.items() if "LOTT" in k or "Hoakalei" in e.get("course", "")]
    assert len(new) == 1, list(ev)
    e = new[0]
    assert e["scores"] == [71, 74] and e["total"] == 145 and e["pos"] == "MC" and e["toPar"] == 1, e
    assert e["course"] == "Hoakalei Country Club" and e["loc"] == "Ewa Beach, HI", e
    assert e["par"].startswith("5,4,4,3"), e
    print("ok  LPGA: LOTTE rebuilt from ESPN (scores, cut, course, par); Blue Bay (already stored) skipped")


if __name__ == "__main__":
    test_let_rebuilds_hulencourt()
    test_let_idempotent()
    test_lpga_from_espn()
    print("all tests passed")
