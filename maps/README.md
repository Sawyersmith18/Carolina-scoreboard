# Hole maps

Real hole shapes (fairways, greens, bunkers, tees, water) for every course Carolina or Caroline has played,
drawn in Course history → Course map on both dashboards. Map data © OpenStreetMap contributors, ODbL.

| File | What it is |
|---|---|
| `requests.csv` | Every course from both players' results, with location, her card pars and median card yardage per hole. Rebuilt each run. |
| `hole_maps.csv` | The shapes: `course, hole, kind, near, pts, source`, points in yards from the course centre (x east, y north). Same format as SawyerGolf's `pro_hole_maps.csv`. |
| `report.csv` | One row per course: `ok`, `partial`, `mismatch` or `none`, why, and how well the holes fit her scorecard (`card_fit`, `nines`). |
| `fixes.json` | Hand corrections, each with a reason (see below). |

## How it runs

`.github/workflows/hole-maps.yml` (Actions → Hole maps) runs every Wednesday, by hand, and whenever
`fixes.json` or the map scripts change. It:

1. Lists every course from this repo's `data/` and Caroline's (`scripts/map_requests.py`).
2. Looks each one up in OpenStreetMap (`scripts/osm_hole_maps.py`): the course area near its location or by name,
   the numbered holes inside it, and the features near each hole. Courses already mapped and matching her card are
   kept, so a normal run only fetches new or unresolved courses, and a failed fetch never replaces a working map.
3. Checks every course against her scorecard. Maps run from the back tee and she plays shorter tees, so the test is
   the pattern: each hole within 15% of the course-wide ratio of map length to card yards. Where one area holds
   several courses, it keeps the routing that fits her card; where the nines are numbered the other way round, it
   says so.
4. Commits `maps/`. The next dashboard build picks the shapes up (`scripts/hole_maps.py`). A map is drawn only when
   at least 70% of holes fit her card (or, with no yardages, the par 3s line up). Courses without a usable map draw
   each hole straight at the card length.

## Adding a course

Nothing to do: once a new event is in either player's results, the next Wednesday run looks its course up.
To do it straight away, run Actions → Hole maps → Run workflow, then rebuild the dashboard.

## When a course is missing or wrong

Look it up in `report.csv`:

- **none, "took over 5 minutes"**: skipped so one slow course doesn't hold up the rest; every run tries it again.
- **none, "no holes are drawn in OpenStreetMap"**: the course outline exists but nobody has mapped its holes.
  The map can come from somewhere else (for example BlueGolf hole maps), or the holes can be traced in OpenStreetMap.
- **none, "no golf course area found"**: the search didn't find it. Add exact coordinates or a better name to
  `fixes.json`: `"Course name": {"lat": 36.07, "lon": -79.79, "search": "Name as OpenStreetMap has it", "why": "..."}`.
- **Wrong course matched, and a better name doesn't fix it**: find the course on openstreetmap.org, click its outline,
  and copy its id into `fixes.json`: `"Course name": {"osm": "way/123456", "why": "..."}`. That boundary is used as is.
- **mismatch**: the holes don't follow her card, so it is probably the wrong course of a resort, or a layout that
  has changed. Point it at the right one with `search`, or pick a routing with `"routing": "B"`.

Other entries in `fixes.json`: `"osm": "way/123"` forces the boundary, `"use": "Other course name"` draws another row's map (two names for one layout),
`"swap_nines": true` forces the nine swap, `"hide": "why"` keeps a map off the page, and `"skip": "why"` stops the
workflow looking a course up. Saving `fixes.json` starts the workflow.

## What is stored

Only course shapes: `hole_maps.csv` keeps hole lines and golf features (tees, fairways, greens, bunkers, water) as
points in yards from the course centre, with where each hole came from noted once per hole. The workflow's
OpenStreetMap downloads of the surrounding area (roads, buildings) are read and deleted straight away; only the
course boundaries and name lookups stay in the workflow's cache, which GitHub drops after 7 days without a run.
`requests.csv` holds course names, locations and her card pars and yardages; nothing else about either player.

## Other sources and batches

- `hole_maps_batch_*.csv` / `report_batch_*.csv`: the same OpenStreetMap output, fetched by another run (batch B: the golf
  stats project, December 2026). The weekly workflow skips the courses in `requests_batch_b.csv`; the build reads every batch.
- `bluegolf.json` and `bluegolf_hole_maps_*.csv`: BlueGolf tee, dogleg and green positions, looked up in a browser
  (BlueGolf blocks automated fetching). `golfpass.json`: GolfPass (GolfNow GPS) hole lines, greens, and bunker and water
  points. Both are used only where OpenStreetMap has no map that fits her card, and pass the same scorecard check
  (her card yardages, or a matching hole-by-hole par sequence).
