"""The season planner's event list: every announced 2027 event a player could pick -> scripts/planner_2027.json

Only announced events go in (LPGA, Epson Tour, LET, LET Access Series, WAPT, NXXT and U.S. Women's Open qualifying). When a tour adds dates, put them in the matching raw/schedule_*.json file
and run this again. A file marked "provisional" keeps its tour's note on the page.
The file lives in scripts/ so Caroline's build, which copies the shared scripts, gets the same list.

  python scripts/build_planner.py
"""
import json, os, re
from common import ROOT, RAW, log

SEASON = 2027
OUT = os.path.join(ROOT, "scripts", f"planner_{SEASON}.json")
TOURS = [   # key, label, source file (raw/), note when nothing is announced yet
    ("LPGA", "LPGA Tour", f"schedule_{SEASON}.json", None),
    ("Epson", "Epson Tour", "schedule_epson.json", None),
    ("LET", "Ladies European Tour", f"schedule_let_{SEASON}.json", None),
    ("LETAS", "LET Access Series", f"schedule_letas_{SEASON}.json", "Three 2027 events are confirmed so far. The LET Access Series (LETAS) says the full schedule comes out in late January."),
    ("WAPT", "ANNIKA Women's All Pro Tour", f"schedule_wapt_{SEASON}.json", "2027 dates are added when the WAPT releases its schedule."),
    ("NXXT", "NXXT Women's Pro Tour", f"schedule_nxxt_{SEASON}.json", "2027 dates are added when the NXXT releases its schedule."),
    ("USWOQ", "U.S. Women's Open qualifying", f"schedule_uswoq_{SEASON}.json", "Qualifying sites and dates are added when the USGA announces them (it named the 2026 sites in February)."),
]


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", (s or "").lower()).strip("-")[:40]


TZ_BY_PLACE = {"England": "Europe/London", "Scotland": "Europe/London", "South Korea": "Asia/Seoul", "Japan": "Asia/Tokyo",
               "China": "Asia/Shanghai", "Saudi Arabia": "Asia/Riyadh", "Spain": "Europe/Madrid", "France": "Europe/Paris"}


def tz_of(lat, lon, loc=None, cache={}):
    """The IANA time zone at a venue (for the planner's jet-lag legs): from the pin, else from the country; None if unknown."""
    if lat is None or lon is None:
        return next((z for k, z in TZ_BY_PLACE.items() if loc and loc.strip().endswith(k)), None)
    if "tf" not in cache:
        try:
            from timezonefinder import TimezoneFinder
            cache["tf"] = TimezoneFinder()
        except ImportError:
            cache["tf"] = None
    return cache["tf"].timezone_at(lat=lat, lng=lon) if cache["tf"] else None


def main():
    tours, events = [], []
    # Preserve existing zones when the optional timezonefinder dependency is absent.
    old = json.load(open(OUT, encoding="utf-8")) if os.path.exists(OUT) else {}
    zones = {(e["lat"], e["lon"]): e.get("tz") for e in old.get("events", []) if e["lat"] is not None}
    for key, label, fn, later in TOURS:
        p = os.path.join(RAW, fn)
        js = json.load(open(p, encoding="utf-8")) if os.path.exists(p) else {}
        evs = [e for e in js.get("events", []) if str(e.get("d", "")).startswith(str(SEASON))]
        for e in evs:
            events.append({"key": e.get("key") or f"{key}-{e['d']}-{slug(e['ev'])}", "tour": key, "ev": e["ev"], "d": e["d"], "end": e.get("end") or e["d"],
                           "course": e.get("course"), "loc": e.get("loc"), "lat": e.get("lat"), "lon": e.get("lon"),
                           "purse": e.get("purse"), "type": e.get("type"), "tbc": bool(e.get("tbc")), "rounds": e.get("rounds"),
                           "tz": e.get("tz") or tz_of(e.get("lat"), e.get("lon"), e.get("loc")) or zones.get((e.get("lat"), e.get("lon")))})
            if e.get("last_course"): events[-1]["last_course"] = e["last_course"]   # last year's host, shown while this year's is TBC
        tours.append({"key": key, "label": label, "n": len(evs), "src": js.get("src"), "url": js.get("url"),
                      "note": later if (later and (not evs or js.get("provisional"))) else None, "provisional": bool(js.get("provisional"))})
        if js.get("undated"):
            tours[-1]["undated"] = js["undated"]
    events.sort(key=lambda e: (e["d"], e["tour"], e["ev"]))
    out = {"season": SEASON, "tours": tours, "events": events}
    if old != out:
        with open(OUT, "w", encoding="utf-8") as f: json.dump(out, f, ensure_ascii=False, indent=1)
    log(f"planner: {len(events)} announced {SEASON} events (" + ", ".join(f"{t['key']} {t['n']}" for t in tours) + ")")


if __name__ == "__main__":
    main()
