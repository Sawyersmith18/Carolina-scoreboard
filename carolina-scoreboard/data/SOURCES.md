# Carolina López-Chacarra results dataset — sources and how to extend it

Updated 30 Nov 2026. Files: `events.csv` (159 events, 73 with hole-by-hole), `rounds.csv` (343 rounds, 225 with scorecards), `holes.csv` (4,050 holes), `matches.csv` (83 individual matches). Events carry `era`, `team_type`, `city`, `state`, `country`, `lat`, `lon` for the map (142 of 159 pinned).
Dashboard: https://claude.ai/artifact/1MHFw2eTyVSvsggETYeyK4 (scoreboard, with code in the project zip); earlier data view: https://claude.ai/artifact/HwznewbA5niP3o5HTc3wGM

## Player IDs
- LPGA.com: 104972 (athletes/carolina-chacarra/104972)
- LET (ladieseuropeantour.com / OCS): 912803
- WAGR: 27688 (playerprofile/carolina-lopez-chacarra-coto-27688)
- Clippd Scoreboard: 24688
- Golfstat: player-competitor id 390386 for Wake Forest events (396644 at the 2021 Spirit International). Her brother Eugenio (Oklahoma State) is 381431, so don't match on surname alone.
- GolfBox: entry ids change per competition, so match by name ("Lopez-Chacarra Coto, Carolina").
- ESPN: 5201213
- ANWA: 94269

## Where each layer came from
- LPGA 2025–26 (20 events): results feed `lpga.com/-/tournaments/results?code=CODE&year=YYYY`, scorecards `lpga.com/-/tournaments/scorecard?tournamentId=..&roundNum=..&entryId=..`. These need the browser because the site is not on the workspace allowlist.
- LET 2025–26 (incl. Hulencourt win, La Sella, LET Q-School T9): `api.euro.ocs-software.com/let/cache/let/{season}/{season}-players-912803` and `.../{season}-{tourn}-cards-912803.json`. Q-School is under `/qsc/`. Cards include putts, fairways, GIR and strokes gained.
- WAGR (every counted amateur/college/junior event, 2017–2025, with final place + round scores): `worldgolfranking2021api.wagr.com/api/wagr/playerprofile/getPlayerEvents?profileId=27688&tab=YEAR`; per-event round scores come from `__NEXT_DATA__` on `wagr.com/events/{slug}`.
- Golfstat (Wake Forest 2021–23 hole-by-hole, ANNIKA 2023, Spirit International 2021, college match play):
  - Leaderboard: `results.golfstat.com/public/leaderboards/gsnav.cfm?pg=player&tid=TID`. Her row's onclick is `getScorecard(tid, rounds, pcid, ...)`.
  - All her rounds at once: `/cfc/javascriptCallsPL.cfc?method=getEmbeddedScorecardsAllRounds&tid=TID&pcid=390386&returnJSON=1&showImage=0&bg=05643A&returnFormat=json`. It returns HTML in `CONTENT`; parse the leaf cells after the Hole / Yardage / Par / Score labels.
  - Match play: `gsnav.cfm?pg=match&tid=TID&rid=N`. Each row has two `div.name` cells, and the winner is the side holding the arrow `div` (`td.left` or `td.right`). Team-match header rows use the same layout, with a W-L-H score for the winning team.
  - No search exists, so tournament ids were found by scanning tid 21500–29600 for "Chacarra" (about 16 parallel fetches/sec). Run the scan from a static results.golfstat.com page, because live leaderboard pages auto-refresh.
  - Her tids: 2021–22 = 23847, 23487, 23486, 24108, 23024, 24780, 23392, 23258, 24899, 25455, 24975. 2022–23 = 26674, 26139, 27116, 25917, 25883, 26749, 27194, 27090, 27479, 28079, 26045. ANNIKA 2023 = 28146. Match play: 24898 (ACC 2022), 27117 (JTS 2022), 26037 (NCAA 2023), 28416, 28491, 28611, 28831, 28915, 29343, 29395. Palmer Cup 2022 (25476–25479) and 2025 (29435–29438) pages exist but hold stroke-style records of match play, so they are not used.
