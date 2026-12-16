"""Build maps/hole_maps.csv: hole paths and course features for every course in maps/requests.csv,
from OpenStreetMap (c) OpenStreetMap contributors, ODbL. Started from SawyerGolf's scripts/pro_hole_maps.py.

Added here: her scorecard (card_pars, card_yards in requests.csv) picks between routings when one area holds
several courses, catches nines numbered the other way round, and chooses between candidate course areas.
maps/fixes.json can point a course at a better search name or location. With --keep, courses already
mapped and matching her card are copied from the existing output instead of fetched again.

Where it runs: GitHub Actions (.github/workflows/hole-maps.yml); this Claude workspace can't reach OpenStreetMap. Data comes from the OpenStreetMap editing API's map call,
  https://api.openstreetmap.org/api/0.6/map.json?bbox=<min_lon>,<min_lat>,<max_lon>,<max_lat>
(Overpass would be the usual tool, but overpass-api.de doesn't answer from this workspace), plus
  https://api.openstreetmap.org/api/0.6/relation/<id>/full.json for course boundaries drawn as relations.
When a course isn't near the given coordinates, it is looked up by name with OpenStreetMap's Nominatim search,
  https://nominatim.openstreetmap.org/search?q=<course name, place>&format=jsonv2&limit=10
keeping only results tagged leisure=golf_course. Calls run one at a time with a pause between them,
and every answer is cached on disk.

Steps for each requested course:
 1. Search a box around the approximate coordinates (widening up to ~5 km) for leisure=golf_course areas,
    and pick the one whose name best matches the requested name (sub-course in brackets counts most).
 2. Download the whole boundary's box, keep golf=hole ways numbered 1-18 inside the boundary
    (filtered by golf:course:name when a resort maps several courses in one area), and keep fairways, greens,
    bunkers, tees and water inside the boundary that sit within 70 yards (water 45) of a hole.
    When one boundary holds several unnamed courses, the holes are split into routings by matching each
    green to the nearest next tee, and the report says which routing was used (it may be the wrong course).
    Courses with no boundary of their own (see SPECIAL) use the resort's area minus its other named courses.
 3. Write points in yards from the boundary's centre (x east, y north), the same format as SawyerGolf's holeMaps.
Usage: python3 osm_hole_maps.py maps/requests.csv maps/hole_maps.csv maps/report.csv [--keep] [--fixes maps/fixes.json]"""
import signal, glob
import csv, json, math, os, re, subprocess, sys, time
CACHE = os.environ.get('OSM_CACHE', os.path.expanduser('~/.cache/osm/'))
os.makedirs(CACHE, exist_ok=True)
API = 'https://api.openstreetmap.org/api/0.6/'

def fetch(path, key):
    out = CACHE + key + '.json'
    if os.path.exists(out) and os.path.getsize(out) > 200:
        try: return json.load(open(out))
        except Exception: pass
    for i in range(4):
        r = subprocess.run(['curl', '-s', '-m', '180', '-A', 'golf-hole-maps/1.0 (+https://github.com/Sawyersmith18/Carolina-scoreboard)', '-o', out, '-w', '%{http_code}', API + path], capture_output=True, text=True)
        time.sleep(1.2)
        if r.stdout == '200': return json.load(open(out))
        if r.stdout in ('400', '509', '404', '410'):
            if os.path.exists(out): os.remove(out)
            return {'error': r.stdout}
        time.sleep(4 * (i + 1))
    return {'error': 'failed'}

def nominatim(q):
    key = 'n_' + re.sub(r'\W+', '_', q.lower())[:120]; out = CACHE + key + '.json'
    if os.path.exists(out):
        try: return json.load(open(out))
        except Exception: pass
    import urllib.parse
    r = subprocess.run(['curl', '-s', '-m', '60', '-A', 'golf-hole-maps/1.0 (+https://github.com/Sawyersmith18/Carolina-scoreboard)', '-o', out, '-w', '%{http_code}',
                        'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=10&q=' + urllib.parse.quote(q)], capture_output=True, text=True)
    time.sleep(1.3)
    try: return json.load(open(out)) if r.stdout == '200' else []
    except Exception: return []

