"""One command to bring the dashboard up to date after she plays.

  python scripts/update.py                 # LPGA + majors + LET for this season, then rebuild
  python scripts/update.py --season 2027
  python scripts/update.py --dry-run       # show what is new, change nothing
  python scripts/update.py --only let      # or: --only lpga

Steps
  1. update_lpga.py  ESPN finds her new LPGA/major starts; lpga.com adds hole-by-hole and prize money
  2. update_let.py   the LET's scoring feed adds new LET starts with putts, fairways, greens, strokes gained
  3. build_data.py   rebuilds data/*.csv from raw/
  4. build_site.py   rebuilds site/data/dashboard-data.js and the single-file dist/index.html
  5. geocode.py      (only if a new course appeared) looks up its map pin
  6. weather.py      adds the weather for events not yet stored (Open-Meteo, no key)
  7. fetch_fields.py every player's scores for events not yet stored (lpga.com, ESPN, GolfBox, Golfstat)
  8. field_stats.py  field averages per round and per hole -> data/field_rounds.csv, data/field_holes.csv
  9. fetch_rankings  her current Rolex ranking -> raw/rankings.json
 10. fetch_strength  Rolex Rankings at the time of each event, CME points, entry lists of her next starts
 11. ratings.py      rates every player in the stored fields; field strength; the rated entry lists
 12. model.py        refits the prediction model (data/model.json) with the new rounds and weather
 7b. fetch_teetimes tee times and playing partners (past pro events once; her next start every run)
 13. skill.py        tracks every player's level with its uncertainty, fits the field engine, back-tests both (data/skill.json)
Nothing needs a key or an account. Uses only the Python standard library (3.9+).
"""
import argparse, os, subprocess, sys
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)


def step(*args):
    print("$ python", " ".join(args), flush=True)
    r = subprocess.run([sys.executable, os.path.join(HERE, args[0]), *args[1:]])
    if r.returncode: sys.exit(r.returncode)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--season", type=int, default=date.today().year)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--only", choices=["lpga", "let"])
    ap.add_argument("--field-minutes", type=float, default=25, help="time budget for collecting fields (0 = skip)")
    ap.add_argument("--no-lpga-com", action="store_true", help="skip lpga.com scorecards (ESPN only)")
    a = ap.parse_args()
    import update_lpga, update_let
    new = []
    if a.only in (None, "lpga"):
        print(f"LPGA and majors, {a.season}", flush=True)
        new += update_lpga.run(a.season, a.dry_run, not a.no_lpga_com)
    if a.only in (None, "let"):
        print(f"Ladies European Tour, {a.season}", flush=True)
        new += update_let.run(a.season, a.dry_run)
    if a.dry_run:
        print(f"{len(new)} new event(s); dry run, nothing written."); return
    step("build_data.py")
    if new: step("geocode.py")
    step("build_data.py")
    step("weather.py")
    subprocess.run([sys.executable, os.path.join(HERE, "fetch_rankings.py")])
    if a.field_minutes > 0:
        r = subprocess.run([sys.executable, os.path.join(HERE, "fetch_fields.py"), "--max-minutes", str(a.field_minutes)])
        if r.returncode: print("! field collection failed; carrying on with what is stored", flush=True)
    step("import_clippd.py")
    subprocess.run([sys.executable, os.path.join(HERE, "fetch_teetimes.py")])   # her groups in past events and her next tee times; never fatal
    step("field_stats.py")
    r = subprocess.run([sys.executable, os.path.join(HERE, "fetch_strength.py")])
    if r.returncode: print("! rankings/entry lists not refreshed; carrying on with what is stored", flush=True)
    step("ratings.py")
    step("insights.py")
    step("model.py")
    step("skill.py")
    step("build_planner.py")
    step("build_site.py")
    print(f"Done: {len(new)} new event(s). Open dist/index.html (or site/index.html).")


if __name__ == "__main__":
    main()
