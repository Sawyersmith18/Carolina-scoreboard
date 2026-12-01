"""Refresh world rankings.

The Rolex Rankings site refuses GitHub's servers, so the weekly run reads the same numbers where the tours
republish them:
  her rank            her LPGA.com profile page ("worldRank")         -> raw/rankings.json (system Rolex)
  Spanish contenders  the LET member list (OWGR = Rolex rank, by name) -> raw/olympics.json
If the Rolex site does answer (e.g. run from your own computer), its full weekly history is used instead.
Run: python3 scripts/fetch_rankings.py
"""
import re, unicodedata
from datetime import date, timedelta
from common import get_json, get_text, load_json, save_json, log

LPGA_PROFILE = "https://www.lpga.com/athletes/carolina-chacarra/104972/overview"
LET_MEMBERS = "https://api.euro.ocs-software.com/let/cache/let/profiles/index_LET"


def _toks(n):
    return re.sub(r"[^a-z ]", " ", unicodedata.normalize("NFKD", n or "").encode("ascii", "ignore").decode().lower()).split()


def _key(n):
    t = _toks(n)
    return (t[0], t[-1]) if len(t) >= 2 else tuple(t)


def from_tours():
    """This week's ranks from the tours' own pages: hers from LPGA.com, everyone's from the LET member list."""
    wk = (date.today() - timedelta(days=date.today().weekday())).isoformat()
    her = None
    try:
        m = re.search(r'worldRank\\?"\s*:\s*(\d+)', get_text(LPGA_PROFILE))
        if m: her = int(m[1])
    except Exception as ex:   # noqa: BLE001
        log(f"rankings: LPGA profile not readable ({ex})")
    let = {}
    try:
        for p in (get_json(LET_MEMBERS, referer="https://ladieseuropeantour.com/players").get("MEMBERS") or {}).get("PLAYER") or []:
            if str(p.get("OWGR") or "0").isdigit() and int(p.get("OWGR") or 0) > 0:
                first = _toks(p.get("FORENAME_1", ""))[:1]
                for nm in (p.get("FULL_NAME", ""), f"{p.get('FORENAME_1', '')} {p.get('SURNAME', '')}"):
                    let[_key(nm)] = int(p["OWGR"])
                for t in _toks(p.get("SURNAME", "")) + _toks(p.get("PLAY_SURNAME", "")):   # each surname word, for "Tejedo" vs "Tejedo Mulet"
                    if first: let.setdefault((first[0], t), int(p["OWGR"]))
    except Exception as ex:   # noqa: BLE001
        log(f"rankings: LET member list not readable ({ex})")
    if her is None: her = let.get(("carolina", "chacarra"))
    return wk, her, let


def update_from_tours():
    wk, her, let = from_tours()
    if her is None and not let: return
    if her is not None:
        rk = load_json("rankings.json", {"points": []})
        if not any(p["system"] == "Rolex" and p["date"] == wk for p in rk["points"]):
            rk["points"] = sorted(rk["points"] + [{"date": wk, "system": "Rolex", "rank": her, "avg": None,
                                                    "src": "Rolex Ranking as shown on her LPGA.com profile", "url": LPGA_PROFILE}], key=lambda p: (p["system"], p["date"]))
            save_json("rankings.json", rk); log(f"rankings: Rolex {her} for the week of {wk} (from LPGA.com)")
    o = load_json("olympics.json", {})
    if o:
        before = json_dump(o)
        if her is not None: o.setdefault("her", {}).update(rolex=her, as_of=wk)
        for r in o.get("rivals", []):
            t = _toks(r.get("name", ""))
            hit = next((let[(t[0], w)] for w in t[1:] if (t[0], w) in let), None) if t else None
            if hit: r["rolex"], r["as_of"] = hit, wk
        if json_dump(o) != before: save_json("olympics.json", o); log("rankings: Olympic contenders refreshed (LET member list)")


def json_dump(o):
    import json
    return json.dumps(o, sort_keys=True)

BASE = "https://www.rolexrankings.com"
HER = 12313


def history(pid, count=200):
    js = get_json(f"{BASE}/core/player/ranking?id={pid}&count={count}", referer=f"{BASE}/players/{pid}")
    return [i for i in js.get("list", {}).get("items", []) if i.get("rank")]


def main():
    try:
        items = history(HER)
    except Exception as ex:   # noqa: BLE001
        log(f"rankings: the Rolex Rankings site is not reachable ({str(ex)[-40:]}); using the tours' copies")
        update_from_tours(); return
    rk = load_json("rankings.json", {"points": []})
    have = {p["date"] for p in rk["points"] if p["system"] == "Rolex"}
    new = [{"date": i["publish_date"], "system": "Rolex", "rank": i["rank"], "avg": i.get("avg_points"), "src": "Rolex Rankings weekly ranking",
            "url": f"{BASE}/players/{HER}"} for i in items if i["publish_date"] not in have]
    if new:
        rk["points"] = sorted(rk["points"] + new, key=lambda p: (p["system"], p["date"]))
        save_json("rankings.json", rk); log(f"rankings: {len(new)} new week(s); latest Rolex {items[0]['rank']}")
    o = load_json("olympics.json", {})
    if o:
        o.setdefault("her", {}).update(rolex=items[0]["rank"], as_of=items[0]["publish_date"], avg=items[0].get("avg_points"))
        for r in o.get("rivals", []):
            m = re.search(r"players/(\d+)", r.get("url", ""))
            if not m: continue
            try:
                h = history(int(m[1]), 1)
                if h: r["rolex"], r["as_of"] = h[0]["rank"], h[0]["publish_date"]
            except Exception:   # noqa: BLE001
                pass
        save_json("olympics.json", o); log("rankings: Olympic contenders refreshed")


if __name__ == "__main__":
    main()
