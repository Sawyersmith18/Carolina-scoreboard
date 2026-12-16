"""Hole maps for the page: real hole shapes from maps/hole_maps.csv (OpenStreetMap, made by .github/workflows/hole-maps.yml)
for each course this player has played, checked against her own scorecards before they are used.

A course's map is used when its hole lengths follow the pattern of her card yardages (each hole within 15% of the
course-wide ratio, since maps run from the back tee and she plays shorter tees) for at least 70% of holes, or, without
yardages, when the par 3s are the short holes. Nines numbered the other way round from her card are swapped back.
maps/fixes.json can point one course at another's map ("use"), force a nine swap ("swap_nines") or hide a map ("hide").

Returns {course: {"H": {hole: "x y x y ..."}, "F": [[kind, "near|holes", "x y ..."]], "fit": "15/18", "note": "..."}}
with points in yards from the course centre (x east, y north)."""
import csv, json, math, os, statistics
from collections import defaultdict

def _dir(root):
    for d in (os.path.join(root, 'maps'), os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'maps')):
        if os.path.exists(os.path.join(d, 'hole_maps.csv')): return d
    return None

def _len(s):
    a = list(map(float, s.split())); p = list(zip(a[::2], a[1::2]))
    return sum(math.dist(p[i], p[i + 1]) for i in range(len(p) - 1))

def _fit(lens, yd, par, swap):
    f = (lambda h: h + 9 if h <= 9 else h - 9) if swap else (lambda h: h)
    pr = [(lens[f(h)], y) for h, y in yd.items() if f(h) in lens]
    if len(pr) >= 6:
        k = statistics.median(a / b for a, b in pr)
        return sum(abs(a / b / k - 1) < 0.15 for a, b in pr), len(pr), 'yards'
    pp = [(lens[f(h)], p) for h, p in par.items() if f(h) in lens]
    if len(pp) >= 6: return sum((a < 260) == (p == 3) for a, p in pp), len(pp), 'pars'
    return None, 0, ''

def for_page(root, events, holes, rounds=()):
    d = _dir(root)
    if not d: return {}
    fixes = {}
    if os.path.exists(os.path.join(d, 'fixes.json')):
        fixes = {k: v for k, v in json.load(open(os.path.join(d, 'fixes.json'), encoding='utf-8')).items() if not k.startswith('_')}
    ev = {e['event_id']: e for e in events}
    rc = {(r['event_id'], r['round']): r['course'] for r in rounds if r.get('course')}
    yd, par = defaultdict(lambda: defaultdict(list)), defaultdict(dict)
    for h in holes:
        c = rc.get((h['event_id'], h['round'])) or (ev.get(h['event_id']) or {}).get('course', '')
        if not c: continue
        n = int(h['hole'])
        if h.get('par'): par[c][n] = int(h['par'])
        if (h.get('yards') or '').isdigit() and int(h['yards']) > 50: yd[c][n].append(int(h['yards']))
    played = {n.strip() for e in events for n in (e.get('course') or '').split(' / ') if n.strip()} | set(rc.values())
    want = {c: (fixes.get(c, {}).get('use') or c) for c in played if not fixes.get(c, {}).get('hide')}
    src = set(want.values())
    H, F = defaultdict(dict), defaultdict(list)
    for r in csv.DictReader(open(os.path.join(d, 'hole_maps.csv'), encoding='utf-8')):
        if r['course'] not in src: continue
        if r['kind'] == 'hole': H[r['course']][int(r['hole'])] = r['pts']
        else: F[r['course']].append([r['kind'], r['near'], r['pts']])
    out = {}
    for c, s in want.items():
        if len(H.get(s, {})) < 9: continue
        lens = {n: _len(p) for n, p in H[s].items()}
        Y = {n: statistics.median(v) for n, v in yd[c].items()}
        a, b = _fit(lens, Y, par[c], False), _fit(lens, Y, par[c], True)
        swap = bool(fixes.get(c, {}).get('swap_nines')) or (b[0] is not None and a[0] is not None and b[0] >= a[0] + 0.25 * a[1]
                                                            and (b[2] == 'yards' or (b[1] >= 14 and b[0] == b[1])))
        good, n, basis = b if swap else a
        if good is not None and good < 0.7 * n: continue      # doesn't fit her card: likely the wrong course or routing
        sw = (lambda h: h + 9 if h <= 9 else h - 9) if swap else (lambda h: h)
        inv = {sw(h): h for h in range(1, 19)}                 # map hole -> her hole number
        holes_ = {inv.get(m, m): p for m, p in H[s].items()}
        feats = [[k, '|'.join(str(inv.get(int(x), x)) for x in near.split('|') if x), p] for k, near, p in F[s]]
        note = []
        if s != c: note.append(f'map of {s}')
        if swap: note.append('nines numbered the other way round on the map; matched to her card')
        out[c] = {'H': holes_, 'F': feats, 'fit': f'{good}/{n} {basis}' if good is not None else '', 'note': '; '.join(note)}
    return out