EXPAND = [(r'\bG&CC\b', 'Golf and Country Club'), (r'\bG & CC\b', 'Golf and Country Club'), (r'\bGC\b', 'Golf Club'), (r'\bCC\b', 'Country Club')]
def variants(name, location):
    base = re.sub(r'\s*\(.*?\)', '', name).replace(', Sweden', '').replace(', Italy', '').strip()
    sub = ' '.join(re.findall(r'\((.*?)\)', name))
    full = base
    for a, b in EXPAND: full = re.sub(a, b, full)
    city = location.split(',')[0].strip()
    vs = [f'{full}, {city}', full, f'{base}, {city}', base]
    if 'Golf Club' in full: vs += [full.replace('Golf Club', 'Golf Course'), full.replace('Golf Club', '').strip() + ' golf']
    if 'Golf Course' in full: vs.append(full.replace('Golf Course', 'Golf Club'))
    if sub: vs.insert(0, f'{full} {sub}'); vs.insert(1, f'{sub} Golf Course')
    return list(dict.fromkeys(v for v in vs if v))

def find_by_name(name, location, lat, lon):
    seen = {}
    for q in variants(name, location):
        for x in nominatim(q):
            if x.get('category') != 'leisure' or x.get('type') != 'golf_course' or x.get('osm_type') not in ('way', 'relation'): continue
            dkm = dist_m((float(x['lat']), float(x['lon'])), (lat, lon)) / 1000
            if dkm > 80: continue
            seen[(x['osm_type'], x['osm_id'])] = (x, dkm)
        if seen: break
    best = None
    for (t, i), (x, dkm) in seen.items():
        full = fetch(f'{t}/{i}/full.json', f'{t[0]}_{i}')
        if 'error' in full: continue
        g = Geo(full['elements']); e = (g.W if t == 'way' else g.R).get(i)
        if not e: continue
        rings = [r for r in g.rings(e) if len(r) > 3]
        if not rings: continue
        pts = [p for r in rings for p in r]; c = (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))
        nm = e.get('tags', {}).get('name', '') or x.get('name', '')
        sc = name_score(name, nm)
        cand = (sc - dkm * 0.01, sc, dkm, e, rings, c, nm, 'name search')
        if best is None or cand[0] > best[0]: best = cand
    return best

# Courses with no boundary of their own in OpenStreetMap: use the resort's area, drop holes that sit inside
# the resort's other named courses, and pick the routing whose first tee is nearest a known point.
SPECIAL = {
    'Bandon Dunes Golf Resort (Bandon Dunes)': dict(area=('way', 362513477), home=(43.1880, -124.3900),
        why='Bandon Dunes (the course) has no boundary in OpenStreetMap; used the resort area minus its other named courses'),
}

def special_hit(name, lat, lon):
    sp = SPECIAL[name]; t, i = sp['area']
    full = fetch(f'{t}/{i}/full.json', f'{t[0]}_{i}'); g = Geo(full['elements']); e = (g.W if t == 'way' else g.R)[i]
    rings = [r for r in g.rings(e) if len(r) > 3]; pts = [p for r in rings for p in r]
    c = (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))
    return (1, 1, dist_m(c, (lat, lon)) / 1000, e, rings, c, e.get('tags', {}).get('name', ''), 'special: ' + sp['why'])

def box(lat, lon, dlat):
    dlon = dlat / max(0.2, math.cos(math.radians(lat)))
    return (lon - dlon, lat - dlat, lon + dlon, lat + dlat)

def get_box(b, depth=0):
    """All elements in a bbox, splitting into quarters when the API says it's too big."""
    key = 'b_' + '_'.join(f'{v:.4f}' for v in b)
    d = fetch('map.json?bbox=' + ','.join(f'{v:.5f}' for v in b), key)
    if 'error' not in d: return d['elements']
    if d['error'] == '400' and depth < 3:
        x0, y0, x1, y1 = b; xm, ym = (x0 + x1) / 2, (y0 + y1) / 2
        els = {}
        for q in [(x0, y0, xm, ym), (xm, y0, x1, ym), (x0, ym, xm, y1), (xm, ym, x1, y1)]:
            for e in get_box(q, depth + 1): els[(e['type'], e['id'])] = e
        return list(els.values())
    return []

