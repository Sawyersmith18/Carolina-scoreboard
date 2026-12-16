"""Write maps/requests.csv: every course either player has played, with its location and her scorecard
(pars and median yards per hole), for scripts/osm_hole_maps.py to find and check hole maps against.

Usage: python3 scripts/map_requests.py <player repo dir> [<player repo dir> ...] > maps/requests.csv
Each repo dir needs data/events.csv and data/holes.csv (Carolina: this repo; Caroline: caroline-scoreboard)."""
import csv, json, os, statistics, sys
from collections import Counter, defaultdict

courses = {}
for root in sys.argv[1:]:
    player = os.path.basename(os.path.abspath(root)).split('-')[0]
    ev = {e['event_id']: e for e in csv.DictReader(open(os.path.join(root, 'data', 'events.csv'), encoding='utf-8'))}
    rounds_course = {}
    rp = os.path.join(root, 'data', 'rounds.csv')
    if os.path.exists(rp):
        for r in csv.DictReader(open(rp, encoding='utf-8')):
            if r.get('course'): rounds_course[(r['event_id'], r['round'])] = r['course']
    for e in ev.values():
        names = [n.strip() for n in (e.get('course') or '').split(' / ') if n.strip()]   # "A / B": the event used two courses
        for c in names:
          x = courses.setdefault(c, dict(course=c, location=e.get('location', ''), lat=e.get('lat', ''), lon=e.get('lon', ''),
                                         holes=0, players=set(), pars=Counter(), yards=defaultdict(list)))
          if not x['lat'] and e.get('lat'): x['lat'], x['lon'] = e['lat'], e['lon']
          x['players'].add(player)
    for h in csv.DictReader(open(os.path.join(root, 'data', 'holes.csv'), encoding='utf-8')):
        e = ev.get(h['event_id'])
        if not e: continue
        c = rounds_course.get((h['event_id'], h['round'])) or e.get('course', '')
        x = courses.get(c)
        if not x: continue
        x['holes'] += 1
        n = int(h['hole'])
        if h['par']: x['pars'][(n, h['par'])] += 1
        if (h.get('yards') or '').isdigit() and int(h['yards']) > 50: x['yards'][n].append(int(h['yards']))

w = csv.writer(sys.stdout, lineterminator='\n')
fx = {}
fp = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'maps', 'fixes.json')
if os.path.exists(fp): fx = json.load(open(fp, encoding='utf-8'))
w.writerow(['course', 'location', 'approx_lat', 'approx_lon', 'holes_played', 'player', 'card_pars', 'card_yards', 'which_course', 'course_par', 'course_yards', 'research'])
for c, x in sorted(courses.items(), key=lambda kv: -kv[1]['holes']):
    if not x['lat']: continue
    par = {}
    for (n, p), k in x['pars'].most_common():
        par.setdefault(n, p)
    pars = ''.join(par.get(n, '') or '.' for n in range(1, 19)) if par else ''
    yds = ','.join(str(round(statistics.median(x['yards'][n]))) if x['yards'].get(n) else '' for n in range(1, 19)) if x['yards'] else ''
    h = fx.get(c, {})
    w.writerow([c, x['location'], x['lat'], x['lon'], x['holes'], ' & '.join(sorted(x['players'])), pars, yds,
                h.get('course', ''), h.get('par', ''), h.get('yards', ''), h.get('why', '') if h.get('course') else ''])