- Clippd (Wake Forest 2023–25 hole-by-hole): `scoreboard.clippd.com/players/24688/schedule?season=2024|2025`, then the scorecard modal on `/tournaments/{id}/scoring/player`. Match pages: `/tournaments/{id}/scoring/round` (round picker is a custom combobox).
- GolfBox (EGA live scoring):
  - Leaderboard JSON with every player's hole scores: `scores.golfbox.dk/Handlers/LeaderboardHandler/GetLeaderboard/CompetitionId/CID/language/2057/`.
  - Individual events keep her rounds at `Entries/E…/Rounds/R#/HoleScores/H1..H18`. Team championships keep them at `Classes/C…/Leaderboard/Teams/T…/Rounds/R#/EntryRounds/E…`.
  - Competition ids come from the EGA event pages (`ega-golf.ch/content/...`, link `#/competition/CID/leaderboard`).
  - Used: ELA 2021 (3041648), ELA 2023 (4108038), and team championships 2019 Girls (2076268), 2020 Girls (2649015), 2020 Ladies (2631380), 2021 (3021783), 2022 (3552862), 2023 (4083475) and 2025 (5183949).
  - The 2019 European Young Masters (2091279) didn't return her entry.
- ANWA:
  - 2025 from the ESPN core API (event 401756479).
  - 2022 and 2024 from anwagolf.com's own feed (`/en_US/scores/feeds/{year}/scores.json`) archived by the Wayback Machine (timestamps 20220826183018 and 20240406162506).
  - No snapshots exist for 2021 or 2023.
- Team match play (EGA PDFs, Nov 2026): European Girls' Team 2019 and 2020, Junior Vagliano 2019, European Ladies' Team 2020–23 and 2025, Vagliano 2025 and Patsy Hankins 2025, from the EGA's published results PDFs (ega-golf.ch / golf.ee); Arnold Palmer Cup 2022 (Wikipedia) and 2025 (arnoldpalmercup.com). Partners in foursomes and four-balls are noted in the round column.
- LPGA Q-Series Final Qualifying 2025 round scores (68-72-71-69) from LPGA/press reports.
- 2018 European Young Masters (Hauger, Norway): EGA results PDF, T2, 73-72-71.
- Season standings and LPGA season stats/strokes gained (`raw/standings.json`): typed in from lpga.com stats, ALBA (alba.co.jp) and the LET player page.
- Weather (`raw/weather.json`): Open-Meteo historical archive (`archive-api.open-meteo.com/v1/archive`), daily max temperature, max wind, max gusts and rain at the course's coordinates for each day of the event; filled by `scripts/weather.py` in the scheduled Action, 40 events a run.
- Bag, team and event notes (`raw/notes.json`): Golf Reviews Guide (July 2026 bag), RFEG Mi Revista de Golf nº 87 (coaches), Wake Forest Athletics.

