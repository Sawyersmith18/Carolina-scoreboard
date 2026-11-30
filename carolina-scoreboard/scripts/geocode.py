"""Put a map pin on every course that does not have one yet, using OpenStreetMap's free Nominatim search.

  python scripts/geocode.py            # look up missing courses and save them to raw/venues.json
  python scripts/geocode.py --dry-run  # show what it would look up

Nominatim's rules: at most one request a second and a real User-Agent; this script follows both.
Check the result on the map: if a pin lands in the wrong place, fix the numbers in raw/venues.json
(right-click the course in Google Maps -> the first line is "lat, lon").
"""
import argparse, csv, json, os, time, urllib.parse, urllib.request
from common import ROOT, load_json, save_json, log

UA = "carolina-career-dashboard/1.0 (personal project; github.com)"


def lookup(q):
    url = "https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode({"q": q, "format": "json", "limit": 1})
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=30) as r:
        res = json.loads(r.read().decode())
    return (round(float(res[0]["lat"]), 4), round(float(res[0]["lon"]), 4), res[0].get("display_name", "")) if res else None


def main(dry):
    v = load_json("venues.json", {})
    coords = v.setdefault("coords", {})
    todo = {}
    with open(os.path.join(ROOT, "data", "events.csv"), encoding="utf-8") as f:
        for e in csv.DictReader(f):
            if e["course"] and e["course"] not in coords:
                todo[e["course"]] = e["location"]
    if not todo:
        log("every course already has a pin"); return
    for course, loc in todo.items():
        q = f"{course}, {loc}" if loc else course
        if dry:
            log(f"  would look up: {q}"); continue
        hit = lookup(q) or lookup(course + " golf")
        time.sleep(1.1)
        if hit:
            coords[course] = [hit[0], hit[1]]
            log(f"  + {course}: {hit[0]}, {hit[1]}  ({hit[2][:80]})")
        else:
            log(f"  ? {course}: not found; add it by hand to raw/venues.json -> coords")
    if not dry: save_json("venues.json", v)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true")
    main(ap.parse_args().dry_run)
