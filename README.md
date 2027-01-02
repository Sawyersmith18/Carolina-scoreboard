# Carolina López-Chacarra · Career Scoreboard

A results dashboard for every event found since 2013: junior golf in Madrid and across Spain, the Spanish national team, Wake Forest, the ANWA, the LPGA Tour, the majors and the Ladies European Tour.

## Open it

- **dist/index.html** is one self-contained file, built by `python3 scripts/build_site.py` (it is not committed: the weekly run builds it and publishes it to GitHub Pages). Double-click it, email it, or put it on any web host. It works offline.
- **site/index.html** is the same page split into its parts (styles, script, data, map, photo), for editing.

No server or install is needed to view either one.

## Update it after she plays

You need Python 3.9 or newer and no other packages.

```bash
python scripts/update.py                 # this season: LPGA + majors + LET, then rebuild
python scripts/update.py --dry-run       # just show what's new
python scripts/update.py --season 2027
```

That one command runs five steps:

| Step | What it does | Source |
|---|---|---|
| `update_lpga.py` | Finds her new LPGA and major starts: finish, rounds, course, city, par and yardage. | ESPN public API (no key) |
| | Adds hole-by-hole scores and prize money. | lpga.com results and scorecard feeds |
| `update_let.py` | Adds new LET starts: holes, putts, fairways, greens and strokes gained per round. | LET scoring feed (OCS) |
| `build_data.py` | Rebuilds `data/events.csv`, `rounds.csv`, `holes.csv` and `matches.csv` from `raw/`. | |
| `build_site.py` | Rebuilds the dashboard and `dist/index.html`. | |
| `geocode.py` | Gives any new course a map pin. It only runs when a new course appears. | OpenStreetMap Nominatim |

Both updaters also save her next announced starts to `raw/upcoming.json` for the Next start card.

Each updater skips events that are already stored and withdrawals. If she withdraws, it simply adds nothing. If an event is still being played, it waits until the event is finished.