STOP = set('golf club gc cc country course the g and resort at of links g&cc & c club. center centre complex conference'.split())
def toks(s): return [t for t in re.findall(r"[a-z0-9]+", s.lower().replace('&', ' and ').replace("'", '')) if t not in STOP]
def name_score(req, name):
    if not name: return 0
    main = re.sub(r'\(.*?\)', ' ', req); sub = ' '.join(re.findall(r'\((.*?)\)', req))
    a, b = set(toks(main)), set(toks(name)); s = len(a & b) / max(1, len(a | b))
    if sub:
        sb = set(toks(sub))
        if sb and sb <= b: s += 0.6
        elif sb & b: s += 0.3
    return s

class Geo:
    def __init__(self, els):
        self.N = {e['id']: (e['lat'], e['lon']) for e in els if e['type'] == 'node'}
        self.W = {e['id']: e for e in els if e['type'] == 'way'}
        self.R = {e['id']: e for e in els if e['type'] == 'relation'}
    def add(self, els):
        for e in els:
            if e['type'] == 'node': self.N[e['id']] = (e['lat'], e['lon'])
            elif e['type'] == 'way': self.W[e['id']] = e
            else: self.R[e['id']] = e
    def coords(self, w): return [self.N[n] for n in w['nodes'] if n in self.N]
    def rings(self, e):
        """Outer rings of a way or multipolygon relation, as lists of (lat, lon)."""
        if e['type'] == 'way': return [self.coords(e)]
        segs = [self.coords(self.W[m['ref']]) for m in e['members'] if m['type'] == 'way' and m.get('role', 'outer') in ('outer', '') and m['ref'] in self.W]
        segs = [s for s in segs if len(s) > 1]; rings = []
        while segs:
            ring = segs.pop(0)
            while ring[0] != ring[-1]:
                for i, s in enumerate(segs):
                    if s[0] == ring[-1]: ring += s[1:]; segs.pop(i); break
                    if s[-1] == ring[-1]: ring += s[::-1][1:]; segs.pop(i); break
                else: break
            rings.append(ring)
        return rings

def inside(pt, rings):
    y, x = pt; c = False
    for r in rings:
        for i in range(len(r) - 1):
            (y1, x1), (y2, x2) = r[i], r[i + 1]
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: c = not c
    return c

def kind(t):
    g = t.get('golf')
    if g in ('hole', 'fairway', 'green', 'tee'): return g
    if g == 'bunker' or t.get('natural') == 'sand': return 'bunker'
    if g in ('water_hazard', 'lateral_water_hazard') or t.get('natural') == 'water' or t.get('water'): return 'water'
    return None

def dp(p, eps):
    if len(p) < 3: return p
    a, b = p[0], p[-1]; dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy); mx, mi = 0, 0
    for k in range(1, len(p) - 1):
        q = p[k]; d = abs(dy * q[0] - dx * q[1] + b[0] * a[1] - b[1] * a[0]) / L if L else math.hypot(q[0] - a[0], q[1] - a[1])
        if d > mx: mx, mi = d, k
    if mx > eps: return dp(p[:mi + 1], eps)[:-1] + dp(p[mi:], eps)
    return [a, b]
def segd(q, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]; L2 = dx * dx + dy * dy
    t = 0 if not L2 else max(0, min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L2))
    return math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy)
def pathd(q, path): return min(segd(q, path[k], path[k + 1]) for k in range(len(path) - 1))
def dist_m(a, b): return math.hypot((a[1] - b[1]) * 111320 * math.cos(math.radians(a[0])), (a[0] - b[0]) * 110574)

