"""Hole maps for the page: real hole shapes from maps/hole_maps.csv (OpenStreetMap, made by .github/workflows/hole-maps.yml)
for each course this player has played, checked against her own scorecards before they are used.

A course's map is used when its hole lengths follow the pattern of her card yardages (each hole within 15% of the
course-wide ratio, since maps run from the back tee and she plays shorter tees) for at least 70% of holes, or, without
yardages, when the par 3s are the short holes. Nines numbered the other way round from her card are swapped back.
maps/fixes.json can point one course at another's map ("use"), force a nine swap ("swap_nines") or hide a map ("hide").

Third source: maps/golfpass.json (GolfPass's GolfNow GPS layouts: each hole's centre line and green outline),
same rules as BlueGolf. Second source: maps/bluegolf.json (BlueGolf's tee, dogleg and green positions for each hole, gathered from its course
directory). Used where OpenStreetMap has no map that fits her card: each hole is drawn tee -> dogleg -> green with a
green of the right depth, but without fairway or bunker shapes. It goes through the same scorecard check.

Returns {course: {"H": {hole: "x y x y ..."}, "F": [[kind, "near|holes", "x y ..."]], "fit": "15/18", "note": "..."}}
with points in yards from the course centre (x east, y north)."""
import csv, json, math, os, re, statistics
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
    pr = [(lens[f(h)], y) for h, y in yd.items() if f(h) in lens and lens[f(h)] > 40]   # a zero-length hole is missing data
    if len(pr) >= 6:
        k = statistics.median(a / b for a, b in pr)
        return sum(abs(a / b / k - 1) < 0.15 for a, b in pr), len(pr), 'yards'
    pp = [(lens[f(h)], p) for h, p in par.items() if f(h) in lens and lens[f(h)] > 40]
    if len(pp) >= 6: return sum((a < 260) == (p == 3) for a, p in pp), len(pp), 'pars'
    return None, 0, ''

def _bluegolf(d):
    """BlueGolf courses as {name: (H, F, note)} in the same yards-from-centre form as hole_maps.csv."""
    p = os.path.join(d, 'bluegolf.json')
    if not os.path.exists(p): return {}
    out = {}
    for c in json.load(open(p, encoding='utf-8')):
        if c.get('status') != 'found' or len(c.get('tee', [])) < 9: continue
        pts = c['tee'] + c['green']
        la0 = sum(q[0] for q in pts) / len(pts); lo0 = sum(q[1] for q in pts) / len(pts)
        ky, kx = 110574 / 0.9144, 111320 * math.cos(math.radians(la0)) / 0.9144
        Y = lambda q: ((q[1] - lo0) * kx, (q[0] - la0) * ky)
        H, F = {}, []
        for i, (t, g) in enumerate(zip(c['tee'], c['green'])):
            if not (t[0] and g[0]): continue
            T, G = Y(t), Y(g); path = [T]
            if i < len(c.get('dog', [])) and c['dog'][i][0]:
                D = Y(c['dog'][i])
                if math.dist(D, T) > 25 and math.dist(D, G) > 25: path.append(D)
            path.append(G)
            n = i + 1
            H[n] = ' '.join(f'{x:.0f} {y:.0f}' for p_ in path for x, y in [p_])
            r = 14
            if i < len(c.get('back', [])) and c['back'][i][0]: r = max(9, min(25, math.dist(Y(c['back'][i]), G)))
            F.append(['green', str(n), ' '.join(f'{G[0] + r * math.cos(a * math.pi / 8):.0f} {G[1] + r * 0.8 * math.sin(a * math.pi / 8):.0f}' for a in range(16))])
            F.append(['tee', str(n), ' '.join(f'{T[0] + dx:.0f} {T[1] + dy:.0f}' for dx, dy in [(-6, -4), (6, -4), (6, 4), (-6, 4)])])
        pars = next((t['par'] for t in c.get('tees', []) if len(t.get('par', '')) >= 18), '')
        out[c['course']] = (H, F, pars)
    return out

