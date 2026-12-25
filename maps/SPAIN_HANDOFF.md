# Spain hand-off: course maps and full fields (December 2026)

Two jobs, both for Carolina's early events in Sawyersmith18/carolina-scoreboard. Commit the output files to `maps/` on main; the dashboard side imports them.

## 1. Course maps and course facts
Input: `maps/requests_spain.csv`. Same method, output shape and rules as `maps/GOLFPASS_HANDOFF.md`. Priority 1 first.
- Output: `maps/golfpass_spain.json` (same shape as `golfpass_batch_d.json`) and `maps/golfpass_spain_report.csv`.
- No scorecard pars exist for these rounds. At a club with several courses use: La Moraleja, Course 2; Novo Sancti Petri, either (note which); La Manga, South.
- Nine-hole clubs (Aranjuez, Illescas, Las Rejas, Barberan y Collar, Somosaguas): 9 holes are fine. Somosaguas was rebuilt in 2023 as LaFinca, so skip it unless the old layout is found.
- Also write `maps/spain_course_facts.csv`: `course, par, designer, year, greens_grass, fairways_grass, src`. Designers marked "NO" in the request are the ones still missing.

## 2. Full fields
Input: `maps/requests_spain_fields.csv`. Each row is one event with no full field yet, with her finish and rounds, so a sheet can be checked against her line.
- The original links are dead. Try: the same event in rfegolf.es's current results search, europeangolfrankings.com (2017-2018 events), and web searches for the PDF file name.
- GolfDirecto's robots.txt blocks AI tools and Nextcaddy closes its results pages to crawlers: do not automate either. List those events as "Sawyer to check by hand".
- Girls' standings only, scratch (not handicap), in her division.
- Output: `maps/spain_fields.txt`, one line per event:
  `F|<event_id>|<source and link>||First Last Last2,pos,r1,r2,r3;...` (ties as T3; leave out withdrawals)
- Keep a line only if her own row is in it and her rounds match the request. List what was not found in `maps/spain_fields_report.csv`: `event_id, tried`.

Wait about 1.5 s between requests. Don't solve CAPTCHAs; stop and report.