def find_course(name, lat, lon):
    best = None; seen = {}
    for dl in (0.012, 0.025, 0.045):   # farther than this, the name search finds it (a wider box was far too slow in towns)
        els = get_box(box(lat, lon, dl)); g = Geo(els)
        for e in list(g.W.values()) + list(g.R.values()):
            t = e.get('tags', {})
            if t.get('leisure') != 'golf_course': continue
            if e['type'] == 'relation' and not all(m['ref'] in g.W for m in e['members'] if m['type'] == 'way'):
                full = fetch(f"relation/{e['id']}/full.json", f"r_{e['id']}"); g.add(full.get('elements', []))
            rings = [r for r in g.rings(e) if len(r) > 3]
            if not rings: continue
            pts = [p for r in rings for p in r]; c = (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))
            sc = name_score(name, t.get('name', '') + ' ' + t.get('alt_name', '') + ' ' + t.get('official_name', ''))
            dkm = dist_m(c, (lat, lon)) / 1000
            cand = (sc - dkm * 0.02, sc, dkm, e, rings, c, t.get('name', ''))
            seen[(e['type'], e['id'])] = cand
        good = [c for c in seen.values() if c[1] >= 0.34]
        if good: best = max(good, key=lambda c: c[0]); break
    if not best:
        near = [c for c in seen.values() if c[2] < 1.2]
        if near: best = min(near, key=lambda c: c[2]); best = best + ('location',)
    else: best = best + ('name',)
    return best

CARD = {}   # course -> {hole: card yards} and {hole: par}, from requests.csv
def plen(p): return sum(math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) for i in range(len(p) - 1))
def card_fit(name, lens):
    """How well mapped hole lengths (yards, by hole number) fit her card. Maps run from the back tee and she plays
    shorter tees, so the test is the pattern: each hole within 15% of the course-wide ratio. Without card yards,
    par 3s should be the short holes. Returns (score 0-1, holes compared, nines swapped?)."""
    yd, par = CARD.get(name, ({}, {}))
    def fit(swap):
        f = (lambda h: h + 9 if h <= 9 else h - 9) if swap else (lambda h: h)
        pr = [(lens[f(h)], y) for h, y in yd.items() if f(h) in lens]
        if len(pr) >= 6:
            k = sorted(a / b for a, b in pr)[len(pr) // 2]
            return sum(abs(a / b / k - 1) < 0.15 for a, b in pr) / len(pr), len(pr)
        pp = [(lens[f(h)], p) for h, p in par.items() if f(h) in lens]
        if len(pp) >= 6: return sum((a < 260) == (p == 3) for a, p in pp) / len(pp), len(pp)
        return None, 0
    a, b = fit(False), fit(True)
    if a[0] is None: return None, 0, False
    if b[0] is not None and b[0] >= a[0] + 0.25: return b[0], b[1], True
    return a[0], a[1], False

def forced_hit(name, ref, lat, lon):   # from SawyerGolf: a boundary set by hand, e.g. way/123456 or relation/7891011
    t, i = ref.split('/'); i = int(i)
    full = fetch(f'{t}/{i}/full.json', f'{t[0]}_{i}'); g = Geo(full['elements']); e = (g.W if t == 'way' else g.R)[i]
    rings = [r for r in g.rings(e) if len(r) > 3]; pts = [p for r in rings for p in r]
    c = (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))
    return (1, 1, dist_m(c, (lat, lon)) / 1000, e, rings, c, e.get('tags', {}).get('name', ''), 'set by hand (osm in fixes.json)')

FIX = {}
def build(name, lat, lon, location=''):
    fx = FIX.get(name, {})
    if fx.get('osm'): return build_from(name, forced_hit(name, fx['osm'], lat, lon))
    if fx.get('lat'): lat, lon = float(fx['lat']), float(fx['lon'])
    if fx.get('search'): location = fx.get('location', location)
    if name in SPECIAL: return build_from(name, special_hit(name, lat, lon))
    hits = []
    h1 = find_course(name, lat, lon)
    if h1: hits.append(h1)
    subt = set(toks(' '.join(re.findall(r'\((.*?)\)', name))))
    sub_missing = bool(subt) and h1 is not None and not subt <= set(toks(h1[6]))
    if not h1 or h1[-1] == 'location' or h1[1] < 0.5 or sub_missing:
        h2 = find_by_name(name, location, lat, lon)
        if h2 and not (h1 and h2[3]['id'] == h1[3]['id']): hits.append(h2)
    if not hits: return None, 'no golf course area found near the coordinates or by name search'
    results = [build_from(name, h) for h in hits]
    fits = lambda r: (r[1]['card_fit'] if r[1]['card_fit'] is not None else 0.5)
    if (fx.get('search') or all(fits(r) < 0.6 for r in results)) and not any(h[-1] == 'name search' for h in hits):
        h3 = find_by_name(fx.get('search') or name, location, lat, lon)
        if h3 and not any(h3[3]['id'] == h[3]['id'] for h in hits): results.append(build_from(name, h3))
    best = max(results, key=lambda r: (r[1]['holes'] >= 9, round(fits(r), 1), r[1]['holes'], r[1]['name_score']))
    if 'routings' in best[1]['notes']: ROUTE_USE[best[1]['osm']] = ROUTE_USE.get(best[1]['osm'], 0) + 1
    return best

