"""Refresh world rankings from the Rolex Rankings site's own JSON (the one its pages load).

  her weekly history  /core/player/ranking?id=12313&count=200 -> raw/rankings.json (system Rolex)
  Spanish contenders  same endpoint for each rival in raw/olympics.json  -> their current rank
Run: python3 scripts/fetch_rankings.py
"""
import re
from common import get_json, load_json, save_json, log

BASE = "https://www.rolexrankings.com"
HER = 12313


def history(pid, count=200):
    js = get_json(f"{BASE}/core/player/ranking?id={pid}&count={count}", referer=f"{BASE}/players/{pid}")
    return [i for i in js.get("list", {}).get("items", []) if i.get("rank")]


def main():
    try:
        items = history(HER)
    except Exception as ex:   # noqa: BLE001
        log(f"rankings: could not read the Rolex Rankings ({ex})"); return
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
