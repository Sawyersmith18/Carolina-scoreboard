# Second hand-off: 16 more fields, and scorecards (December 2026)

Follows `maps/SPAIN_HANDOFF.md`, which is separate and may still be running. Do not change its request or output files.
Commit the outputs to `maps/` on main; the dashboard side checks and imports them.

## 4. Sixteen more full fields
Input: `maps/requests_fields_2.csv`. Carolina's finish and rounds are given so a results page can be checked against her line.
- Output: `maps/fields_2.txt`, one line per event, same format as job 2:
  `F|<event_id>|<source and link>||First Last Last2,pos,r1,r2,r3;...` (ties as T3; leave out withdrawals)
- Team events: use the individual stroke-play scores only. If a page has team totals only, report it and skip it.
- Keep a line only if her own row is in it and matches the request. Where the request has no rounds for her, match her name and the event dates.
- `maps/fields_2_report.csv`: `event_id, status, source_url, tried`.

## 5. Scorecards (hole by hole)
Input: `maps/requests_scorecards.csv`: 80 events since 2016 with no hole-by-hole card. Priority 1 is 2018 onward, 2 is 2016-2017, 3 is local Madrid events. Do them in order.
- Look for the event's live-scoring or results page, then the player card on it. Check any page found for jobs 2 and 4 for cards too.
- Her cards go in `maps/scorecards.txt`, one line per round, 18 values in each list, holes 1-18 in course order even if she started on 10:
  `C|<event_id>|<round>|<YYYY-MM-DD>|pars|scores|yards|source|url`
  Leave yards empty if the page has none. Convert metres to yards.
- If the page has cards for the whole field, also write `maps/field_cards/<event_id>.json`:
  `{"event_id": "...", "source": "...", "url": "...", "par": [18 numbers], "players": [{"name": "...", "pos": "T3", "rounds": {"1": {"score": 72, "holes": [18 numbers]}}}]}`
- Checks before keeping a card: 18 holes, the scores add up to her round in the request, and the pars add up to a real course par.
- Match-play holes are not scorecards. Skip them.
- `maps/scorecards_report.csv`: `event_id, status, rounds_found, source_url, tried`.

## Rules
- Only add files in `maps/`. Never edit `raw/`, `data/`, `scripts/` or `site/`.
- Never guess or fill in a missing hole.
- Read a site's robots.txt before using it. Wait about 1.5 s between requests, and stop at the first "too many requests" error.
- Do not automate GolfDirecto or Nextcaddy, do not crawl rfegolf.es, do not use the R&A or WAGR APIs, and do not use public.pgascore.net. List anything that needs them as "Sawyer to check by hand", with the link.
- Do not solve CAPTCHAs.