Co-sanctioned LPGA/LET events (Scottish Open, AIG Women's Open) are stored once. The LET's stats are attached to the LPGA result.

If lpga.com blocks the request, the event is still added from ESPN, with round scores only. Run the update again later to add the hole-by-hole scores.

The script tells you if a brand-new LPGA event needs its four-letter code added. Add it to `raw/lpga_codes.json`; the code is the `code=` part of that event's results URL on lpga.com.

### Hands-off option: GitHub Actions every Monday and Tuesday

The workflow is already written (`.github/workflows/update.yml`). It runs at 09:17 UTC every Monday and Tuesday
(`cron: "17 9 * * 1,2"`), pulls anything new, commits it, and publishes `dist/` as a web page. Setting it up once:

1. **Create the repository.** On github.com: **+ → New repository**, name it (e.g. `carolina-scoreboard`), Public or Private, no README. (Pages on a private repo needs a paid plan; Actions on a private repo uses free minutes, and this job takes about a minute.)
2. **Push this folder.**
   ```bash
   cd carolina-scoreboard          # the unzipped folder
   git init -b main
   git add -A
   git commit -m "Career scoreboard"
   git remote add origin https://github.com/<you>/carolina-scoreboard.git
   git push -u origin main
   ```
3. **Let the workflow push its commits.** **Settings → Actions → General → Workflow permissions → Read and write permissions → Save.**
4. **Turn on Pages.** **Settings → Pages → Build and deployment → Source: GitHub Actions.**
5. **Run it once by hand.** **Actions → Update results → Run workflow** (leave Season blank for this year). When it goes green, the page address appears under **Settings → Pages** and in the run summary (`https://<you>.github.io/carolina-scoreboard/`).
6. **Leave it.** From then on it runs every Monday and Tuesday. A run with nothing new just republishes the page.

Notes
- Scheduled runs use UTC and can start a few minutes late when GitHub is busy. To change the days, edit the cron line: `1,2` = Monday, Tuesday (`0` is Sunday).
- GitHub pauses schedules in a public repository with no activity for 60 days. The bot's own commits count, but in the off-season there may be none; if a run shows "disabled", click **Enable workflow** on the Actions tab.
- Every run's log is under **Actions**; it prints each event it added or skipped, the next announced start, and any course that needs a map pin.
- At the start of a new year nothing needs changing: the season defaults to the current year. To backfill a past season, use **Run workflow** with that season.

### Doing the pull yourself

Everything the Action does, you can run on your own computer:

```bash
python scripts/update.py --dry-run          # look first: lists new events, writes nothing
python scripts/update.py                    # pull LPGA + majors + LET for this season and rebuild
python scripts/update.py --only let         # or --only lpga
python scripts/update.py --season 2025      # a past season
python scripts/update.py --no-lpga-com      # if lpga.com is blocking you: ESPN round scores only, re-run later for holes
```

Then open `dist/index.html`. If you use GitHub, `git add -A && git commit -m "Update" && git push` saves your data changes, and the next run (or Actions -> Run workflow) publishes the page.

When the script asks for something:
- **"needs an LPGA code"**: open the event's results page on lpga.com, copy the `code=` value from the address bar, add `"event name": "CODE"` to `raw/lpga_codes.json`, run again.
- **"new LET course"**: add the course under `let_courses` in `raw/venues.json` (`course`, `location`), then `python scripts/geocode.py` pins it.
- **Standings** (Order of Merit, money lists, CME) are not in the feeds the script reads: edit `raw/standings.json` by hand when you want the "Season standings" card to move.
- **Next start** comes from the same feeds (her LET entries and ESPN's LPGA event log) and is saved to `raw/upcoming.json` on every run.

### Spanish federation scorecards (one-off)

```bash
python scripts/fetch_rfeg.py --from 1 --to 160           # scan RFEG live scoring 2015–2021, writes raw/rfeg_found.json
python scripts/fetch_rfeg.py --from 1 --to 160 --write   # add the cards that match a WAGR event
python scripts/build_data.py && python scripts/build_site.py
```

## Tests

```bash
python tests/test_update.py
```

These run the LET and LPGA updaters against saved copies of the real feeds in `tests/fixtures/`. They check that:

- the 2026 Hulencourt Women's Open is rebuilt exactly as stored: scores, putts, fairways, greens, strokes gained, par, yardage and prize money;
- a second run adds nothing;
- the 2026 LOTTE Championship is rebuilt from ESPN.

## Layout

```
raw/        source data as collected (one file per source) + venues.json (courses and map pins),
            standings.json (hand-entered standings and LPGA stats), notes.json (bag, team, event notes),
            weather.json (filled by scripts/weather.py)
data/       the clean tables the dashboard uses (CSV) + SOURCES.md
scripts/    build and update scripts (standard-library Python)
site/       the dashboard: index.html, styles.css, app.js, vendor/ (d3, topojson, map), img/, data/
dist/       index.html built as one file
tests/      updater tests and feed fixtures
```

## Field data (every player's scores)

`scripts/fetch_fields.py` collects the whole field for each event she played and stores it in `raw/field/<event>.json.gz`; `scripts/field_stats.py` turns that into `data/field_rounds.csv` (field average per round, and her strokes gained against it) and `data/field_holes.csv` (how the field played each hole). Both run in the weekly Action, 25 minutes of collecting per run. For a one-off backfill: Actions → Update results → Run workflow → "field minutes" = 200. `raw/field_status.json` lists what was stored and what failed; `python3 scripts/fetch_fields.py --list` shows which source each event uses.

Hand-collected fields: `raw/clippd_fields.txt` (19 Wake Forest stroke-play events, round totals from Clippd) and `raw/manual_fields.txt` (fields typed in from screenshots, e.g. the 2024 Illinois Women's Open from BlueGolf) are turned into field files by `python3 scripts/import_clippd.py`. If the Action later finds hole-by-hole cards for one of those events it replaces the round totals. `raw/field_sizes.json` holds the field size and per-round field average for her 2026 pro starts (read from lpga.com and the LET feed), plus her 36-hole place and the cut line for each missed cut, so missed cuts show in "Finish against the field". `raw/manual_cards.txt` holds hand-entered hole-by-hole cards for events in `raw/manual_events.csv`.

Sources: lpga.com (LPGA events: every player's scorecard), ESPN (majors, Augusta National Women's Amateur 2021–25, LPGA fallback), GolfBox (European team and individual championships), Golfstat (college 2021–23). The LET full-field feed is probed (path not confirmed yet). Not covered yet: Clippd (college 2023–25) and WAGR-only events.

## 2027 schedule, status tracker, rankings, Spanish

- `raw/schedule_2027.json`: the 2027 LPGA schedule (source in the file) with estimated turf; feeds **2027 course fit** and the **status tracker**. `cme_100th_2026` is the points total that kept a card in 2026.
- `raw/rankings.json`: ranking points found in public sources; `scripts/fetch_rankings.py` tries to add her current Rolex ranking each week.
- The ES/EN buttons in the masthead switch headings, labels and notes to Spanish (generated sentences inside charts stay in English).

## Road to LA28 and CC vs Sawyer

- `raw/olympics.json`: LA28 qualification rules, the Paris 2024 benchmarks and Spanish contenders' world rankings. Rankings can also be edited on the page (kept in that browser).
- **Views**: the page is split into tabs (Overview, Results, Stats, Vs the field, Predictor, Scorecards, About the data, CC vs Sawyer). The filters apply to every career tab. Links such as #stats or #cc-vs-sawyer open a tab directly.
- **Advanced filters**: the button next to Reset opens filters for the event, the course, the round, the weather and the hole, each choice with a count of what it would leave. They are listed in `ADV` in `site/app.js`; add an entry there (key, label, a function that gives the value) and the menu, counts, chips and shareable links follow. A filter with fewer than two values in a player's data is hidden. Round filters keep only those rounds; hole filters narrow the hole-by-hole charts and leave scores and finishes as whole rounds. Every widget that looks back follows the filters; ones about upcoming events (next start, predictor, planner) do not. A widget in its own file can listen for the `cc-filters` event and ask `CC_APP.inCur(eventId)`.
- **CC vs Sawyer** (tab under the masthead): friendly rounds, kept apart from the career data. In the Claude artifact they are saved in the page's own database, so anyone it's shared with sees and can add rounds. The GitHub Pages copy shows `raw/rivalry.json` read-only. Every round is also in the code: `raw/rivalry.json`, exported to `data/rivalry_rounds.csv` and `data/rivalry_holes.csv` by `build_data.py` (never mixed into her career tables). After adding rounds in the artifact, press **Download rounds** on the tab and save the file over `raw/rivalry.json`.

## Prediction model

`scripts/model.py` fits the Course predictor from her hole-by-hole cards and writes `data/model.json`. It runs in the weekly update after `weather.py`, so new rounds and weather are folded in automatically. Weather terms (wind, rain, heat) switch on once 300 holes have stored weather. Run it by hand with `python3 scripts/model.py`, then `python3 scripts/build_site.py`.

`scripts/skill.py` (the field engine) runs right after it and writes `data/skill.json`. Following the method Data Golf publishes, it puts every round in the stored fields on one scale by taking out how hard that round played. It then tracks every player's level round by round with a Kalman filter, so each player gets a level, its uncertainty and her own round-to-round spread. LPGA season strokes gained and the Rolex Ranking count as extra readings. It also fits how hard a course plays for the average LPGA-field player, from tour, par and length, turf, weather and round, and adds her own heavily shrunk adjustments on top. A gradient-boosting model and a ridge regression on form, rest, experience, wind and driving distance are tested every run, and each is used only if it beats the tracked level in every test season. The script back-tests itself against the old ratings each run, and the results appear under Predictor → About the model. The Course predictor averages the engine with `model.py` for her score. The simulator, cut chances, course fit, status tracker and Olympic projection use the engine alone. It needs numpy; scikit-learn is optional and only used for the gradient-boosting check. Pages without `data/skill.json` keep the old behaviour.

**Another player's predictor (Caroline).** Her build runs the same `ratings.py`, `model.py` and `skill.py` with `CC_SHARED` pointing at a copy of this repository (`raw/` and `data/`). Her stored fields and Carolina's are then fitted together, each event once and without junior or school golf, so players both have met put her mini-tour, college and LET events on the LPGA scale. In her `player.json`:

- `model` sets how her hole-by-hole model is fitted: `half_life` (years), `year_keep` (share of its weight a round keeps for each calendar year back), `era_keep` (the same for each era back: pro, college and amateur, junior and school), `ridge`, `course_k`, `weather` / `field` / `school` (`false` leaves them out) and `rolling_backtest` (refit before every event). The half-life and ridge were picked on her 2024 to 2026 rounds; with Carolina's settings her model missed by more than her plain average did.
- `site.predictor: "course"` turns on the Course predictor alone. The ratings, the 2027 schedules (`D.predict_schedule`) and the `D.predictor_only` flag stay out of the planner, skill trend and architect widgets.

## The 2027 schedules

`raw/schedule_2027.json` (LPGA), `raw/schedule_epson.json` (Epson Tour: 20 events, the three Major Series events marked `major`) and `raw/schedule_let.json` (LET, the 2026 calendar standing in until the 2027 one is announced). All three feed the course predictor's course list, the 2027 course fit table (LPGA, LET, Epson or All), the week-ahead card and the next-start logic. Epson events use the LPGA set-up in the models until she has Epson rounds. Epson cut chances wait for stored Epson fields.

## Milestone watch

The last widget on the Results tab: her next career marks (pro starts, rounds, cuts, top 10s, wins, rounds in the 60s, birdies, dollar prize money, and wins and rounds at every level) with how far there is to go and roughly how many starts away at her rate over her last 12 pro starts; her firsts as a pro on each tour she has played (plus the LPGA and the majors); and the marks she passed most recently. It counts her whole career, or only what the filters keep when any are on.

## Season in flight (Stats tab)

Replays her travel one flight at a time on a world map: the latest season (the default), any earlier season, her whole career, or any plan saved in the Season planner ("Fly this plan" in the planner opens it here and plays). A plane flies great-circle arcs stop to stop, pins drop coloured by result, and totals climb: events, distance, flights and hours in the air (780 km/h plus 45 minutes; under 400 km counts as a drive), time zones and countries. Play, pause, 1×/2×/4×, and a slider to scrub through the year. Drag to move the map and pinch, Ctrl/⌘ + scroll or + and − to zoom, even while it plays; "Reset view" returns to the default framing. A Map/Globe switch (remembered in the browser) shows the same replay on a globe that turns to follow the plane; drag spins it, and "Reset view" goes back to following. Seasons before 2027 fly event to event. From 2027 on, the plan starred as "Our schedule" adds the flights home and trips with a place. Miles or km is one switch shared by this map, the Travel widget and the planner (English defaults to miles, Spanish to km).

Recorded routes: `raw/flights.json` in a player's repo says how she actually got to an event, e.g. `{"trips": [{"to": "<event_id>", "route": ["St. Petersburg, FL", "ORD", "EWR", "RAK"]}]}`. Stops are home-base names or airport codes from `scripts/airports.json` (add any airport a route needs). The Travel widget (`insights.py`) and the flight map follow the route, counting each connecting flight and its miles, instead of a straight line from the previous event.

Home bases: `raw/home_bases.json` for Carolina (Madrid; Aiken, SC; Chicago; Tulsa) and `home_bases` in Caroline's `player.json` (Inverness, IL; St. Petersburg, FL). In the planner each plan can start from a home base, and every event or trip has a "Then" choice: on to the next stop, or home to one of the bases.

## Season planner

The "Season planner" tab sketches possible calendars from every announced event. `scripts/build_planner.py` (run by `update.py`) gathers the events into `scripts/planner_2027.json`: LPGA (`raw/schedule_2027.json`), Epson Tour (`raw/schedule_epson.json`), LET (`raw/schedule_let_2027.json`), LET Access Series (`raw/schedule_letas_2027.json`, three confirmed events until the full list comes out in late January 2027), WAPT (`raw/schedule_wapt_2027.json`), NXXT (`raw/schedule_nxxt_2027.json`) and U.S. Women's Open qualifying (`raw/schedule_uswoq_2027.json`). Add those files in the same shape as the Epson one (`{"events": [{"d", "end", "ev", "course", "loc", "lat", "lon", "purse"}]}`) when more dates are released, then rerun `python scripts/build_planner.py`; a tour with no dates, or a file marked `"provisional": true`, shows a short note. Caroline's build reads the committed `planner_2027.json`.

Each plan holds events with a status (planned, entered, alternate, long shot) and personal travel with any dates and, optionally, a time zone. The tab counts tournaments by tour, weeks of golf, the longest run of weeks in a row, total purses and straight-line miles between events, and flags overlaps. It also counts weeks off and the longest break, and time zones crossed between venues (each venue's IANA zone is looked up by `build_planner.py` with timezonefinder), flagging a "short turnaround" when a move of 3+ time zones leaves fewer days than time zones before the next start. "What this calendar is worth" simulates each LPGA and LET event in a plan 1,200 times against a typical field (the Predictor's simulator, with one level draw shared across a simulated season) and adds up expected prize money (the LPGA's and LET's standard payout tables), cuts made, top 10s, win chance and Rolex/CME points; Epson, WAPT and NXXT events aren't simulated until there are stored fields for those tours, and the panel is hidden on pages without tour ratings. Plans save to the page's own database inside the Claude artifact and in the browser elsewhere (GitHub Pages). "Download PDF" prints the plan on letter-size landscape pages (a long plan runs onto more pages), using jsPDF (`site/vendor/jspdf.umd.min.js`, embedded inert in the built page and only run when someone downloads).

## Tee times, watch guide and playing partners

`scripts/fetch_teetimes.py` runs inside the weekly update. For each pro event she has played since 2024, it stores every player's tee time, starting tee and group once, in `raw/teetimes/`. LPGA events and majors come from ESPN. LET events come from the LET's own scoring feed, which numbers the groups. It also writes `raw/next_tee.json` with her next start's tee sheet once the draw is out. `skill.py` turns the stored groups into the Playing partners widget (Vs the field tab).

The watch guide sits in the week-ahead card. It shows her tee time in each round, her starting hole and playing partners, and estimated halfway and finish times, in a time zone you pick. The default is Chicago in English and Madrid in Spanish, and each language remembers your own choice. On the GitHub Pages copy it reads LPGA tee times live from ESPN when the page opens. The Claude artifact shows the tee sheet as of its last refresh.

The **Tee times** workflow (`.github/workflows/teetimes.yml`) runs only that tee-time and group step, on Wednesday, Friday and Saturday nights (Chicago time). Wednesday's run catches the draw for rounds 1 and 2, Friday's the round after the cut, and Saturday's the final round. It rebuilds and republishes the page only when her tee sheet is new or has changed, and you can also run it by hand from the Actions tab. Epson Tour tee times are only on epsontour.com, with no feed the scripts can read yet (its results feed carries no tee times), so for an Epson start the watch guide points there instead.

## LET events for a player on the generic build (Caroline)

`scripts/let_manual.py` fills a player's LET starts from the tour's own scoring feed. It is for players whose results live in `raw/manual_events.csv`. It needs `build.let_member` in her `player.json`, which is her LET member number (Caroline's is 913275). Her build workflow runs it before every build, and every evening from Dec 14 to Dec 21 for Q-School week.

For each event in `manual_events.csv` whose tour starts with "LET" and which has started, it does the following:

- Finds the tournament code in her season feed (`{season}-players-{member}`), matched on the start date. The same feed carries the official result once the tour posts it.
- Reads the latest round's scores feed (`{season}-{code}-scores-P*{n}ESC0{n}.json`) and writes:
  - **`raw/field/<event_id>.json.gz`:** every player's completed rounds, with hole scores, tee time, starting tee and group. Her row is marked "self". On two-course events (Q-School's Final Qualifier) each round also carries its course (`"c"`), and the file carries each course's pars (`"pars"`).
  - **Her row in `manual_events.csv`:** position, rounds, total and to par. While the event is under way, the note starts "Live: after round N …", and that prefix is dropped once the result is final.
  - **Her cards in `manual_cards.txt`:** a fifth or sixth round goes into the results through its card.
  - **`raw/next_tee.json`:** her tee times and playing partners for the current or next start. Her week card shows them as the watch guide, with the course under the starting tee.

`field_stats.py` compares her round only with players on the same course that day, using that course's pars. Head-to-head still counts every round, because over the event everyone plays both courses. A typed field in `fields_manual.txt` is skipped once a field from the LET feed is stored. The LET feed host is blocked from the Claude workspace, so this runs in GitHub Actions. `--only <event_id>` re-pulls one event and `--dry-run` writes nothing.

## Things that only work outside the Claude viewer

The Claude artifact viewer blocks outside requests and downloads. Two features need the GitHub Pages copy or `dist/index.html` opened in a browser:
- **Live cut-line tracker**: reads ESPN's public LPGA leaderboard during an event.
- **Course predictor → Fetch forecast**: pulls the Open-Meteo forecast for the course (or last year's weather on those dates if the event is more than 16 days out).
- **Share card → Download PNG**: in the viewer, right-click the image to save it instead.

## Data notes

See `data/SOURCES.md` for every source, ID and known discrepancy.

Positions are final places. "MC" means missed cut. Team events show her individual record where one exists.

Map pins are placed at the course, to within a kilometre or two. The 28 events whose venue isn't on record yet still count toward the country shading, but have no pin.