- Full fields (`scripts/fetch_fields.py`, added Nov 2026; runs in the GitHub Action because these hosts are blocked from the Claude workspace): lpga.com results + per-entry scorecards; ESPN core competitors and linescores (event id found through the site scoreboard by start date); GolfBox leaderboard JSON for the EGA competitions listed above; Golfstat leaderboard (`getScorecard(tid, rounds, pcid)` gives each player's id) + embedded scorecards per player. Stored in `raw/field/`, summarised in `data/field_rounds.csv` and `data/field_holes.csv`.

## Validation
- College stroke-play events reconcile with her Wake Forest bio: 2021–22 = 33 rounds; 2022–23 = 33 rounds / 11 events; 2023–24 = 23 rounds (incl. East Lake Cup, which WAGR doesn't count); 2024–25 = 11 events.
- Every scorecard is checked so that the hole sums equal OUT/IN/TOTAL, and every round total equals the WAGR round score. The build script asserts both.

## Known discrepancies
- 2024 Tar Heel Invitational: the WF bio says "eight under", but Clippd cards and WAGR both give 67-72-69 = 208 (−2, par 70).
- 2025 NCAA Championship: Clippd shows CUT after 54 holes, and WAGR lists a final place of 79. A WF recap mentions "ninth".
- Some Golfstat yardage rows don't add up, because tees moved between rounds. Pars and scores are consistent.

- RFEG live scoring, `mitarjeta.golf` (every Spanish national championship since 2015, with each player's hole-by-hole card):
  - Leaderboard: `mitarjeta.golf/torneos/clasificacion/{id}`. Her name links to `mitarjeta.golf/ficha/{ficha id}`, which holds her cards.
  - Tournament ids run in date order: 65 = 2019 Internacional de España Stroke Play (Montecastillo, T3, 77-71-74); 68 = 2020 Copa del Rey; 69 = 2020 Copa de la Reina (RCG Tenerife; semifinal, lost on the 19th to the champion Lilas Pinthier); 77 = 2020 Campeonato de España "II Memorial Emma Villacieros" (Escorpión, 3rd, 69-74-68-73). The 2026 season runs 348–402.
  - `scripts/fetch_rfeg.py` scans an id range for her name and saves the cards.
- Venues and map pins: `raw/venues.json` names the course for 34 events whose source gave only a country. The venues come from IGF, USGA, EGA, R&A, Golf Canada, WWGA and RFEG pages. It also holds hand-placed coordinates per course, accurate to about 1–2 km. `scripts/geocode.py` (OpenStreetMap Nominatim) fills any new course.
- New-results pipeline (`scripts/update.py`):
  - ESPN core API: `sports.core.api.espn.com/v2/sports/golf/leagues/lpga/seasons/{season}/athletes/5201213/eventlog`, then per event `/status`, `/linescores` and `/courses/{id}` (hole pars and yards). It finds new LPGA and major starts.
  - lpga.com adds hole-by-hole scores and prize money.
  - The LET OCS feed adds LET starts.

- Spanish regional championships (added Nov 2026):
  - Copa Federación Vasca 2019 bracket: fvgolf.com `Cuadro-Final-Copa-Federación-2019-1.pdf` (QF 3&2 F. Gorostiaga, SF 5&4 N. Martín); finals 2018 (vs N. Martín) and 2019 (vs N. Gutiérrez) from the Copa FVG palmarés PDF, which gives venues but not final margins.
  - 2021 Spanish Amateur "III Memorial Emma Villacieros", RCG La Coruña: RFEG ficha 9070 (R1 79, retired in R2 after 42 on the front nine).
  - 2015 Campeonato Abierto de Madrid Alevín (won, 146): FGM Memoria 2015.
  - Host clubs: FGPA ranking circulars (fedegolfasturias.com/documentos/ver/4350, 4351) list the 2018–19 Asturias, Andalucía, Madrid, Sub-18, Castilla y León and Spanish Amateur venues; RFEG CTAF note 2020 (La Barganiza 2019); Mediterráneo Golf (Almerimar, 2019 Sub-16); Irish Golf Desk (Montado, Portugal 2020); Portuguese federation magazine (Golf Santander, Madrid 2021). Coordinates are approximate, placed at each club.
- Season standings (`raw/standings.json`) are typed in from the LET and LPGA player pages; next starts (`raw/upcoming.json`) are written by the updaters.

## Still to collect
0. Full fields: run the Action's backfill; then confirm the LET full-field path and add Clippd and WAGR field round scores.
1. Field sizes for her 26 pro starts (each LET/LPGA leaderboard).
2. LPGA Q-Series Stage II (Oct 2025) round scores (lpga.com qualifying PDF, blocked from the workspace).
3. Hole-by-hole for the USGA (U.S. Women's Open 2025, U.S. Women's Amateur 2024/25): the USGA's scoring app keeps no public archive. R&A (Women's/Girls' Amateur), Western Amateur, Espirito Santo and World University Games are round scores only.
4. ANWA 2021 and 2023 hole-by-hole (no archived feed).
5. The rest of the RFEG cards (run `scripts/fetch_rfeg.py --from 1 --to 160`): Sub-16 2019 (Almerimar) and Sub-18 2019 (Font del Llop), Spanish Amateur 2018 and 2019 (Club de Campo), Copa de la Reina 2021 qualifying (Real Club Sevilla), Interautonómicos and Federaciones.
6. Host clubs for 17 events: Madrid championships 2018 and 2020, seven Interautonómico/Federaciones team events, the 2019 Match Quadrangular, the 2018 Spanish Amateur, the 2017–18 Madrid junior championships, and four 2015–17 junior events.
7. Exact dates and scores for the 2013–2017 Spanish and Madrid junior events (RFEG/FGM Memorias).
8. 2019 junior internationals hole-by-hole: World Junior Girls (Golf Canada), EYM (GolfBox 2091279, round 3 cancelled).
