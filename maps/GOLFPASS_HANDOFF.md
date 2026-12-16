# GolfPass layout pass: batch D

**Goal:** better hole maps for 74 courses that the dashboards currently draw as bare centre lines (from BlueGolf/GolfCore). GolfPass (GolfNow GPS) gives each hole's centre line, a green outline, and bunker and water points.

**Input:** `maps/requests_golfpass.csv` in Sawyersmith18/carolina-scoreboard. The columns are:
- `course`: the exact name the dashboard uses. Keep it unchanged; it is the join key.
- `which_course`: the sub-course she played, where research settled it (e.g. Pinehurst → No. 2, Sea Island → Seaside). Pick that one at a multi-course club.
- `card_pars`: 18 digits, her scorecard pars for holes 1–18, when known. Use it to choose the right layout. Empty means no card, so use `which_course`, or else the club's main championship course.
- `card_yards`, `city`, `approx_lat/lon`: used to disambiguate.
- `priority`: run priority 1 first (Pinehurst, Sea Island, Bandon Dunes, Inverness, Cog Hill #1, Seminole Legacy, Old Barnwell, Plantation), then 2.

**How to get each course (same as the first GolfPass pass)**
1. `https://www.golfpass.com/search?q=<course name + city>`, then take the `/courses/<id>-<slug>/` links. A club with several courses has one id per course.
2. `https://www.golfpass.com/ajax/course-layout/?id=<id>`, which returns JSON `results[].holes{n:{info:{par,length}, points[], shapes[]}}`.
   - The points form the hole's line from the tee to the green centre, and include the green front/back.
   - The shapes or points tagged bunker/water are the hazards.
3. Choose the layout whose 18 pars match `card_pars` best: count holes equal, and accept ≥17. Also try nines swapped. With no card, choose by `which_course`.
4. Skip placeholder layouts: every hole at one point, or a hole shorter than 40 yds.
5. Wait about 1.5 s between requests. Don't solve CAPTCHAs; stop and report.

**Output:** `golfpass_batch_d.json`, a JSON list with one object per course and exactly this shape, the same as the existing `maps/golfpass.json`:

```json
{"course": "<exact course column>", "status": "found", "src": "golfpass",
 "link": "/courses/<id>-<slug>/", "gpname": "<GolfPass course name>", "parmatch": 18,
 "holes": [{"n": 1, "par": 4, "len": 446,
            "path": [[lat, lon], [lat, lon], [lat, lon]],
            "gc": [lat, lon], "gb": [lat, lon],
            "green": [[lat, lon], ... 8 points around the green ...]}],
 "haz": [[1, "b", lat, lon], [1, "w", lat, lon]]}
```

- `path` runs from tee to green centre (2–4 points). `gc` is the green centre and `gb` the green back.
- `green` is the outline if GolfPass gives one; otherwise 8 points on an ellipse sized from the front/back distance.
- `haz` entries are `[hole, "b" bunker | "w" water, lat, lon]`.
- Round lat/lon to 5 decimals.
- Not found or no layout fits: `{"course": "...", "status": "none", "tried": ["what you searched / ids checked + why rejected"]}`.

Also write `golfpass_batch_d_report.csv` with columns `course, status, gp_id, gpname, parmatch, note`.

Commit both files to SawyerGolf under `batch_d/`. The dashboard side will merge them into `maps/golfpass.json` and recheck every layout against her scorecards before anything shows.