ROUTE_USE = {}   # (osm type, id) -> how many rows have already taken a routing from this area

def routings(cand):
    """Split holes into separate 18-hole routings when one area holds several courses.
    Walking hole by hole from the first hole drawn on every course, each step matches the routings' current
    greens to the next hole's copies so the total green-to-next-tee distance is smallest (no greedy stealing)."""
    import itertools
    refs = sorted(cand); m = max(len(v) for v in cand.values())
    if m == 1: return [{r: cand[r][0] for r in refs}]
    d = lambda a, b: math.hypot((a[1] - b[1]) * math.cos(math.radians(a[0])), a[0] - b[0])
    k0 = refs.index(next(r for r in refs if len(cand[r]) == m))
    chains = [{refs[k0]: o} for o in cand[refs[k0]]]
    for step, seq in ((1, refs[k0 + 1:]), (-1, refs[:k0][::-1])):
        cur = refs[k0]
        for r in seq:
            opts = cand[r]
            end = (lambda ch: ch[cur][2][-1]) if step == 1 else (lambda ch: ch[cur][2][0])
            start = (lambda o: o[2][0]) if step == 1 else (lambda o: o[2][-1])
            if len(opts) >= m:
                best = min(itertools.permutations(opts, m), key=lambda perm: sum(d(end(ch), start(o)) for ch, o in zip(chains, perm)))
                for ch, o in zip(chains, best): ch[r] = o
            else:
                for ch in chains: ch[r] = min(opts, key=lambda o: d(end(ch), start(o)))
            cur = r
    return chains

