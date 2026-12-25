/* ---------- season in flight: replay a season, the whole career or a saved plan, one flight at a time ----------
   Seasons before 2027 fly straight from event to event (as the Travel widget counts trips). From 2027 on, the plan
   marked "Our schedule" in the Season planner adds the flights home and the trips it records. Plans fly exactly as
   planned, including the season's starting point and any flights home. */
(function () {
  const A_ = window.CC_APP, box = document.getElementById('fl-out');
  if (!A_ || !box) return;
  const { D, esc, applyLang } = A_;
  const G = window.CC_GEO;
  if (!G || !window.topojson || !window.d3) { box.innerHTML = '<div class="empty">The map data did not load.</div>'; return; }
  const T = (en, es) => (A_.LANG === 'es' ? es : en);
  const loc = () => (A_.LANG === 'es' ? 'es-ES' : 'en-US');
  const land = topojson.feature(G.world, G.world.objects.countries);
  const borders = topojson.mesh(G.world, G.world.objects.countries, (a, b) => a !== b);
  const day = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  const RAD = Math.PI / 180;
  const miles = (a, b) => { const dl = (b.lat - a.lat) * RAD, dn = (b.lon - a.lon) * RAD, h = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dn / 2) ** 2; return 3958.8 * 2 * Math.asin(Math.sqrt(h)); };
  const flightH = (mi) => (mi * 1.609 < 400 ? 0 : (mi * 1.609) / 780 + 0.75);   // the Travel widget's rule: 780 km/h plus 45 minutes; under 400 km is a drive
  const offH = (tz, s) => { if (!tz) return null; try { const v = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(new Date(day(s) + 12 * 36e5)).find((x) => x.type === 'timeZoneName').value; const m = v.match(/GMT(?:([+-])(\d+)(?::(\d+))?)?/); return m ? (m[1] ? (m[1] === '-' ? -1 : 1) * (+m[2] + (+m[3] || 0) / 60) : 0) : null; } catch (e) { return null; } };
  const U = () => (A_.units ? A_.units.get() : 'mi');
  const dist = (mi) => (U() === 'km' ? mi * 1.609344 : mi);
  const reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const TCOL = { LPGA: '#24407a', Epson: '#5a3b8c', LET: '#17655c', WAPT: '#9a4b16', NXXT: '#2a6f97', USWOQ: '#8a1c2b' };
  const HOMEC = '#1f5bd6';
  const fmtDay = (s, y) => new Intl.DateTimeFormat(loc(), { timeZone: 'UTC', month: 'short', day: 'numeric', ...(y ? { year: 'numeric' } : {}) }).format(new Date(typeof s === 'number' ? s : day(s)));
  const range = (a, b) => (!b || a === b ? fmtDay(a) : `${fmtDay(a)} – ${fmtDay(b)}`);

  // ---------- what can be replayed ----------
  const located = D.events.filter((e) => e.d && !e.lj && Array.isArray(e.ll) && e.ll[0] != null && e.ll[1] != null).sort((a, b) => a.d.localeCompare(b.d));
  const years = [...new Set(located.map((e) => e.d.slice(0, 4)))].sort().reverse().filter((y) => located.filter((e) => e.d.startsWith(y)).length >= 2);
  const resOf = (e) => (e.win ? 'win' : e.pn != null && e.pn <= 10 ? 'top10' : e.mc === 'N' ? 'mc' : e.pn != null || e.mc === 'Y' ? 'made' : 'other');
  const ptOfEvent = (e) => ({ kind: 'event', name: e.ev, place: e.city || String(e.loc || '').split(',')[0], lat: e.ll[0], lon: e.ll[1], d: e.d, end: e.end || e.d, ctry: e.ctry || null, res: resOf(e), pos: e.pos || '', money: e.usd ? `$${Math.round(e.usd).toLocaleString('en-US')}` : e.eur ? `€${Math.round(e.eur).toLocaleString('en-US')}` : '' });
  // recorded routes (raw/flights.json): her real stops on the way to an event, connections included
  const ROUTES = D.routes || {};
  const near = (a, b) => a && b && Math.abs(a.lat - b.lat) < 0.05 && Math.abs(a.lon - b.lon) < 0.05;
  function withRoutes(evPts, evList) {
    const out = [];
    evPts.forEach((pt, i) => {
      const rt = evList[i] && ROUTES[evList[i].id];
      if (rt) rt.forEach((r) => { const q = { kind: r.kind, name: r.name, place: r.kind === 'home' ? r.name.split(',')[0] : r.name, lat: r.lat, lon: r.lon, tz: r.tz, ctry: r.kind === 'home' ? r.ctry : null, d: pt.d, end: pt.d }; if (!near(out[out.length - 1], q)) out.push(q); });
      out.push(pt);
      // and where she went after it (a recorded trip home), when known
      const after = evList[i] && ROUTES['after:' + evList[i].id];
      if (after) after.forEach((r) => { const q = { kind: r.kind, name: r.name, place: r.kind === 'home' ? r.name.split(',')[0] : r.name, lat: r.lat, lon: r.lon, tz: r.tz, ctry: r.kind === 'home' ? r.ctry : null, d: pt.end, end: pt.end }; if (!near(out[out.length - 1], q)) out.push(q); });
    });
    return out;
  }
  const homePt = (b, d, start) => ({ kind: 'home', name: b.name, place: b.name.split(',')[0], lat: b.lat, lon: b.lon, tz: b.tz, ctry: b.ctry, d, end: d, start: !!start });
  // the events the page's filters keep, offered as a route of their own while a filter is on
  const filtered = () => (A_.filtOn && A_.filtOn() ? A_.curEvents().filter((e) => located.includes(e)).sort((a, b) => a.d.localeCompare(b.d)) : []);
  function sources() {
    const out = (filtered().length >= 2 ? [{ v: 'f', t: T('Events in the filters above', 'Torneos de los filtros de arriba'), g: 'season' }] : []).concat(years.map((y, i) => ({ v: 'y' + y, t: i === 0 ? `${y} ${T('(latest)', '(la más reciente)')}` : y, g: 'season' })));
    if (located.length >= 2 && years.length > 1) out.push({ v: 'all', t: T('Whole career', 'Toda la carrera'), g: 'season' });
    const P = window.CC_PLANNER;
    if (P) P.plans().forEach((p) => out.push({ v: 'p' + p.id, t: `${p.name}${p.star ? ' ★' : ''}`, g: 'plan' }));
    return out;
  }
  function routeFor(v) {
    const P = window.CC_PLANNER;
    if (v === 'f') { const L = filtered(); return withRoutes(L.map(ptOfEvent), L); }
    if (v === 'all') return withRoutes(located.map(ptOfEvent), located);
    if (v[0] === 'y') {
      const y = v.slice(1), evY = located.filter((e) => e.d.startsWith(y)), pts = withRoutes(evY.map(ptOfEvent), evY);
      const sp = P && +y >= P.season ? P.starred() : null;
      if (!sp || !pts.length) return pts;
      // from 2027 on: the starred plan says where she went between events
      const trips = sp.items.filter((x) => x.kind === 'travel' && P.cityOf(x) && x.d >= pts[0].d && x.d <= pts[pts.length - 1].end).map((x) => { const c = P.cityOf(x); return { kind: 'travel', name: x.name, place: c.name, lat: c.lat, lon: c.lon, tz: c.tz, ctry: c.ctry, d: x.d, end: x.end || x.d, src: x }; });
      const all = [...pts, ...trips].sort((a, b) => a.d.localeCompare(b.d) || (a.kind === 'travel' ? -1 : 1)), out = [];
      if (sp.start) out.push(homePt(sp.start, all[0].d, true));
      all.forEach((pt) => {
        out.push(pt);
        const it = pt.kind === 'event' ? sp.items.find((x) => x.kind === 'event' && Math.abs(day(x.d) - day(pt.d)) <= 3 * 864e5) : pt.kind === 'travel' ? pt.src : null;
        const hb = it && P.baseOf(it.after); if (hb) out.push(homePt(hb, pt.end));
      });
      return out;
    }
    if (v[0] === 'p' && P) return P.route(v.slice(1)).map((x) => ({ kind: x.kind, name: x.name, place: x.place || x.name, lat: x.lat, lon: x.lon, tz: x.tz, ctry: x.ctry, d: x.d, end: x.end || x.d, tour: x.tour, status: x.status, start: x.start, res: x.kind === 'event' ? 'plan' : x.kind }));
    return [];
  }

  // ---------- the timeline: a pause at each stop, then a flight whose length on screen grows with distance ----------
  function timeline(pts) {
    const k = pts.length > 60 ? 0.35 : pts.length > 30 ? 0.6 : 1, dwell = 850 * k, legs = [], at = [];
    let t = 0;
    pts.forEach((p, i) => {
      if (i) {
        const a = pts[i - 1], mi = miles(a, p), oa = offH(a.tz, a.end), ob = offH(p.tz, p.d);
        let dh = oa != null && ob != null ? ob - oa : ((((p.lon - a.lon + 180) % 360) + 360) % 360 - 180) / 15;
        dh = ((((dh + 12) % 24) + 24) % 24) - 12;
        const dur = (mi < 15 ? 260 : 650 + 2300 * Math.sqrt(Math.min(mi, 12000) / 12000)) * k;
        legs.push({ a, b: p, mi, h: flightH(mi), z: mi < 15 ? 0 : Math.round(Math.abs(dh)), east: dh > 0, t0: t, t1: t + dur, home: a.kind === 'home' || p.kind === 'home', ip: d3.geoInterpolate([a.lon, a.lat], [p.lon, p.lat]) });
        t += dur;
      }
      at.push(t); t += p.kind === 'via' ? dwell * 0.3 : dwell;
    });
    return { pts, legs, at, total: Math.max(1, t) };
  }

  // ---------- state ----------
  let src = years.length ? 'y' + years[0] : 'all', TL = timeline(routeFor(src)), t = 0, playing = false, speed = 1, last = 0, raf = 0;
  let W = 0, H = 0, proj = null, gpath = null, legEls = [], pinEls = [], cur = null, plane = null;
  let zoomB = null, zt = d3.zoomIdentity, zsel = null;   // the reader's own pan and zoom, kept while it plays
  // flat map or globe (remembered in this browser); on the globe: its rotation, zoom, and whether it follows the plane
  let VIEWM = (() => { try { return localStorage.getItem('cc-flview') === 'globe' ? 'globe' : 'map'; } catch (e) { return 'map'; } })();
  let grot = [0, -20], gk = 1, follow = true, R0 = 1, gEls = null, gResetting = false;
  const grat = d3.geoGraticule10();

  function render() {
    const opts = sources(), groups = [['season', T('Seasons', 'Temporadas')], ['plan', T('Plans from the Season planner', 'Planes del planificador')]];
    if (!opts.some((o) => o.v === src)) { src = opts.length ? opts[0].v : 'all'; TL = timeline(routeFor(src)); t = 0; }
    box.innerHTML = `<div class="fl-bar"><label>${esc(T('Show', 'Mostrar'))} <select id="fl-src">${groups.map(([g, l]) => { const o = opts.filter((x) => x.g === g); return o.length ? `<optgroup label="${esc(l)}">${o.map((x) => `<option value="${esc(x.v)}"${x.v === src ? ' selected' : ''}>${esc(x.t)}</option>`).join('')}</optgroup>` : ''; }).join('')}</select></label>
      <button type="button" class="fl-btn fl-main" id="fl-play"></button><button type="button" class="fl-btn" id="fl-restart" title="${esc(T('Back to the start', 'Volver al principio'))}" aria-label="${esc(T('Back to the start', 'Volver al principio'))}">⟲</button>
      <div class="seg fl-mode" role="group" aria-label="${esc(T('Map or globe', 'Mapa o globo'))}">${[['map', T('Map', 'Mapa')], ['globe', T('Globe', 'Globo')]].map(([m, l]) => `<button type="button" data-m="${m}" aria-pressed="${VIEWM === m}">${esc(l)}</button>`).join('')}</div>
      <div class="seg fl-units" role="group" aria-label="${esc(T('Distance units', 'Unidades de distancia'))}">${[['mi', T('Miles', 'Millas')], ['km', 'Km']].map(([u, l]) => `<button type="button" data-u="${u}" aria-pressed="${U() === u}">${esc(l)}</button>`).join('')}</div>
      <div class="seg fl-speed" role="group" aria-label="${esc(T('Speed', 'Velocidad'))}">${[1, 2, 4].map((s_) => `<button type="button" data-s="${s_}" aria-pressed="${speed === s_}">${s_}×</button>`).join('')}</div></div>
      <div class="fl-stage" id="fl-stage"><svg id="fl-svg" role="img" aria-label="${esc(T('Map of her flights', 'Mapa de sus vuelos'))}"></svg><div class="fl-date" id="fl-date"></div><div class="fl-card" id="fl-card" aria-live="polite"></div><button type="button" class="fl-big" id="fl-big"></button>
        <div class="fl-zctl" id="fl-zctl"><button type="button" data-z="in" title="${esc(T('Zoom in', 'Acercar'))}" aria-label="${esc(T('Zoom in', 'Acercar'))}">+</button><button type="button" data-z="out" title="${esc(T('Zoom out', 'Alejar'))}" aria-label="${esc(T('Zoom out', 'Alejar'))}">−</button><button type="button" data-z="reset" class="fl-reset" hidden>${esc(T('Reset view', 'Vista inicial'))}</button></div></div>
      <div class="fl-scrub"><input type="range" id="fl-scrub" min="0" max="1000" step="1" value="0" aria-label="${esc(T('Move through the season', 'Recorrer la temporada'))}"><div class="fl-ticks" id="fl-ticks"></div></div>
      <div class="pl-stats fl-count" id="fl-count"></div>
      <div class="legend" id="fl-legend"></div>
      <p class="hint" id="fl-note"></p>`;
    build();
    wire();
    if (A_.LANG === 'es') applyLang(box);
  }

  function build() {
    const stage = document.getElementById('fl-stage'), svg = d3.select('#fl-svg');
    W = Math.max(300, stage.clientWidth || 720);
    H = VIEWM === 'globe' ? Math.round(W < 520 ? W * 0.95 : Math.min(560, Math.max(320, W * 0.56))) : Math.round(Math.max(W < 520 ? 210 : 260, Math.min(560, W * 0.52)));
    svg.attr('viewBox', `0 0 ${W} ${H}`).style('height', H + 'px').selectAll('*').remove();
    const pts = TL.pts;
    document.getElementById('fl-big').hidden = true;
    if (pts.length < 2) {
      svg.append('text').attr('x', W / 2).attr('y', H / 2).attr('text-anchor', 'middle').attr('class', 'fl-empty').text(src[0] === 'p' ? T('Add at least two events or trips with a place to fly this plan.', 'Añade al menos dos torneos o viajes con lugar para volar este plan.') : T('Not enough stops with a place to draw.', 'No hay suficientes paradas con lugar para dibujar.'));
      ['fl-date', 'fl-card', 'fl-count', 'fl-legend', 'fl-ticks'].forEach((id) => { document.getElementById(id).innerHTML = ''; });
      note(); legEls = []; pinEls = []; cur = null; plane = null; return;
    }
    if (VIEWM === 'globe') { buildGlobe(svg, pts); return; }
    // centre the map away from the biggest empty stretch of longitude, then fit it to every arc
    const lons = pts.map((p) => ((((p.lon + 180) % 360) + 360) % 360) - 180).sort((a, b) => a - b);
    let gap = -1, mid = 180;
    lons.forEach((v, i) => { const nx = i < lons.length - 1 ? lons[i + 1] : lons[0] + 360; if (nx - v > gap) { gap = nx - v; mid = v + (nx - v) / 2; } });
    let c0 = ((((mid + 180) + 180) % 360) + 360) % 360 - 180;
    // then turn it so as few flights as possible run off one edge and back in at the other
    const cross = (c) => { let n = 0; TL.legs.forEach((l) => { let pv = null; for (let k = 0; k <= 16; k++) { const r = ((((l.ip(k / 16)[0] - c + 180) % 360) + 360) % 360) - 180; if (pv != null && Math.abs(r - pv) > 180) { n++; break; } pv = r; } }); return n; };
    let bestN = cross(c0);
    for (let c = -180; c < 180 && bestN; c += 10) { const n_ = cross(c); if (n_ < bestN) { bestN = n_; c0 = c; } }
    const samples = [];
    TL.legs.forEach((l) => { for (let k = 0; k <= 12; k++) samples.push(l.ip(k / 12)); });
    pts.forEach((p) => samples.push([p.lon, p.lat]));
    const rel = (lon) => ((((lon - c0 + 180) % 360) + 360) % 360) - 180;
    const lonC = c0 + d3.mean(pts, (p) => rel(p.lon)), latC = d3.mean(pts, (p) => p.lat);
    samples.push([lonC - 14, latC], [lonC + 14, latC], [lonC, Math.max(-80, latC - 8)], [lonC, Math.min(80, latC + 8)]);   // never zoom in tighter than a region
    proj = d3.geoEqualEarth().rotate([-c0, 0]).fitExtent([[30, 30], [W - 30, H - 30]], { type: 'MultiPoint', coordinates: samples });
    gpath = d3.geoPath(proj);
    const zg = svg.append('g').attr('class', 'fl-z');
    zg.append('path').attr('class', 'fl-sea').attr('d', gpath({ type: 'Sphere' }));
    zg.append('path').attr('class', 'fl-land').attr('d', gpath(land));
    zg.append('path').attr('class', 'fl-borders').attr('d', gpath(borders));
    const line = (l, f = 1) => gpath({ type: 'LineString', coordinates: d3.range(0, 41).map((k) => l.ip((k / 40) * f)) });
    zg.append('g').attr('class', 'fl-preview').selectAll('path').data(TL.legs).join('path').attr('d', (l) => line(l));
    legEls = zg.append('g').attr('class', 'fl-trail').selectAll('path').data(TL.legs).join('path').attr('class', (l) => (l.home ? 'home' : '')).attr('d', (l) => line(l)).nodes();
    cur = zg.append('path').attr('class', 'fl-cur').node();
    const gp = zg.append('g').attr('class', 'fl-pins');
    pinEls = pts.map((p) => {
      const xy = proj([p.lon, p.lat]), g = gp.append('g').attr('transform', `translate(${xy[0]},${xy[1]})`);
      g.node().__xy = xy;
      if (p.kind === 'home') g.append('path').attr('d', 'M-5,1 L0,-5 L5,1 L3.5,1 L3.5,5 L-3.5,5 L-3.5,1 Z').attr('class', 'fl-home').attr('fill', HOMEC);
      else if (p.kind === 'via') g.append('circle').attr('r', 2.6).attr('class', 'fl-via');
      else g.append('circle').attr('r', p.kind === 'travel' ? 4 : 4.5).attr('class', `fl-pin ${p.res || ''}`).attr('style', p.res === 'plan' ? `fill:${TCOL[p.tour] || '#555'}` : null);
      g.append('title').text(`${p.kind === 'home' ? T('Home: ', 'Casa: ') : p.kind === 'via' ? T('Connection: ', 'Escala: ') : ''}${p.name}${p.kind === 'via' ? '' : ` · ${range(p.d, p.end)}`}`);
      return g.node();
    });
    plane = zg.append('g').attr('class', 'fl-plane').node();
    d3.select(plane).append('path').attr('d', 'M10,0 L5,-1.3 L1,-1.3 L-2.5,-8.5 L-4.6,-8.5 L-2.8,-1.3 L-6.5,-1.3 L-8.6,-3.8 L-10,-3.8 L-9,0 L-10,3.8 L-8.6,3.8 L-6.5,1.3 L-2.8,1.3 L-4.6,8.5 L-2.5,8.5 L1,1.3 L5,1.3 Z');
    // ticks on the scrubber, one per stop
    document.getElementById('fl-ticks').innerHTML = TL.at.map((a, i) => `<i class="${pts[i].kind === 'home' ? 'h' : ''}" style="left:${((100 * a) / TL.total).toFixed(2)}%"></i>`).join('');
    legend(); note();
    // pan and zoom: drag to move (one finger once zoomed in, so the page still scrolls on a phone), pinch or Ctrl/⌘ + scroll
    // to zoom, + and − buttons; pins and the plane keep their size. Out as far as the whole globe, in to 16x.
    const sb = gpath.bounds({ type: 'Sphere' }), sw = sb[1][0] - sb[0][0], sh = sb[1][1] - sb[0][1];
    zsel = svg; zt = d3.zoomIdentity;
    zoomB = d3.zoom()
      .scaleExtent([Math.max(0.25, Math.min(1, W / sw, H / sh)), 16])
      .extent([[0, 0], [W, H]])
      .translateExtent([[Math.min(0, sb[0][0]), Math.min(0, sb[0][1])], [Math.max(W, sb[1][0]), Math.max(H, sb[1][1])]])
      .filter((e) => { if (e.type === 'wheel') return e.ctrlKey || e.metaKey; if (e.type === 'touchstart') return e.touches.length > 1 || zt.k !== 1 || !!zt.x || !!zt.y; return !e.button; })
      .wheelDelta((e) => Math.max(-0.5, Math.min(0.5, -e.deltaY * (e.deltaMode === 1 ? 0.05 : e.deltaMode ? 1 : 0.002) * (e.ctrlKey ? 10 : 1))))
      .on('zoom', (e) => applyZoom(e.transform));
    svg.call(zoomB).on('dblclick.zoom', null).style('touch-action', 'pan-y');
    applyZoom(zt);
    drawAt(t);
  }
  // ---------- the globe: an orthographic view that turns to follow the plane; drag spins it, pinch or + − zoom ----------
  function buildGlobe(svg, pts) {
    R0 = Math.min(W, H) / 2 - 12; gk = 1; follow = true;
    const p0 = pts[0]; grot = [-p0.lon, -Math.max(-50, Math.min(50, p0.lat * 0.75))];
    proj = d3.geoOrthographic().translate([W / 2, H / 2]).scale(R0).clipAngle(90).precision(0.6).rotate([grot[0], grot[1], 0]);
    gpath = d3.geoPath(proj);
    const defs = svg.append('defs'), rg = defs.append('radialGradient').attr('id', 'fl-ocean').attr('cx', '38%').attr('cy', '32%').attr('r', '75%');
    rg.append('stop').attr('offset', '0%').attr('class', 'fl-g0'); rg.append('stop').attr('offset', '100%').attr('class', 'fl-g1');
    const zg = svg.append('g').attr('class', 'fl-z fl-globe');
    gEls = {
      sphere: zg.append('path').attr('class', 'fl-orb').attr('fill', 'url(#fl-ocean)').node(),
      grat: zg.append('path').attr('class', 'fl-grat').node(),
      land: zg.append('path').attr('class', 'fl-land').node(),
      borders: zg.append('path').attr('class', 'fl-borders').node(),
      prev: zg.append('g').attr('class', 'fl-preview').selectAll('path').data(TL.legs).join('path').nodes(),
    };
    legEls = zg.append('g').attr('class', 'fl-trail').selectAll('path').data(TL.legs).join('path').attr('class', (l) => (l.home ? 'home' : '')).nodes();
    cur = zg.append('path').attr('class', 'fl-cur').node();
    const gp = zg.append('g').attr('class', 'fl-pins');
    pinEls = pts.map((p) => {
      const g = gp.append('g');
      if (p.kind === 'home') g.append('path').attr('d', 'M-5,1 L0,-5 L5,1 L3.5,1 L3.5,5 L-3.5,5 L-3.5,1 Z').attr('class', 'fl-home').attr('fill', HOMEC);
      else if (p.kind === 'via') g.append('circle').attr('r', 2.6).attr('class', 'fl-via');
      else g.append('circle').attr('r', p.kind === 'travel' ? 4 : 4.5).attr('class', `fl-pin ${p.res || ''}`).attr('style', p.res === 'plan' ? `fill:${TCOL[p.tour] || '#555'}` : null);
      g.append('title').text(`${p.kind === 'home' ? T('Home: ', 'Casa: ') : p.kind === 'via' ? T('Connection: ', 'Escala: ') : ''}${p.name}${p.kind === 'via' ? '' : ` · ${range(p.d, p.end)}`}`);
      return g.node();
    });
    plane = zg.append('g').attr('class', 'fl-plane').node();
    d3.select(plane).append('path').attr('d', 'M10,0 L5,-1.3 L1,-1.3 L-2.5,-8.5 L-4.6,-8.5 L-2.8,-1.3 L-6.5,-1.3 L-8.6,-3.8 L-10,-3.8 L-9,0 L-10,3.8 L-8.6,3.8 L-6.5,1.3 L-2.8,1.3 L-4.6,8.5 L-2.5,8.5 L1,1.3 L5,1.3 Z');
    document.getElementById('fl-ticks').innerHTML = TL.at.map((a, i) => `<i class="${pts[i].kind === 'home' ? 'h' : ''}" style="left:${((100 * a) / TL.total).toFixed(2)}%"></i>`).join('');
    legend(); note();
    // drag spins the globe (and stops it following the plane until "Reset view"); pinch, Ctrl/⌘ + scroll and + − zoom
    zsel = svg; zt = d3.zoomIdentity;
    let last = null;
    zoomB = d3.zoom()
      .scaleExtent([0.7, 8])
      .translateExtent([[-Infinity, -Infinity], [Infinity, Infinity]])
      .filter((e) => { if (e.type === 'wheel') return e.ctrlKey || e.metaKey; if (e.type === 'touchstart') return e.touches.length > 1 || !follow || gk !== 1; return !e.button; })
      .wheelDelta((e) => Math.max(-0.5, Math.min(0.5, -e.deltaY * (e.deltaMode === 1 ? 0.05 : e.deltaMode ? 1 : 0.002) * (e.ctrlKey ? 10 : 1))))
      .on('start', (e) => { last = e.transform; })
      .on('zoom', (e) => {
        const tr = e.transform;
        if (gResetting || !last || Math.abs(tr.k - last.k) > 1e-9) gk = tr.k;
        else { const s_ = 75 / (R0 * gk); grot = [grot[0] + (tr.x - last.x) * s_, Math.max(-85, Math.min(85, grot[1] - (tr.y - last.y) * s_))]; follow = false; }
        last = tr; zt = tr;
        const rb = box.querySelector('.fl-reset'); if (rb) rb.hidden = follow && Math.abs(gk - 1) < 1e-6;
        if (!playing) drawAt(t);
      })
      .on('end', () => { if (gResetting) { gResetting = false; follow = true; if (!playing) drawAt(t); } });
    svg.call(zoomB).on('dblclick.zoom', null).style('touch-action', 'pan-y');
    const rb = box.querySelector('.fl-reset'); if (rb) rb.hidden = true;
    drawAt(t);
  }
  function globeFrame(cl, fe, arrived) {
    const pts = TL.pts, here = cl ? cl.ip(fe) : [pts[Math.max(0, arrived - 1)].lon, pts[Math.max(0, arrived - 1)].lat];
    if (follow) {
      const tgt = [-here[0], -Math.max(-50, Math.min(50, here[1] * 0.75))], a = playing ? 0.1 : 1, dl = ((((tgt[0] - grot[0] + 180) % 360) + 360) % 360) - 180;
      grot = [grot[0] + dl * a, grot[1] + (tgt[1] - grot[1]) * a];
    }
    proj.rotate([grot[0], grot[1], 0]).scale(R0 * gk);
    const line = (l, f = 1) => gpath({ type: 'LineString', coordinates: d3.range(0, 41).map((k) => l.ip((k / 40) * f)) }) || '';
    gEls.sphere.setAttribute('d', gpath({ type: 'Sphere' }));
    gEls.grat.setAttribute('d', gpath(grat) || '');
    gEls.land.setAttribute('d', gpath(land) || '');
    gEls.borders.setAttribute('d', gpath(borders) || '');
    TL.legs.forEach((l, i) => { gEls.prev[i].setAttribute('d', line(l)); legEls[i].setAttribute('d', t >= l.t1 ? line(l) : ''); });
    cur.setAttribute('d', cl ? line(cl, fe) : ''); cur.setAttribute('class', `fl-cur${cl && cl.home ? ' home' : ''}`);
    const c = [-grot[0], -grot[1]], front = (ll) => d3.geoDistance(ll, c) < Math.PI / 2 - 0.03;
    pinEls.forEach((el, i) => {
      const p = pts[i], vis = i < arrived && front([p.lon, p.lat]);
      el.style.display = vis ? '' : 'none';
      if (vis) { const xy = proj([p.lon, p.lat]); el.setAttribute('transform', `translate(${xy[0].toFixed(1)},${xy[1].toFixed(1)})`); }
      el.classList.toggle('now', i === arrived - 1 && !cl);
    });
    const pos = proj(here); let ang = 0;
    if (cl) { const a0 = proj(cl.ip(Math.max(0, fe - 0.01))), a1 = proj(cl.ip(Math.min(1, fe + 0.01))); if (a0 && a1) ang = (Math.atan2(a1[1] - a0[1], a1[0] - a0[0]) * 180) / Math.PI; }
    else { const nx = TL.legs[Math.max(0, arrived - 1)]; if (nx) { const a1 = proj(nx.ip(0.02)); if (a1) ang = (Math.atan2(a1[1] - pos[1], a1[0] - pos[0]) * 180) / Math.PI; } }
    plane.setAttribute('transform', `translate(${pos[0].toFixed(1)},${pos[1].toFixed(1)}) rotate(${ang.toFixed(1)})`);
    plane.style.display = (t === 0 && !playing) || !front(here) ? 'none' : '';
  }
  function applyZoom(tr) {
    zt = tr;
    const zg = document.querySelector('#fl-svg .fl-z'); if (zg) zg.setAttribute('transform', tr.toString());
    const k = 1 / tr.k;
    pinEls.forEach((el) => { if (el.__xy) el.setAttribute('transform', `translate(${el.__xy[0]},${el.__xy[1]}) scale(${k})`); });
    const rb = box.querySelector('.fl-reset'); if (rb) rb.hidden = tr.k === 1 && !tr.x && !tr.y;
    const sv = document.getElementById('fl-svg'); if (sv) sv.classList.toggle('moved', !(tr.k === 1 && !tr.x && !tr.y));
    if (!playing) drawAt(t);
  }

  function legend() {
    const pts = TL.pts, has = (k) => pts.some((p) => p.res === k || p.kind === k);
    const items = src[0] === 'p'
      ? [...new Set(pts.filter((p) => p.kind === 'event').map((p) => p.tour))].map((tr) => [`background:${TCOL[tr] || '#555'}`, tr === 'USWOQ' ? 'USWO Q' : tr])
      : [['win', T('Win', 'Victoria')], ['top10', 'Top 10'], ['made', T('Made the cut', 'Pasó el corte')], ['mc', T('Missed the cut', 'No pasó el corte')], ['other', T('Other', 'Otros')]].filter(([k]) => has(k)).map(([k, l]) => [k, l]);
    const extra = [has('via') ? `<span><i class="fl-lg via"></i>${esc(T('Connection', 'Escala'))}</span>` : '', has('travel') ? `<span><i class="fl-lg trip"></i>${esc(T('Trip', 'Viaje'))}</span>` : '', has('home') ? `<span><i class="fl-lg homeic"></i>${esc(T('Home', 'Casa'))}</span><span><i class="fl-lg dash"></i>${esc(T('Flight to or from home', 'Vuelo desde o hacia casa'))}</span>` : ''].join('');
    document.getElementById('fl-legend').innerHTML = items.map(([k, l]) => `<span><i class="fl-lg ${k.includes(':') ? '' : k}"${k.includes(':') ? ` style="${k}"` : ''}></i>${esc(l)}</span>`).join('') + extra;
  }
  function note() {
    const P = window.CC_PLANNER, y = src[0] === 'y' ? +src.slice(1) : null;
    const txt = src[0] === 'p' ? T('Flies the plan as it stands in the Season planner, with its starting point and any flights home.', 'Vuela el plan tal como está en el planificador, con su punto de partida y los vuelos a casa.')
      : y != null && P && y >= P.season ? (P.starred() ? T(`Flights home and trips come from "${P.starred().name}", the plan marked as our schedule in the Season planner.`, `Los vuelos a casa y los viajes salen de "${P.starred().name}", el plan marcado como nuestro calendario en el planificador.`) : T('From 2027 on, mark a plan as "Our schedule" in the Season planner to add the flights home and trips.', 'Desde 2027, marca un plan como "Nuestro calendario" en el planificador para añadir los vuelos a casa y los viajes.'))
      : (Object.keys(ROUTES).length ? T('Where her actual route is recorded, the map follows it, connections included. ', 'Donde su ruta real está registrada, el mapa la sigue, con escalas incluidas. ') : '') + T('Before 2027 it flies straight from event to event, as the Travel widget counts trips. Flight hours assume about 780 km/h plus 45 minutes; trips under 400 km count as drives. Time zones come from the change in longitude.', 'Antes de 2027 vuela directamente de torneo a torneo, como cuenta los viajes el widget de viajes. Las horas de vuelo suponen unos 780 km/h más 45 minutos; los trayectos de menos de 400 km cuentan como coche. Los husos salen del cambio de longitud.');
    document.getElementById('fl-note').textContent = `${txt} ${VIEWM === 'globe' ? T('The globe turns to follow the plane; drag to spin it, pinch, Ctrl/⌘ + scroll or + and − to zoom. "Reset view" goes back to following the plane.', 'El globo gira siguiendo al avión; arrástralo para girarlo, pellizca, Ctrl/⌘ + rueda o + y − para el zoom. "Vista inicial" vuelve a seguir al avión.') : T('Drag the map to move it; pinch, Ctrl/⌘ + scroll or the + and − buttons zoom, even while it plays. "Reset view" goes back to the default.', 'Arrastra el mapa para moverlo; pellizca, Ctrl/⌘ + rueda o los botones + y − hacen zoom, también mientras se reproduce. "Vista inicial" vuelve a la vista por defecto.')}`;
  }

  // ---------- one frame ----------
  function drawAt(tt) {
    if (!proj || TL.pts.length < 2) return;
    t = Math.max(0, Math.min(TL.total, tt));
    const pts = TL.pts, ease = d3.easeCubicInOut;
    let cl = null, fe = 0;
    TL.legs.forEach((l) => { if (t >= l.t0 && t < l.t1) cl = l; });
    if (cl) fe = ease((t - cl.t0) / (cl.t1 - cl.t0));
    const arrived = TL.at.filter((a) => a <= t).length;
    if (VIEWM === 'globe' && gEls) globeFrame(cl, fe, arrived);
    else {
    TL.legs.forEach((l, i) => { legEls[i].style.display = t >= l.t1 ? '' : 'none'; });
    pinEls.forEach((el, i) => { el.style.display = i < arrived ? '' : 'none'; el.classList.toggle('now', i === arrived - 1 && !cl); });
    let pos, ang = 0;
    if (cl) {
      cur.setAttribute('d', gpath({ type: 'LineString', coordinates: d3.range(0, 41).map((k) => cl.ip((k / 40) * fe)) }) || '');
      cur.setAttribute('class', `fl-cur${cl.home ? ' home' : ''}`);
      pos = proj(cl.ip(fe));
      const p0 = proj(cl.ip(Math.max(0, fe - 0.01))), p1 = proj(cl.ip(Math.min(1, fe + 0.01)));
      if (p0 && p1) ang = (Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) * 180) / Math.PI;
    } else {
      cur.setAttribute('d', '');
      const s_ = pts[Math.max(0, arrived - 1)]; pos = proj([s_.lon, s_.lat]);
      const nx = TL.legs[Math.max(0, arrived - 1)];
      if (nx && pos) { const p1 = proj(nx.ip(0.02)); if (p1) ang = (Math.atan2(p1[1] - pos[1], p1[0] - pos[0]) * 180) / Math.PI; }
    }
    if (pos) plane.setAttribute('transform', `translate(${pos[0].toFixed(1)},${pos[1].toFixed(1)}) rotate(${ang.toFixed(1)}) scale(${(1 / zt.k).toFixed(3)})`);
    plane.style.display = t === 0 && !playing ? 'none' : '';
    }
    // totals so far
    let mi = 0, h = 0, z = 0, nFl = 0;
    TL.legs.forEach((l) => { const f = t >= l.t1 ? 1 : l === cl ? fe : 0; mi += l.mi * f; h += l.h * f; if (f === 1) z += l.z; if (l.h && (f === 1 || l === cl)) nFl++; });
    const seen = pts.slice(0, arrived), evN = seen.filter((p) => p.kind === 'event').length, ctry = new Set(seen.filter((p) => p.kind !== 'via').map((p) => (/^(USA?|United States( of America)?)$/i.test(p.ctry || '') ? 'United States' : p.ctry)).filter(Boolean)).size;   // 'USA' (home bases, planner cities) and 'United States' (events) are one country
    const homeN = TL.legs.filter((l) => t >= l.t1 && l.b.kind === 'home' && !l.b.start && l.h).length;   // drives home don't count
    const tile = (k, b, s_) => `<div><span class="k">${esc(k)}</span><b>${b}</b>${s_ ? `<span class="s">${esc(s_)}</span>` : ''}</div>`;
    document.getElementById('fl-count').innerHTML = tile(T('Events', 'Torneos'), evN, `${T('of', 'de')} ${pts.filter((p) => p.kind === 'event').length}`)
      + tile(U() === 'km' ? T('Kilometres flown', 'Kilómetros de vuelo') : T('Miles flown', 'Millas de vuelo'), Math.round(dist(mi)).toLocaleString(loc()), homeN ? `${homeN} ${T(homeN === 1 ? 'flight home' : 'flights home', homeN === 1 ? 'vuelo a casa' : 'vuelos a casa')}` : T('straight line', 'en línea recta'))
      + tile(T('Flights', 'Vuelos'), nFl, `${T('about', 'unas')} ${Math.round(h).toLocaleString(loc())} ${T('hours in the air', 'horas de vuelo')}`)
      + tile(T('Time zones crossed', 'Husos cruzados'), z, '')
      + tile(T('Countries', 'Países'), ctry, '');
    // the date and the card
    const ds = cl ? day(cl.a.end) + (day(cl.b.d) - day(cl.a.end)) * fe : day(pts[Math.max(0, arrived - 1)].d);
    document.getElementById('fl-date').textContent = fmtDay(ds, true);
    const card = document.getElementById('fl-card');
    if (cl) card.innerHTML = `<b>✈ ${esc(cl.a.place)} → ${esc(cl.b.place)}</b><span>${Math.round(dist(cl.mi)).toLocaleString(loc())} ${esc(U() === 'km' ? 'km' : T('miles', 'millas'))}${cl.z ? ` · ${cl.z} ${esc(T(cl.z === 1 ? 'time zone' : 'time zones', cl.z === 1 ? 'huso' : 'husos'))} ${esc(T(cl.east ? 'east' : 'west', cl.east ? 'al este' : 'al oeste'))}` : ''}</span>`;
    else {
      const p = pts[Math.max(0, arrived - 1)];
      card.innerHTML = p.kind === 'via' ? `<b>${esc(T('Connecting', 'Escala'))}</b><span>${esc(p.name)}</span>`
        : p.kind === 'home' ? `<b>${esc(p.start ? T('Season starts at home', 'La temporada empieza en casa') : T('Home', 'En casa'))}</b><span>${esc(p.name)}</span>`
        : p.kind === 'travel' ? `<b>${esc(p.name)}</b><span>${esc(range(p.d, p.end))} · ${esc(p.place)}</span>`
        : `<b>${esc(p.name)}</b><span>${esc(range(p.d, p.end))} · ${esc(p.place)}</span>${p.res === 'plan' ? `<span>${esc(p.tour === 'USWOQ' ? 'USWO Q' : p.tour || '')}</span>` : p.pos ? `<span class="r ${p.res}">${esc(p.pos)}${p.money ? ` · ${esc(p.money)}` : ''}</span>` : ''}`;
    }
    const sc = document.getElementById('fl-scrub'); if (sc && document.activeElement !== sc) sc.value = String(Math.round((1000 * t) / TL.total));
    const big = document.getElementById('fl-big');
    if (big) { big.hidden = playing || t > 0; big.textContent = `▶ ${src[0] === 'p' ? T('Fly this plan', 'Volar este plan') : src === 'all' ? T('Fly her whole career', 'Volar toda su carrera') : T(`Fly her ${src.slice(1)} season`, `Volar su temporada ${src.slice(1)}`)}`; }
    const pb = document.getElementById('fl-play'); if (pb) pb.textContent = playing ? `❚❚ ${T('Pause', 'Pausa')}` : t >= TL.total ? `▶ ${T('Replay', 'Repetir')}` : `▶ ${T('Play', 'Reproducir')}`;
  }

  // ---------- playback ----------
  function tick(ts) {
    if (!playing) return;
    if (!box.offsetParent) { pause(); return; }   // the tab was switched away
    if (last) t = Math.min(TL.total, t + (ts - last) * speed);
    last = ts; drawAt(t);
    if (t >= TL.total) { playing = false; drawAt(t); return; }
    raf = requestAnimationFrame(tick);
  }
  function play() { if (TL.pts.length < 2) return; if (t >= TL.total) t = 0; playing = true; last = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); drawAt(t); }
  function pause() { playing = false; cancelAnimationFrame(raf); drawAt(t); }
  function load(v, autoplay) {
    pause(); src = v; TL = timeline(routeFor(v)); t = reduce && !autoplay ? TL.total : 0;
    const sel = document.getElementById('fl-src'); if (sel) sel.value = v;
    build();
    if (autoplay) play();
  }
  function wire() {
    document.getElementById('fl-src').addEventListener('change', (e) => load(e.target.value));
    document.getElementById('fl-play').addEventListener('click', () => (playing ? pause() : play()));
    document.getElementById('fl-big').addEventListener('click', play);
    document.getElementById('fl-restart').addEventListener('click', () => { pause(); t = 0; drawAt(0); });
    box.querySelectorAll('.fl-speed [data-s]').forEach((b) => b.addEventListener('click', () => { speed = +b.dataset.s; box.querySelectorAll('.fl-speed [data-s]').forEach((x) => x.setAttribute('aria-pressed', x === b)); }));
    box.querySelectorAll('.fl-units [data-u]').forEach((b) => b.addEventListener('click', () => A_.units && A_.units.set(b.dataset.u)));
    box.querySelectorAll('.fl-mode [data-m]').forEach((b) => b.addEventListener('click', () => {
      if (VIEWM === b.dataset.m) return;
      VIEWM = b.dataset.m; try { localStorage.setItem('cc-flview', VIEWM); } catch (e) { /* storage unavailable */ }
      box.querySelectorAll('.fl-mode [data-m]').forEach((x) => x.setAttribute('aria-pressed', x === b));
      gEls = null; build(); note();
    }));
    document.getElementById('fl-zctl').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b || !zoomB || !zsel) return;
      if (b.dataset.z === 'reset') { if (VIEWM === 'globe') { gResetting = true; follow = true; } zsel.transition().duration(350).call(zoomB.transform, d3.zoomIdentity); }
      else zsel.transition().duration(250).call(zoomB.scaleBy, b.dataset.z === 'in' ? 2 : 0.5);
    });
    const sc = document.getElementById('fl-scrub');
    sc.addEventListener('input', () => { const v = +sc.value; if (playing) pause(); drawAt((v / 1000) * TL.total); });
  }

  // a plan changed in the Season planner: refresh the list, and the route if a plan is showing
  let lastKey = '';
  document.addEventListener('cc-plans', () => {
    const key = JSON.stringify(sources().map((o) => o.v + o.t)) + (src[0] === 'p' || src[0] === 'y' ? JSON.stringify(routeFor(src).map((p) => [p.kind, p.d, p.lat, p.lon])) : '');
    if (key === lastKey) return; lastKey = key;
    if (playing) return;
    const keepT = t; TL = timeline(routeFor(src)); render(); drawAt(Math.min(keepT, TL.total));
  });
  // the page's filters changed: show the trips between the events they keep, and go back to the seasons when they are cleared
  let fKey = '', before = null;
  const follows = () => {
    const L = filtered(), key = L.map((e) => e.id).join(); if (key === fKey) return; fKey = key;
    if (playing) pause();
    if (L.length >= 2) { if (src !== 'f') before = src; src = 'f'; } else if (src === 'f') src = before || (years.length ? 'y' + years[0] : 'all');
    TL = timeline(routeFor(src)); t = 0; render(); drawAt(0);
  };
  document.addEventListener('cc-filters', follows);
  // "Fly this plan" in the Season planner
  document.addEventListener('cc-fly', (e) => {
    const id = e.detail && e.detail.plan; if (!id) return;
    if (!sources().some((o) => o.v === 'p' + id)) return;
    document.getElementById('flights').scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => { render(); load('p' + id, true); }, 350);
  });
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('#lang-en, #lang-es')) setTimeout(() => { const keep = t; render(); drawAt(keep); }, 0); });
  document.addEventListener('cc-units', () => { box.querySelectorAll('.fl-units [data-u]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.u === U())); drawAt(t); });
  let rw = 0;
  if (window.ResizeObserver) new ResizeObserver(() => { const w = box.clientWidth; if (w && Math.abs(w - rw) > 8 && box.offsetParent) { rw = w; build(); } }).observe(box);
  // first draw (and redraw when the Stats tab opens, since the box has no width while hidden)
  render(); follows();
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('.viewtabs [data-view="stats"]')) setTimeout(() => { if (Math.abs(box.clientWidth - W) > 8) build(); }, 30); });
})();