def _golfpass(d):
    """GolfPass (GolfNow GPS) layouts as {name: (H, F, pars)}: each hole's centre line and green outline."""
    out = {}
    # golfpass.json, then later passes (golfpass_batch_*.json): a later file replaces a course it found again
    files = [f for f in ['golfpass.json'] + sorted(f for f in os.listdir(d) if f.startswith(('golfpass_batch_', 'golfpass_spain')) and f.endswith('.json'))
             if os.path.exists(os.path.join(d, f))]
    for c in (c for f in files for c in json.load(open(os.path.join(d, f), encoding='utf-8'))):
        if c.get('status') != 'found': continue
        pts = [q for h in c['holes'] for q in h['path']]
        if not pts: continue
        la0 = sum(q[0] for q in pts) / len(pts); lo0 = sum(q[1] for q in pts) / len(pts)
        ky, kx = 110574 / 0.9144, 111320 * math.cos(math.radians(la0)) / 0.9144
        Y = lambda q: ((q[1] - lo0) * kx, (q[0] - la0) * ky)
        H, F = {}, []
        for h in c['holes']:
            if len(h['path']) < 2: continue
            P = [Y(q) for q in h['path']]
            H[h['n']] = ' '.join(f'{x:.0f} {y:.0f}' for x, y in P)
            g_ = [Y(q) for q in h.get('green') or []]
            big = g_ and max(math.dist(q, r) for q in g_ for r in g_) > 120   # a broken outline, not a green
            if len(g_) >= 4 and not big: F.append(['green', str(h['n']), ' '.join(f'{x:.0f} {y:.0f}' for x, y in g_)])
            T = P[0]; F.append(['tee', str(h['n']), ' '.join(f'{T[0] + dx:.0f} {T[1] + dy:.0f}' for dx, dy in [(-6, -4), (6, -4), (6, 4), (-6, 4)])])
        for n, k, la, lo in c.get('haz', []):   # GolfPass marks bunkers and water as points: draw each as a small patch
            X0, Y0 = Y((la, lo)); r = 9 if k == 'b' else 15
            F.append(['bunker' if k == 'b' else 'water', str(n), ' '.join(f'{X0 + r * math.cos(t * math.pi / 6):.0f} {Y0 + r * 0.75 * math.sin(t * math.pi / 6):.0f}' for t in range(12))])
        out[c['course']] = (H, F, ''.join(str(h['par']) for h in c['holes']))
    return out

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
    bg = _bluegolf(d); gp = _golfpass(d)
    H, F = defaultdict(dict), defaultdict(list)
    # OpenStreetMap shapes: hole_maps.csv from the weekly workflow, plus batches fetched elsewhere (hole_maps_batch_*.csv)
    files = ['hole_maps.csv'] + sorted(f for f in os.listdir(d) if f.startswith('hole_maps_batch_') and f.endswith('.csv'))
    for fn in files:
        seen = set()
        for r in csv.DictReader(open(os.path.join(d, fn), encoding='utf-8')):
            if r['course'] not in src or (r['course'] in H and r['course'] not in seen): continue   # first file with a course wins
            seen.add(r['course'])
            if r['kind'] == 'hole': H[r['course']][int(r['hole'])] = r['pts']
            else: F[r['course']].append([r['kind'], r['near'], r['pts']])
    # Layouts found by research (research_hole_maps_*.csv: matched to the course each event used) and unchecked GolfCore
    # candidates (golfcore_candidates_*.csv: lowest priority; a card, where she has one, still has to match)
    research, cands = {}, {}
    for pre, dest in (('research_hole_maps', research), ('golfcore_candidates', cands)):
        for fn in sorted(f for f in os.listdir(d) if f.startswith(pre) and f.endswith('.csv')):
            for r in csv.DictReader(open(os.path.join(d, fn), encoding='utf-8')):
                if r['kind'] != 'hole': continue
                x = dest.setdefault(r['course'], {'H': {}, 'src': 'bluegolf' if r['source'].startswith('BlueGolf') else 'golfcore', 'pars': ''})
                x['H'][int(r['hole'])] = r['pts']
                m = re.search(r'pars (\d{18})', r['source'])
                if m: x['pars'] = m.group(1)
    # BlueGolf layouts saved as hole rows by the golf stats project (bluegolf_hole_maps_*.csv): used where bluegolf.json has none
    for fn in sorted(f for f in os.listdir(d) if f.startswith('bluegolf_hole_maps') and f.endswith('.csv')):
        extra = defaultdict(dict)
        for r in csv.DictReader(open(os.path.join(d, fn), encoding='utf-8')):
            if r['kind'] == 'hole': extra[r['course']][int(r['hole'])] = r['pts']
        for c, hh in extra.items():
            if c not in bg or sum(1 for p in bg[c][0].values() if _len(p) > 40) < 9: bg[c] = (hh, [], '')
    out = {}
    for c, s in want.items():
      rs, cd = research.get(s) or {}, cands.get(s) or {}
      # GolfPass (green outlines, bunker and water marks) ahead of BlueGolf/GolfCore centre lines
      for srcname, HH, FF, bgnote in (('osm', H.get(s, {}), F.get(s, []), ''), ('golfpass',) + (gp.get(s) or ({}, [], '')),
                                      ('bluegolf',) + (bg.get(s) or ({}, [], '')),
                                      (rs.get('src', 'golfcore'), rs.get('H', {}), [], rs.get('pars', '')),
                                      ('golfcore', cd.get('H', {}), [], cd.get('pars', ''))):
        pref = fixes.get(c, {}).get('prefer')   # e.g. 'golfpass' when OpenStreetMap drew another course at the club
        if pref and srcname != pref and pref == 'golfpass' and s in gp: continue
        from_research = bool(rs) and HH is rs.get('H')
        HH = {n: p for n, p in HH.items() if _len(p) > 40}     # drop holes with no real length (missing positions)
        if len(HH) < 9: continue
        lens = {n: _len(p) for n, p in HH.items()}
        Y = {n: statistics.median(v) for n, v in yd[c].items()}
        a, b = _fit(lens, Y, par[c], False), _fit(lens, Y, par[c], True)
        swap = bool(fixes.get(c, {}).get('swap_nines')) or (b[0] is not None and a[0] is not None and b[0] >= a[0] + 0.25 * a[1]
                                                            and (b[2] == 'yards' or (b[1] >= 14 and b[0] == b[1])))
        good, n, basis = b if swap else a
        if srcname in ('bluegolf', 'golfpass', 'golfcore') and bgnote and len(par[c]) >= 14:
            # BlueGolf gives each hole's par: a matching 18-hole par sequence confirms the course even when her tees
            # (junior tees especially) don't follow the back-tee lengths
            sw_ = (lambda h: h + 9 if h <= 9 else h - 9) if swap else (lambda h: h)
            pm = sum(1 for h, p_ in par[c].items() if 0 < sw_(h) <= len(bgnote) and bgnote[sw_(h) - 1] == str(p_))
            if pm >= len(par[c]) - 1 and (good is None or good < 0.7 * n): good, n, basis = pm, len(par[c]), 'pars match'
        thr = 0.6 if from_research else 0.7   # research already matched these to the course the event used
        if srcname == 'osm' and good is not None and good < thr * n:
            # her tees (junior, women's) can scale unevenly; if the shapes follow a layout that did pass her card
            # (BlueGolf, GolfPass or research), it is the same routing, so keep the richer OpenStreetMap shapes
            for alt in (bg.get(s, ({},))[0], (gp.get(s) or ({},))[0], rs.get('H', {}), cd.get('H', {})):
                altl = {k: _len(v) for k, v in (alt or {}).items() if _len(v) > 40}
                pr = [(lens[h], altl[h]) for h in altl if h in lens]
                if len(pr) >= 14:
                    k_ = statistics.median(a / b for a, b in pr)
                    m_ = sum(abs(a / b / k_ - 1) < 0.12 for a, b in pr)
                    if m_ >= 0.85 * len(pr):
                        a2 = _fit(altl, Y, par[c], swap)
                        if a2[0] is not None and a2[0] >= 0.6 * a2[1] or (bgnote and a2[0] is None):
                            good, n, basis = m_, len(pr), 'holes match a layout that fits her card'; break
        if good is not None and good < thr * n: continue      # doesn't fit her card: likely the wrong course or routing
        sw = (lambda h: h + 9 if h <= 9 else h - 9) if swap else (lambda h: h)
        inv = {sw(h): h for h in range(1, 19)}                 # map hole -> her hole number
        holes_ = {inv.get(m, m): p for m, p in HH.items()}
        feats = [[k, '|'.join(str(inv.get(int(x), x)) for x in near.split('|') if x), p] for k, near, p in FF]
        note = []
        if srcname == 'bluegolf': note.append('tee and green positions from BlueGolf, without fairway or bunker shapes')
        if srcname == 'golfcore': note.append('tee and green positions from GolfCore, without fairway or bunker shapes')
        if srcname == 'golfpass': note.append('hole lines and greens from GolfPass (GolfNow GPS); bunkers and water marked where they are, not their full shapes')
        if s != c: note.append(f'map of {s}')
        if swap: note.append('nines numbered the other way round on the map; matched to her card')
        out[c] = {'H': holes_, 'F': feats, 'fit': f'{good}/{n} {basis}' if good is not None else '', 'note': '; '.join(note), 'src': srcname}
        break
    return out