def build_from(name, hit):
    _, sc, dkm, e, rings, c, osm_name, how = hit
    pts = [p for r in rings for p in r]
    la0, la1 = min(p[0] for p in pts) - 0.002, max(p[0] for p in pts) + 0.002
    lo0, lo1 = min(p[1] for p in pts) - 0.003, max(p[1] for p in pts) + 0.003
    g = Geo(get_box((lo0, la0, lo1, la1)))
    lat0, lon0 = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
    k = math.cos(math.radians(lat0))
    P = lambda q: (round((q[1] - lon0) * k * 111320 / 0.9144), round((q[0] - lat0) * 110574 / 0.9144))
    sub = ' '.join(re.findall(r'\((.*?)\)', name)); subt = set(toks(sub))
    cand = {}
    for w in g.W.values():
        t = w.get('tags', {})
        if t.get('golf') != 'hole': continue
        ref = t.get('ref', '')
        if not re.fullmatch(r'\d+', ref) or not 1 <= int(ref) <= 18: continue
        cs = g.coords(w)
        if len(cs) < 2: continue
        mid = cs[len(cs) // 2]
        if not (inside(mid, rings) or inside(cs[0], rings) or inside(cs[-1], rings)): continue
        cn = t.get('golf:course:name', '') or t.get('golf:course', '')
        cand.setdefault(int(ref), []).append((cn, w['id'], cs))
    sp = SPECIAL.get(name)
    if sp:
        others = []
        for o in list(g.W.values()) + list(g.R.values()):
            if o.get('tags', {}).get('leisure') == 'golf_course' and o['id'] != e['id']:
                try: others += [r for r in g.rings(o) if len(r) > 3]
                except KeyError: pass
        cand = {r: [x for x in v if not inside(x[2][len(x[2]) // 2], others) and not x[0]] for r, v in cand.items()}
        cand = {r: v for r, v in cand.items() if v}
    courses = sorted({cn for v in cand.values() for cn, _, _ in v if cn})
    pick_cn = None
    if courses:
        scored = sorted(courses, key=lambda cn: -(len(subt & set(toks(cn))) * 2 + name_score(name, cn)))
        pick_cn = scored[0]
    holes, note = {}, []
    if pick_cn: cand = {r: ([x for x in v if x[0] == pick_cn] or v) for r, v in cand.items()}
    if cand:
        rts = routings(cand); dup = sorted(r for r, v in cand.items() if len(v) > 1)
        if 0 < len(dup) < 9:
            note.append(f'holes {", ".join(map(str, dup))} are drawn more than once in OpenStreetMap; used the copy that links green to next tee')
            rts = rts[:1]
        if len(rts) > 1:
            key = f"{e['type']}/{e['id']}"; i = ROUTE_USE.get(key, 0) % len(rts)
            sc_r = [card_fit(name, {r: plen([P(q) for q in cs]) for r, (_, _, cs) in rt.items()})[0] for rt in rts]
            if any(v is not None for v in sc_r): i = max(range(len(rts)), key=lambda j: sc_r[j] or 0); note.append('routing chosen by her scorecard')
            if FIX.get(name, {}).get('routing'): i = 'ABCDEF'.index(FIX[name]['routing'])
            if sp and sp.get('home'):   # the routing whose first tee and 9th and 18th greens sit nearest the clubhouse
                i = min(range(len(rts)), key=lambda j: sum(dist_m(q, sp['home']) for q in
                        [rts[j][min(rts[j])][2][0], rts[j][max(rts[j])][2][-1]] + ([rts[j][9][2][-1]] if 9 in rts[j] else [])))
            note.append(f'area holds {len(rts)} routings that OpenStreetMap does not name; used routing {"ABCDEF"[i]} '
                        f'(holes chained green to tee), so it may be the wrong course of the resort')
            rt = rts[i]
        else: rt = rts[0]
        for ref, (cn, wid, cs) in rt.items(): holes[ref] = (wid, dp([P(q) for q in cs], 3))
    rows = []
    src = f"OpenStreetMap {e['type']} {e['id']}" + (f" ({osm_name})" if osm_name else '')
    for ref, (wid, p) in sorted(holes.items()):
        rows.append([name, ref, 'hole', '', ' '.join(f'{x} {y}' for x, y in p), f'{src}; hole way {wid}'])
    hp = {r: p for r, (_, p) in holes.items()}
    feats = []
    for w in g.W.values():
        kd = kind(w.get('tags', {}))
        if kd and kd != 'hole': feats.append((kd, w['id'], g.coords(w)))
    for r in g.R.values():
        kd = kind(r.get('tags', {}))
        if kd and kd != 'hole' and r.get('tags', {}).get('type') == 'multipolygon':
            feats += [(kd, m['ref'], g.coords(g.W[m['ref']])) for m in r['members'] if m['type'] == 'way' and m.get('role') == 'outer' and m['ref'] in g.W]
    nf = 0
    if hp:
        for kd, wid, cs in feats:
            if len(cs) < 3: continue
            cy, cx = sum(q[0] for q in cs) / len(cs), sum(q[1] for q in cs) / len(cs)
            if not inside((cy, cx), rings) and kd != 'water': continue
            p = dp([P(q) for q in cs], 3 if kd == 'water' else 1.5)
            if len(p) < 3: continue
            near = [ref for ref, h in hp.items() if min(pathd(q, h) for q in p) < (45 if kd == 'water' else 70)]
            if not near: continue
            if kd == 'water' and len(p) > 60: p = dp(p, 6)
            rows.append([name, '', kd, '|'.join(map(str, sorted(near))), ' '.join(f'{x} {y}' for x, y in p), f'{src}; way {wid}'])
            nf += 1
    cf, cn_, sw = card_fit(name, {r: plen(p) for r, p in hp.items()})
    info = dict(card_fit=cf, card_holes=cn_, nines='swapped' if sw else '', osm=f"{e['type']}/{e['id']}", osm_name=osm_name, matched_by=how, name_score=round(sc, 2), km_from_given=round(dkm, 1),
                holes=len(holes), features=nf, sub_course=pick_cn or '', notes='; '.join(note[:4]) + ('…' if len(note) > 4 else ''))
    return rows, info

COURSE_LIMIT = 300
def _too_long(*_): raise TimeoutError()

def save(rows, report, total):
    """Write both files. Called after every course, so a run that stops early still keeps what it fetched;
    courses not reached yet keep their rows from the last run."""
    done_ = {x['course'] for x in report}
    old_r = [x for c, xs in SAVE_PRIOR_ROWS.items() if c not in done_ and c in SAVE_NAMES for x in xs]
    old_p = [x for c, x in SAVE_PRIOR_REP.items() if c not in done_ and c in SAVE_NAMES]
    tmp = OUT + '.tmp'
    with open(tmp, 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f, lineterminator='\n'); w.writerow(['course', 'hole', 'kind', 'near', 'pts', 'source'])
        w.writerows(x if x[2] == 'hole' else x[:5] + [''] for x in rows + old_r)   # where a shape came from: once per hole
    os.replace(tmp, OUT)
    keys = ['course', 'status', 'reason', 'card_fit', 'card_holes', 'nines', 'osm', 'osm_name', 'matched_by', 'name_score', 'km_from_given', 'holes', 'features', 'sub_course', 'notes']
    with open(REP + '.tmp', 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=keys, lineterminator='\n', extrasaction='ignore'); w.writeheader(); w.writerows(report + old_p)
    os.replace(REP + '.tmp', REP)
SAVE_PRIOR_ROWS, SAVE_PRIOR_REP, OUT, REP, SAVE_NAMES = {}, {}, '', '', set()

if __name__ == '__main__':
    req, out, rep = sys.argv[1:4]
    OUT, REP = out, rep
    if '--fixes' in sys.argv: FIX.update({k: v for k, v in json.load(open(sys.argv[sys.argv.index('--fixes') + 1])).items() if not k.startswith('_')})
    SKIP = set()
    # fixes already applied in an earlier run (same fix text as last time) aren't fetched again
    DONE_FIXES = set()
    if os.path.exists(os.path.join(os.path.dirname(rep), 'fixes_applied.json')):
        old_fx = json.load(open(os.path.join(os.path.dirname(rep), 'fixes_applied.json'), encoding='utf-8'))
        DONE_FIXES = {c for c, v in FIX.items() if old_fx.get(c) == v}
    for i_, a_ in enumerate(sys.argv):   # --skip can be given more than once
        if a_ == '--skip' and i_ + 1 < len(sys.argv) and os.path.exists(sys.argv[i_ + 1]):
            SKIP |= {x['course'] for x in csv.DictReader(open(sys.argv[i_ + 1], encoding='utf-8'))}
    R = list(csv.DictReader(open(req, encoding='utf-8')))
    SAVE_NAMES.update(r['course'] for r in R)
    for r in R:
        yd = {i + 1: int(y) for i, y in enumerate((r.get('card_yards') or '').split(',')) if y.strip().isdigit()}
        par = {i + 1: int(p) for i, p in enumerate(r.get('card_pars') or '') if p.isdigit()}
        CARD[r['course']] = (yd, par)
    keep_rows, keep_rep, prior = {}, {}, {}
    if '--keep' in sys.argv and os.path.exists(out) and os.path.exists(rep):
        for x in csv.DictReader(open(out, encoding='utf-8')): keep_rows.setdefault(x['course'], []).append([x[k] for k in ['course', 'hole', 'kind', 'near', 'pts', 'source']])
        for x in csv.DictReader(open(rep, encoding='utf-8')):
            prior[x['course']] = x; SAVE_PRIOR_REP[x['course']] = x
            if any(k in FIX.get(x['course'], {}) for k in ('search', 'lat', 'osm', 'routing')) and x['course'] not in DONE_FIXES: continue
            if x['status'] == 'ok' and x.get('card_fit') and float(x['card_fit']) >= 0.85: keep_rep[x['course']] = x
            # a miss is only tried again when it ran out of time; delete its row in report.csv to force a retry
            elif x['status'] in ('none', 'mismatch', 'partial') and not x.get('reason', '').startswith('took over'): keep_rep[x['course']] = x
    SAVE_PRIOR_ROWS.update(keep_rows)
    rows, report, done = [], [], {}
    for k_, r in enumerate(R):
        if k_ and k_ % 5 == 0: save(rows, report, len(R)); print(f'-- {k_}/{len(R)} courses, saved', flush=True)
        if k_ == len(R) - 1: open('/tmp/maps_done', 'w').write('done')
        name = r['course']
        if name in keep_rep:
            rows += keep_rows.get(name, []); report.append(keep_rep[name]); continue
        refetch = any(k in FIX.get(name, {}) for k in ('search', 'lat', 'osm', 'routing'))
        if name in SKIP and not refetch:   # fetched elsewhere (another batch); a new search fix still fetches it here
            rows += keep_rows.get(name, [])
            if name in prior: report.append(prior[name])
            continue
        if FIX.get(name, {}).get('skip'):
            report.append(dict(course=name, status='none', reason=FIX[name]['skip'])); continue
        if ' / ' in name:
            report.append(dict(course=name, status='skipped', reason='names two courses; each is mapped under its own row where listed')); continue
        key = (round(float(r['approx_lat']), 3), round(float(r['approx_lon']), 3), re.sub(r'\W', '', name.lower()))
        signal.signal(signal.SIGALRM, _too_long); signal.alarm(COURSE_LIMIT)   # one slow course mustn't hold up the rest
        try: res, info = build(name, float(r['approx_lat']), float(r['approx_lon']), r.get('location', ''))
        except TimeoutError: res, info = None, f'took over {COURSE_LIMIT // 60} minutes, skipped for now; tried again next run'
        except Exception as ex: res, info = None, f'error: {ex}'
        finally:
            signal.alarm(0)
            for f in glob.glob(CACHE + 'b_*.json'): os.remove(f)   # raw area downloads (roads, buildings...): not kept
        old = prior.get(name)
        def rank(st_, fit, holes): return (st_ in ('ok', 'partial'), float(fit) if fit not in (None, '') else 0.5, int(holes or 0))
        if old and name in keep_rows and old['status'] in ('ok', 'partial'):   # never replace a working map with a worse fetch
            new_rank = (False, 0, 0) if res is None else rank('ok' if info['holes'] >= 18 else 'partial' if info['holes'] else 'none',
                                                              info['card_fit'] if info['card_fit'] is None or info['card_fit'] >= 0.6 else 0, info['holes'])
            if new_rank < rank(old['status'], old.get('card_fit'), old.get('holes')):
                rows += keep_rows[name]; report.append(old); print('kept (new fetch was worse)', name, flush=True); continue
        if res is None:
            report.append(dict(course=name, status='none', reason=info)); print('NONE ', name, '-', info, flush=True); continue
        rows += res
        st = 'ok' if info['holes'] >= 18 else 'partial' if info['holes'] else 'none'
        reason = '' if st == 'ok' else (f"only holes {info['holes']} of 18 are drawn in OpenStreetMap" if info['holes'] else 'course area found, but no holes are drawn in OpenStreetMap')
        if info['card_fit'] is not None and info['card_fit'] < 0.6 and st != 'none':
            st = 'mismatch'; reason = f"hole lengths don't match her scorecard ({round(100 * info['card_fit'])}% of {info['card_holes']} holes); probably the wrong course or routing"
        if info['card_fit'] is not None: info['card_fit'] = round(info['card_fit'], 2)
        report.append(dict(course=name, status=st, reason=reason, **info))
        print(f"{st:7} {name} -> {info['osm_name']} ({info['osm']}, {info['matched_by']}, {info['km_from_given']} km) holes {info['holes']} feats {info['features']} {info['sub_course']} {info['notes']}", flush=True)
    save(rows, report, len(R))
    json.dump(FIX, open(os.path.join(os.path.dirname(rep), 'fixes_applied.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
    print(len(rows), 'rows;', sum(1 for x in report if x['status'] == 'ok'), 'ok,', sum(1 for x in report if x['status'] == 'partial'), 'partial,', sum(1 for x in report if x['status'] in ('none', 'skipped')), 'none or skipped')
