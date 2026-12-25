# Spain hand-off: course maps and full fields (December 2026)

Three jobs, all for Carolina's early events in Sawyersmith18/carolina-scoreboard. Commit the output files to `maps/` on main; the dashboard side imports them.

## 1. Course maps and course facts
Input: `maps/requests_spain.csv`. Same method, output shape and rules as `maps/GOLFPASS_HANDOFF.md`. Priority 1 first.
- Output: `maps/golfpass_batch_spain.json` (renamed from golfpass_spain.json so the page reads it; same shape as `golfpass_batch_d.json`) and `maps/golfpass_spain_report.csv`.
- No scorecard pars exist for these rounds. At a club with several courses use: La Moraleja, Course 2; Novo Sancti Petri, either (note which); La Manga, South.
- Nine-hole clubs (Aranjuez, Illescas, Las Rejas, Barberan y Collar, Somosaguas): 9 holes are fine. Somosaguas was rebuilt in 2023 as LaFinca, so skip it unless the old layout is found.
- Also write `maps/spain_course_facts.csv`: `course, par, designer, year, greens_grass, fairways_grass, src`. Designers marked "NO" in the request are the ones still missing.

## 2. Full fields
Input: `maps/requests_spain_fields.csv`. Each row is one event with no full field yet, with her finish and rounds, so a sheet can be checked against her line.
- The original links are dead. Try: europeangolfrankings.com (2017-2018 events), and web searches for the PDF file name.
- rfegolf.es rate-limited us and its robots.txt closes its search and year pages: no crawling there. Only open a page a web search returns.
- GolfDirecto's robots.txt blocks AI tools and Nextcaddy closes its results pages to crawlers: do not automate either. List those events as "Sawyer to check by hand".
- Girls' standings only, scratch (not handicap), in her division.
- Output: `maps/spain_fields.txt`, one line per event:
  `F|<event_id>|<source and link>||First Last Last2,pos,r1,r2,r3;...` (ties as T3; leave out withdrawals)
- Keep a line only if her own row is in it and her rounds match the request. List what was not found in `maps/spain_fields_report.csv`: `event_id, tried`.

## 3. Gaps to settle
Report only, with a source for each. Do not change `raw/` or `data/`: Sawyer approves changes to Carolina's results first.
- `man-2015-mad-sub14`: her final place and round 2 (Madrid Under-14, El Encin, 7-8 March 2015; she opened with 81).
- `man-2014-esp-alevin`: rounds 2 and 3 (Spanish Under-12, La Manga, 25-27 June 2014; 86 in round 1, finished 6th).
- `man-2016-zonal-2`: her two rounds (II Puntuable Zonal, Layos, 28-29 May 2016; tied 4th).
- `mad-2014-navidad`: round 2 (La Moraleja 2, 29-30 December 2014; 88 in round 1, won by four).
- `man-2014-mad-alevin`: exact dates and course (Madrid Under-12, 2014; tied 2nd with 184).
- `man-2017-retamares`: exact dates and the two rounds behind her 132.
- Did she play, and how did she finish: Las Rejas / El Encin (4-5 June 2016; 78 on day two only); Retamares Open (7-8 July 2016); Jardin de Aranjuez (26 April 2015), La Dehesa (9 May 2015), Barberan (30 May 2015) and Somosaguas (13 September 2015); Encin-Herreria (September 2016), Jardin (15 October 2016) and Club de Campo (16 October 2016); Spanish Under-16 2017 (Salamanca); Navidad 2019 (La Moraleja 2, 26-27 December, final place).
- Ranking points are not proof she played: the federation gave points on dates when she was away.
- Output: `maps/spain_gaps.csv` with columns `event_id_or_event, field, value, source_url, confidence`.

Wait about 1.5 s between requests. Don't solve CAPTCHAs; stop and report.
