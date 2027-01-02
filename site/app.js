/* Carolina López-Chacarra · career scoreboard
   Data: window.CC_DATA (scripts/build_site.py). Map: window.CC_GEO (world-atlas + us-atlas).
   Every widget reads the same filtered set: era · year · month · tournament text. */
{
let D = window.CC_DATA, G = window.CC_GEO;
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ERAS = ['Pro tours', 'College', 'Amateur', 'Junior', 'National team'];
let activeEras=ERAS;
const EK = { 'Pro tours': 'pro', College: 'col', Amateur: 'ama', Junior: 'jun', 'National team': 'nat' };
const col = (era) => `var(--era-${EK[era] || 'ama'})`;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pD = d3.utcParse('%Y-%m-%d'), fD = d3.utcFormat('%b %-d, %Y'), fMY = d3.utcFormat("%b '%y");
const tp = (v) => (v == null || v === '' ? '' : +v === 0 ? 'E' : +v > 0 ? '+' + v : '−' + Math.abs(+v));
const uCls = (v) => (v != null && v !== '' && +v < 0 ? 'u' : '');
const fmtN = d3.format(',');
let byId = new Map(D.events.map((e) => [e.id, e]));
let roundsBy = d3.group(D.rounds, (r) => r.id);
const STATES = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming' };
const ISO_NAME = { 826: 'United Kingdom' };
const indiv = (r) => !r.team;
// her low round: a local junior day only takes it when it is further under par than every other round
const isLocal = (r) => !!(byId.get(r.id) || {}).lj;
const lowOf = (list, cmp) => { const s = list.slice().sort(cmp), base = s.find((r) => !isLocal(r)), loc = s.filter((r) => isLocal(r) && r.tp != null).sort((a, b) => a.tp - b.tp)[0]; return !base ? s[0] : loc && (base.tp == null || loc.tp < base.tp) ? loc : base; };
const shortIn = (ids) => (rdFiltered() ? 0 : (D.short || []).filter((r) => ids.has(r.id)).length);   // nine-hole and short-course rounds: counted, not averaged
const hasCard = (e) => e.lvl === 'Hole-by-hole' && (roundsBy.get(e.id) || []).some((r) => r.s);

/* ---------------- filters ---------------- */
let F = { era: 'All', year: 'All', month: 'All', q: '', tq: [], adv: {} };   // adv: the advanced filters, {key: value}; tq: picked tournaments {k: 'ev', v: name} and search words {k: 'text', v}
const qHay = (e) => `${e.ev} ${e.course} ${e.loc} ${e.tour}`.toLowerCase();
const qMatch = (e) => !F.tq.length || F.tq.some((x) => (x.k === 'ev' ? e.ev === x.v : x.k === 'course' ? e.course === x.v : qHay(e).includes(x.v)));
let cur = { ev: [], rs: [], ms: [] };
// the event ids the filters keep, for widgets built from precomputed per-event or per-round lists (null = everything)
let curIds = null;
const inCur = (id) => !curIds || curIds.has(id);
// F.era is 'All' or a list of the eras picked with the chips (several can be on at once)
const eraIn = (era) => F.era === 'All' || F.era.includes(era);
const filtOn = () => F.era !== 'All' || F.year !== 'All' || F.month !== 'All' || F.tq.length > 0 || advCount() > 0;
const summ = (xs) => { const n = xs.length; if (!n) return null; const m = d3.mean(xs); return { n, sg: m, se: n > 1 ? Math.sqrt(d3.mean(xs, (x) => (x - m) ** 2)) / Math.sqrt(n) : null }; };
const matchesFilter = (e, ignoreEra, ignoreAdv) =>
  (ignoreEra || eraIn(e.era)) &&
  (F.year === 'All' || e.d.slice(0, 4) === F.year) &&
  (F.month === 'All' || +e.d.slice(5, 7) === +F.month) &&
  qMatch(e) && (ignoreAdv || advEv(e));

function initFilters() {
  const chips = $('#era-chips');
  chips.innerHTML = ['All', ...activeEras].map((e) => `<button class="chip" type="button" data-era="${esc(e)}" aria-pressed="${e === 'All'}">${e === 'All' ? '' : `<i style="background:${col(e)}"></i>`}${esc(e === 'All' ? 'All eras' : e)}</button>`).join('');
  chips.addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b) toggleEra(b.dataset.era); });
  const years = [...new Set(D.events.map((e) => e.d.slice(0, 4)))].sort().reverse();
  $('#f-year').innerHTML = '<option value="All">All</option>' + years.map((y) => `<option>${y}</option>`).join('');
  $('#f-month').innerHTML = '<option value="All">All</option>' + MONTHS.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('');
  $('#f-year').addEventListener('change', (e) => { F.year = e.target.value; render(); });
  $('#f-month').addEventListener('change', (e) => { F.month = e.target.value; render(); });
  initTQ();
  $('#f-reset').addEventListener('click', () => { clearFilters(); eraChips(); render(); });
}
/* ---------- advanced filters: the dropdown under the main filter bar ----------
   Each filter works on one level. Event filters pick events. Round filters pick rounds, and an event stays only if one of
   its rounds does. Hole filters narrow every hole-by-hole chart; scores, finishes, streaks and records stay whole rounds.
   f returns the item's value, or a list when it belongs to several (an event won is also a top 10). A filter with fewer
   than two values in this player's data is not shown. */
const ADV_LEN = [90, 620];
const LEN_BANDS = ['Under 6,200 yd', '6,200–6,399 yd', '6,400–6,599 yd', '6,600 yd +'];
const TRIP_BANDS = () => (unitGet() === 'mi' ? ['Under 310 mi', '310–1,860 mi', '1,860–4,350 mi', 'Over 4,350 mi'] : ['Under 500 km', '500–3,000 km', '3,000–7,000 km', 'Over 7,000 km']);
const advTrips = () => (advTrips.m = advTrips.m || new Map(((IN && IN.travel) || []).map((t) => [t.e, t])));
const advFirst = () => { if (!advFirst.s) { const seen = new Set(); advFirst.s = new Set(); D.events.slice().sort((a, b) => a.d.localeCompare(b.d)).forEach((e) => { if (e.course && !seen.has(e.course)) { seen.add(e.course); advFirst.s.add(e.id); } }); } return advFirst.s; };
const advMatches = () => (advMatches.s = advMatches.s || new Set(D.matches.map((m) => m.event_id)));
const advWave = () => (advWave.m = advWave.m || new Map((FD.rounds || []).filter((r) => r.w).map((r) => [r.id + '|' + r.rn, r.w])));
const advTags = () => (advTags.m = advTags.m || new Map(((IN && IN.rounds) || []).map((r) => [r.e + '|' + r.r, r.tags])));
const advGroup = () => (advGroup.m = advGroup.m || new Map((((D.skill || {}).partners || {}).rounds || []).map((r) => [r.eid + '|' + r.rn, r.with.map((w) => w.name)])));
const advBand = (k) => (r) => { const w = wxOf(r.id), b = WXB[k](w && w[r.rn - 1]); return b == null ? null : String(WXB_ORDER[k]().indexOf(b)); };   // the band's place, so a link means the same in °C and °F
const yn = (s, i, a, b) => (s && s[i] === 'Y' ? a : s && s[i] === 'N' ? b : null);
const ADV = [
  { g: 'The event', lv: 'e', d: [
    { k: 'cat', l: 'Type of event', f: (e) => e.cat },
    { k: 'tour', l: 'Tour or organizer', f: (e) => (e.tour || '').replace(/ \(RFEG\)$/, '') },
    { k: 'fmt', l: 'Format', f: (e) => (advMatches().has(e.id) || e.mr ? 'Includes match play' : 'Stroke play only') },
    { k: 'team', l: 'Individual or team', f: (e) => e.tt || 'Individual', o: ['Individual'] },
    { k: 'nr', l: 'Rounds played', f: (e) => (e.r.length ? String(e.r.length) : null), t: (v) => (v === '1' ? '1 round' : `${v} rounds`) },
    { k: 'fin', l: 'Finish', f: (e) => (e.win ? ['Won'] : []).concat([3, 5, 10, 25].filter((n) => e.pn && e.pn <= n).map((n) => `Top ${n}`), e.pn > 25 ? ['Outside the top 25'] : []), o: ['Won', 'Top 3', 'Top 5', 'Top 10', 'Top 25', 'Outside the top 25'] },
    { k: 'cut', l: 'Cut', f: (e) => (e.mc === 'Y' ? 'Made the cut' : e.mc === 'N' ? 'Missed the cut' : 'No cut recorded'), o: ['Made the cut', 'Missed the cut', 'No cut recorded'] },
    { k: 'size', l: 'Field size', f: (e) => (!e.field ? null : e.field < 30 ? 'Under 30 players' : e.field < 60 ? '30–59 players' : e.field < 100 ? '60–99 players' : '100 players or more'), o: ['Under 30 players', '30–59 players', '60–99 players', '100 players or more'] },
  ] },
  { g: 'The course', lv: 'e', d: [
    { k: 'ctry', l: 'Country', f: (e) => (e.ctry === 'PR' ? 'Puerto Rico' : e.ctry) },
    { k: 'st', l: 'State', f: (e) => STATES[e.st] || null },
    { k: 'arch', l: 'Architect', f: (e) => { const a = (D.architects || {})[e.course]; return a ? a.all || [a.a] : null; } },
    { k: 'gg', l: 'Green grass', f: (e) => (grassOf(e) || {}).gg },
    { k: 'fg', l: 'Fairway grass', f: (e) => (grassOf(e) || {}).fg },
    { k: 'style', l: 'Course style', f: (e) => (!e.course ? null : LINKS_RE.test(e.course) ? 'Links' : 'Parkland, heathland & others') },
    { k: 'seen', l: 'Course history', f: (e) => (!e.course ? null : advFirst().has(e.id) ? 'First visit' : 'Played it before'), o: ['First visit', 'Played it before'] },
    { k: 'trip', l: 'Trip to get there', f: (e) => { const t = advTrips().get(e.id); return t ? String(t.km < 500 ? 0 : t.km < 3000 ? 1 : t.km < 7000 ? 2 : 3) : null; }, t: (v) => TRIP_BANDS()[+v], o: ['0', '1', '2', '3'] },
    { k: 'tz', l: 'Time zones crossed', f: (e) => { const t = advTrips().get(e.id); return t ? (t.tz <= 2 ? '0–2 time zones' : t.tz <= 5 ? '3–5 time zones' : '6+ time zones') : null; } },
  ] },
  { g: 'The round', lv: 'r', d: [
    { k: 'rn', l: 'Round', f: (r) => `Round ${r.rn}` },
    { k: 'last', l: 'Final or earlier', f: (r) => { const e = byId.get(r.id), n = d3.max(roundsBy.get(r.id), (x) => x.rn); return n < 2 ? null : e.mc !== 'N' && r.rn === n ? 'Final round' : 'Earlier rounds'; }, o: ['Final round', 'Earlier rounds'] },
    { k: 'sit', l: 'Situation', f: (r) => (advTags().get(r.id + '|' + r.rn) || []).filter((t) => t !== 'final'), t: (v) => (((IN && IN.pressure) || []).find((p) => p.k === v) || { label: v }).label },
    { k: 'tp', l: 'Score to par', f: (r) => (r.tp == null ? null : r.tp < 0 ? 'Under par' : r.tp > 0 ? 'Over par' : 'Even par'), o: ['Under par', 'Even par', 'Over par'] },
    { k: 'sc', l: 'Strokes for the round', f: (r) => (!indiv(r) || !r.sc ? null : r.sc < 70 ? 'Under 70' : r.sc < 75 ? '70–74' : r.sc < 80 ? '75–79' : '80 or more'), o: ['Under 70', '70–74', '75–79', '80 or more'] },
    { k: 'vf', l: 'Round against the field', f: (r) => { const s = sgRound.get(r.id + '|' + r.rn); return s == null ? null : s > 0 ? 'Better than the field average' : 'Not better than the field average'; }, o: ['Better than the field average', 'Not better than the field average'] },
    { k: 'len18', l: 'Round length', f: (r) => (r.n9 ? '9 holes' : '18 holes'), o: ['18 holes', '9 holes'] },
    { k: 'cpar', l: 'Course par', f: (r) => (r.par >= 60 ? `Par ${r.par}` : null) },
    { k: 'clen', l: 'Course length', f: (r) => { if (!r.y) return null; const L = d3.sum(r.y.split(',').map(Number)); return LEN_BANDS[L < 6200 ? 0 : L < 6400 ? 1 : L < 6600 ? 2 : 3]; }, o: LEN_BANDS },
    { k: 'wave', l: 'Tee time', f: (r) => ({ early: 'Early tee times', late: 'Late tee times' })[advWave().get(r.id + '|' + r.rn)], o: ['Early tee times', 'Late tee times'] },
    { k: 'pp', l: 'Playing partner', f: (r) => advGroup().get(r.id + '|' + r.rn) },
  ] },
  { g: 'Weather that day', lv: 'r', d: [
    ...[['temp', 'Temperature (daily high)'], ['wind', 'Wind (daily peak)'], ['rain', 'Rain']].map(([k, l]) => ({ k, l, f: advBand(k), t: (v) => WXB_ORDER[k]()[+v], o: ['0', '1', '2', '3'] })),
  ] },
  { g: 'The hole', lv: 'h', d: [
    { k: 'par', l: 'Hole par', f: (h) => `Par ${h.par}` },
    { k: 'nine', l: 'Front or back nine', f: (h) => (h.hole <= 9 ? 'Front nine' : 'Back nine'), o: ['Front nine', 'Back nine'] },
    { k: 'str', l: 'Stretch of the round', f: (h) => { const a = Math.floor((h.hole - 1) / 3) * 3 + 1; return `Holes ${a}–${a + 2}`; } },
    { k: 'hl', l: 'Length for its par', f: (h) => { const c = LEN_CUT[h.par]; return !h.yd || !c ? null : h.yd < c[0] ? 'Short' : h.yd < c[1] ? 'Mid-length' : 'Long'; }, o: ['Short', 'Mid-length', 'Long'] },
    { k: 'hd', l: 'How hard the hole played', f: (h) => { const f = fOf(h); return f == null ? null : f < -0.1 ? 'Easy (field under par)' : f > 0.25 ? 'Hard (field +0.25 or worse)' : 'Middle'; }, o: ['Easy (field under par)', 'Middle', 'Hard (field +0.25 or worse)'] },
    { k: 'prev', l: 'The hole before', f: (h) => { if (h.hole === 1) return null; const i = h.hole - 2, d = +h.r.s.split(',')[i] - +h.r.p[i]; return d < 0 ? 'After a birdie or better' : d === 0 ? 'After a par' : 'After a bogey or worse'; }, o: ['After a birdie or better', 'After a par', 'After a bogey or worse'] },
    { k: 'fw', l: 'Fairway', f: (h) => yn(h.r.fw, h.hole - 1, 'Hit the fairway', 'Missed the fairway') },
    { k: 'gir', l: 'Green in regulation', f: (h) => yn(h.r.gi, h.hole - 1, 'Hit the green', 'Missed the green') },
    { k: 'pu', l: 'Putts', f: (h) => { const v = h.r.pu ? parseInt(h.r.pu.split(',')[h.hole - 1], 10) : NaN; return isNaN(v) ? null : v <= 1 ? '0 or 1 putt' : v === 2 ? '2 putts' : '3 putts or more'; } },
  ] },
];
const ADV_ALL = ADV.flatMap((g) => g.d.map((d) => Object.assign(d, { lv: g.lv })));
const ADV_BY = Object.fromEntries(ADV_ALL.map((d) => [d.k, d]));
const advText = (d, v) => (d.t ? d.t(v) : v);
// a filter's value for one event, round or hole, worked out once (the bands depend on the km/mi switch, so that clears them)
const advVal = (d, x) => { const c = d.c || (d.c = new WeakMap()); let v = c.get(x); if (v === undefined) { v = d.f(x); if (v === undefined || v === '') v = null; c.set(x, v); } return v; };
const advHit = (d, x, want) => { const v = advVal(d, x); return Array.isArray(v) ? v.includes(want) : v === want; };
const advOn = (lv) => { const A = F.adv; return A ? ADV_ALL.filter((d) => A[d.k] != null && (!lv || d.lv === lv)) : []; };
const advLen = () => { const v = F.adv && F.adv.yd; return v ? v.split('-').map(Number) : null; };
const advLenOk = (h) => { const L = advLen(); return !L || (h.yd != null && h.yd >= L[0] && h.yd <= L[1]); };
const advCount = () => advOn().length + (advLen() ? 1 : 0);
// what the filters keep, remembered until the next render
let advMemo = { rd: null, on: null, holes: null, idx: null };
const advReset = () => { advMemo = { rd: null, on: null, holes: null, idx: null }; };
const advActive = () => advMemo.on || (advMemo.on = { e: advOn('e'), r: advOn('r'), h: advOn('h'), len: advLen() });
const rdFiltered = () => advActive().r.length > 0;
const holeFiltered = () => advActive().h.length > 0 || !!advActive().len;
const roundOk = (r) => advActive().r.every((d) => advHit(d, r, F.adv[d.k]));
// does the filter keep this round? for the field, tee-time and situation lists, which carry only an event id and a round number
function rdOk(id, rn) {
  if (!rdFiltered()) return true;
  if (!advMemo.rd) advMemo.rd = new Set(D.rounds.filter(roundOk).map((r) => r.id + '|' + r.rn));
  return advMemo.rd.has(id + '|' + rn);
}
const advEv = (e) => advActive().e.every((d) => advHit(d, e, F.adv[d.k])) && (!rdFiltered() || (roundsBy.get(e.id) || []).some((r) => rdOk(r.id, r.rn)));
const holeOk = (h) => advActive().h.every((d) => advHit(d, h, F.adv[d.k])) && advLenOk(h);
// every hole the filters keep: the one source for the hole-by-hole charts
function curHoles() {
  if (!advMemo.holes) { const ids = new Set(cur.ev.map((e) => e.id)); advMemo.holes = buildHoles().filter((h) => ids.has(h.id) && rdOk(h.id, h.rn) && holeOk(h)); }
  return advMemo.holes;
}
// one round's holes, less those a hole filter drops
function keptRows(r) {
  const x = holeRows(r); if (!holeFiltered()) return x;
  if (!advMemo.idx) advMemo.idx = new Set(buildHoles().filter(holeOk).map((h) => h.id + '|' + h.rn + '|' + h.hole));
  return x.filter((h) => advMemo.idx.has(r.id + '|' + r.rn + '|' + h.h));
}
const advSet = (k, v) => { F.adv = { ...F.adv }; if (v == null || v === '') delete F.adv[k]; else F.adv[k] = v; mapSel = null; render(); };
function clearFilters() {
  Object.assign(F, { era: 'All', year: 'All', month: 'All', q: '', tq: [], adv: {} });
  $('#f-year').value = 'All'; $('#f-month').value = 'All'; $('#f-q').value = ''; tqChips(); mapSel = null;
}
/* how many events, rounds or holes each choice would leave, given every other filter that is on */
function advFacets() {
  const A = F.adv || {}, n = new Map(), all = new Map();
  const lists = { e: D.events, r: D.rounds, h: buildHoles() };
  const defs = { e: [], r: [], h: [] }; ADV_ALL.forEach((d) => { defs[d.lv].push(d); n.set(d.k, new Map()); all.set(d.k, new Set()); });
  const each = (d, x, fn) => { const v = advVal(d, x); if (v == null) return; (Array.isArray(v) ? v : [v]).forEach(fn); };
  const tally = (lv, x, base, extra) => {   // extra: a failed check that is not one of the menus (hole length)
    const bad = defs[lv].filter((d) => A[d.k] != null && !advHit(d, x, A[d.k]));
    defs[lv].forEach((d) => each(d, x, (v) => { all.get(d.k).add(v); if (base && !extra && (!bad.length || (bad.length === 1 && bad[0] === d))) { const m = n.get(d.k); m.set(v, (m.get(v) || 0) + 1); } }));
    return base && !extra && !bad.length;
  };
  const evOk = new Set();
  lists.e.forEach((e) => { const rOk = !rdFiltered() || (roundsBy.get(e.id) || []).some((r) => rdOk(r.id, r.rn)); if (tally('e', e, matchesFilter(e, false, true) && rOk)) evOk.add(e.id); });
  const evR = new Set(lists.e.filter((e) => matchesFilter(e, false, true) && advActive().e.every((d) => advHit(d, e, A[d.k]))).map((e) => e.id));
  lists.r.forEach((r) => tally('r', r, evR.has(r.id)));
  lists.h.forEach((h) => tally('h', h, evOk.has(h.id) && rdOk(h.id, h.rn), !advLenOk(h)));
  return { n, all };
}
let advOpen = false;
function initAdv() {
  const btn = $('#f-adv'), box = $('#adv'); if (!btn || !box) return;
  const { all } = advFacets();
  const sel = (d) => `<label data-adv-k="${d.k}"><span>${esc(d.l)}</span><select data-adv="${d.k}"></select></label>`;
  const yards = buildHoles().some((h) => h.yd);
  box.innerHTML = `<div class="adv-body">${ADV.map((g) => {
    const ds = g.d.filter((d) => all.get(d.k).size > 1), len = g.lv === 'h' && yards;
    return ds.length || len ? `<fieldset><legend>${esc(g.g)}</legend><div class="adv-grid">${ds.map(sel).join('')}${len ? `<div class="adv-len"><span class="adv-cap"><span>Hole length</span> <b id="adv-len-v"></b></span><div class="adv-dual"><input type="range" id="adv-lo" min="${ADV_LEN[0]}" max="${ADV_LEN[1]}" step="5" aria-label="Shortest hole, yards"><input type="range" id="adv-hi" min="${ADV_LEN[0]}" max="${ADV_LEN[1]}" step="5" aria-label="Longest hole, yards"></div></div>` : ''}</div></fieldset>` : '';
  }).join('')}<p class="hint">The number after each choice is how many events, rounds or holes it would leave. Hole filters narrow the hole-by-hole charts; scores, finishes, streaks and records still count whole rounds.</p></div>
  <div class="adv-foot"><span id="adv-sum" role="status"></span><button type="button" class="reset" id="adv-clear">Clear advanced filters</button><button type="button" class="btn" id="adv-done">Close filters</button></div>`;
  const show = (on) => { advOpen = on; box.hidden = !on; btn.setAttribute('aria-expanded', String(on)); if (on) renderAdv(); };
  btn.addEventListener('click', () => show(!advOpen));
  $('#adv-done').addEventListener('click', () => { show(false); btn.focus(); });
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { show(false); btn.focus(); } });
  $('#adv-clear').addEventListener('click', () => { F.adv = {}; mapSel = null; render(); });
  box.addEventListener('change', (e) => { const s = e.target.closest('select[data-adv]'); if (s) advSet(s.dataset.adv, s.value); });
  $('#adv-chips').addEventListener('click', (e) => { const b = e.target.closest('button[data-k]'); if (b) { advSet(b.dataset.k, null); btn.focus(); } });
  const lo = $('#adv-lo'), hi = $('#adv-hi');
  if (lo) [lo, hi].forEach((i) => {
    i.addEventListener('input', () => { if (+lo.value > +hi.value) { if (i === lo) lo.value = hi.value; else hi.value = lo.value; } advLenText(+lo.value, +hi.value); });
    i.addEventListener('change', () => advSet('yd', +lo.value <= ADV_LEN[0] && +hi.value >= ADV_LEN[1] ? null : `${lo.value}-${hi.value}`));
  });
}
const advLenText = (a, b) => { $('#adv-len-v').textContent = a <= ADV_LEN[0] && b >= ADV_LEN[1] ? 'Any length' : `${a}–${b} yards`; };
function renderAdv() {
  const btn = $('#f-adv'), box = $('#adv'); if (!btn || !box || curView === 'practice') return;
  const n = advCount(), A = F.adv || {};
  $('#f-adv-n').textContent = n || ''; btn.classList.toggle('on', n > 0);
  const chips = advOn().map((d) => [d.k, d.l, advText(d, A[d.k])]); if (advLen()) chips.push(['yd', 'Hole length', `${advLen().join('–')} yards`]);
  $('#adv-chips').innerHTML = chips.map(([k, l, v]) => `<button type="button" class="tq-chip" data-k="${k}" title="Remove"><em>${esc(l)}</em>${esc(v)}<span aria-hidden="true">×</span></button>`).join('');
  $('#adv-chips').hidden = !chips.length;
  if (!advOpen) return;
  const { n: cnt, all } = advFacets();
  box.querySelectorAll('select[data-adv]').forEach((s) => {
    const d = ADV_BY[s.dataset.adv], c = cnt.get(d.k), cv = A[d.k];
    const vs = [...all.get(d.k)].sort((a, b) => { const i = d.o ? d.o.indexOf(a) : -1, j = d.o ? d.o.indexOf(b) : -1; return i >= 0 || j >= 0 ? (i < 0 ? 999 : i) - (j < 0 ? 999 : j) : advText(d, a).localeCompare(advText(d, b), undefined, { numeric: true }); });
    s.innerHTML = '<option value="">All</option>' + vs.map((v) => `<option value="${esc(v)}"${v === cv ? ' selected' : !c.get(v) ? ' disabled' : ''}>${esc(advText(d, v))} · ${fmtN(c.get(v) || 0)}</option>`).join('');
    s.closest('label').classList.toggle('on', cv != null);
  });
  const L = advLen() || ADV_LEN; if ($('#adv-lo')) { $('#adv-lo').value = L[0]; $('#adv-hi').value = L[1]; advLenText(L[0], L[1]); }
  const one = (k, a, b) => `${fmtN(k)} ${k === 1 ? a : b}`;
  $('#adv-sum').textContent = [one(cur.ev.length, 'event', 'events'), one(cur.rs.length, 'round', 'rounds'), one(curHoles().length, 'hole', 'holes')].join(' · ');
}
/* ---------- tournament picker: click for every tournament, type to narrow the list, pick as many as you like ----------
   Picks show as chips; the page filters when a pick is added or removed, not while typing. "Search “…”" adds the typed
   words as a chip that matches any event, course, place or tour containing them (e.g. NCAA). */
let tqActive = -1;
const tqNames = (() => {
  const m = new Map();
  D.events.forEach((e) => { const o = m.get(e.ev) || { n: 0, y0: e.d.slice(0, 4), y1: e.d.slice(0, 4), hay: '' }; o.n++; o.y0 = e.d.slice(0, 4) < o.y0 ? e.d.slice(0, 4) : o.y0; o.y1 = e.d.slice(0, 4) > o.y1 ? e.d.slice(0, 4) : o.y1; o.hay += ' ' + qHay(e); m.set(e.ev, o); });
  return [...m.entries()].map(([name, o]) => ({ name, ...o })).sort((a, b) => a.name.localeCompare(b.name));
})();
const tqCourses = (() => {
  const m = new Map();
  D.events.forEach((e) => { if (!e.course) return; const o = m.get(e.course) || { n: 0, loc: e.loc || '', evs: new Set() }; o.n++; o.evs.add(e.ev); m.set(e.course, o); });
  return [...m.entries()].map(([name, o]) => ({ name, n: o.n, loc: o.loc, evs: o.evs })).sort((a, b) => a.name.localeCompare(b.name));
})();
function tqChips() {
  const box = $('#tq-chips'); if (!box) return;
  const es = LANG === 'es';
  box.innerHTML = F.tq.map((x, i) => `<button type="button" class="tq-chip${x.k === 'course' ? ' crs' : ''}" data-i="${i}" title="${esc(es ? 'Quitar' : 'Remove')}" aria-label="${esc((es ? 'Quitar ' : 'Remove ') + x.v)}">${x.k === 'course' ? `<em>${esc(es ? 'Campo' : 'Course')}</em>` : ''}${esc(x.k === 'text' ? `“${x.v}”` : x.v)}<span aria-hidden="true">×</span></button>`).join('');
  const inp = $('#f-q'); if (inp) inp.placeholder = F.tq.length ? (es ? 'Añadir otro…' : 'Add another…') : (es ? 'Torneo o campo, p. ej. ANNIKA, Pelican' : 'Tournament or course, e.g. ANNIKA, Pelican');
}
function tqApply() { tqChips(); mapSel = null; render(); }
function tqList(open) {
  const ul = $('#tq-list'), inp = $('#f-q'); if (!ul || !inp) return;
  if (!open) { ul.hidden = true; inp.setAttribute('aria-expanded', 'false'); tqActive = -1; return; }
  const es = LANG === 'es', q = inp.value.trim().toLowerCase();
  const picked = new Set(F.tq.filter((x) => x.k === 'ev').map((x) => x.v)), pickedC = new Set(F.tq.filter((x) => x.k === 'course').map((x) => x.v));
  const hits = tqNames.filter((n) => !q || n.name.toLowerCase().includes(q) || n.hay.includes(q));
  const crs = q ? tqCourses.filter((c) => c.name.toLowerCase().includes(q) || c.loc.toLowerCase().includes(q)) : [];
  const viaCourse = (n) => { if (!q || n.name.toLowerCase().includes(q)) return ''; const c = tqCourses.find((c_) => c_.evs.has(n.name) && (c_.name.toLowerCase().includes(q) || c_.loc.toLowerCase().includes(q))); return c ? c.name : ''; };
  const nText = q ? D.events.filter((e) => qHay(e).includes(q)).length : 0;
  const opts = [];
  if (q && !F.tq.some((x) => x.k === 'text' && x.v === q)) opts.push({ k: 'text', v: q, html: `<b>${esc(es ? `Buscar “${q}”` : `Search “${q}”`)}</b><span>${nText} ${esc(es ? (nText === 1 ? 'torneo' : 'torneos') : (nText === 1 ? 'event' : 'events'))}</span>` });
  crs.forEach((c) => opts.push({ k: 'course', v: c.name, on: pickedC.has(c.name), g: es ? 'Campos' : 'Courses', html: `<b>${esc(c.name)}</b><span>${esc(c.loc)}${c.loc ? ' · ' : ''}${c.n} ${es ? (c.n === 1 ? 'torneo' : 'torneos') : (c.n === 1 ? 'event' : 'events')}</span>` }));
  hits.forEach((n) => { const vc = viaCourse(n); opts.push({ k: 'ev', v: n.name, on: picked.has(n.name), g: es ? 'Torneos' : 'Tournaments', html: `<b>${esc(n.name)}</b><span>${n.n > 1 ? `${n.n} ${es ? 'ediciones' : 'events'} · ${n.y0}–${n.y1}` : n.y0}${vc ? ` · ${esc(vc)}` : ''}</span>` }); });
  let lastG = null;
  ul.innerHTML = opts.length ? opts.map((o, i) => { const head = q && o.g && o.g !== lastG ? `<li class="grp" role="presentation">${esc(o.g)}</li>` : ''; lastG = o.g || lastG; return `${head}<li role="option" id="tq-o${i}" data-i="${i}" aria-selected="${!!o.on}" class="${o.on ? 'on' : ''}${i === tqActive ? ' act' : ''}">${o.on ? '<i aria-hidden="true">✓</i>' : '<i aria-hidden="true"></i>'}${o.html}</li>`; }).join('') : `<li class="none">${esc(es ? 'Ningún torneo ni campo coincide' : 'No tournament or course matches')}</li>`;
  ul._opts = opts; ul.hidden = false; inp.setAttribute('aria-expanded', 'true');
  inp.setAttribute('aria-activedescendant', tqActive >= 0 ? `tq-o${tqActive}` : '');
  const act = ul.querySelector('.act'); if (act) act.scrollIntoView({ block: 'nearest' });
}
function tqPick(o) {
  if (!o) return;
  if (o.k === 'ev' || o.k === 'course') { const i = F.tq.findIndex((x) => x.k === o.k && x.v === o.v); if (i >= 0) F.tq.splice(i, 1); else F.tq.push({ k: o.k, v: o.v }); }
  else if (!F.tq.some((x) => x.k === 'text' && x.v === o.v)) F.tq.push({ k: 'text', v: o.v });
  $('#f-q').value = ''; tqActive = -1;
  tqApply(); tqList(true);
}
function initTQ() {
  const inp = $('#f-q'), ul = $('#tq-list'), box = $('#tq'); if (!inp || !ul || !box) return;
  tqChips();
  inp.addEventListener('focus', () => tqList(true));
  inp.addEventListener('click', () => tqList(true));
  inp.addEventListener('input', () => { tqActive = -1; tqList(true); });
  inp.addEventListener('keydown', (e) => {
    const n = (ul._opts || []).length;
    if (e.key === 'ArrowDown') { e.preventDefault(); if (ul.hidden) tqList(true); tqActive = Math.min(n - 1, tqActive + 1); tqList(true); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); tqActive = Math.max(0, tqActive - 1); tqList(true); }
    else if (e.key === 'Enter') { e.preventDefault(); const o = (ul._opts || [])[tqActive >= 0 ? tqActive : 0]; if (o && (tqActive >= 0 || inp.value.trim())) tqPick(o); }
    else if (e.key === 'Escape') { tqList(false); }
    else if (e.key === 'Backspace' && !inp.value && F.tq.length) { F.tq.pop(); tqApply(); tqList(true); }
    else if (e.key === 'Tab') tqList(false);
  });
  ul.addEventListener('mousedown', (e) => e.preventDefault());   // keep focus in the box while picking
  ul.addEventListener('click', (e) => { const li = e.target.closest('li[data-i]'); if (li) { tqActive = +li.dataset.i; tqPick((ul._opts || [])[+li.dataset.i]); inp.focus(); } });
  $('#tq-chips').addEventListener('click', (e) => { const b = e.target.closest('.tq-chip'); if (!b) return; F.tq.splice(+b.dataset.i, 1); tqApply(); inp.focus(); });
  box.addEventListener('click', (e) => { if (e.target === box) inp.focus(); });
  document.addEventListener('click', (e) => { if (!box.contains(e.target)) tqList(false); });
}

// results tabs pick exactly one era; the chips up top add or remove eras one at a time
function setEra(era) { F.era = era === 'All' ? 'All' : [era]; eraChips(); render(); }
function toggleEra(era) {
  if (era === 'All') F.era = 'All';
  else { const on = F.era === 'All' ? [] : F.era.slice(); const i = on.indexOf(era); if (i >= 0) on.splice(i, 1); else on.push(era); F.era = !on.length || on.length === activeEras.length ? 'All' : activeEras.filter((x) => on.includes(x)); }
  eraChips(); render();
}
function eraChips() { document.querySelectorAll('#era-chips .chip').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.era === 'All' ? F.era === 'All' : F.era !== 'All' && F.era.includes(b.dataset.era)))); }

/* ---------------- masthead + scoreboard ---------------- */
function initMasthead() {
  const all = [...D.events].sort((a, b) => b.d.localeCompare(a.d));
  const latest = all.find((e) => e.pos);
  const win = all.find((e) => e.win);
  const low = lowOf(D.rounds.filter((r) => indiv(r) && r.tp != null), (a, b) => a.sc - b.sc || a.tp - b.tp);
  const lowE = low && byId.get(low.id);
  const items = [
    latest && { k: 'Latest result', v: `${latest.pos} · ${latest.ev}`, s: `${fD(pD(latest.d))}${latest.r.length ? ' · ' + latest.r.join('-') : ''}${latest.tp != null ? ' (' + tp(latest.tp) + ')' : ''}` },
    win && { k: 'Latest title', v: win.ev, s: `${fD(pD(win.d))}${win.tot ? ' · ' + win.tot : ''}${win.tp != null ? ' (' + tp(win.tp) + ')' : ''}` },
    low && { k: 'Career-low round', v: `${low.sc} (${tp(low.tp)})`, s: `${lowE.ev}, ${lowE.d.slice(0, 4)} · round ${low.rn}` },
  ].filter(Boolean);
  $('#ticker').innerHTML = items.map((i) => `<div class="tick"><div class="k">${esc(i.k)}</div><div class="v">${esc(i.v)}</div><div class="s">${esc(i.s)}</div></div>`).join('');
  const wins = D.events.filter((e) => e.win).length;
  const proWins = D.events.filter((e) => e.win && e.status === 'Professional').length;
  const first = d3.min(D.events, (e) => e.d.slice(0, 4));
  $('#title').textContent = `${wins} titles in ${D.events.length} events, from Spanish junior champion to Ladies European Tour winner`;
  $('#lede').textContent = `Every result found since ${first}: junior golf in Madrid and across Spain, the Spanish national team, Wake Forest, and her first seasons on the LPGA and LET (${proWins} professional ${proWins === 1 ? 'win' : 'wins'} so far). Filter by era, year, month or tournament; every chart and table below follows.`;
  $('#board-asof').textContent = `Updated ${D.built}`;
  $('#foot-built').textContent = `Updated ${D.built} · Sources: LPGA · LET · WAGR · Golfstat · Clippd · GolfBox · ESPN · RFEG/FGM`;
}

function renderPlates() {
  const { ev, rs, ms } = cur;
  const ind = rs.filter(indiv);
  const sc = ind.map((r) => r.sc);
  const withPar = ind.filter((r) => r.tp != null);
  const low = withPar.length ? lowOf(withPar, (a, b) => a.sc - b.sc || a.tp - b.tp) : lowOf(ind, (a, b) => a.sc - b.sc);
  const nRounds = ind.length + shortIn(new Set(ev.map((e) => e.id)));
  const lowE = low && byId.get(low.id);
  const made = ev.filter((e) => e.mc === 'Y').length, missed = ev.filter((e) => e.mc === 'N').length;
  const W = ms.filter((m) => m.outcome === 'W').length, L = ms.filter((m) => m.outcome === 'L').length, H = ms.filter((m) => m.outcome === 'H').length;
  const yrs = d3.extent(ev, (e) => e.d.slice(0, 4));
  const proW = ev.filter((e) => e.win && e.status === 'Professional').length;
  const plates = [
    { k: 'Events', v: ev.length ? fmtN(ev.length) : '—', s: ev.length ? (yrs[0] === yrs[1] ? yrs[0] : `${yrs[0]}–${yrs[1]}`) : 'none in filter' },
    { k: 'Titles', v: ev.filter((e) => e.win).length, s: proW ? `incl. ${proW} as a pro` : 'individual wins' },
    { k: 'Top 10s', v: ev.filter((e) => e.pn && e.pn <= 10).length, s: 'numbered finishes' },
    { k: 'Cuts made', v: made + missed ? `${made}/${made + missed}` : '—', s: made + missed ? `${Math.round((100 * made) / (made + missed))}% where a cut applied` : 'no cut events' },
    { k: 'Rounds', v: fmtN(nRounds), s: `${fmtN(ind.filter((r) => r.s).length)} with scorecards` },
    { k: 'Stroke average', v: sc.length ? d3.mean(sc).toFixed(2) : '—', s: 'per 18 holes' },
    { k: 'Low round', v: low ? `<span class="${uCls(low.tp)}">${low.sc}</span>` : '—', s: low ? `${low.tp != null ? tp(low.tp) + ' · ' : ''}${lowE.ev.slice(0, 26)}${lowE.ev.length > 26 ? '…' : ''}` : '' , raw: true },
    { k: 'Under-par rounds', v: withPar.length ? `<span class="u">${withPar.filter((r) => r.tp < 0).length}</span>` : '—', s: withPar.length ? `${Math.round((100 * withPar.filter((r) => r.tp < 0).length) / withPar.length)}% of rounds with a par` : '', raw: true },
    { k: 'Match record', v: ms.length ? `${W}-${L}-${H}` : '—', s: ms.length ? 'won-lost-halved' : 'no matches in filter' },
  ];
  $('#plates').innerHTML = plates.map((p) => `<div class="plate"><div class="k">${esc(p.k)}</div><div class="v${String(p.raw ? '' : p.v).length > 6 ? ' long' : ''}">${p.raw ? p.v : esc(p.v)}</div><div class="s">${esc(p.s)}</div></div>`).join('');
  const scope = [F.era === 'All' ? 'All eras' : F.era.join(' + '), F.year === 'All' ? '' : F.year, F.month === 'All' ? '' : MONTHS[+F.month - 1], F.tq.length ? F.tq.map((x) => (x.k === 'text' ? `“${x.v}”` : x.v)).join(', ') : '', ...advOn().map((d) => advText(d, F.adv[d.k])), advLen() ? `${advLen().join('–')} yards` : ''].filter(Boolean).join(' · ');
  $('#board-scope').textContent = `Scoreboard · ${scope}`;
}

/* ---------------- shared chart helpers ---------------- */
function legend(el, extra = '') {
  el.innerHTML = activeEras.filter((e) => cur.ev.some((x) => x.era === e)).map((e) => `<span><i style="background:${col(e)}"></i>${esc(e)}</span>`).join('') + extra;
}
function tipShow(fig, ev, html) {
  let t = fig.querySelector('.tip');
  if (!t) { t = document.createElement('div'); t.className = 'tip'; fig.append(t); }
  t.innerHTML = html;
  const [x, y] = d3.pointer(ev, fig);
  const w = fig.clientWidth;
  t.style.left = Math.max(4, Math.min(x + 14, w - 290)) + 'px';
  t.style.top = Math.max(4, y - 64) + 'px';
  t.style.opacity = 1;
}
const tipHide = (fig) => { const t = fig.querySelector('.tip'); if (t) t.style.opacity = 0; };
function emptyFig(fig, msg) { fig.innerHTML = `<div class="empty">${esc(msg)}</div>`; }

/* ---------------- every event, by finish ---------------- */
const CROWN = 'M-7.5,5.7L-8,-2.8L-3.8,0.7L0,-5.8L3.8,0.7L8,-2.8L7.5,5.7Z';   // a win is drawn as a small crown (centred on its finish), every other event as a dot
function drawEvents() {
  const fig = $('#fig-events');
  const ev = cur.ev.filter((e) => e.d);
  legend($('#lg-events'), '<span><i class="ring"></i>Missed cut (ranked)</span><span><svg viewBox="-9 -7 18 14" width="16" height="12" aria-hidden="true"><path d="' + CROWN + '" style="fill:var(--ink);stroke:var(--ink);stroke-linejoin:round"/></svg>Title</span>');
  if (!ev.length) return emptyFig(fig, 'No events match these filters.');
  const W = fig.clientWidth, H = fig.clientHeight || 400, narrow = W < 520;
  const m = { t: 26, r: 14, b: 26, l: LANG === 'es' ? (narrow ? 96 : 150) : narrow ? 92 : 112 }, band = 24, plotB = H - m.b - band * 2 - 10;
  const pts = ev.map((e) => ({ e, x: pD(e.d), kind: e.pn ? (e.mc === 'N' ? 'rmc' : 'fin') : e.pos === 'MC' ? 'mc' : 'oth' }));
  let [x0, x1] = d3.extent(pts, (p) => p.x);
  if (+x0 === +x1) { x0 = d3.utcDay.offset(x0, -60); x1 = d3.utcDay.offset(x1, 60); }
  const x = d3.scaleUtc().domain([x0, x1]).nice().range([m.l, W - m.r]);
  const maxP = Math.max(3, d3.max(pts, (p) => p.e.pn || 0));
  const y = d3.scaleLog().domain([1, maxP * 1.15]).range([m.t + 8, plotB]);
  const bandY = { mc: plotB + 10 + band / 2, oth: plotB + 10 + band * 1.5 };
  const ticks = [1, 2, 3, 5, 10, 20, 50, 100, 200].filter((v) => v <= maxP * 1.15);
  const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`);
  svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues(ticks).tickSize(-(W - m.l - m.r)).tickFormat(''));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues(ticks).tickFormat((v) => (v === 1 ? '1st' : v)).tickSizeOuter(0));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(narrow ? 4 : Math.min(12, Math.floor(W / 90))).tickSizeOuter(0));
  [['mc', narrow ? 'Pro MC' : 'Pro missed cut'], ['oth', narrow ? 'Match/team' : 'Match / team / WD']].forEach(([k, lab]) => {
    svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', bandY[k]).attr('y2', bandY[k]).style('stroke', 'var(--rule)');
    svg.append('text').attr('class', 'lab').attr('x', m.l - 8).attr('y', bandY[k] + 4).attr('text-anchor', 'end').text(lab);
  });
  svg.append('text').attr('class', 'lab').attr('x', m.l - 8).attr('y', 12).attr('text-anchor', 'end').text('Finish');
  const cy = (p, i) => (p.e.pn ? y(p.e.pn) : bandY[p.kind === 'mc' ? 'mc' : 'oth'] + ((i % 3) - 1) * 5);
  svg.append('g').selectAll('.evm').data(pts.sort((a, b) => (a.e.win ? 1 : 0) - (b.e.win ? 1 : 0)))
    .join((en) => en.append((p) => document.createElementNS('http://www.w3.org/2000/svg', p.e.win ? 'path' : 'circle')))
    .attr('class', (p) => (p.e.win ? 'evm crown' : 'evm'))
    .attr('cx', (p) => (p.e.win ? null : x(p.x))).attr('cy', (p, i) => (p.e.win ? null : cy(p, i))).attr('r', (p) => (p.e.win ? null : 4.6))
    .attr('d', (p) => (p.e.win ? CROWN : null)).attr('transform', (p, i) => (p.e.win ? `translate(${x(p.x)},${cy(p, i)})` : null))
    .style('stroke-linejoin', 'round')
    .style('fill', (p) => (p.kind === 'rmc' ? 'var(--plate)' : col(p.e.era)))
    .style('fill-opacity', (p) => (p.e.win ? 1 : p.kind === 'mc' || p.kind === 'oth' ? 0.6 : 0.9))
    .style('stroke', (p) => (p.kind === 'rmc' ? col(p.e.era) : p.e.win ? 'var(--ink)' : 'var(--plate)'))
    .style('stroke-width', (p) => (p.kind === 'rmc' ? 2 : p.e.win ? 1.3 : 1))
    .style('cursor', 'pointer')
    .on('pointerenter pointermove', (evt, p) => {
      const e = p.e;
      tipShow(fig, evt, `<b>${esc(e.ev)}</b><span>${esc(fD(pD(e.d)))} · ${esc(e.era)}</span><br>Finish <b style="display:inline">${esc(e.pos || '—')}</b>${e.field ? ` of ${e.field}` : ''}${e.mc === 'N' ? ' · missed cut' : ''}${e.a36 && !e.pn ? ` by ${e.a36.her - e.a36.cut_line} (${esc(e.a36.pos)} after 36)` : ''}${e.tot ? ` · ${e.tot}${e.tp != null ? ' (' + tp(e.tp) + ')' : ''}` : ''}${e.mr ? ` · matches ${esc(e.mr)}` : ''}`);
    })
    .on('pointerleave', () => tipHide(fig))
    .on('click', (evt, p) => focusEvent(p.e));
  fig.replaceChildren(svg.node());
}

/* ---------------- every round ---------------- */
function drawRounds() {
  const fig = $('#fig-rounds');
  const rs = cur.rs.filter(indiv).map((r) => { const e = byId.get(r.id); return { r, e, x: d3.utcDay.offset(pD(e.d), r.rn - 1) }; }).sort((a, b) => a.x - b.x);
  legend($('#lg-rounds'), '<span><i style="background:var(--ink);border-radius:1px;height:3px;width:16px"></i>10-round average</span>');
  if (!rs.length) return emptyFig(fig, 'No rounds match these filters.');
  const W = fig.clientWidth, H = fig.clientHeight || 340, narrow = W < 520;
  const m = { t: 12, r: 14, b: 26, l: 40 };
  let [x0, x1] = d3.extent(rs, (p) => p.x);
  if (+x0 === +x1) { x0 = d3.utcDay.offset(x0, -20); x1 = d3.utcDay.offset(x1, 20); }
  const zz = fig._zoom;   // set by dragging a box on the chart (zoomBrush)
  const x = d3.scaleUtc().domain(zz ? zz.x : [x0, x1]).range([m.l, W - m.r]); if (!zz) x.nice();
  const y = d3.scaleLinear().domain(zz ? zz.y : [d3.min(rs, (p) => p.r.sc) - 1, d3.max(rs, (p) => p.r.sc) + 1]).range([H - m.b, m.t]); if (!zz) y.nice();
  const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`);
  svg.append('defs').append('clipPath').attr('id', 'rounds-clip').append('rect').attr('x', m.l).attr('y', m.t).attr('width', Math.max(0, W - m.l - m.r)).attr('height', Math.max(0, H - m.t - m.b));
  svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(6).tickSize(-(W - m.l - m.r)).tickFormat(''));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(6).tickSizeOuter(0));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(narrow ? 4 : Math.min(12, Math.floor(W / 90))).tickSizeOuter(0));
  if (y.domain()[0] < 72 && y.domain()[1] > 72) {
    svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(72)).attr('y2', y(72)).style('stroke', 'var(--under)').style('stroke-dasharray', '4 4').style('opacity', 0.7);
    svg.append('text').attr('class', 'lab').attr('x', m.l + 6).attr('y', y(72) - 5).style('fill', 'var(--under)').text('Par 72');
  }
  svg.append('g').attr('clip-path', 'url(#rounds-clip)').selectAll('circle').data(rs).join('circle')
    .attr('cx', (p) => x(p.x)).attr('cy', (p) => y(p.r.sc)).attr('r', narrow ? 2.6 : 3.4)
    .style('fill', (p) => col(p.e.era)).style('fill-opacity', 0.72).style('cursor', 'pointer')
    .on('pointerenter pointermove', (evt, p) => tipShow(fig, evt, `<b>${esc(p.e.ev)}</b><span>${esc(fD(pD(p.e.d)))} · round ${p.r.rn}</span><br>${p.r.sc}${p.r.tp != null ? ' (' + tp(p.r.tp) + ')' : ''} · finish ${esc(p.e.pos || '—')}`))
    .on('pointerleave', () => tipHide(fig))
    .on('click', (evt, p) => focusEvent(p.e));
  if (rs.length >= 10) {
    const avg = rs.map((p, i) => ({ x: p.x, v: d3.mean(rs.slice(Math.max(0, i - 9), i + 1), (q) => q.r.sc) }));
    svg.append('path').attr('clip-path', 'url(#rounds-clip)').attr('d', d3.line().x((d) => x(d.x)).y((d) => y(d.v)).curve(d3.curveMonotoneX)(avg))
      .style('fill', 'none').style('stroke', 'var(--ink)').style('stroke-width', 2).style('opacity', 0.75);
  }
  fig.replaceChildren(svg.node());
  zoomBrush(fig, x, y, m, W, H, drawRounds);
}

/* ---------------- map ---------------- */
let mapView = 'world', mapSel = null;
const REGIONS = {
  europe: { label: 'Europe', bbox: [-14, 31.5, 36, 71], proj: () => d3.geoConicConformal().rotate([-10, 0]).parallels([40, 65]) },
  asia: { label: 'Asia & Middle East', bbox: [32, -11, 150, 56], proj: () => d3.geoMercator() },
};
const inBox = (b, lon, lat) => lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3];
const isGlobe = () => mapView !== 'us';
const worldF = topojson.feature(G.world, G.world.objects.countries).features.filter((f) => f.id !== '010');
const regionOf = new Map(worldF.map((f) => { const [lon, lat] = d3.geoCentroid(f); return [+f.id, Object.keys(REGIONS).find((r) => inBox(REGIONS[r].bbox, lon, lat)) || '']; }));
const inView = (e) => !REGIONS[mapView] || (e.ll ? inBox(REGIONS[mapView].bbox, e.ll[1], e.ll[0]) : regionOf.get(e.iso) === mapView);
const usF = topojson.feature(G.us, G.us.objects.states).features;
const STATE_ABBR = Object.fromEntries(Object.entries(STATES).map(([a, n]) => [n, a]));
const isoKey = (n) => String(n).padStart(3, '0');
const shade = d3.scaleThreshold().domain([2, 6, 21]).range(['var(--m1)', 'var(--m2)', 'var(--m3)', 'var(--m4)']);
const ALBERS = d3.geoAlbersUsa().scale(1300).translate([487.5, 305]);   // us-atlas states-albers-10m frame
let mapPrev = null;   // last transform, so zooms animate from where the map was
function selArea() { return mapSel ? (mapSel.type === 'k' ? mapSel.area : mapSel) : null; }
function inSel(e) {
  const a = selArea();
  if (!a) return true;
  return a.type === 'c' ? e.iso === a.id : e.st === a.id;
}
function courseGroups(ev, project) {
  const g = d3.groups(ev.filter((e) => e.ll), (e) => e.ll.join(','));
  return g.map(([k, list]) => {
    const xy = project(list[0].ll);
    if (!xy) return null;
    const best = d3.min(list, (e) => e.pn || 999);
    return { k, list, x: xy[0], y: xy[1], n: list.length, win: list.some((e) => e.win), best,
             name: list[0].course || list[0].loc, place: [list[0].city, list[0].st || list[0].ctry].filter(Boolean).join(', ') };
  }).filter(Boolean);
}
function drawMap() {
  ['world','europe','asia','us'].forEach(k=>$('#mv-'+k).setAttribute('aria-pressed',String(mapView===k)));
  const fig = $('#fig-map');
  const W = fig.clientWidth, H = fig.clientHeight || 340;
  const ev = cur.ev.filter(inView);
  $('#map-key').innerHTML = [['var(--m1)', '1'], ['var(--m2)', '2–5'], ['var(--m3)', '6–20'], ['var(--m4)', '21+']].map(([c, l]) => `<span class="mkey"><i style="background:${c}"></i>${l}</span>`).join('') +
    '<span class="mkey"><i class="pin"></i>Course</span><span class="mkey"><i class="pin w"></i>Title</span>';
  const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`);
  const g = svg.append('g').attr('class', 'land');
  const pinsG = svg.append('g').attr('class', 'pins');
  let proj, feats, keyOf, counts, project, selFeat = null;
  if (isGlobe()) {
    counts = d3.rollup(ev.filter((e) => e.iso), (v) => v.length, (e) => isoKey(e.iso));
    const R = REGIONS[mapView];
    if (R) {
      const [a, b, c, d] = R.bbox;
      const box = { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[a, b], [a, d], [c, d], [c, b], [a, b]]] } };
      proj = R.proj().fitExtent([[4, 4], [W - 4, H - 4]], box);
    } else proj = d3.geoEqualEarth().fitExtent([[4, 4], [W - 4, H - 4]], { type: 'FeatureCollection', features: worldF });
    feats = worldF; keyOf = (f) => f.id;
    project = (ll) => proj([ll[1], ll[0]]);
    if (selArea() && selArea().type === 'c') selFeat = worldF.find((f) => +f.id === selArea().id) || null;
  } else {
    counts = d3.rollup(ev.filter((e) => e.st), (v) => v.length, (e) => e.st);
    proj = d3.geoIdentity().fitExtent([[4, 4], [W - 4, H - 4]], { type: 'FeatureCollection', features: usF });
    feats = usF; keyOf = (f) => STATE_ABBR[f.properties.name];
    project = (ll) => { const a = ALBERS([ll[1], ll[0]]); return a ? proj(a) : null; };
    if (selArea() && selArea().type === 's') selFeat = usF.find((f) => STATE_ABBR[f.properties.name] === selArea().id) || null;
  }
  const path = d3.geoPath(proj);
  const pickArea = (f) => {
    const k = keyOf(f); if (!counts.get(k)) return;
    mapSel = isGlobe() ? { type: 'c', id: +f.id, name: ISO_NAME[+f.id] || f.properties.name } : { type: 's', id: k, name: f.properties.name };
    drawMap(); renderPanel();
  };
  g.selectAll('path').data(feats).join('path')
    .attr('d', path)
    .attr('class', (f) => { const k = keyOf(f); return `country${counts.get(k) ? '' : ' none'}${selFeat === f ? ' sel' : ''}${selFeat && selFeat !== f ? ' dim' : ''}`; })
    .style('fill', (f) => (counts.get(keyOf(f)) ? shade(counts.get(keyOf(f))) : 'var(--land)'))
    .on('pointerenter pointermove', (evt, f) => { const n = counts.get(keyOf(f)); if (n) tipShow(fig, evt, `<b>${esc(isGlobe() ? (ISO_NAME[+f.id] || f.properties.name) : f.properties.name)}</b>${n} event${n > 1 ? 's' : ''} · click to zoom in`); })
    .on('pointerleave', () => tipHide(fig))
    .on('click', (evt, f) => pickArea(f));

  // pins: every course with known coordinates; inside a selection only that area's courses
  const pinEv = ev.filter((e) => inSel(e));
  const groups = courseGroups(pinEv, project);
  // zoom transform: fit the selected area's mainland plus its pins
  let T = { k: 1, x: 0, y: 0 };
  if (selArea()) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const grow = (bx) => { x0 = Math.min(x0, bx[0][0]); y0 = Math.min(y0, bx[0][1]); x1 = Math.max(x1, bx[1][0]); y1 = Math.max(y1, bx[1][1]); };
    if (selFeat) {
      // largest polygon only, so overseas territories do not shrink the zoom
      const geom = selFeat.geometry;
      const polys = geom.type === 'MultiPolygon' ? geom.coordinates.map((c) => ({ type: 'Polygon', coordinates: c })) : [geom];
      const main = polys.reduce((m, q) => (path.area(q) > path.area(m) ? q : m), polys[0]);
      grow(path.bounds(main));
    }
    // pins far outside the mainland (Canary Islands, Hawaii) stay listed but do not set the zoom
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, span = Math.max(x1 - x0, y1 - y0);
    groups.filter((p) => !isFinite(span) || Math.hypot(p.x - cx, p.y - cy) < span * 0.9)
      .forEach((p) => grow([[p.x - 6, p.y - 6], [p.x + 6, p.y + 6]]));
    if (isFinite(x0)) {
      const pad = 0.1, dx = Math.max(x1 - x0, 8), dy = Math.max(y1 - y0, 8);
      const k = Math.min(isGlobe() ? 40 : 14, (1 - pad * 2) / Math.max(dx / W, dy / H));
      T = { k, x: W / 2 - k * (x0 + x1) / 2, y: H / 2 - k * (y0 + y1) / 2 };
    }
  }
  const from = mapPrev && mapPrev.view === mapView ? mapPrev.T : T;
  const tf = (t) => `translate(${t.x},${t.y}) scale(${t.k})`;
  g.attr('transform', tf(from));
  const place = (sel, t) => sel.attr('transform', (p) => `translate(${t.x + t.k * p.x},${t.y + t.k * p.y})`);
  const r = (p) => Math.min(9, (selArea() ? 4 : 2.6) + Math.sqrt(p.n) * (selArea() ? 1.6 : 0.8));
  const pins = pinsG.selectAll('g').data(groups.sort((a, b) => a.win - b.win), (p) => p.k).join('g').attr('class', (p) => `pin${p.win ? ' w' : ''}${mapSel && mapSel.type === 'k' && mapSel.id === p.k ? ' sel' : ''}`);
  pins.append('circle').attr('r', r);
  pins.on('pointerenter pointermove', (evt, p) => tipShow(fig, evt, `<b>${esc(p.name)}</b>${esc(p.place)}<br>${p.n} event${p.n > 1 ? 's' : ''}${p.win ? ' · title' : ''} · best ${p.best < 999 ? ordinal(p.best) : '—'}`))
    .on('pointerleave', () => tipHide(fig))
    .on('click', (evt, p) => {
      evt.stopPropagation();
      const area = selArea() || (isGlobe() ? areaFor(p.list[0]) : { type: 's', id: p.list[0].st, name: STATES[p.list[0].st] || p.list[0].st });
      mapSel = { type: 'k', id: p.k, name: p.name, place: p.place, area };
      drawMap(); renderPanel();
    });
  place(pins, from);
  if (from !== T && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) {
    g.transition().duration(650).ease(d3.easeCubicInOut).attr('transform', tf(T));
    pins.transition().duration(650).ease(d3.easeCubicInOut).attr('transform', (p) => `translate(${T.x + T.k * p.x},${T.y + T.k * p.y})`);
  } else { g.attr('transform', tf(T)); place(pins, T); }
  mapPrev = { view: mapView, T };
  svg.on('click', (evt) => { if (evt.target === svg.node() && mapSel) { mapSel = mapSel.type === 'k' ? mapSel.area : null; drawMap(); renderPanel(); } });
  fig.replaceChildren(svg.node());
  if (mapSel) {
    const back = document.createElement('button');
    back.type = 'button'; back.className = 'mapback';
    back.textContent = mapSel.type === 'k' && mapSel.area ? `← ${mapSel.area.name}` : (mapView === 'us' ? '← All states' : `← ${REGIONS[mapView] ? REGIONS[mapView].label : 'World'}`);
    back.onclick = () => { mapSel = mapSel.type === 'k' ? mapSel.area : null; drawMap(); renderPanel(); };
    fig.appendChild(back);
  }
}
function areaFor(e) { return e.iso ? { type: 'c', id: e.iso, name: ISO_NAME[e.iso] || e.ctry } : null; }
function ordinal(n) { const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'); return n + s; }
function setMapView(v) {
  mapView = v;
  ['world', 'europe', 'asia', 'us'].forEach((k) => $('#mv-' + k).setAttribute('aria-pressed', String(v === k)));
  mapSel = null;
  drawMap(); renderPanel();
}
function evRow(e) {
  return `<li data-id="${esc(e.id)}"><span class="d">${esc(fMY(pD(e.d)))}</span><span>${esc(e.ev)}<br><small style="color:var(--muted)">${esc([e.city, e.st || e.ctry].filter(Boolean).join(', '))}</small></span><span class="p ${e.win ? 'u' : ''}${(e.pos || '').length > 4 ? ' sm' : ''}">${esc(e.pos === 'Participant' ? 'Team' : e.pos || '—')}</span></li>`;
}
function renderPanel() {
  const p = $('#map-panel');
  const ev = cur.ev;
  if (mapSel) {
    const list = ev.filter((e) => (mapSel.type === 'k' ? e.ll && e.ll.join(',') === mapSel.id : inSel(e))).sort((a, b) => b.d.localeCompare(a.d));
    const placed = mapSel.type === 'k' ? 0 : list.filter((e) => !e.ll).length;
    p.innerHTML = `<h3><span>${esc(mapSel.name)} · ${list.length} event${list.length === 1 ? '' : 's'}</span><button class="reset" type="button" id="map-clear">Clear</button></h3>` +
      (mapSel.type === 'k' ? `<p class="hint">${esc(mapSel.place || '')}</p>` : '') +
      (placed ? `<p class="hint">${placed} of these have no course on record yet, so no pin.</p>` : '') +
      (mapSel.type === 'c' && mapSel.id === 840 ? '<p class="hint"><button class="reset" type="button" id="map-tous">Show by state →</button></p>' : '') +
      `<ul class="plist">${list.map(evRow).join('')}</ul>`;
    $('#map-clear').onclick = () => { mapSel = null; drawMap(); renderPanel(); };
    p.querySelectorAll('.plist li').forEach((li) => {
      const e = ev.find((x) => x.id === li.dataset.id);
      if (!e || !e.ll || mapSel.type === 'k') return;
      li.onmouseenter = () => d3.selectAll('#fig-map .pin').classed('hl', (q) => q.k === e.ll.join(','));
      li.onmouseleave = () => d3.selectAll('#fig-map .pin').classed('hl', false);
    });
    const b = $('#map-tous'); if (b) b.onclick = () => setMapView('us');
  } else {
    const groups = isGlobe()
      ? d3.rollups(ev.filter((e) => e.iso && inView(e)), (v) => ({ n: v.length, w: v.filter((e) => e.win).length, name: ISO_NAME[v[0].iso] || v[0].ctry, id: v[0].iso, type: 'c' }), (e) => e.iso)
      : d3.rollups(ev.filter((e) => e.st), (v) => ({ n: v.length, w: v.filter((e) => e.win).length, name: STATES[v[0].st] || v[0].st, id: v[0].st, type: 's' }), (e) => e.st);
    const rows = groups.map((g) => g[1]).sort((a, b) => b.n - a.n);
    p.innerHTML = `<h3><span>${mapView === 'us' ? 'U.S. states' : REGIONS[mapView] ? REGIONS[mapView].label : 'Countries'} · ${rows.length}</span></h3><table><thead><tr><th>${isGlobe() ? 'Country' : 'State'}</th><th class="n">Events</th><th class="n">Titles</th></tr></thead><tbody>` +
      rows.map((r) => `<tr data-type="${r.type}" data-id="${esc(r.id)}" data-name="${esc(r.name)}" style="cursor:pointer"><td>${esc(r.name)}</td><td class="n">${r.n}</td><td class="n">${r.w || ''}</td></tr>`).join('') + '</tbody></table>';
  }
}

/* ---------------- scoring patterns ---------------- */
function holesOf(rs) {
  const out = [];
  rs.filter((r) => indiv(r) && r.s).forEach((r) => { const s = r.s.split(','); if (holeFiltered()) keptRows(r).forEach((h) => out.push({ par: h.par, sc: h.sc })); else for (let i = 0; i < 18; i++) out.push({ par: +r.p[i], sc: +s[i] }); });
  return out;
}
function renderScoring() {
  const hs = holesOf(cur.rs);
  if (!hs.length) { $('#partype').innerHTML = $('#mix').innerHTML = '<div class="empty">No scorecards in this filter.</div>'; return; }
  const pt = [3, 4, 5].map((p) => { const h = hs.filter((x) => x.par === p); return { p, n: h.length, v: h.length ? d3.mean(h, (x) => x.sc - x.par) : 0 }; }).filter((d) => d.n);
  const lim = Math.max(0.15, d3.max(pt, (d) => Math.abs(d.v))) * 1.15;
  $('#partype').innerHTML = pt.map((d) => {
    const w = (Math.abs(d.v) / lim) * 50;
    return `<div class="bar"><span class="lbl">Par ${d.p}</span><span class="trk"><span class="mid"></span><span class="fil" style="left:${d.v < 0 ? 50 - w : 50}%;width:${w}%;background:${d.v < 0 ? 'var(--under)' : 'var(--ink)'}"></span></span><span class="num"><b class="${uCls(d.v)}">${d.v >= 0 ? '+' : '−'}${Math.abs(d.v).toFixed(2)}</b> · ${fmtN(d.n)}</span></div>`;
  }).join('') + '<p class="hint">Strokes over par per hole. Right of centre is over par, left is under par.</p>';
  const cats = [['Eagle or better', (d) => d <= -2, 'var(--under)'], ['Birdie', (d) => d === -1, 'var(--under)'], ['Par', (d) => d === 0, 'var(--muted)'], ['Bogey', (d) => d === 1, 'var(--ink)'], ['Double bogey +', (d) => d >= 2, 'var(--ink)']];
  const mix = cats.map(([n, f, c]) => { const k = hs.filter((x) => f(x.sc - x.par)).length; return { n, k, c, s: (100 * k) / hs.length }; });
  const mx = d3.max(mix, (d) => d.s);
  $('#mix').innerHTML = mix.map((d) => `<div class="bar"><span class="lbl">${d.n}</span><span class="trk"><span class="fil" style="left:0;width:${(100 * d.s) / mx}%;background:${d.c};opacity:${d.n === 'Par' ? 0.45 : 0.9}"></span></span><span class="num">${d.s.toFixed(1)}% · ${fmtN(d.k)}</span></div>`).join('') + `<p class="hint">${fmtN(hs.length)} holes from ${fmtN(cur.rs.filter((r) => indiv(r) && r.s).length)} scorecard rounds.</p>`;
}

/* ---------------- scorecards ---------------- */
let scSel = null;
function renderScSelect() {
  const opts = cur.ev.filter(hasCard).sort((a, b) => b.d.localeCompare(a.d));
  const sel = $('#sc-event');
  if (!opts.length) { sel.innerHTML = '<option>No scorecards in this filter</option>'; sel.disabled = true; scSel = null; renderScorecard(); return; }
  sel.disabled = false;
  if (!opts.some((e) => e.id === scSel)) scSel = (opts.find((e) => e.id === '2026-let-hulencourt') || opts[0]).id;
  sel.innerHTML = opts.map((e) => `<option value="${esc(e.id)}">${e.d.slice(0, 4)} · ${esc(e.ev)} (${esc(e.pos || '—')})</option>`).join('');
  sel.value = scSel;
  renderScorecard();
}
function mark(s, p) {
  const d = s - p;
  return `<span class="mk ${d <= -2 ? 'eag' : d === -1 ? 'bir' : d === 1 ? 'bog' : d >= 2 ? 'dbl' : ''}">${s}</span>`;
}
function renderScorecard() {
  const box = $('#scorecard'), meta = $('#sc-meta'), st = $('#sc-stats');
  if (!scSel) { box.innerHTML = '<div class="empty">Pick a filter with scorecard events.</div>'; meta.textContent = ''; st.innerHTML = ''; $('#momentum').innerHTML = ''; return; }
  const e = byId.get(scSel);
  const rs = (roundsBy.get(scSel) || []).filter((r) => r.s).sort((a, b) => a.rn - b.rn);
  const cols = [1, 2, 3, 4, 5, 6, 7, 8, 9, 'OUT', 10, 11, 12, 13, 14, 15, 16, 17, 18, 'IN', 'TOT'];
  const seg = (arr, c) => (c === 'OUT' ? d3.sum(arr.slice(0, 9)) : c === 'IN' ? d3.sum(arr.slice(9)) : c === 'TOT' ? d3.sum(arr) : arr[c - 1]);
  const row = (label, arr, fmt) => `<tr><td class="lab">${label}</td>${cols.map((c) => `<td class="${typeof c === 'string' ? 'tot' : ''}">${typeof c === 'string' ? seg(arr, c) : fmt ? fmt(c) : arr[c - 1]}</td>`).join('')}</tr>`;
  const p0 = rs[0].p.split('').map(Number);
  let html = `<table class="sc"><thead><tr><th class="lab">Hole</th>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>`;
  const yr = rs.find((r) => r.y);
  if (yr) html += row('Yards', yr.y.split(',').map(Number));
  html += row('Par', p0);
  rs.forEach((r) => {
    const p = r.p.split('').map(Number), s = r.s.split(',').map(Number);
    if (r.p !== rs[0].p) html += row(`Par R${r.rn}`, p);
    html += `<tr><td class="lab">Round ${r.rn}</td>${cols.map((c) => (typeof c === 'string' ? `<td class="tot">${seg(s, c)}</td>` : `<td>${mark(s[c - 1], p[c - 1])}</td>`)).join('')}</tr>`;
    html += shotRows(r, cols, seg);
  });
  box.innerHTML = html + '</tbody></table>';
  const wx = wxOf(e.id), nt = ((D.notes || {}).events || {})[e.id];
  const extra = (wx ? `<div class="wxline"><b>Weather</b> ${wx.map((d, i) => `R${i + 1}: ${esc(fmtWx(d))}`).join(' · ')}</div>` : '') +
    (nt ? `<div class="wxline"><b>Note</b> ${esc(nt.text)}${nt.url ? ` (<a href="${esc(nt.url)}" target="_blank" rel="noopener">${esc(nt.src)}</a>)` : ''}</div>` : '') +
    (rs.some((r) => r.fw || r.gi || r.pu) ? '<div class="wxline"><b>Shot detail</b> Fairway and green rows: ● hit, ○ missed. Shot-by-shot tracking (ShotLink-style) is not published for her events; these per-hole stats are the finest level available.</div>' : '');
  meta.innerHTML = extra + `<b>${esc(e.ev)}</b> · ${esc([e.course, e.loc].filter(Boolean).join(' · '))} · finish <b>${esc(e.pos || '—')}</b>${e.note ? ' · ' + esc(e.note) : ''} · source: ${/^https?:/.test(e.url || '') ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(rs[0].src || e.src)}</a>` : esc(rs[0].src || e.src)}`;
  const hasP = rs.some((r) => r.putts != null || r.gir != null || r.fairways != null), hasSG = rs.some((r) => r.sg_total != null);
  const head = ['Round', 'Score', 'To par', 'Birdies+', 'Bogeys+'].concat(hasP ? ['Putts', 'Greens', 'Fairways'] : []).concat(hasSG ? ['SG total', 'SG tee', 'SG approach', 'SG short game', 'SG putting'] : []);
  const sg = (v) => (v == null ? '—' : `<span class="${uCls(-v)}">${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}</span>`);
  st.innerHTML = `<table class="stack"><thead><tr>${head.map((h, i) => `<th class="${i ? 'n' : ''}">${h}</th>`).join('')}</tr></thead><tbody>` + rs.map((r) => {
    const s = r.s.split(',').map(Number), p = r.p.split('').map(Number);
    const d = s.map((v, i) => v - p[i]);
    const cells = [`R${r.rn}`, r.sc, `<span class="${uCls(r.tp)}">${tp(r.tp)}</span>`, d.filter((v) => v < 0).length, d.filter((v) => v > 0).length]
      .concat(hasP ? [r.putts ?? '—', r.gir != null ? `${r.gir}/18` : '—', r.fairways != null ? `${r.fairways}/${r.fairways_possible}` : '—'] : [])
      .concat(hasSG ? [sg(r.sg_total), sg(r.sg_ott), sg(r.sg_app), sg(r.sg_arg), sg(r.sg_putt)] : []);
    return `<tr>${cells.map((c, i) => `<td class="${i ? 'n' : ''}">${c}</td>`).join('')}</tr>`;
  }).join('') + '</tbody></table>';
  renderMomentum();
}

/* ---------------- match play ---------------- */
function renderMatches() {
  const word = { W: 'Won', L: 'Lost', H: 'Halved', NC: 'Not completed' };
  const ms = cur.ms.slice().sort((a, b) => b.date.localeCompare(a.date) || a.match_id.localeCompare(b.match_id));
  $('#t-matches tbody').innerHTML = ms.length ? ms.map((m) => `<tr><td>${esc(fD(pD(m.date)))}</td><td class="ev">${esc(m.event)}</td><td>${esc(m.match_round)}</td><td>${esc(m.opponent)}${m.opponent_team ? `<div class="sub" style="color:var(--muted);font-size:13px">${esc(m.opponent_team)}</div>` : ''}</td><td>${esc(m.result)}</td><td><b class="${m.outcome === 'W' ? 'u' : ''}">${esc(word[m.outcome] || m.outcome)}</b></td><td>${m.team_result ? esc(m.team_result + ' ' + m.team_score) : '—'}</td><td>${/^https?:/.test(m.source_url) ? `<a href="${esc(m.source_url)}" target="_blank" rel="noopener">${esc(m.source)}</a>` : esc(m.source)}</td></tr>`).join('') : '<tr><td colspan="8" class="empty">No matches in this filter.</td></tr>';
  limitRows($('#t-matches'), 'matches', 15);
}

/* ---------------- results ---------------- */
let sortK = 'd', sortDir = -1;
// long tables open with their first rows and a "Show all" button; the other rows stay in the page, only hidden
const moreOpen = new Set();
function limitRows(table, key, n) {
  const rows = table && table.tBodies[0] ? [...table.tBodies[0].rows] : []; if (!table) return;
  const host = table.closest('.scroll') || table, open = moreOpen.has(key);
  let b = host.nextElementSibling; if (!b || !b.matches('[data-more]')) b = null;
  const all = rows.length <= n + 3;   // not worth a button for a few more rows
  rows.forEach((r, i) => { r.hidden = !all && !open && i >= n; });
  if (all) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'btn mt more-rows'; b.dataset.more = key; host.after(b);
    b.addEventListener('click', () => { const was = moreOpen.has(key); if (was) moreOpen.delete(key); else moreOpen.add(key); limitRows(table, key, n); if (was && host.getBoundingClientRect().top < 0) host.scrollIntoView({ block: 'start' }); }); }
  b.textContent = open ? 'Show less' : `Show all ${rows.length}`; b.setAttribute('aria-expanded', open);
}
function renderTabs() {
  const base = D.events.filter((e) => matchesFilter(e, true));
  $('#res-tabs').innerHTML = ['All', ...activeEras].map((e) => `<button type="button" role="tab" data-era="${esc(e)}" aria-selected="${e === 'All' ? F.era === 'All' : F.era !== 'All' && F.era.length === 1 && F.era[0] === e}">${esc(e === 'All' ? 'All' : e)}<small>${e === 'All' ? base.length : base.filter((x) => x.era === e).length}</small></button>`).join('');
}
function renderResults() {
  const ev = cur.ev.slice().sort((a, b) => {
    const A = a[sortK], B = b[sortK];
    if (A == null || A === '') return 1; if (B == null || B === '') return -1;
    return (A < B ? -1 : A > B ? 1 : 0) * sortDir;
  });
  document.querySelectorAll('#t-results th.sort').forEach((th) => th.setAttribute('aria-sort', th.dataset.k === sortK ? (sortDir > 0 ? 'ascending' : 'descending') : 'none'));
  $('#t-results tbody').innerHTML = ev.length ? ev.map((e) => {
    const sub = [e.course, e.loc].filter(Boolean).join(' · ') + (e.note ? ((e.course || e.loc) ? ' — ' : '') + e.note : '');
    const lvl = e.lvl === 'Hole-by-hole' ? 'hole' : e.lvl === 'Round scores' || e.lvl === 'Match results' ? '' : 'miss';
    return `<tr data-id="${esc(e.id)}"><td>${esc(fD(pD(e.d)))}${e.dp === 'year' ? '<div class="sub" style="color:var(--muted);font-size:12px">date approx.</div>' : ''}</td>` +
      `<td class="ev"><div>${esc(e.ev)}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</td>` +
      `<td><span class="dot" style="background:${col(e.era)}"></span>${esc(e.era)}${e.tt || e.lj ? `<div class="sub" style="color:var(--muted);font-size:13px"${e.lj ? ' title="Counts in titles, finishes and rounds; not in strokes against the field, the predictor or travel"' : ''}>${esc(e.tt || 'Local event')}</div>` : ''}</td>` +
      `<td class="n"><b class="${e.win ? 'u' : ''}">${esc(e.pos || '')}</b>${e.mr ? `<div class="sub" style="color:var(--muted);font-size:13px">W-L-H ${esc(e.mr)}</div>` : ''}</td>` +
      `<td>${e.mc === 'N' ? 'MC' : e.mc === 'Y' ? '✓' : ''}</td><td>${esc(e.r.join('-'))}</td><td class="n">${e.tot ?? ''}</td>` +
      `<td class="n"><span class="${uCls(e.tp)}">${tp(e.tp)}</span></td><td><span class="pill ${lvl}">${esc(e.lvl)}</span></td>` +
      `<td>${/^https?:/.test(e.url || '') ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.src)}</a>` : esc(e.src)}</td></tr>`;
  }).join('') : '<tr><td colspan="10" class="empty">No events match these filters.</td></tr>';
  limitRows($('#t-results'), 'results', 20);
}

/* ---------------- coverage ---------------- */
function renderCoverage() {
  const rows = activeEras.map((era) => {
    const es = cur.ev.filter((e) => e.era === era);
    return [era, es.length, es.filter((e) => e.lvl === 'Hole-by-hole').length, es.filter((e) => e.lvl === 'Round scores').length, es.filter((e) => e.lvl === 'Match results').length, es.filter((e) => !['Hole-by-hole', 'Round scores', 'Match results'].includes(e.lvl)).length];
  }).filter((r) => r[1] > 0);
  $('#t-cov tbody').innerHTML = rows.map((r) => `<tr><td><span class="dot" style="background:${col(r[0])}"></span>${esc(r[0])}</td>${r.slice(1).map((v) => `<td class="n">${v}</td>`).join('')}</tr>`).join('') ||
    '<tr><td colspan="6" class="empty">No events match these filters.</td></tr>';
}

/* ---------------- interactions ---------------- */
function focusEvent(e) {
  if (curView==='practice' && !personal.analytics) $('#pg-analytics').click();
  if (hasCard(e)) {
    scSel = e.id; renderScSelect();
    $('#scorecards').scrollIntoView({ behavior: 'smooth' });
  } else {
    const tr = document.querySelector(`#t-results tr[data-id="${CSS.escape(e.id)}"]`);
    if (tr && tr.hidden) { moreOpen.add('results'); limitRows($('#t-results'), 'results', 20); }
    if (tr) { tr.scrollIntoView({ behavior: 'smooth', block: 'center' }); tr.classList.remove('flash'); void tr.offsetWidth; tr.classList.add('flash'); }
  }
}
function bind() {
  $('#sc-event').addEventListener('change', (e) => { scSel = e.target.value; renderScorecard(); });
  $('#res-tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setEra(b.dataset.era); });
  document.querySelectorAll('#t-results th.sort').forEach((th) => th.addEventListener('click', () => {
    const k = th.dataset.k; sortDir = sortK === k ? -sortDir : k === 'd' ? -1 : 1; sortK = k; renderResults();
  }));
  $('#mv-world').addEventListener('click', () => setMapView('world'));
  $('#mv-us').addEventListener('click', () => setMapView('us'));
  $('#mv-europe').addEventListener('click', () => setMapView('europe'));
  $('#mv-asia').addEventListener('click', () => setMapView('asia'));
  $('#map-panel').addEventListener('click', (ev) => {
    const li = ev.target.closest('li[data-id]'); if (li) return focusEvent(byId.get(li.dataset.id));
    const tr = ev.target.closest('tr[data-type]');
    if (tr) { mapSel = { type: tr.dataset.type, id: tr.dataset.type === 'c' ? +tr.dataset.id : tr.dataset.id, name: tr.dataset.name }; drawMap(); renderPanel(); }
  });
  const figs = { '#fig-events': drawEvents, '#fig-rounds': drawRounds, '#fig-map': drawMap };
  const resizeObs = new ResizeObserver((entries) => entries.forEach((en) => { const fn = figs['#' + en.target.id]; if (fn && en.contentRect.width) fn(); }));
  Object.keys(figs).forEach((k) => resizeObs.observe($(k)));
}

function render() {
  advReset();
  const ev = D.events.filter((e) => matchesFilter(e));
  const ids = new Set(ev.map((e) => e.id));
  cur = { ev, rs: D.rounds.filter((r) => ids.has(r.id) && rdOk(r.id, r.rn)), ms: D.matches.filter((m) => ids.has(m.event_id)) };
  curIds = filtOn() ? ids : null;
  if(curView==='practice'){
    window.Personal.filters(D,F,cur);
    renderTabs(); renderCalendar(); drawRounds(); renderResults(); renderScSelect();
    renderProfile(); renderScoring(); renderSplits(); renderMixSplit(); renderNextHole(); renderBestHoles(); renderRecords();
    renderCourses(); drawMap(); renderPanel();
    if(personal.scope==='official'){drawEvents();renderMatches();renderMoney();renderMilestones();renderTravel();}
    return;
  }
  $('#f-count').textContent = `Showing ${ev.length} of ${D.events.length} events`;
  if (mapSel && !ev.some((e) => (mapSel.type === 'k' ? e.ll && e.ll.join(',') === mapSel.id : inSel(e)))) mapSel = null;
  renderPlates(); renderTabs(); drawEvents(); drawRounds(); drawMap(); renderPanel(); renderScoring(); renderScSelect(); renderMatches(); renderResults(); renderCoverage(); renderWidgets(); renderWidgets2(); renderSplits(); renderField(); renderFieldWidgets(); renderDec();
  if (booted) renderFiltered();
  renderAdv();
  document.dispatchEvent(new CustomEvent('cc-filters'));   // replay.js and flights.js draw their own widgets
}
// widgets built from the weekly update's per-event lists; they follow the filters too (first drawn at start-up below)
const startView = location.hash.slice(1).split('?')[0];   // read before the first draw, which rewrites the address
let booted = false;
// the simulations (Predictor tab and the season tracker) take longest and start out of sight, so they are drawn, in this order,
// just after the page appears; opening the Predictor sooner draws them at once
const later = [initPredictor, renderFit, initStatus2027, initFieldSim];
function drawLater() { while (later.length) later.shift()(); }
function drawNext() { if (later.length) setTimeout(() => { try { if (later.length) later.shift()(); } finally { drawNext(); } }, 0); }
function reveal() {
  const go = () => { document.documentElement.classList.remove('loading'); setTimeout(drawNext, 60); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();   // after the add-on scripts below have drawn too
}
function renderFiltered() { renderPartGame(); renderStrength(); renderSituations(); renderTravel(); renderCondField(); renderPartners(); renderH2HLadder(); }

/* =====================================================================
   Widgets added Nov 2026: next start, on this day, standings, season report,
   calendar heatmap, stats profile + strokes gained, pressure, streaks,
   momentum, course history, head-to-head, earnings ladder.
   ===================================================================== */
const indCards = (rs) => rs.filter((r) => indiv(r) && r.s);
const holeRows = (r) => { const s = r.s.split(',').map(Number); return s.map((v, i) => ({ h: i + 1, par: +r.p[i], sc: v, d: v - +r.p[i] })); };
const signed = (v, dp = 2) => (v == null || isNaN(v) ? '—' : Math.abs(v) < 0.5 * 10 ** -dp ? (0).toFixed(dp) : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(dp)}`);
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '—');
const today = new Date();
const todayISO = today.toISOString().slice(0, 10);
const evLink = (e) => `<a href="#" data-focus="${esc(e.id)}">${esc(e.ev)}</a>`;

/* ---------- next start · on this day · standings ---------- */
function renderNow() {
  const up = (D.upcoming || []).filter((u) => u.start >= todayISO);
  const ck = D.upcoming_checked || {};
  const last = [...D.events].filter((e) => e.pos && e.d <= todayISO).sort((a, b) => b.d.localeCompare(a.d))[0];
  let html;
  if (up.length) {
    const u = up[0];
    const days = Math.round((pD(u.start) - pD(todayISO)) / 864e5);
    html = `<div class="big">${esc(u.name)}</div><div class="when">${esc(fD(pD(u.start)))}${u.end ? ' – ' + esc(fD(pD(u.end))) : ''} · ${esc(u.tour)}${u.status ? ' · ' + esc(u.status) : ''}</div>
      <div class="count-d"><b>${days <= 0 ? 'This week' : days}</b>${days > 0 ? (days === 1 ? ' day to go' : ' days to go') : ''}</div>
      ${up.length > 1 ? `<ul class="mini">${up.slice(1, 4).map((x) => `<li><span>${esc(fD(pD(x.start)))}</span>${esc(x.name)} <i>${esc(x.tour)}</i></li>`).join('')}</ul>` : ''}`;
  } else {
    const when = Object.entries(ck).map(([t, d]) => `${t} ${d}`).join(' · ');
    html = `<div class="big muted">No start announced yet</div><div class="when">The tours post her entries a week or two out. ${when ? `Feeds last checked: ${esc(when)}.` : 'Run the updater to check the LET and LPGA feeds.'}</div>`;
  }
  if (last) html += `<div class="lastres">Last result: <b>${esc(last.pos)}</b> · ${evLink(last)} · ${esc(fD(pD(last.d)))}</div>`;
  $('#w-next').innerHTML = html;

  // on this day: events running on today's month-day in earlier years, else the nearest anniversaries
  const md = (d) => d.slice(5, 10), tmd = md(todayISO);
  const doy = (s) => { const [m, d] = s.split('-').map(Number); return (m - 1) * 31 + d; };
  const dist = (e) => { const a = doy(md(e.d)), t = doy(tmd); const x = Math.abs(a - t); return Math.min(x, 372 - x); };
  const on = D.events.filter((e) => e.dp === 'day' && e.d < todayISO && md(e.d) <= tmd && md(e.end || e.d) >= tmd && (e.end || e.d).slice(0, 4) === e.d.slice(0, 4));
  const near = on.length ? on : D.events.filter((e) => e.dp === 'day' && e.d < todayISO).sort((a, b) => dist(a) - dist(b)).slice(0, 4);
  $('#w-otd').innerHTML = `<div class="when">${on.length ? `${esc(d3.utcFormat('%B %-d')(pD(todayISO)))} in her career` : `Nothing on ${esc(d3.utcFormat('%B %-d')(pD(todayISO)))}; the nearest dates`}</div>
    <ul class="mini">${near.sort((a, b) => b.d.localeCompare(a.d)).map((e) => `<li><span>${esc(fD(pD(e.d)))}</span>${evLink(e)} <b class="${e.win ? 'u' : ''}">${esc(e.pos || '')}</b>${e.r.length ? ` <i>${esc(e.r.join('-'))}</i>` : ''}</li>`).join('')}</ul>`;

  const st = D.standings || {};
  $('#w-stand').innerHTML = (st.items || []).length
    ? `<div class="stand">${st.items.map((x) => `<div><span class="k">${esc(x.tour)} · ${esc(x.k)}</span><b>${esc(x.v)}</b><span class="s">${esc(x.s || '')}</span></div>`).join('')}</div><div class="hint">As of ${esc(st.as_of || '')}. Entered by hand from the tours' player pages (raw/standings.json).</div>`
    : '<div class="empty">No standings recorded.</div>';
}

/* ---------- season report card ---------- */
let seasonSel = null;
function seasonStats(year) {
  const ev = D.events.filter((e) => e.d.slice(0, 4) === year && eraIn(e.era) && qMatch(e) && advEv(e));
  const ids = new Set(ev.map((e) => e.id));
  const rs = D.rounds.filter((r) => ids.has(r.id) && indiv(r) && rdOk(r.id, r.rn));
  const cards = indCards(rs);
  const hs = cards.flatMap(holeRows);
  const made = ev.filter((e) => e.mc === 'Y').length, cutN = ev.filter((e) => e.mc === 'Y' || e.mc === 'N').length;
  const fin = ev.filter((e) => e.pn).sort((a, b) => a.pn - b.pn)[0];
  const low = lowOf(rs.filter((r) => r.sc), (a, b) => a.sc - b.sc || (a.tp ?? 0) - (b.tp ?? 0));
  const ms = D.matches.filter((m) => ids.has(m.event_id));
  return {
    ev, n: ev.length, wins: ev.filter((e) => e.win).length, top10: ev.filter((e) => e.pn && e.pn <= 10).length,
    cut: cutN ? made / cutN : null, cutTxt: cutN ? `${made}/${cutN}` : '—',
    avg: rs.length ? d3.mean(rs, (r) => r.sc) : null, tpAvg: rs.filter((r) => r.tp != null).length ? d3.mean(rs.filter((r) => r.tp != null), (r) => r.tp) : null,
    rounds: rs.length + shortIn(ids), under: rs.filter((r) => r.tp < 0).length,
    bpr: cards.length ? hs.filter((h) => h.d < 0).length / cards.length : null,
    fin, low, lowE: low && byId.get(low.id),
    usd: d3.sum(ev, (e) => e.usd || 0), eur: d3.sum(ev, (e) => e.eur || 0),
    mW: ms.filter((m) => m.outcome === 'W').length, mL: ms.filter((m) => m.outcome === 'L').length, mH: ms.filter((m) => m.outcome === 'H').length,
  };
}
function renderSeason() {
  const base = D.events.filter((e) => eraIn(e.era) && qMatch(e) && advEv(e));
  const years = [...new Set(base.map((e) => e.d.slice(0, 4)))].sort().reverse();
  const sel = $('#season-year');
  if (!years.length) { sel.innerHTML = ''; $('#season-card').innerHTML = '<div class="empty">No events in this filter.</div>'; renderRecap(null); return; }
  if (F.year !== 'All' && years.includes(F.year)) seasonSel = F.year;
  if (!years.includes(seasonSel)) seasonSel = years[0];
  sel.innerHTML = years.map((y) => `<option${y === seasonSel ? ' selected' : ''}>${y}</option>`).join('');
  renderRecap(seasonSel);
  const s = seasonStats(seasonSel);
  const prevY = years[years.indexOf(seasonSel) + 1];
  const p = prevY ? seasonStats(prevY) : null;
  const delta = (a, b, lowerBetter, dp = 0, unit = '') => {
    if (a == null || b == null || !p) return '';
    const d = a - b; if (Math.abs(d) < (dp ? 0.005 : 0.5)) return `<span class="dl eq">= ${prevY}</span>`;
    const good = lowerBetter ? d < 0 : d > 0;
    return `<span class="dl ${good ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(dp)}${unit} vs ${prevY}</span>`;
  };
  const eras = d3.rollups(s.ev, (v) => v.length, (e) => e.era).map(([k, v]) => `<span><i style="background:${col(k)}"></i>${esc(k)} ${v}</span>`).join('');
  const money = [s.usd ? `$${fmtN(Math.round(s.usd))}` : '', s.eur ? `€${fmtN(Math.round(s.eur))}` : ''].filter(Boolean).join(' + ');
  const cells = [
    ['Events', s.n, delta(s.n, p && p.n, false)],
    ['Titles', s.wins, delta(s.wins, p && p.wins, false)],
    ['Top 10s', s.top10, delta(s.top10, p && p.top10, false)],
    ['Cuts made', s.cutTxt, s.cut != null && p && p.cut != null ? delta(100 * s.cut, 100 * p.cut, false, 0, ' pts') : ''],
    ['Stroke average', s.avg ? s.avg.toFixed(2) : '—', delta(s.avg, p && p.avg, true, 2)],
    ['Avg to par', s.tpAvg != null ? `<span class="${uCls(s.tpAvg)}">${signed(s.tpAvg)}</span>` : '—', delta(s.tpAvg, p && p.tpAvg, true, 2)],
    ['Under-par rounds', s.rounds ? `${s.under}/${s.rounds}` : '—', ''],
    ['Birdies per round', s.bpr != null ? s.bpr.toFixed(2) : '—', delta(s.bpr, p && p.bpr, false, 2)],
    ['Best finish', s.fin ? esc(s.fin.pos) : '—', s.fin ? `<span class="dl">${esc(s.fin.ev.slice(0, 34))}</span>` : ''],
    ['Low round', s.low ? `<span class="${uCls(s.low.tp)}">${s.low.sc}</span>` : '—', s.low ? `<span class="dl">${esc(s.lowE.ev.slice(0, 34))}, R${s.low.rn}</span>` : ''],
    ['Match record', s.mW + s.mL + s.mH ? `${s.mW}-${s.mL}-${s.mH}` : '—', ''],
    ['Official money', money ? `<span class="sm">${money.replace(' + ', '<br>')}</span>` : '—', money ? '<span class="dl">pro events only</span>' : ''],
  ];
  $('#season-card').innerHTML = `<div class="rc-head"><div><span class="yr">${esc(seasonSel)}</span><span class="legend inl">${eras}</span></div>${p ? `<span class="hint">Arrows compare with ${prevY}; red is better.</span>` : ''}</div>
    <div class="rc">${cells.map(([k, v, d]) => `<div><span class="k">${k}</span><b>${v}</b>${d}</div>`).join('')}</div>`;
}

/* ---------- calendar heatmap ---------- */
function renderCalendar() {
  const base = D.events.filter((e) => eraIn(e.era) && qMatch(e) && advEv(e));
  const years = [...new Set(base.map((e) => e.d.slice(0, 4)))].sort();
  const cnt = d3.rollup(base, (v) => ({ n: v.length, w: v.filter((e) => e.win).length, ap: v.every((e) => e.dp === 'year') }), (e) => e.d.slice(0, 4), (e) => +e.d.slice(5, 7));
  const max = d3.max([...cnt.values()].flatMap((m) => [...m.values()].map((x) => x.n))) || 1;
  const fill = d3.scaleLinear().domain([1, max]).range([0.18, 1]);
  let h = `<table class="cal"><thead><tr><th></th>${MONTHS.map((m) => `<th>${m.slice(0, 3)}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>`;
  years.forEach((y) => {
    const row = cnt.get(y) || new Map();
    h += `<tr><th scope="row" class="${F.year === y ? 'on' : ''}">${y}</th>` + MONTHS.map((_, i) => {
      const c = row.get(i + 1);
      const on = F.year === y && +F.month === i + 1;
      return `<td><button type="button" data-y="${y}" data-m="${i + 1}" class="${c ? 'has' : ''} ${c && c.w ? 'win' : ''} ${on ? 'on' : ''} ${c && c.ap ? 'ap' : ''}" ${c ? '' : 'disabled'} style="${c ? `--a:${fill(c.n)};color:${fill(c.n) > 0.45 ? '#fff' : 'var(--ink)'}` : ''}" aria-label="${MONTHS[i]} ${y}: ${c ? c.n + ' events' : 'no events'}${c && c.w ? ', ' + c.w + ' won' : ''}">${c ? c.n : ''}</button></td>`;
    }).join('') + `<td class="n">${d3.sum([...row.values()], (x) => x.n)}</td></tr>`;
  });
  $('#cal').innerHTML = h + '</tbody></table>';
}

/* ---------- stats profile radar + strokes gained ---------- */
function profileOf(rs, rows = holeRows) {
  const cards = indCards(rs);
  const hs = cards.flatMap(rows);
  if (!hs.length) return null;
  const by = (p) => hs.filter((h) => h.par === p);
  let bb = 0, bbN = 0;
  cards.forEach((r) => { const x = holeRows(r), kept = rows === holeRows ? null : new Set(rows(r).map((h) => h.h)); for (let i = 0; i < 17; i++) if (x[i].d > 0 && (!kept || kept.has(x[i + 1].h))) { bbN++; if (x[i + 1].d < 0) bb++; } });
  const close = hs.filter((h) => h.h >= 16);
  return {
    n: hs.length, rounds: cards.length,
    birdie: hs.filter((h) => h.d < 0).length / hs.length,
    avoid: 1 - hs.filter((h) => h.d > 0).length / hs.length,
    p3: d3.mean(by(3), (h) => h.d), p4: d3.mean(by(4), (h) => h.d), p5: d3.mean(by(5), (h) => h.d),
    bounce: bbN ? bb / bbN : null, close: close.length ? d3.mean(close, (h) => h.d) : null,
  };
}
const AXES = [
  { k: 'birdie', l: 'Birdie rate', dom: [0.05, 0.3], f: (v) => `${(100 * v).toFixed(1)}%` },
  { k: 'avoid', l: 'Bogey avoidance', dom: [0.6, 0.92], f: (v) => `${(100 * v).toFixed(1)}%` },
  { k: 'p3', l: 'Par 3s', dom: [0.6, -0.1], f: (v) => signed(v) },
  { k: 'p4', l: 'Par 4s', dom: [0.6, -0.1], f: (v) => signed(v) },
  { k: 'p5', l: 'Par 5s', dom: [0.5, -0.5], f: (v) => signed(v) },
  { k: 'bounce', l: 'Bounce-back', dom: [0.05, 0.35], f: (v) => `${(100 * v).toFixed(1)}%` },
  { k: 'close', l: 'Holes 16–18', dom: [0.6, -0.2], f: (v) => signed(v) },
];
function renderProfile() {
  const mine = profileOf(cur.rs, keptRows), all = profileOf(D.rounds);
  const fig = $('#radar');
  const pg=curView==='practice';
  const note=$('#profile > .note');
  if(!note.dataset.original)note.dataset.original=note.textContent;
  note.textContent=pg?'The radar compares this filter with all scorecards in the selected source. Missing stats are excluded.':note.dataset.original;
  $('#radar-tab').replaceChildren();
  if (!mine) { fig.innerHTML = '<div class="empty">No scorecards in this filter.</div>'; } else {
    const W = 460, R = 150, cx = W / 2, cy = 200, n = AXES.length;
    const ang = (i) => -Math.PI / 2 + (2 * Math.PI * i) / n;
    const nv = (a, v) => Math.max(0, Math.min(1, (v - a.dom[0]) / (a.dom[1] - a.dom[0])));
    const pts = (p) => AXES.map((a, i) => { const r = 0.08 * R + 0.92 * R * (p[a.k]==null?0:nv(a, p[a.k])); return [cx + r * Math.cos(ang(i)), cy + r * Math.sin(ang(i))]; });
    const poly = (p) => pts(p).map((q) => q.map((x) => x.toFixed(1)).join(',')).join(' ');
    let svg = `<svg viewBox="-80 10 ${W + 160} 385" role="img" aria-label="Stats profile radar">`;
    [0.25, 0.5, 0.75, 1].forEach((t) => { svg += `<polygon class="rg" points="${AXES.map((_, i) => [cx + t * R * Math.cos(ang(i)), cy + t * R * Math.sin(ang(i))].join(',')).join(' ')}"/>`; });
    AXES.forEach((a, i) => {
      const x = cx + (R + 14) * Math.cos(ang(i)), y = cy + (R + 14) * Math.sin(ang(i));
      const anc = Math.abs(Math.cos(ang(i))) < 0.2 ? 'middle' : Math.cos(ang(i)) > 0 ? 'start' : 'end';
      svg += `<line class="rg" x1="${cx}" y1="${cy}" x2="${cx + R * Math.cos(ang(i))}" y2="${cy + R * Math.sin(ang(i))}"/><text class="lab" x="${x}" y="${y}" text-anchor="${anc}" dy="${Math.sin(ang(i)) > 0.3 ? 10 : Math.sin(ang(i)) < -0.3 ? -2 : 4}">${a.l}</text>`;
    });
    svg += `<polygon class="rc-all" points="${poly(all)}"/><polygon class="rc-me" points="${poly(mine)}"/>`;
    pts(mine).forEach(([x, y]) => { svg += `<circle class="rc-dot" cx="${x}" cy="${y}" r="3.5"/>`; });
    fig.innerHTML = svg + '</svg>';
    $('#radar-tab').innerHTML = `<table class="mini-t"><thead><tr><th>Measure</th><th class="n">This filter</th><th class="n">${pg?"All selected":"Career"}</th></tr></thead><tbody>${AXES.map((a) => `<tr><td>${a.l}</td><td class="n"><b>${mine[a.k] == null ? '—' : a.f(mine[a.k])}</b></td><td class="n">${all[a.k] == null ? '—' : a.f(all[a.k])}</td></tr>`).join('')}</tbody></table><p class="hint">${fmtN(mine.n)} holes from ${mine.rounds} scorecard rounds in this filter. Outer edge is better on every spoke. Par-type and closing rows are strokes to par per hole; bounce-back is a birdie or better straight after a bogey or worse.</p>`;
  }
  // strokes gained and ball-striking (LET-measured rounds)
  let sgR = cur.rs.filter((r) => r.sg_total != null), scope = 'in this filter';
  let stR = cur.rs.filter((r) => r.putts != null);
  if (!pg && !stR.length) { stR = D.rounds.filter((r) => r.putts != null); sgR = D.rounds.filter((r) => r.sg_total != null); scope = 'career (none in this filter)'; }
  const sgK = [['sg_ott', 'Off the tee'], ['sg_app', 'Approach'], ['sg_arg', 'Around the green'], ['sg_putt', 'Putting'], ['sg_total', 'Total']];
  const sgv = sgK.map(([k, l]) => ({ l, v: sgR.length ? d3.mean(sgR, (r) => r[k]) : null }));
  const lim = Math.max(0.5, d3.max(sgv, (d) => Math.abs(d.v || 0))) * 1.1;
  const evs = [...new Set(sgR.map((r) => byId.get(r.id).ev))];
  $('#sg').innerHTML = (sgR.length ? sgv.map((d) => {
    const w = (Math.abs(d.v) / lim) * 50;
    return `<div class="bar"><span class="lbl">${d.l}</span><span class="trk"><span class="mid"></span><span class="fil" style="left:${d.v < 0 ? 50 - w : 50}%;width:${w}%;background:${d.v > 0 ? 'var(--under)' : 'var(--ink)'}"></span></span><span class="num"><b class="${d.v > 0 ? 'u' : ''}">${signed(d.v)}</b></span></div>`;
  }).join('') + `<p class="hint">Strokes gained per round against the LET field, ${sgR.length} rounds ${scope}: ${esc(evs.join(', '))}. Right of centre is better than the field.</p>` : '<div class="empty">No strokes-gained rounds.</div>') +
    `<div class="ministats"><div><span class="k">Putts / round</span>${stR.length?`<b>${d3.mean(stR, (r) => r.putts).toFixed(1)}</b>`:'<b>—</b>'}</div><div><span class="k">Greens in reg.</span><b>${pct(d3.sum(pg?cur.rs:stR, (r) => r.gir), 18 * (pg?cur.rs:stR).filter((r) => r.gir != null).length)}</b></div><div><span class="k">Fairways</span><b>${pct(d3.sum(pg?cur.rs:stR, (r) => r.fairways || 0), d3.sum(pg?cur.rs:stR, (r) => r.fairways==null?0:r.fairways_possible || 0))}</b></div></div>
    <p class="hint">${pg?'Each stat uses only rounds where it was recorded. Strokes gained requires measured field data.':stR.length+' rounds with putts, greens and fairways (LET cards, including the co-sanctioned Scottish and British Opens). LPGA-only, college and amateur feeds publish hole scores but not these.'}</p>`;
}

/* ---------- pressure ---------- */
function renderPressure() {
  const evs = cur.ev.filter((e) => e.mc !== 'N' && e.r.length >= 3);
  const fin = [], early = [];
  evs.forEach((e) => {
    const rs = (roundsBy.get(e.id) || []).filter((r) => indiv(r) && r.tp != null).sort((a, b) => a.rn - b.rn);
    if (rs.length < 3) return;
    fin.push(...rs.slice(-1).filter((r) => rdOk(r.id, r.rn))); early.push(...rs.slice(0, -1).filter((r) => rdOk(r.id, r.rn)));
  });
  const fc = indCards(fin), ec = indCards(early);
  const nine = (cs, a, b) => { const x = cs.flatMap(keptRows).filter((h) => h.h >= a && h.h <= b); return x.length ? d3.mean(x, (h) => h.d) : null; };
  const allH = indCards(cur.rs).flatMap(keptRows);
  const c3 = allH.filter((h) => h.h >= 16), rest = allH.filter((h) => h.h < 16);
  const xh = cur.ms.filter((m) => /19|2[0-9]|hole/i.test(m.result));
  const finals = cur.ms.filter((m) => /^final$/i.test(m.match_round.trim()) || /\bfinal\b/i.test(m.match_round) && !/semi|quarter/i.test(m.match_round));
  const rec = (ms) => ms.length ? `${ms.filter((m) => m.outcome === 'W').length}-${ms.filter((m) => m.outcome === 'L').length}-${ms.filter((m) => m.outcome === 'H').length}` : '—';
  const wins54 = cur.ev.filter((e) => e.win && e.r.length >= 3);
  const rows = [
    ['Final round vs earlier rounds', fin.length ? `<span class="${uCls(d3.mean(fin, (r) => r.tp))}">${signed(d3.mean(fin, (r) => r.tp))}</span> vs ${signed(d3.mean(early, (r) => r.tp))}` : '—', `to par per round, ${fin.length} stroke-play events of 3+ rounds where she played the last round`],
    ['Final-round back nine', fc.length ? `${signed(nine(fc, 10, 18))} vs ${signed(nine(ec, 10, 18))}` : '—', 'to par per hole, final round vs earlier rounds (scorecards)'],
    ['Holes 16–18', c3.length ? `${signed(d3.mean(c3, (h) => h.d))} vs ${signed(d3.mean(rest, (h) => h.d))}` : '—', 'to par per hole, closing three vs holes 1–15'],
    ['Under par in the final round', fin.length ? `${fin.filter((r) => r.tp < 0).length}/${fin.length}` : '—', 'events where she broke par on the last day'],
    ['Winning final rounds', wins54.length ? wins54.map((e) => { const rs = (roundsBy.get(e.id) || []).filter(indiv).sort((a, b) => a.rn - b.rn); const l = rs[rs.length - 1]; return l ? `${l.sc}` : ''; }).filter(Boolean).join(', ') : '—', `last-round scores in her ${wins54.length} stroke-play titles of 3+ rounds`],
    ['Extra-hole matches', rec(xh), 'won-lost-halved in matches past the 18th'],
    ['Match-play finals', rec(finals), 'won-lost-halved in championship finals'],
  ];
  $('#pressure').innerHTML = `<table class="mini-t"><tbody>${rows.map(([k, v, s]) => `<tr><td><b class="pk">${k}</b><div class="sub">${s}</div></td><td class="n big">${v}</td></tr>`).join('')}</tbody></table>`;
}

/* ---------- birdie streaks ---------- */
function renderStreaks() {
  const cards = indCards(cur.rs);
  if (!cards.length) { $('#streaks').innerHTML = '<div class="empty">No scorecards in this filter.</div>'; return; }
  const runs = [];
  cards.forEach((r) => {
    const x = holeRows(r); let s = 0, st = 0;
    for (let i = 0; i <= 18; i++) {
      if (i < 18 && x[i].d < 0) { if (!s) st = i + 1; s++; } else { if (s >= 2) runs.push({ r, n: s, a: st, b: st + s - 1 }); s = 0; }
    }
  });
  runs.sort((a, b) => b.n - a.n || byId.get(b.r.id).d.localeCompare(byId.get(a.r.id).d));
  // bogey-free stretches across consecutive rounds of an event
  let best = { n: 0 };
  d3.group(cards, (r) => r.id).forEach((rs, id) => {
    let n = 0, from = null;
    rs.sort((a, b) => a.rn - b.rn).forEach((r) => holeRows(r).forEach((h) => {
      if (h.d <= 0) { if (!n) from = `R${r.rn} #${h.h}`; n++; if (n > best.n) best = { n, id, from, to: `R${r.rn} #${h.h}` }; } else n = 0;
    }));
  });
  const mostB = cards.map((r) => ({ r, b: holeRows(r).filter((h) => h.d < 0).length })).sort((a, b) => b.b - a.b)[0];
  const bf = cards.filter((r) => holeRows(r).every((h) => h.d <= 0));
  let bb = 0, bbN = 0;
  cards.forEach((r) => { const x = holeRows(r); for (let i = 0; i < 17; i++) if (x[i].d > 0) { bbN++; if (x[i + 1].d < 0) bb++; } });
  const e = (id) => byId.get(id);
  $('#streaks').innerHTML = `<div class="ministats">
      <div><span class="k">Longest birdie run</span><b>${runs.length ? runs[0].n : '1'}</b><span class="s">${runs.length ? esc(e(runs[0].r.id).ev.slice(0, 30)) + ` R${runs[0].r.rn}` : 'no back-to-back birdies'}</span></div>
      <div><span class="k">Longest bogey-free</span><b>${best.n}</b><span class="s">holes · ${best.id ? esc(e(best.id).ev.slice(0, 30)) : ''}</span></div>
      <div><span class="k">Most birdies, one round</span><b>${mostB.b}</b><span class="s">${esc(e(mostB.r.id).ev.slice(0, 30))} R${mostB.r.rn}</span></div>
      <div><span class="k">Bounce-back</span><b>${pct(bb, bbN)}</b><span class="s">birdie after a bogey+</span></div>
      <div><span class="k">Bogey-free rounds</span><b>${bf.length}</b><span class="s">of ${cards.length} scorecards</span></div>
    </div>
    <table class="mini-t"><thead><tr><th>Birdie runs</th><th>Event</th><th class="n">Holes</th></tr></thead><tbody>${runs.slice(0, 6).map((x) => `<tr><td><b class="u">${x.n} in a row</b></td><td>${evLink(e(x.r.id))} <span class="sub">${e(x.r.id).d.slice(0, 4)} · R${x.r.rn}</span></td><td class="n">${x.a}–${x.b}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">No back-to-back birdies in this filter.</td></tr>'}</tbody></table>`;
}

/* ---------- momentum (selected scorecard event) ---------- */
function renderMomentum() {
  const box = $('#momentum');
  if (!scSel) { box.innerHTML = ''; return; }
  const rs = (roundsBy.get(scSel) || []).filter((r) => r.s).sort((a, b) => a.rn - b.rn);
  const pts = []; let c = 0;
  rs.forEach((r, ri) => holeRows(r).forEach((h) => { c += h.d; pts.push({ i: pts.length, ri, rn: r.rn, h: h.h, d: h.d, c }); }));
  const W = 1000, H = 230, m = { l: 40, r: 14, t: 16, b: 26 };
  const x = d3.scaleLinear().domain([0, pts.length]).range([m.l, W - m.r]);
  const ext = d3.extent([0, ...pts.map((p) => p.c)]);
  const y = d3.scaleLinear().domain([Math.max(ext[1], 2) + 0.5, Math.min(ext[0], -2) - 0.5]).range([m.t, H - m.b]).nice();
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Running score to par through the event">`;
  y.ticks(6).forEach((t) => { svg += `<line class="gl" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/><text x="${m.l - 6}" y="${y(t) + 4}" text-anchor="end">${t === 0 ? 'E' : t > 0 ? '+' + t : '−' + -t}</text>`; });
  svg += `<line class="zero" x1="${m.l}" x2="${W - m.r}" y1="${y(0)}" y2="${y(0)}"/>`;
  rs.forEach((r, ri) => { const x0 = x(ri * 18); svg += `${ri ? `<line class="rsep" x1="${x0}" x2="${x0}" y1="${m.t}" y2="${H - m.b}"/>` : ''}<text class="lab" x="${x0 + 6}" y="${H - 8}">Round ${r.rn}</text>`; });
  const line = d3.line().x((p) => x(p.i + 1)).y((p) => y(p.c)).curve(d3.curveStepAfter);
  svg += `<path class="mline" d="${line([{ i: -1, c: 0 }, ...pts])}"/>`;
  pts.filter((p) => p.d !== 0).forEach((p) => { svg += `<circle class="${p.d < 0 ? 'mb' : 'mo'}" cx="${x(p.i + 1)}" cy="${y(p.c)}" r="${p.d <= -2 || p.d >= 2 ? 5 : 3.5}"><title>R${p.rn} hole ${p.h}: ${p.d < 0 ? (p.d <= -2 ? 'eagle or better' : 'birdie') : p.d === 1 ? 'bogey' : 'double bogey or worse'} · ${p.c === 0 ? 'E' : tp(p.c)} for the event</title></circle>`; });
  box.innerHTML = svg + '</svg>';
}

/* ---------- course history ---------- */
let courseSel = null;
function renderCourses() {
  const g = d3.groups(cur.ev.filter((e) => e.course), (e) => e.course).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const sel = $('#course-sel');
  if (!g.length) { $('#cmap-out')?.replaceChildren(); sel.innerHTML = ''; $('#course-card').innerHTML = '<div class="empty">No courses in this filter.</div>'; return; }
  if (!g.some(([c]) => c === courseSel)) {
    // start on the course she has the most hole-by-hole scores at (the most events breaks ties)
    const ids = new Set(cur.ev.map((e) => e.id)), byC = d3.rollup(curHoles(), (v) => v.length, (h) => h.e.course);
    courseSel = g.slice().sort((a, b) => (byC.get(b[0]) || 0) - (byC.get(a[0]) || 0) || b[1].length - a[1].length)[0][0];
  }
  sel.innerHTML = g.map(([c, es]) => `<option value="${esc(c)}"${c === courseSel ? ' selected' : ''}>${esc(c)} (${es.length})</option>`).join('');
  const es = g.find(([c]) => c === courseSel)[1].slice().sort((a, b) => b.d.localeCompare(a.d));
  const rs = es.flatMap((e) => (roundsBy.get(e.id) || []).filter((r) => indiv(r) && rdOk(r.id, r.rn)));
  const low = rs.slice().sort((a, b) => a.sc - b.sc)[0];
  const cards = indCards(rs);
  const hs = cards.flatMap(keptRows);
  const holeAvg = hs.length ? d3.range(1, 19).map((h) => { const x = hs.filter((k) => k.h === h); return { h, par: x[0] && x[0].par, v: x.length ? d3.mean(x, (k) => k.d) : null }; }).filter((h) => h.v != null) : [];
  const repeat = g.filter(([, v]) => v.length > 1).length;
  $('#course-card').innerHTML = `${grassLine(courseSel)}<div class="ministats">
      <div><span class="k">Visits</span><b>${es.length}</b><span class="s">${esc(es[es.length - 1].d.slice(0, 4))}${es.length > 1 ? '–' + esc(es[0].d.slice(0, 4)) : ''}</span></div>
      <div><span class="k">Rounds</span><b>${rs.length}</b><span class="s">${cards.length} with scorecards</span></div>
      <div><span class="k">Stroke average</span><b>${rs.length ? d3.mean(rs, (r) => r.sc).toFixed(2) : '—'}</b><span class="s">${rs.filter((r) => r.tp != null).length ? signed(d3.mean(rs.filter((r) => r.tp != null), (r) => r.tp)) + ' to par' : ''}</span></div>
      <div><span class="k">Low round</span><b class="${low ? uCls(low.tp) : ''}">${low ? low.sc : '—'}</b><span class="s">${low ? esc(byId.get(low.id).d.slice(0, 4)) + ' R' + low.rn : ''}</span></div>
      <div><span class="k">Best finish</span><b>${esc((es.filter((e) => e.pn).sort((a, b) => a.pn - b.pn)[0] || es[0]).pos || '—')}</b><span class="s">${esc(es[0].loc || '')}</span></div>
    </div>
    ${holeAvg.length ? `<div class="holestrip" aria-label="Average to par on each hole">${holeAvg.map((h) => `<span class="${h.v < 0 ? 'u' : h.v > 0.3 ? 'o' : ''}" title="Hole ${h.h}, par ${h.par}: ${signed(h.v)}"><i>${h.h}</i>${signed(h.v, 1)}</span>`).join('')}</div><p class="hint">Average to par on each hole across her ${cards.length} scorecard rounds here.</p>` : ''}
    <table class="mini-t"><thead><tr><th>Date</th><th>Event</th><th class="n">Finish</th><th class="n">Rounds</th><th class="n">To par</th></tr></thead><tbody>${es.map((e) => `<tr><td>${esc(fD(pD(e.d)))}</td><td>${evLink(e)}</td><td class="n"><b class="${e.win ? 'u' : ''}">${esc(e.pos || '')}</b></td><td class="n">${esc(e.r.join('-'))}</td><td class="n"><span class="${uCls(e.tp)}">${tp(e.tp)}</span></td></tr>`).join('')}</tbody></table>
    <p class="hint">${repeat} course${repeat === 1 ? '' : 's'} in this filter she has played more than once. Venue names come from each event's source, so the same club can appear under two spellings.</p>`;
  renderCourseMap();
}

/* ---------- head to head ---------- */
let h2hQ = '';
function renderH2H() {
  const all = D.matches.filter((m) => m.opponent);
  const norm = (s) => s.replace(/\s*\(.*\)$/, '').trim();
  $('#h2h-names').innerHTML = [...new Set(all.map((m) => norm(m.opponent)))].sort().map((n) => `<option value="${esc(n)}"></option>`).join('');
  const q = h2hQ.toLowerCase();
  const g = d3.groups(cur.ms.filter((m) => m.opponent && (!q || `${m.opponent} ${m.opponent_team}`.toLowerCase().includes(q))), (m) => norm(m.opponent))
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const rec = (ms) => `${ms.filter((m) => m.outcome === 'W').length}-${ms.filter((m) => m.outcome === 'L').length}-${ms.filter((m) => m.outcome === 'H').length}`;
  $('#h2h-out').innerHTML = g.length ? `<table class="mini-t stack"><thead><tr><th>Opponent</th><th class="n">W-L-H</th><th>Matches</th></tr></thead><tbody>${g.map(([o, ms]) => `<tr><td><b>${esc(o)}</b><div class="sub">${esc([...new Set(ms.map((m) => m.opponent_team).filter(Boolean))].join(', '))}</div></td><td class="n big">${rec(ms)}</td><td>${ms.sort((a, b) => a.date.localeCompare(b.date)).map((m) => `<div class="sub"><b class="${m.outcome === 'W' ? 'u' : ''}">${m.outcome === 'W' ? 'Won' : m.outcome === 'L' ? 'Lost' : m.outcome === 'H' ? 'Halved' : 'Unfinished'}</b> ${m.result === 'margin n/a' ? '' : esc(m.result)} · ${esc(m.event)} ${esc(m.date.slice(0, 4))}, ${esc(m.match_round)}</div>`).join('')}</td></tr>`).join('')}</tbody></table>`
    : `<div class="empty">${q ? 'No match against that name in this filter.' : 'No matches in this filter.'}</div>`;
  if (g.length) limitRows($('#h2h-out table'), 'h2h', 12);
  $('#h2h-out').insertAdjacentHTML('afterbegin', '<h3>Match play</h3>');
  $('#h2h-out').insertAdjacentHTML('beforeend', strokeH2H(h2hQ));
  const sn = (FD.h2h || []).map(([n]) => n);
  if (sn.length) $('#h2h-names').insertAdjacentHTML('beforeend', [...new Set(sn)].sort().map((n) => `<option value="${esc(n)}"></option>`).join(''));
}

/* ---------- earnings ladder ---------- */
function renderMoney() {
  const ev = cur.ev.filter((e) => e.status === 'Professional' && (e.usd != null || e.eur != null)).sort((a, b) => a.d.localeCompare(b.d));
  const box = $('#money');
  if (!ev.length) { box.innerHTML = '<div class="empty">No professional events in this filter.</div>'; return; }
  let ru = 0, re = 0;
  const rows = ev.map((e) => { ru += e.usd || 0; re += e.eur || 0; return { e, ru, re }; });
  const mx = { usd: d3.max(ev, (e) => e.usd || 0) || 1, eur: d3.max(ev, (e) => e.eur || 0) || 1 };
  const amt = (e) => (e.eur ? `€${fmtN(Math.round(e.eur))}` : e.usd ? `$${fmtN(Math.round(e.usd))}` : '—');
  box.innerHTML = `<div class="ministats"><div><span class="k">LPGA &amp; majors</span><b>$${fmtN(Math.round(ru))}</b><span class="s">${ev.filter((e) => e.usd).length} paid starts</span></div><div><span class="k">Ladies European Tour</span><b>€${fmtN(Math.round(re))}</b><span class="s">${ev.filter((e) => e.eur).length} paid starts</span></div><div><span class="k">Missed cuts</span><b>${ev.filter((e) => !e.usd && !e.eur).length}</b><span class="s">no cheque</span></div></div>
    <div class="ladder">${rows.slice().reverse().map(({ e, ru: u, re: r }) => {
      const cur_ = e.eur ? 'eur' : 'usd', v = e.eur || e.usd || 0;
      return `<div class="rung"><span class="d">${esc(fMY(pD(e.d)))}</span><span class="t">${evLink(e)} <b class="${e.win ? 'u' : ''}">${esc(e.pos)}</b></span><span class="trk"><span class="fil ${cur_}" style="width:${(100 * v) / mx[cur_]}%"></span></span><span class="num">${amt(e)}</span><span class="cum">${cur_ === 'eur' ? `€${fmtN(Math.round(r))}` : `$${fmtN(Math.round(u))}`}</span></div>`;
    }).join('')}</div>
    <p class="hint">Official prize money per start, newest first; the right column is the running total in that tour's currency. Bars are scaled within each currency (red euros, ink dollars). Co-sanctioned LET/LPGA events count once, in dollars.</p>`;
}

/* ---------- milestone watch: her next career marks, firsts on each tour, and the marks she passed most recently ---------- */
function renderMilestones() {
  const box = $('#ms-out'); if (!box) return;
  const L_ = (en, es) => (LANG === 'es' ? es : en), loc = LANG === 'es' ? 'es-ES' : 'en-US';
  const my = (d) => new Intl.DateTimeFormat(loc, { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(pD(d));
  const on = filtOn(), evs = (on ? cur.ev : D.events).filter((e) => e.d).slice().sort((a, b) => a.d.localeCompare(b.d));   // with a filter on, the marks count only what it keeps
  const pro = evs.filter((e) => e.status === 'Professional');
  const madeCut = (e) => e.mc === 'Y' || (e.pn != null && e.mc !== 'N');
  const ids = new Set(evs.map((e) => e.id));
  const digits = (v) => (Array.isArray(v) ? v : String(v || '').includes(',') ? String(v).split(',') : String(v || '').split('')).map(Number);
  const per = new Map();
  (on ? cur.rs : D.rounds).forEach((r) => {
    if (r.team || r.sc == null || !ids.has(r.id)) return;
    const o = per.get(r.id) || { n: 0, s60: 0, bir: 0 }; o.n++; if (r.sc < 70) o.s60++;
    if (r.s && r.p) { const s = digits(r.s), p = digits(r.p); s.forEach((x, i) => { if (x && p[i] && x === p[i] - 1) o.bir++; }); }
    per.set(r.id, o);
  });
  if (!rdFiltered()) (D.short || []).forEach((r) => { const o = per.get(r.id) || { n: 0, s60: 0, bir: 0 }; o.n++; per.set(r.id, o); });
  const P = (e, k) => (per.get(e.id) || {})[k] || 0;
  const money = (v) => `$${fmtN(Math.round(v))}`;
  const defs = [
    { en: 'Pro starts', es: 'Torneos como profesional', seq: pro, inc: () => 1, lad: [10, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500] },
    { en: 'Pro rounds', es: 'Vueltas como profesional', seq: pro, inc: (e) => P(e, 'n'), lad: [25, 50, 100, 150, 200, 300, 400, 500, 750, 1000] },
    { en: 'Pro cuts made', es: 'Cortes superados como profesional', seq: pro, inc: (e) => (madeCut(e) ? 1 : 0), lad: [5, 10, 25, 50, 75, 100, 150, 200] },
    { en: 'Pro top-10 finishes', es: 'Top 10 como profesional', en1: 'first pro top-10 finish', es1: 'primer top 10 como profesional', seq: pro, inc: (e) => (e.pn != null && e.pn <= 10 ? 1 : 0), lad: [1, 3, 5, 10, 25, 50, 100] },
    { en: 'Pro wins', es: 'Victorias como profesional', en1: 'first pro win', es1: 'primera victoria como profesional', seq: pro, inc: (e) => (e.win ? 1 : 0), lad: [1, 2, 3, 5, 10, 15, 20] },
    { en: 'Pro rounds in the 60s', es: 'Vueltas por debajo de 70 como profesional', en1: 'first pro round in the 60s', es1: 'primera vuelta por debajo de 70 como profesional', seq: pro, inc: (e) => P(e, 's60'), lad: [1, 5, 10, 25, 50, 100, 200] },
    { en: 'Pro birdies', es: 'Birdies como profesional', seq: pro, inc: (e) => P(e, 'bir'), lad: [50, 100, 250, 500, 750, 1000, 1500, 2000, 3000, 5000], skip0: true },
    { en: 'Prize money in dollars', es: 'Premios en dólares', seq: pro, inc: (e) => e.usd || 0, lad: [10e3, 25e3, 50e3, 100e3, 250e3, 500e3, 1e6, 2e6, 3e6, 5e6, 10e6], fmt: money, skip0: true },
    { en: 'Wins at every level', es: 'Victorias en todas las etapas', seq: evs, inc: (e) => (e.win ? 1 : 0), lad: [5, 10, 15, 20, 25, 30, 40, 50, 75, 100] },
    { en: 'Rounds at every level', es: 'Vueltas en todas las etapas', seq: evs, inc: (e) => P(e, 'n'), lad: [100, 250, 500, 750, 1000, 1250, 1500, 2000, 2500] },
  ];
  const hits = [], cards = [];
  defs.forEach((d) => {
    if (!d.seq.length) return;
    let v = 0;
    d.seq.forEach((e) => { const a = d.inc(e); if (!a) return; const b = v; v += a; d.lad.forEach((t) => { if (b < t && v >= t) hits.push({ t, e, d }); }); });
    if (d.skip0 && !v) return;
    let next = d.lad.find((t) => t > v);
    if (next == null) { const st = d.lad[d.lad.length - 1] - d.lad[d.lad.length - 2]; next = d.lad[d.lad.length - 1]; while (next <= v) next += st; }
    const prev = [0, ...d.lad].filter((t) => t <= v).pop();
    const K = d.seq === pro ? 12 : 20, last = d.seq.slice(-K), rate = last.length >= 4 ? d3.sum(last, d.inc) / last.length : 0;
    const need = rate > 0 ? Math.ceil((next - v) / rate) : null;
    const f = d.fmt || ((x) => Math.round(x).toLocaleString(loc));
    const pace = d.inc === defs[0].inc ? L_(`${next - v} more ${next - v === 1 ? 'start' : 'starts'}`, `${next - v} ${next - v === 1 ? 'torneo más' : 'torneos más'}`)
      : need == null ? L_(`none in her last ${last.length} ${d.seq === pro ? 'starts' : 'events'}`, `ninguno en sus últimos ${last.length} torneos`)
      : need > 150 ? L_('a long way off at her recent rate', 'lejos a su ritmo reciente')
      : on ? L_(`about ${need} more ${need === 1 ? 'event' : 'events'} like these`, `unos ${need} ${need === 1 ? 'torneo más' : 'torneos más'} como estos`)
      : L_(`about ${need} ${need === 1 ? 'start' : 'starts'} away at her recent rate`, `a unos ${need} ${need === 1 ? 'torneo' : 'torneos'} a su ritmo reciente`);
    cards.push({ html: `<div class="ms${need != null && need <= 3 ? ' soon' : ''}"><span class="k">${esc(L_(d.en, d.es))}</span><b>${esc(f(v))}</b>
      <span class="ms-bar" role="img" aria-label="${esc(L_(`${f(v)} of ${f(next)}`, `${f(v)} de ${f(next)}`))}"><i style="width:${Math.max(2, Math.min(100, (100 * (v - prev)) / (next - prev || 1))).toFixed(1)}%"></i></span>
      <span class="s"><span>${esc(L_('Next', 'Siguiente'))}: ${esc(f(next))}</span> · <span>${esc(f(next - v))} ${esc(L_('to go', 'por llegar'))}</span></span><span class="s">${esc(pace)}</span>${need != null && need <= 3 ? `<span class="ms-tag">${esc(L_('Soon', 'Pronto'))}</span>` : ''}</div>`, order: need ?? 999 });
  });
  // firsts on each tour (professional starts only)
  const is = {
    any: () => true,
    LPGA: (e) => /LPGA/.test(e.tour || '') && e.cat !== 'Q-School' && !/Q-Series|Q-School/i.test(`${e.tour} ${e.ev}`),
    LET: (e) => /LET|Ladies European/.test(e.tour || '') && e.cat !== 'Q-School' && !/Q-School/i.test(`${e.tour} ${e.ev}`),
    Epson: (e) => /Epson/i.test(e.tour || ''),
    WAPT: (e) => /All Pro Tour|WAPT/i.test(e.tour || ''),
    NXXT: (e) => /NXXT/i.test(e.tour || ''),
    Majors: (e) => e.cat === 'Major' || MAJ_RX.test(e.ev || ''),
  };
  const TL = { any: L_('Any tour', 'Cualquier circuito'), LPGA: 'LPGA Tour', LET: 'Ladies European Tour', Epson: 'Epson Tour', WAPT: "ANNIKA Women's All Pro Tour", NXXT: "NXXT Women's Pro Tour", Majors: L_('Majors', 'Grandes') };
  const cols = [[L_('Start', 'Debut'), () => true], [L_('Cut made', 'Corte'), madeCut], ['Top 10', (e) => e.pn != null && e.pn <= 10], [L_('Win', 'Victoria'), (e) => e.win]];
  const rows = Object.keys(is).filter((k) => k === 'any' || k === 'LPGA' || k === 'Majors' || pro.some(is[k]));
  const cell = (e) => (e ? `<td class="ms-ok" title="${esc(e.ev)}"><b>✓</b> ${esc(my(e.d))}<span class="sub">${esc(e.ev.replace(/ pres\. by.*| presented by.*| driven by.*| powered by.*/i, ''))}</span></td>` : '<td class="ms-no">–</td>');
  const r60 = pro.find((e) => P(e, 's60') > 0);
  const firsts = pro.length ? `<h3>${esc(L_('Firsts as a pro', 'Primeras veces como profesional'))}</h3><div class="scroll"><table class="mini-t ms-firsts"><thead><tr><th></th>${cols.map(([l]) => `<th>${esc(l)}</th>`).join('')}</tr></thead><tbody>${rows.map((k) => `<tr><th scope="row">${esc(TL[k])}</th>${cols.map(([, f]) => cell(pro.find((e) => is[k](e) && f(e)))).join('')}</tr>`).join('')}</tbody></table></div>
    ${r60 ? `<p class="hint">${esc(L_('First pro round in the 60s', 'Primera vuelta por debajo de 70 como profesional'))}: <b>${esc(r60.ev)}</b>, ${esc(my(r60.d))}.</p>` : ''}` : '';
  const recent = hits.sort((a, b) => b.e.d.localeCompare(a.e.d)).slice(0, 6);
  const fmtT = (h) => (h.d.fmt || ((x) => x.toLocaleString(loc)))(h.t);
  const recentHtml = recent.length ? `<h3 class="mt">${esc(L_('Recently reached', 'Alcanzados hace poco'))}</h3><div class="scroll"><table class="mini-t ms-recent"><thead><tr><th>${esc(L_('When', 'Cuándo'))}</th><th>${esc(L_('Milestone', 'Hito'))}</th><th>${esc(L_('Event', 'Torneo'))}</th></tr></thead><tbody>${recent.map((h) => `<tr><td>${esc(my(h.e.d))}</td><td>${h.t === 1 && h.d.en1 ? `<b>${esc(L_(h.d.en1, h.d.es1))}</b>` : `<b>${esc(fmtT(h))}</b> <span>${esc(L_(h.d.en, h.d.es).toLowerCase())}</span>`}</td><td>${esc(h.e.ev)}</td></tr>`).join('')}</tbody></table></div>` : '';
  box.innerHTML = `<div class="ms-grid">${cards.sort((a, b) => a.order - b.order).map((c) => c.html).join('')}</div>
    <div class="mt">${firsts}${recentHtml}</div>
    <p class="hint">${esc(L_((on ? 'Counts only what the filters above keep. ' : 'Counts her whole career; with a filter on, it counts only what the filter keeps. ') + '"Recent rate" is her average over her last 12 pro starts (last 20 events for every level). Rounds and birdies count the rounds stored here; prize money counts dollar purses only (euros are in the earnings ladder).', (on ? 'Cuenta solo lo que dejan los filtros de arriba. ' : 'Cuenta toda su carrera; con un filtro activo, solo lo que deja el filtro. ') + 'El "ritmo reciente" es su media en sus últimos 12 torneos como profesional (los últimos 20 en todas las etapas). Las vueltas y los birdies cuentan las vueltas guardadas aquí; los premios solo cuentan bolsas en dólares (los euros están en la escalera de ganancias).'))}</p>`;
}

function renderWidgets() {
  renderNow(); renderSeason(); renderCalendar(); renderProfile(); renderPressure(); renderStreaks(); renderCourses(); renderH2H(); renderMoney(); renderMilestones();
}
function bindWidgets() {
  $('#season-year').addEventListener('change', (e) => { seasonSel = e.target.value; renderSeason(); });
  $('#course-sel').addEventListener('change', (e) => { courseSel = e.target.value; cmHole = null; cmRound = ''; renderCourses(); });
  let t = null;
  $('#h2h-q').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { h2hQ = e.target.value.trim(); renderH2H(); }, 120); });
  $('#cal').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-y]'); if (!b) return;
    const same = F.year === b.dataset.y && F.month === b.dataset.m;
    F.year = same ? 'All' : b.dataset.y; F.month = same ? 'All' : b.dataset.m;
    $('#f-year').value = F.year; $('#f-month').value = F.month; render();
  });
  document.addEventListener('click', (ev) => {
    const a = ev.target.closest('a[data-focus]'); if (!a) return;
    ev.preventDefault(); const e = byId.get(a.dataset.focus); if (!e) return;
    if (!cur.ev.includes(e)) { clearFilters(); setEra('All'); }
    focusEvent(e);
  });
}

/* =====================================================================
   Widgets added 30 Nov 2026 (second pass): field, tour status, live tracker,
   course conditions, weather, shot detail, share card, team & bag, record book.
   ===================================================================== */
const ESPN_ID = '5201213';
const LINKS_RE = /Dundonald|Lytham|Portmarnock|Prince's|Hunstanton|County Down|Hillside|Panmure|Bandon|Conwy|St George|Royal Hague|Tralee|Royal Troon|Carnoustie|St Andrews|Kingsbarns/i;
const wxOf = (id) => (D.weather || {})[id] || null;
const fmtWx = (d) => `${Math.round(d.t)}°C · wind ${Math.round(d.w)} km/h${d.g ? ` (gusts ${Math.round(d.g)})` : ''}${d.r > 0.2 ? ` · ${d.r.toFixed(1)} mm rain` : ''}`;
const sentence = (s) => esc(s);

/* ---------- 1. finish against the field ---------- */
function drawField() {
  const fig = $('#fig-field');
  // missed cuts count too: placed by where she stood after 36 holes
  const ev = cur.ev.map((e) => (!e.pn && e.a36 ? { ...e, pn: e.a36.pos_num, field: e.a36.players, cut36: true } : e)).filter((e) => e.pn && e.field && e.field > 1 && e.pn <= e.field);
  if (!ev.length) { emptyFig(fig, 'No events with a field size in this filter.'); $('#field-sum').innerHTML = ''; return; }
  const W = fig.clientWidth || 900, H = fig.clientHeight || 340, m = { l: 46, r: 14, t: 14, b: 30 };
  const pct = (e) => (100 * (e.field - e.pn)) / (e.field - 1);
  const x = d3.scaleUtc().domain(d3.extent(ev, (e) => pD(e.d))).nice().range([m.l, W - m.r]);
  const y = d3.scaleLinear().domain([0, 100]).range([H - m.b, m.t]);
  const rr = d3.scaleSqrt().domain([0, d3.max(ev, (e) => e.field)]).range([2, 11]);
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Share of the field beaten at each event">`;
  [0, 25, 50, 75, 100].forEach((t) => { svg += `<line class="gl" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/><text x="${m.l - 6}" y="${y(t) + 4}" text-anchor="end">${t}%</text>`; });
  x.ticks(W < 520 ? 4 : 8).forEach((t) => { svg += `<text x="${x(t)}" y="${H - 8}" text-anchor="middle">${t.getUTCFullYear()}</text>`; });
  ev.sort((a, b) => b.field - a.field).forEach((e) => { svg += `<circle class="fdot" data-id="${esc(e.id)}" cx="${x(pD(e.d)).toFixed(1)}" cy="${y(pct(e)).toFixed(1)}" r="${rr(e.field).toFixed(1)}" style="${e.cut36 ? `fill:none;stroke:${col(e.era)};stroke-width:1.6` : `fill:${col(e.era)}`}"><title>${esc(e.ev)} ${e.d.slice(0, 4)}: ${e.cut36 ? `missed the cut by ${e.a36.her - e.a36.cut_line} (${esc(e.a36.pos)} of ${e.field} after 36 holes)` : `${esc(e.pos)} of ${e.field}`} (beat ${Math.round(pct(e))}%)</title></circle>`; });
  fig.innerHTML = svg + '</svg>';
  fig.querySelectorAll('circle[data-id]').forEach((c) => c.addEventListener('click', () => focusEvent(byId.get(c.dataset.id))));
  const by = d3.rollups(ev, (v) => ({ n: v.length, med: d3.median(v, pct), big: v.filter((e) => e.field >= 100).length }), (e) => e.era);
  const noField = cur.ev.filter((e) => e.pn && !e.field).length;
  const nCut = ev.filter((e) => e.cut36).length;
  $('#field-sum').innerHTML = (nCut ? `<p class="hint" style="grid-column:1/-1">Open circles are missed cuts, placed by where she stood after 36 holes (${nCut} in this filter).</p>` : '') + (noField ? `<p class="hint" style="grid-column:1/-1">${noField} events with a finish but no field size are left out.</p>` : '') + by.sort((a, b) => activeEras.indexOf(a[0]) - activeEras.indexOf(b[0])).map(([k, v]) => `<div><span class="k"><i class="dot" style="background:${col(k)}"></i>${esc(k)}</span><b>${Math.round(v.med)}%</b><span class="s">median share beaten · ${v.n} events</span></div>`).join('');
}

/* ---------- 7. tour status & LPGA season stats ---------- */
// One card per season and tour. The current season comes from the entry data (her category, list number, Order of
// of Merit place and the reshuffle tracker, refreshed by the Entry data workflow); finished seasons keep what they ended on.
let statusSel = null;
const fmtDate = (d) => { const x = new Date(`${String(d).slice(0, 10)}T12:00:00`); return isNaN(x) ? String(d || '') : x.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };
let statusYear = 'All';
function renderStatus() {
  const SS = D.status_seasons || {}, st = D.standings || {}, ls = st.lpga_stats;
  const years = Object.keys(SS).filter((y) => Object.keys(SS[y].tours || {}).length).sort().reverse();
  if (!years.length) { $('#status-body').innerHTML = '<div class="empty">No tour status yet.</div>'; return; }
  const TOUR_ORDER = ['LPGA', 'LET', 'Epson', 'LETAS', 'WAPT', 'NXXT', 'USWOQ'];
  if (statusYear !== F.year) { statusYear = F.year; if (SS[F.year]) statusSel = { y: F.year, t: null }; }   // a new year in the filter bar opens that season
  if (!statusSel || !SS[statusSel.y]) statusSel = { y: years[0], t: null };
  const S = SS[statusSel.y], rk = (t) => (S.tours[t].route === 'none' ? 50 : 0) + ((TOUR_ORDER.indexOf(t) + 99) % 99);   // tours where she has no status go last
  const tours = Object.keys(S.tours).sort((a, b) => rk(a) - rk(b));
  if (!statusSel.t || !S.tours[statusSel.t]) statusSel.t = tours[0];
  const T_ = S.tours[statusSel.t], v = T_.viz || null;
  const tname = (t) => ({ LPGA: 'LPGA Tour', LET: 'Ladies European Tour', Epson: 'Epson Tour', USWOQ: 'U.S. Women\'s Open qualifying' })[t] || t;
  let html = `<div class="st-bar"><label class="visually" for="st-year">Season</label><select id="st-year" aria-label="Season">${years.map((y) => `<option value="${y}"${y === statusSel.y ? ' selected' : ''}>${y}${SS[y].final ? '' : ' · now'}</option>`).join('')}</select>
    <div class="chips" role="tablist" aria-label="Tour">${tours.map((t) => `<button type="button" class="chip${t === statusSel.t ? ' on' : ''}" data-st="${esc(t)}" aria-pressed="${t === statusSel.t}">${esc(t)}</button>`).join('')}</div></div>`;
  html += `<h3 class="st-h">${esc(tname(statusSel.t))} · ${esc(statusSel.y)}${S.as_of ? ` <span class="sub">${S.final ? 'as of' : 'checked'} ${esc(fmtDate(S.as_of))}</span>` : ''}</h3>`;
  if (T_.lines && T_.lines.length) html += `<div class="ministats">${T_.lines.map((x) => `<div><span class="k">${esc(x.k)}</span><b>${esc(x.v)}</b><span class="s">${esc(x.s || '')}</span></div>`).join('')}</div>`;
  if (T_.text) html += `<p class="st-text">${esc(T_.text)}</p>`;
  if (T_.live && !(v && v.type === 'points')) html += `<p class="st-live">${esc(T_.live)}</p>`;   // the points tracker below says the same
  // pictures: where she stands against the line that matters
  const ladder = (max, zones, me, label) => { const at = (x) => `${(100 * Math.max(0, Math.min(max, x))) / max}%`; return `<div class="ladderbar" role="img" aria-label="${esc(label)}">${zones.map(([a, b, cls, txt]) => `<span class="zone ${cls}" style="left:${at(a)};width:calc(${at(b)} - ${at(a)})">${esc(txt)}</span>`).join('')}<span class="me" style="left:${at(me)}"><b>${esc(String(Math.round(me)))}</b></span></div>`; };
  if (v && v.type === 'points') {
    const max = Math.max(100, (v.pts || 0) * 1.15);
    html += ladder(max, [[0, 25, 'z3', 'Few points'], [25, 50, 'z2', '25–49 · most full fields'], [50, max, 'z1', '50+ · nearly every full field']], v.pts || 0, `Season points ${v.pts}`);
    html += `<p class="hint">Her points this season against what conditional members needed at the first reshuffle in ${esc(v.ref || '')} (${(v.bands || []).map((b) => `${b.points}: ${Math.round(100 * b.share)}% of full fields`).join(' · ')}). Reshuffles this year: around ${esc(fmtDate(v.r1))} and after ${esc(fmtDate(v.r2))}.${v.per_finish ? ` A 10th place is worth about ${v.per_finish['10']} points, 15th about ${v.per_finish['15']}, 30th about ${v.per_finish['30']}.` : ''}</p>`;
  }
  if (v && v.type === 'list' && v.n) {
    const max = Math.max(300, v.n + 20);
    html += ladder(max, [[0, v.shallowest, 'z1', `In every 2026 field (to No. ${v.shallowest})`], [v.shallowest, v.typical, 'z2', `Most fields (to No. ${v.typical})`], [v.typical, max, 'z3', 'Deeper than most fields']], v.n, `Priority list number ${v.n}`);
    html += `<p class="hint">Her number on the priority list against how far 2026 fields went down the January list. Category ${esc(v.cat || '')}: ${ordinal(v.cat_rank)} of ${v.cat_size}.${(v.history || []).length > 1 ? ` List by list: ${v.history.map((h) => `No. ${h.n} (${esc(h.when)})`).join(' → ')}.` : ''}</p>`;
  }
  if (v && v.type === 'cat' && v.rank) {
    const ab = v.est ? 'about ' : '', stat = (k, b, s_) => `<div><span class="k">${esc(k)}</span><b>${esc(b)}</b><span class="s">${esc(s_)}</span></div>`;
    html += `<div class="ministats">${v.overall ? stat('Overall on the LET list', `${v.est ? '~' : ''}${ordinal(v.overall)}`, v.est ? 'estimate until the 2027 list is out' : v.members ? `of ${v.members} members` : '') : ''}
      ${stat(`In Category ${v.cat || 16}`, ordinal(v.rank), v.size ? `of ${v.size}` : '')}
      ${stat('Order of Merit', v.oom ? ordinal(v.oom) : '–', v.oom ? 'this season' : 'no points yet')}
      ${stat('If re-ranked today', v.rerank ? ordinal(v.rerank.overall) : '–', v.rerank ? `${ordinal(v.rerank.rank)} in Category ${v.rerank.cat}` : 'needs points first')}</div>`;
    if (v.overall && v.ahead && (v.cat || 16) === 16) {
      const reach = v.ahead + (v.typical || 0), max = Math.max(200, reach + 35);
      html += ladder(max, [[0, v.ahead, 'z2', `Categories 1–15 · ${ab}${v.ahead} players ahead of her category`], [v.ahead, reach, 'z1 zr', 'Gets in'], [reach, max, 'z3', 'Reserve list']], v.overall, `Overall place ${v.overall}`);
      html += `<p class="hint">Her overall place on the list the LET fills its fields from. Most regular 2026 fields went ${ordinal(v.typical)} deep into Category 16, ${ab}${ordinal(reach)} overall, because many players ahead of her don't enter every week.</p>`;
    }
    if (v.ref) html += `<h3 class="mt">What moves her</h3><div class="scroll"><table class="mini-t"><thead><tr><th>Her points at a re-rank</th><th>Goes to</th><th class="n">Overall</th></tr></thead><tbody>${v.ref.rows.map((r) => `<tr><td>${esc(r.when)}</td><td>${esc(r.to)}</td><td class="n">${esc(r.overall)}</td></tr>`).join('')}</tbody></table></div><p class="hint">${esc(v.ref.note)}</p>`;
    if ((v.history || []).length > 1) html += `<h3 class="mt">Her place through the season</h3><div class="scroll"><table class="mini-t"><thead><tr><th>Date</th><th class="n">Overall</th><th class="n">Category</th><th class="n">In category</th><th class="n">Order of Merit</th></tr></thead><tbody>${v.history.slice().reverse().map((h) => `<tr><td>${esc(fmtDate(h.when))}</td><td class="n"><b>${h.overall ? (h.est ? '~' : '') + ordinal(h.overall) : '–'}</b></td><td class="n">${h.cat || '–'}</td><td class="n">${h.rank ? ordinal(h.rank) + (h.size ? ` of ${h.size}` : '') : '–'}</td><td class="n">${h.oom ? ordinal(h.oom) : '–'}</td></tr>`).join('')}</tbody></table></div>`;
  }
  if (T_.reshuffle) html += `<p class="hint">${esc(T_.reshuffle)}</p>`;
  // finished LPGA season: the points ladder and her season stats
  if (S.final && statusSel.t === 'LPGA') {
    const cme = (T_.lines || []).find((x) => /CME/.test(x.k)); const rank = cme ? parseInt(cme.v, 10) : null;
    if (rank) {
      const max = Math.max(160, rank + 10), at = (x) => `${(100 * (x - 1)) / (max - 1)}%`;
      html += `<div class="ladderbar" role="img" aria-label="Race to the CME Globe position ${rank}">
      <span class="zone z1" style="left:0;width:${at(60)}">Top 60 · Tour Championship</span>
      <span class="zone z2" style="left:${at(60)};width:calc(${at(80)} - ${at(60)})">61–80 · priority</span>
      <span class="zone z3" style="left:${at(80)};width:calc(${at(100)} - ${at(80)})">81–100 · card</span>
      <span class="zone z4" style="left:${at(126)};width:calc(${at(150)} - ${at(126)})">126–150 · conditional</span>
      <span class="me" style="left:${at(rank)}"><b>${rank}</b></span></div><p class="hint">Final ${esc(statusSel.y)} Race to the CME Globe position against the LPGA's status lines: the top 100 keep full membership; 101–150 keep conditional status.</p>`;
    }
    if (ls && String(ls.season) === String(statusSel.y)) {
      const lim = Math.max(0.8, d3.max(ls.sg, (d) => Math.abs(d[1]))) * 1.1;
      html += `<div class="grid2 tight"><div><h3>LPGA strokes gained ${esc(ls.season)}</h3><div class="bars">${ls.sg.map(([l, x, r]) => { const w = (Math.abs(x) / lim) * 50; return `<div class="bar"><span class="lbl">${esc(l)}</span><span class="trk"><span class="mid"></span><span class="fil" style="left:${x < 0 ? 50 - w : 50}%;width:${w}%;background:${x > 0 ? 'var(--under)' : 'var(--ink)'}"></span></span><span class="num"><b class="${x > 0 ? 'u' : ''}">${signed(x)}</b> · ${ordinal(r)}</span></div>`; }).join('')}</div></div>
      <div><h3>LPGA season stats</h3><table class="mini-t"><thead><tr><th>Stat</th><th class="n">Value</th><th class="n">Rank</th></tr></thead><tbody>${ls.rows.map(([k, x, r]) => `<tr><td>${esc(k)}</td><td class="n"><b>${esc(x)}</b></td><td class="n">${ordinal(r)}</td></tr>`).join('')}</tbody></table></div></div>
      <p class="hint">${esc(st.note || '')} Sources: ${(ls.urls || []).map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener">${i ? 'ALBA' : 'LPGA.com'}</a>`).join(', ')}.</p>`;
    }
  }
  if (!S.final) html += `<p class="hint">This season's status refreshes on Mondays, Wednesdays and Fridays from the tours' own lists (priority lists, the LET member list and entry lists). When the season ends it stays here under its year.</p>`;
  const box = $('#status-body'); box.innerHTML = html;
  $('#st-year').onchange = (e) => { statusSel = { y: e.target.value, t: statusSel.t }; renderStatus(); };
  box.querySelectorAll('[data-st]').forEach((b) => { b.onclick = () => { statusSel.t = b.dataset.st; renderStatus(); }; });
}

/* ---------- 6. live cut-line tracker ---------- */
async function checkLive() {
  const box = $('#w-live');
  box.innerHTML = '<div class="when">Checking the LPGA live leaderboard…</div>';
  try {
    const r = await fetch('https://site.api.espn.com/apis/site/v2/sports/golf/lpga/scoreboard', { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const js = await r.json();
    const ev = (js.events || [])[0];
    if (!ev) { box.innerHTML = '<div class="big muted">No LPGA event this week</div>'; return; }
    const comps = ((ev.competitions || [])[0] || {}).competitors || [];
    const val = (c) => { const s = String(c.score ?? ''); return s === 'E' ? 0 : parseInt(s, 10); };
    const sorted = comps.filter((c) => !isNaN(val(c))).sort((a, b) => val(a) - val(b));
    const me = comps.find((c) => String((c.athlete || {}).id) === ESPN_ID || /chacarra/i.test((c.athlete || {}).displayName || ''));
    const cutLine = sorted.length > 65 ? val(sorted[64]) : null;
    if (!me) { box.innerHTML = `<div class="big muted">Not in the field</div><div class="when">${esc(ev.name || '')} · ${esc((ev.status || {}).type?.detail || '')}</div>`; return; }
    const pos = sorted.findIndex((c) => val(c) === val(me)) + 1;
    const ties = sorted.filter((c) => val(c) === val(me)).length;
    const inside = cutLine == null ? null : val(me) <= cutLine;
    const period = (ev.competitions?.[0]?.status?.period) || (ev.status?.period) || 1;
    const played = (c) => { const ls = (c.linescores || []).filter((r) => (r.linescores || []).length || r.value); const done = (c.linescores || []).filter((r) => (r.linescores || []).length >= 18).length; const cur_ = (c.linescores || []).find((r) => (r.linescores || []).length && r.linescores.length < 18); const thru = c.status?.thru ?? (cur_ ? cur_.linescores.length : 0); return Math.min(72, done * 18 + (cur_ ? thru : 0)) || Math.min(72, (ls.length - 1) * 18 + (thru || 0)); };
    const cutDone = period >= 3;
    const pl = sorted.map((c) => ({ tp: val(c), played: played(c), cut: /cut/i.test(c.status?.type?.name || c.status?.displayValue || '') }));
    const mi = sorted.indexOf(me);
    const sim = mi >= 0 ? simulateLive(pl, mi, (p) => Math.max(0, 72 - p.played), period, cutDone) : null;
    box.innerHTML = `<div class="big">${esc(ev.name || '')}</div><div class="count-d"><b>${ties > 1 ? 'T' : ''}${pos}</b>${esc(String(me.score))}</div>
      <div class="when">${cutLine != null && !cutDone ? `Projected cut (65th): ${cutLine === 0 ? 'E' : tp(cutLine)} · she is <b class="${inside ? 'u' : ''}">${inside ? 'inside' : 'outside'}</b> by ${Math.abs(val(me) - cutLine)}` : cutDone ? 'Cut made; playing the weekend' : 'Projected cut not available yet'}</div>
      ${sim ? `<div class="ministats"><div><span class="k">Make the cut</span><b>${pc(sim.cut)}</b></div><div><span class="k">Top 10</span><b>${pc(sim.top10)}</b></div><div><span class="k">Win</span><b>${sim.win < 0.005 ? '<1%' : pc(sim.win)}</b></div><div><span class="k">Likely finish</span><b>${sim.med ? ordinal(sim.med) : '–'}</b></div></div>` : ''}
      <div class="hint">From ESPN's live LPGA leaderboard at ${esc(new Date().toLocaleTimeString())}. Chances come from 3,000 simulations of the holes left: her scoring from the model, everyone else at a typical tour average, cut at 65th and ties.</div>`;
  } catch (err) {
    box.innerHTML = `<div class="big muted">Live data blocked here</div><div class="when">This viewer does not allow outside requests. Open the GitHub Pages copy or dist/index.html in a browser and press the button during an event to see her live position and the projected cut.</div>`;
  }
}

/* ---------- 9 + 5. scoring by course and conditions ---------- */
function renderConditions() {
  const rs = cur.rs.filter((r) => indiv(r) && r.tp != null && r.par);
  if (!rs.length) { $('#cond').innerHTML = '<div class="empty">No rounds with a par in this filter.</div>'; return; }
  const row = (label, list, hint) => {
    if (!list.length) return '';
    const v = d3.mean(list, (r) => r.tp);
    return { label, v, n: list.length, hint };
  };
  const len = rs.filter((r) => r.y).map((r) => ({ r, L: d3.sum(r.y.split(',').map(Number)) }));
  const lengthRows = [['Under 6,200 yd', (L) => L < 6200], ['6,200–6,399 yd', (L) => L >= 6200 && L < 6400], ['6,400–6,599 yd', (L) => L >= 6400 && L < 6600], ['6,600 yd and longer', (L) => L >= 6600]]
    .map(([l, f]) => row(l, len.filter((x) => f(x.L)).map((x) => x.r))).filter(Boolean);
  const course = (r) => r.course || byId.get(r.id).course || '';
  const typeRows = [row('Links (by course name)', rs.filter((r) => LINKS_RE.test(course(r)))), row('Parkland, heathland & others', rs.filter((r) => !LINKS_RE.test(course(r))))].filter(Boolean);
  const parRows = [70, 71, 72, 73].map((p) => row(`Par ${p} courses`, rs.filter((r) => r.par === p))).filter(Boolean);
  const wxR = rs.map((r) => { const w = wxOf(r.id); const d = w && w[r.rn - 1]; return d ? { r, d } : null; }).filter(Boolean);
  const wxRows = wxR.length ? [row('Wind under 15 km/h', wxR.filter((x) => x.d.w < 15).map((x) => x.r)), row('Wind 15–24 km/h', wxR.filter((x) => x.d.w >= 15 && x.d.w < 25).map((x) => x.r)), row('Wind 25 km/h and up', wxR.filter((x) => x.d.w >= 25).map((x) => x.r)), row('Wet days (over 2 mm rain)', wxR.filter((x) => x.d.r > 2).map((x) => x.r)), row('Hot days (28°C and up)', wxR.filter((x) => x.d.t >= 28).map((x) => x.r))].filter(Boolean) : [];
  const all = [...lengthRows, ...typeRows, ...parRows, ...wxRows];
  const lim = Math.max(0.8, d3.max(all, (d) => Math.abs(d.v))) * 1.1;
  const bars = (title, rows, note) => rows.length ? `<h3>${title}</h3><div class="bars">${rows.map((d) => { const w = (Math.abs(d.v) / lim) * 50; return `<div class="bar"><span class="lbl">${esc(d.label)}</span><span class="trk"><span class="mid"></span><span class="fil" style="left:${d.v < 0 ? 50 - w : 50}%;width:${w}%;background:${d.v < 0 ? 'var(--under)' : 'var(--ink)'}"></span></span><span class="num"><b class="${uCls(d.v)}">${signed(d.v)}</b> · ${d.n}</span></div>`; }).join('')}</div>${note ? `<p class="hint">${note}</p>` : ''}` : '';
  $('#cond').innerHTML = `<div class="grid2 tight"><div>${bars('By course length', lengthRows, `Rounds with full yardage (${len.length}).`)}${bars('By course par', parRows)}</div><div>${bars('By course type', typeRows, 'Links courses are picked by name; grass type isn\'t published by the tours.')}${wxRows.length ? bars('By weather on the day', wxRows, `${wxR.length} rounds with weather (Open-Meteo, daily maximums at the course).`) : '<h3>By weather on the day</h3><p class="hint">No weather stored yet. The updater fills it from Open-Meteo on its next run (scripts/weather.py), then this breaks her scoring down by wind, rain and heat.</p>'}</div></div><p class="hint">Average strokes to par per round, then the number of rounds.</p>`;
}

/* ---------- 3. shot detail rows for the scorecard ---------- */
function shotRows(r, cols, seg) {
  const out = [];
  const mk = (label, arr, fmt) => `<tr class="shot"><td class="lab">${label}</td>${cols.map((c) => (typeof c === 'string' ? `<td class="tot">${c === 'TOT' || c === 'OUT' || c === 'IN' ? seg(arr.map((v) => (typeof v === 'number' ? v : 0)), c) : ''}</td>` : `<td>${fmt(arr[c - 1])}</td>`)).join('')}</tr>`;
  if (r.fw) out.push(mk('Fairway', r.fw.split('').map((v) => (v === 'Y' ? 1 : v === 'N' ? 0 : '-')), (v) => (v === 1 ? '<i class="yes" title="hit">●</i>' : v === 0 ? '<i class="no" title="missed">○</i>' : '')));
  if (r.gi) out.push(mk('Green', r.gi.split('').map((v) => (v === 'Y' ? 1 : v === 'N' ? 0 : '-')), (v) => (v === 1 ? '<i class="yes" title="in regulation">●</i>' : v === 0 ? '<i class="no" title="missed">○</i>' : '')));
  if (r.pu) out.push(mk('Putts', r.pu.split(',').map(Number), (v) => (isNaN(v) ? '' : `<span class="pt${v >= 3 ? ' three' : v <= 1 ? ' one' : ''}">${v}</span>`)));
  return out.join('');
}

/* ---------- 10. shareable event card ---------- */
function shareCard() {
  const e = byId.get(scSel); if (!e) return;
  const rs = (roundsBy.get(e.id) || []).filter(indiv).sort((a, b) => a.rn - b.rn);
  const c = document.createElement('canvas'); c.width = 1200; c.height = 630;
  const x = c.getContext('2d');
  x.fillStyle = '#aa151b'; x.fillRect(0, 0, 1200, 630);
  x.fillStyle = '#f1bf00'; x.fillRect(0, 520, 1200, 14);
  x.fillStyle = '#7c0f14'; x.fillRect(0, 534, 1200, 96);
  x.fillStyle = '#fff';
  x.font = '600 30px Oswald, Arial Narrow, sans-serif'; x.fillText('CAROLINA LÓPEZ-CHACARRA', 60, 80);
  x.font = '700 58px "Playfair Display", Georgia, serif';
  const title = e.ev.length > 34 ? e.ev.slice(0, 33) + '…' : e.ev; x.fillText(title, 60, 170);
  x.font = '400 28px Inter, Arial, sans-serif'; x.fillText(`${[e.course, e.loc].filter(Boolean).join(' · ').slice(0, 70)}`, 60, 215);
  x.fillText(tr_(fD(pD(e.d))), 60, 255);
  x.font = '600 150px Oswald, Arial Narrow, sans-serif'; x.fillText(e.pos || '—', 60, 440);
  x.font = '500 26px Oswald, Arial Narrow, sans-serif'; x.fillText(tr_('FINISH'), 64, 475);
  x.textAlign = 'right';
  x.font = '600 64px Oswald, Arial Narrow, sans-serif';
  x.fillText(e.r.length ? e.r.join(' · ') : '', 1140, 360);
  x.font = '500 26px Oswald, Arial Narrow, sans-serif'; x.fillText(e.r.length ? tr_('ROUNDS') : '', 1140, 395);
  x.font = '600 90px Oswald, Arial Narrow, sans-serif';
  x.fillText(e.tot ? `${e.tot}${e.tp != null ? ' (' + (e.tp === 0 ? 'E' : tp(e.tp).replace('−', '-')) + ')' : ''}` : '', 1140, 480);
  const birdies = rs.filter((r) => r.s).flatMap(holeRows).filter((h) => h.d < 0).length;
  x.textAlign = 'left'; x.font = '500 26px Inter, Arial, sans-serif'; x.fillStyle = '#fff';
  x.fillText(tr_(`${e.tour} · ${e.era}${birdies ? ` · ${birdies} birdies or better` : ''}`), 60, 590);
  x.textAlign = 'right'; x.fillText(tr_('Career scoreboard'), 1140, 590);
  const url = c.toDataURL('image/png');
  const dlg = $('#share-dlg');
  dlg.querySelector('img').src = url;
  const a = dlg.querySelector('a.dl'); const fname = `${e.d.slice(0, 4)}-${e.ev.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()}.png`;
  a.href = '#'; a.onclick = (ev) => { ev.preventDefault(); c.toBlob((b) => b && saveFile(fname, b)); };
  dlg.dataset.text = `${e.ev} (${fD(pD(e.d))}): ${e.pos}${e.r.length ? ', ' + e.r.join('-') : ''}${e.tot ? ' = ' + e.tot : ''}${e.tp != null ? ' (' + (e.tp === 0 ? 'E' : tp(e.tp)) + ')' : ''}`;
  dlg.hidden = false; dlg.querySelector('button.close').focus();
}

/* save a generated file: the artifact viewer's downloads capability, or a plain link elsewhere (GitHub Pages) */
let dlCap; (async () => { try { dlCap = window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch (e) { dlCap = null; } })();
async function saveFile(filename, data, msgEl) {
  if (dlCap) {
    try { await dlCap.save({ filename, data }); if (msgEl) msgEl.textContent = LANG === 'es' ? 'Guardado.' : 'Saved.'; }
    catch (err) { if (msgEl) msgEl.textContent = err && err.code === 'declined' ? '' : (LANG === 'es' ? 'No se pudo guardar aquí.' : 'Could not save from this view.'); }
    return;
  }
  const blob = data instanceof Blob ? data : new Blob([data]);
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
/* ---------- 11. bag, team & notes ---------- */
function renderTeam() {
  const n = D.notes || {};
  const bag = n.bag;
  $('#team-body').innerHTML = `<div class="grid2 tight"><div><h3>In the bag${bag ? ` · ${esc(bag.as_of)}` : ''}</h3>${bag ? `<table class="mini-t"><tbody>${bag.items.map(([k, v]) => `<tr><td>${esc(k)}</td><td><b>${esc(v)}</b></td></tr>`).join('')}</tbody></table><p class="hint">Source: <a href="${esc(bag.url)}" target="_blank" rel="noopener">${esc(bag.src)}</a></p>` : '<p class="hint">No equipment on record.</p>'}</div>
    <div><h3>Team</h3><table class="mini-t"><tbody>${(n.team || []).map((t) => `<tr><td>${esc(t.k)}</td><td><b>${esc(t.v)}</b><div class="sub">${esc(t.s || '')}${t.url ? ` · <a href="${esc(t.url)}" target="_blank" rel="noopener">${esc(t.src)}</a>` : ''}</div></td></tr>`).join('')}</tbody></table>
    <h3 class="mt">Event notes</h3><ul class="mini">${Object.entries(n.events || {}).map(([id, t]) => { const e = byId.get(id); return e ? `<li><span>${esc(fD(pD(e.d)))}</span>${evLink(e)} — ${esc(t.text)}</li>` : ''; }).join('')}</ul><p class="hint">Add notes, caddies or equipment changes in raw/notes.json; they show here and under the event's scorecard.</p></div></div>`;
}

/* ---------- 12. record book ---------- */
function renderRecords() {
  const ind = cur.rs.filter((r) => indiv(r) && r.sc);
  if (!ind.length) { $('#records-body').innerHTML = '<div class="empty">No rounds in this filter.</div>'; return; }
  const E = (id) => byId.get(id);
  const recs = [];
  const withTp = ind.filter((r) => r.tp != null);
  const low18 = lowOf(withTp, (a, b) => a.tp - b.tp || a.sc - b.sc);
  if (low18) recs.push(['Lowest 18 holes (to par)', `${low18.sc} (${tp(low18.tp)})`, E(low18.id), `R${low18.rn}`]);
  const lowS = lowOf(ind, (a, b) => a.sc - b.sc);
  if (lowS !== low18) recs.push(['Lowest 18 holes (strokes)', `${lowS.sc}${lowS.tp != null ? ' (' + tp(lowS.tp) + ')' : ''}`, E(lowS.id), `R${lowS.rn}`]);
  const nines = indCards(ind).flatMap((r) => { const h = holeRows(r); return [{ r, side: 'front nine', v: d3.sum(h.slice(0, 9), (x) => x.d), s: d3.sum(h.slice(0, 9), (x) => x.sc) }, { r, side: 'back nine', v: d3.sum(h.slice(9), (x) => x.d), s: d3.sum(h.slice(9), (x) => x.sc) }]; }).sort((a, b) => a.v - b.v || a.s - b.s);
  if (nines.length) recs.push(['Lowest nine', `${nines[0].s} (${tp(nines[0].v)})`, E(nines[0].r.id), `R${nines[0].r.rn} ${nines[0].side}`]);
  [2, 3, 4].forEach((k) => {
    let best = null;
    d3.group(withTp, (r) => r.id).forEach((rs, id) => {
      rs = rs.slice().sort((a, b) => a.rn - b.rn);
      for (let i = 0; i + k <= rs.length; i++) { const w = rs.slice(i, i + k); if (w[k - 1].rn - w[0].rn !== k - 1) continue; const v = d3.sum(w, (r) => r.tp), s = d3.sum(w, (r) => r.sc); if (!best || v < best.v) best = { v, s, id, from: w[0].rn }; }
    });
    if (best) recs.push([`Lowest ${k * 18} holes`, `${best.s} (${tp(best.v)})`, E(best.id), `R${best.from}–R${best.from + k - 1}`]);
  });
  const mostB = indCards(ind).map((r) => ({ r, b: holeRows(r).filter((h) => h.d < 0).length })).sort((a, b) => b.b - a.b)[0];
  if (mostB) recs.push(['Most birdies or better in a round', String(mostB.b), E(mostB.r.id), `R${mostB.r.rn}`]);
  {   // streaks inside a round, bogey-free nines, best month (Dec 2026)
    let pr = { n: 0 }, br = { n: 0 }, bfN = 0, bfLast = null;
    indCards(ind).forEach((r) => {
      const h = holeRows(r); let a = 0, b = 0, sa = 0, sb = 0;
      h.forEach((x, i) => {
        if (x.d <= 0) { if (!a) sa = i; a++; if (a > pr.n) pr = { n: a, r, from: sa + 1, to: i + 1 }; } else a = 0;
        if (x.d < 0) { if (!b) sb = i; b++; if (b > br.n) br = { n: b, r, from: sb + 1, to: i + 1 }; } else b = 0;
      });
      [h.slice(0, 9), h.slice(9)].forEach((nine) => { if (nine.every((x) => x.d <= 0)) { bfN++; const e = E(r.id); if (!bfLast || e.d > bfLast.e.d || (e.d === bfLast.e.d && r.rn > bfLast.r.rn)) bfLast = { e, r }; } });
    });
    if (pr.n >= 6) recs.push(['Longest par-or-better run', `${pr.n} holes`, E(pr.r.id), `R${pr.r.rn}, holes ${pr.from}–${pr.to}`]);
    if (br.n >= 2) recs.push(['Most birdies or better in a row', String(br.n), E(br.r.id), `R${br.r.rn}, holes ${br.from}–${br.to}`]);
    if (bfN) recs.push(['Bogey-free nines', String(bfN), bfLast.e, `latest: R${bfLast.r.rn}`]);
    const bm = d3.rollups(withTp, (v) => ({ n: v.length, v: d3.mean(v, (r) => r.tp) }), (r) => E(r.id).d.slice(0, 7)).filter(([, x]) => x.n >= 4).sort((a, b) => a[1].v - b[1].v)[0];
    if (bm) recs.push(['Best month', `${signed(bm[1].v)} a round`, null, `${fMY(pD(bm[0] + '-01'))} · ${bm[1].n} rounds to par`]);
  }
  const big = cur.ev.filter((e) => e.tp != null && e.r.length >= 3).sort((a, b) => a.tp - b.tp)[0];
  if (big) recs.push(['Lowest event total to par', `${big.tot} (${tp(big.tp)})`, big, `finished ${big.pos}`]);
  let run = 0, bestRun = { n: 0 };
  cur.ev.filter((e) => e.mc === 'Y' || e.mc === 'N').sort((a, b) => a.d.localeCompare(b.d)).forEach((e) => { run = e.mc === 'Y' ? run + 1 : 0; if (run > bestRun.n) bestRun = { n: run, e }; });
  if (bestRun.n) recs.push(['Most cuts made in a row', String(bestRun.n), bestRun.e, 'last event of the run']);
  let ur = 0, bestUr = { n: 0 };
  // a round whose par isn't known ends the run: it can't be shown to be under par
  ind.slice().sort((a, b) => E(a.id).d.localeCompare(E(b.id).d) || a.rn - b.rn).forEach((r) => { ur = r.tp != null && r.tp < 0 ? ur + 1 : 0; if (ur > bestUr.n) bestUr = { n: ur, r }; });
  if (bestUr.n) recs.push(['Most under-par rounds in a row', String(bestUr.n), E(bestUr.r.id), `through R${bestUr.r.rn}`]);
  const ms = cur.ms.filter((m) => m.outcome === 'W' && /(\d+)&(\d+)/.test(m.result)).sort((a, b) => +b.result.split('&')[0] - +a.result.split('&')[0])[0];
  if (ms) recs.push(['Biggest match-play win', ms.result, E(ms.event_id), `vs ${ms.opponent}`]);
  ['LET', 'LPGA', 'Major'].forEach((c) => { const b = cur.ev.filter((e) => (e.cat === c || (c === 'LPGA' && e.tour.includes('LPGA') && e.cat !== 'Major')) && e.pn && !/team,|w\//i.test(e.ev)).sort((a, b) => a.pn - b.pn)[0]; if (b) recs.push([`Best ${c === 'Major' ? 'major' : c} finish`, b.pos, b, '']); });
  $('#records-body').innerHTML = `<table class="mini-t rec"><thead><tr><th>Record</th><th class="n">Mark</th><th>Event</th></tr></thead><tbody>${recs.map(([k, v, e, s]) => `<tr><td><b class="pk">${esc(k)}</b></td><td class="n big">${esc(v)}</td><td>${e ? evLink(e) : ''} <span class="sub">${e ? esc(e.d.slice(0, 4)) : ''}${s ? (e ? ' · ' : '') + esc(s) : ''}</span></td></tr>`).join('')}</tbody></table><p class="hint">Inside the current filters. Multi-round records use consecutive rounds of one event with a known par.</p>`;
}

function renderWidgets2() { drawField(); renderStatus(); renderConditions(); renderTeam(); renderRecords(); }
function bindWidgets2() {
  $('#live-btn').addEventListener('click', checkLive);
  $('#share-btn').addEventListener('click', shareCard);
  const dlg = $('#share-dlg');
  dlg.querySelector('button.close').addEventListener('click', () => { dlg.hidden = true; $('#share-btn').focus(); });
  dlg.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { dlg.hidden = true; $('#share-btn').focus(); } });
  dlg.querySelector('button.copy').addEventListener('click', async (ev) => {
    try { await navigator.clipboard.writeText(dlg.dataset.text || ''); ev.target.textContent = 'Copied'; } catch (err) { ev.target.textContent = 'Copy not allowed here'; }
    setTimeout(() => { ev.target.textContent = 'Copy summary'; }, 1800);
  });
  new ResizeObserver(() => drawField()).observe($('#fig-field'));
}

/* =====================================================================
   Split explorer + course predictor (30 Nov 2026, third pass)
   ===================================================================== */
const M = D.model;
const pc = (v) => `${Math.round(100 * v)}%`;
const TIER_OF = (e) => (e.cat === 'LPGA' || e.cat === 'Major' || /LPGA/.test(e.tour) ? 'lpga' : e.cat === 'LET' || e.cat === 'Q-School' ? 'let' : e.cat === 'College' ? 'college' : /Team|International/.test(e.cat) ? 'team' : 'amateur');
const TIER_LABEL = { lpga: 'LPGA & majors', let: 'LET', college: 'College', amateur: 'Amateur', team: 'National team' };
const TURF_LABEL = { links: 'Links (fescue)', cool: 'Cool-season (bent/poa/rye)', transition: 'Transition zone', warm: 'Warm-season (Bermuda/paspalum)' };
const LEN_CUT = { 3: [150, 175], 4: [360, 400], 5: [480, 520] };
let allHoles = null;
function buildHoles() {
  if (allHoles) return allHoles;
  allHoles = [];
  D.rounds.forEach((r) => {
    if (!indiv(r) || !r.s) return;
    const e = byId.get(r.id); const s = r.s.split(',').map(Number), y = r.y ? r.y.split(',').map(Number) : null;
    const w = wxOf(r.id); const wd = w && w[r.rn - 1];
    const ys = y ? d3.sum(y) : null;
    for (let i = 0; i < 18; i++) {
      const par = +r.p[i];
      allHoles.push({ id: r.id, e, r, rn: r.rn, hole: i + 1, par, yd: y ? y[i] : null, d: s[i] - par, len: ys, wx: wd });
    }
  });
  return allHoles;
}
const DIMS = {
  par: { label: 'Hole par', f: (h) => `Par ${h.par}`, order: ['Par 3', 'Par 4', 'Par 5'] },
  hlen: { label: 'Hole length (for its par)', f: (h) => { if (!h.yd) return 'Yardage not published'; const c = LEN_CUT[h.par]; if (!c) return 'Other'; return h.yd < c[0] ? `Short (par ${h.par} < ${c[0]})` : h.yd < c[1] ? `Medium` : `Long (par ${h.par} ${c[1]}+)`; } },
  tier: { label: 'Tour / level', f: (h) => h.e.personal ? h.e.era : TIER_LABEL[TIER_OF(h.e)], order: Object.values(TIER_LABEL) },
  turf: { label: 'Turf (estimated)', f: (h) => TURF_LABEL[(M && M.turf_by_event[h.id]) || 'cool'], order: Object.values(TURF_LABEL) },
  round: { label: 'Round of the event', f: (h) => `Round ${h.rn}` },
  stretch: { label: 'Hole number', f: (h) => { const a = Math.floor((h.hole - 1) / 3) * 3 + 1; return `Holes ${a}–${a + 2}`; } },
  clen: { label: 'Course length', f: (h) => (!h.len ? 'Yardage not published' : h.len < 6200 ? 'Under 6,200 yd' : h.len < 6400 ? '6,200–6,399 yd' : h.len < 6600 ? '6,400–6,599 yd' : '6,600 yd +') },
  season: { label: 'Season (year)', f: (h) => h.e.d.slice(0, 4) },
  money: { label: 'Her earnings that week (pro)', f: (h) => { if (h.e.era !== 'Pro tours') return 'Amateur / no prize money'; const m = h.e.usd ?? (h.e.eur != null ? h.e.eur * 1.08 : null); if (h.e.mc === 'N' || !m) return 'Missed cut / unpaid'; return m < 10000 ? 'Under $10k' : m < 30000 ? '$10k–30k' : '$30k +'; } },
  wind: { label: 'Wind (daily max)', f: (h) => (!h.wx ? 'No weather stored' : h.wx.w < 15 ? 'Calm (< 15 km/h)' : h.wx.w < 25 ? 'Breezy (15–24)' : 'Windy (25+)'), wx: true },
  temp: { label: 'Temperature (daily max)', f: (h) => (!h.wx ? 'No weather stored' : h.wx.t < 18 ? 'Cool (< 18°C)' : h.wx.t < 28 ? 'Mild (18–27°C)' : 'Hot (28°C +)'), wx: true },
  rain: { label: 'Rain', f: (h) => (!h.wx ? 'No weather stored' : h.wx.r > 2 ? 'Wet (> 2 mm)' : 'Dry'), wx: true },
  month: { label: 'Month', f: (h) => MONTHS[+h.e.d.slice(5, 7) - 1], order: MONTHS },
  ggreen: { label: 'Green grass', f: (h) => (grassOf(h.e) || {}).gg || 'Unknown' },
  gfair: { label: 'Fairway grass', f: (h) => (grassOf(h.e) || {}).fg || 'Unknown' },
  nine: { label: 'Front or back nine', f: (h) => (h.hole <= 9 ? 'Front nine' : 'Back nine'), order: ['Front nine', 'Back nine'] },
  hdiff: { label: 'How hard the hole played (field)', f: (h) => { const f = fOf(h); return f == null ? 'No field scores' : f < -0.1 ? 'Easy (field under par)' : f > 0.25 ? 'Hard (field +0.25 or worse)' : 'Middle'; }, order: ['Easy (field under par)', 'Middle', 'Hard (field +0.25 or worse)', 'No field scores'] },
};
const METRICS = {
  avg: { label: 'Average to par per hole', v: (hs) => d3.mean(hs, (h) => h.d), fmt: (v) => signed(v), div: true },
  bir: { label: 'Birdie or better %', v: (hs) => hs.filter((h) => h.d < 0).length / hs.length, fmt: (v) => pc(v), good: 1 },
  parp: { label: 'Par or better %', v: (hs) => hs.filter((h) => h.d <= 0).length / hs.length, fmt: (v) => pc(v), good: 1 },
  bog: { label: 'Bogey or worse %', v: (hs) => hs.filter((h) => h.d > 0).length / hs.length, fmt: (v) => pc(v), good: -1 },
  dbl: { label: 'Double bogey or worse %', v: (hs) => hs.filter((h) => h.d > 1).length / hs.length, fmt: (v) => pc(v), good: -1 },
  vf: { label: 'Against the field per hole', v: (hs) => { const x = hs.filter((h) => fOf(h) != null); return x.length ? d3.mean(x, (h) => fOf(h) - h.d) : null; }, cnt: (hs) => hs.filter((h) => fOf(h) != null).length, fmt: (v) => (v == null ? '–' : signed(v)), good: 1 },
  n: { label: 'Holes played', v: (hs) => hs.length, fmt: (v) => fmtN(v), plain: true },
};
function initSplits() {
  const opt = (o, sel) => Object.entries(o).map(([k, v]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(v.label)}</option>`).join('');
  $('#sp-row').innerHTML = opt(DIMS, 'par'); $('#sp-col').innerHTML = '<option value="">(none)</option>' + opt(DIMS, 'tier'); $('#sp-met').innerHTML = opt(METRICS, 'avg');
  ['#sp-row', '#sp-col', '#sp-met', '#sp-par'].forEach((s) => $(s).addEventListener('change', renderSplits));
}
function renderSplits() {
  const ids = new Set(cur.ev.map((e) => e.id));
  const pf = $('#sp-par').value;
  const hs = curHoles().filter((h) => !pf || h.par === +pf);
  const R = DIMS[$('#sp-row').value], C = DIMS[$('#sp-col').value] || null, Mt = METRICS[$('#sp-met').value];
  const box = $('#splits-out');
  if (!hs.length) { box.innerHTML = '<div class="empty">No hole-by-hole cards in this filter.</div>'; return; }
  const all = Mt.v(hs);
  if (all == null) { box.innerHTML = '<div class="empty">No holes with every player\'s scores stored in this filter.</div>'; return; }
  const cnt = (v) => (Mt.cnt ? Mt.cnt(v) : v.length);
  const keys = (dim) => { const ks = [...new Set(hs.map(dim.f))]; return dim.order ? dim.order.filter((k) => ks.includes(k)).concat(ks.filter((k) => !dim.order.includes(k))) : ks.sort(); };
  const rk = keys(R), ck = C ? keys(C) : ['All'];
  const grid = new Map(); hs.forEach((h) => { const k = R.f(h) + '|' + (C ? C.f(h) : 'All'); (grid.get(k) || grid.set(k, []).get(k)).push(h); });
  const MIN = 18;
  const cells = [];
  const span = d3.max([...grid.values()].filter((v) => cnt(v) >= MIN && Mt.v(v) != null), (v) => Math.abs(Mt.v(v) - all)) || 0.1;
  const bg = (v) => { const z = (v - all) / span * (Mt.div ? 1 : Mt.good) * (Mt.div ? -1 : 1); const a = Math.min(Math.abs(z), 1) * 0.55; return z > 0 ? `rgba(170,21,27,${a})` : `rgba(28,25,23,${a * 0.8})`; };
  let html = `<div class="scroll"><table class="mini-t split"><thead><tr><th>${esc(R.label)}</th>${ck.map((c) => `<th class="n">${esc(c)}</th>`).join('')}${C ? '<th class="n">All</th>' : ''}</tr></thead><tbody>`;
  rk.forEach((r) => {
    html += `<tr><td>${esc(r)}</td>`;
    ck.forEach((c) => { const v = grid.get(r + '|' + c); if (!v) { html += '<td class="n muted">–</td>'; return; } const x = Mt.v(v), n_ = cnt(v); if (n_ >= MIN && x != null) cells.push({ r, c, x, n: n_ }); html += `<td class="n${n_ < MIN ? ' thin' : ''}" style="${n_ >= MIN && x != null && !Mt.plain ? `background:${bg(x)}` : ''}" title="${n_} holes"><b>${Mt.fmt(x)}</b><span class="nn">${n_}</span></td>`; });
    if (C) { const v = hs.filter((h) => R.f(h) === r); html += `<td class="n tot"><b>${Mt.fmt(Mt.v(v))}</b><span class="nn">${cnt(v)}</span></td>`; }
    html += '</tr>';
  });
  html += `</tbody></table></div><p class="hint">Each cell: ${esc(Mt.label.toLowerCase())}, then the number of holes. Red is better than her overall ${Mt.fmt(all)} across ${hs.length.toLocaleString()} holes, dark is worse; cells under ${MIN} holes are left unshaded. Turf is estimated from each course's climate (links by name), because the tours don't publish grass type.</p>`;
  const anyWx = hs.some((h) => h.wx);
  if ((R.wx || (C && C.wx)) && !anyWx) html += `<p class="hint"><b>No weather stored yet.</b> The weekly update fills it from Open-Meteo, 40 events a run.</p>`;
  const sig = (Mt.plain ? [] : cells).filter((c) => c.n >= 40).map((c) => ({ ...c, gap: (c.x - all) * (Mt.div ? -1 : Mt.good) })).sort((a, b) => b.gap - a.gap);
  if (sig.length > 3) {
    const li = (c) => `<li><b>${esc(c.r)}${C ? ' · ' + esc(c.c) : ''}</b>: ${Mt.fmt(c.x)} <span class="sub">(${c.n} holes)</span></li>`;
    html += `<div class="grid2 tight"><div><h3>Strongest</h3><ul class="mini plain">${sig.slice(0, 3).map(li).join('')}</ul></div><div><h3>Weakest</h3><ul class="mini plain">${sig.slice(-3).reverse().map(li).join('')}</ul></div></div>`;
  }
  box.innerHTML = html;
}

/* ---------- predictor ---------- */
const sigm = (z) => 1 / (1 + Math.exp(-z));
const ckeyJS = (s) => (s || '').replace(/\(.*?\)/g, '').toLowerCase().replace(/golf (club|course)|country club|g&cc|gc|cc|golf|club|the /g, ' ').replace(/[^a-z]+/g, ' ').trim();
let pred = { pars: [], yards: [], wx: [] };
// her record on a hole as the prediction counts it: with each round's weight where the model fades old rounds out, plain otherwise
const histW = (h) => (h && h.w ? { par: h.par, n: h.w[0], r: h.w[1], b: h.w[2], bo: h.w[3] } : h);
function featJS(par, yd, tier, turf, rn, w, fa) {
  const ym = M.yard_mean, v = { par4: par === 4, par5: par === 5, [tier]: 1, [turf]: 1, late: rn >= 3, fld: fa ?? 0, fld_na: fa == null };
  if (yd) v['yd' + par] = Math.max(-3, Math.min(3, (yd - ym[par]) / 25));
  if (w && M.weather_active) Object.assign(v, { wind: (w.w - 15) / 10, rain: w.r > 2, heat: (w.t - 22) / 10 });
  return [1, ...M.features.map((f) => +(v[f] || 0))];
}
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
function initPredictor() {
  if (!M) { $('#pred').innerHTML = '<div class="empty">Model not built. Run scripts/model.py.</div>'; return; }
  const cs = Object.entries(M.courses).sort((a, b) => b[1].last.localeCompare(a[1].last));
  const up = (D.upcoming || []).filter((u) => u.course);
  $('#pr-course').innerHTML = `<option value="__new">New course (type the card in)…</option>${up.map((u, i) => `<option value="__up${i}">Next start: ${esc(u.ev)} (${esc(u.course)})</option>`).join('')}<optgroup label="Courses she has played">${cs.map(([k, c]) => `<option value="${esc(k)}">${esc(c.name)} · ${esc(c.loc || '')}</option>`).join('')}</optgroup>${schOpts()}`;
  $('#pr-course').value = cs.length ? cs[0][0] : '__new';
  if (M.mini) { const o = $('#pr-tier option[value=team]'); o.value = 'mini'; o.textContent = 'Mini tour (WAPT, NXXT) / LPGA pre-qualifying'; }
  const d0 = new Date(); d0.setUTCDate(d0.getUTCDate() + 3); $('#pr-date').value = d0.toISOString().slice(0, 10);
  $('#pr-course').addEventListener('change', loadCourse);
  ['#pr-tier', '#pr-turf', '#pr-rounds', '#pr-date'].forEach((s) => $(s).addEventListener('change', () => { if (s === '#pr-rounds') drawWxInputs(); runPredict(); }));
  $('#pr-wx').addEventListener('click', fetchForecast);
  loadCourse();
}

/* 2027 schedule courses in the predictor: one click, with the date, tour, turf and (LET) the real card filled in */
function schList() {
  const out = [], S_ = D.predict_schedule || D;   // a page with only the predictor carries its schedules under their own key
  ((S_.schedule || {}).events || []).forEach((ev, i) => out.push({ ...ev, val: `__schL${i}`, tour: 'LPGA', tier: 'lpga' }));
  ((S_.schedule_let || {}).events || []).forEach((ev, i) => out.push({ ...ev, val: `__schE${i}`, tour: 'LET', tier: 'let' }));
  ((S_.schedule_epson || {}).events || []).forEach((ev, i) => out.push({ ...ev, val: `__schP${i}`, tour: 'Epson', tier: 'lpga' }));   // Epson set-ups are pro set-ups: the LPGA tier is the nearest the models know
  return out;
}
function schOpts() {
  const L = schList(), g = (t, lab) => `<optgroup label="${lab}">${L.filter((x) => x.tour === t).map((x) => `<option value="${x.val}">${esc(fD(pD(x.d)).replace(/, \d{4}$/, ''))} · ${esc(x.ev)} (${esc(x.course)})${M.courses[ckeyJS(x.course)] ? '' : ' · new to her'}</option>`).join('')}</optgroup>`;
  if (D.predict_schedule) return ['LET', 'Epson', 'LPGA'].filter((t) => L.some((x) => x.tour === t)).map((t) => g(t, `2027 ${t === 'Epson' ? 'Epson Tour' : t} schedule`)).join('');   // her own tour first
  return g('LPGA', '2027 LPGA schedule') + g('LET', '2027 LET schedule') + (((D.schedule_epson || {}).events || []).length ? g('Epson', '2027 Epson Tour schedule') : '');
}
function loadCourse() {
  let k = $('#pr-course').value;
  const sch = k.startsWith('__sch') ? schList().find((x) => x.val === k) : null;
  if (sch) {
    const known = M.courses[ckeyJS(sch.course)];
    pred = { ev: sch.ev, type: sch.type, tour: sch.tour, key: ckeyJS(sch.course), name: sch.course, lat: sch.lat ?? (known && known.lat), lon: sch.lon ?? (known && known.lon),
      pars: (sch.pars || (known && known.pars) || [4, 4, 3, 4, 5, 4, 3, 4, 5, 4, 4, 3, 4, 5, 4, 3, 4, 5]).slice(),
      yards: (sch.yards || (known && known.yards) || Array(18).fill('')).slice(), wx: [] };
    $('#pr-date').value = sch.d; $('#pr-tier').value = sch.tier; if (sch.turf) $('#pr-turf').value = sch.turf;
    if (sch.rounds && [2, 3, 4].includes(+sch.rounds)) $('#pr-rounds').value = String(sch.rounds);
    $('#pr-new').hidden = !!known;
    $('#pr-name').value = pred.name || ''; $('#pr-lat').value = pred.lat ?? ''; $('#pr-lon').value = pred.lon ?? '';
    drawCardInputs(); drawWxInputs(); runPredict();
    return;
  }
  const c = M.courses[k];
  if (c) {
    pred = { key: k, name: c.name, lat: c.lat, lon: c.lon, pars: c.pars.slice(), yards: c.yards ? c.yards.slice() : Array(18).fill(''), wx: [] };
    $('#pr-turf').value = c.turf; $('#pr-tier').value = c.tier === 'college' ? 'lpga' : c.tier;
  } else {
    const u = k.startsWith('__up') ? D.upcoming[+k.slice(4)] : null;
    pred = { key: u ? ckeyJS(u.course) : '', name: u ? u.course : '', lat: u && u.ll ? u.ll[0] : null, lon: u && u.ll ? u.ll[1] : null, pars: [4, 4, 3, 4, 5, 4, 3, 4, 5, 4, 4, 3, 4, 5, 4, 3, 4, 5], yards: Array(18).fill(''), wx: [] };
    if (u) { $('#pr-date').value = u.d; const m = M.courses[pred.key]; if (m) { pred.pars = m.pars.slice(); pred.yards = m.yards ? m.yards.slice() : pred.yards; } }
  }
  $('#pr-new').hidden = !!c;
  $('#pr-name').value = pred.name || ''; $('#pr-lat').value = pred.lat ?? ''; $('#pr-lon').value = pred.lon ?? '';
  drawCardInputs(); drawWxInputs(); runPredict();
}
function drawCardInputs() {
  const row = (lab, arr, cls) => `<tr><td class="lab">${lab}</td>${arr.map((v, i) => `<td><input class="${cls}" data-i="${i}" inputmode="numeric" value="${v ?? ''}" aria-label="${lab} hole ${i + 1}"></td>`).join('')}</tr>`;
  $('#pr-card').innerHTML = `<table class="sc pr"><thead><tr><th class="lab">Hole</th>${d3.range(1, 19).map((i) => `<th>${i}</th>`).join('')}</tr></thead><tbody>${row('Par', pred.pars, 'ip')}${row('Yards', pred.yards, 'iy')}</tbody></table>`;
  $('#pr-card').querySelectorAll('input').forEach((inp) => inp.addEventListener('change', () => {
    const i = +inp.dataset.i, v = parseInt(inp.value, 10);
    if (inp.classList.contains('ip')) pred.pars[i] = [3, 4, 5].includes(v) ? v : pred.pars[i]; else pred.yards[i] = v > 50 && v < 700 ? v : '';
    inp.value = inp.classList.contains('ip') ? pred.pars[i] : pred.yards[i]; runPredict();
  }));
  ['#pr-name', '#pr-lat', '#pr-lon'].forEach((s) => ($(s).onchange = () => { pred.name = $('#pr-name').value; pred.key = ckeyJS(pred.name); pred.lat = parseFloat($('#pr-lat').value) || null; pred.lon = parseFloat($('#pr-lon').value) || null; runPredict(); }));
}
function drawWxInputs() {
  const n = +$('#pr-rounds').value;
  while (pred.wx.length < n) pred.wx.push({ w: '', t: '', r: '' });
  $('#pr-wxin').innerHTML = d3.range(n).map((i) => `<div class="wxday"><b>R${i + 1}</b><label>Wind km/h <input data-i="${i}" data-k="w" inputmode="decimal" value="${pred.wx[i].w}"></label><label>Max °C <input data-i="${i}" data-k="t" inputmode="decimal" value="${pred.wx[i].t}"></label><label>Rain mm <input data-i="${i}" data-k="r" inputmode="decimal" value="${pred.wx[i].r}"></label></div>`).join('');
  $('#pr-wxin').querySelectorAll('input').forEach((inp) => inp.addEventListener('change', () => { pred.wx[+inp.dataset.i][inp.dataset.k] = inp.value === '' ? '' : +inp.value; runPredict(); }));
}
async function fetchForecast() {
  const msg = $('#pr-wxmsg');
  if (pred.lat == null || pred.lon == null) { msg.textContent = 'Add the course latitude and longitude first.'; return; }
  const n = +$('#pr-rounds').value, start = new Date($('#pr-date').value + 'T12:00:00Z'), end = new Date(start); end.setUTCDate(end.getUTCDate() + n - 1);
  const days = (start - new Date()) / 864e5, iso = (d) => d.toISOString().slice(0, 10);
  let url, label;
  if (days <= 15) { url = `https://api.open-meteo.com/v1/forecast?latitude=${pred.lat}&longitude=${pred.lon}&daily=temperature_2m_max,wind_speed_10m_max,wind_gusts_10m_max,precipitation_sum&timezone=auto&start_date=${iso(start)}&end_date=${iso(end)}`; label = 'Open-Meteo forecast'; }
  else { const a = new Date(start), b = new Date(end); a.setUTCFullYear(a.getUTCFullYear() - 1); b.setUTCFullYear(b.getUTCFullYear() - 1); url = `https://archive-api.open-meteo.com/v1/archive?latitude=${pred.lat}&longitude=${pred.lon}&daily=temperature_2m_max,wind_speed_10m_max,wind_gusts_10m_max,precipitation_sum&timezone=auto&start_date=${iso(a)}&end_date=${iso(b)}`; label = 'same dates last year (too far out for a forecast)'; }
  msg.textContent = 'Fetching weather…';
  try {
    const r = await fetch(url); if (!r.ok) throw new Error(r.status); const js = await r.json(); const dd = js.daily;
    pred.wx = dd.time.map((t, i) => ({ w: Math.round(dd.wind_speed_10m_max[i]), t: Math.round(dd.temperature_2m_max[i]), r: +(dd.precipitation_sum[i] || 0).toFixed(1) }));
    drawWxInputs(); runPredict(); msg.textContent = `Filled from ${label}.`;
  } catch (err) { msg.textContent = 'This viewer blocks outside requests. Type the forecast in, or use the GitHub Pages copy where this button fetches it.'; }
}
function runPredict() {
  if (!M) return;
  const tier = $('#pr-tier').value, turf = $('#pr-turf').value, n = +$('#pr-rounds').value;
  const ce = M.course_effect[pred.key] || 0;
  const wxs = d3.range(n).map((i) => { const w = pred.wx[i]; return w && w.w !== '' && w.t !== '' ? { w: +w.w, t: +w.t, r: +w.r || 0 } : null; });
  const rounds = d3.range(1, n + 1).map((rn) => pred.pars.map((par, i) => { const fc = (M.field_course || {})[pred.key + '|' + (i + 1)]; const x = featJS(par, +pred.yards[i] || null, tier, turf, rn, wxs[rn - 1], fc && fc.par === par ? fc.fa : null); return { exp: dot(x, M.coef.tp) + ce, bir: sigm(dot(x, M.coef.bir)), bog: sigm(dot(x, M.coef.bog)) }; }));
  const rt = rounds.map((r) => d3.sum(r, (h) => h.exp));
  const K = 6;
  const avgH = pred.pars.map((_, i) => {
    const hist = M.history[pred.key + '|' + (i + 1)];
    let exp = d3.mean(rounds, (r) => r[i].exp), bir = d3.mean(rounds, (r) => r[i].bir), bog = d3.mean(rounds, (r) => r[i].bog);
    if (hist && hist.par === pred.pars[i]) { const w = histW(hist); exp += w.r / (w.n + K); bir = (w.b + K * bir) / (w.n + K); bog = (w.bo + K * bog) / (w.n + K); }
    return { i, par: pred.pars[i], yd: pred.yards[i], exp, bir, bog, hist };
  });
  const holeAdj = d3.sum(avgH, (h) => (h.hist && h.hist.par === h.par ? histW(h.hist).r / (histW(h.hist).n + K) : 0));
  rt.forEach((v, j) => { rt[j] = v + holeAdj; });
  const rtOld = rt.slice();
  const eng = SK ? d3.range(n).map((j) => engineRound({ pars: pred.pars, yards: pred.yards, tier, turf, rn: j + 1, wx: wxs[j], key: pred.key })) : null;
  if (eng) rt.forEach((v, j) => { rt[j] = (1 - SKB) * v + SKB * eng[j].v; });
  const prAf = archFit(pred.name), prAv = prAf ? prAf.v : 0;
  if (prAv) rt.forEach((v, j) => { rt[j] = v - prAv; });
  const hShift = eng ? (d3.mean(rt) - d3.mean(rtOld)) / 18 : 0;   // the hole table adds up to the combined round
  const par = d3.sum(pred.pars), sd = sdPred(), z = 1.2816;
  let total = d3.sum(rt); const sdT = sd * Math.sqrt(n);
  const fmtTP = (v) => (Math.abs(v) < 0.05 ? 'E' : tp(Math.round(v * 10) / 10));
  let cutHtml = '';
  if (pred.tour === 'Epson') {
    cutHtml = '<div><span class="k">Chance to make the cut</span><b>–</b><span class="s">needs stored Epson Tour fields</span></div>';
  } else if (SK && RT && RT.events && (tier === 'lpga' || tier === 'let') && n >= 2) {
    const tour = tier === 'let' ? 'LET' : 'LPGA', evN = { ev: pred.ev || pred.name || '', type: pred.type, rounds: n };
    const pc_ = herCutChance(evN, tour, courseFitRel({ pars: pred.pars, yards: pred.yards, tier, turf, key: pred.key }) + prAv, 1500);
    cutHtml = pc_ == null ? (cutRule(evN.ev, tour, pred.type) ? '' : '<div><span class="k">Chance to make the cut</span><b>no cut</b><span class="s">everyone plays every round</span></div>') : `<div><span class="k">Chance to make the cut</span><b>${Math.round(100 * pc_)}%</b><span class="s">simulated against a typical field for that event</span></div>`;
  } else if (M.cut && (tier === 'lpga' || tier === 'let' || tier === 'mini') && n >= 2) {
    const mu = rt[0] + rt[1], s2 = sd * Math.SQRT2; let p = 0, wsum = 0;
    for (let k = -40; k <= 40; k++) { const x = mu + (k / 10) * s2, w = Math.exp(-((k / 10) ** 2) / 2); p += w * sigm(M.cut.b0 + M.cut.b1 * x); wsum += w; }
    cutHtml = `<div><span class="k">Chance to make the cut</span><b>${Math.round((100 * p) / wsum)}%</b><span class="s">rough: from her ${M.cut.n} pro cuts (made ${M.cut.made}) against her 36-hole score</span></div>`;
  }
  const attack = new Set(avgH.slice().sort((a, b) => b.bir - b.bog - (a.bir - a.bog)).slice(0, 4).map((h) => h.i));
  const watch = new Set(avgH.slice().sort((a, b) => b.bog - b.bir - (a.bog - a.bir)).slice(0, 4).map((h) => h.i));
  const maxP = d3.max(avgH, (h) => Math.max(h.bir, h.bog));
  const wxNote = wxs.some(Boolean) ? ((M.off || []).includes('weather') ? (SK ? 'Weather moves the field engine half of the prediction, not her hole-by-hole model.' : 'Weather entered, but her model does not use it.') : M.weather_active ? 'Weather is in the model.' : `Weather entered, but it doesn't move the numbers yet: the model needs ${M.min_weather_holes} holes with weather to learn her wind, rain and heat effects (it has ${M.weather_holes}). The weekly update fills it and refits.`) : '';
  $('#pred-out').innerHTML = `<div class="ministats">
      ${rt.map((v, i) => `<div><span class="k">Round ${i + 1}</span><b>${Math.round(par + v)}</b><span class="s">${fmtTP(v)} · 80% range ${Math.round(par + v - z * sd)}–${Math.round(par + v + z * sd)}</span></div>`).join('')}
      <div><span class="k">${n} rounds</span><b>${Math.round(par * n + total)}</b><span class="s">${fmtTP(total)} · 80% range ${Math.round(par * n + total - z * sdT)}–${Math.round(par * n + total + z * sdT)}</span></div>${cutHtml}</div>
    ${eng ? whyHtml(eng, rtOld, rt) : ''}
    ${ce ? `<p class="hint">Includes her course history here: ${ce < 0 ? 'better' : 'worse'} than expected by ${Math.abs(ce * 18).toFixed(1)} strokes a round (shrunk toward zero for small samples).</p>` : ''}${wxNote ? `<p class="hint">${esc(wxNote)}</p>` : ''}
    <div class="scroll"><table class="mini-t ph"><thead><tr><th>Hole</th><th class="n">Par</th><th class="n">Yds</th><th class="n">Field avg</th><th class="n">Expected</th><th>Birdie chance / bogey chance</th><th class="n">Her record here</th><th></th></tr></thead><tbody>
    ${avgH.map((h) => `<tr class="${attack.has(h.i) ? 'atk' : watch.has(h.i) ? 'wch' : ''}"><td><b>${h.i + 1}</b></td><td class="n">${h.par}</td><td class="n">${h.yd || '–'}</td><td class="n">${(() => { const fc = (M.field_course || {})[pred.key + '|' + (h.i + 1)]; return fc && fc.par === h.par ? signed(fc.fa) : '–'; })()}</td><td class="n"><b class="${uCls(h.exp + hShift)}">${signed(h.exp + hShift)}</b></td>
      <td><div class="pbar"><span class="pb" style="width:${(h.bir / maxP) * 50}%"></span><span class="pg" style="width:${(h.bog / maxP) * 50}%"></span></div><span class="sub">${pc(h.bir)} / ${pc(h.bog)}</span></td>
      <td class="n">${h.hist ? `${signed(h.hist.s / h.hist.n)} <span class="sub">in ${h.hist.n} · ${h.hist.b} birdies, ${h.hist.bo} bogeys</span>` : '<span class="sub">not played</span>'}</td>
      <td>${attack.has(h.i) ? '<span class="tag atk">Attack</span>' : watch.has(h.i) ? '<span class="tag wch">Watch out</span>' : ''}</td></tr>`).join('')}
    </tbody></table></div>`;
}
// how the half-and-half mix did in the back-tests against each half alone: said as it is, whichever way it went
const mixBest = () => !D.predictor_only;
function mixText() {
  if (mixBest()) return 'The two are averaged: in the 2025 and 2026 back-tests the average missed by less than either one alone.';
  const T = SK.backtest.her_topar || [], n = d3.sum(T, (r) => r.rounds); if (!n) return 'The two are averaged.';
  const w = (k) => (d3.sum(T, (r) => r[k] * r.rounds) / n).toFixed(1);
  return `The two are averaged. In the ${T.map((r) => r.season).join(' and ')} back-tests the average missed by ${w('mae_mix')} strokes a round, her hole-by-hole model alone by ${w('mae_old')} and the field engine alone by ${w('mae_new')}. The engine keeps its half because her own cards hold few LET and LPGA rounds, and it has learned those tours from whole fields.`;
}
// why this prediction: the field engine's parts, her hole-by-hole model, and the combination
function whyHtml(eng, rtOld, rt) {
  const avg = (f) => d3.mean(eng, f);
  const D_ = avg((e) => e.diff.v), mu = SK.her.mu, A = avg((e) => e.adj.v), E = avg((e) => e.v), O = d3.mean(rtOld), C = d3.mean(rt);
  const dp = (k) => avg((e) => e.diff.parts[k]), ap = (k) => -avg((e) => e.adj.parts[k]);
  const rows = [
    { t: 'The average LPGA-field player here', v: D_, top: 1 },
    { t: 'Tour and set-up', v: dp('base') + dp('tour'), sub: 1 }, { t: 'Course card: par and length', v: dp('card'), sub: 1 }, { t: 'Turf', v: dp('turf'), sub: 1 }, { t: 'Weather', v: dp('weather'), sub: 1 }, { t: 'Rounds 3 and 4', v: dp('round'), sub: 1 },
    { t: 'Her level against that player', v: -mu, top: 1 },
    { t: 'Her own adjustments', v: -A, top: 1 },
    { t: 'Tour', v: ap('general') + ap('tour'), sub: 1 }, { t: 'Turf', v: ap('turf'), sub: 1 }, { t: 'Course length', v: ap('length'), sub: 1 }, { t: 'Weather', v: ap('weather'), sub: 1 }, { t: 'Rounds 3 and 4', v: ap('round'), sub: 1 }, { t: 'Her record at this course', v: ap('course'), sub: 1 },
    { t: 'Field engine', v: E, tot: 1 }, { t: 'Her hole-by-hole model', v: O, tot: 1 }, { t: 'Prediction: half of each', v: C, tot: 2 },
  ].filter((r) => !r.sub || Math.abs(r.v) >= 0.05);
  const lim = Math.max(2, d3.max(rows, (r) => Math.abs(r.v)));
  const bar = (v) => { const w = Math.min(50, (Math.abs(v) / lim) * 50); return `<span class="trk"><span class="mid"></span><span class="fil" style="left:${v < 0 ? 50 - w : 50}%;width:${w}%;background:${v < 0 ? 'var(--under)' : 'var(--ink)'}"></span></span>`; };
  return `<h3 class="mt">Why this prediction</h3><div class="bars se why">${rows.map((r) => `<div class="bar${r.sub ? ' sub' : ''}${r.tot ? ' tot' : ''}${r.tot === 2 ? ' fin' : ''}"><span class="lbl">${esc(r.t)}</span>${bar(r.v)}<span class="num"><b class="${uCls(r.v)}">${signed(r.v, 1)}</b></span></div>`).join('')}</div>
    <p class="hint">Strokes to par in an average round; minus is good. The field engine starts from how hard the course plays for the average player in an LPGA field (learned from every player's rounds in the stored fields), takes off her current level against that player, then her own adjustments. Her hole-by-hole model predicts each hole from her own scorecards. ${mixText()}</p>`;
}
function renderModelCard() {
  if (!M) return;
  const names = { par4: 'Par 4 (vs par 3)', par5: 'Par 5 (vs par 3)', yd3: 'Par 3: +25 yards', yd4: 'Par 4: +25 yards', yd5: 'Par 5: +25 yards', lpga: 'LPGA & majors (vs college)', let: 'LET (vs college)', amateur: 'Amateur events (vs college)', team: 'National team (vs college)', links: 'Links course', warm: 'Warm-season turf (vs cool)', transition: 'Transition-zone turf (vs cool)', late: 'Rounds 3–4 (vs 1–2)', fld: 'Field scores +1 on the hole', fld_na: 'No field data for the hole', mini: 'Mini tour (vs college)', wind: 'Wind +10 km/h', rain: 'Wet day', heat: '+10°C' };
  const bt = M.backtest;
  $('#model-card').innerHTML = `<div class="grid2 tight"><div><h3>What moves her score (per hole)</h3><table class="mini-t"><thead><tr><th>Factor</th><th class="n">Strokes</th><th class="n">Birdie odds</th></tr></thead><tbody>${M.features.map((f, i) => `<tr><td>${esc(names[f] || f)}</td><td class="n"><b class="${uCls(M.coef.tp[i + 1])}">${signed(M.coef.tp[i + 1])}</b></td><td class="n">×${Math.exp(M.coef.bir[i + 1]).toFixed(2)}</td></tr>`).join('')}</tbody></table><p class="hint">Negative strokes are good. Birdie odds above 1 mean more birdies.</p></div>
  <div><h3>How it was built</h3><ul class="mini plain">
    <li>Fitted on her ${M.holes_used.toLocaleString()} individual holes (${M.rounds_used} full rounds). ${M.year_keep ? `Every tournament counts, back to junior golf, but recent ones count far more. Three things fade a round: its age (half the weight for every ${M.half_life_years === 1 ? 'year' : `${M.half_life_years} years`}), each calendar year back (only ${pc(M.year_keep)} is kept each time), and each era back, from pro to college and amateur to junior (${pc(M.era_keep)} is kept each time).` : `Golf from ${M.half_life_years} years ago counts half as much as this week's.`}</li>
    <li>Three linked models: strokes to par (ridge regression), and birdie-or-better and bogey-or-worse chances (logistic regression).</li>
    <li>Courses she has played add a course effect and her hole-by-hole record.</li>
    <li>Round-to-round spread: ±${M.sd_round.toFixed(1)} strokes (one standard deviation) inside the data it was fitted on; ±${sdPred().toFixed(1)} on rounds it had not seen (the back-test). The 80% ranges use the wider, out-of-sample figure, so about 8 rounds in 10 should land inside them. On courses new to her the middle of the range is itself less certain.</li>
    ${bt ? `<li><b>Back-test:</b> ${bt.rolling ? `before each 2026 event, trained only on the golf she had played by then and asked to predict it (${bt.rounds} rounds).` : `trained only on golf before 2026, then asked to predict her ${bt.rounds} rounds in 2026.`} Typical miss ${bt.mae_model} strokes a round, against ${bt.mae_baseline} for simply using her average (correlation ${bt.corr}). It predicted ${signed(bt.mean_pred)} a round on average; she shot ${signed(bt.mean_actual)}. Birdie rate predicted ${pc(bt.birdie_rate_pred)}, actual ${pc(bt.birdie_rate_actual)}.</li>` : ''}
    ${(M.off || []).length ? `<li>Left out, because they made her back-test worse or have too little data: ${[['weather', 'weather'], ['field', 'the field\'s score on each hole'], ['school', 'junior and high school golf']].filter(([k]) => M.off.includes(k)).map(([, l]) => l).join(', ')}.</li>` : `<li>Field data: ${M.field_active ? `on — fitted on ${M.field_holes.toLocaleString()} holes where the whole field's scores are known` : `switches on once ${M.min_field_holes} of her holes have the field's scores (now ${M.field_holes}); the weekly update collects them`}.</li>`}${D.predictor_only ? '' : D.ratings ? (() => { const E = D.ratings.effect && (D.ratings.effect.pro || D.ratings.effect.all); const clear = E && Math.abs(E.slope) >= 2 * E.se; return clear ? `<li>Field strength: every player in the stored fields is rated (Field strength, in the Field tab). It changes her cut chance, finish and points in the simulator. Her rounds also show she scores a little worse against stronger fields (${signed(-E.slope / 10, 2)} strokes a round per 0.1 stroke of field strength); her ratings already include that, so it is not added to her predicted score a second time.</li>` : '<li>Field strength: every player in the stored fields is rated (Field strength, in the Field tab). It changes her cut chance, finish and points in the simulator, but not her predicted score, because her rounds show no clear effect of field strength on how she scores.</li>'; })() : ''}<li>Not in the model: purse size, grass type (only estimated from climate)${(M.off || []).includes('weather') ? '' : `, weather (${M.weather_active ? 'included' : 'waits for stored weather; refits each Monday/Tuesday'})`}.</li>
  </ul><p class="hint">Rebuilt ${esc(M.built)} by scripts/model.py.</p></div></div>${SK ? engineCard() : ''}`;
}
function engineCard() {
  const B = SK.backtest, R_ = B.rounds || [], E = B.events || {}, T = B.her_topar || [], F = SK.field || {}, mth = SK.method;
  const pc1 = (v) => (v == null ? '–' : `${(100 * v).toFixed(1)}%`), f3 = (v) => (v == null ? '–' : v.toFixed(4)), f2 = (v) => (v == null ? '–' : v.toFixed(2));
  const skillShare = (o, n_, f) => (E[`${o}_${f}`] == null ? '–' : `${Math.round((100 * (E[`${o}_flat`] - E[`${o}_${f}`])) / E[`${o}_flat`])}%`);
  return `<h3 class="mt">The field engine</h3><div class="eng"><ul class="mini plain">
    <li>Built the way Data Golf describes its own model. First, every round in the stored fields is put on one scale by taking out how hard that round played for everyone, with each player's level at the time taken out too, so beating a weak field counts for less than beating a strong one. Zero is the average player in an LPGA field.</li>
    <li>Then each player's level is tracked round by round instead of averaged: it is allowed to drift as time passes, every round is a noisy reading of it, and the drift rate is chosen by how well it predicted each round before it was played. Every level carries its own uncertainty, and every player her own round-to-round spread.</li>
    <li>Extra readings: each LPGA player's season strokes gained from LPGA.com (all her LPGA rounds, not only the ones stored here) and, for today's level, the Rolex Ranking.</li>
    <li>College and amateur fields only connect to pro fields through players who play both, so their scale is lined up using how those players did in their first round after switching.</li>
    <li>How hard a course plays is learned from tour, par and length, turf, weather and round, fitted on every round-by-round field average and checked by leaving each event out in turn.</li>
    <li>Her own adjustments (tour, turf, length, weather, her record at the course) sit on top and are pulled hard towards zero, so a handful of rounds cannot swing them.</li>${D.predictor_only ? '<li>Junior and high school fields stay out of this half: they made its predictions of who makes the cut slightly worse. Her own junior scorecards do count in her hole-by-hole model.</li>' : `<li>Course designers: how she has played against the field (beyond her normal for that stage of her career) on the same architects' other courses, pulled towards zero as if each designer had ${ARCH_K} extra average rounds. Co-designers, original architects and pre-visit redesigns all count. In a leave-one-course-out test it cut the error on her rounds against the field by about 2%: small, but it points the right way.</li>`}
    <li>Tried and left out: a gradient-boosting model and a ridge regression on recent form, rest, experience, wind and driving distance against course length. ${F.used === 'kalman' ? 'Neither beat the tracked level on its own in every test season, so they are not used.' : 'The ridge regression beat the tracked level alone in every test season, so it is used.'}</li>
  </ul><div class="eng-t"><div>
    <div class="scroll"><table class="mini-t"><thead><tr><th>Back-test: every round, predicted before the event</th>${R_.map((r) => `<th class="n">${r.season}</th>`).join('')}</tr></thead><tbody>
      <tr><td>Rounds</td>${R_.map((r) => `<td class="n">${r.rounds.toLocaleString()}</td>`).join('')}</tr>
      <tr><td>Picks the better of two players: new</td>${R_.map((r) => `<td class="n"><b>${pc1(r.pick_new)}</b></td>`).join('')}</tr>
      <tr><td>Picks the better of two players: old ratings</td>${R_.map((r) => `<td class="n">${pc1(r.pick_old)}</td>`).join('')}</tr>
      <tr><td>Typical miss, strokes: new</td>${R_.map((r) => `<td class="n"><b>${f2(r.rmse_new)}</b></td>`).join('')}</tr>
      <tr><td>Typical miss, strokes: old ratings</td>${R_.map((r) => `<td class="n">${f2(r.rmse_old)}</td>`).join('')}</tr>
      <tr><td>Rounds inside the 80% range</td>${R_.map((r) => `<td class="n">${pc1(r.cover80)}</td>`).join('')}</tr>
    </tbody></table></div>
    </div><div>
    <div class="scroll"><table class="mini-t"><thead><tr><th>Back-test: pro events simulated beforehand</th><th class="n">New</th><th class="n">Old ratings</th><th class="n">Everyone equal</th></tr></thead><tbody>
      ${['cut', 'top10', 'win'].map((o) => `<tr><td>${{ cut: 'Made the cut', top10: 'Top 10', win: 'Won the event' }[o]} <span class="sub">(Brier score, lower is better)</span></td><td class="n"><b>${f3(E[o + '_new'])}</b></td><td class="n">${f3(E[o + '_old'])}</td><td class="n">${f3(E[o + '_flat'])}</td></tr>`).join('')}
      <tr><td>Share of the possible gain over "everyone equal": made the cut</td><td class="n"><b>${skillShare('cut', 0, 'new')}</b></td><td class="n">${skillShare('cut', 0, 'old')}</td><td class="n">–</td></tr>
    </tbody></table></div>
    ${T.length ? `<div class="scroll"><table class="mini-t mt"><thead><tr><th>Back-test: her score to par, typical miss</th>${T.map((r) => `<th class="n">${r.season}</th>`).join('')}</tr></thead><tbody>
      <tr><td>Her hole-by-hole model</td>${T.map((r) => `<td class="n">${f2(r.mae_old)}</td>`).join('')}</tr>
      <tr><td>Field engine</td>${T.map((r) => `<td class="n">${f2(r.mae_new)}</td>`).join('')}</tr>
      <tr><td>Half of each (used)</td>${T.map((r) => `<td class="n"><b>${f2(r.mae_mix)}</b></td>`).join('')}</tr>
      <tr><td>Rounds</td>${T.map((r) => `<td class="n">${r.rounds}</td>`).join('')}</tr>
    </tbody></table></div>` : ''}
    <p class="hint">Every number above comes from predictions made with only what was known before each event. Golf rounds are noisy, and most players appear here only in the events she played, so no model picks the better of two players much more than 6 times in 10. The new engine's gains over the old ratings are small but go the same way in every season tested, ${mixBest() ? 'and for her own score the half-and-half mix was the best of the three overall' : 'and the table shows how each half did on her own score'}. Its bigger change is honest uncertainty, which is what the cut, top 10 and win chances rest on.</p>
    <p class="hint">Fitted ${esc(SK.built)} on ${mth.rounds.toLocaleString()} rounds by ${mth.players.toLocaleString()} players in ${mth.events} events, by scripts/skill.py.</p>
  </div></div></div>`;
}

/* ---------- against the field (strokes gained vs the field average) ---------- */
function renderField() {
  const F_ = D.field || { rounds: [], status: {} };
  const ids = new Set(cur.ev.map((e) => e.id));
  const rs = F_.rounds.filter((r) => r.sg != null && ids.has(r.id) && rdOk(r.id, r.rn));
  const st = Object.entries(F_.status || {});
  const okN = st.filter(([, v]) => v.ok).length, badN = st.length - okN;
  const box = $('#field-out');
  const cov = st.length ? `<p class="hint">Fields stored for ${okN} events${badN ? `; ${badN} not reachable yet (see raw/field_status.json)` : ''}.</p>` : '';
  if (!rs.length && F_.rounds.length) { $('#fig-sg').innerHTML = $('#field-sum2').innerHTML = ''; box.innerHTML = '<div class="empty">No rounds with field scores in this filter.</div>'; return; }
  if (!rs.length) {
    box.innerHTML = `<div class="empty">No field data stored yet.</div><p class="hint">The weekly update now collects every player's scores (lpga.com, ESPN, GolfBox, Golfstat) for each event she played, about 25 minutes' worth per run. For a one-off backfill, run the GitHub Action by hand with "field minutes" set to 200. This section then shows how many strokes she beats or loses to the field each round, and the predictor uses each hole's real difficulty.</p>${cov}`;
    return;
  }
  const byEv = d3.rollups(rs, (v) => ({ sg: d3.mean(v, (r) => r.sg), n: v.length, players: d3.max(v, (r) => r.n) }), (r) => r.id).map(([id, v]) => ({ e: byId.get(id), ...v })).filter((x) => x.e).sort((a, b) => a.e.d.localeCompare(b.e.d));
  const fig = $('#fig-sg'); const W = fig.clientWidth || 900, H = 300, m = { l: 44, r: 12, t: 12, b: 28 };
  const x = d3.scaleUtc().domain(d3.extent(byEv, (d) => pD(d.e.d))).nice().range([m.l, W - m.r]);
  const lim = Math.max(3, d3.max(byEv, (d) => Math.abs(d.sg))) * 1.1;
  const y = d3.scaleLinear().domain([-lim, lim]).range([H - m.b, m.t]);
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Strokes gained against the field per round, by event">`;
  y.ticks(6).forEach((t) => { svg += `<line class="gl" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"${t === 0 ? ' style="stroke:var(--ink);opacity:.6"' : ''}/><text x="${m.l - 6}" y="${y(t) + 4}" text-anchor="end">${t > 0 ? '+' + t : t}</text>`; });
  x.ticks(W < 520 ? 4 : 8).forEach((t) => { svg += `<text x="${x(t)}" y="${H - 8}" text-anchor="middle">${t.getUTCFullYear()}</text>`; });
  byEv.forEach((d) => { svg += `<circle class="fdot" data-id="${esc(d.e.id)}" cx="${x(pD(d.e.d)).toFixed(1)}" cy="${y(d.sg).toFixed(1)}" r="${(3 + d.n).toFixed(1)}" style="fill:${col(d.e.era)}"><title>${esc(d.e.ev)} ${d.e.d.slice(0, 4)}: ${signed(d.sg)} a round vs the field (${d.n} rounds, ${d.players} players)</title></circle>`; });
  fig.innerHTML = svg + '</svg>';
  fig.querySelectorAll('circle[data-id]').forEach((c) => c.addEventListener('click', () => focusEvent(byId.get(c.dataset.id))));
  const by = d3.rollups(rs, (v) => ({ sg: d3.mean(v, (r) => r.sg), n: v.length }), (r) => TIER_LABEL[TIER_OF(byId.get(r.id))]);
  $('#field-sum2').innerHTML = by.map(([k, v]) => `<div><span class="k">${esc(k)}</span><b class="${v.sg > 0 ? 'u' : ''}">${signed(v.sg)}</b><span class="s">strokes a round vs the field · ${v.n} rounds</span></div>`).join('');
  box.innerHTML = `<p class="hint">Positive means she beat the field average that round. Dot size is the number of rounds.</p>${cov}`;
}

/* =====================================================================
   Fourth pass: stroke-play H2H, hole types vs field, draw, bounce-back,
   course fit 2027, status tracker, live simulation, rankings, Spanish
   ===================================================================== */
const FD = D.field || {};
const noField = (what) => `<div class="empty">Waiting for field data.</div><p class="hint">${what} The weekly update collects every player's scores; run the GitHub Action once with "field minutes" = 200 to backfill.</p>`;

/* ---------- 1. stroke-play head-to-head ---------- */
function strokeH2H(q) {
  const ids = new Set(cur.ev.map((e) => e.id));
  const opp = (FD.h2h || []).map(([name, evs]) => {
    const ev = evs.filter((x) => ids.has(x[0]));
    const t = ev.reduce((a, x) => [a[0] + x[1], a[1] + x[2], a[2] + x[3], a[3] + x[4], a[4] + x[5]], [0, 0, 0, 0, 0]);
    return { name, ev, rounds: t[0], her: t[1], opp: t[2], w: t[3], l: t[4] };
  }).filter((o) => o.rounds);
  if (!(FD.h2h || []).length) return `<h3 class="mt">Stroke play</h3>${noField('Stroke-play head-to-heads compare her round by round with anyone who shared a field with her.')}`;
  const ql = q.toLowerCase();
  const list = (ql ? opp.filter((o) => o.name.toLowerCase().includes(ql)) : opp).sort((a, b) => b.rounds - a.rounds).slice(0, ql ? 25 : 12);
  if (!list.length) return `<h3 class="mt">Stroke play</h3><div class="empty">No stroke-play rounds with that name in this filter.</div>`;
  return `<h3 class="mt">Stroke play${ql ? '' : ': the players she has shared the most rounds with'}</h3><table class="mini-t stack"><thead><tr><th>Player</th><th class="n">Rounds</th><th class="n">Her rounds better–worse–same</th><th class="n">Strokes a round</th><th>Events</th></tr></thead><tbody>${list.map((o) => {
    const diff = (o.opp - o.her) / o.rounds;
    return `<tr><td><b>${esc(o.name)}</b></td><td class="n">${o.rounds}</td><td class="n big">${o.w}–${o.l}–${o.rounds - o.w - o.l}</td><td class="n"><b class="${diff > 0 ? 'u' : ''}">${signed(diff)}</b></td><td>${o.ev.map((x) => [byId.get(x[0]), x]).filter(([e]) => e).sort((a, b) => b[0].d.localeCompare(a[0].d)).map(([e, x], i) => `<div class="sub"${i >= 5 ? ' hidden' : ''}>${esc(e.ev)} ${e.d.slice(0, 4)}: ${x[2]} v ${x[3]}${x[1] > 1 ? ` (${x[1]} rds)` : ''}</div>`).join('')}${o.ev.length > 5 ? `<button type="button" class="linkbtn" onclick="this.parentElement.querySelectorAll('[hidden]').forEach((d) => { d.hidden = false; }); this.remove();">+ ${o.ev.length - 5} more</button>` : ''}</td></tr>`;
  }).join('')}</tbody></table><p class="hint">Strokes a round: positive means she averaged fewer strokes than that player in the rounds they both played.</p>`;
}

/* ---------- 2. hole types vs the field ---------- */
function renderHoleTypes() {
  const box = $('#ht-out');
  const fh = FD.holes || {};
  if (!Object.keys(fh).length) { box.innerHTML = noField('This compares her score on each kind of hole with how the field played the same holes the same day.'); return; }
  const ids = new Set(cur.ev.map((e) => e.id));
  const hs = curHoles().filter((h) => fh[h.id + '|' + h.rn] && fh[h.id + '|' + h.rn][h.hole - 1] != null).map((h) => ({ ...h, fd: h.d - fh[h.id + '|' + h.rn][h.hole - 1] }));
  if (!hs.length) { box.innerHTML = '<div class="empty">No holes with field data in this filter.</div>'; return; }
  const type = (h) => { const c = LEN_CUT[h.par]; if (!h.yd || !c) return `Par ${h.par}${h.yd ? '' : ' (yardage unknown)'}`; return `${h.yd < c[0] ? 'Short' : h.yd < c[1] ? 'Mid-length' : 'Long'} par ${h.par}`; };
  const diffType = (h) => { const f = fh[h.id + '|' + h.rn][h.hole - 1]; return f < -0.1 ? 'Easy holes (field under par)' : f > 0.25 ? 'Hard holes (field +0.25 or worse)' : 'Middle holes'; };
  const rows = (fn) => d3.rollups(hs, (v) => ({ g: -d3.mean(v, (h) => h.fd), n: v.length }), fn).filter(([, v]) => v.n >= 18).sort((a, b) => b[1].g - a[1].g);
  const bars = (title, rs) => { const lim = Math.max(0.15, d3.max(rs, ([, v]) => Math.abs(v.g))) * 1.1; return `<h3>${title}</h3><div class="bars">${rs.map(([k, v]) => { const w = (Math.abs(v.g) / lim) * 50; return `<div class="bar"><span class="lbl">${esc(k)}</span><span class="trk"><span class="mid"></span><span class="fil" style="left:${v.g < 0 ? 50 - w : 50}%;width:${w}%;background:${v.g > 0 ? 'var(--under)' : 'var(--ink)'}"></span></span><span class="num"><b class="${v.g > 0 ? 'u' : ''}">${signed(v.g)}</b> · ${v.n}</span></div>`; }).join('')}</div>`; };
  const tot = -d3.mean(hs, (h) => h.fd);
  box.innerHTML = `<div class="ministats"><div><span class="k">Per hole vs the field</span><b class="${tot > 0 ? 'u' : ''}">${signed(tot)}</b><span class="s">${hs.length.toLocaleString()} holes · ${signed(tot * 18)} a round</span></div></div><div class="grid2 tight"><div>${bars('By hole type', rows(type))}</div><div>${bars('By how hard the field found it', rows(diffType))}${bars('By par', rows((h) => `Par ${h.par}`))}</div></div><p class="hint">Strokes gained against the field average on that hole that day (positive = better than the field), then the number of holes. Groups under 18 holes are hidden.</p>`;
}

/* ---------- 3. morning / afternoon draw ---------- */
function renderDraw() {
  const box = $('#draw-out');
  const ids = new Set(cur.ev.map((e) => e.id));
  const rs = (FD.rounds || []).filter((r) => r.w && ids.has(r.id) && rdOk(r.id, r.rn));
  if (!rs.length) { box.innerHTML = noField('Tee times come from ESPN. This shows whether her half of the draw (early or late) played easier or harder, and how she scored in each.'); return; }
  const g = (w) => { const v = rs.filter((r) => r.w === w); return v.length ? { n: v.length, sg: d3.mean(v, (r) => r.sg), luck: d3.mean(v, (r) => r.g) } : null; };
  const e = g('early'), l = g('late'), luck = d3.sum(rs, (r) => r.g || 0);
  const card = (lab, x) => x ? `<div><span class="k">${lab}</span><b class="${x.sg > 0 ? 'u' : ''}">${signed(x.sg)}</b><span class="s">vs field · ${x.n} rounds · her half played ${x.luck > 0 ? 'easier' : 'harder'} by ${Math.abs(x.luck).toFixed(2)}</span></div>` : '';
  box.innerHTML = `<div class="ministats">${card('Early tee times', e)}${card('Late tee times', l)}<div><span class="k">Draw luck, total</span><b class="${luck > 0 ? 'u' : ''}">${signed(luck)}</b><span class="s">strokes the draw has given her over ${rs.length} rounds</span></div></div><p class="hint">Early and late are the two halves of each round's tee sheet. "Draw luck" is how much better (or worse) her half of the field scored than the other half.</p>`;
}

/* ---------- 4. bounce-back vs the field ---------- */
function renderBounce() {
  const box = $('#bb-out');
  const ids = new Set(cur.ev.map((e) => e.id));
  const b = Object.entries(FD.bounce || {}).filter(([id]) => ids.has(id)).map(([, v]) => v);
  if (!b.length) { box.innerHTML = noField('Bounce-back is a birdie or better straight after a bogey or worse.'); return; }
  const s = b.reduce((a, v) => [a[0] + v.fc, a[1] + v.fb, a[2] + v.hc, a[3] + v.hb], [0, 0, 0, 0]);
  const fr = s[1] / s[0], hr = s[2] ? s[3] / s[2] : null;
  box.innerHTML = `<div class="ministats"><div><span class="k">Her bounce-back rate</span><b>${hr == null ? '–' : pc(hr)}</b><span class="s">${s[3]} of ${s[2]} chances</span></div><div><span class="k">Field, same events</span><b>${pc(fr)}</b><span class="s">${s[1].toLocaleString()} of ${s[0].toLocaleString()} chances</span></div><div><span class="k">Difference</span><b class="${hr > fr ? 'u' : ''}">${hr == null ? '–' : (hr > fr ? '+' : '') + Math.round(100 * (hr - fr)) + ' pts'}</b><span class="s">percentage points</span></div></div><p class="hint">Across ${b.length} events where the field's hole-by-hole cards are stored.</p>`;
}

/* ---------- prediction engine shared by the predictor, course fit and the status tracker ---------- */
function predictCourse({ key, pars, yards, tier, turf, rounds = 4, wx = [] }) {
  const ce = (M.course_effect || {})[key] || 0, K = 6;
  const per = d3.range(1, rounds + 1).map((rn) => d3.sum(pars, (par, i) => {
    const fc = (M.field_course || {})[key + '|' + (i + 1)];
    const x = featJS(par, +yards[i] || null, tier, turf, rn, wx[rn - 1], fc && fc.par === par ? fc.fa : null);
    const hist = histW(M.history[key + '|' + (i + 1)]);
    return dot(x, M.coef.tp) + ce + (hist && hist.par === par ? hist.r / (hist.n + K) : 0);
  }));
  if (!SK) return per;
  const eng = per.map((_, j) => engineRound({ pars, yards, tier, turf, rn: j + 1, wx: wx[j] || null, key }).v);
  const out = per.map((v, j) => (1 - SKB) * v + SKB * eng[j]);
  out.old = per; out.eng = eng;
  return out;
}
/* ---------- the field engine (Dec 2026, scripts/skill.py): every player's level tracked with its uncertainty,
   how hard a course plays for the average LPGA player, and her own adjustments on top. Her score: half this,
   half the hole-by-hole model above (the best of the three in the 2025-26 back-tests). Everything measured
   against the field (cut, finish, the simulator) uses the engine alone. ---------- */
const SK = D.skill && D.skill.her && D.skill.difficulty ? D.skill : null;
const SKB = SK ? (SK.backtest.blend ?? 0.5) : 0;
const wxZ = (w) => (w && w.w !== '' && w.w != null && w.t !== '' && w.t != null ? { wind: (+w.w - 15) / 10, rain: (+w.r || 0) > 2 ? 1 : 0, heat: (+w.t - 22) / 10 } : { wx_na: 1 });
const ydTot = (pars, yards) => (pars && pars.length === 18 && yards && yards.length === 18 && yards.every((y) => +y > 50) ? d3.sum(yards, (y) => +y) : null);
const DGRP = { let: 'tour', college: 'tour', amateur: 'tour', team: 'tour', par: 'card', yd: 'card', yd_na: 'card', warm: 'turf', transition: 'turf', links: 'turf', wind: 'weather', rain: 'weather', heat: 'weather', wx_na: 'weather', late: 'round' };
function courseDiff({ pars, yards, tier, turf, rn, wx }) {   // to par, for the average LPGA-field player
  const C = SK.difficulty, yd = ydTot(pars, yards);
  const v = { [tier]: 1, [turf]: 1, late: rn >= 3 ? 1 : 0, par: d3.sum(pars) - 72, ...(yd ? { yd: Math.max(-6, Math.min(6, (yd - 6500) / 100)) } : { yd_na: 1 }), ...wxZ(wx) };
  const parts = { base: C.coef[0], tour: 0, card: 0, turf: 0, weather: 0, round: 0 };
  C.feats.forEach((f, i) => { parts[DGRP[f]] += (+v[f] || 0) * C.coef[i + 1]; });
  return { v: d3.sum(Object.values(parts)), parts };
}
const HGRP = { let: 'tour', warm: 'turf', transition: 'turf', links: 'turf', yd: 'length', wind: 'weather', heat: 'weather', rain: 'weather', late: 'round' };
function herAdj({ pars, yards, tier, turf, rn, wx, key }) {   // strokes gained: positive = better than her level says
  const P = SK.personal, yd = ydTot(pars, yards);
  const v = { [tier]: 1, [turf]: 1, late: rn >= 3 ? 1 : 0, ...(yd ? { yd: Math.max(-6, Math.min(6, (yd - 6500) / 100)) / 2 } : {}), ...(wx === undefined ? {} : wxZ(wx)) };
  const parts = { general: P.intercept || 0, tour: 0, turf: 0, length: 0, weather: 0, round: 0, course: 0 };
  P.feats.forEach((f, i) => { parts[HGRP[f]] += (+v[f] || 0) * P.coef[i]; });
  const ch = key && P.course[key]; if (ch) parts.course = ch[0];
  return { v: d3.sum(Object.values(parts)), parts, hist: ch };
}
// her edge over the field at a course compared with an ordinary course (turf, length, her history there)
const courseFitRel = (ctx) => { const a = herAdj({ ...ctx, wx: undefined, rn: 1 }); return a.parts.turf + a.parts.length + a.parts.course; };
const herBase = (tour) => SK.her.mu + (SK.personal.intercept || 0) + (tour === 'LET' ? SK.personal.coef[SK.personal.feats.indexOf('let')] : 0);
function engineRound(ctx) { const d_ = courseDiff(ctx), a = herAdj(ctx); return { diff: d_, adj: a, v: d_.v - SK.her.mu - a.v }; }
const herSims = () => (SK ? { herS: SK.her.sd, herR: SK.her.sd_round } : {});
const asRatings = (rows) => rows.map((r) => [-r[0], r[1], r[2]]);
const lvOf = (r) => (Array.isArray(r) ? r[0] : r);
const skCut = new Map();
function herCutChance(ev, tour, fit, n = 400) {   // simulated against a typical field for that tour
  if (!SK || !RT || !RT.events) return null;
  const name = ev.ev || ev.name || '', c = cutRule(name, tour, ev.type); if (!c) return null;
  const ck = `${name}|${tour}|${fit.toFixed(3)}|${n}`; if (skCut.has(ck)) return skCut.get(ck);
  const tf = typicalField(ev, tour); if (!tf) return null;
  const pos = simEvent(tf.ratings, herLvl(tour) - fit, { sd: RT.sd_pro || RT.sd_round, rounds: ev.rounds || 4, cut: c, n, seed: 3 + name.length, ...herSims() });
  const v = Array.from(pos).filter((p) => p > 0).length / n; skCut.set(ck, v); return v;
}
const cutChance = (mu36) => { if (!M.cut) return null; const s2 = M.sd_round * Math.SQRT2; let p = 0, w = 0; for (let k = -40; k <= 40; k++) { const x = mu36 + (k / 10) * s2, wt = Math.exp(-((k / 10) ** 2) / 2); p += wt * sigm(M.cut.b0 + M.cut.b1 * x); w += wt; } return p / w; };

/* ---------- architect fit: does she beat the field by more (or less) than her normal on a designer's courses?
   Every round with a stored field, measured against her normal for that stage of her career; each designer's
   average is pulled towards zero (ARCH_K rounds of zero added), and a course's value is the average over its
   credited designers weighted by rounds. Her own rounds at the course itself are left out, because her course
   history is already in the fit. ARCH_K was picked by a leave-one-course-out back-test (D.arch_bt below). ---------- */
const ARCH_K = 12;
let archRes = null;
function archResiduals() {
  if (archRes) return archRes;
  const A = D.architects || {}, rows = [];
  D.rounds.forEach((r) => { if (!indiv(r)) return; const e = byId.get(r.id), sg = sgRound.get(r.id + '|' + r.rn); if (!e || sg == null) return; rows.push({ e, sg, course: e.course }); });
  const eraM = Object.fromEntries(d3.rollups(rows, (v) => d3.mean(v, (x) => x.sg), (x) => x.e.era));
  archRes = rows.map((x) => ({ ...x, res: x.sg - (eraM[x.e.era] ?? 0), who: A[x.course] ? (A[x.course].all || [A[x.course].a]) : [] }));
  return archRes;
}
const archKeyOf = (name) => { const A = D.architects || {}; if (!name) return null; if (A[name]) return name; const k = ckeyJS(name); return k ? Object.keys(A).find((c) => ckeyJS(c) === k) || null : null; };
function archFit(name, k = ARCH_K) {   // strokes a round better (+) than her normal expected from the course's designers
  if (D.predictor_only) return null;   // tested on Carolina's rounds only
  const course = archKeyOf(name), a = course && D.architects[course];
  if (!a) return null;
  const who = a.all || [a.a], R = archResiduals().filter((x) => x.course !== course);
  const parts = who.map((w) => { const v = R.filter((x) => x.who.includes(w)); const sum = d3.sum(v, (x) => x.res); return { who: w, n: v.length, raw: v.length ? sum / v.length : null, v: sum / (v.length + k) }; }).filter((p) => p.n);
  if (!parts.length) return { v: 0, parts: [], a };
  return { v: d3.sum(parts, (p) => p.v * p.n) / d3.sum(parts, (p) => p.n), parts, a };
}
/* ---------- 5. course fit for the 2027 schedule ---------- */
let fitRows = [];
let fitTour = 'lpga', fitSort = 'date';
function fitEvents(tour) {
  const out = [];
  if (tour === 'lpga' || tour === 'both') ((D.schedule || {}).events || []).forEach((ev, i) => out.push({ ...ev, tour: 'LPGA', tier: 'lpga', val: `__schL${i}` }));
  if (tour === 'epson' || tour === 'both') ((D.schedule_epson || {}).events || []).forEach((ev, i) => out.push({ ...ev, tour: 'Epson', tier: 'lpga', val: `__schP${i}` }));
  if (tour === 'let' || tour === 'both') ((D.schedule_let || {}).events || []).forEach((ev, i) => { if (tour === 'both' && /AIG Women's Open|Evian Championship/.test(ev.ev)) return; out.push({ ...ev, tour: 'LET', tier: 'let', val: `__schE${i}` }); });   // majors appear once, under the LPGA
  return out;
}
function fitRowsFor(evs) {
  const baseFor = (tier) => d3.mean(Object.values(M.courses).filter((c) => c.tier === tier), (c) => predictCourse({ key: '', pars: c.pars, yards: c.yards || [], tier, turf: c.turf, rounds: 2 })[0]) ?? 0;
  const base = { lpga: baseFor('lpga'), let: baseFor('let') || baseFor('lpga') };
  return evs.map((ev) => {
    const key = ckeyJS(ev.course), c = M.courses[key];
    const pars = ev.pars || (c ? c.pars : [4, 4, 3, 4, 5, 4, 3, 4, 5, 4, 4, 3, 4, 5, 4, 3, 4, 5]);
    const yards = ev.yards || (c && c.yards ? c.yards : []);
    const per = predictCourse({ key, pars, yards, tier: ev.tier, turf: ev.turf, rounds: 4 });
    const past = D.events.filter((e) => ckeyJS(e.course) === key && key);
    const basis = c ? (Object.keys(M.field_course || {}).some((k) => k.startsWith(key + '|')) ? 'Her cards + field' : `Her ${c.rounds} rounds here`) : (ev.yards ? 'Estimate (course card, new to her)' : 'Estimate (new course to her)');
    const par = d3.sum(pars);
    const af = archFit(ev.course), av = af ? af.v : 0;
    if (av) per.forEach((v, j) => { per[j] = v - av; });
    const fit = (SK ? courseFitRel({ pars, yards, tier: ev.tier, turf: ev.turf, key }) : base[ev.tier] - per[0] - av) + av;
    return { ev, key, c, per, par, fit, af, basis, past, cut: SK ? herCutChance(ev, ev.tour || (ev.tier === 'let' ? 'LET' : 'LPGA'), fit) : cutChance(per[0] + per[1]) };
  });
}
function renderFit() {
  const box = $('#fit-out');
  if (!M || !D.schedule || !D.schedule.events) { box.innerHTML = '<div class="empty">No 2027 schedule stored.</div>'; return; }
  fitRows = fitRowsFor(fitEvents('lpga'));
  const rows = fitTour === 'lpga' ? fitRows : fitRowsFor(fitEvents(fitTour));
  const sorted = rows.slice().sort(fitSort === 'date' ? (a, b) => (a.ev.d < b.ev.d ? -1 : 1) : (a, b) => b.fit - a.fit);
  const SL = D.schedule_let || {}, S = D.schedule;
  const tag = (r) => (r.ev.type !== 'regular' ? ` · <i>${r.ev.type === 'major' ? 'major' : r.ev.type === 'team' ? 'team event' : 'limited field'}</i>` : '');
  box.innerHTML = `<div class="seg" role="group" aria-label="Tour" id="fit-tour">${[['lpga', 'LPGA 2027'], ['let', 'LET 2027'], ...(((D.schedule_epson || {}).events || []).length ? [['epson', 'Epson 2027']] : []), ['both', 'All']].map(([k, l]) => `<button type="button" data-t="${k}" aria-pressed="${fitTour === k}">${l}</button>`).join('')}</div>
  <div class="seg" role="group" aria-label="Order" id="fit-sort">${[['date', 'Schedule order'], ['fit', 'Best fit first']].map(([k, l]) => `<button type="button" data-s="${k}" aria-pressed="${fitSort === k}">${l}</button>`).join('')}</div>
  <div class="scroll mt"><table class="mini-t fit"><thead><tr><th>Fit</th><th>Dates</th><th>Event</th>${fitTour === 'both' ? '<th>Tour</th>' : ''}<th class="n">Expected round</th><th class="n">Cut chance</th><th>Basis</th><th>Her history</th><th></th></tr></thead><tbody>${sorted.map((r) => `<tr class="${r.ev.type}"><td class="n"><b class="${r.fit > 0 ? 'u' : ''}">${signed(r.fit)}</b></td><td class="sub">${esc(fD(pD(r.ev.d)))}</td><td><b>${esc(r.ev.ev)}</b><div class="sub">${esc(r.ev.course)} · ${esc(r.ev.loc)}${r.ev.pars ? ` · par ${r.par}${r.ev.yards ? `, ${d3.sum(r.ev.yards).toLocaleString()} yd` : ''}` : ''}${tag(r)}</div></td>${fitTour === 'both' ? `<td class="sub">${r.ev.tour}</td>` : ''}<td class="n">${fmtTPx(r.per[0])}<div class="sub">80%: ${rng80(r.per[0])}</div></td><td class="n">${r.cut == null || r.ev.type === 'limited' || r.ev.type === 'team' ? '–' : pc(r.cut)}</td><td class="sub">${esc(r.basis)}${r.af && r.af.parts.length ? `<div title="${esc(r.af.parts.map((p) => `${p.who}: ${signed(p.raw, 2)} a round vs her normal over ${p.n} rounds`).join('; '))}">Designer: ${esc(r.af.a.a)} <b class="${r.af.v > 0 ? 'u' : ''}">${signed(r.af.v, 2)}</b></div>` : r.af ? `<div>Designer: ${esc(r.af.a.a)} (no rounds on their other courses)</div>` : ''}</td><td class="sub">${r.past.map((e) => `${esc(e.pos)} ${e.d.slice(0, 4)}`).join(', ') || '–'}</td><td><button type="button" class="btn sm" data-fit="${esc(r.ev.val)}">Predict</button></td></tr>`).join('')}</tbody></table></div>
  ${SK ? '<p class="hint">Fit is how many strokes a round she should gain (positive) or lose on the field there compared with an ordinary course: her record at the course, how her game has suited its turf and length against everyone else, and how she has played against the field on the same designers\' other courses, each pulled hard towards zero until the evidence is strong. How hard the course plays for everyone does not count, because it hits the whole field. Expected round is her score to par: half the field engine, half her hole-by-hole model. Cut chance is simulated against a typical field for the event. Returning LET venues use historical cards where available. The 80% line under each expected round is where about 8 of 10 of her rounds there should land.</p>' : '<p class="hint">Fit is how many strokes a round better (positive) or worse than her average course on that tour the model expects her to score there, using her record at the course, the field\'s hole difficulty, course length and estimated turf. Returning LET venues use historical cards where available. New courses rely on turf, length and tour, so their fit sits near zero. The 80% line under each expected round is where about 8 of 10 of her rounds there should land.</p>'}
  ${(fitTour === 'epson' || fitTour === 'both') && D.schedule_epson ? '<p class="hint">Epson Tour events use the LPGA set-up in the model, since she has no Epson rounds yet. Cut chances need stored Epson fields, so they show once she has played some Epson events.</p>' : ''}
  <p class="hint">LPGA: <a href="${esc(S.url)}" target="_blank" rel="noopener">${esc(S.src)}</a>.${SL.events ? ` LET: ${esc(SL.note)} Source: <a href="${esc(SL.url)}" target="_blank" rel="noopener">${esc(SL.src)}</a>.` : ''}${D.schedule_epson && D.schedule_epson.events ? ` Epson Tour: <a href="${esc(D.schedule_epson.url)}" target="_blank" rel="noopener">${esc(D.schedule_epson.src)}</a>.` : ''}</p>`;
  box.querySelectorAll('button[data-fit]').forEach((b) => b.addEventListener('click', () => { $('#pr-course').value = b.dataset.fit; loadCourse(); $('#predict').scrollIntoView({ behavior: 'smooth' }); }));
  box.querySelector('#fit-tour').addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (!b) return; fitTour = b.dataset.t; renderFit(); });
  box.querySelector('#fit-sort').addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (!b) return; fitSort = b.dataset.s; renderFit(); });
}
const sdPred = () => (SK && SK.backtest.mix_sd ? Math.max(SK.backtest.mix_sd, M.sd_round) : Math.max(M.sd_round, M.sd_pred || 0));
const rng80 = (v) => `${fmtTPx(v - 1.2816 * sdPred())} … ${fmtTPx(v + 1.2816 * sdPred())}`;
const fmtTPx = (v) => (Math.abs(v) < 0.05 ? 'E' : tp(Math.round(v * 10) / 10));

/* ---------- 6. status tracker: simulate a 2027 LPGA season ---------- */
function initStatus2027() {
  const S = D.schedule; if (!S || !S.events) return;
  $('#st-events').innerHTML = S.events.map((ev, i) => `<label class="chk"><input type="checkbox" data-i="${i}" ${ev.type === 'regular' ? 'checked' : ''}> ${esc(ev.ev.replace(/ pres\. by.*| powered by.*| driven by.*/, ''))} <span class="sub">${esc(fD(pD(ev.d)).replace(/, \d{4}$/, ''))}${ev.type !== 'regular' ? ' · ' + ev.type : ''}</span></label>`).join('');
  $('#st-target').value = S.cme_100th_2026 || 245;
  ['#st-events', '#st-target', '#st-better'].forEach((s) => $(s).addEventListener('change', runStatus));
  $('#st-better').addEventListener('input', () => { $('#st-better-v').textContent = signed(+$('#st-better').value).replace('+0.00', '0'); });
  runStatus();
}
function runStatus() {
  const S = D.schedule; if (!M || !S) return;
  const pick = [...document.querySelectorAll('#st-events input:checked')].map((x) => S.events[+x.dataset.i]);
  const target = +$('#st-target').value || 245, better = +$('#st-better').value;
  // points she earned per made cut in 2026 (LPGA, not the team event)
  const lp = D.events.filter((e) => e.d >= '2026-01-01' && e.era === 'Pro tours' && (e.cat === 'LPGA' || e.cat === 'Major') && !/team/i.test(e.ev));
  const made = (D.cme_by_event || []).filter((x) => x.pts > 0).map((x) => x.pts);
  const madePts = made.length ? made : [5.55, 9.0, 3.2];
  if (!fitRows.length) renderFit();
  const N = 4000; const tot = new Float64Array(N); let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const sims = trackerSims(pick, better);
  const useSims = sims && sims.every(Boolean);
  const cutP = useSims ? sims.map((x) => x.cut) : pick.map((ev) => { const r = fitRows.find((f) => f.ev === ev); const mu = r ? r.per[0] + r.per[1] : 1; return cutChance(mu - 2 * better) ?? 0.35; });
  if (useSims) { for (let s = 0; s < N; s++) { let t = 0; sims.forEach((x) => { t += x.pts[Math.floor(rnd() * x.pts.length)]; }); tot[s] = t; } }
  else { for (let s = 0; s < N; s++) { let t = 0; cutP.forEach((p) => { if (rnd() < p) t += madePts[Math.floor(rnd() * madePts.length)] * Math.exp(0.35 * better); }); tot[s] = t; } }
  const sorted = Array.from(tot).sort((a, b) => a - b), q = (p) => sorted[Math.floor(p * (N - 1))];
  const pIn = sorted.filter((x) => x >= target).length / N;
  const expCuts = d3.sum(cutP);
  $('#st-out').innerHTML = `<div class="ministats"><div><span class="k">Chance to finish top 100</span><b class="${pIn >= 0.5 ? 'u' : ''}">${pc(pIn)}</b><span class="s">needs about ${Math.round(target)} points</span></div><div><span class="k">Projected points</span><b>${Math.round(q(0.5))}</b><span class="s">80% range ${Math.round(q(0.1))}–${Math.round(q(0.9))}</span></div><div><span class="k">Expected cuts made</span><b>${expCuts.toFixed(1)}</b><span class="s">of ${pick.length} starts</span></div><div><span class="k">2026, for comparison</span><b>50.6</b><span class="s">points, 144th; ${lp.filter((e) => e.mc === 'Y').length} cuts made in ${lp.length} starts</span></div></div>
  <p class="hint">${useSims ? `A simulation of ${N.toLocaleString()} seasons. Each start is played 500 times against that event's field (last year's field where it is stored, otherwise a typical one), using every player's rating: she makes the cut when fewer than the cut number are ahead of her after 36 holes, and her finish earns the Race to CME Globe points that position paid in the stored seasons (majors pay more). "Strokes better per round" shifts her level. LET: she is exempt for 2027 as a 2026 winner.` : `A rough simulation (${N.toLocaleString()} seasons). Each start: her cut chance comes from the model's expected 36-hole score at that course; a made cut earns points drawn from what her made cuts earned in 2026 (${madePts.map((x) => x.toFixed(1)).join(', ')}). "Strokes better per round" shifts her scoring and, crudely, the points a made cut is worth. Once field data is stored this will simulate her actual finishing position against each field. LET: she is exempt for 2027 as a 2026 winner.`}</p>`;
}


/* ---------- 2027 status: LET Order of Merit ---------- */
function letRankFor(points) {
  const P = (D.let_oom || {}).points || []; let r = 1; while (r <= P.length && P[r - 1] > points) r++; return r;
}
function initLetTracker() {
  const L = D.let_oom; if (!L || !L.points) { $('#st-tour').hidden = true; return; }
  const H = L.her;
  $('#let-head').innerHTML = `<div class="ministats"><div><span class="k">2027 status</span><b class="u">Exempt</b><span class="s">${esc(H.status_2027)}</span></div>
    <div><span class="k">${L.season} Order of Merit</span><b>${ordinal(H.pos)}</b><span class="s">${H.points.toFixed(2)} points in ${H.starts} starts</span></div>
    <div><span class="k">Her ${L.season} points per start</span><b>${Math.round(H.points / H.starts)}</b><span class="s">most of it from the win</span></div>
    <div><span class="k">Top 4 needed in ${L.season}</span><b>${L.points[3].toLocaleString()}</b><span class="s">top 15: ${L.points[14].toLocaleString()} · top 50: ${L.points[49].toLocaleString()}</span></div></div>`;
  $('#let-paces').innerHTML = [{ label: `Her ${L.season} average`, per: Math.round(H.points / H.starts), who: `${H.points.toFixed(0)} points in ${H.starts} starts` }, ...(L.paces || [])]
    .map((p) => `<button type="button" class="chip" data-per="${p.per}" title="${esc(p.who)}">${esc(p.label)} · ${p.per}</button>`).join('');
  $('#let-paces').addEventListener('click', (e) => { const b = e.target.closest('[data-per]'); if (!b) return; $('#let-per').value = b.dataset.per; runLetTracker(); });
  $('#let-n').addEventListener('input', () => { $('#let-n-v').textContent = $('#let-n').value; runLetTracker(); });
  $('#let-per').addEventListener('input', runLetTracker);
  $('#st-tour').addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (!b) return;
    $('#st-tour').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b));
    $('#st-let').hidden = b.dataset.t !== 'let'; $('#st-lpga').hidden = b.dataset.t !== 'lpga'; if (b.dataset.t === 'let') runLetTracker(); });
  runLetTracker();
}
function runLetTracker() {
  const L = D.let_oom; if (!L) return;
  const n = +$('#let-n').value || 0, per = Math.max(0, +$('#let-per').value || 0), tot = n * per, rk = letRankFor(tot), N = L.points.length;
  const at = (r) => `${(100 * Math.log(Math.max(1, r))) / Math.log(N)}%`;
  const next = (L.marks || []).filter((m) => m.pos < rk).sort((a, b) => b.pos - a.pos)[0];
  const gap = next ? L.points[next.pos - 1] - tot : 0;
  $('#let-out').innerHTML = `<div class="ministats"><div><span class="k">Projected points</span><b>${Math.round(tot).toLocaleString()}</b><span class="s">${n} starts × ${per} points</span></div>
    <div><span class="k">Where that finished in ${L.season}</span><b>${rk > N ? 'outside' : ordinal(rk)}</b><span class="s">on the ${L.season} Order of Merit table</span></div>
    <div><span class="k">${next ? esc(next.label) : 'Top of the list'}</span><b>${next ? '+' + Math.ceil(gap).toLocaleString() : '–'}</b><span class="s">${next ? `more points needed (${Math.ceil(gap / Math.max(1, n))} a start)` : 'already there'}</span></div></div>
    <div class="olybar" role="img" aria-label="LET Order of Merit scale">${(L.marks || []).map((m, i, arr) => `<span class="zone${i ? ' z2' : ''}" style="left:${i ? at(arr[i - 1].pos) : '0%'};width:calc(${at(m.pos)} - ${i ? at(arr[i - 1].pos) : '0%'})">${esc(m.label)}</span>`).join('')}<span class="pin me" style="left:${at(Math.min(rk, N))}"><b>${rk > N ? "outside" : ordinal(rk)}</b></span></div>
    <ul class="hint">${(L.marks || []).filter((m) => m.why).map((m) => `<li><b>${esc(m.label)}:</b> ${esc(m.why)}</li>`).join('')}</ul>
    <p class="hint">Uses the final ${L.season} table as the yardstick; the 2027 lines will move a little. Points per start is an average over every start, missed cuts included: a win is worth several hundred, a missed cut nothing. Sources: <a href="${esc(L.url)}" target="_blank" rel="noopener">${esc(L.source)}</a>; <a href="${esc(L.lpga_link_url)}" target="_blank" rel="noopener">${esc(L.lpga_link_src)}</a>.</p>`;
}
/* ---------- 7. live win / top-10 / cut chances ---------- */
function simulateLive(players, meIdx, holesLeftFn, roundNow, cutDone) {
  const N = 3000; let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const herHole = M ? (M.coef.tp[0] + M.coef.tp[M.features.indexOf('lpga') + 1] + 0.02) : 0.05;
  let win = 0, top10 = 0, cut = 0; const pos = [];
  for (let s = 0; s < N; s++) {
    const tot36 = [], fin = [];
    players.forEach((p, i) => {
      const left = holesLeftFn(p), left36 = Math.max(0, 36 - p.played);
      const mu = i === meIdx ? herHole : 0.06;
      const add = (h) => h * mu + 0.85 * Math.sqrt(h) * gauss();
      const a36 = p.played >= 36 ? 0 : add(left36);
      tot36.push(p.tp36 != null ? p.tp36 : p.tp + a36);
      fin.push(p.tp + a36 + add(Math.max(0, left - left36)));
    });
    let alive = players.map(() => true);
    if (!cutDone && players.length > 70) { const srt = tot36.slice().sort((a, b) => a - b); const line = srt[64]; alive = tot36.map((x) => x <= line); }
    else alive = players.map((p) => !p.cut);
    if (alive[meIdx]) { cut++; const mine = fin[meIdx]; let better = 0; fin.forEach((x, i) => { if (alive[i] && i !== meIdx && x < mine) better++; }); pos.push(better + 1); if (better === 0) win++; if (better < 10) top10++; }
  }
  pos.sort((a, b) => a - b);
  return { cut: cut / N, win: win / N, top10: top10 / N, med: pos.length ? pos[Math.floor(pos.length / 2)] : null };
}

/* ---------- 13. ranking history ---------- */
function renderRankings() {
  const R = D.rankings || {}; let pts = (R.points || []).slice().sort((a, b) => a.date.localeCompare(b.date));
  const box = $('#rank-out'); const fig = $('#fig-rank');
  if (!pts.length) { box.innerHTML = '<div class="empty">No ranking points stored.</div>'; fig.innerHTML = ''; return; }
  const yr = F.year !== 'All' && pts.some((p) => p.date.slice(0, 4) === F.year) ? F.year : null;   // rankings belong to dates, not events, so only the year filter applies
  if (yr) pts = pts.filter((p) => p.date.slice(0, 4) === yr);
  const W = fig.clientWidth || 900, H = 260, m = { l: 52, r: 14, t: 14, b: 28 };
  const x = d3.scaleUtc().domain(yr ? [pD(`${yr}-01-01`), pD(`${+yr + 1}-01-01`)] : [pD('2019-01-01'), pD(`${new Date().getUTCFullYear() + 1}-01-01`)]).range([m.l, W - m.r]);
  const y = d3.scaleLog().domain([1, 2000]).range([m.t, H - m.b]);
  const color = { WAGR: 'var(--gold,#c49a00)', Rolex: 'var(--red,#aa151b)' };
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="World ranking history">`;
  [1, 10, 50, 100, 500, 1000].forEach((t) => { svg += `<line class="gl" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/><text x="${m.l - 6}" y="${y(t) + 4}" text-anchor="end">${t}</text>`; });
  x.ticks(W < 520 ? 4 : 8).forEach((t) => { svg += `<text x="${x(t)}" y="${H - 8}" text-anchor="middle">${yr ? MONTHS[t.getUTCMonth()].slice(0, 3) : t.getUTCFullYear()}</text>`; });
  // labels stay inside the chart and off the line: the first sits left of its dot, the best above, the latest right of its dot or, with no room there, under the line
  const place = (p, ps, best, t) => {
    const px = x(pD(p.date)), w = t.length * 7.2, room = px + 8 + w < W, last = p === ps[ps.length - 1];
    let ax = px + 8, ay = y(p.rank) + 4, end = false;
    if (ps.length > 1 && p === best) { ay = y(p.rank) - 10; if (!room) { ax = px + 6; end = true; } }
    else if (ps.length > 1 && p === ps[0]) { if (px - 8 - w > m.l) { ax = px - 8; end = true; } else ay = y(p.rank) - 10; }
    else if (!room && last) { ax = px + 6; end = true; ay = Math.max(...ps.filter((q) => px - x(pD(q.date)) < w + 10).map((q) => y(q.rank))) + 18; }
    return `<text x="${ax}" y="${ay}" class="lab"${end ? ' style="text-anchor:end"' : ''}>${esc(t)}</text>`;
  };
  d3.groups(pts, (p) => p.system).forEach(([sys, ps]) => {
    if (ps.length > 1) svg += `<path d="${d3.line().x((p) => x(pD(p.date))).y((p) => y(p.rank))(ps)}" fill="none" stroke="${color[sys] || 'var(--ink)'}" stroke-width="2"/>`;
    const best = ps.reduce((a, b) => (b.rank < a.rank ? b : a), ps[0]);
    const lab = new Set([ps[0], ps[ps.length - 1], best]);
    ps.forEach((p) => { svg += `<circle cx="${x(pD(p.date))}" cy="${y(p.rank)}" r="${lab.has(p) ? 5 : 2.5}" fill="${color[sys] || 'var(--ink)'}"><title>${esc(sys)} ${p.rank} · ${esc(p.date)}</title></circle>${lab.has(p) ? place(p, ps, best, `${sys} ${p.rank}${p === best && ps.length > 2 ? ' (best)' : ''}`) : ''}`; });
  });
  fig.innerHTML = svg + '</svg>';
  box.innerHTML = `<p class="hint">Lower is better (log scale): gold is the World Amateur Golf Ranking, red the Rolex Women's World Golf Rankings. ${(R.peaks || []).map((p) => `Peak elsewhere: ${esc(p.system)} No. ${p.rank} (<a href="${esc(p.url)}" target="_blank" rel="noopener">source</a>).`).join(' ')} Sources: ${[...new Map(pts.map((p) => [p.url, p])).values()].map((p) => `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.src)}</a>`).join(' · ')}. The weekly update adds each new Rolex week.</p>`;
}

function renderFieldWidgets() { renderHoleTypes(); renderDraw(); renderBounce(); renderRankings(); }

/* ---------- 12. Spanish version ---------- */
const ES = {
  "Rolex snapshot refresh": "Actualizar la copia del Rolex", "Weekly world ranks come in automatically (LET member list and LPGA.com profiles). The points behind them, which only the Olympic projection uses, come from a snapshot saved in the browser; the current one is from Nov 30, 2026. Refresh it every few months with the bookmark below.": "Los puestos semanales del ranking mundial llegan solos (lista de miembros del LET y perfiles de LPGA.com). Los puntos que hay detrás, que solo usa la proyección olímpica, salen de una copia guardada desde el navegador; la actual es del 30 de noviembre de 2026. Actualízala cada pocos meses con el marcador de abajo.", "Source: rolexrankings.com, by hand": "Fuente: rolexrankings.com, a mano", "2027 LET schedule": "Calendario 2027 del LET", "The LET posts its 2027 calendar in mid to late December. Until then the LET course fit, simulator and hole map use the 2026 calendar.": "El LET publica su calendario de 2027 entre mediados y finales de diciembre. Hasta entonces, el encaje de campos, el simulador y el mapa de hoyos del LET usan el calendario de 2026.", "Source: ladieseuropeantour.com": "Fuente: ladieseuropeantour.com", "Scorecards for new 2027 venues": "Tarjetas de los campos nuevos de 2027", "Some 2027 LPGA courses have no stored pars and yardages (the Nanea Cup's Nanea Golf Club among them), so the hole map and predictor can't show them yet.": "Algunos campos del LPGA de 2027 no tienen pares ni distancias guardados (entre ellos Nanea Golf Club, de la Nanea Cup), así que el mapa de hoyos y el predictor aún no pueden mostrarlos.", "Source: course websites, LPGA tournament pages": "Fuente: webs de los campos, páginas de torneos del LPGA", "College fields hole-by-hole": "Fields universitarios hoyo a hoyo", "19 Wake Forest events (from Clippd) have every player's round totals but no hole-by-hole for the field. The collector re-checks them monthly in case Golfstat or Clippd cards appear.": "19 torneos de Wake Forest (de Clippd) tienen los totales por vuelta de todas las jugadoras, pero no el hoyo a hoyo del field. El recolector los revisa cada mes por si aparecen tarjetas en Golfstat o Clippd.", "Source: Clippd, Golfstat": "Fuente: Clippd, Golfstat", "ANWA 2021 and 2023 hole-by-hole": "ANWA 2021 y 2023 hoyo a hoyo", "Round scores are in; no archived hole-by-hole feed exists for those two years.": "Los resultados por vuelta están; no hay datos hoyo a hoyo archivados de esos dos años.", "Source: Augusta National media office": "Fuente: oficina de prensa de Augusta National", "U.S. Women's Open and R&A Women's Amateur cards": "Tarjetas del U.S. Women's Open y del Women's Amateur de la R&A", "The U.S. Women's Amateur 2024 and 2025 are in hole by hole. Her U.S. Women's Open and R&A Women's Amateur rounds are still round totals.": "El U.S. Women's Amateur de 2024 y 2025 está hoyo a hoyo. Sus vueltas del U.S. Women's Open y del Women's Amateur de la R&A siguen siendo totales.", "Source: USGA and R&A championship scoring": "Fuente: resultados de la USGA y la R&A", "Spanish federation scorecards": "Tarjetas de la federación española", "Still missing: 2019 Sub-16 and Sub-18, 2018–19 Spanish Amateur, 2021 Copa de la Reina qualifying. scripts/fetch_rfeg.py sweeps mitarjeta.golf for them.": "Faltan: Sub-16 y Sub-18 de 2019, Campeonato de España Amateur 2018–19 y la clasificación de la Copa de la Reina 2021. scripts/fetch_rfeg.py las busca en mitarjeta.golf.", "Source: RFEG (mitarjeta.golf)": "Fuente: RFEG (mitarjeta.golf)", "Junior scores, dates and venues": "Resultados, fechas y sedes juveniles", "8 team match-play events have no individual match details, 11 junior events have only her finishing place, and 17 events have no venue (so they are missing from the map and the travel numbers).": "8 torneos por equipos de match play no tienen el detalle de sus partidos, 11 torneos juveniles solo tienen su puesto y 17 torneos no tienen sede (así que faltan en el mapa y en los viajes).", "Source: federation archives, club results pages": "Fuente: archivos federativos, páginas de resultados de clubes", "LET standings and LPGA per-hole stats": "Clasificaciones del LET y estadísticas por hoyo del LPGA", "LPGA season stats now update each week; LET season standings are still typed in by hand, and LPGA round cards lack the per-hole putts, greens and fairways the LET cards carry. Her Race to CME Globe standing at the time of each event is approximate.": "Las estadísticas de temporada del LPGA se actualizan cada semana; las clasificaciones del LET aún se escriben a mano, y las tarjetas del LPGA no traen putts, greens y calles por hoyo como las del LET. Su puesto en la Race to CME Globe en cada torneo es aproximado.", "Source: LET OCS feed, LPGA.com": "Fuente: feed OCS del LET, LPGA.com", "CC vs Sawyer gaps": "Huecos del CC vs Sawyer", "The Forest Creek result and the Pinehurst No. 2 and No. 8 scores are not recorded.": "Faltan el resultado de Forest Creek y los resultados de Pinehurst No. 2 y No. 8.", "Source: you": "Fuente: tú", "Show the list (7 items)": "Ver la lista (7 puntos)", "Show the steps": "Ver los pasos",
  "Update the world rankings by hand": "Actualizar el ranking mundial a mano", "The Rolex Rankings site blocks automated requests, so its full list (with average points, which the Olympic projection needs) comes from your browser. Ranks for LET and LPGA players are collected automatically every week; this adds everyone else and the points.": "La web del Rolex Rankings bloquea las peticiones automáticas, así que su lista completa (con los puntos medios que necesita la proyección olímpica) sale de tu navegador. Los puestos de las jugadoras del LET y del LPGA se recogen solos cada semana; esto añade al resto y los puntos.", "Save Rolex snapshot": "Guardar copia del Rolex",
  'Every opponent': 'Todas las rivales', 'Rounds together': 'Rondas juntas', 'or at least': 'o al menos', 'Find a player': 'Buscar jugadora', 'Last met': 'Último cruce',
  "The week ahead": "La semana que viene", "Her next start on one card: course fit, the field, the simulated result and the forecast once it is within range.": "Su próximo torneo en una tarjeta: encaje del campo, el field, el resultado simulado y la previsión del tiempo cuando esté disponible.", "Part of the game": "Partes del juego", "Where her strokes come from: the LPGA season statistics for every player, with her place on each, and strokes gained against the field in LET events.": "De dónde salen sus golpes: las estadísticas de temporada del LPGA de todas las jugadoras, con su puesto en cada una, y los golpes ganados frente al field en torneos del LET.", "Travel": "Viajes", "How far she travels between events, and whether long trips show up in her first round.": "Cuánto viaja entre torneos y si los viajes largos se notan en su primera vuelta.", "Head-to-head ladder": "Clasificación cara a cara", "The players she has met most, and her record against each in stroke play.": "Las jugadoras con las que más ha coincidido y su balance contra cada una en stroke play.", "Hole map for her next course": "Mapa de hoyos de su próximo campo", "Every hole of her next course, coloured by where the model expects her to gain or lose strokes.": "Cada hoyo de su próximo campo, coloreado según dónde espera el modelo que gane o pierda golpes.", "Course finder": "Buscador de campos", "Pick any course, including the 2027 venues she has never seen, to find the courses she has played that are most like it and how she did there.": "Elige cualquier campo, también las sedes de 2027 que no conoce, para ver los campos jugados que más se le parecen y cómo le fue allí.", "Against the field": "Frente al field", "Situations against the field": "Situaciones frente al field", "How she plays when in contention, near the cut line, in final rounds and after a good or bad round, against her own normal level against the field. Uses every stored field, so it reaches back to college and amateur events.": "Cómo juega cuando está en la pelea, cerca del corte, en las últimas vueltas y tras una buena o mala vuelta, frente a su propio nivel habitual contra el field. Usa todos los fields guardados, así que incluye la universidad y el amateur.", "Opening rounds": "Primeras vueltas", "Final rounds": "Últimas vueltas", "Starting a round inside the top 10": "Empezando una vuelta dentro del top 10", "Starting a round inside the top 3": "Empezando una vuelta dentro del top 3", "Second round, starting near the cut line": "Segunda vuelta, empezando cerca del corte", "The round after a bad one (3+ worse than the field)": "La vuelta tras una mala (3+ peor que el field)", "The round after a great one (3+ better)": "La vuelta tras una muy buena (3+ mejor)", "Career travel between events": "Viajes entre torneos en su carrera", "Travel to these events": "Viajes a estos torneos", "No trips to events in this filter.": "No hay viajes a torneos con este filtro.", "No rounds against a stored field in this filter.": "No hay vueltas frente a un field guardado con este filtro.", "No stroke-play rounds against a stored field in this filter.": "No hay vueltas de stroke play frente a un field guardado con este filtro.", "Not enough rounds with both weather and a stored field in this filter.": "No hay suficientes vueltas con tiempo y field guardados con este filtro.", "No rounds with a known playing group in this filter.": "No hay vueltas con partido conocido con este filtro.", "No pro events with a rated field in this filter.": "No hay torneos profesionales con field valorado con este filtro.", "As a pro": "Como profesional", "Longest hop": "Viaje más largo", "First round against her normal level, by distance travelled": "Primera vuelta frente a su nivel habitual, según la distancia recorrida", "By time zones crossed": "Según husos horarios cruzados", "Latest trips": "Últimos viajes", "To": "A", "From": "Desde", "Distance": "Distancia", "Flight": "Vuelo", "Time zones": "Husos", "Days": "Días", "Round 1 vs field": "Vuelta 1 vs field", "Under 500 km": "Menos de 500 km", "500–3,000 km": "500–3.000 km", "3,000–7,000 km": "3.000–7.000 km", "Over 7,000 km": "Más de 7.000 km", "0–2 time zones": "0–2 husos", "3–5 time zones": "3–5 husos", "6+ time zones": "6+ husos", "Wind": "Viento", "Gusts": "Rachas", "Tee time": "Hora de salida", "Temperature": "Temperatura", "Rain": "Lluvia", "Wind under 15 km/h": "Viento por debajo de 15 km/h", "Wind 15–24 km/h": "Viento 15–24 km/h", "Wind 25 km/h and up": "Viento de 25 km/h o más", "Gusts under 35 km/h": "Rachas por debajo de 35 km/h", "Gusts 35–49 km/h": "Rachas 35–49 km/h", "Gusts 50 km/h and up": "Rachas de 50 km/h o más", "Under 15 °C": "Menos de 15 °C", "15–24 °C": "15–24 °C", "25 °C and up": "25 °C o más", "Dry (under 1 mm)": "Seco (menos de 1 mm)", "Some rain (1–5 mm)": "Algo de lluvia (1–5 mm)", "Wet (5 mm and up)": "Mojado (5 mm o más)", "Early half of the draw": "Primera mitad de las salidas", "Late half of the draw": "Segunda mitad de las salidas", "Met most often": "Más veces enfrentadas", "Her best records": "Sus mejores balances", "Her toughest opponents": "Sus rivales más duras", "Opponent": "Rival", "Rounds": "Vueltas", "She was better": "Ella mejor", "Opponent better": "Rival mejor", "Strokes a round": "Golpes por vuelta", "Most similar courses she has played": "Campos jugados más parecidos", "Likeness": "Parecido", "Her average": "Su media", "vs the field": "vs el field", "Attack": "Atacar", "Steady": "Neutro", "Take care": "Con cuidado", "Course fit": "Encaje del campo", "Next start": "Próximo torneo", "Likely next start": "Probable próximo torneo", "Likely finish if she plays the weekend": "Puesto probable si juega el fin de semana", "Forecast": "Previsión", "Today": "Hoy", "Projection to June 2028": "Proyección a junio de 2028", "Strokes a round better than now": "Golpes por vuelta mejor que ahora", "Starts simulated": "Torneos simulados", "Strokes gained: total": "Golpes ganados: total", "Off the tee": "Desde el tee", "Approach": "Aproximación", "Around the green": "Alrededor del green", "Putting": "Putt", "Driving distance (yd)": "Distancia de drive (yd)", "Greens in regulation": "Greens en regulación", "Sand saves": "Salvadas desde bunker", "Putts per round": "Putts por vuelta", "Scoring average": "Promedio de golpes", "Total": "Total",
  'Field strength: every player in the stored fields is rated (Field strength, in the Field tab). It changes her cut chance, finish and points in the simulator, but not her predicted score, because her rounds show no clear effect of field strength on how she scores.': 'Nivel del field: cada jugadora de los fields guardados tiene una valoración (Nivel del field, en la pestaña Field). Cambia su probabilidad de corte, su puesto y sus puntos en el simulador, pero no su resultado previsto, porque sus vueltas no muestran un efecto claro del nivel del field en cómo puntúa.',
  "Plays an event 3,000 times: her expected level at that course against every player in the field, each with her own rating. Pick one of her next starts once its entry list is out, any 2027 event (using last year's field there, or a typical one), or replay a past field.": "Juega un torneo 3.000 veces: su nivel esperado en ese campo contra cada jugadora del field, cada una con su propia valoración. Elige uno de sus próximos torneos cuando salga la lista de inscritas, cualquier torneo de 2027 (con el field del año pasado o uno típico) o repite un field pasado.", "How strong each of her pro fields was, from a rating of every player in the stored fields, with the world ranking and Race to CME Globe standing at the time.": "Qué nivel tuvo cada uno de sus fields profesionales, a partir de una valoración de cada jugadora de los fields guardados, con el ranking mundial y la posición en la Race to CME Globe de aquel momento.", "Her form, strokes a round better": "Su forma, golpes por vuelta mejor", "Negative means the player is expected to score that many strokes a round better than her.": "Negativo significa que se espera que esa jugadora haga esos golpes por vuelta menos que ella.", "The field:": "El field:", "Ratings are built by the weekly update.": "Las valoraciones las genera la actualización semanal.",
  'Simulate against the field': 'Simular contra el field', 'Field strength': 'Nivel del field', 'Event': 'Torneo', 'Makes the cut': 'Pasa el corte', 'Top 25': 'Top 25', 'Finish if she makes the cut': 'Puesto si pasa el corte', 'Expected CME points': 'Puntos CME esperados', 'Strongest players in the field': 'Las mejores del field', 'Strongest players in that field': 'Las mejores de ese field', 'Player': 'Jugadora', 'vs her a round': 'frente a ella por vuelta', 'Rolex then': 'Rolex entonces', 'CME then': 'CME entonces', 'Head to head with her': 'Cara a cara con ella', 'Her rating in pro fields': 'Su nivel en fields profesionales', 'Her level on the LPGA': 'Su nivel en el LPGA', 'Players rated': 'Jugadoras valoradas', 'Rolex Ranking now': 'Rolex Ranking actual', 'Does a stronger field hurt her score?': '¿Un field más fuerte empeora su resultado?', 'No clear sign': 'Sin señal clara', 'Yes, a little': 'Sí, un poco', 'Field vs average LPGA field': 'Field frente al field medio del LPGA', 'Rolex top 100 in field': 'Top 100 Rolex en el field', 'Her Rolex then': 'Su Rolex entonces', 'Her CME then': 'Su CME entonces', 'Her finish': 'Su puesto', 'Entry list out': 'Lista de inscritas publicada', '2027 LPGA · typical field': 'LPGA 2027 · field típico', 'LET · typical field': 'LET · field típico', 'Replay a past field': 'Repetir un field pasado', 'no cut': 'sin corte', 'everyone plays every round': 'todas juegan todas las vueltas',
  'Career scoreboard': 'Marcador de carrera', 'Latest result': 'Último resultado', 'Latest title': 'Último título', 'Career-low round': 'Mejor vuelta de su carrera',
  'Events': 'Torneos', 'Titles': 'Títulos', 'Top 10s': 'Top 10', 'Cuts made': 'Cortes superados', 'Rounds': 'Vueltas', 'Stroke average': 'Promedio de golpes', 'Low round': 'Mejor vuelta', 'Under-par rounds': 'Vueltas bajo par', 'Match record': 'Balance en match play',
  'All eras': 'Todas las etapas', 'Pro tours': 'Profesional', 'College': 'Universidad', 'Amateur': 'Amateur', 'Junior': 'Junior', 'National team': 'Selección española', 'Year': 'Año', 'All': 'Todos', 'Month': 'Mes', 'Tournament': 'Torneo', 'Reset': 'Restablecer',
  'January': 'Enero', 'February': 'Febrero', 'March': 'Marzo', 'April': 'Abril', 'May': 'Mayo', 'June': 'Junio', 'July': 'Julio', 'August': 'Agosto', 'September': 'Septiembre', 'October': 'Octubre', 'November': 'Noviembre', 'December': 'Diciembre',
  'Jan': 'Ene', 'Feb': 'Feb', 'Mar': 'Mar', 'Apr': 'Abr', 'Jun': 'Jun', 'Jul': 'Jul', 'Aug': 'Ago', 'Sep': 'Sep', 'Oct': 'Oct', 'Nov': 'Nov', 'Dec': 'Dic', 'Total': 'Total',
  'Now': 'Ahora', 'Next start': 'Próximo torneo', 'On this day': 'Tal día como hoy', 'Season standings': 'Clasificaciones de la temporada', 'LET · Order of Merit': 'LET · Orden de Mérito', 'LET · Money list': 'LET · Ganancias', 'LPGA · Race to the CME Globe': 'LPGA · Race to the CME Globe', 'LPGA · Money list': 'LPGA · Ganancias', 'LPGA · Rookie of the Year': 'LPGA · Novata del año', 'LET · Rookie of the Year': 'LET · Novata del año',
  'Live cut-line tracker': 'Corte en directo', 'Check live leaderboard': 'Ver clasificación en directo', 'Season report card': 'Balance de la temporada', 'Season': 'Temporada', 'Avg to par': 'Media respecto al par', 'Birdies per round': 'Birdies por vuelta', 'Best finish': 'Mejor puesto', 'Official money': 'Ganancias oficiales',
  'Tour status': 'Estatus en los circuitos', 'LPGA season stats': 'Estadísticas LPGA de la temporada', 'Stat': 'Estadística', 'Value': 'Valor', 'Rank': 'Puesto', 'World ranking history': 'Evolución en el ranking mundial',
  '2027 course fit': 'Encaje de campos 2027', 'Fit': 'Encaje', 'Dates': 'Fechas', 'Event': 'Torneo', 'Expected round': 'Vuelta prevista', 'Cut chance': 'Prob. de corte', 'Basis': 'Base', 'Her history': 'Su historial', 'Predict': 'Predecir',
  '2027 status tracker': 'Simulador de estatus 2027', 'Points needed (100th)': 'Puntos necesarios (100.ª)', 'Strokes better per round than 2026': 'Golpes mejor por vuelta que en 2026', 'Events (regular full-field events are ticked)': 'Torneos (marcados los de field completo)',
  'Chance to finish top 100': 'Prob. de acabar en el top 100', 'Projected points': 'Puntos previstos', 'Expected cuts made': 'Cortes previstos',
  'Every event, by finish': 'Todos los torneos, por puesto', 'Finish against the field': 'Puesto frente al field', 'Against the field': 'Frente al field', 'No field data stored yet.': 'Aún no hay datos del field.', 'Waiting for field data.': 'Esperando datos del field.',
  'By type of hole': 'Por tipo de hoyo', 'Early or late draw': 'Salida temprana o tardía', 'Bounce-back': 'Reacción tras bogey', 'Every round': 'Todas las vueltas', 'Calendar': 'Calendario',
  'Where she has played': 'Dónde ha jugado', 'World': 'Mundo', 'Europe': 'Europa', 'Asia': 'Asia', 'U.S. states': 'Estados de EE. UU.', 'Country': 'País', 'Course history': 'Historial por campo', 'Course': 'Campo', 'Visits': 'Visitas', 'Date': 'Fecha', 'Finish': 'Puesto', 'To par': 'Al par',
  'Scoring by course and conditions': 'Resultados por campo y condiciones', 'By course length': 'Por longitud del campo', 'By course par': 'Por par del campo', 'By course type': 'Por tipo de campo', 'By weather on the day': 'Por el tiempo del día',
  'Stats breakdown': 'Desglose estadístico', 'Rows': 'Filas', 'Columns': 'Columnas', 'Measure': 'Medida', 'Holes': 'Hoyos', 'All holes': 'Todos los hoyos', 'Par 3s': 'Pares 3', 'Par 4s': 'Pares 4', 'Par 5s': 'Pares 5', 'Strongest': 'Puntos fuertes', 'Weakest': 'Puntos débiles',
  'Hole par': 'Par del hoyo', 'Hole length (for its par)': 'Longitud del hoyo (según su par)', 'Tour / level': 'Circuito / nivel', 'Turf (estimated)': 'Césped (estimado)', 'Round of the event': 'Vuelta del torneo', 'Hole number': 'Número de hoyo', 'Course length': 'Longitud del campo', 'Season (year)': 'Temporada (año)', 'Her earnings that week (pro)': 'Sus ganancias esa semana (pro)', 'Wind (daily max)': 'Viento (máx. diario)', 'Temperature (daily max)': 'Temperatura (máx. diaria)', 'Rain': 'Lluvia', '(none)': '(ninguna)',
  'Average to par per hole': 'Media al par por hoyo', 'Birdie or better %': '% birdie o mejor', 'Par or better %': '% par o mejor', 'Bogey or worse %': '% bogey o peor', 'Double bogey or worse %': '% doble bogey o peor', 'LPGA & majors': 'LPGA y majors',
  'Course predictor': 'Predicción por campo', 'New course (type the card in)…': 'Campo nuevo (introduce la tarjeta)…', 'Tour': 'Circuito', 'LPGA / major': 'LPGA / major', 'Turf': 'Césped', 'Cool-season (bent/poa/rye)': 'Clima templado (agrostis/poa/ray-grass)', 'Transition zone': 'Zona de transición', 'Warm-season (Bermuda/paspalum)': 'Clima cálido (bermuda/paspalum)', 'Links (fescue)': 'Links (festuca)',
  'Start': 'Inicio', 'Course name': 'Nombre del campo', 'Latitude': 'Latitud', 'Longitude': 'Longitud', 'Hole': 'Hoyo', 'Weather': 'Tiempo', 'Wind km/h': 'Viento km/h', 'Max °C': 'Máx. °C', 'Rain mm': 'Lluvia mm', 'Fetch forecast': 'Obtener previsión', 'Prediction': 'Predicción', 'Every event on the 2027 LPGA schedule and the LET schedule, ranked by how well the model expects the course to suit her. Switch tours with the buttons. Press Predict to open a course she knows in the predictor.': 'Cada torneo del calendario 2027 del LPGA y del calendario del LET, ordenado según lo bien que el modelo espera que le encaje el campo. Cambia de circuito con los botones. Pulsa Predecir para abrir en el predictor un campo que ya conoce.', 'LPGA 2027': 'LPGA 2027', 'Both': 'Ambos', 'Estimate (course card, new to her)': 'Estimación (tarjeta del campo, nuevo para ella)', "Fit is how many strokes a round better (positive) or worse than her average course on that tour the model expects her to score there, using her record at the course, the field's hole difficulty, course length and estimated turf. LET courses use their real pars and yardages from the LET's scorecards. New courses rely on turf, length and tour, so their fit sits near zero. The 80% line under each expected round is where about 8 of 10 of her rounds there should land.": 'El encaje es cuántos golpes por vuelta mejor (positivo) o peor que en su campo medio de ese circuito espera el modelo que juegue allí, usando su historial en el campo, la dificultad de los hoyos para el field, la longitud y la hierba estimada. Los campos del LET usan sus pares y yardas reales de las tarjetas del LET. Los campos nuevos dependen de la hierba, la longitud y el circuito, así que su encaje queda cerca de cero. La línea del 80% bajo cada vuelta esperada marca dónde deberían caer unas 8 de cada 10 de sus vueltas allí.', 'The LET has not announced its 2027 schedule yet, so this is the 2026 LET season (venues, pars and yardages from the LET\'s own results feed). Most events return each year; swap in the 2027 list when it is published.': 'El LET aún no ha publicado su calendario de 2027, así que se usa la temporada 2026 (sedes, pares y yardas del feed de resultados del LET). La mayoría de torneos se repiten cada año; cámbialo por la lista de 2027 cuando se publique.', 'Tour': 'Circuito', 'Jump to': 'Ir a', 'Pick a course (any course, including ones she has never played), the tour, the start date and the weather. The model predicts her score each round, her chance of making the cut, and which holes to attack or treat with care. Every 2027 LPGA and LET course is in the list with its date and tour filled in. For a course she has never played, the prediction comes from its card (par and length of each hole), its turf, the tour and the weather, all learned from her other rounds. Who else is playing comes in through the simulator below.': 'Elige un campo (cualquiera, también los que nunca ha jugado), el circuito, la fecha de inicio y la meteorología. El modelo predice su resultado en cada vuelta, su probabilidad de pasar el corte y qué hoyos atacar o tratar con cuidado. Todos los campos del LPGA y del LET de 2027 están en la lista con su fecha y circuito. En un campo que nunca ha jugado, la predicción sale de su tarjeta (par y longitud de cada hoyo), la hierba, el circuito y la meteorología, aprendidos de sus otras vueltas. Quién más juega entra a través del simulador de abajo.', 'Every event on the 2027 LPGA schedule and the LET schedule, in schedule order or ranked by how well the model expects the course to suit her. Press Predict on any row to open that event in the predictor.': 'Cada torneo del calendario 2027 del LPGA y del calendario del LET, en orden del calendario o según lo bien que el modelo espera que le encaje el campo. Pulsa Predecir en cualquier fila para abrir ese torneo en el predictor.', 'Schedule order': 'Orden del calendario', 'Best fit first': 'Mejor encaje primero', '2027 LPGA schedule': 'Calendario LPGA 2027', '2027 LET schedule': 'Calendario LET 2027', 'Jump to a widget': 'Ir a una sección', 'Her status on both tours for 2027. LPGA: pick the events she is likely to play; the tracker simulates the season thousands of times and gives her chance of finishing inside the top 100 on the Race to the CME Globe, which keeps full LPGA membership. LET: she is already exempt, so the question is how high she can climb.': 'Su estatus en ambos circuitos para 2027. LPGA: elige los torneos que probablemente jugará; el simulador repite la temporada miles de veces y calcula su probabilidad de acabar en el top 100 de la Race to the CME Globe, que mantiene la tarjeta completa. LET: ya tiene exención, así que la pregunta es hasta dónde puede subir.', 'LPGA': 'LPGA', 'LET': 'LET', 'Uses the final 2026 table as the yardstick; the 2027 lines will move a little. Points per start is an average over every start, missed cuts included: a win is worth several hundred, a missed cut nothing. Sources:': 'Usa la tabla final de 2026 como referencia; los cortes de 2027 cambiarán algo. Los puntos por torneo son una media de todos los torneos, cortes fallados incluidos: una victoria vale varios cientos y un corte fallado, nada. Fuentes:', 'Find any widget…': 'Buscar cualquier sección…', 'LET starts in 2027': 'Torneos del LET en 2027', 'Points per start': 'Puntos por torneo', '2027 status': 'Estatus 2027', 'Exempt': 'Exenta', 'most of it from the win': 'casi todo de la victoria', 'Projected points': 'Puntos previstos', 'on the 2026 Order of Merit table': 'en la tabla de la Orden de Mérito 2026', 'Top of the list': 'Primera de la lista', 'already there': 'ya lo alcanza', 'outside': 'fuera', 'Top 4 · LPGA card': 'Top 4 · tarjeta del LPGA', 'Top 15 · Q-Series': 'Top 15 · Q-Series', 'Top 50': 'Top 50', 'Top 100': 'Top 100',
  'Exempt for 2027 as a 2026 tournament winner (Hulencourt Women\'s Open).': 'Exenta en 2027 como ganadora de un torneo en 2026 (Hulencourt Women\'s Open).',
  'The top four on the LET points list get LPGA cards (priority category 9, the same as the Epson Tour top 10). A card rolls down to the next player if one of the four already has better LPGA status, but no further than 10th.': 'Las cuatro primeras de la lista de puntos del LET obtienen tarjeta del LPGA (categoría 9, la misma que el top 10 del Epson Tour). Si una de ellas ya tiene mejor estatus, la tarjeta pasa a la siguiente, como mucho hasta la 10.ª.',
  'The top 15 and ties were exempt into LPGA Q-Series (the 2024 rule).': 'Las 15 primeras y empatadas tenían exención para la Q-Series del LPGA (norma de 2024).', 'A strong exemption category for the following LET season.': 'Una buena categoría de exención para la siguiente temporada del LET.',
  'Round 1': 'Vuelta 1', 'Round 2': 'Vuelta 2', 'Round 3': 'Vuelta 3', 'Round 4': 'Vuelta 4', '4 rounds': '4 vueltas', '3 rounds': '3 vueltas', '2 rounds': '2 vueltas', 'Chance to make the cut': 'Prob. de pasar el corte', 'Par': 'Par', 'Yds': 'Yd', 'Field avg': 'Media del field', 'Expected': 'Previsto', 'Birdie chance / bogey chance': 'Prob. birdie / prob. bogey', 'Her record here': 'Su historial aquí', 'Attack': 'Atacar', 'Watch out': 'Cuidado', 'not played': 'no jugado',
  'About the model': 'Sobre el modelo', 'What moves her score (per hole)': 'Qué influye en su resultado (por hoyo)', 'Factor': 'Factor', 'Strokes': 'Golpes', 'Birdie odds': 'Prob. birdie', 'How it was built': 'Cómo se construyó',
  'Scoring patterns': 'Patrones de juego', 'Average to par by hole type': 'Media al par por tipo de hoyo', 'How her holes add up': 'Cómo suman sus hoyos', 'Stats profile': 'Perfil estadístico', 'Profile from hole scores': 'Perfil a partir de los hoyos', 'This filter': 'Este filtro', 'Career': 'Carrera', 'Strokes gained & ball-striking': 'Golpes ganados y juego largo', 'Putts / round': 'Putts / vuelta', 'Greens in reg.': 'Greens en regulación', 'Fairways': 'Calles',
  'Pressure & streaks': 'Presión y rachas', 'Under pressure': 'Bajo presión', 'Birdie streaks': 'Rachas de birdies', 'Longest birdie run': 'Racha de birdies más larga', 'Longest bogey-free': 'Más hoyos sin bogey', 'Most birdies, one round': 'Más birdies en una vuelta', 'Bogey-free rounds': 'Vueltas sin bogey', 'Birdie runs': 'Rachas de birdies',
  'Record book': 'Libro de récords', 'Record': 'Récord', 'Mark': 'Marca', 'Scorecards': 'Tarjetas', 'Share card': 'Compartir tarjeta', 'Round': 'Vuelta', 'Score': 'Resultado', 'Birdies+': 'Birdies+', 'Bogeys+': 'Bogeys+', 'Putts': 'Putts', 'Greens': 'Greens', 'Momentum': 'Inercia', 'Fairway': 'Calle', 'Green': 'Green',
  'Match play': 'Match play', 'Head-to-head finder': 'Cara a cara', 'Opponent': 'Rival', 'Matches': 'Partidos', 'Stroke play': 'Juego por golpes', 'Player': 'Jugadora', 'Result': 'Resultado', 'Her match': 'Su partido', 'Source': 'Fuente',
  'Earnings ladder': 'Escalera de ganancias', 'Ladies European Tour': 'Ladies European Tour', 'Missed cuts': 'Cortes fallados', 'Bag, team and notes': 'Bolsa, equipo y notas', 'In the bag': 'En la bolsa', 'Team': 'Equipo', 'Event notes': 'Notas de torneos',
  'All results': 'Todos los resultados', 'Era': 'Etapa', 'Cut': 'Corte', 'Data': 'Datos', "What's collected": 'Qué datos hay', 'Hole-by-hole': 'Hoyo a hoyo', 'Round scores': 'Resultados por vuelta', 'Match results': 'Resultados de partidos', 'Finish only': 'Solo puesto',
  "Next steps: what's left to pull": 'Próximos pasos: qué falta por conseguir', 'Sources and how this updates': 'Fuentes y actualización', 'Copy summary': 'Copiar resumen', 'Close': 'Cerrar', 'Download PNG': 'Descargar PNG',
  'Records': 'Récords', 'Strokes gained': 'Golpes ganados', 'Make the cut': 'Pasar el corte', 'Top 10': 'Top 10', 'Win': 'Victoria', 'Likely finish': 'Puesto probable', 'Early tee times': 'Salidas tempranas', 'Late tee times': 'Salidas tardías', 'Draw luck, total': 'Suerte en el horario, total',
  'Her bounce-back rate': 'Su tasa de reacción', 'Field, same events': 'Field, mismos torneos', 'Difference': 'Diferencia', 'Per hole vs the field': 'Por hoyo frente al field', 'By hole type': 'Por tipo de hoyo', 'By par': 'Por par', 'By how hard the field found it': 'Por la dificultad para el field',
  'Won': 'Ganado', 'Lost': 'Perdido', 'Halved': 'Empatado', 'Missed cut': 'Corte fallado', 'Professional': 'Profesional',
  // longer notes
  'One season at a time, inside every filter except month. Arrows compare it with the season before.': 'Temporada a temporada, con todos los filtros menos el mes. Las flechas la comparan con la anterior.',
  "Where she stands on each tour's ranking and what it means for next season, with her LPGA season statistics.": 'Su posición en cada circuito y lo que supone para la próxima temporada, con sus estadísticas LPGA.',
  'Every event on the 2027 LPGA schedule, ranked by how well the model expects the course to suit her. Press Predict to open a course she knows in the predictor.': 'Todos los torneos del calendario LPGA 2027, ordenados según lo bien que el modelo cree que le encaja cada campo. Pulsa Predecir para abrir en la predicción un campo que ya conoce.',
  'Pick the events she is likely to play. The tracker simulates the season thousands of times and gives her chance of finishing inside the top 100 on the Race to the CME Globe, which keeps full LPGA membership.': 'Elige los torneos que probablemente jugará. El simulador repite la temporada miles de veces y calcula su probabilidad de acabar en el top 100 de la Race to the CME Globe, que mantiene la tarjeta completa del LPGA.',
  'How much of the field she beat at each event (100% is a win), with dot size showing how big the field was. Click a dot to open the event.': 'Qué parte del field superó en cada torneo (100% es una victoria); el tamaño del punto indica el tamaño del field. Pulsa un punto para abrir el torneo.',
  'Her score each round against the average of everyone else in that round: a true like-for-like measure that takes out course difficulty and weather. Click a dot to open the event.': 'Su resultado en cada vuelta frente a la media del resto de jugadoras ese día: una comparación justa que elimina la dificultad del campo y el tiempo. Pulsa un punto para abrir el torneo.',
  'Cut her hole-by-hole record any two ways: par 3s on warm-season turf, par 5s in the wind, long par 4s on the LPGA. Follows the filters above.': 'Cruza sus datos hoyo a hoyo como quieras: pares 3 en césped de clima cálido, pares 5 con viento, pares 4 largos en el LPGA. Sigue los filtros de arriba.',
  'Pick a course (or type in a new one), the tour, the start date and the weather. The model predicts her score each round, her chance of making the cut, and which holes to attack or treat with care.': 'Elige un campo (o introduce uno nuevo), el circuito, la fecha y el tiempo. El modelo predice su resultado por vuelta, su probabilidad de pasar el corte y qué hoyos atacar o jugar con cuidado.',
  'From every hole with a published scorecard inside the current filters.': 'A partir de cada hoyo con tarjeta publicada dentro de los filtros actuales.',
  'Every professional start, newest at the top. Missed cuts earn nothing and show an empty rung.': 'Cada torneo profesional, el más reciente arriba. Los cortes fallados no cobran y aparecen vacíos.',
  'In rough order of value. Each one names where the data lives.': 'Ordenados aproximadamente por valor. Cada uno indica dónde están los datos.',
  'Events in the current filters by era and the deepest level of data found so far.': 'Torneos de los filtros actuales por etapa y el nivel de detalle de datos encontrado.',
  'Every event with hole-by-hole cards inside the current filters. LET cards add putts, greens, fairways and strokes gained.': 'Cada torneo con tarjetas hoyo a hoyo dentro de los filtros. Las tarjetas del LET añaden putts, greens, calles y golpes ganados.',
};
const ES_RX = [
  [/^([\d,.]+) of ([\d,.]+) opponents · (\d+) rounds she was better, (\d+) worse$/, '$1 de $2 rivales · $3 vueltas mejor ella, $4 peor'],
  [/^Show (\d+) more$/, 'Mostrar $1 más'],
  [/^(\d{4}) LPGA season, against every player with enough rounds$/, "Temporada $1 del LPGA, frente a todas las jugadoras con suficientes vueltas"],
  [/^LET events with strokes gained \((\d+) rounds, against that field\)$/, "Torneos del LET con golpes ganados ($1 vueltas, frente a ese field)"],
  [/^(\d+)\w* of (\d+) · tour median (.+)$/, "$1.ª de $2 · mediana del circuito $3"],
  [/^(\d+) trips · ([\d.]+) times round the world$/, "$1 viajes · $2 vueltas al mundo"],
  [/^about (\d+) hours in the air · (\d+) trips$/, "unas $1 horas de vuelo · $2 viajes"],
  [/^Projected Rolex Ranking, (.+)$/, "Rolex Ranking proyectado, $1"],
  [/^Inside the Paris 2024 line \((\d+)\)$/, "Dentro de la línea de París 2024 ($1)"],
  [/^of 1,500 simulated paths$/, "de 1.500 trayectorias simuladas"],
  [/^plus her (\d+) ranked events still counting$/, "más sus $1 torneos que aún puntúan"],
  [/^(\d+) rounds, her (\d+) vs (\d+) \((.+) a round\)$/, "$1 vueltas, ella $2 frente a $3 ($4 por vuelta)"],
  [/^Next: (.+)$/, "Próximo: $1"],
  [/^(\d+) of (\d+) players are rated better than her; on average the field is ([\d.]+) strokes a round better than her, after a course fit of (\S+) a round\. Field from (.+)\.$/, "$1 de $2 jugadoras tienen mejor valoración que ella; de media el field es $3 golpes por vuelta mejor que ella, tras un encaje del campo de $4 por vuelta. Field: $5."],
  [/^(\d+) of (\d+) players are rated better than her; on average the field is ([\d.]+) strokes a round better than her\. Field from (.+)\.$/, "$1 de $2 jugadoras tienen mejor valoración que ella; de media el field es $3 golpes por vuelta mejor que ella. Field: $4."],
  [/^(\d+) of (\d+) players are rated better than her; on average the field is ([\d.]+) strokes a round worse than her, after a course fit of (\S+) a round\. Field from (.+)\.$/, "$1 de $2 jugadoras tienen mejor valoración que ella; de media el field es $3 golpes por vuelta peor que ella, tras un encaje del campo de $4 por vuelta. Field: $5."],
  [/^(\d+) of (\d+) players are rated better than her; on average the field is ([\d.]+) strokes a round worse than her\. Field from (.+)\.$/, "$1 de $2 jugadoras tienen mejor valoración que ella; de media el field es $3 golpes por vuelta peor que ella. Field: $4."],
  [/^top (\d+) and ties after 36 holes$/, "top $1 y empates tras 36 hoyos"],
  [/^top 10 (\d+%) · win (.+)$/, "top 10 $1 · victoria $2"],
  [/^80% range (.+)$/, "rango del 80% $1"],
  [/^averaged over 3,000 runs, missed cuts as 0$/, "media de 3.000 simulaciones, cortes fallados como 0"],
  [/^strokes a round against the average LPGA field \((\d+) LPGA rounds\)$/, "golpes por vuelta frente al field medio del LPGA ($1 vueltas en el LPGA)"],
  [/^from ([\d,]+) stored field rounds$/, "de $1 vueltas de field guardadas"],
  [/^Race to CME Globe (\d+)\w+$/, "Race to CME Globe: $1.ª"],
  [/^([+−-][\d.]+) strokes a round per 0\.1 stroke stronger field, ± ([\d.]+) \((\d+) rounds\)$/, "$1 golpes por vuelta por cada 0,1 golpes más de nivel del field, ± $2 ($3 vueltas)"],
  [/^(.+) · (\d+) players · strongest: (.+)$/, "$1 · $2 jugadoras · la mejor: $3"],
  [/^(\d+) rounds: she was better (\d+), worse (\d+); (.+) a round$/, "$1 vueltas: ella mejor $2, peor $3; $4 por vuelta"],
  [/^Showing (\d+) of (\d+) events$/, 'Mostrando $1 de $2 torneos'], [/^(\d+) titles in (\d+) events, from Spanish junior champion to Ladies European Tour winner$/, '$1 títulos en $2 torneos, de campeona junior de España a ganadora en el Ladies European Tour'],
  [/^Scoreboard · All eras$/, 'Marcador · Todas las etapas'], [/^(\d+) rounds$/, '$1 vueltas'], [/^(\d+) events$/, '$1 torneos'], [/^Par (\d)$/, 'Par $1'], [/^Round (\d)$/, 'Vuelta $1'], [/^Holes (\d+)–(\d+)$/, 'Hoyos $1–$2'],
];
/* ---------- Spanish: full-page strings (Nov 2026) ---------- */
Object.assign(ES, {
  'numbered finishes': 'puestos numerados', 'no cut events': 'sin torneos con corte', 'no matches in filter': 'sin partidos en el filtro',
  "CC's edge": 'Ventaja de CC', 'Course predictor': 'Predictor por campo', 'Tour': 'Circuito', 'Turf': 'Hierba', 'Start': 'Inicio', 'Weather': 'Meteorología', 'Prediction': 'Predicción', 'Fetch forecast': 'Obtener previsión', 'About the model': 'Sobre el modelo', 'Course name': 'Nombre del campo', 'Latitude': 'Latitud', 'Longitude': 'Longitud',
  'Overview': 'Resumen', 'Results': 'Resultados', 'Stats': 'Estadísticas', 'Vs the field': 'Frente al field', 'Predictor': 'Predictor', 'Scorecards': 'Tarjetas', 'Settings': 'Configuración', 'Dashboard preferences': 'Preferencias del panel', 'Sign in': 'Iniciar sesión', 'Account': 'Cuenta', 'CC vs Sawyer': 'CC contra Sawyer',
  'Every result found since 2012: junior golf in Madrid and across Spain, the Spanish national team, Wake Forest, and her first seasons on the LPGA and LET (1 professional win so far). Filter by era, year, month or tournament; every chart and table below follows.': 'Todos los resultados encontrados desde 2012: golf junior en Madrid y en toda España, la selección española, Wake Forest y sus primeras temporadas en el LPGA y el LET (1 victoria profesional hasta ahora). Filtra por etapa, año, mes o torneo; todos los gráficos y tablas se actualizan.',
  'Top 10': 'Top 10', 'per 18 holes': 'por 18 hoyos', 'won-lost-halved': 'ganados-perdidos-empatados', 'No start announced yet': 'Aún sin torneo anunciado',
  'The tours post her entries a week or two out. Run the updater to check the LET and LPGA feeds.': 'Los circuitos publican sus inscripciones una o dos semanas antes. Ejecuta la actualización para revisar el LET y el LPGA.',
  'Last result:': 'Último resultado:', 'Under-par rounds': 'Vueltas bajo par',
  'During an LPGA week, press the button to see her live position and where the projected cut (65th and ties) sits.': 'Durante una semana del LPGA, pulsa el botón para ver su posición en directo y dónde queda el corte previsto (65.ª y empates).',
  'Arrows compare with 2025; red is better.': 'Las flechas comparan con 2025; el rojo es mejor.', 'pro events only': 'solo torneos profesionales', 'Outside top 100': 'Fuera del top 100',
  'Finished 144th on the Race to the CME Globe; the top 100 keep full membership. Her 2027 category depends on Q-Series and the 2027 priority list.': 'Terminó 144.ª en la Race to the CME Globe; las 100 primeras conservan la tarjeta completa. Su categoría para 2027 depende de la Q-Series y de la lista de prioridad de 2027.',
  "Won the 2026 Hulencourt Women's Open; LET tournament winners are exempt for the following season.": "Ganó el Hulencourt Women's Open 2026; las ganadoras de torneos del LET tienen exención para la temporada siguiente.",
  'Top 60 · Tour Championship': 'Top 60 · Tour Championship', 'Top 100 · full card': 'Top 100 · tarjeta completa',
  "Final 2026 Race to the CME Globe position against the LPGA's status lines (top 100 keep full membership for 2027).": 'Posición final de 2026 en la Race to the CME Globe frente a los cortes de estatus del LPGA (las 100 primeras conservan la tarjeta completa para 2027).',
  'LPGA strokes gained 2026': 'Golpes ganados en el LPGA 2026', 'Off the tee': 'Desde el tee', 'Approach': 'Aproximación', 'Around the green': 'Alrededor del green', 'Putting': 'Putt',
  'Scoring average': 'Promedio de golpes', 'Greens in regulation': 'Greens en regulación', 'Putts per round': 'Putts por vuelta', 'Putts per GIR': 'Putts por green en regulación', 'Rounds in the 60s': 'Vueltas por debajo de 70', 'Sub-par rounds': 'Vueltas bajo par', 'Driving distance': 'Distancia de drive', 'Driving accuracy': 'Precisión desde el tee',
  "Season standings and LPGA season stats copied by hand from the tours' pages; the updater does not refresh these. Edit this file when the tours publish new figures. Sources:": 'Clasificaciones y estadísticas del LPGA copiadas a mano de las webs de los circuitos; la actualización automática no las cambia. Edita este archivo cuando publiquen nuevas cifras. Fuentes:',
  'Road to LA28': 'Camino a LA 2028',
  "Can she make Spain's team for the 2028 Olympics? Qualification runs off the women's world ranking, with country limits. Edit the rankings below as they change; your edits stay in this browser.": '¿Puede entrar en el equipo español para los Juegos de 2028? La clasificación sale del ranking mundial femenino, con límite por país. Edita los rankings de abajo cuando cambien; tus cambios se guardan en este navegador.',
  'Status today': 'Situación hoy', "Ranked high enough, but not among Spain's top two": 'Ranking suficiente, pero no está entre las dos mejores españolas', 'In, if the list were set today': 'Dentro, si la lista se cerrara hoy', 'Outside on both counts for now': 'Por ahora fuera en ambos criterios', 'Spain spot yes; needs a higher world ranking': 'Plaza española sí; necesita mejor ranking mundial', 'Enter her current Rolex ranking': 'Introduce su ranking Rolex actual',
  'Her Rolex ranking': 'Su ranking Rolex', 'Among Spaniards': 'Entre las españolas', 'Ranking needed (Paris benchmark)': 'Ranking necesario (referencia de París)', 'Qualification ends': 'Fin de la clasificación',
  'Where the ranking comes from': 'De dónde sale el ranking', 'Her world ranking is her average points per event over two years, with a minimum divisor of 35. Today that is': 'Su ranking mundial es su media de puntos por torneo en dos años, con un divisor mínimo de 35. Hoy eso es',
  ', which puts her around': ', lo que la sitúa en torno al puesto', 'The catch:': 'El problema:', 'Top 15': 'Top 15', 'Likely qualifying range': 'Rango probable de clasificación',
  'Spanish contenders (Rolex ranking)': 'Aspirantes españolas (ranking Rolex)', 'As of': 'A fecha de', 'Add a player': 'Añadir jugadora', 'reset to stored': 'volver a los datos guardados', 'Player': 'Jugadora', 'Rolex': 'Rolex',
  'The top 15 qualify, up to 4 per country. After that, a country can have at most 2.': 'Se clasifican las 15 primeras, hasta 4 por país. A partir de ahí, un país puede tener como máximo 2.',
  "LPGA and LET results both count, through the world ranking points each event gives. Her CME Globe points and LET Order of Merit position don't count directly.": 'Cuentan los resultados del LPGA y del LET, a través de los puntos de ranking mundial de cada torneo. Sus puntos de la CME Globe y su puesto en la Orden de Mérito del LET no cuentan directamente.',
  'In Paris, Spain sent Carlota Ciganda (ranked 30) and Azahara Muñoz (ranked 109).': 'En París, España llevó a Carlota Ciganda (n.º 30) y Azahara Muñoz (n.º 109).',
  "Women's individual stroke play: 26–29 July 2028, The Riviera Country Club.": 'Individual femenino stroke play: 26–29 de julio de 2028, The Riviera Country Club.',
  "IGF final women's Olympic Golf Ranking, Paris 2024": 'Ranking Olímpico de Golf femenino final de la IGF, París 2024',
  'WAGR full ranking, 2022 week 52 (FSGA copy)': 'Ranking WAGR completo, semana 52 de 2022 (copia de la FSGA)', 'Rolex Rankings weekly ranking': 'Ranking semanal Rolex', '. The weekly update adds each new Rolex week.': '. La actualización semanal añade cada nueva semana del Rolex.',
  'Sep 9 · team': '9 sep · por equipos', '2026, for comparison': '2026, para comparar',
  'Professional: LPGA.com results and scorecards; Ladies European Tour profile and scorecards (OCS feed) with putts, fairways, greens and strokes gained.': 'Profesional: resultados y tarjetas de LPGA.com; perfil y tarjetas del Ladies European Tour (feed OCS) con putts, calles, greens y golpes ganados.',
  'College: Golfstat (2021–23 and the 2023 ANNIKA) and Clippd Scoreboard (2023–25) hole-by-hole; match results from Golfstat match pages and Clippd.': 'Universidad: hoyo a hoyo de Golfstat (2021–23 y el ANNIKA 2023) y Clippd Scoreboard (2023–25); resultados de match play de Golfstat y Clippd.',
  'Amateur, junior and national team: World Amateur Golf Ranking event history; GolfBox (EGA live scoring); RFEG live scoring (mitarjeta.golf); Basque Golf Federation brackets (fvgolf.com); anwagolf.com feeds via the Wayback Machine; ESPN; Madrid and Spanish federation annual reports for non-WAGR junior events.': 'Amateur, junior y selección: historial del World Amateur Golf Ranking; GolfBox (resultados en directo de la EGA); resultados en directo de la RFEG (mitarjeta.golf); cuadros de la Federación Vasca (fvgolf.com); feeds de anwagolf.com vía Wayback Machine; ESPN; memorias anuales de las federaciones madrileña y española para torneos junior fuera del WAGR.',
  'Map: course coordinates in': 'Mapa: coordenadas de los campos en', ', placed by hand at each course;': ', colocadas a mano en cada campo;', 'pins any new course through OpenStreetMap.': 'sitúa cualquier campo nuevo con OpenStreetMap.',
  "(or the \"Update results\" GitHub Action, which runs every Monday and Tuesday). ESPN finds her new LPGA and major starts and lpga.com adds the hole-by-hole; the LET's own feed adds LET starts with putts, greens and strokes gained. Then it rebuilds this page.": '(o la GitHub Action "Update results", que se ejecuta cada lunes y martes). ESPN encuentra sus nuevos torneos del LPGA y majors y lpga.com añade el hoyo a hoyo; el feed del LET añade sus torneos del LET con putts, greens y golpes ganados. Después se reconstruye esta página.',
  'Each dot is one event, placed by final position on a log scale with 1st at the top; a crown marks a title. Hollow dots are missed cuts that still received a ranked place; events with no numbered finish sit in the two bands below. Click a dot to open its scorecard or its row in the results.': 'Cada punto es un torneo, situado por su puesto final en escala logarítmica, con el 1.º arriba; una corona marca un título. Los puntos huecos son cortes fallados con puesto asignado; los torneos sin puesto numérico están en las dos franjas de abajo. Pulsa un punto para abrir su tarjeta o su fila en los resultados.',
  'Missed cut (ranked)': 'Corte fallado (con puesto)', 'Title': 'Título', 'Pro missed cut': 'Corte fallado (pro)', 'Match / team / WD': 'Match / equipos / WD', 'Win': 'Victoria', 'Top 10 finish': 'Top 10',
  'Each dot is one 18-hole score; the line is her rolling average over the previous 10 rounds. Dow Championship team rounds are left out.': 'Cada punto es una vuelta de 18 hoyos; la línea es su media móvil de las 10 vueltas anteriores. Se excluyen las vueltas por equipos del Dow Championship.',
  '10-round average': 'Media de 10 vueltas',
  'Events per month, darker for busier months; gold edges mark a month with a title. Click a month to filter the whole page to it, and again to clear. Faded cells are junior events plotted at an approximate date.': 'Torneos por mes, más oscuro cuantos más torneos; el borde dorado marca un mes con título. Pulsa un mes para filtrar toda la página y otra vez para quitarlo. Las celdas desvaídas son torneos junior con fecha aproximada.',
  'Countries shaded by number of events; every dot is a course she played, gold where she won. Switch between the world, Europe, Asia and U.S. states; click a country or state to zoom in, then a course to list the results played there. Use + and − (or pinch, or Ctrl/⌘ + scroll) to zoom in further and drag to move around.': 'Países sombreados por número de torneos; cada punto es un campo donde jugó, dorado donde ganó. Cambia entre mundo, Europa, Asia y estados de EE. UU.; pulsa un país o estado para acercar y luego un campo para ver sus resultados allí. Usa + y − (o pellizca, o Ctrl/⌘ + rueda) para acercar más y arrastra para moverte.',
  'Zoom in': 'Acercar', 'Zoom out': 'Alejar', 'Reset zoom': 'Restablecer zoom', 'Back to the full view': 'Volver a la vista completa', 'Drag to move': 'Arrastra para mover',
  'Match play': 'Match play', 'Stroke play: the players she has shared the most rounds with': 'Stroke play: las jugadoras con las que más vueltas ha compartido', 'Her rounds better–worse–same': 'Sus vueltas mejor–peor–igual', 'Strokes a round': 'Golpes por vuelta',
  'Strokes a round: positive means she averaged fewer strokes than that player in the rounds they both played.': 'Golpes por vuelta: positivo significa que hizo de media menos golpes que esa jugadora en las vueltas que jugaron ambas.',
  'Match play from her individual matches; stroke play from the stored fields, round by round, for anyone who played the same event.': 'Match play a partir de sus partidos individuales; stroke play a partir de los fields guardados, vuelta a vuelta, con cualquiera que jugara el mismo torneo.',
  'Her individual matches in college team match play and Spanish federation match play. Her match: won, lost, halved, or not completed (the team result was already decided, or play stopped for darkness). Wake Forest column: the team result, in team points.': 'Sus partidos individuales en el match play universitario por equipos y en el match play de la federación española. Su partido: ganado, perdido, empatado o sin terminar (el resultado del equipo ya estaba decidido o se paró por falta de luz). Columna Wake Forest: el resultado del equipo, en puntos.',
  'Not completed': 'Sin terminar', 'Round of 32': 'Dieciseisavos', 'Round of 16': 'Octavos', 'Quarterfinal': 'Cuartos de final', 'Semifinal': 'Semifinal', 'Final': 'Final', 'Opponent': 'Rival', 'Result': 'Resultado', 'Round': 'Ronda', 'Team': 'Equipo', 'Won': 'Ganado', 'Lost': 'Perdido', 'Halved': 'Empatado',
  'no cheque': 'sin premio',
  "Official prize money per start, newest first; the right column is the running total in that tour's currency. Bars are scaled within each currency (red euros, ink dollars). Co-sanctioned LET/LPGA events count once, in dollars.": 'Premios oficiales por torneo, el más reciente primero; la columna derecha es el total acumulado en la moneda de cada circuito. Las barras se escalan dentro de cada moneda (rojo euros, negro dólares). Los torneos co-sancionados LET/LPGA cuentan una vez, en dólares.',
  'Final place as published by the tour or by the World Amateur Golf Ranking, which also ranks players who missed a cut (those rows show MC in the cut column). The tabs split the eras, with national-team events on their own.': 'Puesto final según el circuito o el World Amateur Golf Ranking, que también clasifica a quienes fallan el corte (esas filas muestran MC en la columna del corte). Las pestañas separan las etapas, con la selección aparte.',
  'WAGR event history': 'Historial de torneos del WAGR', 'Madrid regional team': 'Selección de Madrid', 'Match play – details to collect': 'Match play – detalles pendientes', 'Golfstat match play': 'Match play de Golfstat',
  'Team 2nd': 'Equipo 2.º', 'Team 9th': 'Equipo 9.º', 'Team silver': 'Plata por equipos',
  'Every course in the current filters, most-visited first, with her record there and, where scorecards exist, her average on each hole.': 'Cada campo dentro de los filtros, el más visitado primero, con su historial allí y, cuando hay tarjetas, su media en cada hoyo.',
  '6,600 yd and longer': '6.600 yardas o más', 'Links (by course name)': 'Links (por nombre del campo)', "Links courses are picked by name; grass type isn't published by the tours.": 'Los links se identifican por el nombre; los circuitos no publican el tipo de hierba.',
  'No weather stored yet. The updater fills it from Open-Meteo on its next run (scripts/weather.py), then this breaks her scoring down by wind, rain and heat.': 'Aún no hay meteorología guardada. La actualización la añade desde Open-Meteo en su próxima ejecución (scripts/weather.py) y entonces esto desglosa su juego por viento, lluvia y calor.',
  'Average strokes to par per round, then the number of rounds.': 'Media de golpes respecto al par por vuelta y, después, el número de vueltas.',
  "Each cell: average to par per hole, then the number of holes. Red is better than her overall 0.00 across 4,014 holes, dark is worse; cells under 18 holes are left unshaded. Turf is estimated from each course's climate (links by name), because the tours don't publish grass type.": 'Cada celda: media al par por hoyo y número de hoyos. El rojo es mejor que su media global y el oscuro peor; las celdas con menos de 18 hoyos quedan sin sombrear. El tipo de hierba se estima por el clima de cada campo (los links por el nombre), porque los circuitos no lo publican.',
  'Strokes over par per hole. Right of centre is over par, left is under par.': 'Golpes sobre el par por hoyo. A la derecha del centro es sobre par; a la izquierda, bajo par.',
  'Eagle or better': 'Eagle o mejor', 'Birdie': 'Birdie', 'Par': 'Par', 'Bogey': 'Bogey', 'Double bogey +': 'Doble bogey +',
  'The radar is built from hole scores, so it covers every event with a scorecard: college, amateur, LET and LPGA alike. The red shape is the current filter, the dashed one her whole career. Strokes gained, putts, greens and fairways come only from Ladies European Tour cards.': 'El radar se construye con los resultados por hoyo, así que cubre cada torneo con tarjeta: universidad, amateur, LET y LPGA. La forma roja es el filtro actual; la discontinua, toda su carrera. Golpes ganados, putts, greens y calles solo vienen de las tarjetas del Ladies European Tour.',
  'Birdie rate': 'Tasa de birdies', 'Bogey avoidance': 'Evitar bogeys', 'Par 3s': 'Pares 3', 'Par 4s': 'Pares 4', 'Par 5s': 'Pares 5', 'Closing holes': 'Hoyos finales', 'Front nine': 'Primeros nueve', 'Back nine': 'Segundos nueve',
  'Final round vs earlier rounds': 'Última vuelta frente a las anteriores', 'Final-round back nine': 'Segundos nueve de la última vuelta', 'Under par in the final round': 'Bajo par en la última vuelta', 'events where she broke par on the last day': 'torneos en los que bajó del par el último día',
  'Winning final rounds': 'Últimas vueltas ganadoras', 'Extra-hole matches': 'Partidos al hoyo extra', 'won-lost-halved in matches past the 18th': 'ganados-perdidos-empatados en partidos más allá del 18', 'Match-play finals': 'Finales de match play', 'won-lost-halved in championship finals': 'ganados-perdidos-empatados en finales',
  'birdie after a bogey+': 'birdie tras bogey o peor', 'Lowest 18 holes (to par)': 'Mejores 18 hoyos (al par)', 'Lowest 36 holes': 'Mejores 36 hoyos', 'Lowest 54 holes': 'Mejores 54 hoyos', 'Lowest 72 holes': 'Mejores 72 hoyos', 'Most birdies or better in a round': 'Más birdies o mejor en una vuelta',
  'Lowest event total to par': 'Mejor total al par en un torneo', 'Most cuts made in a row': 'Más cortes seguidos', 'Most under-par rounds in a row': 'Más vueltas bajo par seguidas', 'Biggest match-play win': 'Mayor victoria en match play', 'Best LET finish': 'Mejor puesto en el LET', 'Best LPGA finish': 'Mejor puesto en el LPGA', 'Best major finish': 'Mejor puesto en un major',
  'Inside the current filters. Multi-round records use consecutive rounds of one event with a known par.': 'Dentro de los filtros actuales. Los récords de varias vueltas usan vueltas consecutivas de un mismo torneo con par conocido.',
  'Positive means she beat the field average that round. Dot size is the number of rounds.': 'Positivo significa que mejoró la media del field en esa vuelta. El tamaño del punto es el número de vueltas.',
  'This compares her score on each kind of hole with how the field played the same holes the same day. The weekly update collects every player\'s scores; run the GitHub Action once with "field minutes" = 200 to backfill.': 'Compara su resultado en cada tipo de hoyo con cómo jugó el field esos mismos hoyos ese día. La actualización semanal recoge los resultados de todas las jugadoras; ejecuta una vez la GitHub Action con "field minutes" = 200 para completar el histórico.',
  'Tee times come from ESPN. This shows whether her half of the draw (early or late) played easier or harder, and how she scored in each. The weekly update collects every player\'s scores; run the GitHub Action once with "field minutes" = 200 to backfill.': 'Los horarios de salida vienen de ESPN. Muestra si su mitad del cuadro (temprano o tarde) fue más fácil o más difícil y cómo jugó en cada una. La actualización semanal recoge los resultados de todas las jugadoras; ejecuta una vez la GitHub Action con "field minutes" = 200 para completar el histórico.',
  'Bounce-back is a birdie or better straight after a bogey or worse. The weekly update collects every player\'s scores; run the GitHub Action once with "field minutes" = 200 to backfill.': 'La reacción es un birdie o mejor justo después de un bogey o peor. La actualización semanal recoge los resultados de todas las jugadoras; ejecuta una vez la GitHub Action con "field minutes" = 200 para completar el histórico.',
  'limited field': 'field reducido', 'Estimate (new course to her)': 'Estimación (campo nuevo para ella)', 'team event': 'torneo por equipos',
  'Fit is how many strokes a round better (positive) or worse than her average LPGA course the model expects her to score there, using her record at the course, the field\'s hole difficulty, course length and estimated turf. New courses rely on turf and tour only, so their fit sits near zero. Schedule:': 'El encaje es cuántos golpes por vuelta mejor (positivo) o peor que en su campo medio del LPGA espera el modelo que juegue allí, usando su historial en el campo, la dificultad de los hoyos para el field, la longitud y la hierba estimada. Los campos nuevos solo usan hierba y circuito, así que su encaje queda cerca de cero. Calendario:',
  'The Golf News Net, 2027 LPGA Tour schedule (7 Oct 2026)': 'The Golf News Net, calendario del LPGA 2027 (7 oct 2026)',
  'Up to 16 days out it pulls the forecast; further out, the same dates last year. Works on the GitHub Pages copy; in this viewer, type it in.': 'Hasta 16 días antes usa la previsión; más allá, las mismas fechas del año anterior. Funciona en la copia de GitHub Pages; en este visor, escríbelo a mano.',
  'Media del field': 'Media del field', 'Prob. birdie': 'Prob. birdie', 'Par 4 (vs par 3)': 'Par 4 (frente a par 3)', 'Par 5 (vs par 3)': 'Par 5 (frente a par 3)', 'Par 3: +25 yards': 'Par 3: +25 yardas', 'Par 4: +25 yards': 'Par 4: +25 yardas', 'Par 5: +25 yards': 'Par 5: +25 yardas',
  'LPGA & majors (vs college)': 'LPGA y majors (frente a universidad)', 'LET (vs college)': 'LET (frente a universidad)', 'Amateur events (vs college)': 'Torneos amateur (frente a universidad)', 'National team (vs college)': 'Selección (frente a universidad)', 'Links course': 'Campo links', 'Warm-season turf (vs cool)': 'Hierba de clima cálido (frente a fría)', 'Transition-zone turf (vs cool)': 'Hierba de zona de transición (frente a fría)', 'Rounds 3–4 (vs 1–2)': 'Vueltas 3–4 (frente a 1–2)', 'Late tee time': 'Salida tarde', 'Field strength': 'Nivel del field', 'Field strength unknown': 'Nivel del field desconocido',
  'Negative strokes are good. Birdie odds above 1 mean more birdies.': 'Los golpes negativos son buenos. Un multiplicador de birdie mayor que 1 significa más birdies.',
  'Three linked models: strokes to par (ridge regression), and birdie-or-better and bogey-or-worse chances (logistic regression).': 'Tres modelos enlazados: golpes al par (regresión ridge) y probabilidades de birdie o mejor y de bogey o peor (regresión logística).',
  'Courses she has played add a course effect and her hole-by-hole record.': 'Los campos que ya ha jugado añaden un efecto de campo y su historial hoyo a hoyo.',
  'Not in the model: purse size, grass type (only estimated from climate), weather (waits for stored weather; refits each Monday/Tuesday).': 'Fuera del modelo: bolsa de premios, tipo de hierba (solo estimado por el clima), meteorología (espera a tener datos guardados; se reajusta cada lunes/martes).',
  'IN': 'VUELTA', 'OUT': 'IDA', 'Green': 'Green', 'Putts': 'Putts', 'Fairway': 'Calle', 'SG total': 'Golpes ganados', 'Hole': 'Hoyo', 'Yards': 'Yardas', 'Score': 'Resultado',
  'Fairway and green rows: ● hit, ○ missed. Shot-by-shot tracking (ShotLink-style) is not published for her events; these per-hole stats are the finest level available.': 'Filas de calle y green: ● acertado, ○ fallado. El seguimiento golpe a golpe (tipo ShotLink) no se publica para sus torneos; estas estadísticas por hoyo son el máximo detalle disponible.',
  'Running score to par through the event, hole by hole. Red dots are birdies or better, dark dots bogeys or worse; larger dots are eagles and doubles.': 'Resultado acumulado al par durante el torneo, hoyo a hoyo. Los puntos rojos son birdies o mejor; los oscuros, bogeys o peor; los grandes, eagles y dobles.',
  "Golf Reviews Guide, What's In The Bag": "Golf Reviews Guide, What's In The Bag", 'Not on record': 'Sin datos', 'add to raw/notes.json when known': 'añádelo en raw/notes.json cuando se sepa',
  'Add notes, caddies or equipment changes in raw/notes.json; they show here and under the event\'s scorecard.': 'Añade notas, caddies o cambios de material en raw/notes.json; aparecen aquí y bajo la tarjeta del torneo.',
  'Source: Open-Meteo archive': 'Fuente: archivo de Open-Meteo', 'ANWA 2021 and 2023': 'ANWA 2021 y 2023', 'Junior scores and exact dates': 'Resultados junior y fechas exactas', 'Season standings feed': 'Feed de clasificaciones', 'LPGA per-hole stats': 'Estadísticas por hoyo del LPGA', 'Stroke-play fields': 'Fields de stroke play', 'Pro field sizes': 'Tamaño de los fields profesionales',
  'Friendly rounds only. These scores live here and are never mixed into the career numbers.': 'Solo partidas amistosas. Estos resultados viven aquí y nunca se mezclan con los números de su carrera.',
  'Golf head to head': 'Cara a cara en golf', 'Mini golf': 'Minigolf', 'As partners': 'Como pareja', 'Current run': 'Racha actual', 'Average score': 'Resultado medio', 'Best rounds': 'Mejores vueltas', "CC's edge per 18": 'Ventaja de CC por 18 hoyos',
  'strokes per 18 holes, all rounds counted hole for hole': 'golpes por 18 hoyos, contando cada vuelta hoyo a hoyo', 'wins in a row': 'victorias seguidas',
  'Scores scaled to 18 holes; hollow dots are 9 or 11-hole rounds.': 'Resultados escalados a 18 hoyos; los puntos huecos son vueltas de 9 u 11 hoyos.', 'Show scorecard': 'Ver tarjeta', 'Add a round': 'Añadir una vuelta', 'Every round ': 'Todas las vueltas',
  'This copy is read-only. Add rounds in the Claude artifact, or send them to Claude.': 'Esta copia es de solo lectura. Añade vueltas en el artifact de Claude o envíaselas a Claude.',
  'Download rounds': 'Descargar vueltas', 'Save the file as raw/rivalry.json in the code to keep the GitHub copy up to date.': 'Guarda el archivo como raw/rivalry.json en el código para mantener al día la copia de GitHub.',
  'Save round': 'Guardar vuelta', 'Saved.': 'Guardado.', 'Stroke play': 'Stroke play', 'Partners (same side)': 'Pareja (mismo bando)', 'Sawyer caddied': 'Sawyer de caddie', 'Winner': 'Ganador', 'Margin': 'Margen', 'Notes': 'Notas', 'Holes': 'Hoyos', 'Format': 'Formato',
  'Result not recorded': 'Resultado sin anotar', 'Won as partners': 'Ganaron como pareja', 'Played together as a team': 'Jugaron juntos como equipo', 'From the scorecard': 'De la tarjeta', 'From the scorecard (date as written on it).': 'De la tarjeta (fecha tal como está escrita).',
  'Stopped after 11 holes for rain': 'Parada tras 11 hoyos por lluvia', 'Front nine with Mom, Dad and Jake.': 'Primeros nueve con mamá, papá y Jake.', 'With Dad and Caroline': 'Con papá y Caroline', 'Played the back nine first, with Dad and Jake': 'Empezaron por los segundos nueve, con papá y Jake', '72-hole match': 'Partido a 72 hoyos', 'by 1': 'por 1',
  "Women's Western Amateur, round 1": "Women's Western Amateur, vuelta 1", "Women's Western Amateur, round 2": "Women's Western Amateur, vuelta 2",
  'Show all': 'Ver todo', 'Show less': 'Ver menos', 'Close': 'Cerrar', 'Copy summary': 'Copiar resumen', 'Download PNG': 'Descargar PNG', 'Share': 'Compartir',
});
ES_RX.push(
  [/^Updated (.+)$/, 'Actualizado $1'], [/^(\d+) starts × ([\d.]+) points$/, '$1 torneos × $2 puntos'], [/^Where that finished in (\d{4})$/, 'Dónde habría acabado en $1'], [/^(\d{4}) Order of Merit$/, 'Orden de Mérito $1'], [/^Her (\d{4}) points per start$/, 'Sus puntos por torneo en $1'], [/^Top 4 needed in (\d{4})$/, 'Necesario para el top 4 en $1'], [/^top 15: ([\d,]+) · top 50: ([\d,]+)$/, 'top 15: $1 · top 50: $2'], [/^([\d.]+) points in (\d+) starts$/, '$1 puntos en $2 torneos'], [/^more points needed \((\d+) a start\)$/, 'puntos más necesarios ($1 por torneo)'], [/^Her (\d{4}) average · (\d+)$/, 'Su media de $1 · $2'], [/^No\. (\d+) pace · (\d+)$/, 'Ritmo del n.º $1 · $2'], [/^incl\. (\d+) as a pro$/, 'incl. $1 como profesional'], [/^Scoreboard · (.+)$/, (m, x) => `Marcador · ${ES[x] || x}`],
  [/^(\d+)% where a cut applied$/, '$1% donde había corte'], [/^([\d,]+) with scorecards$/, '$1 con tarjeta'], [/^(\d+)% of rounds with a par$/, '$1% de las vueltas con par conocido'],
  [/^Nothing on (\w+) (\d+); the nearest dates$/, (m, mo, d) => `Nada un ${d} de ${(ES[mo] || mo).toLowerCase()}; las fechas más cercanas`],
  [/^(\d{4}) season · as last seen on the LET site$/, 'Temporada $1 · según la última consulta a la web del LET'],
  [/^([\d.]+) points · final (\d{4}) \(top 100 keep full cards\)$/, '$1 puntos · final $2 (las 100 primeras conservan la tarjeta)'],
  [/^([$€][\d,]+) in (\d+) starts$/, '$1 en $2 torneos'], [/^([\d.,]+) points$/, '$1 puntos'], [/^([\d.,]+) pts$/, '$1 pts'],
  [/^As of (\d{4}-\d\d-\d\d)\. Entered by hand from the tours' player pages \(raw\/standings\.json\)\.$/, 'A fecha de $1. Introducido a mano desde las fichas de los circuitos (raw/standings.json).'],
  [/^([▲▼]) ([\d.]+)( pts)? vs (\d{4})$/, '$1 $2$3 frente a $4'], [/^\. As of (\d{4}-\d\d-\d\d)\.$/, '. A fecha de $1.'],
  [/^Spain gets (\d) places? unless 3\+ Spaniards are top 15$/, 'España tiene $1 plazas salvo que 3 o más españolas estén en el top 15'],
  [/^as of (.+)$/, 'a fecha de $1'], [/^to make the top (\d): pass (.+) \((\d+)\)$/, 'para entrar en el top $1: superar a $2 ($3)'],
  [/^the 60th qualifier in (\d{4}) was ranked (\d+)$/, 'la 60.ª clasificada en $1 era la n.º $2'], [/^(\d+) days to go$/, 'faltan $1 días'],
  [/^estimated from her points \(range (\d+)–(\d+)\)$/, 'estimado con sus puntos (rango $1–$2)'],
  [/^\. The Hulencourt win is worth ([\d.]+) of those points today\.$/, '. La victoria en Hulencourt vale hoy $1 de esos puntos.'],
  [/^points fade after 13 weeks and are gone after two years\. On 5 June 2028, when the Olympic list is set, the win will be worth just ([\d.]+) points\. If she earned nothing more, her ranking then would be about (\S+)\. To sit around (\S+) then, she needs an average near ([\d.]+): about (\d+) fresh points over the 2027–28 window if she plays around 40 events \(a win plus a handful of top-20s on the LET, or several top-25s on the LPGA\)\.$/, 'los puntos pierden valor tras 13 semanas y desaparecen a los dos años. El 5 de junio de 2028, cuando se cierre la lista olímpica, la victoria valdrá solo $1 puntos. Si no sumara nada más, su ranking sería entonces aproximadamente el $2. Para estar entonces en torno al $3 necesita una media cercana a $4: unos $5 puntos nuevos en 2027–28 si juega unos 40 torneos (una victoria y varios top 20 en el LET, o varios top 25 en el LPGA).'],
  [/^(\d+) women qualify through the Olympic Golf Ranking, which follows the Rolex Women's World Golf Rankings\. Points count from (.+) to (.+)\.$/, '$1 jugadoras se clasifican por el Ranking Olímpico de Golf, que sigue al ranking mundial Rolex. Los puntos cuentan del $2 al $3.'],
  [/^Spanish players inside the world top (\d+), from the Rolex Rankings of (.+)\. The weekly update refreshes them\. Sources:$/, 'Españolas dentro del top $1 mundial, según el ranking Rolex del $2. La actualización semanal las refresca. Fuentes:'],
  [/^Rolex (\d+) \(best\)$/, 'Rolex $1 (mejor)'],
  [/^Lower is better \(log scale\): gold is the World Amateur Golf Ranking, red the Rolex Women's World Golf Rankings\. Peak elsewhere: Rolex No\. (\d+) \($/, 'Más bajo es mejor (escala logarítmica): dorado es el World Amateur Golf Ranking y rojo el ranking mundial Rolex. Mejor puesto en otros rankings: Rolex n.º $1 ('],
  [/^\)\. Peak elsewhere: AmateurGolf\.com women's ranking No\. (\d+) \($/, '). Mejor puesto en otros rankings: ranking femenino de AmateurGolf.com n.º $1 ('],
  [/^needs about (\d+) points$/, 'necesita unos $1 puntos'], [/^of (\d+) starts$/, 'de $1 torneos'],
  [/^points, (\d+)\w\w; (\d+) cuts made in (\d+) starts$/, 'puntos, puesto $1; $2 cortes superados en $3 torneos'],
  [/^A rough simulation \(([\d,]+) seasons\)\. Each start: her cut chance comes from the model's expected 36-hole score at that course; a made cut earns points drawn from what her made cuts earned in 2026 \((.+)\)\. "Strokes better per round" shifts her scoring and, crudely, the points a made cut is worth\. Once field data is stored this will simulate her actual finishing position against each field\. LET: she is exempt for 2027 as a 2026 winner\.$/, 'Una simulación aproximada ($1 temporadas). En cada torneo, su probabilidad de corte sale del resultado a 36 hoyos que el modelo espera en ese campo; un corte superado suma puntos tomados de lo que sumaron sus cortes de 2026 ($2). "Golpes mejor por vuelta" desplaza su juego y, de forma aproximada, los puntos de cada corte. Cuando haya datos del field, simulará su puesto real frente a cada field. LET: tiene exención para 2027 como ganadora en 2026.'],
  [/^\+ (\d+) more$/, '+ $1 más'], [/^1 hole$/, '1 hoyo'], [/^(\d+) holes$/, '$1 hoyos'], [/^Match round (\d)$/, 'Ronda $1'], [/^Won ([\d.]+)-([\d.]+)$/, 'Ganado $1-$2'], [/^Lost ([\d.]+)-([\d.]+)$/, 'Perdido $1-$2'],
  [/^Up (\d) thru (\d+) \(suspended for darkness\)$/, '$1 arriba tras $2 (suspendido por falta de luz)'], [/^All square thru (\d+) \(not completed\)$/, 'Empatados tras $1 (sin terminar)'],
  [/^(\d+) with scorecards$/, '$1 con tarjeta'], [/^([+−-][\d.]+|E) to par$/, '$1 al par'],
  [/^Average to par on each hole across her (\d+) scorecard rounds here\.$/, 'Media al par en cada hoyo en sus $1 vueltas con tarjeta aquí.'],
  [/^(\d+) courses in this filter she has played more than once\. Venue names come from each event's source, so the same club can appear under two spellings\.$/, '$1 campos de este filtro jugados más de una vez. Los nombres vienen de la fuente de cada torneo, así que un mismo club puede aparecer escrito de dos formas.'],
  [/^Rounds with full yardage \((\d+)\)\.$/, 'Vueltas con yardaje completo ($1).'], [/^Par (\d\d) courses$/, 'Campos de par $1'],
  [/^Par (\d) · (.+)$/, (m, p, t) => `Par ${p} · ${ES[t] || t}`], [/^\(([\d,]+) holes\)$/, '($1 hoyos)'],
  [/^([\d,]+) holes from (\d+) scorecard rounds\.$/, '$1 hoyos de $2 vueltas con tarjeta.'],
  [/^([\d,]+) holes from (\d+) scorecard rounds in this filter\. Outer edge is better on every spoke\. Par-type and closing rows are strokes to par per hole; bounce-back is a birdie or better straight after a bogey or worse\.$/, '$1 hoyos de $2 vueltas con tarjeta en este filtro. El borde exterior es mejor en cada eje. Los ejes por tipo de par y de hoyos finales son golpes al par por hoyo; la reacción es un birdie o mejor justo después de un bogey o peor.'],
  [/^Strokes gained per round against the LET field, (\d+) rounds in this filter: (.+)\. Right of centre is better than the field\.$/, 'Golpes ganados por vuelta frente al field del LET, $1 vueltas en este filtro: $2. A la derecha del centro es mejor que el field.'],
  [/^(\d+) rounds with putts, greens and fairways \(LET cards, including the co-sanctioned Scottish and British Opens\)\. LPGA-only, college and amateur feeds publish hole scores but not these\.$/, '$1 vueltas con putts, greens y calles (tarjetas del LET, incluidos los co-sancionados Scottish y British Open). Las fuentes del LPGA, universidad y amateur publican el resultado por hoyo pero no esto.'],
  [/^to par per round, (\d+) stroke-play events of 3\+ rounds where she played the last round$/, 'al par por vuelta, $1 torneos stroke play de 3+ vueltas en los que jugó la última'],
  [/^vs ([+−-]?[\d.]+)$/, 'frente a $1'], [/^([+−-]?[\d.]+) vs ([+−-]?[\d.]+)$/, '$1 frente a $2'],
  [/^to par per hole, final round vs earlier rounds \(scorecards\)$/, 'al par por hoyo, última vuelta frente a las anteriores (tarjetas)'], [/^to par per hole, closing three vs holes 1–15$/, 'al par por hoyo, tres últimos frente a hoyos 1–15'],
  [/^last-round scores in her (\d+) stroke-play titles of 3\+ rounds$/, 'últimas vueltas en sus $1 títulos stroke play de 3+ vueltas'], [/^of (\d+) scorecards$/, 'de $1 tarjetas'], [/^(\d+) in a row$/, '$1 seguidos'],
  [/^(\d{4}) · last event of the run$/, '$1 · último torneo de la racha'], [/^(\d{4}) · vs (.+)$/, '$1 · frente a $2'],
  [/^Open circles are missed cuts, placed by where she stood after 36 holes \((\d+) in this filter\)\.$/, 'Los círculos huecos son cortes fallados, situados según su puesto tras 36 hoyos ($1 en este filtro).'],
  [/^(\d+) events with a finish but no field size are left out\.$/, 'Se excluyen $1 torneos con puesto pero sin tamaño de field.'], [/^median share beaten · (\d+) events$/, 'mediana del field superado · $1 torneos'],
  [/^strokes a round vs the field · (\d+) rounds?$/, 'golpes por vuelta frente al field · $1 vueltas'], [/^Fields stored for (\d+) events\.$/, 'Fields guardados de $1 torneos.'],
  [/^Her (\d+) rounds? here$/, 'Sus $1 vueltas aquí'], [/^in (\d+) · (\d+) birdies, (\d+) bogeys$/, 'en $1 · $2 birdies, $3 bogeys'],
  [/^rough: from her (\d+) pro cuts \(made (\d+)\) against her 36-hole score$/, 'aproximado: de sus $1 cortes profesionales ($2 superados) según su resultado a 36 hoyos'],
  [/^Fitted on her ([\d,]+) individual holes \((\d+) full rounds\)\. Golf from 2 years ago counts half as much as this week's\.$/, 'Ajustado con sus $1 hoyos individuales ($2 vueltas completas). El golf de hace 2 años cuenta la mitad que el de esta semana.'],
  [/^Round-to-round spread: ±([\d.]+) strokes \(one standard deviation\), which sets the 80% ranges\.$/, 'Variación entre vueltas: ±$1 golpes (una desviación típica), que fija los rangos del 80%.'],
  [/^Round-to-round spread: ±([\d.]+) strokes \(one standard deviation\) inside the data it was fitted on; ±([\d.]+) on rounds it had not seen \(the back-test\)\. The 80% ranges use the wider, out-of-sample figure, so about 8 rounds in 10 should land inside them\. On courses new to her the middle of the range is itself less certain\.$/, 'Variación entre vueltas: ±$1 golpes (una desviación típica) en los datos de ajuste; ±$2 en vueltas que no había visto (la prueba retrospectiva). Los rangos del 80% usan la cifra más amplia, fuera de muestra, así que unas 8 de cada 10 vueltas deberían caer dentro. En campos nuevos para ella, el centro del rango también es menos seguro.'],
  [/^trained only on golf before (\d{4}), then asked to predict her (\d+) rounds in \d{4}\. Typical miss ([\d.]+) strokes a round, against ([\d.]+) for simply using her average \(correlation ([\d.]+)\)\. It predicted ([+−-]?[\d.]+) a round on average; she shot ([+−-]?[\d.]+)\. Birdie rate predicted (\d+)%, actual (\d+)%\.$/, 'entrenado solo con golf anterior a $1 y puesto a predecir sus $2 vueltas siguientes. Error típico de $3 golpes por vuelta, frente a $4 usando simplemente su media (correlación $5). Predijo $6 por vuelta de media; ella hizo $7. Tasa de birdies prevista $8%, real $9%.'],
  [/^Field data: switches on once 200 of her holes have the field's scores \(now (\d+)\); the weekly update collects them\.$/, 'Datos del field: se activan cuando 200 de sus hoyos tengan los resultados del field (ahora $1); la actualización semanal los recoge.'],
  [/^Rebuilt (\d{4}-\d\d-\d\d) by scripts\/model\.py\.$/, 'Reconstruido el $1 con scripts/model.py.'],
  [/^In the bag · (.+) \((.+) win\)$/, 'En la bolsa · $1 (victoria en $2)'], [/^as of (\d{4}) ·$/, 'en $1 ·'], [/^NCAA team champion (\d{4}) ·$/, 'campeona NCAA por equipos $1 ·'],
  [/^(\d+) rounds against each other$/, '$1 vueltas una contra otro'], [/^(\d+) holes · (.+)$/, (m, n, rest) => `${n} hoyos · ${rest.replace('stroke play', 'stroke play').replace('mini golf', 'minigolf').replace('as partners', 'como pareja').replace('Sawyer on the bag', 'Sawyer de caddie').replace(/(\w+) tees/, (x, c) => `barras ${({ Silver: 'plata', Gold: 'oro', Blue: 'azules', White: 'blancas', Black: 'negras', Red: 'rojas' })[c] || c}`)}`],
  [/^(\d+) holes, CC v Sawyer \((\d+)\) · (\d+) holes ([\d.]+) v ([\d.]+) \((\d+)\)$/, '$1 hoyos, CC contra Sawyer ($2) · $3 hoyos $4 contra $5 ($6)'],
  [/^won–lost on the same side · (\d+) more rounds? with no result recorded$/, 'ganados–perdidos en el mismo bando · $1 vuelta más sin resultado anotado'], [/^won–lost on the same side$/, 'ganados–perdidos en el mismo bando'],
  [/^CC \/ Sawyer, 18 holes · Sawyer has caddied (\d+) rounds$/, 'CC / Sawyer, 18 hoyos · Sawyer ha hecho de caddie $1 vueltas'],
  [/^Her (\d+) pro starts have no field size.+$/, 'Sus $1 torneos profesionales no tienen tamaño de field.'],
);
// phrase-level fallbacks for data text (event notes, match lines, chart tooltips)
const ES_PH = [
  [/\bHer matches \(W-L-H ([\d-]+)\)/g, 'Sus partidos (G-P-E $1)'], [/\bHer stroke-play qualifying rounds\b/g, 'Sus vueltas de clasificación stroke play'], [/\bSpain was (\d+)\w\w after stroke play/g, 'España fue $1.ª tras el stroke play'],
  [/\bfoursomes\b/g, 'foursomes'], [/\bsingles\b/g, 'individual'], [/\bfour-balls\b/g, 'four-ball'], [/\bMixed\b/g, 'Mixto'], [/\bDay (\d)\b/g, 'Día $1'], [/\bMatch round (\d)\b/g, 'Ronda $1'],
  [/\bQF\b/g, 'Cuartos'], [/\bSF\b/g, 'Semis'], [/\bBronze\b/g, 'Bronce'], [/\bFlight B\b/g, 'Grupo B'],
  [/\bwon (\d+) holes vs\b/g, 'ganó en el hoyo $1 a'], [/\blost (\d+) holes vs\b/g, 'perdió en el hoyo $1 con'], [/\bwon ([\d&]+|1UP|1 hole|2 holes) vs\b/g, 'ganó $1 a'], [/\blost ([\d&]+|1UP|1 hole|2 holes) vs\b/g, 'perdió $1 con'], [/\bHalved vs\b/g, 'empató con'], [/\bwon vs\b/g, 'ganó a'],
  [/\bWake Forest won\b/g, 'Wake Forest ganó'], [/\bWake Forest lost\b/g, 'Wake Forest perdió'], [/\(w\/ /g, '(con '], [/\bmargin not published\b/g, 'margen no publicado'], [/\(champion\)/g, '(campeona)'],
  [/\bInternational team won\./g, 'Ganó el equipo internacional.'], [/\bContinent of Europe won\./g, 'Ganó Europa Continental.'], [/\bSpain won the title\./g, 'España ganó el título.'], [/\bTeam Spain finished (\d+)\w\w\./g, 'España terminó $1.ª.'],
  [/\bPlayed as an amateur\b/g, 'Jugó como amateur'], [/\bMissed the (\d+)-hole individual cut\b/g, 'Falló el corte individual a $1 hoyos'], [/\bWAGR final place (\d+)/g, 'puesto final WAGR $1'], [/\bWAGR lists\b/g, 'el WAGR indica'],
  [/\b(\d)(st|nd|rd|th) career college win\b/g, '$1.ª victoria universitaria'], [/\bFirst college win\b/g, 'Primera victoria universitaria'], [/\bSecond straight college win\b/g, 'Segunda victoria universitaria seguida'], [/\bwon by (\d+)\b/g, 'ganó por $1'], [/\bWake Forest won the regional\b/g, 'Wake Forest ganó el regional'],
  [/\bRunner-up\b/g, 'Subcampeona'], [/\brunner-up\b/g, 'subcampeona'], [/\bTied second\b/g, 'Empatada en segundo lugar'], [/\bas an amateur\b/g, 'como amateur'], [/\bone shot behind\b/g, 'a un golpe de'], [/\bone behind\b/g, 'a uno de'],
  [/\bExact dates not published in the source; plotted (mid-year|spring)\./g, 'Fechas exactas no publicadas en la fuente; situado a mitad de año.'], [/\bExact dates not published in the source\./g, 'Fechas exactas no publicadas en la fuente.'], [/\bExact dates not in the source\./g, 'Fechas exactas no indicadas en la fuente.'],
  [/\bRound scores not published\./g, 'Vueltas no publicadas.'], [/\bround scores still to collect\b/g, 'faltan las vueltas'], [/\bchampion\b/g, 'campeona'],
  [/\bTeam event: R1\/R3 foursomes, R2\/R4 four-ball; scores are team scores\. Money shown is her half of\b/g, 'Torneo por parejas: V1/V3 foursomes, V2/V4 four-ball; los resultados son de equipo. El premio mostrado es su mitad de'],
  [/\bWeather-shortened to (\d+) holes\b/g, 'Reducido a $1 hoyos por el tiempo'], [/\btop (\d+) & ties earned (\d{4}) LPGA cards\b/g, 'el top $1 y empates obtuvo tarjeta del LPGA $2'], [/\bMoved inside the cut line with a closing (\d+)\b/g, 'Entró en el corte con un $1 final'],
  [/\bEarned (\d{4}) LET card \(top (\d+)\)/g, 'Obtuvo tarjeta del LET $1 (top $2)'], [/\bTop (\d+) advanced to Final Qualifying\b/g, 'Las $1 primeras pasaron a la fase final'],
  [/: (T?\d+) of (\d+) \(beat (\d+)%\)/g, ': $1 de $2 (superó al $3%)'], [/ \(beat (\d+)%\)/g, ' (superó al $1%)'],
  [/([+−-][\d.]+|0\.00) a round vs the field \((\d+) rounds?, (\d+) players\)/g, '$1 por vuelta frente al field ($2 vueltas, $3 jugadoras)'],
  [/\bR(\d) hole (\d+): /g, 'V$1 hoyo $2: '], [/\bdouble bogey or worse\b/g, 'doble bogey o peor'], [/ for the event\b/g, ' en el torneo'],
  [/^(\w+) (\d{4}): no events$/, (m, mo, y) => `${ES[mo] || mo} ${y}: sin torneos`], [/^(\w+) (\d{4}): (\d+) events?(, (\d+) won)?$/, (m, mo, y, n, w, k) => `${ES[mo] || mo} ${y}: ${n} torneos${k ? `, ${k} ganados` : ''}`],
  [/\bPar hole (\d+)/g, 'Par hoyo $1'], [/\bYards hole (\d+)/g, 'Yardas hoyo $1'],
  [/\bShare of the field beaten at each event\b/g, 'Parte del field superada en cada torneo'], [/\bStrokes gained against the field per round, by event\b/g, 'Golpes ganados al field por vuelta, por torneo'], [/\bFinish position at every event over time\b/g, 'Puesto en cada torneo a lo largo del tiempo'], [/\bScore of every individual round over time\b/g, 'Resultado de cada vuelta a lo largo del tiempo'],
  [/\bRunning score to par through the event\b/g, 'Resultado acumulado al par durante el torneo'], [/\bMap of events by country\b/g, 'Mapa de torneos por país'], [/\bAverage to par on each hole\b/g, 'Media al par en cada hoyo'], [/\bWorld ranking history\b/g, 'Evolución en el ranking mundial'],
  [/\bCC and Sawyer scores by round, scaled to 18 holes\b/g, 'Resultados de CC y Sawyer por vuelta, escalados a 18 hoyos'], [/\bWorld ranking scale with Olympic benchmarks\b/g, 'Escala del ranking mundial con las referencias olímpicas'],
  [/\bRace to the CME Globe position (\d+)/g, 'Posición $1 en la Race to the CME Globe'], [/\bPlayer name\b/g, 'Nombre de la jugadora'], [/\bRolex ranking\b/g, 'Ranking Rolex'], [/\bMap view\b/g, 'Vista del mapa'],
];
Object.assign(ES, {"Full fields with hole-by-hole": "Fields completos hoyo a hoyo", "College fields (19 Wake Forest events, from Clippd) and the 2024 Illinois Women's Open are in as round totals. Pro fields have size and round averages only. Run the GitHub Action once with field minutes = 200 to store every player's cards; that switches on the hole-type, early/late and bounce-back cards.": "Los fields universitarios (19 torneos de Wake Forest, de Clippd) y el Illinois Women's Open 2024 están como totales por vuelta. Los fields profesionales solo tienen tamaño y medias por vuelta. Ejecuta una vez la GitHub Action con field minutes = 200 para guardar las tarjetas de todas las jugadoras; eso activa las tarjetas por tipo de hoyo, salida temprana/tardía y reacción tras bogey.", "Source: lpga.com, LET OCS feed, Golfstat, ESPN": "Fuente: lpga.com, feed OCS del LET, Golfstat, ESPN", "Weather": "Meteorología", "Fills itself: scripts/weather.py runs in the Monday/Tuesday Action and adds 40 events a run from Open-Meteo, so the whole career is covered in about four runs.": "Se rellena sola: scripts/weather.py se ejecuta en la Action de lunes y martes y añade 40 torneos por ejecución desde Open-Meteo, así que toda la carrera queda cubierta en unas cuatro ejecuciones.", "Source: Open-Meteo archive": "Fuente: archivo de Open-Meteo", "LPGA Q-Series Stage II": "Q-Series del LPGA, fase II", "Final Qualifying has its four round scores (68-72-71-69). Stage II (Oct 2025) is still finish-only.": "La fase final tiene sus cuatro vueltas (68-72-71-69). La fase II (oct 2025) solo tiene el puesto.", "Source: LPGA qualifying results": "Fuente: resultados de clasificación del LPGA", "USGA and R&A scorecards": "Tarjetas de la USGA y el R&A", "U.S. Women's Open and Women's Amateur cards sit in the USGA's live-scoring app, which keeps no public history. R&A Women's Amateur 2018, 2019, 2022–24 and Girls' Amateur 2017, 2019 are round scores only.": "Las tarjetas del U.S. Women's Open y el Women's Amateur están en la app de resultados de la USGA, que no guarda historial público. El Women's Amateur del R&A 2018, 2019, 2022–24 y el Girls' Amateur 2017 y 2019 solo tienen vueltas.", "Source: USGA and R&A championship scoring": "Fuente: resultados de la USGA y el R&A", "ANWA 2021 and 2023": "ANWA 2021 y 2023", "Round scores are in; no archived hole-by-hole feed exists. Augusta National's media office is the remaining route.": "Las vueltas están; no existe un feed hoyo a hoyo archivado. La oficina de prensa de Augusta National es la vía que queda.", "Source: Augusta National": "Fuente: Augusta National", "Spanish federation scorecards": "Tarjetas de la federación española", "Still missing: 2019 Sub-16 and Sub-18, 2018–19 Spanish Amateur, 2021 Copa de la Reina qualifying. scripts/fetch_rfeg.py sweeps the mitarjeta.golf pages from a home connection.": "Faltan: Sub-16 y Sub-18 de 2019, Campeonato de España Amateur 2018–19 y la clasificación de la Copa de la Reina 2021. scripts/fetch_rfeg.py recorre las páginas de mitarjeta.golf desde una conexión doméstica.", "Source: mitarjeta.golf (RFEG)": "Fuente: mitarjeta.golf (RFEG)", "Junior scores, dates and venues": "Resultados, fechas y sedes junior", "The 2013–2017 Spanish junior titles and Madrid championships have finishes only, and 17 events still have no venue (Madrid championships, Interautonómico team events, the 2019 Match Quadrangular).": "Los títulos junior de España 2013–2017 y los campeonatos de Madrid solo tienen el puesto, y 17 torneos siguen sin sede (campeonatos de Madrid, Interautonómicos por equipos, el Match Quadrangular 2019).", "Source: RFEG and FGM annual reports": "Fuente: memorias de la RFEG y la FGM", "Season standings feed": "Feed de clasificaciones", "Standings and LPGA season stats are typed in by hand (raw/standings.json). The 2026 LET final Order of Merit is \"as last seen\" until the LET posts it.": "Las clasificaciones y estadísticas del LPGA se introducen a mano (raw/standings.json). La Orden de Mérito final del LET 2026 es la última consultada hasta que el LET la publique.", "Source: LET and LPGA stats pages": "Fuente: estadísticas del LET y el LPGA", "LPGA per-hole stats": "Estadísticas por hoyo del LPGA", "Season strokes gained is in; LPGA round cards still lack the per-hole putts, greens and fairways the LET cards carry.": "Los golpes ganados de la temporada están; las tarjetas del LPGA siguen sin putts, greens y calles por hoyo como las del LET.", "Source: LPGA stats feed": "Fuente: estadísticas del LPGA", "Wake Forest won the NCAA team title (first in program history).": "Wake Forest ganó el título NCAA por equipos (el primero de su historia).", "Type a player or school, e.g. Woad or Stanford": "Escribe una jugadora o universidad, p. ej. Woad o Stanford", "e.g. ANNIKA, NCAA, Augusta": "p. ej. ANNIKA, NCAA, Augusta", "e.g. Club de Campo": "p. ej. Club de Campo", "e.g. Pelican Golf Club": "p. ej. Pelican Golf Club", "Won, Lost, CC & Anne won…": "Ganado, perdido, CC y Anne ganaron…", "wind, bets, who chunked it on 18…": "viento, apuestas, quién la pifió en el 18…", "in regulation": "en regulación", "missed": "fallado", "What's collected": "Qué hay recogido", "Next steps: what's left to pull": "Próximos pasos: qué falta por recoger", "Hole-by-hole": "Hoyo a hoyo", "Round scores": "Vueltas", "Match results": "Resultados de match play", "Finish only": "Solo puesto", "Era": "Etapa", "Cut": "Corte", "Data": "Datos", "Source": "Fuente"});
const ES_NOTES = {"Wake Forest won the NCAA team title (first in program history).": "Wake Forest ganó el título NCAA por equipos (el primero de su historia).", "3rd career college win (won by 4).": "3.ª victoria universitaria (ganó por 4).", "4th career college win; Wake Forest won the regional.": "4.ª victoria universitaria; Wake Forest ganó el regional.", "Earned 2026 LET card (top 20)": "Obtuvo la tarjeta del LET 2026 (top 20)", "Exact dates and round scores not published in the source; plotted spring.": "Fechas exactas y vueltas no publicadas en la fuente; situado en primavera.", "First ANWA cut (5th appearance); closing 68 at Augusta National.": "Primer corte en el ANWA (5.ª participación); cerró con 68 en Augusta National.", "First college win; closing 62, program-record 197 (-19).": "Primera victoria universitaria; cerró con 62, récord del programa con 197 (-19).", "Individual runner-up (to Carla Tejedo Mulet).": "Subcampeona individual (tras Carla Tejedo Mulet).", "Madrid regional team runner-up; lost the final 4-1 to Valencia.": "Selección de Madrid subcampeona; perdió la final 4-1 ante Valencia.", "Madrid under-12 champion with 146. Exact dates and course not given in the source; plotted spring.": "Campeona de Madrid sub-12 con 146. Fechas exactas y campo no indicados en la fuente; situado en primavera.", "Missed the 54-hole individual cut (Clippd: CUT); WAGR final place 79.": "Falló el corte individual a 54 hoyos (Clippd: CUT); puesto final WAGR 79.", "Not counted by WAGR; found on Clippd.": "No cuenta para el WAGR; encontrado en Clippd.", "One of four Spanish players; Spain finished 9th (11th edition).": "Una de las cuatro españolas; España terminó 9.ª (11.ª edición).", "One stroke-play round recorded (85); did not reach match play.": "Una vuelta stroke play registrada (85); no llegó al match play.", "Played as an amateur (WAGR-counted).": "Jugó como amateur (cuenta para el WAGR).", "Played as an amateur (low-amateur contention); WAGR lists T36.": "Jugó como amateur (en la pelea por mejor amateur); el WAGR indica T36.", "Retired during round 2 after going out in 42 (+6 through 9). Round 1: 38-41 = 79 off the 10th tee.": "Se retiró en la vuelta 2 tras hacer 42 en la ida (+6 tras 9). Vuelta 1: 38-41 = 79 saliendo por el 10.", "Runner-up (match play). Exact dates not published in the source.": "Subcampeona (match play). Fechas exactas no publicadas en la fuente.", "Runner-up as an amateur, one shot behind Ana Peláez (69-66=135). Final round 69; first round 67 derived from the total.": "Subcampeona como amateur, a un golpe de Ana Peláez (69-66=135). Última vuelta 69; primera vuelta 67 calculada a partir del total.", "Runner-up in the girls' under-16 division, five behind Julia López (142). Round scores not published.": "Subcampeona en la categoría sub-16, a cinco de Julia López (142). Vueltas no publicadas.", "Runner-up to Odette Font (Spanish under-14 championship). Exact dates not published in the source.": "Subcampeona tras Odette Font (campeonato de España sub-14). Fechas exactas no publicadas en la fuente.", "Runner-up, three shots behind Blanca Fernández. Held a few days after the Spanish Sub-16 in Salamanca.": "Subcampeona, a tres golpes de Blanca Fernández. Se jugó pocos días después del Campeonato de España Sub-16 en Salamanca.", "Second straight college win.": "Segunda victoria universitaria seguida.", "Spain won the team silver medal (with Luis Montojo). Honoured with the FGM gold medal for merit. Exact dates not in the source.": "España ganó la plata por equipos (con Luis Montojo). Recibió la medalla de oro al mérito de la FGM. Fechas exactas no indicadas en la fuente.", "Spanish under-10 champion. Exact dates not published in the source; plotted mid-year.": "Campeona de España sub-10. Fechas exactas no publicadas en la fuente; situado a mitad de año.", "Spanish under-12 champion. Exact dates not published in the source; plotted mid-year.": "Campeona de España sub-12. Fechas exactas no publicadas en la fuente; situado a mitad de año.", "Stroke-play qualifying 70-70; won R64 (vs O'Keefe, 19 holes) and R32; lost R16 to Lau 5&4. WAGR final place 9.": "Clasificación stroke play 70-70; ganó en treintaidosavos (a O'Keefe, en el hoyo 19) y dieciseisavos; perdió en octavos con Lau 5&4. Puesto final WAGR 9.", "Team Spain finished 5th.": "España terminó 5.ª.", "Tied second as an amateur (71-71), one behind Lauren Beaudreau in a 92-player field; co-leader with two holes left after a bogey on 16. Hole-by-hole cards and the full field from BlueGolf.": "Segunda empatada como amateur (71-71), a uno de Lauren Beaudreau en un field de 92 jugadoras; colíder a falta de dos hoyos tras un bogey en el 16. Tarjetas hoyo a hoyo y field completo de BlueGolf.", "Tied second in the girls' individual; Spain team silver (660, +12) with Josele Ballester, Álvaro Mueller-Baumgart and Natalia Aseguinolaza.": "Segunda empatada en la individual femenina; plata por equipos para España (660, +12) con Josele Ballester, Álvaro Mueller-Baumgart y Natalia Aseguinolaza.", "Top 45 advanced to Final Qualifying; round scores still to collect (LPGA results PDF).": "Las 45 primeras pasaron a la fase final; faltan las vueltas (PDF de resultados del LPGA).", "Weather-shortened to 72 holes; top 25 & ties earned 2026 LPGA cards. Moved inside the cut line with a closing 69.": "Reducido a 72 hoyos por el tiempo; el top 25 y empates obtuvo tarjeta del LPGA 2026. Entró en el corte con un 69 final.", "Won (stroke-play qualifying 70, then match play).": "Ganó (clasificación stroke play con 70 y después match play).", "Won (stroke-play qualifying, then match play).": "Ganó (clasificación stroke play y después match play).", "Team event: R1/R3 foursomes, R2/R4 four-ball; scores are team scores. Money shown is her half of": "Torneo por parejas: V1/V3 foursomes, V2/V4 four-ball; los resultados son de equipo. El premio mostrado es su mitad de", "First LET win in her third LET start, as a rookie; came from two behind.": "Primera victoria en el LET en su tercer torneo, como novata; remontó dos golpes.", "Played as the 2025 Inkster Award winner; the award's $15,000 went toward Q-School. Won her round-of-64 match on the 19th hole.": "Jugó como ganadora del Inkster Award 2025; los 15.000 $ del premio fueron para la escuela de clasificación. Ganó su partido de treintaidosavos en el hoyo 19.", "Went 4-0-0 for Team International; clinched her singles 1 up over Megha Ganne with six closing pars.": "Hizo 4-0-0 con el equipo Internacional; ganó su individual 1 arriba a Megha Ganne con seis pares finales.", "Part of Spain's silver-medal team with Josele Ballester, Álvaro Mueller-Baumgart and Natalia Aseguinolaza.": "Parte del equipo español de plata con Josele Ballester, Álvaro Mueller-Baumgart y Natalia Aseguinolaza.", "Sawyer caddied for her both stroke-play days at Onwentsia.": "Sawyer le hizo de caddie los dos días de stroke play en Onwentsia.", "T2 as an amateur, one shot behind the winner.": "T2 como amateur, a un golpe de la ganadora."};
ES_PH.unshift([/: missed the cut by (\d+) \((T?\d+) of (\d+) after 36 holes\)/g, ': corte fallado por $1 ($2 de $3 tras 36 hoyos)']);
ES_PH.push(
  [/ & (\w[\w ]*?) beat Sawyer & /g, ' y $1 ganaron a Sawyer y '], [/\bSawyer won by (\d+)/g, 'Sawyer ganó por $1'], [/\bCC won by (\d+)/g, 'CC ganó por $1'], [/\bCC beat Sawyer\b/g, 'CC ganó a Sawyer'], [/\bSawyer beat CC\b/g, 'Sawyer ganó a CC'],
  [/, (\d{4}) · round (\d)$/, ', $1 · vuelta $2'], [/^holes · /, 'hoyos · '],
  [/^Includes her course history here: (better|worse) than expected by ([\d.]+) strokes a round \(shrunk toward zero for small samples\)\.$/, (m, bw, n) => `Incluye su historial en este campo: ${bw === 'better' ? 'mejor' : 'peor'} de lo esperado por ${n} golpes por vuelta (ajustado hacia cero con pocas vueltas).`],
  [/, (\d{4}) · round (\d)$/, ', $1 · vuelta $2'], [/^holes · /, 'hoyos · '],
  [/\bUp (\d) thru (\d+) \(suspended for darkness\)/g, '$1 arriba tras $2 (suspendido por falta de luz)'], [/\bAll square thru (\d+) \(not completed\)/g, 'empatados tras $1 (sin terminar)'],
  [/^Halved · /, 'Empate · '], [/^1 hole · /, '1 hoyo · '], [/(\d)th-(\d)th\b/g, '$1.º-$2.º'], [/\bRound of 32\b/g, 'Dieciseisavos'], [/\bRound of 16\b/g, 'Octavos'], [/\bQuarterfinal\b/g, 'Cuartos de final'], [/\bfinal individual\b/g, 'final individual'],
  [/\bwon 1 hole a\b/g, 'ganó 1 arriba a'], [/\bganó 1 hole a\b/g, 'ganó por 1 hoyo a'], [/\bperdió 1 hole con\b/g, 'perdió por 1 hoyo con'], [/\bperdió 2 holes con\b/g, 'perdió por 2 hoyos con'], [/\bganó 2 holes a\b/g, 'ganó por 2 hoyos a'],
  [/\(England\)/g, '(Inglaterra)'], [/\(Scotland\)/g, '(Escocia)'], [/\(Denmark\)/g, '(Dinamarca)'], [/\(Italy\)/g, '(Italia)'], [/\(Germany\)/g, '(Alemania)'], [/\(France\)/g, '(Francia)'], [/\(Sweden\)/g, '(Suecia)'], [/\(Czech Republic\)/g, '(Chequia)'], [/\(Spain\)/g, '(España)'], [/\(Iceland\)/g, '(Islandia)'], [/\(Poland\)/g, '(Polonia)'], [/\(Ireland\)/g, '(Irlanda)'], [/\(USA\)/g, '(EE. UU.)'], [/\(Asia-Pacific\)/g, '(Asia-Pacífico)'],
  [/(\d) points ÷ (\d+) = /, '$1 puntos ÷ $2 = '], [/\b(\d+)(st|nd|rd|th)\b/g, '$1.º'],
  [/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d+), (\d{4})\b/g, (m, mo, d, y) => `${d} ${(ES[mo] || mo).toLowerCase()} ${y}`], [/\b(\d+) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4})\b/g, (m, d, mo, y) => `${d} ${(ES[mo] || mo).toLowerCase()} ${y}`],
  [/\bHole (\d+), par (\d): /g, 'Hoyo $1, par $2: '], [/^Team (\d+)(st|nd|rd|th) (\d{4}), Team silver (\d{4})$/, 'Equipo $1.º $3, plata por equipos $4'], [/\bvenue TBA\b/g, 'sede por confirmar'],
);
// notes on the junior events added from the Madrid federation reports (Dec 2026)
Object.assign(ES_NOTES, {"Best individual score of the team stroke play: 69-67.": "La mejor tarjeta individual de la fase stroke play por equipos: 69-67.", "Madrid finished 3rd, beating the Basque Country 3–2. She shot 71 in the stroke-play round, the joint best of 48.": "Madrid acabó 3.º tras ganar 3–2 al País Vasco. Hizo 71 en la vuelta stroke play, la mejor de 48 empatada.", "Madrid finished 3rd, beating Asturias 5½–1½; she won her foursomes and her singles. Tied 4th of 96 in the stroke play.": "Madrid acabó 3.º tras ganar 5½–1½ a Asturias; ganó su foursome y su individual. 4.ª empatada de 96 en el stroke play.", "Madrid finished 5th, beating Catalonia 3–2. She shot 74 in the stroke-play round, tied 12th of 48 (RFEG live scoring).": "Madrid acabó 5.º tras ganar 3–2 a Cataluña. Hizo 74 en la vuelta stroke play, 12.ª empatada de 48 (resultados en directo de la RFEG).", "Playing up in age: tied 3rd after round 1. Won by Blanca Fernández, 147.": "Jugó en una categoría superior: 3.ª empatada tras la V1. Ganó Blanca Fernández, 147.", "Spain won the team silver medal (with Luis Montojo); she was tied 3rd among the girls. Honoured with the FGM gold medal for merit.": "España ganó la plata por equipos (con Luis Montojo); fue 3.ª empatada entre las chicas. Recibió la medalla de oro al mérito de la FGM.", "Tied 18th at 281; the top 45 advanced to Final Qualifying.": "18.ª empatada con 281; las 45 primeras pasaron a la fase final.", "She shot 80 in the stroke-play round (tied 32nd of 48; RFEG live scoring). Lost the quarter-final to the Balearics 4½–3½; she halved her singles. Madrid were relegated.": "Hizo 80 en la vuelta stroke play (32.ª empatada de 48; resultados en directo de la RFEG). Perdió los cuartos de final ante Baleares 4½–3½; empató su individual. Madrid descendió.", "She shot 75 in the stroke-play round (tied 13th of 102 girls and boys; live scoring). Won her semi-final singles 4&3. Lost the final to the Basque Country 4–1.": "Hizo 75 en la vuelta stroke play (13.ª empatada de 102 chicas y chicos; resultados en directo). Ganó su individual de semifinales 4&3. Perdió la final ante el País Vasco 4–1.", "Spain won the team silver medal (with Luis Montojo); she was tied 4th among the girls. Honoured with the FGM gold medal for merit.": "España ganó la plata por equipos (con Luis Montojo); fue 4.ª empatada entre las chicas. Recibió la medalla de oro al mérito de la FGM.", "Played for the Madrid federation's academy (Centro de Tecnificación). 3rd after day one; the exact final place was not found.": "Jugó con el Centro de Tecnificación de la federación madrileña. 3.º tras el primer día; no se ha encontrado el puesto final exacto.", "Madrid won the title, beating the holders Andalusia in the final. She and Blanca Fernández won all three of their foursomes.": "Madrid ganó el título al vencer en la final a Andalucía, defensora del título. Ella y Blanca Fernández ganaron sus tres foursomes.", "Played for the Madrid federation's academy (Centro de Tecnificación). 2nd after day one, outside the top two at the end.": "Jugó con el Centro de Tecnificación de la federación madrileña. 2.º tras el primer día, fuera de los dos primeros al final.", "Madrid regional team runner-up; lost the final 4–1 to Valencia. She opened with a 65 (−7) in the stroke-play round.": "Selección de Madrid subcampeona; perdió la final 4–1 ante Valencia. Empezó con 65 (−7) en la ronda stroke play.", "Played for the Madrid federation's academy (Centro de Tecnificación). She was the best individual girl with 154.": "Jugó con el Centro de Tecnificación de la federación madrileña. Fue la mejor chica individual con 154.", "Played for the Madrid federation's academy (Centro de Tecnificación). Match play; the date is the final day.": "Jugó con el Centro de Tecnificación de la federación madrileña. Match play; la fecha es la del último día.", "Short course: 18 holes, par 54. Won by one from Gabriela Madridejos, aged 8. Earliest result found.": "Campo corto: 18 hoyos, par 54. Ganó por uno a Gabriela Madridejos, con 8 años. El resultado más antiguo encontrado.", "Madrid lost the match for 3rd place to Valencia, 3½–1½. Team with Blanca Fernández, Jorge Espinosa, Pedro Rabadán, Luis Montojo and Rodrigo Martín.": "Madrid perdió el partido por el tercer puesto contra Valencia, 3½–1½. Equipo con Blanca Fernández, Jorge Espinosa, Pedro Rabadán, Luis Montojo y Rodrigo Martín.", "Runner-up in the girls' under-16 division, five behind Julia López (142); 3rd in the full field.": "Subcampeona sub-16, a cinco de Julia López (142); 3.ª en la general.", "One of four Spanish players; Spain finished 9th. She was 10th among the girls at +10 (+4, +6).": "Una de los cuatro jugadores españoles; España acabó 9.ª. Fue 10.ª entre las chicas con +10 (+4, +6).", "Lost the quarter-final to the Balearics 4½–3½; she halved her singles. Madrid were relegated.": "Perdieron los cuartos ante Baleares 4½–3½; ella empató su individual. Madrid descendió.", "Day one: won her foursome with Julia López and her singles. Day two: lost her singles.": "Primer día: ganó su foursome con Julia López y su individual. Segundo día: perdió su individual.", "Stableford: won with 13 points, so there is no stroke score. Also best on handicap.": "Stableford: ganó con 13 puntos, así que no hay resultado en golpes. También la mejor en hándicap.", "Madrid finished 3rd, beating Asturias 5½–1½; she won her foursomes and her singles.": "Madrid acabó 3.ª al ganar a Asturias 5½–1½; ella ganó su foursome y su individual.", "Won by two from Andrea Fernández, and tied for the best score in the mixed field.": "Ganó por dos a Andrea Fernández y empató con el mejor resultado de chicos y chicas.", "Led after two rounds. Runner-up to Odette Font (Spanish under-14 championship).": "Líder tras dos vueltas. Subcampeona tras Odette Font (campeonato de España sub-14).", "Won the Copa Cartier, the match-play bracket for players outside the top 16.": "Ganó la Copa Cartier, el cuadro de match play para las que no acabaron entre las 16 primeras.", "Madrid won the second-division final over Galicia 4½–1½ and were promoted.": "Madrid ganó la final de 2.ª División a Galicia 4½–1½ y ascendió.", "Playing up in age: tied 3rd after round 1. Her final place was not found.": "Jugó en una categoría superior: 3.ª empatada tras la vuelta 1. No se ha encontrado su puesto final.", "Won her semi-final singles 4&3. Lost the final to the Basque Country 4–1.": "Ganó su individual de semifinales 4&3. Perdieron la final ante País Vasco 4–1.", "Pairs: won 2 up, halved with Marina Escobar. Singles: lost 4&3, won 4&2.": "Parejas: ganó 2 arriba, empató con Marina Escobar. Individuales: perdió 4&3, ganó 4&2.", "Aged 13, in the open women's championship. Also won the handicap prize.": "Con 13 años, en el campeonato absoluto femenino. También ganó el premio hándicap.", "Aged 13. Taken from the federation's list of rounds and club ranking.": "Con 13 años. Tomado de la lista de vueltas y del ranking de clubes de la federación.", "Madrid beat the Basque Country, then lost the final to Catalonia 5–3.": "Madrid ganó a País Vasco y perdió la final ante Cataluña 5–3.", "Won by Natalia Gutiérrez, 178.": "Ganó Natalia Gutiérrez, 178.", "Won by seven. The score sheet says 8 October, the report 7 October.": "Ganó por siete. La clasificación dice 8 de octubre; la crónica, 7 de octubre.", "Won all three of her matches, with Natalia Gutiérrez in the pairs.": "Ganó sus tres partidos, con Natalia Gutiérrez en los de parejas.", "Won the under-25, under-18 and under-16 titles together, by eight.": "Ganó a la vez los títulos sub-25, sub-18 y sub-16, por ocho.", "36 holes. The best score of any division playing 18 holes a day.": "36 hoyos. El mejor resultado de todas las categorías que jugaban 18 hoyos al día.", "Won by four from Julia Muttoni. Only round 1 (88) was found.": "Ganó por cuatro a Julia Muttoni. Solo se ha encontrado la vuelta 1 (88).", "Won by Andrea Fernández, 151.": "Ganó Andrea Fernández, 151.", "Level on 155 with Natalia Gutiérrez, who took the title.": "Empatada a 155 con Natalia Gutiérrez, que se llevó el título.", "Level on 72 with Natalia Gutiérrez, who is listed first.": "Empatada a 72 con Natalia Gutiérrez, que figura primera.", "Madrid under-10 champion by five. Two nine-hole rounds.": "Campeona de Madrid sub-10 por cinco. Dos vueltas de nueve hoyos.", "Won both the under-18 and under-16 divisions, by three.": "Ganó las categorías sub-18 y sub-16, por tres.", "10th in the full girls' field. Won by Dao Zeng Liu, 67.": "10.ª en la general femenina. Ganó Dao Zeng Liu, 67.", "Playing up an age group. Won by Blanca Fernández, 148.": "Jugó en una categoría superior. Ganó Blanca Fernández, 148.", "Won the under-14 division; tied 6th in the full field.": "Ganó la categoría sub-14; 6.ª empatada en la general.", "Best player from Madrid. Played on the North Course.": "La mejor jugadora de Madrid. Jugado en el Campo Norte.", "Pitch and putt, so the score isn't a full-course one.": "Pitch and putt, así que el resultado no es de un campo completo.", "Top seed. Lost the final to Natalia Gutiérrez, 1 up.": "Primera cabeza de serie. Perdió la final ante Natalia Gutiérrez, 1 arriba.", "Madrid finished 3rd, beating the Basque Country 3–2.": "Madrid acabó 3.ª al ganar a País Vasco 3–2.", "Spanish under-10 champion. Three nine-hole rounds.": "Campeona de España sub-10. Tres vueltas de nueve hoyos.", "Won the under-14 division; 8th in the full field.": "Ganó la categoría sub-14; 8.ª en la general.", "Led after round 1. Won by Natalia Gutiérrez, 144.": "Líder tras la vuelta 1. Ganó Natalia Gutiérrez, 144.", "Runner-up, three shots behind Blanca Fernández.": "Subcampeona, a tres golpes de Blanca Fernández.", "Led after two rounds. Won by Odette Font, 204.": "Líder tras dos vueltas. Ganó Odette Font, 204.", "Won by nine. The lowest girl of any division.": "Ganó por nueve. La mejor chica de todas las categorías.", "Short course. Won by Gabriela Fernández, 58.": "Campo corto. Ganó Gabriela Fernández, 58.", "Short course. Won by Natalia Gutiérrez, 60.": "Campo corto. Ganó Natalia Gutiérrez, 60.", "Par-3 course. Won by Natalia Gutiérrez, 57.": "Campo de pares 3. Ganó Natalia Gutiérrez, 57.", "Madrid finished 5th, beating Catalonia 3–2.": "Madrid acabó 5.ª al ganar a Cataluña 3–2.", "Short course. Lucía Speno was 2nd with 65.": "Campo corto. Lucía Speno fue 2.ª con 65.", "Level with 2nd. Won by Julia Muttoni, 184.": "Empatada con la 2.ª. Ganó Julia Muttoni, 184.", "Score from the La Moraleja club magazine.": "Resultado de la revista del club La Moraleja.", "Won by three from Gabriela Madridejos.": "Ganó por tres a Gabriela Madridejos.", "Won by two from Gabriela Madridejos.": "Ganó por dos a Gabriela Madridejos.", "Won by three from Adriana Bercebal.": "Ganó por tres a Adriana Bercebal.", "Won by Natalia Gutiérrez, 155.": "Ganó Natalia Gutiérrez, 155.", "Won by one from Natalia Gutiérrez.": "Ganó por uno a Natalia Gutiérrez.", "Won by one from Isabel Laulhé.": "Ganó por uno a Isabel Laulhé.", "Won by Natalia Gutiérrez, 68.": "Ganó Natalia Gutiérrez, 68.", "One shot behind Sara Sarrión.": "A un golpe de Sara Sarrión.", "Halved her final-day singles.": "Empató su individual del último día.", "Won by Blanca Fernández, 72.": "Ganó Blanca Fernández, 72.", "Won all four of her matches.": "Ganó sus cuatro partidos.", "Par-3 course. Won by four.": "Campo de pares 3. Ganó por cuatro.", "Spanish under-12 champion.": "Campeona de España sub-12.", "Par-3 course. Won by one.": "Campo de pares 3. Ganó por uno.", "Madrid under-12 champion.": "Campeona de Madrid sub-12.", "Won by Elena Melich, 72.": "Ganó Elena Melich, 72.", "Won by Marta Pérez, 74.": "Ganó Marta Pérez, 74.", "Led after round 1.": "Líder tras la vuelta 1.", "Won by seven.": "Ganó por siete.", "Par-3 course.": "Campo de pares 3.", "Won by three.": "Ganó por tres.", "Won by four.": "Ganó por cuatro.", "Won by two.": "Ganó por dos.", "Won by 14.": "Ganó por 14.", "Won by 23.": "Ganó por 23."});
ES_PH.unshift([new RegExp(Object.keys(ES_NOTES).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g'), (m) => ES_NOTES[m]]);
Object.assign(ES, {
  'Her level, tracked round by round': 'Su nivel, seguido vuelta a vuelta',
  'Watch guide': 'Guía para verla',
  'Every event on the 2027 LPGA, LET and Epson Tour schedules, in schedule order or ranked by how well the model expects the course to suit her. Press Predict on any row to open that event in the predictor.': 'Cada torneo de los calendarios 2027 del LPGA, el LET y el Epson Tour, en orden de calendario u ordenados según lo bien que el modelo espera que le encaje el campo. Pulsa Predecir en cualquier fila para abrir ese torneo en el predictor.',
  'Epson 2027': 'Epson 2027', 'The Epson Tour posts its tee times only on its own website, which the dashboard cannot read automatically yet. They are on': 'El Epson Tour publica sus horas de salida solo en su propia web, que el panel aún no puede leer automáticamente. Están en', 'under the tournament, usually two days before the first round.': 'dentro del torneo, normalmente dos días antes de la primera vuelta.', 'needs stored Epson Tour fields': 'necesita fields del Epson Tour guardados', '2027 Epson Tour schedule': 'Calendario 2027 del Epson Tour',
  'Epson Tour events use the LPGA set-up in the model, since she has no Epson rounds yet. Cut chances need stored Epson fields, so they show once she has played some Epson events.': 'Los torneos del Epson Tour usan en el modelo la preparación del LPGA, porque aún no tiene vueltas en el Epson. Las probabilidades de corte necesitan fields del Epson guardados, así que aparecerán cuando haya jugado algunos torneos del Epson.', 'Time zone': 'Huso horario', 'Course time': 'Hora del campo', 'Chicago': 'Chicago', 'Madrid': 'Madrid', 'New York': 'Nueva York', 'Los Angeles': 'Los Ángeles', 'London': 'Londres',
  'Round': 'Vuelta', 'Day': 'Día', 'Tees off': 'Sale', 'Off': 'Desde', 'Playing with': 'Juega con', 'Halfway': 'A mitad', 'Done': 'Acaba', 'On course': 'En el campo', 'not split by tee yet': 'aún sin separar por tee',
  'Her tee times, playing partners and when to tune in show here once the draw is published, usually two days before the first round.': 'Sus horas de salida, sus compañeras de partido y cuándo verla aparecen aquí cuando se publica el orden de salida, normalmente dos días antes de la primera vuelta.',
  'On TV in the US:': 'En televisión en EE. UU.:', 'Tee times read live from ESPN just now.': 'Horas de salida leídas en directo de ESPN ahora mismo.', 'Tee times as stored by the last update.': 'Horas de salida guardadas en la última actualización.',
  'Halfway and done are estimates (about 4 hours 50 minutes for groups of three, 4 hours 25 for twos), so she will be on her closing holes in the last hour. A +1 means the next day in that time zone.': 'A mitad y Acaba son estimaciones (unas 4 horas y 50 minutos para partidos de tres, 4 horas y 25 para parejas), así que estará en sus últimos hoyos en la última hora. Un +1 indica el día siguiente en ese huso horario.',
  'Playing partners': 'Compañeras de partido', 'Who she has been grouped with in each pro round, and whether the company changes how she scores.': 'Con quién le ha tocado jugar en cada vuelta profesional y si la compañía cambia cómo puntúa.',
  'Rounds with a known group': 'Vueltas con partido conocido', 'With a stronger group': 'Con un partido más fuerte', 'With a similar group': 'Con un partido parecido', 'With a weaker group': 'Con un partido más flojo', 'Every player, rounds 1 and 2': 'Todas las jugadoras, vueltas 1 y 2',
  "Her numbers are strokes a round better (plus) or worse than her own tracked level going into that week. Stronger or weaker means her playing partners' average level was at least three quarters of a stroke a round better or worse than hers. The last box asks the same question of every player in the stored fields, using rounds 1 and 2 only, when groups come from the draw rather than the leaderboard. Part of any effect is the draw itself: the tours group players by status, so the company a player is put in also says something about her true level that the ratings miss. Groups share a tee time and so the weather, which makes their scores move together a little anyway.": 'Sus números son golpes por vuelta mejor (más) o peor que su propio nivel al empezar esa semana. Más fuerte o más flojo significa que el nivel medio de sus compañeras era al menos tres cuartos de golpe por vuelta mejor o peor que el suyo. La última casilla hace la misma pregunta con todas las jugadoras de los fields guardados, solo en las vueltas 1 y 2, cuando los partidos salen del sorteo y no de la clasificación. Parte de cualquier efecto es el propio sorteo: los circuitos agrupan a las jugadoras por categoría, así que la compañía que le toca a una jugadora también dice algo de su nivel real que las valoraciones no captan. Los partidos comparten hora de salida y por tanto el tiempo, así que sus resultados se mueven un poco juntos de todos modos.',
  'Who she has played with most': 'Con quién ha jugado más', 'Rounds': 'Vueltas', 'She was better': 'Ella mejor', 'Worse': 'Peor', 'Her edge a round': 'Su ventaja por vuelta', "Her edge is her playing partner's score minus hers, so plus means she beat her.": 'Su ventaja es el resultado de la compañera menos el suyo, así que más significa que le ganó.',
  'Every round': 'Todas las vueltas', 'Tee': 'Salida', 'She shot': 'Hizo', 'Tee times are course time. The small number under her score is how far that round was from her own level (plus is better).': 'Las horas de salida son hora del campo. El número pequeño bajo su resultado es cuánto se alejó esa vuelta de su propio nivel (más es mejor).', 'Compare with': 'Comparar con', 'No comparison': 'Sin comparación', 'Strongest players now': 'Las mejores ahora',
  'Level now': 'Nivel actual', 'strokes a round against the average LPGA-field player': 'golpes por vuelta frente a la jugadora media de un field del LPGA', 'Likely range': 'Rango probable', 'where her true level sits, 8 times in 10': 'dónde está su nivel real, 8 de cada 10 veces',
  'Better than': 'Mejor que', 'of the pros seen in her fields in the last two years': 'de las profesionales vistas en sus fields en los dos últimos años', 'Round-to-round spread': 'Variación entre vueltas', 'one standard deviation, in strokes': 'una desviación típica, en golpes', 'Average LPGA-field player': 'Jugadora media de un field del LPGA',
  "Each dot is one round, scored against the average player in an LPGA field once that round's difficulty is taken out (above the line is better). The red line is her tracked level after each round and the band is where it sits 8 times in 10: it widens when she has not played for a while and narrows as rounds come in. College and amateur rounds are on the same scale. The dot on the right is today, with her LPGA season strokes gained and Rolex Ranking counted in.": 'Cada punto es una vuelta, medida frente a la jugadora media de un field del LPGA una vez descontada la dificultad de esa vuelta (por encima de la línea es mejor). La línea roja es su nivel seguido después de cada vuelta y la banda es dónde está 8 de cada 10 veces: se ensancha cuando lleva tiempo sin jugar y se estrecha según llegan vueltas. Las vueltas universitarias y amateur están en la misma escala. El punto de la derecha es hoy, contando sus golpes ganados de la temporada del LPGA y el Rolex Ranking.',
  'Why this prediction': 'Por qué esta predicción', 'The average LPGA-field player here': 'La jugadora media de un field del LPGA, aquí', 'Tour and set-up': 'Circuito y preparación', 'Course card: par and length': 'Tarjeta: par y longitud', 'Rounds 3 and 4': 'Vueltas 3 y 4',
  'Her level against that player': 'Su nivel frente a esa jugadora', 'Her own adjustments': 'Sus ajustes propios', 'Course length': 'Longitud del campo', 'Her record at this course': 'Su historial en este campo', 'Field engine': 'Motor del field', 'Her hole-by-hole model': 'Su modelo hoyo a hoyo', 'Prediction: half of each': 'Predicción: mitad de cada uno',
  'Strokes to par in an average round; minus is good. The field engine starts from how hard the course plays for the average player in an LPGA field (learned from every player\'s rounds in the stored fields), takes off her current level against that player, then her own adjustments. Her hole-by-hole model predicts each hole from her own scorecards. The two are averaged: in the 2025 and 2026 back-tests the average missed by less than either one alone.': 'Golpes al par en una vuelta media; el signo menos es bueno. El motor del field parte de lo difícil que se juega el campo para la jugadora media de un field del LPGA (aprendido de las vueltas de todas las jugadoras de los fields guardados), resta su nivel actual frente a esa jugadora y después sus ajustes propios. Su modelo hoyo a hoyo predice cada hoyo a partir de sus propias tarjetas. Se promedian los dos: en las pruebas con 2025 y 2026 la media falló menos que cualquiera de los dos por separado.',
  'simulated against a typical field for that event': 'simulado frente a un field típico de ese torneo',
  'Fit is how many strokes a round she should gain (positive) or lose on the field there compared with an ordinary course: her record at the course, how her game has suited its turf and length against everyone else, and how she has played against the field on the same designers\' other courses, each pulled hard towards zero until the evidence is strong. How hard the course plays for everyone does not count, because it hits the whole field. Expected round is her score to par: half the field engine, half her hole-by-hole model. Cut chance is simulated against a typical field for the event. Returning LET venues use historical cards where available. The 80% line under each expected round is where about 8 of 10 of her rounds there should land.': 'El encaje es cuántos golpes por vuelta debería ganar (positivo) o perder frente al field allí en comparación con un campo normal: su historial en el campo, cómo le han ido su hierba y su longitud frente a las demás y cómo ha jugado frente al field en otros campos de los mismos diseñadores, todo muy atraído hacia cero hasta que la evidencia es fuerte. Lo difícil que se juega el campo para todas no cuenta, porque afecta a todo el field. La vuelta esperada es su resultado al par: mitad motor del field, mitad su modelo hoyo a hoyo. La probabilidad de corte se simula frente a un field típico del torneo. Los campos del LET usan sus pares y yardas reales de las tarjetas del LET. La línea del 80% bajo cada vuelta esperada marca dónde deberían caer unas 8 de cada 10 de sus vueltas allí.',
  'Negative means the player is expected to score that many strokes a round better than her. The small number under it is how sure that level is (80% range).': 'Negativo significa que se espera que la jugadora haga esos golpes por vuelta menos que ella. El número pequeño debajo indica lo seguro que es ese nivel (rango del 80%).',
  "Everyone is at the level they had going into that week, her included. Each of the 3,000 runs first draws every player's level from its uncertainty (a player seen in few rounds could be much better or worse than her rating), then each round from that player's own round-to-round spread.": 'Todas están al nivel que tenían al empezar esa semana, ella incluida. Cada una de las 3.000 simulaciones saca primero el nivel de cada jugadora según su incertidumbre (una jugadora vista en pocas vueltas puede ser bastante mejor o peor que su valoración) y después cada vuelta según su propia variación entre vueltas.',
  "Every player is at her level today. Each of the 3,000 runs first draws every player's level from its uncertainty (a player seen in few rounds could be much better or worse than her rating), then each round from that player's own round-to-round spread.": 'Cada jugadora está a su nivel de hoy. Cada una de las 3.000 simulaciones saca primero el nivel de cada jugadora según su incertidumbre (una jugadora vista en pocas vueltas puede ser bastante mejor o peor que su valoración) y después cada vuelta según su propia variación entre vueltas.',
  'The field engine': 'El motor del field',
  'Built the way Data Golf describes its own model. First, every round in the stored fields is put on one scale by taking out how hard that round played for everyone, with each player\'s level at the time taken out too, so beating a weak field counts for less than beating a strong one. Zero is the average player in an LPGA field.': 'Construido como Data Golf describe su propio modelo. Primero, cada vuelta de los fields guardados se pone en una misma escala descontando lo difícil que se jugó esa vuelta para todas, y también el nivel de cada jugadora en ese momento, así que ganar a un field flojo cuenta menos que ganar a uno fuerte. Cero es la jugadora media de un field del LPGA.',
  'Then each player\'s level is tracked round by round instead of averaged: it is allowed to drift as time passes, every round is a noisy reading of it, and the drift rate is chosen by how well it predicted each round before it was played. Every level carries its own uncertainty, and every player her own round-to-round spread.': 'Después, el nivel de cada jugadora se sigue vuelta a vuelta en lugar de promediarse: puede ir cambiando con el tiempo, cada vuelta es una lectura con ruido, y el ritmo de cambio se elige según lo bien que predijo cada vuelta antes de jugarse. Cada nivel lleva su propia incertidumbre y cada jugadora su propia variación entre vueltas.',
  'Extra readings: each LPGA player\'s season strokes gained from LPGA.com (all her LPGA rounds, not only the ones stored here) and, for today\'s level, the Rolex Ranking.': 'Lecturas extra: los golpes ganados de la temporada de cada jugadora del LPGA en LPGA.com (todas sus vueltas del LPGA, no solo las guardadas aquí) y, para el nivel de hoy, el Rolex Ranking.',
  'College and amateur fields only connect to pro fields through players who play both, so their scale is lined up using how those players did in their first round after switching.': 'Los fields universitarios y amateur solo se conectan con los profesionales a través de jugadoras que juegan en ambos, así que su escala se alinea con lo que hicieron esas jugadoras en su primera vuelta tras el cambio.',
  'How hard a course plays is learned from tour, par and length, turf, weather and round, fitted on every round-by-round field average and checked by leaving each event out in turn.': 'Lo difícil que se juega un campo se aprende del circuito, el par y la longitud, la hierba, la meteorología y la vuelta, ajustado sobre la media del field de cada vuelta y comprobado dejando fuera cada torneo por turnos.',
  'Her own adjustments (tour, turf, length, weather, her record at the course) sit on top and are pulled hard towards zero, so a handful of rounds cannot swing them.': 'Sus ajustes propios (circuito, hierba, longitud, meteorología, su historial en el campo) van encima y están muy atraídos hacia cero, así que un puñado de vueltas no puede moverlos mucho.',
  'Tried and left out: a gradient-boosting model and a ridge regression on recent form, rest, experience, wind and driving distance against course length. Neither beat the tracked level on its own in every test season, so they are not used.': 'Probados y descartados: un modelo de gradient boosting y una regresión ridge con forma reciente, descanso, experiencia, viento y distancia de drive frente a la longitud del campo. Ninguno superó al nivel seguido por sí solo en todas las temporadas de prueba, así que no se usan.',
  'Back-test: every round, predicted before the event': 'Prueba: cada vuelta, predicha antes del torneo', 'Picks the better of two players: new': 'Acierta la mejor de dos jugadoras: nuevo', 'Picks the better of two players: old ratings': 'Acierta la mejor de dos jugadoras: valoraciones antiguas', 'Typical miss, strokes: new': 'Error típico, golpes: nuevo', 'Typical miss, strokes: old ratings': 'Error típico, golpes: valoraciones antiguas', 'Rounds inside the 80% range': 'Vueltas dentro del rango del 80%',
  'Back-test: pro events simulated beforehand': 'Prueba: torneos profesionales simulados de antemano', 'New': 'Nuevo', 'Old ratings': 'Valoraciones antiguas', 'Everyone equal': 'Todas iguales',  'Made the cut': 'Pasó el corte', 'Won the event': 'Ganó el torneo', '(Brier score, lower is better)': '(puntuación de Brier, menor es mejor)', 'Share of the possible gain over "everyone equal": made the cut': 'Parte de la mejora posible sobre "todas iguales": pasó el corte',
  'Back-test: her score to par, typical miss': 'Prueba: su resultado al par, error típico', 'Half of each (used)': 'Mitad de cada uno (el que se usa)',
  'Every number above comes from predictions made with only what was known before each event. Golf rounds are noisy, and most players appear here only in the events she played, so no model picks the better of two players much more than 6 times in 10. The new engine\'s gains over the old ratings are small but go the same way in every season tested, and for her own score the half-and-half mix was the best of the three overall. Its bigger change is honest uncertainty, which is what the cut, top 10 and win chances rest on.': 'Cada número de arriba sale de predicciones hechas solo con lo que se sabía antes de cada torneo. Las vueltas de golf tienen mucho ruido y la mayoría de jugadoras aparecen aquí solo en los torneos que jugó ella, así que ningún modelo acierta la mejor de dos jugadoras mucho más de 6 de cada 10 veces. Las mejoras del motor nuevo sobre las valoraciones antiguas son pequeñas pero van en la misma dirección en cada temporada probada, y para su propio resultado la mezcla a medias fue la mejor de las tres en conjunto. Su cambio mayor es una incertidumbre honesta, que es en lo que se apoyan las probabilidades de corte, top 10 y victoria.',
});
ES_RX.push([/^· she was better in (\d+) of their (\d+) rounds in the same field$/, '· mejor ella en $1 de sus $2 vueltas en el mismo field']);
ES_RX.push([/^Fitted (\d{4}-\d{2}-\d{2}) on ([\d,]+) rounds by ([\d,]+) players in (\d+) events, by scripts\/skill\.py\.$/, 'Ajustado el $1 con $2 vueltas de $3 jugadoras en $4 torneos, con scripts/skill.py.']);
const ES_ATTR = ['aria-label', 'title', 'placeholder', 'label'];

// opens in Spanish; the last choice made with the EN / ES buttons is remembered in this browser. A dashboard whose
// player.json hides the buttons stays in English (both sites share one browser storage, so it must not read the choice).
let LANG = (() => { const box = $('.lang'); if (!box || getComputedStyle(box).display === 'none') return 'en'; try { return localStorage.getItem('cc-language') === 'en' ? 'en' : 'es'; } catch (e) { return 'es'; } })(); const orig = new WeakMap(); let mo = null;
// distance units for the travel widgets (planner, flight map): remembered in this browser; English defaults to miles, Spanish to km
let unitMem = null;
const unitGet = () => { if (unitMem) return unitMem; try { const v = localStorage.getItem('cc-units'); if (v === 'km' || v === 'mi') return (unitMem = v); } catch (e) { /* storage unavailable */ } return LANG === 'es' ? 'km' : 'mi'; };
const unitSet = (v) => { if (v !== 'km' && v !== 'mi') return; unitMem = v; try { localStorage.setItem('cc-units', v); } catch (e) { /* storage unavailable */ } document.dispatchEvent(new CustomEvent('cc-units')); };
Object.assign(ES, {"Season planner": "Planificador", "Sketch possible 2027 calendars from every announced event, add personal travel, and print a plan as a PDF. Getting into each event still depends on status and rankings, so mark the ones that are a stretch. Keep as many plans as you like.": "Esboza posibles calendarios de 2027 con todos los torneos anunciados, añade viajes personales e imprime un plan en PDF. Entrar en cada torneo sigue dependiendo de su categoría y sus rankings, así que marca los que sean difíciles. Guarda tantos planes como quieras.", "The LET has announced its season through early May; the rest is added when it is released.": "El LET ha anunciado su temporada hasta principios de mayo; el resto se añade cuando se publique.", "Three 2027 events are confirmed so far. The LET Access Series (LETAS) says the full schedule comes out in late January.": "De momento hay tres torneos confirmados para 2027. El LET Access Series (LETAS) dice que el calendario completo sale a finales de enero.", "2027 dates are added when the WAPT releases its schedule.": "Las fechas de 2027 se añaden cuando el WAPT publique su calendario.", "2027 dates are added when the NXXT releases its schedule.": "Las fechas de 2027 se añaden cuando el NXXT publique su calendario.", "Qualifying sites and dates are added when the USGA announces them (it named the 2026 sites in February).": "Las sedes y fechas de clasificación se añaden cuando la USGA las anuncie (las de 2026 las dio a conocer en febrero)."});
Object.assign(ES, {"she averaged 0.75 fewer strokes than that player (better)": "ella hizo de media 0.75 golpes menos que esa jugadora (mejor)", "that player averaged 0.75 fewer (worse for her)": "esa jugadora hizo de media 0.75 menos (peor para ella)"});
Object.assign(ES, {"Milestone watch": "Próximos hitos", "Her next career marks, how close she is and roughly how many starts away at her recent rate, plus her firsts on each tour.": "Sus próximas marcas de carrera, lo cerca que está y a cuántos torneos queda más o menos a su ritmo reciente, más sus primeras veces en cada circuito."});
Object.assign(ES, {"Season in flight": "La temporada en vuelo", "Replay her travel one flight at a time: the latest season, any season before it, her whole career, or a plan from the Season planner.": "Repite sus viajes vuelo a vuelo: la última temporada, cualquiera anterior, toda su carrera o un plan del planificador."});
ES_RX.push([/^Local event$/, 'Torneo local'], [/^Counts in titles, finishes and rounds; not in strokes against the field, the predictor or travel$/, 'Cuenta en títulos, puestos y vueltas; no en golpes frente al field, ni en el predictor ni en los viajes'], [/^(\d+) flights$/, '$1 vuelos'], [/^about (\d+) hours in the air · (\d+) drives$/, 'unas $1 horas de vuelo · $2 en coche'], [/^(\d+) flights · about (\d+) hours in the air$/, '$1 vuelos · unas $2 horas de vuelo']);
Object.assign(ES, {"Flights": "Vuelos", "Under 310 mi": "Menos de 310 mi", "310–1,860 mi": "310–1.860 mi", "1,860–4,350 mi": "1.860–4.350 mi", "Over 4,350 mi": "Más de 4.350 mi", "Miles": "Millas", "Distance units": "Unidades de distancia"});
function trNode(n) {
  if (n.parentNode && /^(SCRIPT|STYLE)$/.test(n.parentNode.nodeName)) return;   // the page's own code and data are never translated
  const raw = orig.has(n) ? orig.get(n) : n.nodeValue; const s = raw.trim(); if (!s) return;
  let t = trStr(s);
  if (t == null && STES[s] && n.parentElement && n.parentElement.closest('#map-panel')) t = STES[s];   // US states only on the map: elsewhere the same words are universities
  if (t != null && t !== s) { if (!orig.has(n)) orig.set(n, raw); n.nodeValue = raw.replace(s, () => t); }
}
/* newer widgets: site/spanish.js ([english, spanish] pairs, # = number, * = text) */
const ES2 = window.CC_ES || { t: [], places: {}, states: {} }, STES = ES2.states, ES_T = Object.create(null);
const MES3 = { Jan: 'ene', Feb: 'feb', Mar: 'mar', Apr: 'abr', May: 'may', Jun: 'jun', Jul: 'jul', Aug: 'ago', Sep: 'sept', Oct: 'oct', Nov: 'nov', Dec: 'dic' }, DIA3 = { Mon: 'lun', Tue: 'mar', Wed: 'mié', Thu: 'jue', Fri: 'vie', Sat: 'sáb', Sun: 'dom' };
ES2.t.forEach(([en, es]) => {
  if (!/[#*]/.test(en)) { if (ES[en] == null) ES[en] = es; return; }
  const src = en.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '(.+?)').replace(/#/g, '([+−-]?\\d(?:[\\d.,]*\\d)?)');
  const k = /^[^#*]{3}/.test(en) ? en.slice(0, 3) : ''; if (!ES_T[k]) ES_T[k] = []; ES_T[k].push([new RegExp('^' + src + '$'), es, (en.match(/\*/g) || []).length, en.length]);   // filed under their first letters, so most text checks only a few
});
Object.assign(ES, { 'Vs field': 'Vs field', 'Vs field a round': 'Vs field por vuelta' });
Object.entries(ES2.places).forEach(([k, v]) => { if (ES[k] == null) ES[k] = v; });
Object.values(ES_T).forEach((L) => L.sort((a, b) => a[2] - b[2] || b[3] - a[3]));   // most specific first
const placeES = (x) => ES2.places[x] || STES[x] || x, MRX = 'Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec';
ES_RX.push(
  [new RegExp(`^(${MRX}) (\\d\\d?)$`), (m, mo, d) => `${+d} ${MES3[mo]}`], [new RegExp(`^(${MRX}) ('\\d\\d)$`), (m, mo, y) => `${MES3[mo]} ${y}`], [/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) (\d\d?)$/, (m, w, d) => `${DIA3[w]} ${+d}`],
  [/^in (\d+) states and countries: (.+?)(…?)$/, (m, n, l, e) => `en ${n} estados y países: ${l.split(', ').map(placeES).join(', ')}${e}`],
  [new RegExp(`^in (${[...Object.keys(ES2.places), ...Object.keys(STES)].join('|')}|[A-Z][a-z]+)$`), (m, p) => `en ${placeES(p)}`],
  [/^U\.S\. states$/, 'Estados de EE. UU.'], [/^(.+), draft$/, '$1, borrador'], [/^(\d+) rounds with (.+)$/, '$1 vueltas con $2'],
);
const PLACE_RX = new RegExp(`, (${Object.keys(ES2.places).join('|')})(?=$|[ ·)(;])`, 'g');
ES_PH.push([/\beagle or better\b/g, 'eagle o mejor'], [/\bSources: /g, 'Fuentes: '], [PLACE_RX, (m, p) => `, ${ES2.places[p]}`]);
const trMemo = new Map();
function trStr(s) {
  if (!/[A-Za-z]{2}/.test(s) && ES[s] == null && !/\d(st|nd|rd|th)\b/.test(s)) return null;
  if (trMemo.has(s)) return trMemo.get(s);
  const t = trStr1(s); if (trMemo.size > 40000) trMemo.clear(); trMemo.set(s, t); return t;
}
// paragraphs are cut at . ! ? first, then at ; and last at : (but not after "No.", "U.S.", initials or "Jr.")
const SENT = [/(?<=[.!?…])(?<!\b(?:No|Jr|Sr|St|pres|vs|e\.g)\.)(?<!(?<!Category )\b[A-Z]\.) (?=[A-Z0-9("±+−-])/, /(?<=;) /, /(?<=:) (?=[A-Z0-9(+−-])/];
function trStr1(s) {
  let t = ES[s]; if (t != null) return t;
  for (const L of [ES_T[s.slice(0, 3)], ES_T['']]) for (const [rx, es] of L || []) { const m = rx.exec(s); if (!m) continue;
    return es.replace(/\$(\d)/g, (_, i) => { const x = m[+i]; if (x == null) return ''; return /^[+−-]?[\d.,]+$/.test(x) ? x : (trStr(x) ?? x); }).replace(/(\d[\d.,]*)( )\{([^|}]+)\|([^}]+)\}/g, (_, n, sp, one, many) => n + sp + (n === '1' ? one : many)); }
  for (const [rx, rep] of ES_RX) if (rx.test(s)) { let r = s.replace(rx, rep); for (const [px, pr] of ES_PH) r = r.replace(px, pr); return r; }
  const s0 = s; s = s.replace(ES_PH[0][0], ES_PH[0][1]);   // whole notes about an event first, before the text is cut into pieces
  if (s.includes('·')) { const parts = s.split(/(\s*·\s*)/); if (parts.length > 1) { const out = parts.map((p, i) => (i % 2 || !p ? p : trStr(p) ?? p)).join(''); return out !== s0 ? out : null; } }
  for (const cut of SENT) { const sen = s.split(cut); if (sen.length < 2) continue; const out = sen.map((p) => trStr(p) ?? p).join(' '); if (out !== s0) return out; }
  let u = s; for (const [rx, rep] of ES_PH) u = u.replace(rx, rep);
  return u !== s0 ? u : null;
}
const tr_ = (s) => (LANG === 'es' ? trStr(s) ?? s : s);   // for text that never enters the page: confirm boxes, the share image
const origAttr = new WeakMap();
const MO_OPTS = { childList: true, subtree: true, attributes: true, attributeFilter: ES_ATTR };
function trAttrs(root) {
  const els = root.querySelectorAll ? [...(root.matches && root.matches('[aria-label],[title],[placeholder],optgroup[label]') ? [root] : []), ...root.querySelectorAll('[aria-label],[title],[placeholder],optgroup[label]')] : [];
  els.forEach(trAttrs1);
}
function trAttrs1(el) {
    const o = origAttr.get(el) || {};
    ES_ATTR.forEach((a) => {
      const v = el.getAttribute(a); if (!v) return;
      if (LANG === 'es') { const t = trStr(v.trim()); if (t != null && t !== v) { if (!(a in o)) o[a] = v; el.setAttribute(a, t); } }
      else if (a in o) { el.setAttribute(a, o[a]); delete o[a]; }
    });
    origAttr.set(el, o);
}
function applyLang(root = document.body) {
  if (/^(SCRIPT|STYLE)$/.test(root.nodeName)) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n; const nodes = []; while ((n = w.nextNode())) nodes.push(n);
  if (LANG === 'es') nodes.forEach(trNode); else nodes.forEach((x) => { if (orig.has(x)) { x.nodeValue = orig.get(x); orig.delete(x); } });
  trAttrs(root);
}
function setLang(l, first = false) {   // first: the page was just drawn, no need to draw it again
  LANG = l; document.documentElement.lang = l;
  $('#lang-en').setAttribute('aria-pressed', l === 'en'); $('#lang-es').setAttribute('aria-pressed', l === 'es');
  document.title = l === 'es' ? document.title.replace('Career Scoreboard', 'Marcador de su carrera') : document.title.replace('Marcador de su carrera', 'Career Scoreboard');
  try { localStorage.setItem('cc-language', l); } catch (e) { /* storage unavailable */ }
  if (mo) { mo.disconnect(); mo = null; }
  if (l === 'es' && !first) render(); applyLang();
  if (l === 'es') { mo = new MutationObserver((ms) => { mo.disconnect(); ms.forEach((m) => { if (m.type === 'attributes') { const a = m.attributeName, o = origAttr.get(m.target); if (o && a in o && m.target.getAttribute(a) !== trStr(o[a].trim())) delete o[a]; trAttrs1(m.target); } else m.addedNodes.forEach((a) => (a.nodeType === 3 ? trNode(a) : a.nodeType === 1 && applyLang(a))); }); mo.observe(document.body, MO_OPTS); }); mo.observe(document.body, MO_OPTS); }
  else { render(); tqChips(); }
}
function initLang() {
  // some widgets (replay.js) rewrite their own headings just after the click, so the jump bar is redrawn after them
  const pick = (l) => { setLang(l); setTimeout(() => setTimeout(renderJump, 0), 0); };
  $('#lang-en').addEventListener('click', () => pick('en')); $('#lang-es').addEventListener('click', () => pick('es'));
  if (LANG === 'es') setLang('es', true);
}

/* ---------- estimate her Rolex ranking from her points ---------- */
function rolexEstimate(asOf, extra = []) {
  const RP = D.rolex_points; if (!RP || !RP.events) return null;
  const t = pD(asOf);
  const age = (d) => (t - pD(d)) / (7 * 864e5);
  const w = (d) => { const a = age(d); return a < 0 ? 0 : a <= 13 ? 1 : a >= 104 ? 0 : 1 - (a - 13) / 91; };
  const evs = [...RP.events, ...extra];
  const inWin = evs.filter((e) => age(e.date) >= 0 && age(e.date) < 104);
  const zeros = (RP.zero_point_starts || 0);
  const n = inWin.length + zeros;
  const sum = (k) => d3.sum(inWin, (e) => (e[k] ?? e.pts) * w(e.date));
  const div = Math.max(35, n);
  const toRank = (avg) => {
    const a = (RP.anchors || []).slice().sort((x, y) => y[0] - x[0]);
    if (!a.length || avg <= 0) return null;
    for (let i = 0; i < a.length - 1; i++) {
      const [a1, r1] = a[i], [a2, r2] = a[i + 1];
      if (avg <= a1 && avg >= a2) { const s = Math.log(r2 / r1) / Math.log(a2 / a1); return Math.round(r1 * Math.pow(avg / a1, s)); }
    }
    const [a1, r1] = avg > a[0][0] ? a[0] : a[a.length - 1], [a2, r2] = avg > a[0][0] ? a[1] : a[a.length - 2];
    const s = Math.log(r2 / r1) / Math.log(a2 / a1); return Math.round(r1 * Math.pow(avg / a1, s));
  };
  const avg = sum('pts') / div, lo = sum('lo') / div, hi = sum('hi') / div;
  const avgFor = (rank) => { const a = (RP.anchors || []).slice().sort((x, y) => y[0] - x[0]); for (let i = 0; i < a.length - 1; i++) { const [a1, r1] = a[i], [a2, r2] = a[i + 1]; if (rank >= r1 && rank <= r2) { const s = Math.log(r2 / r1) / Math.log(a2 / a1); return a1 * Math.pow(rank / r1, 1 / s); } } return null; };
  return { avg, rank: toRank(avg), rankLo: toRank(hi), rankHi: toRank(lo), div, n, total: sum('pts'), avgFor, w };
}

/* ---------- Road to LA28: Olympic qualification for Spain ---------- */
function oly() { const O = JSON.parse(JSON.stringify(D.olympics || {})); let saved = {}; try { saved = JSON.parse(localStorage.getItem('cc-oly') || '{}'); } catch (e) { /* storage unavailable */ } const lastR = ((D.rankings || {}).points || []).filter((x) => x.system === 'Rolex').sort((a, b) => a.date.localeCompare(b.date)).pop();
  if (lastR && O.her && lastR.date > (O.her.as_of || '')) O.her = { ...O.her, rolex: lastR.rank, as_of: lastR.date };
  const e0 = rolexEstimate(new Date().toISOString().slice(0, 10));
  if (e0 && e0.rank && O.her && (O.her.as_of || '') < '2026-07-06') O.her = { ...O.her, rolex: e0.rank, as_of: 'estimate', est: true };
  return { O, saved: saved.her != null, her: saved.her ?? O.her?.rolex, rivals: saved.rivals || (O.rivals || []).map((r) => ({ ...r })) }; }
function saveOly(st) { try { localStorage.setItem('cc-oly', JSON.stringify({ her: st.her, rivals: st.rivals })); } catch (e) { /* storage unavailable */ } }
function renderOlympics() {
  const box = $('#oly-out'); const st = oly(); const O = st.O; if (!O.window) { box.innerHTML = '<div class="empty">No Olympic data.</div>'; return; }
  const today = new Date().toISOString().slice(0, 10);
  const est = rolexEstimate(today), fin = rolexEstimate(O.window[1]);
  const her = +st.her || null;
  const sp = [...st.rivals.filter((r) => r.name && +r.rolex).map((r) => ({ name: r.name, rk: +r.rolex })), ...(her ? [{ name: 'Carolina López-Chacarra', rk: her, me: true }] : [])].sort((a, b) => a.rk - b.rk);
  const top15 = sp.filter((p) => p.rk <= O.top_n).length;
  const slots = top15 >= 2 ? Math.min(O.max_top, Math.max(2, top15)) : O.max_country;
  const myPos = sp.findIndex((p) => p.me) + 1;
  const spainOK = myPos && (myPos <= slots && (myPos <= O.max_country || her <= O.top_n));
  const bench = O.paris.last_rolex, rankOK = her && her <= bench;
  const days = Math.ceil((pD(O.window[1]) - new Date()) / 864e5);
  const verdict = !her ? 'Enter her current Rolex ranking' : spainOK && rankOK ? 'In, if the list were set today' : spainOK ? `Spain spot yes; needs a higher world ranking` : rankOK ? 'Ranked high enough, but not among Spain\'s top two' : 'Outside on both counts for now';
  const need = sp.filter((p) => !p.me)[slots - 1];
  const W = 100, at = (r) => `${Math.max(0, Math.min(100, (100 * Math.log(r)) / Math.log(1200)))}%`;
  box.innerHTML = `<div class="ministats"><div><span class="k">Status today</span><b class="${spainOK && rankOK ? 'u' : ''}">${esc(verdict)}</b><span class="s">Spain gets ${slots} place${slots > 1 ? 's' : ''} unless 3+ Spaniards are top 15</span></div>
      <div><span class="k">Her Rolex ranking</span><b>${her ? (O.her?.est && !st.saved ? '~' : '') + her : '–'}</b><span class="s">${O.her?.est ? `estimated from her points (range ${est.rankLo}–${est.rankHi})` : esc('as of ' + (O.her?.as_of || ''))}</span></div>
      <div><span class="k">Among Spaniards</span><b>${myPos ? ordinal(myPos) : '–'}</b><span class="s">${need ? `to make the top ${slots}: pass ${esc(need.name)} (${need.rk})` : ''}</span></div>
      <div><span class="k">Ranking needed (Paris benchmark)</span><b>~${bench}</b><span class="s">the 60th qualifier in 2024 was ranked ${bench}</span></div>
      <div><span class="k">Qualification ends</span><b>${esc(fD(pD(O.window[1])))}</b><span class="s">${days > 0 ? `${days} days to go` : 'closed'}</span></div></div>
    ${est ? `<div class="olyest"><h3>Where the ranking comes from</h3><p>Her world ranking is her average points per event over two years, with a minimum divisor of 35. Today that is <b>${est.total.toFixed(2)} points ÷ ${est.div} = ${est.avg.toFixed(3)}</b>, which puts her around <b>${ordinal(est.rank)}</b>${est.rankLo !== est.rankHi ? ` (likely ${est.rankLo}–${est.rankHi})` : ''}. The Hulencourt win is worth ${(9.8 * est.w('2026-07-05')).toFixed(1)} of those points today.</p>
      <p><b>The catch:</b> points fade after 13 weeks and are gone after two years. On 5 June 2028, when the Olympic list is set, the win will be worth just ${(9.8 * fin.w('2026-07-05')).toFixed(2)} points. If she earned nothing more, her ranking then would be about ${fin.rank ? ordinal(fin.rank) : 'unranked'}. To sit around ${ordinal(O.paris.last_rolex)} then, she needs an average near ${(est.avgFor(O.paris.last_rolex) || 0.3).toFixed(2)}: about ${Math.round((est.avgFor(O.paris.last_rolex) || 0.3) * 40)} fresh points over the 2027–28 window if she plays around 40 events (a win plus a handful of top-20s on the LET, or several top-25s on the LPGA).</p></div>` : ''}
    <div class="olybar" role="img" aria-label="World ranking scale with Olympic benchmarks"><span class="zone" style="left:0;width:${at(O.top_n)}">Top ${O.top_n}</span><span class="zone z2" style="left:${at(O.top_n)};width:calc(${at(bench)} - ${at(O.top_n)})">Likely qualifying range</span>
      ${sp.map((p, i) => `<span class="pin${p.me ? ' me' : i < slots ? ((q) => (q && !q.me && (i % 2 || i + 1 < slots) && Math.abs(parseFloat(at(p.rk)) - parseFloat(at(q.rk))) < 24 ? (i % 2 ? ' rgt' : ' lft') : ''))(sp[i % 2 ? i - 1 : i + 1]) : ''}" style="left:${at(p.rk)}" title="${esc(p.name)} ${p.rk}">${p.me || i < slots ? `<b>${p.me ? 'CC ' : esc(p.name.split(' ').slice(-1)[0]) + ' '}${p.rk}</b>` : ''}</span>`).join('')}</div>
    <div class="grid2 tight"><div><h3>Spanish contenders (Rolex ranking)</h3><table class="mini-t oly"><thead><tr><th>Player</th><th class="n">Rolex</th><th>As of</th><th></th></tr></thead><tbody>
      <tr class="me"><td><b>Carolina López-Chacarra</b></td><td class="n"><input id="oly-her" inputmode="numeric" value="${her || ''}" aria-label="Her Rolex ranking"></td><td class="sub">${esc(O.her?.as_of || '')}</td><td></td></tr>
      ${st.rivals.map((r, i) => `<tr><td><input data-i="${i}" data-k="name" value="${esc(r.name || '')}" aria-label="Player name"></td><td class="n"><input data-i="${i}" data-k="rolex" inputmode="numeric" value="${esc(String(r.rolex || ''))}" aria-label="Rolex ranking"></td><td class="sub">${esc(r.as_of || 'you')}</td><td><button type="button" class="linkbtn" data-del="${i}">remove</button></td></tr>`).join('')}
      </tbody></table><button type="button" class="btn sm" id="oly-add">Add a player</button> <button type="button" class="linkbtn" id="oly-reset">reset to stored</button></div>
    <div><h3>How it works</h3><ul class="mini plain">
      <li>${O.field} women qualify through the Olympic Golf Ranking, which follows the Rolex Women's World Golf Rankings. Points count from ${esc(fD(pD(O.window[0])))} to ${esc(fD(pD(O.window[1])))}.</li>
      <li>The top ${O.top_n} qualify, up to ${O.max_top} per country. After that, a country can have at most ${O.max_country}.</li>
      <li>LPGA and LET results both count, through the world ranking points each event gives. Her CME Globe points and LET Order of Merit position don't count directly.</li>
      <li>In Paris, Spain sent ${O.paris.spain.map(([n, r]) => `${esc(n)} (ranked ${r})`).join(' and ')}.</li>
      <li>${esc(O.event_dates)}.</li></ul>
      <p class="hint">${esc(O.note)} Sources: <a href="${esc(O.rules_url)}" target="_blank" rel="noopener">${esc(O.rules_src)}</a>; <a href="${esc(O.paris.url)}" target="_blank" rel="noopener">${esc(O.paris.src)}</a>.</p></div></div>`;
  const upd = () => { saveOly(st); renderOlympics(); };
  $('#oly-her').addEventListener('change', (e) => { st.her = +e.target.value || null; upd(); });
  box.querySelectorAll('input[data-i]').forEach((inp) => inp.addEventListener('change', () => { st.rivals[+inp.dataset.i][inp.dataset.k] = inp.value; st.rivals[+inp.dataset.i].as_of = 'you'; upd(); }));
  box.querySelectorAll('button[data-del]').forEach((b) => b.addEventListener('click', () => { st.rivals.splice(+b.dataset.del, 1); upd(); }));
  $('#oly-add').addEventListener('click', () => { st.rivals.push({ name: '', rolex: '', as_of: 'you' }); upd(); });
  $('#oly-reset').addEventListener('click', () => { try { localStorage.removeItem('cc-oly'); } catch (e) { /* storage unavailable */ } renderOlympics(); });
}

/* ---------- CC vs Sawyer: a separate, living rivalry tab ---------- */
let rivDb = null, rivRounds = (D.rivalry && D.rivalry.rounds) || [], rivLive = false;
// rivEdit: signed in to Claude as this page's owner or one of its editors. Only they can add or delete rounds; the page's
// database refuses everyone else (rule on "rivalry"). Delete buttons stay out of sight until they press "Manage rounds".
let rivEdit = false, rivManage = false;
const VIEWS = {
  overview: ['now', 'week', 'season', 'status', 'tracker', 'ranking', 'olympics'],
  results: ['map', 'calendar', 'events', 'rounds', 'results', 'matchplay', 'earnings', 'milestones'],
  stats: ['profile', 'partgame', 'scoring', 'splits', 'clutch', 'situations', 'courses', 'bestholes', 'conditions', 'travel', 'flights', 'records'],
  field: ['field', 'replay', 'margins', 'vsfield', 'strength', 'h2hladder', 'partners'],
  predict: ['predict', 'simfield', 'danger', 'fit', 'finder'],
  cards: ['scorecards'],
  plan: ['planner'],
  about: ['dashboard-settings', 'team', 'coverage', 'next', 'rolexsave'],
};
if (!(D.planner && D.planner.events)) { delete VIEWS.plan; ['planner'].forEach((id) => { const s_ = document.getElementById(id); if (s_) s_.remove(); }); const b_ = document.querySelector('.viewtabs [data-view="plan"]'); if (b_) b_.remove(); }
if (!(D.skill && D.skill.partners)) { VIEWS.field = VIEWS.field.filter((x) => x !== 'partners'); const ps = document.getElementById('partners'); if (ps) ps.remove(); }
const viewOf = (id) => Object.keys(VIEWS).find((k) => VIEWS[k].includes(id)) || 'overview';
let curView = 'overview';
function showTab(t, keepScroll) {
  if (t === 'career') t = 'overview';
  if (t === 'practice' && !VIEWS.practice) t='about';
  const leaving = curView === 'practice' && t !== 'practice';
  if (leaving) restoreOfficial();
  if (t === 'practice' && curView !== t) loadPersonal();
  if (t === 'predict') drawLater();
  const riv = t === 'riv';
  curView = t;
  document.querySelectorAll('body > section.hero, body > nav.rail, body > main, body > footer').forEach((el) => { el.hidden = riv; });
  if (!riv) {
    $('body > section.hero').hidden = t !== 'overview';
    const order = VIEWS[t] || [];
    document.querySelectorAll('main > section.sec').forEach((sec) => { sec.hidden = !order.includes(sec.id); sec.style.order = order.indexOf(sec.id); });
  }
  $('#rivalry').hidden = !riv;
  { const ri = document.querySelector('.rail-in'); if (ri) ri.style.display = (t === 'plan' || t === 'practice') ? 'none' : ''; const aw = $('#adv-wrap'); if (aw) aw.hidden = t === 'plan' || t === 'practice'; }   // the era/year filters don't apply to the planner
  document.querySelectorAll('.viewtabs [data-view]').forEach((b) => b.setAttribute('aria-selected', b.dataset.view === t));
  if (leaving) { eraChips(); $('#f-year').value=F.year; $('#f-month').value=F.month; render(); }
  if (t==='practice') render();
  if (riv) renderRivalry(); else renderJump();
  if (!keepScroll) window.scrollTo(0, 0);
  syncHash();
}
// a jump to a section on another tab (e.g. "open the scorecard") switches tabs first
{
  const siv = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (o) {
    const sec = this.closest && this.closest('main > section.sec');
    if (sec && sec.hidden) showTab(viewOf(sec.id), true);
    return siv.call(this, o);
  };
}

/* ---------- jump bar: the widgets in the current view, plus a finder for every widget ---------- */
const VIEW_LABEL = { practice:'Practice & Fun Golf', overview: 'Overview', results: 'Results', stats: 'Stats', field: 'Vs the field', predict: 'Predictor', cards: 'Scorecards', plan: 'Season planner', about: 'Settings' };
function secTitle(id) {   // always the English heading: the page may already be showing its translation
  const h = document.querySelector(`#${id} > h2`); if (!h) return id;
  const w = document.createTreeWalker(h, NodeFilter.SHOW_TEXT); let t = '', n; while ((n = w.nextNode())) t += orig.has(n) ? orig.get(n) : n.nodeValue;
  return t.trim();
}
function renderJump() {
  const box = $('#jump'); if (!box) return;
  const ids = VIEWS[curView] || [];
  const opts = Object.keys(VIEWS).map((v) => `<optgroup label="${esc(VIEW_LABEL[v])}">${VIEWS[v].map((id) => `<option value="${id}">${esc(secTitle(id))}</option>`).join('')}</optgroup>`).join('');
  box.innerHTML = `<span class="jl">Jump to</span><span class="jump-pills">${ids.map((id) => `<button type="button" data-jump="${id}">${esc(secTitle(id))}</button>`).join('')}</span><select aria-label="Find any widget"><option value="">Find any widget…</option>${opts}</select>`;
  if (LANG === 'es') applyLang(box);
}
function jumpTo(id) {
  if (id === 'dashboard-settings' && $('#account-panel').hidden) $('#account-open').click();
  const sec = document.getElementById(id); if (!sec) return;
  if (sec.hidden) showTab(viewOf(id), true);
  requestAnimationFrame(() => sec.scrollIntoView({ behavior: 'smooth', block: 'start' }));
}
document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-jump]'); if (b) jumpTo(b.dataset.jump); });
document.addEventListener('change', (e) => { if (e.target.closest && e.target.closest('#jump') && e.target.tagName === 'SELECT' && e.target.value) { jumpTo(e.target.value); e.target.value = ''; } });
function rivWinner(r) {
  if (r.format === 'match') return r.winner || 'halved';
  if (r.format === 'mini') return r.winner || null;
  if (r.format && r.format !== 'stroke') return null;
  if (r.cc == null || r.sawyer == null) return null;
  return +r.cc < +r.sawyer ? 'cc' : +r.sawyer < +r.cc ? 'sawyer' : 'halved';
}
const RIV_FMT = { stroke: 'stroke play', match: 'match play', team: 'as partners', mini: 'mini golf', caddie: 'Sawyer on the bag' };
function rivCard(r) {
  const n = Math.max((r.cc_holes || []).length, (r.s_holes || []).length, (r.par_holes || []).length); if (!n) return '';
  const st = r.start || 1, rows = [['Hole', d3.range(n).map((i) => st + i)], ['Par', r.par_holes], ['CC', r.cc_holes], ['Sawyer', r.s_holes]].filter(([, v]) => v && v.length);
  const cls = (v, i) => { const p = (r.par_holes || [])[i]; return p && v ? (v < p ? ' class="u"' : v > p ? ' class="ov"' : '') : ''; };
  return `<details class="rivcard"><summary>Show scorecard</summary><div class="scroll"><table class="mini-t"><tbody>${rows.map(([l, v], k) => `<tr><td class="sub">${l}</td>${v.map((x, i) => `<td class="n"${k >= 2 ? cls(x, i) : ''}>${x ?? ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
}
function renderRivalry() {
  const rs = rivRounds.slice().sort((a, b) => (a.date || '0').localeCompare(b.date || '0'));
  const golf = rs.filter((r) => !r.format || r.format === 'stroke' || r.format === 'match');
  const w = { cc: 0, sawyer: 0, halved: 0 }; golf.forEach((r) => { const x = rivWinner(r); if (x) w[x]++; });
  const mw = { cc: 0, sawyer: 0 }; rs.filter((r) => r.format === 'mini').forEach((r) => { const x = rivWinner(r); if (x && mw[x] != null) mw[x]++; });
  const s18 = golf.filter((r) => r.format !== 'match' && +r.holes === 18 && r.cc && r.sawyer);
  const s9 = golf.filter((r) => r.format !== 'match' && +r.holes === 9 && r.cc && r.sawyer);
  const avg = (v, k) => (v.length ? d3.mean(v, (r) => +r[k]) : null);
  const team = rs.filter((r) => r.format === 'team'), mini = rs.filter((r) => r.format === 'mini'), cad = rs.filter((r) => r.format === 'caddie');
  const tw = team.filter((r) => /won/i.test(r.result || '')).length, tl = team.filter((r) => /lost/i.test(r.result || '')).length;
  const runW = (() => { let k = 0, who = null; for (const r of rs.filter((x) => x.format !== 'team' && x.format !== 'caddie').reverse()) { const x = rivWinner(r); if (!x || x === 'halved') continue; if (!who) who = x; if (x !== who) break; k++; } return who ? `${who === 'cc' ? 'CC' : 'Sawyer'} ×${k}` : '–'; })();
  const strokes = golf.filter((r) => r.format !== 'match' && r.cc && r.sawyer && r.holes);
  const perHole = strokes.length ? d3.sum(strokes, (r) => +r.sawyer - +r.cc) / d3.sum(strokes, (r) => +r.holes) : null;
  const best = (k) => d3.min(s18, (r) => +r[k]);
  $('#riv-stats').innerHTML = `<div class="ministats"><div><span class="k">Golf head to head</span><b>CC ${w.cc} – ${w.sawyer} Sawyer</b><span class="s">${golf.length} rounds against each other${w.halved ? ` · ${w.halved} halved` : ''}</span></div>
    <div><span class="k">Mini golf</span><b>CC ${mw.cc} – ${mw.sawyer} Sawyer</b><span class="s">${mini.map((r) => esc(`${r.result}${r.date ? ' (' + r.date.slice(0, 4) + ')' : ''}`)).join(' · ') || 'no rounds yet'}</span></div>
    <div><span class="k">Average score</span><b>${s18.length ? avg(s18, 'cc').toFixed(1) + ' v ' + avg(s18, 'sawyer').toFixed(1) : '–'}</b><span class="s">18 holes, CC v Sawyer (${s18.length})${s9.length ? ` · 9 holes ${avg(s9, 'cc').toFixed(1)} v ${avg(s9, 'sawyer').toFixed(1)} (${s9.length})` : ''}</span></div>
    <div><span class="k">CC's edge</span><b>${perHole == null ? '–' : (perHole * 18).toFixed(1)}</b><span class="s">strokes per 18 holes, all rounds counted hole for hole</span></div>
    <div><span class="k">Current run</span><b>${runW}</b><span class="s">wins in a row</span></div>
    <div><span class="k">As partners</span><b>${team.length ? `${tw}–${tl}` : '–'}</b><span class="s">won–lost on the same side${team.length - tw - tl ? ` · ${team.length - tw - tl} more round${team.length - tw - tl > 1 ? 's' : ''} with no result recorded` : ''}</span></div>
    <div><span class="k">Best rounds</span><b>${best('cc') ?? '–'} / ${best('sawyer') ?? '–'}</b><span class="s">CC / Sawyer, 18 holes${cad.length ? ` · Sawyer has caddied ${cad.length} round${cad.length > 1 ? 's' : ''}` : ''}</span></div></div>`;
  const fig = $('#riv-fig');
  const chart = strokes.filter((r) => r.date).map((r) => ({ ...r, c18: (+r.cc * 18) / +r.holes, s18: (+r.sawyer * 18) / +r.holes }));
  if (chart.length >= 2) {
    const W = fig.clientWidth || 900, H = 240, m = { l: 40, r: 70, t: 12, b: 28 };
    const x = d3.scalePoint().domain(chart.map((_, i) => i)).range([m.l, W - m.r]);
    const ys = chart.flatMap((r) => [r.c18, r.s18]); const y = d3.scaleLinear().domain([d3.min(ys) - 2, d3.max(ys) + 2]).nice().range([H - m.b, m.t]);
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="CC and Sawyer scores by round, scaled to 18 holes">`;
    y.ticks(5).forEach((t) => { svg += `<line class="gl" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/><text x="${m.l - 6}" y="${y(t) + 4}" text-anchor="end">${t}</text>`; });
    chart.forEach((r, i) => { svg += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc((r.date || '').slice(2, 7).replace('-', '/'))}</text>`; });
    [['c18', 'var(--red,#aa151b)', 'CC'], ['s18', 'var(--ink)', 'Sawyer']].forEach(([k, c, lab]) => {
      svg += `<path d="${d3.line().x((_, i) => x(i)).y((r) => y(r[k]))(chart)}" fill="none" stroke="${c}" stroke-width="2.5"/>`;
      chart.forEach((r, i) => { svg += `<circle cx="${x(i)}" cy="${y(r[k])}" r="${+r.holes === 18 ? 4.5 : 3}" fill="${+r.holes === 18 ? c : 'var(--card,#fff)'}" stroke="${c}" stroke-width="2"><title>${esc(lab)} ${esc(String(k === 'c18' ? r.cc : r.sawyer))} over ${r.holes} · ${esc(r.course || '')} ${esc(r.date || '')}</title></circle>`; });
      svg += `<text x="${W - m.r + 8}" y="${y(chart[chart.length - 1][k]) + 4}" style="fill:${c};font-weight:600">${lab}</text>`;
    });
    fig.innerHTML = svg + '</svg><p class="hint">Scores scaled to 18 holes; hollow dots are 9 or 11-hole rounds.</p>';
  } else fig.innerHTML = '';
  const resTxt = (r) => { const x = rivWinner(r); if (x) return x === 'cc' ? '<b class="u">CC</b>' : x === 'sawyer' ? '<b>Sawyer</b>' : 'Halved'; return esc(r.result || ''); };
  $('#riv-list').innerHTML = rs.length ? `<div class="scroll"><table class="mini-t rivt"><thead><tr><th>Date</th><th>Course</th><th class="n">CC</th><th class="n">Sawyer</th><th>Result</th><th>Notes</th>${rivManage ? '<th></th>' : ''}</tr></thead><tbody>${rs.slice().reverse().map((r) => `<tr><td class="sub">${r.date ? esc(r.date) : '<b>date?</b>'}</td><td><b>${esc(r.course || '')}</b><div class="sub">${r.holes ? esc(String(r.holes)) + ' holes · ' : ''}${esc(RIV_FMT[r.format || 'stroke'] || '')}${r.tees ? ' · ' + esc(r.tees) + ' tees' : ''}${r.par ? ' · par ' + esc(String(r.par)) : ''}</div>${rivCard(r)}</td><td class="n big ${rivWinner(r) === 'cc' ? 'u' : ''}">${esc(String(r.cc ?? '–'))}</td><td class="n big">${esc(String(r.sawyer ?? '–'))}</td><td>${resTxt(r)}${r.margin ? ' ' + esc(r.margin) : ''}</td><td class="sub">${esc(r.notes || '')}</td>${rivManage ? `<td><button type="button" class="linkbtn" data-rdel="${esc(r.id)}">delete</button></td>` : ''}</tr>`).join('')}</tbody></table></div>`
    : '<div class="empty">No rounds yet. Add the first one below.</div>';
  $('#riv-list').querySelectorAll('button[data-rdel]').forEach((b) => b.addEventListener('click', async () => {
    if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'confirm delete'; return; }
    try { await rivDb.collection('rivalry').doc(b.dataset.rdel).delete(); } catch (e) { $('#riv-msg').textContent = 'Could not delete: you may not have permission to change this page.'; }
  }));
  $('#riv-mode').textContent = rivLive ? (rivEdit ? 'Saved to this page: everyone you share it with sees the same rounds.' : 'Only the owner of this page and its editors can add or delete rounds.') : 'This copy is read-only. Add rounds in the Claude artifact, or send them to Claude.';
  $('#riv-form').hidden = !rivEdit;
  let mb = $('#riv-manage');
  if (rivEdit && !mb) { mb = document.createElement('button'); mb.type = 'button'; mb.id = 'riv-manage'; mb.className = 'chip'; $('#riv-list').before(mb); mb.addEventListener('click', () => { rivManage = !rivManage; renderRivalry(); }); }
  if (mb) { mb.hidden = !rivEdit; mb.textContent = rivManage ? 'Done' : 'Manage rounds'; mb.setAttribute('aria-pressed', rivManage); }
}
async function initRivalry() {
  document.querySelectorAll('.viewtabs [data-view]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.view)));
  $('#riv-format').addEventListener('change', (e) => { $('#riv-matchrow').hidden = e.target.value !== 'match'; $('#riv-resrow').hidden = !['team', 'mini', 'caddie'].includes(e.target.value); });
  $('#riv-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target), g = (k) => (f.get(k) || '').toString().trim();
    const r = { date: g('date'), course: g('course').slice(0, 80), holes: +g('holes') || 18, result: g('result').slice(0, 60), par: +g('par') || null, cc: g('cc') ? +g('cc') : null, sawyer: g('sawyer') ? +g('sawyer') : null, format: g('format') || 'stroke', winner: g('winner') || null, margin: g('margin').slice(0, 12), notes: g('notes').slice(0, 200), added: new Date().toISOString() };
    const msg = $('#riv-msg');
    if (!r.date || !r.course) { msg.textContent = 'Add a date and a course.'; return; }
    if (r.format === 'stroke' && (!(r.cc > 10 && r.cc < 200) || !(r.sawyer > 10 && r.sawyer < 200))) { msg.textContent = 'Add both scores (numbers).'; return; }
    try { const id = `${r.date}-${Math.random().toString(36).slice(2, 8)}`; await rivDb.collection('rivalry').doc(id).set(r); ev.target.reset(); msg.textContent = 'Saved.'; }
    catch (e) { msg.textContent = 'Could not save: you may not have permission to add to this page.'; }
  });
  showTab(startView === 'cc-vs-sawyer' && !document.querySelector('#tab-riv').hidden ? 'riv' : VIEWS[startView] ? startView : 'overview', true);
  renderRivalry();
  $('#riv-dl').addEventListener('click', () => {
    const rounds = rivRounds.map(({ added, ...r }) => r).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const blob = new Blob([JSON.stringify({ note: 'CC vs Sawyer recreational rounds, kept apart from her career stats.', updated: new Date().toISOString().slice(0, 10), rounds }, null, 1)], { type: 'application/json' });
    saveFile('rivalry.json', blob, $('#riv-msg'));
  });
  try {
    const db = window.claude && window.claude.use ? await window.claude.use('db') : null;
    if (!db) return;
    rivDb = db; rivLive = true;
    const me = await window.claude.use('user').catch(() => null);
    rivEdit = me ? !!(await me.isOwner().catch(() => false) || await me.canEdit().catch(() => false)) : false;
    const timer = setTimeout(() => { $('#riv-msg').textContent = 'Still loading rounds…'; }, 10000);
    db.collection('rivalry').onSnapshot((snap) => {
      clearTimeout(timer);
      const docs = snap.docs ? snap.docs : snap;
      rivRounds = docs.map((d) => ({ id: d.id, ...(typeof d.data === 'function' ? d.data() : d.data || d) }));
      renderRivalry();
    }, () => { clearTimeout(timer); $('#riv-msg').textContent = 'Could not load saved rounds.'; });
    renderRivalry();
  } catch (e) { /* stays read-only */ }
}


/* ---------- against the field: player ratings, field strength, tournament simulator ---------- */
const RT = D.ratings;
const herLvlOld = (tour) => (tour === 'LET' ? RT.her.r_let : RT.her.r_lpga) ?? RT.her.r_pro;
const herLvl = (tour) => (SK ? -herBase(tour) : herLvlOld(tour));   // lower = better, as with the field's ratings
const MAJ_RX = /chevron|u\.?s\.? women's open|kpmg|evian|aig women's open|women's british/i;
let simSeed = 1;
const srnd = () => ((simSeed = (simSeed * 16807) % 2147483647) / 2147483647);
const gauss = () => { let u = 0, v = 0; while (!u) u = srnd(); while (!v) v = srnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const proEvents = () => Object.entries((RT && RT.events) || {}).filter(([, e]) => e.tour === 'LPGA' || e.tour === 'LET').sort((a, b) => (a[1].date < b[1].date ? 1 : -1));
const words = (s) => (s || '').toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter((w) => w.length > 3 && !/championship|classic|open|women|ladies|presented|driven|powered|tour|golf|lpga|international/.test(w));
// a stored field for a schedule event: the same event last time, else a typical field of that tour and type
function typicalField(ev, tour) {
  const tf = typicalFieldOld(ev, tour); if (!tf || !SK) return tf;
  const se = SK.events[tf.eid]; if (!se) return tf;
  const then = Object.fromEntries(se.best.map((b) => [b.name, b]));
  return { ...tf, ratings: ev.type === 'limited' ? asRatings(se.now).slice(0, tf.ratings.length) : asRatings(se.now), best: se.best_now.map((b) => ({ name: b.name, r: -b.mu, sd: b.sd, rolex: (then[b.name] || {}).rolex ?? null, cme: (then[b.name] || {}).cme ?? null })) };
}
function typicalFieldOld(ev, tour) {
  const pe = proEvents();
  const w = words(ev.ev || ev.name);
  const same = pe.find(([, e]) => tour === e.tour && words(e.event).some((x) => w.includes(x)));
  if (same) return { ratings: same[1].ratings, best: same[1].best, basis: `the ${same[1].date.slice(0, 4)} ${same[1].event} field`, eid: same[0] };
  const major = MAJ_RX.test(ev.ev || ev.name || '');
  const pool = pe.filter(([, e]) => e.tour === tour && e.major === major);
  const use = (pool.length ? pool : pe.filter(([, e]) => e.tour === tour)).slice().sort((a, b) => a[1].str - b[1].str);
  if (!use.length) return null;
  const mid = use[Math.floor(use.length / 2)];
  if (ev.type === 'limited') { const n = /tournament of champions/i.test(ev.ev || '') ? 40 : Math.min(ev.field || 66, 80); return { ratings: mid[1].ratings.slice(0, n), best: mid[1].best, basis: `the best ${n} players of a typical ${tour} field (a limited-field event)`, eid: mid[0] }; }
  return { ratings: mid[1].ratings, best: mid[1].best, basis: `a typical ${tour}${major ? ' major' : ''} field (median strength: ${mid[1].event} ${mid[1].date.slice(0, 4)})`, eid: mid[0] };
}
function cutRule(name, tour, type) {
  if (type === 'limited' || type === 'team' || /tour championship|tournament of champions|annika|toto|japan classic|buick|maybank|shanghai|bmw|ladies championship|aramco team/i.test(name || '')) return 0;
  if (MAJ_RX.test(name || '')) return /kpmg/i.test(name) ? 70 : /aig|british|evian/i.test(name) ? 65 : 60;
  return tour === 'LET' ? 60 : 65;
}
// one tournament, n times: her finishing position each time (0 = missed cut)
function simEvent(field, herRel, o) {
  // field: ratings (lower = better), or [rating, how unsure it is, her own round-to-round spread] per player
  const n = o.n || 2000, sd = o.sd, R = o.rounds || 4, cut = o.cut, m = field.length;
  const pos = new Int16Array(n), tot = new Float64Array(m), lvl = new Float64Array(m), sR = new Float64Array(m);
  const tri = m > 0 && Array.isArray(field[0]), hS = o.herS || 0, hR = o.herR || sd;
  const sh = o.shift || null;   // optional: her level shift per simulation, shared across a season's events
  simSeed = o.seed || 12345;
  for (let s = 0; s < n; s++) {
    let me = 0; const meL = herRel + (sh ? sh[s] : hS * gauss());
    for (let r = 0; r < 2; r++) me += meL + hR * gauss();
    for (let i = 0; i < m; i++) {
      if (tri) { lvl[i] = field[i][0] + field[i][1] * gauss(); sR[i] = field[i][2]; } else { lvl[i] = field[i]; sR[i] = sd; }
      tot[i] = 2 * lvl[i] + sR[i] * Math.SQRT2 * gauss();
    }
    let alive = null;
    if (cut && m + 1 > cut) {
      let better = 0; for (let i = 0; i < m; i++) if (tot[i] < me) better++;
      if (better >= cut) { pos[s] = 0; continue; }           // top `cut` and ties: fewer than `cut` players ahead of her
      const all = Float64Array.from(tot).sort();
      alive = Math.max(me, all[Math.min(cut - 2, m - 1)]);    // the cut-th best total among everyone, her included
    }
    for (let r = 2; r < R; r++) me += meL + hR * gauss();
    let ahead = 0;
    for (let i = 0; i < m; i++) {
      if (alive != null && tot[i] > alive) continue;
      let t = tot[i]; for (let r = 2; r < R; r++) t += lvl[i] + sR[i] * gauss();
      if (t < me) ahead++;
    }
    pos[s] = ahead + 1;
  }
  return pos;
}
function simSummary(pos, pts) {
  const n = pos.length, made = Array.from(pos).filter((p) => p > 0).sort((a, b) => a - b);
  const share = (f) => Array.from(pos).filter((p) => p > 0 && f(p)).length / n;
  const q = (p) => (made.length ? made[Math.min(made.length - 1, Math.floor(p * made.length))] : null);
  const ep = pts ? Array.from(pos).reduce((a, p) => a + (p > 0 && p <= pts.length ? pts[p - 1] : 0), 0) / n : null;
  return { cut: made.length / n, top25: share((p) => p <= 25), top10: share((p) => p <= 10), win: share((p) => p === 1), med: q(0.5), lo: q(0.1), hi: q(0.9), pts: ep };
}
const cmeTable = (name) => (RT && RT.cme_points ? (MAJ_RX.test(name || '') ? RT.cme_points.major : RT.cme_points.regular) : null);

/* ---------- the season planner's "what a calendar is worth": each planned LPGA or LET event simulated against a typical
   field, with prize money from the tours' standard payout tables and Rolex/CME points from past events ---------- */
// share of the purse by finishing position: the LPGA's standard table (thegolfnewsnet.com, places 1-65) and the LET's
// (from its 2026 Swiss Ladies Open chart, places 1-65); both pay the winner 15%
const PAY = {
  LPGA: [15, 9.43, 6.84, 5.29, 4.26, 3.49, 2.92, 2.56, 2.3, 2.09, 1.94, 1.81, 1.69, 1.59, 1.5, 1.41, 1.34, 1.28, 1.23, 1.19, 1.15, 1.11, 1.06, 1.02, 0.99, 0.95, 0.91, 0.88, 0.84, 0.81, 0.78, 0.75, 0.72, 0.69, 0.66, 0.64, 0.61, 0.58, 0.56, 0.54, 0.52, 0.5, 0.48, 0.45, 0.44, 0.42, 0.41, 0.39, 0.38, 0.36, 0.35, 0.34, 0.33, 0.32, 0.31, 0.3, 0.29, 0.28, 0.27, 0.26, 0.25, 0.25, 0.24, 0.24, 0.23],
  LET: [52500, 31500, 21000, 15750, 12600, 10850, 9800, 8750, 8365, 7980, 7595, 7175, 6825, 6580, 6300, 6055, 5845, 5635, 5425, 5250, 5145, 4935, 4760, 4585, 4375, 4165, 3850, 3675, 3500, 3325, 3185, 3010, 2870, 2765, 2660, 2555, 2450, 2345, 2240, 2135, 2065, 1960, 1925, 1820, 1715, 1680, 1645, 1610, 1575, 1540, 1435, 1400, 1330, 1295, 1225, 1190, 1155, 1120, 1085, 1050, 1015, 980, 945, 910, 875].map((v) => v / 3500),
};
function payTable(tour, nPaid, noCut) {
  const base = PAY[tour] || PAY.LPGA;
  if (!noCut) return base;
  // no cut: everyone is paid; the money that would have gone further down is spread over the field (winner keeps 15%)
  const t = Array.from({ length: nPaid }, (_, i) => base[Math.min(i, base.length - 1)]);
  const rest = d3.sum(t.slice(1)), want = 100 - t[0];
  return t.map((v, i) => (i ? (v * want) / rest : v));
}
let rolexTabs = null;
function rolexTable(tour, name) {
  if (!rolexTabs) {
    rolexTabs = {};
    const RE = D.rolex_events;
    Object.values((RE && RE.events) || {}).forEach((e) => { const k = (/LET/.test(e.tour) && !/LPGA/.test(e.tour) ? 'LET' : 'LPGA') + (MAJ_RX.test(e.name) ? 'M' : ''); (e.points || []).forEach(([sp, , pts]) => { const a = (rolexTabs[k] = rolexTabs[k] || []); (a[sp - 1] = a[sp - 1] || []).push(pts); }); });
    Object.keys(rolexTabs).forEach((k) => { rolexTabs[k] = Array.from(rolexTabs[k], (v) => (v && v.length ? d3.median(v) : 0)); });
  }
  return rolexTabs[tour + (MAJ_RX.test(name || '') ? 'M' : '')] || rolexTabs[tour] || rolexTabs.LPGA || null;
}
const PLAN_N = 1200, planCache = new Map();
let planShift = null;
function planSim(e) {
  if (D.predictor_only || !RT || !RT.events || !RT.her || (e.tour !== 'LPGA' && e.tour !== 'LET')) return null;
  const lv = herLvl(e.tour); if (lv == null || !isFinite(lv)) return null;
  if (planCache.has(e.key)) return planCache.get(e.key);
  if (!planShift) {   // one level draw per simulated season, shared by every event, so a season's results hang together
    const hs = herSims().herS || 0; let x = 2024;
    const u = () => ((x = (x * 48271) % 2147483647) / 2147483647);
    planShift = Float64Array.from({ length: PLAN_N }, () => { let a = 0, b = 0; while (!a) a = u(); while (!b) b = u(); return hs * Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b); });
  }
  const src = (e.tour === 'LPGA' ? ((D.schedule || {}).events || []) : ((D.schedule_let || {}).events || [])).find((x) => x.d === e.d && x.ev === e.ev) || e;
  const ev = { ...src, ev: src.ev || e.ev, tier: e.tour.toLowerCase(), tour: e.tour };
  let out = null;
  try {
    const tf = typicalField(ev, e.tour);
    if (tf && tf.ratings && tf.ratings.length) {
      let fit = 0; try { const r = fitRowsFor([ev])[0]; fit = r && isFinite(r.fit) ? r.fit : 0; } catch (err) { fit = 0; }
      const days = Math.round((pD(e.end || e.d) - pD(e.d)) / 864e5) + 1;
      const rounds = src.rounds || e.rounds || Math.min(4, Math.max(2, days));
      const cut = cutRule(ev.ev, e.tour, ev.type);
      let seed = 7; for (const ch of e.key) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483646;
      const pos = simEvent(tf.ratings, lv - fit, { sd: RT.sd_pro || RT.sd_round, rounds, cut, n: PLAN_N, seed: seed + 1, herR: herSims().herR, shift: planShift });
      const m = tf.ratings.length + 1, pay = payTable(e.tour, m, !cut), purse = e.purse || src.purse || null;
      const rx = rolexTable(e.tour, ev.ev), cme = e.tour === 'LPGA' ? cmeTable(ev.ev) : null;
      const at = (tab, p) => (p > 0 && tab ? (tab[Math.min(p, tab.length) - 1] || 0) * (p > tab.length ? 0 : 1) : 0);
      const money = purse ? Float64Array.from(pos, (p) => (p > 0 ? (purse * (pay[Math.min(p, pay.length) - 1] || 0)) / 100 : 0)) : null;
      const rolex = rx ? Float64Array.from(pos, (p) => at(rx, p)) : null, cmeA = cme ? Float64Array.from(pos, (p) => at(cme, p)) : null;
      const sm = simSummary(pos);
      out = { pos, money, rolex, cme: cmeA, cut: cut ? sm.cut : 1, hasCut: !!cut, top10: sm.top10, win: sm.win, med: sm.med, purse, fit, basis: tf.basis,
        expMoney: money ? d3.mean(money) : null, expRolex: rolex ? d3.mean(rolex) : null, expCme: cmeA ? d3.mean(cmeA) : null };
    }
  } catch (err) { out = null; }
  planCache.set(e.key, out);
  return out;
}
const ord = (n) => (n == null ? '–' : n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'));
function simChoices() {
  const out = [];
  ((RT && RT.upcoming) || []).forEach((u, i) => { if (u.field && u.field.length) out.push({ g: 'Entry list out', v: `up${i}`, t: `${u.name} (${u.start})` }); });
  ((D.schedule || {}).events || []).forEach((ev, i) => out.push({ g: '2027 LPGA · typical field', v: `L${i}`, t: `${ev.ev.replace(/ pres\. by.*| powered by.*| driven by.*/, '')} (${ev.d})` }));
  ((D.schedule_let || {}).events || []).forEach((ev, i) => out.push({ g: 'LET · typical field', v: `E${i}`, t: `${ev.ev} (${ev.d})` }));
  proEvents().slice(0, 30).forEach(([eid, e]) => out.push({ g: 'Replay a past field', v: `P${eid}`, t: `${e.event} ${e.date.slice(0, 4)}` }));
  return out;
}
function simSetup(v) {
  if (!fitRows.length) renderFit();
  const fitFor = (ev) => { const r = fitRowsFor([ev])[0]; return r ? r.fit : 0; };
  if (v.startsWith('up')) {
    const u = RT.upcoming[+v.slice(2)];
    const evS = [...((D.schedule || {}).events || []).map((e) => ({ ...e, tour: 'LPGA', tier: 'lpga' })), ...((D.schedule_let || {}).events || []).map((e) => ({ ...e, tour: 'LET', tier: 'let' }))].find((e) => (!u.tour || u.tour === e.tour) && Math.abs(pD(e.d) - pD(u.start)) < 4 * 864e5);
    const uf = upField(u);
    return { name: u.name, tour: u.tour, field: uf.field, rows: uf.rows, basis: `the entry list (${u.field_src}, checked ${RT.upcoming_checked})`, fit: evS ? fitFor(evS) : 0, rounds: 4, cut: cutRule(u.name, u.tour, evS && evS.type) };
  }
  if (v[0] === 'L' || v[0] === 'E') {
    const tour = v[0] === 'L' ? 'LPGA' : 'LET';
    const ev = (v[0] === 'L' ? D.schedule : D.schedule_let).events[+v.slice(1)];
    const tf = typicalField(ev, tour); if (!tf) return null;
    return { name: ev.ev, tour, field: tf.ratings, rows: tf.best, basis: tf.basis, fit: fitFor({ ...ev, tier: tour.toLowerCase() }), rounds: ev.rounds || 4, cut: cutRule(ev.ev, tour, ev.type), typical: true };
  }
  const e = RT.events[v.slice(1)], se = SK && SK.events[v.slice(1)];
  if (se) return { name: e.event, tour: e.tour, field: asRatings(se.then), rows: se.best.map((b) => ({ ...b, r: -b.mu })), basis: `the ${e.date.slice(0, 4)} field as it was`, fit: 0, rounds: 4, cut: cutRule(e.event, e.tour, ''), herThen: se.her_then };
  return { name: e.event, tour: e.tour, field: e.ratings, rows: e.best, basis: `the ${e.date.slice(0, 4)} field as it was`, fit: 0, rounds: 4, cut: cutRule(e.event, e.tour, '') };
}
// an entry list with every player's tracked level, when the engine has it
const upField = (u) => { const su = SK && (SK.upcoming || []).find((x) => x.name === u.name && x.start === u.start); return su ? { field: su.field.map((p) => [-p.mu, p.sd, p.sr]), rows: su.field.map((p) => ({ ...p, r: -p.mu })) } : { field: u.field.map((p) => p.r), rows: u.field }; };
function initFieldSim() {
  const box = $('#sim-out'); if (!box) return;
  if (!RT || !RT.events) { box.innerHTML = '<div class="empty">Ratings are built by the weekly update.</div>'; return; }
  const ch = simChoices(), groups = [...new Set(ch.map((c) => c.g))];
  $('#sim-ev').innerHTML = groups.map((g) => `<optgroup label="${esc(g)}">${ch.filter((c) => c.g === g).map((c) => `<option value="${esc(c.v)}">${esc(c.t)}</option>`).join('')}</optgroup>`).join('');
  ['#sim-ev', '#sim-form'].forEach((s) => $(s).addEventListener('change', runFieldSim));
  $('#sim-form').addEventListener('input', () => { $('#sim-form-v').textContent = signed(+$('#sim-form').value, 1); });
  runFieldSim();
}
function runFieldSim() {
  const v = $('#sim-ev').value, S = simSetup(v); if (!S) return;
  const form = +$('#sim-form').value || 0, sd = RT.sd_pro || RT.sd_round;
  const herRel = (S.herThen ? -S.herThen[0] : herLvl(S.tour)) - S.fit - form;
  const pos = simEvent(S.field, herRel, { sd, rounds: S.rounds, cut: S.cut, n: 3000, seed: 99, ...(S.herThen ? { herS: S.herThen[1], herR: S.herThen[2] } : herSims()) });
  const pts = S.tour === 'LPGA' ? cmeTable(S.name) : null;
  const x = simSummary(pos, pts);
  const better = S.field.filter((r) => lvOf(r) < herRel).length, avg = d3.mean(S.field, lvOf) - herRel;
  const hasH2h = (S.rows || []).some((p) => p.h2h !== undefined);
  const rowsHtml = (S.rows || []).slice(0, 15).map((p) => {
    const h = p.h2h;
    return `<tr><td>${esc(p.name)}${p.src === 'ranking' ? ' <span class="sub">(rated from ranking)</span>' : p.src === 'unknown' ? ' <span class="sub">(no data)</span>' : ''}</td><td class="n"><b class="${p.r < herRel ? '' : 'u'}">${signed(p.r - herRel, 1)}</b>${p.sd != null ? `<div class="sub">±${(1.2816 * p.sd).toFixed(1)}</div>` : ''}</td><td class="n">${p.rolex ?? '–'}</td><td class="n">${p.cme ?? '–'}</td>${hasH2h ? `<td class="sub">${h ? `${h[0]} rounds: she was better ${h[1]}, worse ${h[2]}; ${signed(h[3], 1)} a round` : '–'}</td>` : ''}</tr>`;
  }).join('');
  $('#sim-out').innerHTML = `<div class="ministats">
    <div><span class="k">Makes the cut</span><b class="${x.cut >= 0.5 ? 'u' : ''}">${S.cut ? pc(x.cut) : 'no cut'}</b><span class="s">${S.cut ? `top ${S.cut} and ties after 36 holes` : 'everyone plays every round'}</span></div>
    <div><span class="k">Top 25</span><b>${pc(x.top25)}</b><span class="s">top 10 ${pc(x.top10)} · win ${x.win < 0.005 && x.win > 0 ? '<1%' : pc(x.win)}</span></div>
    <div><span class="k">Finish if she makes the cut</span><b>${x.med ? ord(x.med) : '–'}</b><span class="s">${x.med ? `80% range ${ord(x.lo)}–${ord(x.hi)}` : ''}</span></div>
    ${x.pts != null ? `<div><span class="k">Expected CME points</span><b>${x.pts.toFixed(1)}</b><span class="s">averaged over 3,000 runs, missed cuts as 0</span></div>` : ''}</div>
    <p class="hint"><b>The field:</b> ${better} of ${S.field.length} players are rated better than her; on average the field is ${Math.abs(avg).toFixed(1)} strokes a round ${avg < 0 ? 'better' : 'worse'} than her${S.fit ? `, after a course fit of ${signed(S.fit, 1)} a round` : ''}. Field from ${esc(S.basis)}.</p>
    ${rowsHtml ? `<h3 class="mt">${S.typical ? 'Strongest players in that field' : 'Strongest players in the field'}</h3><div class="scroll"><table class="mini-t"><thead><tr><th>Player</th><th class="n">vs her a round</th><th class="n">Rolex then</th><th class="n">CME then</th>${hasH2h ? '<th>Head to head with her</th>' : ''}</tr></thead><tbody>${rowsHtml}</tbody></table></div><p class="hint">Negative means the player is expected to score that many strokes a round better than her.${SK ? ' The small number under it is how sure that level is (80% range).' : ''}</p>` : ''}
    ${SK ? `<p class="hint">${S.herThen ? 'Everyone is at the level they had going into that week, her included.' : 'Every player is at her level today.'} Each of the 3,000 runs first draws every player's level from its uncertainty (a player seen in few rounds could be much better or worse than her rating), then each round from that player's own round-to-round spread.</p>` : ''}`;
}
function renderStrength() {
  const box = $('#str-out'); if (!box) return;
  if (!RT || !RT.events) { box.innerHTML = '<div class="empty">Ratings are built by the weekly update.</div>'; return; }
  const allEv = proEvents(), ev = allEv.filter(([id]) => inCur(id)), byId = Object.fromEntries(D.events.map((e) => [e.id, e]));
  const lp = allEv.filter(([, e]) => e.tour === 'LPGA'), base = lp.length ? d3.mean(lp, ([, e]) => e.str) : 0;   // the baseline stays her whole LPGA career
  const E = RT.effect && (RT.effect.pro || RT.effect.all);
  const clear = E && Math.abs(E.slope) >= 2 * E.se;
  box.innerHTML = `<div class="ministats"><div><span class="k">Her level on the LPGA</span><b>${signed(herLvlOld('LPGA') - base, 1)}</b><span class="s">strokes a round against the average LPGA field (${RT.her.n_lpga} LPGA rounds)</span></div>
    <div><span class="k">Players rated</span><b>${RT.players.toLocaleString()}</b><span class="s">from ${RT.rounds.toLocaleString()} stored field rounds</span></div>
    ${RT.her.rolex_now ? `<div><span class="k">Rolex Ranking now</span><b>${RT.her.rolex_now}</b><span class="s">${RT.her.cme_now ? `Race to CME Globe ${ord(RT.her.cme_now)}` : ''}</span></div>` : ''}
    ${E ? `<div><span class="k">Does a stronger field hurt her score?</span><b>${clear ? (E.slope < 0 ? 'Yes, a little' : 'No') : 'No clear sign'}</b><span class="s">${signed(-E.slope / 10, 2)} strokes a round per 0.1 stroke stronger field, ± ${(E.se / 10).toFixed(2)} (${E.rounds} rounds)</span></div>` : ''}</div>
    <div class="scroll mt"><table class="mini-t"><thead><tr><th>Event</th><th class="n">Field vs average LPGA field</th><th class="n">Rolex top 100 in field</th><th class="n">Her Rolex then</th><th class="n">Her CME then</th><th class="n">Her finish</th></tr></thead><tbody>${ev.length ? '' : `<tr><td colspan="6" class="sub">No pro events with a rated field in this filter.</td></tr>`}${ev.map(([id, e]) => `<tr><td><b>${esc(e.event)}</b><div class="sub">${esc(fD(pD(e.date)))} · ${e.n} players · strongest: ${esc((e.best[0] || {}).name || '–')}</div></td><td class="n"><b class="${e.str - base < 0 ? '' : 'u'}">${signed(e.str - base, 2)}</b></td><td class="n">${e.rolex_week ? e.rolex_top100 : '–'}</td><td class="n">${e.her_rolex ?? '–'}</td><td class="n">${e.her_cme ? ord(e.her_cme) : '–'}</td><td class="n">${esc((byId[id] || {}).pos || '–')}</td></tr>`).join('')}</tbody></table></div>
    <p class="hint">Every player in the stored fields gets a rating: how many strokes a round better or worse than average they score once each round's difficulty is taken out, fitted all at once so a player who only meets strong fields isn't flattered. Recent golf counts more (half-life ${RT.half_life} years), and players with few rounds lean on their Rolex Ranking at the time. Negative field numbers mean a stronger field than the average LPGA event. Race to CME Globe standings at the time come from the points earned before each event. World ranks are saved every week from the LET member list (which carries every member's Rolex Ranking; the Rolex site itself blocks automated access), so "Rolex then" fills in for events from December 2026 on. The LET publishes no week-by-week Order of Merit, so LET standings at the time are not shown.</p>
    ${E ? `<p class="hint">The test: her score each round, after taking out the round's difficulty and her own level, against the field's average rating. Across her ${E.events} pro events the fields differ by only ${E.spread} strokes, so the answer is ${clear ? 'a lean, not proof' : 'not distinguishable from zero. Field strength stays out of her score prediction and only changes where she finishes'}.</p>` : ''}`;
}
// her level, tracked round by round (the field engine), with an optional comparison player
function renderSkillTrend() {
  const card = $('#skill-card'); if (!card) return;
  if (D.predictor_only || !SK || !SK.her.series || !SK.her.series.length) { card.remove(); return; }
  const H = SK.her, z = 1.2816;
  $('#skill-stats').innerHTML = `<div><span class="k">Level now</span><b class="${H.mu > 0 ? 'u' : ''}">${signed(H.mu, 2)}</b><span class="s">strokes a round against the average LPGA-field player</span></div>
    <div><span class="k">Likely range</span><b>${signed(H.mu - z * H.sd, 1)} … ${signed(H.mu + z * H.sd, 1)}</b><span class="s">where her true level sits, 8 times in 10</span></div>
    ${H.pct_active != null ? `<div><span class="k">Better than</span><b>${Math.round(100 * H.pct_active)}%</b><span class="s">of the pros seen in her fields in the last two years</span></div>` : ''}
    <div><span class="k">Round-to-round spread</span><b>±${H.sd_round.toFixed(2)}</b><span class="s">one standard deviation, in strokes</span></div>`;
  const sel = $('#sk-cmp'), C = SK.compare || {};
  if (!sel.options.length) {
    const strong = Object.keys(C).filter((k) => C[k].strong), met = Object.keys(C).filter((k) => !C[k].strong).sort((a, b) => C[b].met - C[a].met);
    sel.innerHTML = `<option value="">No comparison</option><optgroup label="Strongest players now">${strong.map((k) => `<option>${esc(k)}</option>`).join('')}</optgroup><optgroup label="Met most often">${met.map((k) => `<option>${esc(k)}</option>`).join('')}</optgroup>`;
    sel.addEventListener('change', renderSkillTrend);
  }
  const fig = $('#fig-skill'), W = fig.clientWidth || 900, Ht = 300, m = { l: 44, r: 16, t: 16, b: 28 };
  const pts = H.series.map((r) => ({ d: pD(r[0]), y: r[1], x: r[4], s: r[5], eid: r[6], rn: r[7] }));
  const cmp = sel.value && C[sel.value] ? C[sel.value].pts.map((r) => ({ d: pD(r[0]), x: r[1], s: r[2] })) : [];
  const xs = d3.scaleUtc().domain([d3.min([...pts, ...cmp], (p) => p.d), new Date(Math.max(+d3.max(pts, (p) => p.d), Date.now()))]).range([m.l, W - m.r]);
  const lo = d3.min([...pts, ...cmp], (p) => p.x - z * p.s), hi = d3.max([...pts, ...cmp], (p) => p.x + z * p.s);
  const ys = d3.scaleLinear().domain([Math.min(lo - 2.5, -4), Math.max(hi + 2.5, 3)]).range([Ht - m.b, m.t]).clamp(true);
  let svg = `<svg viewBox="0 0 ${W} ${Ht}" role="img" aria-label="Her level over time">`;
  ys.ticks(6).forEach((t) => { svg += `<line class="gl" x1="${m.l}" x2="${W - m.r}" y1="${ys(t)}" y2="${ys(t)}" stroke="var(--rule)" ${t === 0 ? '' : 'stroke-dasharray="2 3"'}/><text x="${m.l - 6}" y="${ys(t) + 4}" text-anchor="end">${t > 0 ? '+' + t : t < 0 ? '−' + Math.abs(t) : 0}</text>`; });
  xs.ticks(W < 520 ? 4 : 7).forEach((t) => { svg += `<text x="${xs(t)}" y="${Ht - 8}" text-anchor="middle">${t.getUTCFullYear()}</text>`; });
  svg += `<text x="${m.l + 6}" y="${ys(0) + 14}" text-anchor="start" class="lab0">Average LPGA-field player</text>`;
  const band = (arr) => d3.area().x((p) => xs(p.d)).y0((p) => ys(p.x - z * p.s)).y1((p) => ys(p.x + z * p.s)).curve(d3.curveStepAfter)(arr);
  const line = (arr) => d3.line().x((p) => xs(p.d)).y((p) => ys(p.x)).curve(d3.curveStepAfter)(arr);
  const now = { d: new Date(), x: H.mu, s: H.sd }, herP = [...pts, now];
  if (cmp.length) { const c2 = [...cmp, { ...cmp[cmp.length - 1], d: new Date() }]; svg += `<path d="${band(c2)}" fill="var(--gold)" opacity=".12"/><path d="${line(c2)}" fill="none" stroke="var(--gold-ink)" stroke-width="2" stroke-dasharray="5 3"/><text x="${xs(c2[c2.length - 1].d) - 4}" y="${ys(c2[c2.length - 1].x) - 7}" text-anchor="end" class="lab">${esc(sel.value)}</text>`; }
  svg += `<path d="${band(herP)}" fill="var(--red)" opacity=".14"/>`;
  pts.forEach((p) => { svg += `<circle cx="${xs(p.d)}" cy="${ys(p.y)}" r="2.2" fill="var(--muted)" opacity=".45"/>`; });
  svg += `<path d="${line(herP)}" fill="none" stroke="var(--red)" stroke-width="2.2"/><circle cx="${xs(now.d)}" cy="${ys(now.x)}" r="4.5" fill="var(--red)"/>`;
  svg += `<line id="sk-x" x1="0" x2="0" y1="${m.t}" y2="${Ht - m.b}" stroke="var(--ink)" opacity="0"/><rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${Ht - m.t - m.b}" fill="transparent" id="sk-hit"/>`;
  fig.innerHTML = svg + '</svg>';
  const byId_ = Object.fromEntries(D.events.map((e) => [e.id, e])), es = LANG === 'es';
  const hit = fig.querySelector('#sk-hit'), vx = fig.querySelector('#sk-x');
  hit.addEventListener('mousemove', (ev) => {
    const [mx] = d3.pointer(ev, fig.querySelector('svg')); const dt = xs.invert(mx);
    const p = pts.reduce((a, b) => (Math.abs(b.d - dt) < Math.abs(a.d - dt) ? b : a), pts[0]);
    vx.setAttribute('x1', xs(p.d)); vx.setAttribute('x2', xs(p.d)); vx.setAttribute('opacity', 0.25);
    const e = byId_[p.eid] || {};
    tipShow(fig, ev, `<b>${esc(e.ev || p.eid)}</b>${esc(fD(p.d))} · ${es ? 'vuelta' : 'round'} ${p.rn}<br>${es ? 'Esa vuelta' : 'That round'}: ${signed(p.y, 1)} ${es ? 'frente a la jugadora media' : 'against the average player'}<br>${es ? 'Nivel después' : 'Level after it'}: ${signed(p.x, 2)} (80%: ${signed(p.x - z * p.s, 1)} … ${signed(p.x + z * p.s, 1)})`);
  });
  hit.addEventListener('mouseleave', () => { tipHide(fig); vx.setAttribute('opacity', 0); });
  $('#skill-hint').textContent = "Each dot is one round, scored against the average player in an LPGA field once that round's difficulty is taken out (above the line is better). The red line is her tracked level after each round and the band is where it sits 8 times in 10: it widens when she has not played for a while and narrows as rounds come in. College and amateur rounds are on the same scale. The dot on the right is today, with her LPGA season strokes gained and Rolex Ranking counted in.";
}
// status tracker: each picked 2027 start played 800 times against its typical field
const trackerCache = new Map();
function trackerSims(pick, better) {
  if (!RT || !RT.events || !RT.cme_points) return null;
  const sd = RT.sd_pro || RT.sd_round;
  return pick.map((ev) => {
    const tf = typicalField(ev, 'LPGA'); if (!tf) return null;
    const ck = ev.ev + '|' + better; if (trackerCache.has(ck)) return trackerCache.get(ck);
    const fr = fitRows.find((f) => f.ev === ev);
    const pos = simEvent(tf.ratings, herLvl('LPGA') - (fr ? fr.fit : 0) - better, { sd, rounds: ev.rounds || 4, cut: cutRule(ev.ev, 'LPGA', ev.type), n: 500, seed: 7 + ev.ev.length, ...herSims() });
    const pts = cmeTable(ev.ev);
    const out = { pos, pts: Array.from(pos).map((p) => (p > 0 && p <= pts.length ? pts[p - 1] : 0)), cut: Array.from(pos).filter((p) => p > 0).length / pos.length };
    trackerCache.set(ck, out); return out;
  });
}


/* ---------- Dec 2026 widgets: part of the game, pressure, travel, course finder, conditions vs field,
   hole map for the next course, the week ahead, head-to-head ladder, Olympic projection ---------- */
const IN = D.insights;
// strokes against her normal level: better (+) runs right in the under-par colour, worse (−) runs left in grey;
// the thin line is the ± range, and a bar whose range crosses zero is faded (too close to call)
const seBar = (rows, lim, key = true) => `<div class="bars se"><div class="bar hd" aria-hidden="true"><span></span><span class="axis"><span>← Worse</span><span>Better →</span></span><span></span></div>${rows.map((d) => { const w = Math.min(50, (Math.abs(d.v) / lim) * 50), at = (x) => Math.max(0, Math.min(100, 50 + (x / lim) * 50)); const noise = d.se != null && Math.abs(d.v) < d.se; return `<div class="bar${noise ? ' noise' : ''}"><span class="lbl">${esc(d.label)}</span><span class="trk"><span class="mid"></span><span class="fil ${d.v >= 0 ? 'good' : 'bad'}" style="left:${d.v < 0 ? 50 - w : 50}%;width:${w}%"></span>${d.se != null ? `<span class="err" style="left:${at(d.v - d.se)}%;width:${at(d.v + d.se) - at(d.v - d.se)}%"></span>` : ''}</span><span class="num"><b class="${d.v > 0 && !noise ? 'u' : ''}">${signed(d.v)}</b>${d.se != null ? ` <span class="sub">±${d.se.toFixed(2)}</span>` : ''} <span class="sub">(${d.n})</span></span></div>`; }).join('')}${key && rows.some((d) => d.se != null) ? '<p class="hint se-key">Thin line: the likely range. Faded bars: the range crosses zero, so too close to call.</p>' : ''}</div>`;
const hav = (a, b) => { const R = 6371, p1 = a[0] * Math.PI / 180, p2 = b[0] * Math.PI / 180, dp = p2 - p1, dl = (b[1] - a[1]) * Math.PI / 180; const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const isHer = (n) => /chacarra/i.test(n || '');
const arr = (v) => (Array.isArray(v) ? v : typeof v === 'string' && v.trim().startsWith('[') ? JSON.parse(v) : null);

/* part of the game: LPGA season stats against the whole tour */
function renderPartGame() {
  const box = $('#pg-out'); if (!box) return;
  const S = D.lpga_stats;
  const letR = cur.rs.filter((r) => r.sg_total != null), anyLet = D.rounds.some((r) => r.sg_total != null);
  if (!S && !anyLet) { box.innerHTML = '<div class="empty">LPGA season stats arrive with the weekly update.</div>'; return; }
  const yrs = S ? Object.keys(S).sort().reverse().filter((y) => (S[y].sg || { rows: [] }).rows.some(([n]) => isHer(n))) : [];
  const y = F.year === 'All' ? yrs[0] : yrs.find((v) => v === F.year), showT = y && cur.ev.some((e) => e.d.slice(0, 4) === y && /LPGA/.test(e.tour));
  let html = '';
  if (showT) {
    const T = S[y];
    const metric = (tab, col, label, better, fmt) => {
      const t = T[tab]; if (!t) return null;
      const ci = t.cols.indexOf(col); const vals = t.rows.map(([n, v]) => [n, v[ci]]).filter(([, v]) => v != null && v !== '').map(([n, v]) => [n, +v]);
      const me = vals.find(([n]) => isHer(n)); if (!me) return null;
      const sorted = vals.map(([, v]) => v).sort((a, b) => (better === 'high' ? b - a : a - b));
      const rank = sorted.findIndex((v) => (better === 'high' ? v <= me[1] : v >= me[1])) + 1;
      const med = sorted[Math.floor(sorted.length / 2)];
      return { label, v: me[1], rank, n: sorted.length, med, pct: 1 - (rank - 1) / Math.max(1, sorted.length - 1), fmt };
    };
    const f2 = (v) => signed(v, 2), pctF = (v) => `${(100 * v).toFixed(1)}%`;
    const rows = [
      metric('sg', 'strokes_gained_average', 'Strokes gained: total', 'high', f2),
      metric('sg', 'strokes_gained_off_the_tee_average', 'Off the tee', 'high', f2),
      metric('sg', 'strokes_gained_approach_the_green_average', 'Approach', 'high', f2),
      metric('sg', 'strokes_gained_around_the_green_average', 'Around the green', 'high', f2),
      metric('sg', 'strokes_gained_putting_average', 'Putting', 'high', f2),
      metric('drive', 'drive_distance_average', 'Driving distance (yd)', 'high', (v) => v.toFixed(1)),
      metric('gir', 'greens_in_regulation_percentage', 'Greens in regulation', 'high', pctF),
      metric('sand', 'sand_save_percentage', 'Sand saves', 'high', pctF),
      metric('putts', 'putts_per_round_average', 'Putts per round', 'low', (v) => v.toFixed(2)),
      metric('scoring', 'scoring_average_per_round', 'Scoring average', 'low', (v) => v.toFixed(2)),
    ].filter(Boolean);
    html += `<h3>${y} LPGA season, against every player with enough rounds</h3><div class="pgrid">${rows.map((r) => `<div class="pg"><span class="k">${esc(r.label)}</span><b>${r.fmt(r.v)}</b><span class="s">${ord(r.rank)} of ${r.n} · tour median ${r.fmt(r.med)}</span><span class="pbar"><span style="width:${Math.round(100 * r.pct)}%"></span></span></div>`).join('')}</div>
      <p class="hint">Strokes gained compares each shot with what an average LPGA player would take from the same spot, summed per round. The bar shows how much of the tour she is ahead of (full bar = best on tour). Source: LPGA.com season statistics.</p>`;
  }
  if (letR.length) {
    const cats = [['sg_total', 'Total'], ['sg_ott', 'Off the tee'], ['sg_app', 'Approach'], ['sg_arg', 'Around the green'], ['sg_putt', 'Putting']];
    const rs = cats.map(([k, l]) => ({ label: l, v: d3.mean(letR, (r) => r[k]), n: letR.length }));
    html += `<h3 class="mt">LET events with strokes gained (${letR.length} rounds, against that field)</h3>${seBar(rs, Math.max(0.5, d3.max(rs, (d) => Math.abs(d.v))) * 1.1)}`;
  }
  box.innerHTML = html || '<div class="empty">No LPGA season or LET strokes gained in this filter.</div>';
}

/* pressure: strokes gained against the field in different situations, against her normal level */
function renderSituations() {
  const box = $('#press-out'); if (!box) return;
  if (!IN || !IN.pressure) { box.innerHTML = '<div class="empty">Built by the weekly update.</div>'; return; }
  // with a filter on, rebuild each situation from the rounds the filter keeps (normal level stays her career one)
  const PR = filtOn() && IN.rounds ? (() => {
    const g = {};
    IN.rounds.filter((r) => inCur(r.e) && rdOk(r.e, r.r)).forEach((r) => ['all', ...r.tags].forEach((t) => (g[t] = g[t] || []).push(r.adj)));
    return IN.pressure.map((p) => (g[p.k] ? { k: p.k, label: p.label, ...summ(g[p.k]) } : null)).filter(Boolean);
  })() : IN.pressure;
  if (!PR.some((p) => p.k !== 'all')) { box.innerHTML = '<div class="empty">No rounds against a stored field in this filter.</div>'; return; }
  const rows = PR.filter((p) => p.k !== 'all').map((p) => ({ label: p.label, v: p.sg, se: p.se, n: p.n }));
  const cl = PR.find((p) => p.k === 'cut_line');
  box.innerHTML = `${seBar(rows, Math.max(1, d3.max(rows, (d) => Math.abs(d.v) + (d.se || 0))) * 1.05)}
    <p class="hint">Strokes a round better (+) or worse (−) than her normal level against the field, in each situation; the small number is how many rounds. "Normal level" is her average against the field in that stage of her career (pro ${signed(IN.era_mean['Pro tours'] ?? 0)}, college ${signed(IN.era_mean.College ?? 0)}, amateur ${signed(IN.era_mean.Amateur ?? 0)} a round), so stronger pro fields don't count against her. Positions come from the stored fields' running totals. ± is one standard error: anything inside about twice that could be chance.</p>
    ${cl && cl.sg < -2 * cl.se ? `<p class="hint"><b>Worth watching:</b> in second rounds she starts within ten places of the cut number she has averaged ${signed(cl.sg)} against her normal level (${cl.n} rounds). Starting in contention she has played better than normal, so this looks specific to the cut line rather than to pressure in general.</p>` : ''}`;
}

/* travel */
function renderTravel() {
  const box = $('#trav-out'); if (!box) return;
  if (!IN || !IN.travel) { box.innerHTML = '<div class="empty">Built by the weekly update.</div>'; return; }
  const T = IN.travel.filter((t) => inCur(t.e)), pro = T.filter((t) => t.era === 'Pro tours');
  if (!T.length) { box.innerHTML = '<div class="empty">No trips to events in this filter.</div>'; return; }
  // with a filter on, rebuild the distance and time-zone comparisons from the trips it keeps (same rules as scripts/insights.py)
  const KMB = ['Under 500 km', '500–3,000 km', '3,000–7,000 km', 'Over 7,000 km'], TZB = ['0–2 time zones', '3–5 time zones', '6+ time zones'];
  const regroup = (key, order) => { const g = {}; T.filter((t) => t.sg != null && t.days <= 60 && t.adj_r1 != null).forEach((t) => (g[key(t)] = g[key(t)] || []).push(t.adj_r1)); return order.filter((k) => g[k]).map((k) => ({ k, ...summ(g[k]) })); };
  const byKm = filtOn() ? regroup((t) => KMB[t.km < 500 ? 0 : t.km < 3000 ? 1 : t.km < 7000 ? 2 : 3], KMB) : IN.travel_by_km;
  const byTz = filtOn() ? regroup((t) => TZB[t.tz <= 2 ? 0 : t.tz <= 5 ? 1 : 2], TZB) : IN.travel_by_tz;
  const UN = unitGet(), cv = (km) => (UN === 'mi' ? km / 1.609344 : km), ul = UN === 'mi' ? 'mi' : 'km';
  const KM_MI = { 'Under 500 km': 'Under 310 mi', '500–3,000 km': '310–1,860 mi', '3,000–7,000 km': '1,860–4,350 mi', 'Over 7,000 km': 'Over 4,350 mi' };
  const tot = d3.sum(T, (t) => t.km), proKm = d3.sum(pro, (t) => t.km), proH = d3.sum(pro, (t) => t.flight_h || 0);
  const rows = (list) => list.map((d) => ({ label: UN === 'mi' ? KM_MI[d.k] || d.k : d.k, v: d.sg, se: d.se, n: d.n }));
  const lim = Math.max(1, (d3.max([...byKm, ...byTz], (d) => Math.abs(d.sg) + (d.se || 0)) || 0)) * 1.05;
  const recent = T.slice(-14).reverse();
  box.innerHTML = `<div class="seg tr-units" role="group" aria-label="Distance units">${[['mi', 'Miles'], ['km', 'Km']].map(([u, l]) => `<button type="button" data-u="${u}" aria-pressed="${UN === u}">${l}</button>`).join('')}</div><div class="ministats"><div><span class="k">${filtOn() ? 'Travel to these events' : 'Career travel between events'}</span><b>${Math.round(cv(tot)).toLocaleString()} ${ul}</b><span class="s">${T.length} trips · ${(tot / 40075).toFixed(1)} times round the world</span></div>
    <div><span class="k">Flights</span><b>${d3.sum(T, (t) => (t.legs != null ? t.legs : t.flight_h ? 1 : 0)).toLocaleString()}</b><span class="s">about ${Math.round(d3.sum(T, (t) => t.flight_h || 0))} hours in the air · ${T.filter((t) => !t.flight_h).length} drives</span></div>
    <div><span class="k">As a pro</span><b>${Math.round(cv(proKm)).toLocaleString()} ${ul}</b><span class="s">${d3.sum(pro, (t) => (t.legs != null ? t.legs : t.flight_h ? 1 : 0))} flights · about ${Math.round(proH)} hours in the air</span></div>
    <div><span class="k">Longest hop</span><b>${Math.round(cv(d3.max(T, (t) => t.km))).toLocaleString()} ${ul}</b><span class="s">${esc((T.find((t) => t.km === d3.max(T, (x) => x.km)) || {}).ev || '')}</span></div></div>
    <div class="grid2 tight"><div><h3>First round against her normal level, by distance travelled</h3>${seBar(rows(byKm), lim)}</div><div><h3>By time zones crossed</h3>${seBar(rows(byTz), lim)}</div></div>
    <h3 class="mt">Latest trips</h3><div class="scroll"><table class="mini-t"><thead><tr><th>To</th><th>From</th><th class="n">Distance</th><th class="n">Flight</th><th class="n">Time zones</th><th class="n">Days</th><th class="n">Round 1 vs field</th></tr></thead><tbody>${recent.map((t) => `<tr><td><b>${esc(t.ev)}</b><div class="sub">${esc(fD(pD(t.d)))}</div></td><td class="sub">${esc(t.from)}${t.via && t.via.length ? `<div>via ${esc(t.via.join(', '))}</div>` : ''}</td><td class="n">${Math.round(cv(t.km)).toLocaleString()} ${ul}</td><td class="n">${t.flight_h ? t.flight_h + ' h' : t.drive_h != null ? `drive ${t.drive_h} h` : '–'}${t.legs > 1 ? `<div class="sub"><span>${t.legs} flights</span></div>` : ''}</td><td class="n">${t.tz}</td><td class="n">${t.days}</td><td class="n">${t.sg_r1 == null ? '–' : `<b class="${t.sg_r1 >= 0 ? 'u' : ''}">${signed(t.sg_r1, 1)}</b>`}</td></tr>`).join('')}</tbody></table></div>
    <p class="hint">Distance is the straight line between the two venues, or along her actual route with its connections where one is recorded; flight time assumes about 780 km/h plus 45 minutes, and trips under 400 km count as a drive. Time zones come from the change in longitude, so they are approximate. Round 1 is measured against her normal level in that stage of her career, like the pressure widget. Gaps over 60 days are left out of the comparison.</p>`;
  box.querySelectorAll('.tr-units [data-u]').forEach((b) => b.addEventListener('click', () => unitSet(b.dataset.u)));
  if (LANG === 'es') applyLang(box);
}

/* course finder: the courses she has played that look most like any course */
function courseFeat(pars, yards, turf) {
  const ps = pars.map(Number), ys = (yards || []).map(Number);
  const by = (p) => ps.map((x, i) => (x === p ? ys[i] : null)).filter((v) => v);
  const tot = ys.length === 18 && ys.every((v) => v) ? d3.sum(ys) : null;
  return { par: d3.sum(ps), p3: ps.filter((x) => x === 3).length, p5: ps.filter((x) => x === 5).length, tot, l3: by(3).length ? d3.mean(by(3)) : null, l4: by(4).length ? d3.mean(by(4)) : null, l5: by(5).length ? d3.mean(by(5)) : null, turf };
}
function courseDist(a, b) {
  let d = 0, w = 0;
  const add = (x, y, sc, wt) => { if (x == null || y == null) return; d += wt * ((x - y) / sc) ** 2; w += wt; };
  add(a.tot, b.tot, 250, 3); add(a.l3, b.l3, 15, 1); add(a.l4, b.l4, 20, 1.5); add(a.l5, b.l5, 25, 1); add(a.par, b.par, 1, 1); add(a.p3, b.p3, 1, 0.5); add(a.p5, b.p5, 1, 0.5);
  d += 1.5 * (a.turf === b.turf ? 0 : a.turf === 'links' || b.turf === 'links' ? 2 : 1); w += 1.5;
  return w ? Math.sqrt(d / w) : 9;
}
function finderCourses() {
  const out = [];
  Object.entries(M.courses || {}).forEach(([k, c]) => out.push({ k, name: c.name, loc: c.loc, pars: arr(c.pars) || [], yards: arr(c.yards), turf: c.turf, played: true, rounds: c.rounds }));
  [...((D.schedule || {}).events || []), ...((D.schedule_let || {}).events || [])].forEach((ev) => { const k = ckeyJS(ev.course); if (out.some((c) => c.k === k)) return; const mc = (M.courses || {})[k]; out.push({ k, name: ev.course, loc: ev.loc, pars: ev.pars || (mc ? arr(mc.pars) : null), yards: ev.yards || null, turf: ev.turf, played: false, ev: ev.ev }); });
  return out.filter((c) => c.pars && c.pars.length === 18);
}
function initFinder() {
  const box = $('#cf-out'); if (!box || !M) return;
  const cs = finderCourses().sort((a, b) => (a.played === b.played ? a.name.localeCompare(b.name) : a.played ? 1 : -1));
  $('#cf-course').innerHTML = `<optgroup label="New to her (2027 schedules)">${cs.filter((c) => !c.played).map((c) => `<option value="${esc(c.k)}">${esc(c.name)} · ${esc(c.ev || c.loc || '')}</option>`).join('')}</optgroup><optgroup label="Courses she has played">${cs.filter((c) => c.played).map((c) => `<option value="${esc(c.k)}">${esc(c.name)}</option>`).join('')}</optgroup>`;
  $('#cf-course').addEventListener('change', runFinder); runFinder();
}
function runFinder() {
  const cs = finderCourses(), t = cs.find((c) => c.k === $('#cf-course').value); if (!t) return;
  const ft = courseFeat(t.pars, t.yards, t.turf);
  const sgOf = new Map((FD.rounds || []).map((r) => [r.id + '|' + r.rn, r.sg]));
  const her = (k) => { const rs = D.rounds.filter((r) => !r.team && ckeyJS(r.course || (byId.get(r.id) || {}).course) === k && r.tp != null); const sg = rs.map((r) => sgOf.get(r.id + '|' + r.rn)).filter((v) => v != null); return { n: rs.length, tp: rs.length ? d3.mean(rs, (r) => r.tp) : null, sg: sg.length ? d3.mean(sg) : null, nsg: sg.length }; };
  const sim = cs.filter((c) => c.played && c.k !== t.k).map((c) => ({ c, d: courseDist(ft, courseFeat(c.pars, c.yards, c.turf)), h: her(c.k) })).filter((x) => x.h.n).sort((a, b) => a.d - b.d).slice(0, 6);
  const wsg = sim.filter((x) => x.h.sg != null); const est = wsg.length ? d3.sum(wsg, (x) => x.h.sg * x.h.nsg / (0.5 + x.d)) / d3.sum(wsg, (x) => x.h.nsg / (0.5 + x.d)) : null;
  $('#cf-res').innerHTML = `<p class="hint">${esc(t.name)}: par ${ft.par}${ft.tot ? `, ${ft.tot.toLocaleString()} yd` : ''}, ${ft.p3} par 3s and ${ft.p5} par 5s, ${esc(t.turf || '')} turf${t.played ? `. She has played it (${t.rounds} rounds).` : '. New to her.'}</p>
    <div class="scroll"><table class="mini-t"><thead><tr><th>Most similar courses she has played</th><th class="n">Likeness</th><th class="n">Rounds</th><th class="n">Her average</th><th class="n">vs the field</th></tr></thead><tbody>${sim.map((x) => `<tr><td><b>${esc(x.c.name)}</b><div class="sub">${esc(x.c.loc || '')} · par ${d3.sum(x.c.pars)}${x.c.yards ? `, ${d3.sum(x.c.yards).toLocaleString()} yd` : ''} · ${esc(x.c.turf || '')}</div></td><td class="n">${Math.max(0, Math.round(100 - 40 * x.d))}%</td><td class="n">${x.h.n}</td><td class="n">${fmtTPx(x.h.tp)}</td><td class="n">${x.h.sg == null ? '–' : `<b class="${x.h.sg >= 0 ? 'u' : ''}">${signed(x.h.sg, 1)}</b>`}</td></tr>`).join('')}</tbody></table></div>
    ${est != null ? `<p class="hint">On the courses most like this one she has averaged <b>${signed(est, 1)}</b> strokes a round against the field (closer matches count more).</p>` : ''}
    <p class="hint">Likeness compares total length, the average length of the par 3s, 4s and 5s, par, the number of par 3s and 5s, and the turf. Courses with no stored yardage are matched on par layout and turf only.</p>`;
}

/* conditions against the field (weather is the same for everyone, so this shows how she handles it relative to them) */
function renderCondField() {
  const box = $('#condf-out'); if (!box) return;
  const allR = (FD.rounds || []).map((r) => { const w = wxOf(r.id); const d = w && w[r.rn - 1]; const e = byId.get(r.id); return d && e && r.sg != null ? { ...r, d, era: e.era } : null; }).filter(Boolean);
  const rs = allR.filter((r) => inCur(r.id) && rdOk(r.id, r.rn));   // the filters pick the rounds; her normal level stays her career one
  if (rs.length < (filtOn() ? 5 : 20)) { box.innerHTML = `<div class="empty">${filtOn() ? 'Not enough rounds with both weather and a stored field in this filter.' : 'Not enough rounds with both weather and a stored field yet.'}</div>`; return; }
  const em = d3.rollup(allR, (v) => d3.mean(v, (r) => r.sg), (r) => r.era);
  const adj = (r) => r.sg - em.get(r.era);
  const grp = (label, f) => { const v = rs.filter(f); return v.length >= 5 ? { label, v: d3.mean(v, adj), se: d3.deviation(v, adj) / Math.sqrt(v.length), n: v.length } : null; };
  const wind = [grp('Wind under 15 km/h', (r) => r.d.w < 15), grp('Wind 15–24 km/h', (r) => r.d.w >= 15 && r.d.w < 25), grp('Wind 25 km/h and up', (r) => r.d.w >= 25)].filter(Boolean);
  const gust = [grp('Gusts under 35 km/h', (r) => r.d.g < 35), grp('Gusts 35–49 km/h', (r) => r.d.g >= 35 && r.d.g < 50), grp('Gusts 50 km/h and up', (r) => r.d.g >= 50)].filter(Boolean);
  const temp = [grp('Under 15 °C', (r) => r.d.t < 15), grp('15–24 °C', (r) => r.d.t >= 15 && r.d.t < 25), grp('25 °C and up', (r) => r.d.t >= 25)].filter(Boolean);
  const rain = [grp('Dry (under 1 mm)', (r) => r.d.r < 1), grp('Some rain (1–5 mm)', (r) => r.d.r >= 1 && r.d.r < 5), grp('Wet (5 mm and up)', (r) => r.d.r >= 5)].filter(Boolean);
  const wave = [grp('Early half of the draw', (r) => r.w === 'early'), grp('Late half of the draw', (r) => r.w === 'late')].filter(Boolean);
  const all = [...wind, ...gust, ...temp, ...rain, ...wave], lim = Math.max(1, d3.max(all, (d) => Math.abs(d.v) + (d.se || 0))) * 1.05;
  // one cell per group, so groups line up across the two columns; groups with no rounds are left out
  box.innerHTML = `<div class="wxgroups">${[['Wind', wind], ['Temperature', temp], ['Gusts', gust], ['Rain', rain], ['Tee time', wave]].filter(([, g]) => g.length).map(([h, g]) => `<div><h3>${h}</h3>${seBar(g, lim, false)}</div>`).join('')}</div>
    <p class="hint">Thin line: the likely range. Faded bars: the range crosses zero, so too close to call.</p>
    <p class="hint">Strokes a round better (+) or worse (−) than her normal level against the field (${rs.length} rounds with stored weather and field). Everyone in the round faced the same weather, so this shows whether she copes with it better or worse than the players around her. Weather is the day's maximum wind and gusts, mean temperature and total rain at the course (Open-Meteo). The tee-time halves use each round's real draw.</p>`;
}

/* hole map for her next course */
function nextEvent() {
  const today = new Date().toISOString().slice(0, 10);
  const up = (RT && RT.upcoming || []).find((u) => u.start >= today);
  const sch = [...((D.schedule || {}).events || []).filter((e) => e.type !== 'team').map((e) => ({ ...e, tour: 'LPGA', tier: 'lpga' })), ...((D.schedule_let || {}).events || []).map((e) => ({ ...e, tour: 'LET', tier: 'let' })), ...((D.schedule_epson || {}).events || []).map((e) => ({ ...e, tour: 'Epson', tier: 'lpga' }))].filter((e) => e.d >= today).sort((a, b) => (a.d < b.d ? -1 : 1));
  if (up) { const m = sch.find((e) => (!up.tour || up.tour === e.tour) && Math.abs(pD(e.d) - pD(up.start)) < 4 * 864e5); return { ev: m || { ev: up.name, d: up.start, tour: up.tour, tier: up.tour.toLowerCase() }, up, entered: true }; }
  const firstLPGA = sch.find((e) => e.tour === 'LPGA' && e.type === 'regular');
  return firstLPGA ? { ev: firstLPGA, up: null, entered: false } : null;
}
function holeMapFor(ev) {
  const key = ckeyJS(ev.course), c = M.courses[key];
  const pars = ev.pars || (c ? arr(c.pars) : null); if (!pars) return null;
  const yards = ev.yards || (c ? arr(c.yards) || [] : []);
  const K = 6;
  return pars.map((par, i) => {
    const fc = (M.field_course || {})[key + '|' + (i + 1)];
    const exp = d3.mean([1, 2, 3, 4], (rn) => { const x = featJS(par, +yards[i] || null, ev.tier, ev.turf, rn, null, fc && fc.par === par ? fc.fa : null); return dot(x, M.coef.tp); }) + ((M.course_effect || {})[key] || 0);
    const bir = d3.mean([1, 2, 3, 4], (rn) => sigm(dot(featJS(par, +yards[i] || null, ev.tier, ev.turf, rn, null, fc && fc.par === par ? fc.fa : null), M.coef.bir)));
    const bog = d3.mean([1, 2, 3, 4], (rn) => sigm(dot(featJS(par, +yards[i] || null, ev.tier, ev.turf, rn, null, fc && fc.par === par ? fc.fa : null), M.coef.bog)));
    const h = M.history[key + '|' + (i + 1)];
    const hw = histW(h), e2 = h && h.par === par ? exp + hw.r / (hw.n + K) : exp;
    return { n: i + 1, par, yd: +yards[i] || null, exp: e2, bir: h && h.par === par ? (hw.b + K * bir) / (hw.n + K) : bir, bog: h && h.par === par ? (hw.bo + K * bog) / (hw.n + K) : bog, fa: fc ? fc.fa : null, hist: h };
  });
}
function renderDanger() {
  const box = $('#dg-out'); if (!box || !M) return;
  const nx = nextEvent(); if (!nx) { box.innerHTML = '<div class="empty">No upcoming event stored.</div>'; return; }
  const opts = [nx.ev, ...[...((D.schedule || {}).events || []).map((e) => ({ ...e, tour: 'LPGA', tier: 'lpga' })), ...((D.schedule_let || {}).events || []).map((e) => ({ ...e, tour: 'LET', tier: 'let' }))].filter((e) => e.ev !== nx.ev.ev && holeMapFor(e))];
  const sel = $('#dg-ev') ? +$('#dg-ev').value : 0, ev = opts[sel] || nx.ev;
  const hm = holeMapFor(ev);
  const pick = `<div class="scbar sp"><label>Event <select id="dg-ev">${opts.map((e, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${esc(i === 0 ? `Next: ${e.ev}` : `${e.ev} (${e.tour})`)}</option>`).join('')}</select></label></div>`;
  if (!hm) { box.innerHTML = `${pick}<div class="empty mt">No scorecard stored for ${esc(ev.course || ev.ev)} yet; pick another event.</div>`; $('#dg-ev').addEventListener('change', renderDanger); return; }
  nx.ev = ev;
  const col = (v) => (v <= -0.08 ? 'att' : v >= 0.18 ? 'car' : 'mid');
  box.innerHTML = `${pick}<p class="hint"><b>${esc(nx.ev.ev)}</b> · ${esc(nx.ev.course || '')} · ${esc(fD(pD(nx.ev.d)))}${sel === 0 ? (nx.entered ? ' · she is entered' : ' · her likely next start') : ''}</p>
    <div class="holemap">${hm.map((h) => `<div class="hm ${col(h.exp)}" title="Hole ${h.n}"><span class="no">${h.n}</span><span class="pr">Par ${h.par}${h.yd ? ` · ${h.yd}` : ''}</span><b>${signed(h.exp, 2)}</b><span class="bb">birdie ${pc(h.bir)} · bogey+ ${pc(h.bog)}</span>${h.hist ? `<span class="hi">her ${h.hist.n} times here</span>` : ''}</div>`).join('')}</div>
    <div class="legend"><span class="hm att">Attack</span><span class="hm mid">Steady</span><span class="hm car">Take care</span></div>
    <p class="hint">Each hole shows the model's expected score to par for her (average of four rounds, no weather), and her birdie and bogey-or-worse chances, from the hole's par and length, the field's scoring there when stored, and her own record on the hole. Green holes are where she should expect to gain; red ones where par is a good score.</p>`;
  $('#dg-ev').addEventListener('change', renderDanger);
}

/* the week ahead */
async function renderWeek() {
  const box = $('#wk-out'); if (!box || !M) return;
  const nx = nextEvent(); if (!nx) { box.innerHTML = '<div class="empty">No upcoming event stored.</div>'; return; }
  const ev = nx.ev, tour = ev.tour || 'LPGA';
  const fr = fitRowsFor([{ ...ev, tier: ev.tier || tour.toLowerCase() }])[0];
  let S = null;
  if (RT && RT.events) {
    if (nx.up && nx.up.field && nx.up.field.length) S = { field: upField(nx.up).field, basis: 'the entry list' };
    else { const tf = typicalField(ev, tour); if (tf) S = { field: tf.ratings, basis: tf.basis }; }
  }
  let x = null;
  if (S) { const pos = simEvent(S.field, herLvl(tour) - (fr ? fr.fit : 0), { sd: RT.sd_pro || RT.sd_round, rounds: ev.rounds || 4, cut: cutRule(ev.ev, tour, ev.type), n: 2000, seed: 5, ...herSims() }); x = simSummary(pos, tour === 'LPGA' ? cmeTable(ev.ev) : null); }
  const days = Math.ceil((pD(ev.d) - new Date()) / 864e5);
  box.innerHTML = `<div class="wk"><div><span class="k">${nx.entered ? 'Next start' : 'Likely next start'}</span><b>${esc(ev.ev)}</b><span class="s">${esc(ev.course || '')} · ${esc(ev.loc || '')} · ${esc(fD(pD(ev.d)))}${days > 0 ? ` · in ${days} days` : ''}</span></div>
    <div class="ministats">${fr ? `<div><span class="k">Course fit</span><b class="${fr.fit > 0 ? 'u' : ''}">${signed(fr.fit, 1)}</b><span class="s">expected round ${fmtTPx(fr.per[0])}, 80% ${rng80(fr.per[0])}</span></div>` : ''}
    ${x ? `<div><span class="k">Makes the cut</span><b>${cutRule(ev.ev, tour, ev.type) ? pc(x.cut) : 'no cut'}</b><span class="s">top 25 ${pc(x.top25)} · top 10 ${pc(x.top10)}</span></div><div><span class="k">Likely finish if she plays the weekend</span><b>${x.med ? ord(x.med) : '–'}</b><span class="s">${x.med ? `80% ${ord(x.lo)}–${ord(x.hi)}` : ''}</span></div>` : ''}
    <div id="wk-wx"><span class="k">Forecast</span><b>–</b><span class="s">${days > 15 ? 'available about two weeks before the start' : 'loading…'}</span></div></div>
    <div id="wk-watch"></div>
    <p class="hint">${nx.entered ? 'She is on the entry list.' : 'She has no announced start yet; this is the first full-field event on the 2027 schedule.'} Field: ${esc(S ? S.basis : 'not available')}.</p></div>`;
  renderWatch(nx);
  if (days <= 15 && days >= -4 && ev.lat != null) {
    try {
      const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${ev.lat}&longitude=${ev.lon}&daily=temperature_2m_max,wind_speed_10m_max,wind_gusts_10m_max,precipitation_sum&timezone=auto&forecast_days=16`);
      const j = await r.json(); const di = j.daily.time.indexOf(ev.d);
      if (di >= 0) { const rng = d3.range(di, Math.min(di + (ev.rounds || 4), j.daily.time.length)); $('#wk-wx').innerHTML = `<span class="k">Forecast</span><b>${Math.round(d3.max(rng, (i) => j.daily.wind_speed_10m_max[i]))} km/h wind</b><span class="s">gusts to ${Math.round(d3.max(rng, (i) => j.daily.wind_gusts_10m_max[i]))} · ${Math.round(d3.mean(rng, (i) => j.daily.temperature_2m_max[i]))} °C · ${d3.sum(rng, (i) => j.daily.precipitation_sum[i]).toFixed(1)} mm rain</span>`; }
    } catch (e) { $('#wk-wx').innerHTML = '<span class="k">Forecast</span><b>–</b><span class="s">not reachable from this page</span>'; }
  }
}

/* ---------- watch guide (in the week-ahead card): her tee times, group and when to tune in, in the viewer's time zone ---------- */
const WATCH_TZ = [['America/Chicago', 'Chicago'], ['Europe/Madrid', 'Madrid'], ['America/New_York', 'New York'], ['America/Los_Angeles', 'Los Angeles'], ['Europe/London', 'London'], ['course', 'Course time']];
const tzDefault = () => (LANG === 'es' ? 'Europe/Madrid' : 'America/Chicago');
function tzPick() { try { return localStorage.getItem('cc-tz-' + LANG) || tzDefault(); } catch (e) { return tzDefault(); } }
function tzSave(v) { try { localStorage.setItem('cc-tz-' + LANG, v); } catch (e) { /* storage unavailable */ } }
const h2hFullName = (n) => {
  let v = (n || '').replace(/\s*\((a|am)\)\s*/gi, ' ').normalize('NFKD').replace(/[^\x00-\x7f]/g, '').toLowerCase().trim();
  if (v.includes(',')) { const [last, first] = v.split(',', 2); v = first + ' ' + last; }
  return v.replace(/'/g, '').replace(/[^a-z0-9 ]/g, ' ').trim().replace(/\s+/g, ' ');
};
const h2hName = (n) => { const t = h2hFullName(n).split(' '); return t.length > 1 ? `${t[0][0]} ${t[t.length - 1]}` : ''; };
function h2hWith(name) {   // stroke-play rounds she has shared with this player: [rounds, she was better, worse]
  const full = h2hFullName(name), k = h2hName(name);
  const rows = FD.h2h || [];
  const exact = rows.filter(([n]) => h2hFullName(n) === full);
  const candidates = k ? rows.filter(([n]) => h2hName(n) === k) : [];
  const row = exact.length === 1 ? exact[0] : !exact.length && candidates.length === 1 ? candidates[0] : null;
  return row ? [d3.sum(row[1], (e) => e[1]), d3.sum(row[1], (e) => e[4]), d3.sum(row[1], (e) => e[5])] : null;
}
let watchLive = null;
async function espnTeeSheet(ev, espnId) {
  if (!espnId) {
    const sb = await (await fetch(`https://site.api.espn.com/apis/site/v2/sports/golf/lpga/scoreboard?dates=${ev.d.replace(/-/g, '')}`, { cache: 'no-store' })).json();
    const evs = sb.events || []; espnId = (evs.length === 1 ? evs[0] : evs.find((e) => words(e.name).some((w) => words(ev.ev).includes(w))) || {}).id;
  }
  if (!espnId) return null;
  const lb = await (await fetch(`https://site.web.api.espn.com/apis/site/v2/sports/golf/leaderboard?league=lpga&event=${espnId}`, { cache: 'no-store' })).json();
  const comp = (((lb.events || [])[0] || {}).competitions || [])[0] || {};
  const all = (comp.competitors || []).map((c) => {
    const r = {}; (c.linescores || []).forEach((l) => { if (l.teeTime && l.period) r[l.period] = { t: l.teeTime }; });
    const st = c.status || {}; if (st.teeTime && st.period) r[st.period] = { ...(r[st.period] || {}), t: st.teeTime, s: st.startHole || null };
    return { id: String(c.id), name: (c.athlete || {}).displayName || '', r };
  });
  const me = all.find((p) => p.id === ESPN_ID); if (!me) return { entered: false };
  const rounds = Object.keys(me.r).map(Number).sort((a, b) => a - b).map((rn) => {
    const mr = me.r[rn];
    let grp = all.filter((p) => p !== me && p.r[rn] && p.r[rn].t === mr.t && (mr.s == null || p.r[rn].s == null || p.r[rn].s === mr.s));
    if (grp.length > 3 && rn === 2 && me.r[1]) { const g1 = all.filter((p) => p !== me && p.r[1] && p.r[1].t === me.r[1].t && (me.r[1].s == null || p.r[1].s == null || p.r[1].s === me.r[1].s)); grp = grp.filter((p) => g1.includes(p)); }   // the LPGA keeps rounds 1-2 groups together
    return { rn, t: mr.t, start: mr.s, partners: grp.length <= 4 ? grp.map((p) => ({ name: p.name })) : null };
  });
  return { entered: true, rounds, tv: (comp.broadcasts || []).map((b) => (b.media || {}).name).filter(Boolean), espn_id: espnId, fetched: new Date().toISOString(), live: true };
}
async function renderWatch(nx) {
  const box = $('#wk-watch'); if (!box) return;
  if (D.next_tee == null) { box.remove(); return; }   // only pages whose update collects tee times (hers, for now)
  const ev = nx.ev, NT = D.next_tee || {}, days = (pD(ev.d) - new Date()) / 864e5;
  const same = NT.event && NT.start && Math.abs(pD(NT.start) - pD(ev.d)) < 4 * 864e5;
  let W = same && NT.rounds && NT.rounds.length ? { ...NT } : null;
  const draw = () => {
    if ((ev.tour || '') === 'Epson' && !(W && W.rounds && W.rounds.length)) {
      box.innerHTML = `<div class="watch"><h3>Watch guide</h3><p class="hint">The Epson Tour posts its tee times only on its own website, which the dashboard cannot read automatically yet. They are on <a href="https://www.epsontour.com/" target="_blank" rel="noopener">epsontour.com</a> under the tournament, usually two days before the first round.</p></div>`;
      if (LANG === 'es') applyLang(box);
      return;
    }
    if (!W || !W.rounds || !W.rounds.length) {
      box.innerHTML = `<div class="watch"><h3>Watch guide</h3><p class="hint">Her tee times, playing partners and when to tune in show here once the draw is published, usually two days before the first round.</p></div>`;
      if (LANG === 'es') applyLang(box);
      return;
    }
    const tzC = W.tz || null;
    let tz = tzPick(); if (tz === 'course' && !tzC) tz = tzDefault();
    const zone = tz === 'course' ? tzC : tz;
    const loc = LANG === 'es' ? 'es-ES' : 'en-US';
    const f = (d, z, o) => new Intl.DateTimeFormat(loc, { timeZone: z, ...o }).format(d);
    const hm = (d, z) => f(d, z, { hour: 'numeric', minute: '2-digit' });
    const day = (d, z) => f(d, z, { weekday: 'short', day: 'numeric', month: 'short' });
    const durOf = (r) => { const m = /^(\d+):(\d\d)$/.exec(r.dur || ''); return m ? +m[1] * 60 + +m[2] : r.rn <= 2 ? 290 : 265; };
    const now = Date.now();
    const rows = W.rounds.map((r) => {
      const t0 = new Date(r.t), dur = durOf(r), t1 = new Date(+t0 + dur * 6e4), half = new Date(+t0 + (dur / 2) * 6e4);
      const nd = (d) => (f(d, zone, { day: 'numeric' }) !== f(t0, zone, { day: 'numeric' }) ? ' <span class="sub">+1</span>' : '');
      const on = now >= +t0 && now <= +t1;
      const ps = r.partners == null ? '<span class="sub">not split by tee yet</span>' : r.partners.length ? r.partners.map((p) => { const h = h2hWith(p.name); return `<div>${esc(p.name)}${h ? ` <span class="sub">· she was better in ${h[1]} of their ${h[0]} rounds in the same field</span>` : ''}</div>`; }).join('') : '<span class="sub">–</span>';
      return `<tr class="${on ? 'live' : ''}"><td><b>R${r.rn}</b>${on ? ' <span class="tag atk">On course</span>' : ''}</td><td>${esc(day(t0, zone))}</td><td class="n"><b>${esc(hm(t0, zone))}</b></td>${tzC && tz !== 'course' ? `<td class="n sub">${esc(hm(t0, tzC))}</td>` : ''}<td class="n">${r.start ? `No. ${r.start}` : '–'}${r.course ? `<div class="sub">${esc(r.course.replace(/ Golf.*$/, ''))}</div>` : ''}</td><td>${ps}</td><td class="n">${esc(hm(half, zone))}${nd(half)}</td><td class="n">${esc(hm(t1, zone))}${nd(t1)}</td></tr>`;
    }).join('');
    const opts = WATCH_TZ.filter(([v]) => v !== 'course' || tzC).map(([v, l]) => `<option value="${v}"${v === tz ? ' selected' : ''}>${esc(l)}</option>`).join('');
    const when = W.fetched ? new Date(W.fetched) : null;
    box.innerHTML = `<div class="watch"><div class="scbar sp"><h3>Watch guide</h3><label>Time zone <select id="wk-tz">${opts}</select></label></div>
      <div class="scroll"><table class="mini-t"><thead><tr><th>Round</th><th>Day</th><th class="n">Tees off</th>${tzC && tz !== 'course' ? '<th class="n">Course time</th>' : ''}<th class="n">Off</th><th>Playing with</th><th class="n">Halfway</th><th class="n">Done</th></tr></thead><tbody>${rows}</tbody></table></div>
      ${W.tv && W.tv.length ? `<p class="hint"><b>On TV in the US:</b> ${esc(W.tv.join(', '))}.</p>` : ''}
      <p class="hint"><span>Halfway and done are estimates (about 4 hours 50 minutes for groups of three, 4 hours 25 for twos), so she will be on her closing holes in the last hour. A +1 means the next day in that time zone.</span> <span>${W.live ? 'Tee times read live from ESPN just now.' : when ? 'Tee times as stored by the last update.' : ''}</span></p></div>`;
    $('#wk-tz').addEventListener('change', (e) => { tzSave(e.target.value); draw(); });
    if (LANG === 'es') applyLang(box);
  };
  draw();
  if ((ev.tour || 'LPGA') === 'LPGA' && days <= 10 && days >= -5) {
    try {
      if (!watchLive) watchLive = await espnTeeSheet(ev, same ? NT.espn_id : null);
      if (watchLive && watchLive.rounds && watchLive.rounds.length) { W = { ...watchLive, tz: same ? NT.tz : null }; draw(); }
    } catch (e) { /* ESPN not reachable from this copy: the stored sheet stays */ }
  }
}
document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('#lang-en, #lang-es') && $('#wk-watch')) setTimeout(() => { const nx = nextEvent(); if (nx) renderWatch(nx); }, 0); });

/* ---------- playing partners: who she was grouped with, and whether the company moves scores ---------- */
function renderPartners() {
  const box = $('#pp-out'); if (!box) return;
  const P = D.skill && D.skill.partners; if (!P) return;
  const byId_ = Object.fromEntries(D.events.map((e) => [e.id, e]));
  // with a filter on: only the rounds it keeps, with her group comparison and most-frequent partners rebuilt from them
  const R = P.rounds.filter((r) => inCur(r.eid) && rdOk(r.eid, r.rn));
  if (!R.length) { box.innerHTML = '<div class="empty">No rounds with a known playing group in this filter.</div>'; return; }
  const herB = filtOn() ? [['stronger', (g) => g >= 0.75], ['similar', (g) => g > -0.75 && g < 0.75], ['weaker', (g) => g <= -0.75]].map(([k, f]) => { const v = summ(R.filter((r) => r.gap != null && f(r.gap)).map((r) => r.res)); return v && { k, n: v.n, res: v.sg, se: v.se }; }).filter(Boolean) : (P.her_buckets || []);
  const often = filtOn() ? (() => { const m = new Map(); R.forEach((r) => r.with.forEach((w) => { if (w.score == null) return; const f = m.get(w.name) || { name: w.name, n: 0, better: 0, worse: 0, d: 0 }; f.n++; f.d += w.score - r.her; f.better += r.her < w.score; f.worse += r.her > w.score; m.set(w.name, f); })); return [...m.values()].sort((x, y) => y.n - x.n || x.name.localeCompare(y.name)).slice(0, 15).map((f) => ({ ...f, diff: f.d / f.n })); })() : (P.often || []);
  const B = Object.fromEntries(herB.map((b) => [b.k, b])), FB = Object.fromEntries((P.field_buckets || []).map((b) => [b.k, b]));
  const cell = (b, lab) => (b ? `<div><span class="k">${lab}</span><b class="${b.res > 0 ? 'u' : ''}">${signed(b.res, 2)}</b><span class="s">${b.n} rounds${b.se != null ? ` · ±${b.se.toFixed(2)}` : ''}</span></div>` : '');
  const F = P.field_fit;
  box.innerHTML = `<div class="ministats"><div><span class="k">Rounds with a known group</span><b>${R.length}</b><span class="s">in ${filtOn() ? new Set(R.map((r) => r.eid)).size : P.events} pro events</span></div>
      ${cell(B.stronger, 'With a stronger group')}${cell(B.similar, 'With a similar group')}${cell(B.weaker, 'With a weaker group')}
      ${F ? `<div><span class="k">Every player, rounds 1 and 2</span><b>${signed(F.slope, 2)}</b><span class="s">per stroke stronger company · ±${F.se.toFixed(2)} · ${F.n.toLocaleString()} rounds</span></div>` : ''}</div>
    <p class="hint">Her numbers are strokes a round better (plus) or worse than her own tracked level going into that week. Stronger or weaker means her playing partners' average level was at least three quarters of a stroke a round better or worse than hers. The last box asks the same question of every player in the stored fields, using rounds 1 and 2 only, when groups come from the draw rather than the leaderboard. Part of any effect is the draw itself: the tours group players by status, so the company a player is put in also says something about her true level that the ratings miss. Groups share a tee time and so the weather, which makes their scores move together a little anyway.</p>
    <div class="grid2 tight"><div><h3>Who she has played with most</h3><div class="scroll"><table class="mini-t"><thead><tr><th>Player</th><th class="n">Rounds</th><th class="n">She was better</th><th class="n">Worse</th><th class="n">Her edge a round</th></tr></thead><tbody>${often.slice(0, 12).map((o) => `<tr><td>${esc(o.name)}</td><td class="n">${o.n}</td><td class="n">${o.better}</td><td class="n">${o.worse}</td><td class="n"><b class="${o.diff > 0 ? 'u' : ''}">${signed(o.diff, 1)}</b></td></tr>`).join('')}</tbody></table></div><p class="hint">Her edge is her playing partner's score minus hers, so plus means she beat her.</p></div>
    <div><h3>Every round</h3><div class="scroll pp-list"><table class="mini-t"><thead><tr><th>Round</th><th class="n">Tee</th><th class="n">She shot</th><th>Playing with</th></tr></thead><tbody>${R.map((r) => `<tr><td><b>${esc((byId_[r.eid] || {}).ev || r.eid)}</b><div class="sub">${esc(fD(pD(r.date)))} · R${r.rn}</div></td><td class="n">${esc(r.tee || '–')}${r.start ? `<div class="sub">No. ${r.start}</div>` : ''}</td><td class="n"><b>${r.her}</b><div class="sub ${r.res > 0 ? 'u' : ''}">${signed(r.res, 1)}</div></td><td>${r.with.map((w) => `<div>${esc(w.name)} <span class="sub">${w.score ?? '–'}</span></div>`).join('')}</td></tr>`).join('')}</tbody></table></div><p class="hint">Tee times are course time. The small number under her score is how far that round was from her own level (plus is better).</p></div></div>`;
}

/* head-to-head ladder, and every opponent (search and sort) */
let hlSort = 'rounds', hlQ = '', hlCol = 'n', hlDir = -1, hlLim = 100, hlMin = 1;
function hlAll() {
  return (FD.h2h || []).map(([name, evs0]) => [name, evs0.filter((e) => inCur(e[0]))]).filter(([, evs]) => evs.length).map(([name, evs]) => { const n = d3.sum(evs, (e) => e[1]), herS = d3.sum(evs, (e) => e[2]), oppS = d3.sum(evs, (e) => e[3]); const last = d3.max(evs, (e) => (byId.get(e[0]) || {}).d || ''); return { name, evs, n, ev: evs.length, w: d3.sum(evs, (e) => e[4]), l: d3.sum(evs, (e) => e[5]), diff: (oppS - herS) / n, last }; });
}
function renderH2HLadder() {
  const box = $('#h2hl-out'); if (!box) return;
  const all = hlAll();
  if (!all.length) { box.innerHTML = `<div class="empty">${filtOn() ? 'No stroke-play rounds against a stored field in this filter.' : 'No head-to-head data.'}</div>`; return; }
  const modes = [['rounds', 'Met most often'], ['best', 'Her best records'], ['worst', 'Her toughest opponents'], ['all', 'Every opponent']];
  let list, extra = '';
  if (hlSort === 'all') {
    const q = hlQ.trim().toLowerCase();
    const f = all.filter((h) => (!q || h.name.toLowerCase().includes(q)) && h.n >= hlMin);
    const key = { name: (h) => h.name, ev: (h) => h.ev, n: (h) => h.n, w: (h) => h.w, l: (h) => h.l, diff: (h) => h.diff, last: (h) => h.last }[hlCol];
    list = f.sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * hlDir; });
    extra = `<div class="scbar sp mt"><label>Find a player <input type="search" id="h2hl-q" value="${esc(hlQ)}" placeholder="Name"></label><span class="h2h-min"><span class="cap" id="h2hl-minl">Rounds together</span><span class="row"><span class="chips" role="group" aria-labelledby="h2hl-minl" id="h2hl-minc">${[1, 3, 5, 10, 20].map((v) => `<button type="button" class="chip" data-m="${v}" aria-pressed="${hlMin === v}">${v === 1 ? 'Any' : v + '+'}</button>`).join('')}</span><span class="or">or at least</span><input type="number" id="h2hl-min" min="1" max="999" step="1" value="${hlMin}" inputmode="numeric" aria-label="At least this many rounds together"></span></span><span class="sub">${f.length.toLocaleString()} of ${all.length.toLocaleString()} opponents · ${fmtN(d3.sum(f, (h) => h.w))} rounds she was better, ${fmtN(d3.sum(f, (h) => h.l))} worse</span></div>`;
  } else {
    const H4 = all.filter((h) => h.n >= 4), H = H4.length >= 5 ? H4 : all;   // a narrow filter: rank everyone met
    list = H.sort(hlSort === 'rounds' ? (a, b) => b.n - a.n : hlSort === 'best' ? (a, b) => b.diff - a.diff : (a, b) => a.diff - b.diff).slice(0, 40);
  }
  const shown = hlSort === 'all' ? list.slice(0, hlLim) : list;
  const th = (k, l, n) => `<th class="${n ? 'n' : ''}${hlSort === 'all' ? ' sortable' : ''}" data-col="${k}">${l}${hlSort === 'all' && hlCol === k ? (hlDir > 0 ? ' ▲' : ' ▼') : ''}</th>`;
  box.innerHTML = `<div class="seg" role="group" id="h2hl-sort">${modes.map(([k, l]) => `<button type="button" data-k="${k}" aria-pressed="${hlSort === k}">${l}</button>`).join('')}</div>${extra}
    <div class="h2h-key"><span class="k">Strokes a round</span><span><b class="u">+0.75</b> <span>she averaged 0.75 fewer strokes than that player (better)</span></span><span><b>−0.75</b> <span>that player averaged 0.75 fewer (worse for her)</span></span></div>
    <div class="scroll mt"><table class="mini-t"><thead><tr>${th('name', 'Opponent')}${th('ev', 'Events', 1)}${th('n', 'Rounds', 1)}${th('w', 'She was better', 1)}${th('l', 'Opponent better', 1)}${th('diff', 'Strokes a round', 1)}${hlSort === 'all' ? th('last', 'Last met', 1) : ''}</tr></thead><tbody>${shown.map((h, i) => `<tr class="clk" data-i="${i}"><td><b>${esc(h.name)}</b></td><td class="n">${h.ev}</td><td class="n">${h.n}</td><td class="n">${h.w}</td><td class="n">${h.l}</td><td class="n"><b class="${h.diff >= 0 ? 'u' : ''}">${signed(h.diff, 2)}</b></td>${hlSort === 'all' ? `<td class="n sub">${esc(h.last ? h.last.slice(0, 4) : '')}</td>` : ''}</tr><tr class="det" data-d="${i}" hidden><td colspan="7">${h.evs.slice().sort((a, b) => ((byId.get(a[0]) || {}).d < (byId.get(b[0]) || {}).d ? 1 : -1)).map((e) => { const ev = byId.get(e[0]) || {}; return `<div class="sub">${esc(ev.d || '')} · ${esc(ev.ev || e[0])}: ${e[1]} rounds, her ${e[2]} vs ${e[3]} (${signed((e[3] - e[2]) / e[1], 1)} a round)</div>`; }).join('')}</td></tr>`).join('')}</tbody></table></div>
    ${hlSort === 'all' && list.length > hlLim ? `<button type="button" class="btn mt" id="h2hl-more">Show ${Math.min(100, list.length - hlLim)} more</button>` : ''}
    <p class="hint">Every stroke-play round she shared with each player in the stored fields${hlSort === 'all' ? '' : ' (opponents met at least four rounds)'}. "Strokes a round" is positive when she scored lower on average. ${hlSort === 'all' ? 'Click a column to sort, click a row for the events.' : 'Click a row for the events.'}</p>`;
  box.querySelector('#h2hl-sort').addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (!b) return; hlSort = b.dataset.k; hlLim = 100; renderH2HLadder(); });
  box.querySelectorAll('tr.clk').forEach((tr) => tr.addEventListener('click', () => { const d = box.querySelector(`tr[data-d="${tr.dataset.i}"]`); d.hidden = !d.hidden; }));
  if (hlSort === 'all') {
    box.querySelectorAll('th.sortable').forEach((t) => t.addEventListener('click', () => { const c = t.dataset.col; if (hlCol === c) hlDir = -hlDir; else { hlCol = c; hlDir = c === 'name' ? 1 : -1; } renderH2HLadder(); }));
    const q = box.querySelector('#h2hl-q'); q.addEventListener('input', () => { hlQ = q.value; hlLim = 100; const pos = q.selectionStart; renderH2HLadder(); const q2 = $('#h2hl-q'); q2.focus(); q2.setSelectionRange(pos, pos); });
    const setMin = (v) => { hlMin = Math.max(1, Math.min(999, Math.round(+v) || 1)); hlLim = 100; renderH2HLadder(); };
    box.querySelector('#h2hl-minc').addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (b) setMin(b.dataset.m); });
    const mi = box.querySelector('#h2hl-min'); mi.addEventListener('change', () => setMin(mi.value)); mi.addEventListener('keydown', (e) => { if (e.key === 'Enter') setMin(mi.value); });
    const more = box.querySelector('#h2hl-more'); if (more) more.addEventListener('click', () => { hlLim += 100; renderH2HLadder(); });
  }
}

/* Olympic projection: simulate her starts to the June 2028 cut-off and rebuild her Rolex average */
function olyProjection(better) {
  const RE = D.rolex_events, AV = D.rolex_avgs, O = (D.olympics || {});
  if (!RE || !RE.events || !AV || !RT || !RT.events || !O.window) return null;
  // what each finishing position paid in her stored Rolex events, by tour (median per position)
  const byTour = {};
  Object.values(RE.events).forEach((e) => { const t = /LET/.test(e.tour) ? 'LET' : 'LPGA'; const maj = MAJ_RX.test(e.name); const k = t + (maj ? 'M' : ''); (e.points || []).forEach(([sp, , pts]) => { (byTour[k] = byTour[k] || [])[sp - 1] = [...((byTour[k] || [])[sp - 1] || []), pts]; }); });
  const table = (k) => (byTour[k] || byTour.LPGA || []).map((v) => (v && v.length ? d3.median(v) : 0));
  const cutoff = pD(O.window[1]);
  const wk = (d) => Math.round((cutoff - d) / (7 * 864e5));
  const decay = (w) => (w < 0 ? 0 : w <= 13 ? 1 : w >= 104 ? 0 : 1 - (w - 13) / 91);
  // her points already earned, dated by ISO week
  const weekDate = (y, w) => new Date(Date.UTC(y, 0, 1 + 7 * (w - 1)));
  const past = (RE.her || []).map((h) => ({ d: weekDate(h.year, h.week), p: h.points })).filter((h) => wk(h.d) < 104);
  // schedule to the cut-off: 2027 full-field LPGA events, then the first half of 2027 again for 2028
  const evs = ((D.schedule || {}).events || []).filter((e) => e.type === 'regular' || e.type === 'major');
  const plan = [...evs.map((e) => ({ e, d: pD(e.d) })), ...evs.map((e) => ({ e, d: new Date(+pD(e.d) + 364 * 864e5) }))].filter((x) => x.d <= cutoff);
  const sims = plan.map(({ e, d }) => { const tf = typicalField(e, 'LPGA'); if (!tf) return null; const fr = fitRows.find((f) => f.ev === e); const pos = simEvent(tf.ratings, herLvl('LPGA') - (fr ? fr.fit : 0) - better, { sd: RT.sd_pro || RT.sd_round, rounds: e.rounds || 4, cut: cutRule(e.ev, 'LPGA', e.type), n: 300, seed: 31 + e.ev.length + d.getUTCFullYear(), ...herSims() }); const T = table(MAJ_RX.test(e.ev) ? 'LPGAM' : 'LPGA'); return { d, pts: Array.from(pos).map((p) => (p > 0 && p <= T.length ? T[p - 1] : 0)) }; }).filter(Boolean);
  const N = 1500; let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const ranks = [];
  for (let s = 0; s < N; s++) {
    let tot = d3.sum(past, (h) => h.p * decay(wk(h.d))), n = past.length;
    sims.forEach((x) => { tot += x.pts[Math.floor(rnd() * x.pts.length)] * decay(wk(x.d)); n++; });
    const avg = tot / Math.max(35, n);
    let r = 1; while (r <= AV.avg.length && AV.avg[r - 1] > avg) r++;
    ranks.push(r);
  }
  ranks.sort((a, b) => a - b);
  const q = (p) => ranks[Math.floor(p * (ranks.length - 1))];
  return { med: q(0.5), lo: q(0.1), hi: q(0.9), ranks, starts: sims.length, past: past.length };
}
let olyView = 'today';
function wrapOlympics() {
  const box = $('#oly-out'); if (!box || !D.rolex_events) return;
  const host = box.parentElement;
  if (!$('#oly-seg')) { const seg = document.createElement('div'); seg.className = 'seg'; seg.id = 'oly-seg'; seg.setAttribute('role', 'group'); seg.innerHTML = '<button type="button" data-v="today" aria-pressed="true">Today</button><button type="button" data-v="proj" aria-pressed="false">Projection to June 2028</button>'; host.insertBefore(seg, box); const pj = document.createElement('div'); pj.id = 'oly-proj'; pj.hidden = true; host.insertBefore(pj, box.nextSibling);
    seg.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (!b) return; olyView = b.dataset.v; seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); box.hidden = olyView !== 'today'; pj.hidden = olyView === 'today'; if (olyView === 'proj') renderOlyProj(); }); }
}
function renderOlyProj() {
  const pj = $('#oly-proj'); if (!pj) return;
  pj.innerHTML = `<div class="scbar sp"><label>Strokes a round better than now <input type="range" id="oly-better" min="-1" max="2" step="0.25" value="${pj.dataset.b || 0}"> <b id="oly-better-v">${signed(+(pj.dataset.b || 0), 2)}</b></label></div><div id="oly-proj-out" class="mt"><div class="empty">Simulating…</div></div>`;
  $('#oly-better').addEventListener('change', (e) => { pj.dataset.b = e.target.value; renderOlyProj(); });
  setTimeout(() => {
    if (!fitRows.length) renderFit();
    const b = +(pj.dataset.b || 0), P = olyProjection(b), O = D.olympics;
    if (!P) { $('#oly-proj-out').innerHTML = '<div class="empty">The projection needs the Rolex event points, which the weekly update collects.</div>'; return; }
    const line = O.paris.last_rolex, pIn = P.ranks.filter((r) => r <= line).length / P.ranks.length;
    $('#oly-proj-out').innerHTML = `<div class="ministats"><div><span class="k">Projected Rolex Ranking, ${esc(fD(pD(O.window[1])))}</span><b>${P.med}</b><span class="s">80% range ${P.lo}–${P.hi}</span></div><div><span class="k">Inside the Paris 2024 line (${line})</span><b class="${pIn >= 0.5 ? 'u' : ''}">${pc(pIn)}</b><span class="s">of 1,500 simulated paths</span></div><div><span class="k">Starts simulated</span><b>${P.starts}</b><span class="s">plus her ${P.past} ranked events still counting</span></div></div>
      <p class="hint">Each path plays her 2027 full-field LPGA events and the first half of the 2028 schedule (2027's events again) against their fields, gives each finish the Rolex points that position paid in her stored events, and rebuilds her average at the cut-off: points count fully for 13 weeks and then fade to nothing over two years, divided by her events (at least 35). Other players are held where they are today, so this shows her own trajectory, not the exact list. The Olympic place also depends on where she sits among Spain's players (the Today view).</p>`;
  }, 30);
}

/* =====================================================================
   Dec 2026, ideas borrowed from Sawyer's own year-in-review dashboard: shareable filtered links,
   where she gains and loses strokes on the field, score mix with an "All holes" baseline, what
   happens on the next hole, best and worst holes, course length and weather against her scoring,
   a season recap, more records, sortable tables and drag-to-zoom on the busy scatters.
   ===================================================================== */
const grassOf = (e) => (e && (D.grass || {})[e.course]) || null;
const CONF_LABEL = { confirmed: 'confirmed', listed: 'listed in a course directory', likely: 'likely' };
function grassLine(course) {
  const g = (D.grass || {})[course], ar = (D.architects || {})[course]; if (!g && !ar) return '';
  const archBit = ar ? `<span class="k">Architect</span> <b>${esc(ar.a)}</b>${ar.note ? ` <span class="sub">${esc(ar.note)}</span>` : ''} ` : '';
  if (!g) return `<p class="grassline">${archBit}</p>`;
  return `<p class="grassline">${archBit}<span class="k">Greens</span> <b>${esc(g.g)}</b> <span class="k">Fairways</span> <b>${esc(g.f)}</b> <span class="conf ${esc(g.conf)}">${esc(CONF_LABEL[g.conf] || g.conf)}</span>${g.src ? ` <a href="${esc(g.src)}" target="_blank" rel="noopener">source</a>` : ''}${g.note ? ` <span class="sub">${esc(g.note)}</span>` : ''}</p>`;
}
let grassOpen = null;   // { key: 'gg' | 'fg', v: grass name } while a row is opened
function renderGrass() {
  const box = $('#grass-out'); if (!box) return;
  const rs = cur.rs.filter((r) => indiv(r) && r.tp != null).map((r) => ({ r, g: grassOf(byId.get(r.id)), sg: sgRound.get(r.id + '|' + r.rn) })).filter((x) => x.g);
  if (!rs.length) { box.innerHTML = '<div class="empty">No rounds with a par in this filter.</div>'; return; }
  const sgCell = (v, nf) => (v != null ? `<span class="${v > 0 ? 'u' : ''}">${signed(v)}</span> <span class="sub">(${nf})</span>` : '–');
  // the courses behind one grass row: when she played each, and how sure the grass is
  const detail = (key, v) => {
    const byC = d3.rollups(rs.filter((x) => x.g[key] === v), (w) => {
      const f = w.filter((x) => x.sg != null), evs = d3.rollups(w, (u) => u.length, (x) => x.r.id).map(([id]) => byId.get(id)).filter(Boolean).sort((a, b) => d3.ascending(a.d, b.d));
      return { n: w.length, tp: d3.mean(w, (x) => x.r.tp), sg: f.length ? d3.mean(f, (x) => x.sg) : null, nf: f.length, evs, g: w[0].g, last: evs.length ? evs[evs.length - 1].d : '' };
    }, (x) => byId.get(x.r.id).course).sort((a, b) => d3.descending(a[1].last, b[1].last));
    return `<div class="grass-detail"><h3>${key === 'gg' ? 'Greens' : 'Fairways'}: ${esc(v)} <span class="sub">${byC.length} course${byC.length === 1 ? '' : 's'}, newest first · click a course to open it in Course history</span> <button type="button" class="linkbtn grass-close">Close</button></h3><div class="scroll"><table class="mini-t"><thead><tr><th>Course</th><th>When</th><th class="n">Rounds</th><th class="n">To par</th><th class="n">Vs field</th><th>Grass</th></tr></thead><tbody>${byC.map(([c, d]) => `<tr data-course="${esc(c)}" tabindex="0" title="Open ${esc(c)} in Course history"><td><b>${esc(c)}</b></td><td>${d.evs.map((e) => `<span class="sub">${esc(String(e.d || '').slice(0, 7))}</span> ${esc(e.ev)}`).join('<br>')}</td><td class="n">${d.n}</td><td class="n"><span class="${d.tp < 0 ? 'u' : ''}">${signed(d.tp)}</span></td><td class="n">${sgCell(d.sg, d.nf)}</td><td><span class="conf ${esc(d.g.conf || '')}">${esc(d.g.basis === 'rule' ? 'regional guess' : CONF_LABEL[d.g.conf] || d.g.conf || '')}</span></td></tr>`).join('')}</tbody></table></div></div>`;
  };
  const tbl = (title, key) => {
    const g = d3.rollups(rs, (v) => { const f = v.filter((x) => x.sg != null); return { n: v.length, tp: d3.mean(v, (x) => x.r.tp), sg: f.length >= 3 ? d3.mean(f, (x) => x.sg) : null, nf: f.length, known: v.filter((x) => x.g.basis !== 'rule').length / v.length, courses: new Set(v.map((x) => byId.get(x.r.id).course)).size }; }, (x) => x.g[key]).sort((a, b) => b[1].n - a[1].n);
    return `<div><h3>${title}</h3><div class="scroll"><table class="mini-t grass-t"><thead><tr><th>Grass</th><th class="n">Rounds</th><th class="n">Courses</th><th class="n">To par a round</th><th class="n">Vs field a round</th><th class="n">Looked up</th></tr></thead><tbody>${g.map(([k, v]) => { const open = grassOpen && grassOpen.key === key && grassOpen.v === k; return `<tr class="grass-row${open ? ' open' : ''}" data-gk="${key}" data-gv="${esc(k)}" tabindex="0" role="button" aria-expanded="${open}" title="Show the courses"><td><b>${esc(k)}</b> <span class="sub caret">${open ? '▾' : '▸'}</span></td><td class="n">${v.n}</td><td class="n">${v.courses}</td><td class="n"><span class="${v.tp < 0 ? 'u' : ''}">${signed(v.tp)}</span></td><td class="n">${sgCell(v.sg, v.nf)}</td><td class="n">${pc(v.known)}</td></tr>`; }).join('')}</tbody></table></div></div>`;
  };
  const known = rs.filter((x) => x.g.basis !== 'rule').length;
  box.innerHTML = `<div class="grid2 tight">${tbl('Greens', 'gg')}${tbl('Fairways', 'fg')}</div>${grassOpen && rs.some((x) => x.g[grassOpen.key] === grassOpen.v) ? detail(grassOpen.key, grassOpen.v) : ''}<p class="hint">Her scoring by the grass she played on, from ${rs.length} rounds. Click a grass to see its courses and when she played them; click a course to open it in Course history. ${pc(known / rs.length)} of the rounds are on courses whose grass has been looked up (confirmed by the club, or listed in a course directory such as GolfPass); the rest use the usual grass for that region, so treat those rows as a guess. Vs field is strokes a round better (plus) than the field, where the field's scores are stored.</p>`;
  if (!box.dataset.wired) {
    box.dataset.wired = '1';
    box.addEventListener('click', (ev) => {
      if (ev.target.closest('.grass-close')) { grassOpen = null; renderGrass(); return; }
      const c = ev.target.closest('.grass-detail tr[data-course]'); if (c) { courseSel = c.dataset.course; renderCourses(); jumpTo('courses'); return; }
      const r = ev.target.closest('tr.grass-row'); if (!r) return;
      grassOpen = grassOpen && grassOpen.key === r.dataset.gk && grassOpen.v === r.dataset.gv ? null : { key: r.dataset.gk, v: r.dataset.gv };
      renderGrass();
      const dp = box.querySelector('.grass-detail'); if (dp) dp.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    box.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { const t = ev.target.closest('tr.grass-row, .grass-detail tr[data-course]'); if (t) { ev.preventDefault(); t.click(); } } });
  }
}
/* by course architect: her scoring grouped by who designed the course (courses by one architect tend to play alike) */
/* the architect popup (same look as the leaderboard popup) */
let archDlg = null;
function archDialog(who) {
  const A = D.architects || {};
  const rs = cur.rs.filter((r) => indiv(r) && (r.tp != null || r.sc != null)).map((r) => { const e = byId.get(r.id); return { r, e, a: e && A[e.course], sg: sgRound.get(r.id + '|' + r.rn) }; }).filter((x) => x.e && x.a && (x.a.all || [x.a.a]).includes(who));
  const evAll = cur.ev.filter((e) => A[e.course] && (A[e.course].all || [A[e.course].a]).includes(who));
  if (!rs.length && !evAll.length) return;
  if (!archDlg) {
    archDlg = document.createElement('dialog'); archDlg.id = 'arch-dialog'; archDlg.setAttribute('aria-labelledby', 'arch-title'); document.body.append(archDlg);
    archDlg.addEventListener('click', (e) => { if (e.target === archDlg) { const b = archDlg.getBoundingClientRect(); if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) archDlg.close(); } });
    archDlg.addEventListener('close', () => { const o = archDlg._opener; if (o && o.isConnected) o.focus(); });
  }
  archDlg._opener = document.activeElement;
  const sgCell = (v, nf) => (v != null ? `<span class="${v > 0 ? 'u' : ''}">${signed(v)}</span> <span class="sub">(${nf})</span>` : '–');
  const rByC = d3.group(rs, (x) => x.e.course);
  const byC = d3.rollups(evAll, (es) => { const c = es[0].course, w = rByC.get(c) || [], f = w.filter((x) => x.sg != null), evs = es.slice().sort((a, b) => d3.descending(a.d, b.d)), wp = w.filter((x) => x.r.tp != null), fe = es.filter((e) => e.pn != null);
    return { n: w.length, np: wp.length, tp: wp.length ? d3.mean(wp, (x) => x.r.tp) : null, sg: f.length ? d3.mean(f, (x) => x.sg) : null, nf: f.length, fin: fe.length ? d3.mean(fe, (e) => e.pn) : null, evs, a: A[c], loc: es[0].loc || '', last: evs.length ? evs[0].d : '' }; }, (e) => e.course).sort((a, b) => d3.descending(a[1].last, b[1].last));
  const finE = evAll.filter((e) => e.pn != null), finAvg = finE.length ? d3.mean(finE, (e) => e.pn) : null;
  const f = rs.filter((x) => x.sg != null), rsP = rs.filter((x) => x.r.tp != null), tp = rsP.length ? d3.mean(rsP, (x) => x.r.tp) : null, sg = f.length ? d3.mean(f, (x) => x.sg) : null;
  const partners = [...new Set(rs.flatMap((x) => x.a.all || []))].filter((p) => p !== who);
  archDlg.innerHTML = `<div class="lb-inner"><div class="lb-head"><div><h2 id="arch-title">${esc(who)}</h2><p class="lb-meta">${byC.length} course${byC.length === 1 ? '' : 's'} · ${evAll.length} event${evAll.length === 1 ? '' : 's'} · ${rs.length} round${rs.length === 1 ? '' : 's'}${finAvg != null ? ` · average finish <b>${finAvg.toFixed(1)}</b>` : ''} ${tp != null ? ` · <b class="${tp < 0 ? 'u' : ''}">${signed(tp)}</b> to par a round${rsP.length < rs.length ? ` (${rsP.length} with a par)` : ''}` : ''}${sg != null ? ` · <b class="${sg > 0 ? 'u' : ''}">${signed(sg)}</b> a round against the field` : ''}${partners.length ? ` · shares credit with ${esc(partners.slice(0, 6).join(', '))}${partners.length > 6 ? ` and ${partners.length - 6} more` : ''}` : ''}</p></div><button type="button" class="btn lb-close" autofocus>Close</button></div>
    ${byC.length > 6 ? '<div class="lb-tools"><input type="search" id="arch-q" placeholder="Search courses or events"></div>' : ''}
    <div class="lb-scroll"><table class="mini-t"><thead><tr><th>Course</th><th>Played · finish</th><th class="n">Rounds</th><th class="n">To par</th><th class="n">Vs field</th><th>Designed by</th></tr></thead><tbody>${byC.map(([c, d]) => `<tr data-course="${esc(c)}" data-q="${esc((c + ' ' + d.loc + ' ' + d.evs.map((e) => e.ev).join(' ')).toLowerCase())}" tabindex="0" title="Open ${esc(c)} in Course history"><td><b class="lb-link">${esc(c)}</b>${d.loc ? `<div class="sub">${esc(d.loc)}</div>` : ''}</td><td class="evs">${d.evs.map((e, i) => `<div class="ev${i >= 3 ? ' more' : ''}"${i >= 3 ? ' hidden' : ''}><span class="sub">${esc(String(e.d || '').slice(0, 7))}</span>${e.pos ? ` <b class="fpos" title="Finish${e.field ? ` of ${e.field}` : ''}">${esc(e.pos)}${e.field ? `<span class="sub">/${e.field}</span>` : ''}</b>` : ''} <span title="${esc(e.ev)}">${esc(e.ev)}</span></div>`).join('')}${d.evs.length > 3 ? `<button type="button" class="linkbtn ev-more">+${d.evs.length - 3} more</button>` : ''}</td><td class="n">${d.n || '–'}</td><td class="n">${d.tp == null && !d.n ? '–' : d.tp == null ? '<span class="sub" title="Scores stored without the par">no par</span>' : `<span class="${d.tp < 0 ? 'u' : ''}">${signed(d.tp)}</span>${d.np < d.n ? ` <span class="sub">(${d.np})</span>` : ''}`}</td><td class="n">${sgCell(d.sg, d.nf)}</td><td class="wrap">${esc(d.a.a)}${d.a.also && d.a.also.length ? `<div class="also">Also credited: ${esc(d.a.also.join(', '))}</div>` : ''}${d.a.note ? `<div class="sub note" title="${esc(d.a.note)}">${esc(d.a.note)}</div>` : ''}<div class="sub">${esc(CONF_LABEL[d.a.conf] || d.a.conf)}${d.a.src ? ` · <a href="${esc(d.a.src)}" target="_blank" rel="noopener">source</a>` : ''}</div></td></tr>`).join('')}</tbody></table></div>
    <p class="lb-foot">Newest first, in the current filter. Click a course to open it in Course history. Vs field is strokes a round better (plus) than the field where the field's scores are stored; the small number is how many of those rounds.</p></div>`;
  archDlg.querySelector('.lb-close').addEventListener('click', () => archDlg.close());
  const q = archDlg.querySelector('#arch-q'); if (q) q.addEventListener('input', () => { const v = q.value.trim().toLowerCase(); archDlg.querySelectorAll('tr[data-q]').forEach((tr) => { tr.hidden = v && !tr.dataset.q.includes(v); }); });
  const go = (tr) => { archDlg.close(); courseSel = tr.dataset.course; renderCourses(); jumpTo('courses'); };
  archDlg.querySelectorAll('tr[data-course]').forEach((tr) => { tr.addEventListener('click', (e) => { const m = e.target.closest('.ev-more'); if (m) { e.stopPropagation(); tr.querySelectorAll('.ev.more').forEach((x) => { x.hidden = false; }); m.remove(); return; } if (!e.target.closest('a')) go(tr); }); tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(tr); } }); });
  archDlg.showModal();
}
let archMeasure = 'sg', archShow = 'all', archMinEv = 3, archMin = 6, archQ = '';
const ARCH_M = {
  tp: { k: 'To par', lower: true, ref: 'Her average', axis: 'Strokes to par a round' },
  sg: { k: 'Against the field', lower: false, ref: 'Her average', axis: 'Strokes a round better (+) than the field' },
  adj: { k: 'Against her normal', lower: false, ref: 'Her normal', axis: 'Strokes a round better (+) than her normal against the field' },
  fin: { k: 'Finish', lower: false, ref: 'Her average', axis: 'Share of the field she finished ahead of', pct: true },
};
function drawArchChart(fig, rows, avg, field) {
  const M = ARCH_M[archMeasure], W = fig.clientWidth || 700, small = W < 560, rowH = 30;
  const m = { t: 44, r: small ? 46 : 64, b: 34, l: Math.min(small ? 120 : 210, W * 0.36) };
  const H = m.t + m.b + rows.length * rowH;
  fig.style.height = H + 'px';
  const fmtV = (v) => (M.pct ? d3.format('.0%')(v) : signed(v, 2));
  const ext = d3.extent([...rows.map((d) => d.v), avg, ...(field != null ? [field] : [])]);
  const pad = (ext[1] - ext[0]) * 0.06 || 0.5;
  const x = d3.scaleLinear().domain([ext[0] - pad, ext[1] + pad]).nice().range([m.l, W - m.r]);
  const y = d3.scaleBand().domain(rows.map((d) => d.name)).range([m.t, H - m.b]).padding(0.2);
  const r = d3.scaleSqrt().domain([0, d3.max(rows, (d) => d.n) || 1]).range([4, small ? 10 : 13]);
  const better = (d) => (M.lower ? d.v <= avg : d.v >= avg);
  const cy = (d) => y(d.name) + y.bandwidth() / 2;
  const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', `Architects by ${M.k.toLowerCase()} against her average`);
  // light row stripes so a dot is easy to follow back to its name
  svg.append('g').selectAll('rect').data(rows).join('rect').attr('x', 0).attr('width', W).attr('y', (d) => y(d.name) - y.step() * y.paddingInner() / 2).attr('height', y.step()).attr('class', (d, i) => 'arow' + (i % 2 ? ' odd' : ''));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(small ? 4 : 7).tickFormat((v) => (M.pct ? d3.format('.0%')(v) : signed(v, Math.abs(x.domain()[1] - x.domain()[0]) < 4 ? 1 : 0))));
  svg.append('text').attr('class', 'lab').attr('x', (m.l + W - m.r) / 2).attr('y', H - 4).attr('text-anchor', 'middle').text(small ? M.axis.replace(' than the field', '').replace(' against the field', '') : M.axis);
  if (field != null) {
    svg.append('line').attr('class', 'zero').attr('x1', x(field)).attr('x2', x(field)).attr('y1', m.t - 8).attr('y2', H - m.b);
    const near = Math.abs(x(field) - x(avg)) < 90;
    svg.append('text').attr('class', 'lab').attr('x', x(field) + (near && field < avg ? -4 : near ? 4 : 0)).attr('y', m.t - 26).attr('text-anchor', near ? (field < avg ? 'end' : 'start') : 'middle').text('Field');
  }
  svg.append('line').attr('class', 'zero dash ref').attr('x1', x(avg)).attr('x2', x(avg)).attr('y1', m.t - 8).attr('y2', H - m.b);
  svg.append('text').attr('class', 'lab ink').attr('x', x(avg)).attr('y', m.t - 12).attr('text-anchor', 'middle').text(`${M.ref} ${fmtV(avg)}`);
  svg.append('g').selectAll('text').data(rows).join('text').attr('class', 'aname').attr('x', m.l - 12).attr('y', (d) => cy(d) + 4).attr('text-anchor', 'end').text((d) => (small && d.name.length > 16 ? d.name.slice(0, 15).trim() + '…' : d.name));
  svg.append('g').selectAll('line').data(rows).join('line').attr('class', (d) => 'stem ' + (better(d) ? 'good' : 'bad') + (d.faint ? ' faint' : '')).attr('x1', x(avg)).attr('x2', (d) => x(d.v)).attr('y1', cy).attr('y2', cy);
  const dots = svg.append('g').selectAll('circle').data(rows).join('circle').attr('class', (d) => 'adot ' + (better(d) ? 'good' : 'bad') + (d.faint ? ' faint' : '')).attr('cx', (d) => x(d.v)).attr('cy', cy).attr('r', (d) => r(d.n)).attr('tabindex', 0).attr('role', 'button').attr('aria-label', (d) => `${d.name}: ${fmtV(d.v)}, ${d.n} ${M.pct ? 'events' : 'rounds'}`);
  const rightSide = (d) => d.v >= avg || x(d.v) - r(d.n) - 46 < m.l;   // no room on the left: put the number on the right
  svg.append('g').selectAll('text').data(rows).join('text').attr('class', (d) => 'aval' + (better(d) ? ' good' : '')).attr('x', (d) => (rightSide(d) ? x(d.v) + r(d.n) + 5 : x(d.v) - r(d.n) - 5)).attr('text-anchor', (d) => (rightSide(d) ? 'start' : 'end')).attr('y', (d) => cy(d) + 4).text((d) => fmtV(d.v));
  dots.on('pointermove', (ev, d) => tipShow(fig, ev, `<b>${esc(d.name)}</b><span>${M.pct ? `ahead of ${fmtV(d.v)} of the field${d.fin != null ? ` · average finish ${d.fin.toFixed(1)}` : ''} · ${(d.v - avg >= 0 ? '+' : '−') + Math.abs(Math.round(100 * (d.v - avg)))} pts vs her average` : `${signed(d.v, 2)} ${M.k === 'To par' ? 'to par' : ''} a round · ${signed(d.v - avg, 2)} vs ${M.ref.toLowerCase()}`}</span><br>${d.n} ${M.pct ? 'event' : 'round'}${d.n === 1 ? '' : 's'} on ${d.courses.length} course${d.courses.length === 1 ? '' : 's'}${d.se != null ? ` · ±${d.se.toFixed(2)}` : ''}<br><span>${esc(d.courses.slice(0, 5).join(', '))}${d.courses.length > 5 ? ` and ${d.courses.length - 5} more` : ''}</span>${d.faint ? `<br><span>Small sample: under ${d.min} ${M.pct ? 'events' : 'rounds'}</span>` : ''}<br><span>Click for the courses</span>`))
    .on('pointerleave', () => tipHide(fig)).on('click', (ev, d) => { tipHide(fig); archDialog(d.name); })
    .on('keydown', (ev, d) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); archDialog(d.name); } });
  fig.replaceChildren(svg.node());
}
function renderArchitects() {
  const box = $('#arch-out'); if (!box) return;
  const A = D.architects || {};
  const all = cur.rs.filter((r) => indiv(r) && (r.tp != null || r.sc != null)).map((r) => { const e = byId.get(r.id); return { r, e, a: e && A[e.course], sg: sgRound.get(r.id + '|' + r.rn) }; }).filter((x) => x.e);
  if (!all.length) { box.innerHTML = '<div class="empty">No rounds in this filter.</div>'; return; }
  const rs = all.filter((x) => x.a), missing = all.length - rs.length;
  if (!rs.length) { box.innerHTML = '<div class="empty">None of the courses in this filter has its architect looked up yet.</div>'; return; }
  // her normal level against the field in each stage of her career, from every round with a stored field in this filter
  const eraMean = Object.fromEntries(d3.rollups(all.filter((x) => x.sg != null), (v) => d3.mean(v, (x) => x.sg), (x) => x.e.era));
  const sgCell = (v, nf) => (v != null ? `<span class="${v > 0 ? 'u' : ''}">${signed(v)}</span> <span class="sub">(${nf})</span>` : '–');
  const per = rs.flatMap((x) => (x.a.all || [x.a.a]).map((who) => ({ ...x, who })));
  // hole-by-hole shape on each designer's courses, where the cards are stored
  const ids = new Set(cur.ev.map((e) => e.id));
  // finishes: every individual event at a looked-up course with a numeric finish, rounds stored or not
  const evI = cur.ev.filter((e) => A[e.course]);   // every event at a looked-up course: individual, school, national team and pairs (four-ball) finishes all count
  const evF = evI.filter((e) => e.pn != null);
  const allBy = d3.group(evI.flatMap((e) => (A[e.course].all || [A[e.course].a]).map((who) => ({ e, who }))), (x) => x.who);
  const beat = (e) => (e.field > 1 ? Math.max(0, (e.field - e.pn) / (e.field - 1)) : null);
  const hs = curHoles().filter((h) => h.e && A[h.e.course]);
  const hBy = d3.group(hs.flatMap((h) => (A[h.e.course].all || [A[h.e.course].a]).map((who) => ({ h, who }))), (x) => x.who);
  const g = d3.rollups(per, (v) => { const f = v.filter((x) => x.sg != null), adj = f.map((x) => x.sg - (eraMean[x.e.era] ?? 0)), sd = (a) => (a.length >= 2 ? d3.deviation(a) / Math.sqrt(a.length) : null);
    const vp = v.filter((x) => x.r.tp != null);
    return { n: v.length, np: vp.length, tp: vp.length ? d3.mean(vp, (x) => x.r.tp) : null, tpSe: sd(vp.map((x) => x.r.tp)), sg: f.length ? d3.mean(f, (x) => x.sg) : null, sgSe: sd(f.map((x) => x.sg)), nf: f.length, adj: adj.length ? d3.mean(adj) : null, se: sd(adj), courses: [...new Set(v.map((x) => x.e.course))] }; }, (x) => x.who)
    .map(([k, v]) => { const EA = (allBy.get(k) || []).map((x) => x.e), FE = EA.filter((e) => e.pn != null), FB = FE.map(beat).filter((b) => b != null), CE = EA.filter((e) => e.mc === 'Y' || e.mc === 'N'), H = (hBy.get(k) || []).map((x) => x.h), bp = (p) => { const z = H.filter((h) => h.par === p); return z.length >= 9 ? d3.mean(z, (h) => h.d) : null; }; return [k, { ...v, nev: EA.length, cuts: CE.length ? [CE.filter((e) => e.mc === 'Y').length, CE.length] : null, fin: FE.length ? d3.mean(FE, (e) => e.pn) : null, beat: FB.length ? d3.mean(FB) : null, nb: FB.length, beatSe: FB.length >= 2 ? d3.deviation(FB) / Math.sqrt(FB.length) : null, holes: H.length, bird: H.length >= 18 ? H.filter((h) => h.d < 0).length / H.length : null, bog: H.length >= 18 ? H.filter((h) => h.d > 0).length / H.length : null, p3: bp(3), p4: bp(4), p5: bp(5) }]; })
    .sort((a, b) => b[1].n - a[1].n || d3.ascending(a[0], b[0]));
  for (const [k, xs] of allBy) if (!g.some(([n]) => n === k)) { const EA = xs.map((x) => x.e), FE = EA.filter((e) => e.pn != null), FB = FE.map(beat).filter((b) => b != null), CE = EA.filter((e) => e.mc === 'Y' || e.mc === 'N'); g.push([k, { n: 0, np: 0, tp: null, nf: 0, sg: null, adj: null, courses: [...new Set(EA.map((e) => e.course))], nev: EA.length, cuts: CE.length ? [CE.filter((e) => e.mc === 'Y').length, CE.length] : null, fin: FE.length ? d3.mean(FE, (e) => e.pn) : null, beat: FB.length ? d3.mean(FB) : null, nb: FB.length, beatSe: FB.length >= 2 ? d3.deviation(FB) / Math.sqrt(FB.length) : null, holes: 0, bird: null, bog: null, p3: null, p4: null, p5: null }]); }
  const val = (v) => (archMeasure === 'tp' ? v.tp : archMeasure === 'sg' ? v.sg : archMeasure === 'fin' ? v.beat : v.adj);
  const cnt = (v) => (archMeasure === 'tp' ? v.np : archMeasure === 'fin' ? v.nb : v.nf);
  const seOf = (v) => (archMeasure === 'tp' ? v.tpSe : archMeasure === 'sg' ? v.sgSe : archMeasure === 'fin' ? v.beatSe : v.se);
  const minN = 3;   // fewer values than this: faded
  // her average across every round that has an architect, in the same measure, is the reference line
  const fAll = rs.filter((x) => x.sg != null);
  const avg = archMeasure === 'tp' ? d3.mean(rs.filter((x) => x.r.tp != null), (x) => x.r.tp) : archMeasure === 'sg' ? d3.mean(fAll, (x) => x.sg) : archMeasure === 'fin' ? d3.mean(evF.map(beat).filter((b) => b != null)) : d3.mean(fAll, (x) => x.sg - (eraMean[x.e.era] ?? 0));
  const M = ARCH_M[archMeasure];
  let pts = g.filter(([, v]) => val(v) != null && cnt(v) >= 1).map(([k, v]) => ({ name: k, v: val(v), n: cnt(v), se: seOf(v), courses: v.courses, fin: v.fin, min: minN, faint: cnt(v) < minN }));
  const nevOf = new Map(g.map(([k, v]) => [k, v.nev || 0]));
  const qq = archQ.trim().toLowerCase(), hit = (name, courses) => !qq || name.toLowerCase().includes(qq) || courses.some((c) => c.toLowerCase().includes(qq));
  pts = pts.filter((d) => nevOf.get(d.name) >= archMinEv && hit(d.name, d.courses));
  pts.sort((a, b) => (M.lower ? a.v - b.v : b.v - a.v));
  const total = pts.length;
  const shown = archShow === 'ends' && pts.length > 16 ? [...pts.slice(0, 8), ...pts.slice(-8)] : pts;
  // summary cards
  const fitBy = g.filter(([, v]) => v.nf >= archMin && v.adj != null).sort((a, b) => b[1].adj - a[1].adj);
  const most = g[0], best = fitBy[0], worst = fitBy.length > 1 ? fitBy[fitBy.length - 1] : null;
  const card = (k, name, v, sub) => `<div><span class="k">${k}</span><b class="arch-name">${name ? `<button type="button" class="linkbtn" data-arch="${esc(name)}">${esc(name)}</button>` : '–'}</b><span class="s">${v}${sub ? ' · ' + sub : ''}</span></div>`;
  const cards = `<div class="ministats arch-cards">
    ${card('Most played', most[0], `${most[1].n} rounds`, `${most[1].courses.length} course${most[1].courses.length === 1 ? '' : 's'}`)}
    ${best ? card('Best fit', best[0], `<b class="u">${signed(best[1].adj)}</b> a round vs her normal`, `${best[1].nf} rounds`) : ''}
    ${worst && worst[1].adj < best[1].adj ? card('Toughest', worst[0], `<b>${signed(worst[1].adj)}</b> a round vs her normal`, `${worst[1].nf} rounds`) : ''}
    <div><span class="k">Designers she has played</span><b>${g.length}</b><span class="s">on ${new Set(rs.map((x) => x.e.course)).size} courses</span></div></div>`;
  const chip = (grp, k, l, on) => `<button type="button" class="chip" data-${grp}="${k}" aria-pressed="${on}">${l}</button>`;
  const controls = `<div class="scbar sp arch-ctl">
    <label>Find an architect or course<input type="search" id="arch-q" value="${esc(archQ)}" placeholder="e.g. Ross, Pinehurst"></label>
    <label>Measure<span class="chips" role="group">${Object.entries(ARCH_M).map(([k, v]) => chip('am', k, v.k, archMeasure === k)).join('')}</span></label>
    <label>Show<span class="chips" role="group">${chip('as', 'all', `All ${total}`, archShow === 'all')}${chip('as', 'ends', 'Best and worst 8', archShow === 'ends')}</span></label>
    <label>Minimum events<select id="arch-minev">${[[1, 'Any (every architect)'], [2, '2+ events'], [3, '3+ events'], [5, '5+ events'], [10, '10+ events'], [20, '20+ events']].map(([v, l]) => `<option value="${v}"${archMinEv === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>`;
  const chartHint = { tp: 'Each dot is her average score to par a round on that architect\'s courses; the dashed line is her average over every round with an architect. Lower is better.', sg: 'Each dot is how many strokes a round she beat (+) or trailed (−) the field on that architect\'s courses, where the field\'s scores are stored; the solid line is the field, the dashed line her own average.', fin: 'Each dot is the share of the field she finished ahead of, on average, at that architect\'s courses: every individual event with a finishing position, including ones with no round scores or field data. Share of the field makes a 10th of 30 and a 40th of 120 comparable. The dashed line is her average over every event with an architect.', adj: 'Like Against the field, but each round is measured against her normal for that stage of her career (junior, college, amateur, pro), so easy junior fields or tough pro fields don\'t flatter or punish a designer.' }[archMeasure];
  const chart = shown.length ? `<div class="fig arch-fig" id="arch-fig"></div><p class="hint">${chartHint} Bigger dots are more ${archMeasure === 'fin' ? 'events' : 'rounds'}; faded dots rest on fewer than 3. Minimum events applies to the chart and the table. Hover a dot for the courses, click it to open them.${archShow === 'ends' && total > 16 ? ` Showing the best and worst 8 of ${total}.` : ''}</p>` : `<div class="empty">No architects${qq ? ` matching “${esc(archQ.trim())}”` : ''} with ${archMinEv}+ events ${archMeasure === 'tp' || archMeasure === 'fin' ? '' : 'and rounds against a stored field '}in this filter.</div>`;
  const pct = (v) => (v == null ? '–' : pc(v));
  const avgC = (v) => (v == null ? '–' : `<span class="${v < 0 ? 'u' : ''}">${signed(v, 2)}</span>`);
  const gT = g.filter(([k, v]) => (v.nev || 0) >= archMinEv && hit(k, v.courses));
  const rowsHtml = gT.map(([k, v]) => `<tr class="grass-row" data-arch="${esc(k)}" tabindex="0" role="button" aria-haspopup="dialog" title="Show the courses"><td><b>${esc(k)}</b> <span class="sub caret">↗</span></td><td class="n">${v.n || '–'}</td><td class="n">${v.courses.length}</td><td class="n">${!v.n ? '–' : v.tp == null ? '<span class="sub" title="Scores stored without the par">no par</span>' : `<span class="${v.tp < 0 ? 'u' : ''}">${signed(v.tp)}</span>${v.np < v.n ? ` <span class="sub">(${v.np})</span>` : ''}`}</td><td class="n">${sgCell(v.nf >= 3 ? v.sg : null, v.nf)}</td><td class="n">${v.nev || '–'}</td><td class="n">${v.cuts ? `${v.cuts[0]}/${v.cuts[1]}` : '–'}</td><td class="n">${v.fin != null ? v.fin.toFixed(1) : '–'}</td><td class="n">${v.beat != null ? pc(v.beat) : '–'}</td><td class="n">${pct(v.bird)}</td><td class="n">${pct(v.bog)}</td><td class="n">${avgC(v.p3)}</td><td class="n">${avgC(v.p4)}</td><td class="n">${avgC(v.p5)}</td></tr>`).join('');
  box.innerHTML = `${cards}${controls}${chart}<h3 class="mt">Every designer <span class="sub">${gT.length} of ${g.length}${archMinEv > 1 ? ` with ${archMinEv}+ events` : ''}${qq ? ` matching “${esc(archQ.trim())}”` : ''}</span></h3><div class="scroll arch-table"><table class="mini-t grass-t"><thead><tr><th>Architect</th><th class="n">Rounds</th><th class="n">Courses</th><th class="n">To par a round</th><th class="n">Vs field a round</th><th class="n">Events</th><th class="n">Cuts made</th><th class="n">Avg finish</th><th class="n">Field beaten</th><th class="n">Birdie or better</th><th class="n">Bogey or worse</th><th class="n">Par 3s</th><th class="n">Par 4s</th><th class="n">Par 5s</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>
    <p class="hint">Her scoring on each architect's courses, from ${rs.length} rounds on ${new Set(rs.map((x) => x.e.course)).size} courses${missing ? `; ${missing} more rounds are on courses whose architect hasn't been looked up yet` : ''}. Events, Cuts made, Avg finish and Field beaten use every individual event at the course (school, national team and four-ball events all count; a four-ball finish is the pair's), so they include older events with no round scores or field data. Missed cuts without a ranked position count in Cuts made but can't go into Avg finish, so check the two together; Field beaten is the share of the field she finished ahead of, which keeps big and small fields comparable. Click an architect to see the courses and when she played them. A course counts fully for every architect credited on it: co-designers, the original architect of a course later redesigned, and anyone who redesigned, renovated or restored it before she played. So the rows add up to more than her total. Vs field is strokes a round better (plus) than the field, where the field's scores are stored. Some older events have her scores but not the course par: they count in rounds and courses, and the small number beside To par is how many rounds it covers. Birdie, bogey and par-type columns come from hole-by-hole cards (par-type averages need 9 holes). Each course shows its source; "listed" means one directory had it, "confirmed" the club or two sources.</p>`;
  const fig = box.querySelector('#arch-fig');
  if (fig) {
    const fieldLine = archMeasure === 'tp' ? null : 0;
    const draw = () => drawArchChart(fig, shown, avg, fieldLine);
    draw();
    if (typeof ResizeObserver === 'function') { let w = fig.clientWidth; const ro = new ResizeObserver(() => { if (!fig.isConnected) { ro.disconnect(); return; } if (fig.clientWidth !== w) { w = fig.clientWidth; draw(); } }); ro.observe(fig); }
  }
  if (!box.dataset.wired) {
    box.dataset.wired = '1';
    box.addEventListener('click', (ev) => {
      const c = ev.target.closest('[data-am],[data-as]');
      if (c) { if (c.dataset.am) archMeasure = c.dataset.am; if (c.dataset.as) archShow = c.dataset.as; renderArchitects(); return; }
      const r = ev.target.closest('tr[data-arch], .arch-cards [data-arch]'); if (r) archDialog(r.dataset.arch);
    });
    box.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { const t = ev.target.closest('tr[data-arch]'); if (t) { ev.preventDefault(); archDialog(t.dataset.arch); } } });
    box.addEventListener('change', (ev) => { if (ev.target.id === 'arch-minev') { archMinEv = +ev.target.value; renderArchitects(); } });
    box.addEventListener('input', (ev) => { if (ev.target.id !== 'arch-q') return; archQ = ev.target.value; const pos = ev.target.selectionStart; renderArchitects(); const q2 = box.querySelector('#arch-q'); if (q2) { q2.focus(); q2.setSelectionRange(pos, pos); } });
  }
}
const fOf = (h) => { const a = ((D.field || {}).holes || {})[h.id + '|' + h.rn]; return a && a[h.hole - 1] != null ? a[h.hole - 1] : null; };
const sgRound = new Map(((D.field || {}).rounds || []).filter((r) => r.sg != null).map((r) => [r.id + '|' + r.rn, r.sg]));
const SCORE_CATS = [
  { k: 'Eagle or better', f: (d) => d <= -2, c: 'var(--sc-eagle)' },
  { k: 'Birdie', f: (d) => d === -1, c: 'var(--sc-birdie)' },
  { k: 'Par', f: (d) => d === 0, c: 'var(--sc-par)' },
  { k: 'Bogey', f: (d) => d === 1, c: 'var(--sc-bogey)' },
  { k: 'Double bogey or worse', f: (d) => d >= 2, c: 'var(--sc-dbl)' },
];
const mixOf = (ds) => SCORE_CATS.map((c) => ds.filter(c.f).length / ds.length);
const mixLegend = () => `<div class="legend mixleg">${SCORE_CATS.map((c) => `<span><i style="background:${c.c}"></i>${c.k}</span>`).join('')}</div>`;
// one 100% bar of her score mix; base = the "All holes" mix, drawn as notches above and below the bar so each row reads
// against her normal without covering the numbers. Hover (or tap) a row for the full breakdown.
function stackRow(label, ds, base, right, cls = '') {
  const m = mixOf(ds);
  let acc = 0, ticks = '';
  const segs = m.map((v, i) => { const s = v ? `<span class="seg" data-i="${i}" style="left:${(100 * acc).toFixed(2)}%;width:${(100 * v).toFixed(2)}%;background:${SCORE_CATS[i].c}"><em>${pc(v)}</em></span>` : ''; acc += v; return s; }).join('');
  if (base) { let b = 0; base.slice(0, -1).forEach((v) => { b += v; if (b > 0.004 && b < 0.996) ticks += `<span class="btick" style="left:${(100 * b).toFixed(2)}%"></span>`; }); }
  const data = esc(JSON.stringify({ l: label, n: ds.length, m: m.map((v) => +v.toFixed(4)), b: base ? base.map((v) => +v.toFixed(4)) : null }));
  stkFit();
  return `<div class="stk ${cls}" data-mix="${data}" tabindex="0"><span class="lbl">${esc(label)}</span><span class="trk"><span class="segs">${segs}</span>${ticks}</span><span class="num">${right}</span></div>`;
}
/* after any score-mix bars render: hide numbers that don't fit their segment, and pick a readable ink for each colour */
let stkFitQueued = false;
const stkInk = new Map();
function stkFitRow(trk) {
  trk.querySelectorAll('.seg').forEach((sg) => {
    const em = sg.firstElementChild; if (!em) return;
    sg.classList.toggle('tight', !sg.clientWidth || em.scrollWidth + 4 > sg.clientWidth);
    const bg = getComputedStyle(sg).backgroundColor;
    if (!stkInk.has(bg)) { const c = d3.color(bg), ch = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }, L = c ? 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b) : 0; stkInk.set(bg, (L + 0.05) / 0.056 > 1.05 / (L + 0.05) ? '#17130f' : '#fff'); }
    sg.style.color = stkInk.get(bg);
  });
}
// rows drawn while their tab is hidden have no width yet, so each bar refits whenever its size changes
const stkRO = typeof ResizeObserver === 'function' ? new ResizeObserver((es) => es.forEach((e) => stkFitRow(e.target))) : null;
function stkFit() {
  if (stkFitQueued) return; stkFitQueued = true;
  requestAnimationFrame(() => {
    stkFitQueued = false; stkInk.clear();
    document.querySelectorAll('.stk .trk').forEach((t) => { if (stkRO && !t.dataset.ro) { t.dataset.ro = '1'; stkRO.observe(t); } stkFitRow(t); });
  });
}
window.addEventListener('resize', stkFit);
try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', stkFit); } catch (e) {}
(() => {
  let tip = null, on = null;
  const show = (row, x, y) => {
    let d; try { d = JSON.parse(row.dataset.mix); } catch (e) { return; }
    if (!tip) { tip = document.createElement('div'); tip.className = 'tip stk-tip'; document.body.append(tip); }
    tip.innerHTML = `<b>${esc(d.l)}</b><span>${fmtN(d.n)} holes</span><table>${SCORE_CATS.map((c, i) => { const v = d.m[i], dv = d.b ? v - d.b[i] : null; return `<tr><td><i style="background:${c.c}"></i>${esc(c.k)}</td><td class="n">${pc(v)}</td>${d.b ? `<td class="n sub">${Math.abs(dv) < 0.005 ? 'same' : (dv > 0 ? '+' : '−') + Math.abs(100 * dv).toFixed(0) + ' pts'}</td>` : ''}</tr>`; }).join('')}</table>${d.b ? '<span class="sub">Last column: against her mix over all holes</span>' : ''}`;
    tip.style.opacity = 1;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(6, Math.min(x + 14, innerWidth - w - 6)) + 'px';
    tip.style.top = (y + 16 + h > innerHeight ? Math.max(6, y - h - 12) : y + 16) + 'px';
    if (on && on !== row) on.classList.remove('hov'); on = row; row.classList.add('hov');
  };
  const hide = () => { if (tip) tip.style.opacity = 0; if (on) on.classList.remove('hov'); on = null; };
  document.addEventListener('pointerdown', (ev) => { const r = ev.target.closest && ev.target.closest('.stk[data-mix]'); if (r) show(r, ev.clientX, ev.clientY); else if (on) hide(); });
  document.addEventListener('pointermove', (ev) => { const r = ev.target.closest && ev.target.closest('.stk[data-mix]'); if (r) show(r, ev.clientX, ev.clientY); else if (on) hide(); });
  document.addEventListener('focusin', (ev) => { const r = ev.target.closest && ev.target.closest('.stk[data-mix]'); if (r) { const b = r.getBoundingClientRect(); show(r, b.left + b.width / 3, b.bottom - 8); } });
  document.addEventListener('focusout', hide);
  window.addEventListener('scroll', hide, { passive: true });
})();
const sortGroups = (g, dim) => g.sort((a, b) => {
  if (dim.order) { const i = dim.order.indexOf(a[0]), j = dim.order.indexOf(b[0]); if (i !== j) return (i < 0 ? 999 : i) - (j < 0 ? 999 : j); }
  return String(a[0]).localeCompare(String(b[0]), undefined, { numeric: true });
});

/* ---------- 1. filters in the address, so a filtered view can be shared ---------- */
function fq() {
  const p = new URLSearchParams();
  if (F.era !== 'All') p.set('era', F.era.join(','));
  if (F.year !== 'All') p.set('y', F.year);
  if (F.month !== 'All') p.set('m', F.month);
  if (F.tq.length) p.set('t', F.tq.map((x) => `${x.k}:${x.v}`).join('|'));
  Object.entries(F.adv || {}).forEach(([k, v]) => p.set('f.' + k, v));
  const s = p.toString();
  return s ? '?' + s : '';
}
function syncHash() {
  const v = curView === 'riv' ? 'cc-vs-sawyer' : curView, q = ['riv','practice'].includes(curView) ? '' : fq();
  const h = v === 'overview' && !q ? location.pathname + location.search : '#' + v + q;
  try { history.replaceState(null, '', h); } catch (e) { /* not allowed in this viewer */ }
  const b = $('#f-link'); if (b) b.hidden = !q;
}
function readHashFilters() {
  const q = location.hash.slice(1).split('?')[1]; if (!q) return;
  const p = new URLSearchParams(q);
  const era = (p.get('era') || '').split(',').filter((e) => activeEras.includes(e));
  if (era.length) { F.era = era; eraChips(); }
  const y = p.get('y'); if (y && [...$('#f-year').options].some((o) => o.value === y)) { F.year = y; $('#f-year').value = y; }
  const m = p.get('m'); if (m && +m >= 1 && +m <= 12) { F.month = String(+m); $('#f-month').value = String(+m); }
  const t = (p.get('t') || '').split('|').map((s) => { const i = s.indexOf(':'); return i > 0 ? { k: s.slice(0, i), v: s.slice(i + 1) } : null; }).filter((x) => x && ['ev', 'course', 'text'].includes(x.k) && x.v);
  if (t.length) { F.tq = t; tqChips(); }
  const pool = { e: D.events, r: D.rounds, h: buildHoles() };
  p.forEach((v, k) => {
    if (!k.startsWith('f.')) return; const d = ADV_BY[k.slice(2)];
    if (d && pool[d.lv].some((x) => advHit(d, x, v))) F.adv[d.k] = v;   // a value this player's data doesn't have is dropped
    if (k === 'f.yd' && /^\d+-\d+$/.test(v)) { const [a, b] = v.split('-').map(Number); if (a <= b) F.adv.yd = v; }
  });
}

/* ---------- 2. where she gains and loses strokes on the field ---------- */
const WF_HTYPE_ORDER = [3, 4, 5].flatMap((p) => ['Short', 'Mid-length', 'Long'].map((l) => `${l} par ${p}s`)).concat([3, 4, 5].map((p) => `Par ${p}s, yardage unknown`));
const WF_DIMS = {
  htype: { label: 'Type of hole', hole: true, order: WF_HTYPE_ORDER, f: (h) => { const c = LEN_CUT[h.par]; if (!h.yd || !c) return `Par ${h.par}s, yardage unknown`; return `${h.yd < c[0] ? 'Short' : h.yd < c[1] ? 'Mid-length' : 'Long'} par ${h.par}s`; } },
  res: { label: 'Her score on the hole', hole: true, order: ['Eagles', 'Birdies', 'Pars', 'Bogeys', 'Doubles or worse'], f: (h) => (h.d <= -2 ? 'Eagles' : h.d === -1 ? 'Birdies' : h.d === 0 ? 'Pars' : h.d === 1 ? 'Bogeys' : 'Doubles or worse') },
  hdiff: { label: 'How hard the hole played', hole: true, order: ['Easy holes (field under par)', 'Middle holes', 'Hard holes (field +0.25 or worse)'], f: (h) => { const f = fOf(h); return f < -0.1 ? 'Easy holes (field under par)' : f > 0.25 ? 'Hard holes (field +0.25 or worse)' : 'Middle holes'; } },
  stretch: { label: 'Stretch of the round', hole: true, order: ['Holes 1–6', 'Holes 7–12', 'Holes 13–18'], f: (h) => (h.hole <= 6 ? 'Holes 1–6' : h.hole <= 12 ? 'Holes 7–12' : 'Holes 13–18') },
  rround: { label: 'Round of the event', f: (r) => `Round ${r.rn}` },
  rtier: { label: 'Competition level', f: (r) => { const e = byId.get(r.id); return e.era === 'Junior' ? e.cat : TIER_LABEL[TIER_OF(e)]; } },
  rtour: { label: 'Tour', f: (r) => byId.get(r.id).tour || 'Unknown' },
  rformat: { label: 'Round length', order: ['18 holes', '9 holes'], f: (r) => r.holes === 9 ? '9 holes' : '18 holes' },
  rseason: { label: 'Season', f: (r) => byId.get(r.id).d.slice(0, 4) },
  rgreen: { label: 'Green grass', f: (r) => (grassOf(byId.get(r.id)) || {}).gg || 'Unknown' },
  rfair: { label: 'Fairway grass', f: (r) => (grassOf(byId.get(r.id)) || {}).fg || 'Unknown' },
};
let wfDim = null;
function renderRoundComparison(fig, dim, ids) {
  const comp = (D.field || {}).comparison;
  // Older generated pages can still use the published 18-hole averages.
  const rs = (comp ? comp.rounds : ((D.field || {}).rounds || []).map((r) => ({...r, holes: 18, sg18: r.sg})))
    .filter((r) => r.sg18 != null && ids.has(r.id) && rdOk(r.id, r.rn));
  const eligible = new Set(cur.rs.filter((r) => !r.team && r.sc > 0 && !isLocal(r)).map((r) => r.id + '|' + r.rn)).size;
  const n = rs.length;
  const hint = $('#wf-hint');
  if (!n) { emptyFig(fig, 'No verified field comparisons in this filter.'); hint.textContent = `Coverage: 0 of ${eligible} recorded individual rounds.`; return; }
  const summarize = (v) => ({v: d3.mean(v, (r) => r.sg18), n: v.length,
    median: d3.median(v, (r) => r.sg18), pct: d3.mean(v.filter((r) => r.pct != null), (r) => r.pct),
    nPct: v.filter((r) => r.pct != null).length, wins: v.filter((r) => r.sg18 > 0).length,
    nine: v.filter((r) => r.holes === 9).length, raw: d3.mean(v, (r) => r.sg)});
  const overall = summarize(rs);
  const rows = sortGroups(d3.groups(rs, dim.f), dim).map(([k,v]) => ({k, ...summarize(v)}));
  rows.push({k: 'Overall average', ...overall, total: true});
  const W = fig.clientWidth || 800, narrow = W < 560, rowH = 30, m = { t: 8, r: narrow ? 80 : 100, b: 30, l: narrow ? 112 : 210 };
  const H = m.t + m.b + rows.length * rowH;
  fig.style.height = fig.style.minHeight = H + 'px';
  const ext = d3.extent([0, ...rows.map((r) => r.v)]);
  const pad = Math.max(0.05, (ext[1] - ext[0]) * .10);
  const x = d3.scaleLinear().domain([ext[0] - pad, ext[1] + pad]).nice().range([m.l, W - m.r]);
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Average strokes gained versus field per 18 holes; positive is better, by ${esc(dim.label.toLowerCase())}">`;
  x.ticks(narrow ? 3 : 6).forEach((t) => { svg += `<line class="gl" x1="${x(t)}" x2="${x(t)}" y1="${m.t}" y2="${H-m.b}"/><text x="${x(t)}" y="${H-10}" text-anchor="middle">${t > 0 ? '+' + t : t < 0 ? '−' + Math.abs(t) : '0'}</text>`; });
  svg += `<line class="zero" x1="${x(0)}" x2="${x(0)}" y1="${m.t-4}" y2="${H-m.b}"/>`;
  rows.forEach((r,i) => {
    const yy = m.t + i*rowH + 5, h = rowH-10, x0 = Math.min(x(0),x(r.v)), w = Math.max(1.5,Math.abs(x(r.v)-x(0)));
    const fill = r.total ? 'var(--sc-par)' : r.v >= 0 ? 'var(--under)' : 'var(--sc-bogey)';
    const maxLabel = narrow ? 15 : 27, label = r.k.length > maxLabel ? r.k.slice(0,maxLabel-1)+'…' : r.k;
    svg += `<text class="${r.total?'wft':'wfl'}" x="${m.l-8}" y="${yy+h/2+4}" text-anchor="end">${esc(label)}</text>`;
    svg += `<rect class="wfb${r.total?' tot':''}" data-i="${i}" x="${x0}" y="${yy}" width="${w}" height="${h}" rx="2" style="fill:${fill}"/>`;
    // Always place the numbers in reserved right-hand columns, including negative values.
    svg += `<text class="wfv" x="${W-36}" y="${yy+h/2+4}" text-anchor="end">${signed(r.v)}</text><text x="${W-3}" y="${yy+h/2+4}" text-anchor="end">${fmtN(r.n)}</text>`;
  });
  svg += `<text x="${W-3}" y="${H-10}" text-anchor="end">n</text></svg>`;
  fig.innerHTML = svg;
  fig.querySelectorAll('rect.wfb').forEach((el) => {
    const r = rows[+el.dataset.i];
    const html = `<b>${esc(r.k)} · ${signed(r.v)} avg per 18 holes</b><span>${r.v >= 0 ? 'Better' : 'Worse'} than the field average · ${r.n} rounds (${r.nine} nine-hole)</span><span>Median ${signed(r.median)} · beat the field in ${r.wins}/${r.n} rounds</span>${r.nPct ? `<span>Average field percentile ${pc(r.pct)} (${r.nPct} rounds; half-credit for ties)</span>` : ''}${r.nine === r.n ? `<span>Actual nine-hole average: ${signed(r.raw)}</span>` : ''}`;
    el.addEventListener('pointerenter', (ev) => tipShow(fig, ev, html));
    el.addEventListener('pointermove', (ev) => tipShow(fig, ev, html));
    el.addEventListener('pointerleave', () => tipHide(fig));
  });
  const excluded = comp ? comp.excluded.filter((r) => ids.has(r.id) && rdOk(r.id, r.rn)) : [];
  const reasons = excluded.length ? ' Excluded: ' + d3.rollups(excluded, (v) => v.length, (r) => r.reason).sort((a,b) => b[1]-a[1]).map(([k,v]) => `${v} ${k}`).join('; ') + '.' : '';
  const quality = overall.nPct ? ` Average field percentile: ${pc(overall.pct)} (${overall.nPct} rounds, ties half-credit).` : '';
  hint.textContent = `Average ${Math.abs(overall.v).toFixed(2)} strokes ${overall.v >= 0 ? 'better' : 'worse'} than the field per 18 holes. Positive = better; negative = worse. Each bar is its own average, not a contribution. Median ${signed(overall.median)}; beat the field in ${overall.wins} of ${n} rounds (${pct(overall.wins,n)}).${quality} Coverage: ${n} of ${eligible} recorded individual rounds (${pct(n,eligible)}), including ${overall.nine} nine-hole rounds, scaled ×2 and equally weighted. Raw field comparison, not strength-adjusted.${reasons}`;
}


function renderWaterfall() {
  const fig = $('#fig-wf'); if (!fig) return;
  const ids = new Set(cur.ev.map((e) => e.id));
  const comp = (D.field || {}).comparison;
  const checked = comp ? new Set(comp.rounds.filter((r) => r.hole_ok).map((r) => r.id + '|' + r.rn)) : null;
  const hs = curHoles().filter((h) => fOf(h) != null && (!checked || checked.has(h.id + '|' + h.rn)));
  const nHoleRounds = new Set(hs.map((h) => h.id + '|' + h.rn)).size;
  const sel = $('#wf-dim');
  if (!wfDim) wfDim = 'rround';
  [...sel.options].forEach((o) => { o.disabled = WF_DIMS[o.value].hole && nHoleRounds < 3; });
  if (WF_DIMS[wfDim].hole && nHoleRounds < 3) wfDim = 'rround';
  sel.value = wfDim;
  const dim = WF_DIMS[wfDim];
  if (!dim.hole) { renderRoundComparison(fig, dim, ids); return; }
  let groups, nR, what;
  if (dim.hole) {
    nR = nHoleRounds; what = `${fmtN(hs.length)} holes in ${nR} rounds with stored field hole scores`;
    groups = sortGroups(d3.groups(hs, dim.f), dim).map(([k, v]) => ({ k, v: d3.sum(v, (h) => fOf(h) - h.d) / nR, n: v.length, unit: 'holes', avg: d3.mean(v, (h) => fOf(h) - h.d) }));
  } else {
    const rs = ((D.field || {}).rounds || []).filter((r) => r.sg != null && ids.has(r.id) && rdOk(r.id, r.rn));
    nR = rs.length; what = `${nR} rounds with the field's scores`;
    groups = sortGroups(d3.groups(rs, dim.f), dim).map(([k, v]) => ({ k, v: d3.sum(v, (r) => r.sg) / nR, n: v.length, unit: 'rounds' }));
  }
  if (!nR) { emptyFig(fig, 'No rounds with field scores in this filter.'); $('#wf-hint').textContent = ''; return; }
  const total = d3.sum(groups, (g) => g.v);
  let c = 0; groups.forEach((g) => { g.a = c; c += g.v; g.b = c; });
  const rows = [...groups, { k: 'Her average against the field', a: 0, b: total, v: total, total: true }];
  const W = fig.clientWidth || 800, narrow = W < 560, rowH = 30, m = { t: 8, r: 64, b: 30, l: narrow ? 128 : 230 };
  const H = m.t + m.b + rows.length * rowH;
  fig.style.height = fig.style.minHeight = H + 'px';
  const ext = d3.extent([0, ...rows.flatMap((r) => [r.a, r.b])]);
  const pad = Math.max(0.05, (ext[1] - ext[0]) * 0.06);
  const x = d3.scaleLinear().domain([ext[0] - pad, ext[1] + pad]).nice().range([m.l, W - m.r]);
  const y = (i) => m.t + i * rowH;
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Strokes a round gained or lost on the field, by ${esc(dim.label.toLowerCase())}">`;
  x.ticks(narrow ? 4 : 8).forEach((t) => { svg += `<line class="gl" x1="${x(t)}" x2="${x(t)}" y1="${m.t}" y2="${H - m.b}"/><text x="${x(t)}" y="${H - 10}" text-anchor="middle">${t > 0 ? '+' + t : t < 0 ? '−' + Math.abs(t) : '0'}</text>`; });
  svg += `<line class="zero" x1="${x(0)}" x2="${x(0)}" y1="${m.t - 4}" y2="${H - m.b}"/>`;
  rows.forEach((r, i) => {
    const x0 = x(Math.min(r.a, r.b)), w = Math.max(1.5, Math.abs(x(r.b) - x(r.a))), yy = y(i) + 5, h = rowH - 10;
    const fill = r.total ? 'var(--sc-par)' : r.v >= 0 ? 'var(--under)' : 'var(--sc-bogey)';
    const lab = narrow && r.k.length > 20 ? r.k.slice(0, 19) + '…' : r.k;
    svg += `<text class="${r.total ? 'wft' : 'wfl'}" x="${m.l - 8}" y="${yy + h / 2 + 4}" text-anchor="end">${esc(lab)}</text>`;
    svg += `<rect class="wfb${r.total ? ' tot' : ''}" data-i="${i}" x="${x0.toFixed(1)}" y="${yy}" width="${w.toFixed(1)}" height="${h}" rx="2" style="fill:${fill}"/>`;
    const right = r.b >= r.a;
    svg += `<text class="wfv" x="${(right ? x(Math.max(r.a, r.b)) + 6 : x(Math.min(r.a, r.b)) - 6).toFixed(1)}" y="${yy + h / 2 + 4}" text-anchor="${right ? 'start' : 'end'}">${signed(r.v)}</text>`;
    if (i < rows.length - 1 && !r.total) svg += `<line class="wfc" x1="${x(r.b)}" x2="${x(r.b)}" y1="${yy + h}" y2="${y(i + 1) + 5}"/>`;
  });
  fig.innerHTML = svg + '</svg>';
  fig.querySelectorAll('rect.wfb').forEach((el) => {
    const r = rows[+el.dataset.i];
    const html = r.total ? `<b>${signed(total)} strokes a round</b><span>against the field average, from ${what}</span>` : `<b>${esc(r.k)}</b><span>${signed(r.v)} contribution per round · ${fmtN(r.n)} ${r.unit}</span><span>Average per hole ${signed(r.avg)}</span>`;
    el.addEventListener('pointerenter', (ev) => tipShow(fig, ev, html));
    el.addEventListener('pointermove', (ev) => tipShow(fig, ev, html));
    el.addEventListener('pointerleave', () => tipHide(fig));
  });
  $('#wf-hint').textContent = `Positive = better; negative = worse. Average strokes gained against the field across ${what}. The hole groups are weighted contributions to the overall average, and add up to the bottom bar. Hover for the average per hole.`;
}

/* ---------- 3. score mix by any split, with the "All holes" baseline · what happens next ---------- */
function renderMixSplit() {
  const box = $('#mx-out'); if (!box) return;
  const ids = new Set(cur.ev.map((e) => e.id));
  const hs = curHoles();
  if (!hs.length) { box.innerHTML = '<div class="empty">No hole-by-hole cards in this filter.</div>'; return; }
  const dim = DIMS[$('#mx-dim').value] || DIMS.par;
  const base = mixOf(hs.map((h) => h.d));
  const right = (v) => {
    const avg = d3.mean(v, (h) => h.d), fv = v.filter((h) => fOf(h) != null);
    const vf = fv.length >= 18 ? d3.mean(fv, (h) => fOf(h) - h.d) : null;
    return `<b class="${avg < 0 ? 'u' : ''}">${signed(avg)}</b> · ${fmtN(v.length)}${vf != null ? ` · <span class="${vf > 0 ? 'u' : ''}" title="strokes per hole against the field">${signed(vf)} vs field</span>` : ''}`;
  };
  const g = sortGroups(d3.groups(hs, dim.f), dim).filter(([, v]) => v.length >= 9);
  const anyF = hs.some((h) => fOf(h) != null);
  box.innerHTML = mixLegend() + g.map(([k, v]) => stackRow(k, v.map((h) => h.d), base, right(v))).join('') + stackRow('All holes', hs.map((h) => h.d), null, right(hs), 'all') +
    `<p class="hint">Each bar is every hole in that group, split by her score. The notches above and below each bar mark where the "All holes" bar splits, so each group reads against her normal. Hover or tap a row for the full breakdown. On the right: average to par per hole and the number of holes${anyF ? ', then strokes per hole better (plus) or worse than the field on the same holes, where every player\'s hole scores are stored' : ''}. Groups under 9 holes are left out.</p>`;
}
function renderNextHole() {
  const box = $('#nx-out'); if (!box) return;
  const cards = indCards(cur.rs);
  if (!cards.length) { box.innerHTML = '<div class="empty">No scorecards in this filter.</div>'; return; }
  const G = { b: [], p: [], o: [], d: [], bb: [] }, all = [];
  cards.forEach((r) => {
    const h = holeRows(r), kept = holeFiltered() ? new Set(keptRows(r).map((x) => x.h)) : null;
    h.forEach((x, i) => {
      if (kept && !kept.has(x.h)) return;
      all.push(x.d); if (!i) return;
      const p = h[i - 1].d;
      (p < 0 ? G.b : p === 0 ? G.p : p === 1 ? G.o : G.d).push(x.d);
      if (i > 1 && p > 0 && h[i - 2].d > 0) G.bb.push(x.d);
    });
  });
  if (!all.length) { box.innerHTML = '<div class="empty">No holes in this filter.</div>'; return; }
  const base = mixOf(all);
  const right = (ds) => `<b class="${d3.mean(ds) < 0 ? 'u' : ''}">${signed(d3.mean(ds))}</b> next hole · ${fmtN(ds.length)}`;
  const rows = [['After a birdie or better', G.b], ['After a par', G.p], ['After a bogey', G.o], ['After a double or worse', G.d], ['After two bogeys or worse in a row', G.bb]];
  box.innerHTML = mixLegend() + rows.filter(([, v]) => v.length >= 9).map(([k, v]) => stackRow(k, v, base, right(v))).join('') + stackRow('Every hole', all, null, right(all), 'all') +
    `<p class="hint">Her score on the next hole of the same round, after each kind of score, against every hole she has played (the ticks). From ${cards.length} scorecards in this filter.</p>`;
}

/* ---------- 4. best and worst holes, everywhere ---------- */
let bhMode = 'avg';
function renderBestHoles() {
  const box = $('#bh-out'); if (!box) return;
  const ids = new Set(cur.ev.map((e) => e.id));
  const hs = curHoles().filter((h) => h.e.course);
  const g = d3.groups(hs, (h) => `${h.e.course}|${h.hole}|${h.par}`).filter(([, v]) => v.length >= 3).map(([, v]) => {
    const fv = v.filter((h) => fOf(h) != null), yds = v.map((h) => h.yd).filter(Boolean);
    return { course: v[0].e.course, hole: v[0].hole, par: v[0].par, n: v.length, yd: yds.length ? Math.round(d3.median(yds)) : null, avg: d3.mean(v, (h) => h.d), bir: v.filter((h) => h.d < 0).length / v.length,
      fa: fv.length ? d3.mean(fv, fOf) : null, vf: fv.length >= 3 ? d3.mean(fv, (h) => fOf(h) - h.d) : null, nf: fv.length };
  });
  if (!g.length) { box.innerHTML = '<div class="empty">No hole she has played three or more times in this filter.</div>'; return; }
  const nF = g.filter((x) => x.vf != null).length;
  if (bhMode === 'vf' && nF < 2) bhMode = 'avg';
  const pool = bhMode === 'vf' ? g.filter((x) => x.vf != null) : g;
  // rank on a slightly shrunk average (two extra plays at even), so three lucky plays can't outrank a hole played twenty times
  const rk = (x) => (bhMode === 'vf' ? -(x.vf * x.nf) / (x.nf + 2) : (x.avg * x.n) / (x.n + 2));
  const sorted = pool.slice().sort((a, b) => rk(a) - rk(b) || b.n - a.n);
  const k = Math.min(10, Math.ceil(sorted.length / 2));
  const best = sorted.slice(0, k), worst = sorted.slice(k).reverse().slice(0, 10);
  const table = (rows) => rows.length ? `<div class="scroll"><table class="mini-t bh"><thead><tr><th>Course</th><th class="n">Hole</th><th class="n">Par</th><th class="n">Yards</th><th class="n">Plays</th><th class="n">Her average</th><th class="n">Field</th><th class="n">Vs field</th><th class="n">Birdie %</th></tr></thead><tbody>${rows.map((x) => `<tr data-course="${esc(x.course)}" tabindex="0" title="Open ${esc(x.course)} in Course history"><td>${esc(x.course)}</td><td class="n">${x.hole}</td><td class="n">${x.par}</td><td class="n">${x.yd || '–'}</td><td class="n">${x.n}</td><td class="n"><b class="${x.avg < 0 ? 'u' : ''}">${signed(x.avg)}</b></td><td class="n">${x.fa != null ? signed(x.fa) : '–'}</td><td class="n">${x.vf != null ? `<span class="${x.vf > 0 ? 'u' : ''}">${signed(x.vf)}</span>` : '–'}</td><td class="n">${pc(x.bir)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Not enough holes.</div>';
  box.innerHTML = `<div class="scbar"><span class="chips" role="group" aria-label="Rank by"><button type="button" class="chip" data-bh="avg" aria-pressed="${bhMode === 'avg'}">Her average to par</button><button type="button" class="chip" data-bh="vf" aria-pressed="${bhMode === 'vf'}"${nF < 2 ? ' disabled title="Needs holes with every player\'s scores stored"' : ''}>Against the field</button></span><span class="hint">${fmtN(g.length)} holes she has played at least three times in this filter</span></div>
    <div class="grid2"><div><h3>Best holes</h3>${table(best)}</div><div><h3>Worst holes</h3>${table(worst)}</div></div>
    <p class="hint">Average to par per play of each hole, grouped by course, hole number and par; the ranking leans a little towards holes she has played more often. Field is the average of everyone in the same rounds, where every player's hole scores are stored; vs field is strokes per play better (plus) or worse than them. Click a column to sort, or a row to open that course's history.</p>`;
}

/* ---------- shared scatter: hover, click, labels that don't collide, drag a box to zoom ---------- */
function scatter(fig, o) {
  const W = fig.clientWidth || 800, narrow = W < 560, H = narrow ? 320 : 400;
  fig.style.height = fig.style.minHeight = H + 'px';
  const m = { t: 14, r: 18, b: 44, l: 54 };
  if (narrow) o = { ...o, yLab: o.yLab.replace(/ \(.*\)$/, '') };   // the part in brackets doesn't fit on a phone
  const z = fig._zoom;
  const xs = o.pts.map(o.x), ys = o.pts.map(o.y);
  const padE = (e, f) => { const d = (e[1] - e[0]) || Math.abs(e[0]) || 1; return [e[0] - d * f, e[1] + d * f]; };
  const x = d3.scaleLinear().domain(z ? z.x : padE(d3.extent(xs), 0.06)).range([m.l, W - m.r]);
  const yd = z ? z.y : padE(d3.extent(o.zero ? [...ys, 0] : ys), 0.08);
  const y = d3.scaleLinear().domain(o.lowBetter ? [yd[1], yd[0]] : yd).range([H - m.b, m.t]);
  if (!z) { x.nice(); y.nice(); }
  const P = o.pts.filter((p) => { const a = o.x(p), b = o.y(p); const [x0, x1] = x.domain(), [y0, y1] = d3.extent(y.domain()); return a >= x0 && a <= x1 && b >= y0 && b <= y1; });
  const rad = (p) => (o.r ? Math.min(15, 3 + 2.2 * Math.sqrt(o.r(p))) : narrow ? 3.4 : 4.2);
  const fmtY = o.fmtY || ((t) => (t > 0 ? '+' + t : t < 0 ? '−' + Math.abs(t) : o.zeroLab || '0'));
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.aria || '')}"><defs><clipPath id="${fig.id}-clip"><rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}"/></clipPath></defs>`;
  y.ticks(6).forEach((t) => { svg += `<line class="gl" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/><text x="${m.l - 6}" y="${y(t) + 4}" text-anchor="end">${fmtY(t)}</text>`; });
  x.ticks(narrow ? 4 : 8).forEach((t) => { svg += `<text x="${x(t)}" y="${H - m.b + 16}" text-anchor="middle">${(o.fmtX || fmtN)(t)}</text>`; });
  if (o.zero && y.domain()[0] * y.domain()[1] < 0) svg += `<line class="zero dash" x1="${m.l}" x2="${W - m.r}" y1="${y(0)}" y2="${y(0)}"/>`;
  svg += `<text class="lab" x="${W - m.r}" y="${H - 6}" text-anchor="end">${esc(o.xLab)}</text><text class="lab" x="${m.l}" y="${m.t - 2}" text-anchor="start" dy="-2">${esc(o.yLab)}</text>`;
  svg += `<g clip-path="url(#${fig.id}-clip)">`;
  if (o.trend && P.length >= 8) {
    const mx = d3.mean(P, o.x), my = d3.mean(P, o.y), sxx = d3.sum(P, (p) => (o.x(p) - mx) ** 2);
    if (sxx > 0) { const b = d3.sum(P, (p) => (o.x(p) - mx) * (o.y(p) - my)) / sxx, a = my - b * mx; const [x0, x1] = x.domain(); svg += `<line class="trend" x1="${x(x0)}" x2="${x(x1)}" y1="${y(a + b * x0)}" y2="${y(a + b * x1)}"/>`; fig._slope = b; }
  } else fig._slope = null;
  P.slice().sort((a, b) => rad(b) - rad(a)).forEach((p) => { svg += `<circle class="sdot" data-i="${o.pts.indexOf(p)}" cx="${x(o.x(p)).toFixed(1)}" cy="${y(o.y(p)).toFixed(1)}" r="${rad(p).toFixed(1)}" style="fill:${o.color(p)}"/>`; });
  if (o.label) {   // label the biggest dots first, skipping any label that would overlap one already placed
    const placed = [];
    P.slice().sort((a, b) => (o.r ? o.r(b) - o.r(a) : 0)).forEach((p) => {
      const t = o.label(p); if (!t || (o.r && o.r(p) < (narrow ? 4 : 2))) return;
      const cx = x(o.x(p)) + rad(p) + 4, cy = y(o.y(p)) + 4, w = t.length * 6.3, box = [cx, cy - 10, cx + w, cy + 3];
      if (box[2] > W - m.r) return;
      if (placed.some((q) => !(box[2] < q[0] || box[0] > q[2] || box[3] < q[1] || box[1] > q[3]))) return;
      placed.push(box); svg += `<text class="slab" x="${cx.toFixed(1)}" y="${cy.toFixed(1)}">${esc(t)}</text>`;
    });
  }
  svg += `</g></svg>`;
  fig.innerHTML = svg;
  fig.querySelectorAll('circle.sdot').forEach((c) => {
    const p = o.pts[+c.dataset.i];
    c.addEventListener('pointerenter', (ev) => tipShow(fig, ev, o.tip(p)));
    c.addEventListener('pointermove', (ev) => tipShow(fig, ev, o.tip(p)));
    c.addEventListener('pointerleave', () => tipHide(fig));
    if (o.click) c.addEventListener('click', () => o.click(p));
  });
  zoomBrush(fig, x, y, m, W, H, o.redraw);
}
// drag a box on the chart to zoom into it; double-click or "Reset zoom" goes back out. The draw function reads fig._zoom.
function zoomBrush(fig, x, y, m, W, H, redraw0) {
  const node = fig.querySelector('svg'); if (!node) return;
  let zb = node.querySelector('.zbox');
  if (!zb) { zb = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); zb.setAttribute('class', 'zbox'); zb.setAttribute('hidden', ''); node.appendChild(zb); }
  const redraw = () => { tipHide(fig); redraw0(); };
  if (fig._zoom && !fig.querySelector('.zreset')) fig.insertAdjacentHTML('beforeend', '<button type="button" class="zreset">Reset zoom</button>');
  const zr = fig.querySelector('.zreset'); if (zr) zr.addEventListener('click', () => { fig._zoom = null; redraw(); });
  node.addEventListener('dblclick', () => { if (fig._zoom) { fig._zoom = null; redraw(); } });
  const pt = (ev) => { const r = node.getBoundingClientRect(); return [(ev.clientX - r.left) * (W / r.width), (ev.clientY - r.top) * (H / r.height)]; };
  let start = null;
  node.addEventListener('pointerdown', (ev) => { if (ev.target.closest('circle') || ev.button || ev.pointerType === 'touch') return; const p = pt(ev); if (p[0] < m.l || p[0] > W - m.r || p[1] < m.t || p[1] > H - m.b) return; start = p; node.setPointerCapture(ev.pointerId); });
  node.addEventListener('pointermove', (ev) => { if (!start) return; const p = pt(ev); zb.removeAttribute('hidden'); zb.setAttribute('x', Math.min(start[0], p[0])); zb.setAttribute('y', Math.min(start[1], p[1])); zb.setAttribute('width', Math.abs(p[0] - start[0])); zb.setAttribute('height', Math.abs(p[1] - start[1])); });
  node.addEventListener('pointerup', (ev) => {
    if (!start) return; const p = pt(ev), s = start; start = null; zb.setAttribute('hidden', '');
    if (Math.abs(p[0] - s[0]) < 10 || Math.abs(p[1] - s[1]) < 10) return;
    const xa = [x.invert(Math.min(s[0], p[0])), x.invert(Math.max(s[0], p[0]))];
    const ya = [y.invert(s[1]), y.invert(p[1])].sort((a, b) => a - b);
    fig._zoom = { x: xa, y: ya };
    redraw();
  });
}

/* ---------- 5. course length against her scoring ---------- */
let lsY = 'tp';
function renderLenScatter() {
  const fig = $('#fig-len'); if (!fig) return;
  const ids = new Set(cur.ev.map((e) => e.id));
  const rs = cur.rs.filter((r) => indiv(r) && r.y && r.tp != null).map((r) => ({ r, e: byId.get(r.id), L: d3.sum(r.y.split(',').map(Number)), sg: sgRound.get(r.id + '|' + r.rn) }));
  const pts = d3.groups(rs, (q) => q.e.course || q.r.course || '').filter(([c]) => c).map(([c, v]) => {
    const vs = v.filter((q) => q.sg != null);
    return { c, n: v.length, L: d3.mean(v, (q) => q.L), tp: d3.mean(v, (q) => q.r.tp), sg: vs.length ? d3.mean(vs, (q) => q.sg) : null, nf: vs.length, era: d3.greatest(d3.rollups(v, (q) => q.length, (q) => q.e.era), (a) => a[1])[0], yrs: d3.extent(v, (q) => q.e.d.slice(0, 4)) };
  });
  const anyF = pts.some((p) => p.sg != null);
  document.querySelectorAll('#ls-y [data-ly]').forEach((b) => { b.setAttribute('aria-pressed', b.dataset.ly === lsY); b.disabled = b.dataset.ly === 'sg' && !anyF; });
  if (lsY === 'sg' && !anyF) lsY = 'tp';
  const P = lsY === 'sg' ? pts.filter((p) => p.sg != null) : pts;
  if (!P.length) { fig._zoom = null; return emptyFig(fig, 'No rounds with the full yardage published in this filter.'); }
  const yv = (p) => (lsY === 'sg' ? p.sg : p.tp);
  scatter(fig, {
    pts: P, x: (p) => p.L, y: yv, r: (p) => p.n, color: (p) => col(p.era), label: (p) => p.c.replace(/ (Golf|Country) (Club|Course)\b.*$/i, '').replace(/ G\.?C\.?$/, ''),
    lowBetter: false, zero: true, zeroLab: lsY === 'tp' ? 'E' : '0',
    xLab: 'Course length as she played it, yards', yLab: lsY === 'sg' ? 'Strokes a round better than the field (higher is better)' : 'Average to par per round (under par is below the line)', aria: 'Course length against her scoring, one dot per course',
    tip: (p) => `<b>${esc(p.c)}</b><span>${fmtN(Math.round(p.L))} yards · ${p.n} round${p.n === 1 ? '' : 's'} · ${p.yrs[0]}${p.yrs[1] !== p.yrs[0] ? '–' + p.yrs[1] : ''}</span><br>${signed(p.tp)} to par a round${p.sg != null ? ` · ${signed(p.sg)} vs the field (${p.nf} rounds)` : ''}<br><span>Click to filter the page to this course</span>`,
    click: (p) => { F.tq = [{ k: 'course', v: p.c }]; $('#f-q').value = ''; tqApply(); },
    redraw: renderLenScatter,
  });
}

/* ---------- 9. each round's weather against her score ---------- */
let wxX = 't', wxY = 'tp';
function renderWxScatter() {
  const fig = $('#fig-wx'); if (!fig) return;
  const mi = unitGet() === 'mi';
  const conv = { t: (v) => (mi ? v * 9 / 5 + 32 : v), w: (v) => (mi ? v / 1.609 : v), g: (v) => (mi ? v / 1.609 : v), r: (v) => (mi ? v / 25.4 : v) };
  const lab = { t: `High temperature, ${mi ? '°F' : '°C'}`, w: `Peak wind, ${mi ? 'mph' : 'km/h'}`, g: `Peak gust, ${mi ? 'mph' : 'km/h'}`, r: `Rain that day, ${mi ? 'inches' : 'mm'}` };
  const step = { t: mi ? 10 : 5, w: mi ? 5 : 10, g: mi ? 10 : 15, r: mi ? 0.25 : 5 };
  const unit = { t: mi ? '°F' : '°C', w: mi ? 'mph' : 'km/h', g: mi ? 'mph' : 'km/h', r: mi ? 'in' : 'mm' };
  const rs = cur.rs.filter((r) => indiv(r) && r.tp != null).map((r) => { const w = wxOf(r.id); const d = w && w[r.rn - 1]; return d && d[wxX] != null ? { r, e: byId.get(r.id), d, xv: conv[wxX](d[wxX]), sg: sgRound.get(r.id + '|' + r.rn) } : null; }).filter(Boolean);
  const anyF = rs.some((p) => p.sg != null);
  if (wxY === 'sg' && !anyF) wxY = 'tp';
  document.querySelectorAll('#wx-y [data-wy]').forEach((b) => { b.setAttribute('aria-pressed', b.dataset.wy === wxY); b.disabled = b.dataset.wy === 'sg' && !anyF; });
  const P = wxY === 'sg' ? rs.filter((p) => p.sg != null) : rs;
  const sum = $('#wx-sum');
  if (!P.length) { fig._zoom = null; sum.textContent = ''; return emptyFig(fig, 'No rounds with stored weather in this filter.'); }
  const yv = (p) => (wxY === 'sg' ? p.sg : p.r.tp), good = (p) => (wxY === 'sg' ? p.sg > 0 : p.r.tp < 0);
  scatter(fig, {
    pts: P, x: (p) => p.xv, y: yv, color: (p) => (good(p) ? 'var(--under)' : yv(p) === 0 ? 'var(--muted)' : 'var(--sc-bogey)'), trend: true, lowBetter: false, zero: true, zeroLab: wxY === 'tp' ? 'E' : '0',
    fmtX: (t) => (wxX === 'r' && mi ? t.toFixed(2) : fmtN(t)),
    xLab: lab[wxX], yLab: wxY === 'sg' ? 'Strokes better than the field (higher is better)' : 'Her score to par (under par is below the line)', aria: 'Each round, the weather that day against her score',
    tip: (p) => `<b>${esc(p.e.ev)}</b><span>${esc(fD(pD(p.e.d)))} · round ${p.r.rn}</span><br>${p.r.sc} (${tp(p.r.tp)})${p.sg != null ? ` · ${signed(p.sg)} vs the field` : ''}<br><span>${Math.round(conv.t(p.d.t))}${unit.t} · wind ${Math.round(conv.w(p.d.w))} ${unit.w} · gusts ${Math.round(conv.g(p.d.g))} · rain ${wxX === 'r' || p.d.r ? conv.r(p.d.r).toFixed(mi ? 2 : 1) + ' ' + unit.r : 'none'}</span>`,
    click: (p) => focusEvent(p.e), redraw: renderWxScatter,
  });
  const b = fig._slope;
  sum.innerHTML = b == null ? `${P.length} rounds with weather.` : `${P.length} rounds. Trend: every ${step[wxX]} ${unit[wxX]} ${wxX === 't' ? 'warmer' : wxX === 'r' ? 'more rain' : 'more wind'}, her score moves <b>${signed(b * step[wxX] * (wxY === 'tp' ? -1 : 1))}</b> strokes ${wxY === 'tp' ? 'to par' : 'against the field'} (plus is better). A line through scattered rounds, not a rule.`;
}

/* ---------- 6. season recap ---------- */
function renderRecap(year) {
  const box = $('#season-recap'); if (!box) return;
  if (!year) { box.innerHTML = ''; return; }
  const evs = D.events.filter((e) => eraIn(e.era) && qMatch(e) && advEv(e) && e.d.slice(0, 4) === year);
  const evIds = new Set(evs.map((e) => e.id));
  const rs = evs.flatMap((e) => (roundsBy.get(e.id) || []).filter((r) => indiv(r) && r.tp != null && rdOk(r.id, r.rn)).map((r) => ({ r, e }))).sort((a, b) => a.e.d.localeCompare(b.e.d) || a.r.rn - b.r.rn);
  const cards = [];
  if (rs.length >= 6) {
    const h = Math.floor(rs.length / 2), a = d3.mean(rs.slice(0, h), (q) => q.r.tp), b = d3.mean(rs.slice(h), (q) => q.r.tp), d = a - b;
    cards.push({ ic: d > 0 ? '↘' : '↗', t: Math.abs(d) < 0.05 ? 'Level all season' : `${Math.abs(d).toFixed(2)} strokes a round ${d > 0 ? 'better' : 'worse'}`, s: `first half of the season (${signed(a)} to par a round) to the second half (${signed(b)})` });
  }
  const under = rs.filter((q) => q.r.tp < 0);
  if (under.length) cards.push({ ic: '●', t: `${under.length} round${under.length === 1 ? '' : 's'} under par`, s: `the first: ${tp(under[0].r.tp)} at the ${under[0].e.ev}, ${fD(pD(under[0].e.d))}`, e: under[0].e });
  const best = rs.slice().sort((a, b) => a.r.tp - b.r.tp || a.r.sc - b.r.sc)[0];
  if (best) cards.push({ ic: '★', t: `${best.r.sc} (${tp(best.r.tp)}), her best round`, s: `${best.e.ev}, round ${best.r.rn}`, e: best.e });
  const fr = ((D.field || {}).rounds || []).filter((r) => r.sg != null && evIds.has(r.id) && rdOk(r.id, r.rn));
  if (fr.length >= 3) {
    const v = d3.mean(fr, (r) => r.sg), bf = fr.slice().sort((a, b) => b.sg - a.sg)[0], be = byId.get(bf.id);
    cards.push({ ic: '⇅', t: `${signed(v)} strokes a round against the field`, s: `over ${fr.length} rounds; her best: ${signed(bf.sg, 1)} at the ${be.ev}, round ${bf.rn}`, e: be });
  }
  const earlier = new Set(D.events.filter((e) => e.d.slice(0, 4) < year).map((e) => e.course).filter(Boolean));
  const courses = [...new Set(evs.map((e) => e.course).filter(Boolean))];
  const place = (e) => (e.ctry === 'United States' || (!e.ctry && e.st) ? STATES[e.st] || e.st : e.ctry);
  const places = [...new Set(evs.map(place).filter(Boolean))];
  if (courses.length) { const nw = courses.filter((c) => !earlier.has(c)).length; cards.push({ ic: '⌖', t: `${courses.length} course${courses.length === 1 ? '' : 's'}${nw ? `, ${nw} new to her` : ''}`, s: places.length ? `in ${places.length === 1 ? places[0] : `${places.length} states and countries: ${places.slice(0, 5).join(', ')}${places.length > 5 ? '…' : ''}`}` : '' }); }
  const P = D.skill && D.skill.partners;
  if (P) {
    const m = new Map();
    P.rounds.filter((r) => evIds.has(r.eid) && rdOk(r.eid, r.rn)).forEach((r) => r.with.forEach((w) => { const f = m.get(w.name) || { n: 0, b: 0, w: 0 }; f.n++; if (w.score != null && r.her != null) { if (r.her < w.score) f.b++; else if (r.her > w.score) f.w++; } m.set(w.name, f); }));
    const top = [...m].sort((a, b) => b[1].n - a[1].n)[0];
    if (top && top[1].n >= 2) cards.push({ ic: '☺', t: `${top[1].n} rounds with ${top[0]}`, s: `her most frequent playing partner; she shot lower ${top[1].b} times, higher ${top[1].w}` });
  }
  box.innerHTML = cards.length ? `<h3 class="mt">${esc(year)} in a few moments</h3><div class="recap">${cards.map((c) => (c.e ? `<a href="#" class="rcard" data-focus="${esc(c.e.id)}">` : '<div class="rcard">') + `<span class="ic" aria-hidden="true">${c.ic}</span><b>${esc(c.t)}</b><span class="s">${esc(c.s)}</span>` + (c.e ? '</a>' : '</div>')).join('')}</div>` : '';
}

/* ---------- 11. click any column header of a results-style table to sort it ---------- */
const sortKey = (t) => {
  t = t.trim();
  if (/^[A-Z][a-z]{2} \d{1,2}, \d{4}$/.test(t)) return +new Date(t);
  const u = t.replace(/−/g, '-').replace(/^T(?=\d)/, '').replace(/,/g, '');
  if (/^E(\b|$)/.test(u)) return 0;
  const m_ = u.match(/^[-+]?[$€]?\d*\.?\d+/);
  return m_ ? parseFloat(m_[0].replace(/[$€]/g, '')) : t === '–' || t === '—' || !t ? null : t.toLowerCase();
};
document.addEventListener('click', (ev) => {
  const th = ev.target.closest && ev.target.closest('table.mini-t thead th'); if (!th) return;
  const table = th.closest('table');
  if (table.classList.contains('rec') || table.classList.contains('nosort') || table.querySelector('th.sort, th[data-k], th[data-c]')) return;
  const tb = table.tBodies[0]; if (!tb || tb.rows.length < 2) return;
  const rows = [...tb.rows]; if (rows.some((r) => r.cells.length !== th.parentNode.children.length)) return;
  const i = [...th.parentNode.children].indexOf(th);
  const dir = th.getAttribute('aria-sort') === 'ascending' ? -1 : 1;
  th.parentNode.querySelectorAll('th').forEach((x) => x.removeAttribute('aria-sort'));
  th.setAttribute('aria-sort', dir === 1 ? 'ascending' : 'descending');
  rows.sort((a, b) => {
    const x = sortKey(a.cells[i].textContent), y = sortKey(b.cells[i].textContent);
    if (x == null || y == null) return x == null && y == null ? 0 : x == null ? 1 : -1;   // blanks last either way
    if (typeof x === typeof y) return (x < y ? -1 : x > y ? 1 : 0) * dir;
    return typeof x === 'number' ? -1 : 1;
  });
  rows.forEach((r) => tb.appendChild(r));
});

function initDec() {
  const opt = (o, sel) => Object.entries(o).map(([k, v]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(v.label)}</option>`).join('');
  $('#mx-dim').innerHTML = opt(DIMS, 'par');
  $('#mx-dim').addEventListener('change', renderMixSplit);
  $('#wf-dim').innerHTML = `<optgroup label="Hole by hole">${opt(Object.fromEntries(Object.entries(WF_DIMS).filter(([, v]) => v.hole)))}</optgroup><optgroup label="Round by round">${opt(Object.fromEntries(Object.entries(WF_DIMS).filter(([, v]) => !v.hole)))}</optgroup>`;
  $('#wf-dim').addEventListener('change', (e) => { wfDim = e.target.value; renderWaterfall(); });
  $('#bh-out').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-bh]'); if (b) { bhMode = b.dataset.bh; renderBestHoles(); return; }
    const tr = ev.target.closest('tr[data-course]'); if (tr) { courseSel = tr.dataset.course; renderCourses(); jumpTo('courses'); }
  });
  $('#bh-out').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { const tr = ev.target.closest('tr[data-course]'); if (tr) tr.click(); } });
  $('#ls-y').addEventListener('click', (ev) => { const b = ev.target.closest('button[data-ly]'); if (b && !b.disabled) { lsY = b.dataset.ly; $('#fig-len')._zoom = null; renderLenScatter(); } });
  $('#wx-x').addEventListener('change', (e) => { wxX = e.target.value; $('#fig-wx')._zoom = null; renderWxScatter(); });
  $('#wx-y').addEventListener('click', (ev) => { const b = ev.target.closest('button[data-wy]'); if (b && !b.disabled) { wxY = b.dataset.wy; $('#fig-wx')._zoom = null; renderWxScatter(); } });
  document.addEventListener('cc-units', () => { renderWxScatter(); renderWxMix(); renderMixSplit(); });
  $('#f-link').addEventListener('click', async () => {
    const b = $('#f-link'), old = b.textContent;
    try { await navigator.clipboard.writeText(location.href); b.textContent = 'Link copied'; } catch (e) { b.textContent = 'Copy the address bar'; }
    setTimeout(() => { b.textContent = old; }, 1800);
  });
  const figs = { 'fig-wf': renderWaterfall, 'fig-len': renderLenScatter, 'fig-wx': renderWxScatter };
  let lastW = {};
  const ro = new ResizeObserver((ents) => ents.forEach((en) => { const w = Math.round(en.contentRect.width); if (w && w !== lastW[en.target.id]) { lastW[en.target.id] = w; figs[en.target.id](); } }));
  Object.keys(figs).forEach((id) => ro.observe(document.getElementById(id)));
}
function renderDec() { renderGrass(); renderArchitects(); renderMixSplit(); renderNextHole(); renderWaterfall(); renderBestHoles(); renderLenScatter(); renderWxScatter(); renderWxMix(); syncHash(); }

Object.assign(ES, {
  'Copy link': 'Copiar enlace', 'Link copied': 'Enlace copiado', 'Copy the address bar': 'Copia la barra de direcciones',
  'Where she gains and loses strokes on the field': 'Dónde gana y pierde golpes frente al campo', 'Group by': 'Agrupar por',
  'Type of hole': 'Tipo de hoyo', 'Her score on the hole': 'Su resultado en el hoyo', 'How hard the hole played': 'Dificultad del hoyo', 'Stretch of the round': 'Tramo de la vuelta',
  'Tour or level': 'Circuito o nivel', 'Season': 'Temporada', 'Hole by hole': 'Hoyo a hoyo', 'Round by round': 'Vuelta a vuelta', 'Her average against the field': 'Su media frente al campo',
  'Eagles': 'Eagles', 'Birdies': 'Birdies', 'Pars': 'Pares', 'Bogeys': 'Bogeys', 'Doubles or worse': 'Dobles o peor',
  'Easy holes (field under par)': 'Hoyos fáciles (el campo bajo par)', 'Middle holes': 'Hoyos intermedios', 'Hard holes (field +0.25 or worse)': 'Hoyos difíciles (el campo +0,25 o peor)',
  'What kind of holes she birdies, pars and bogeys': 'En qué hoyos hace birdie, par y bogey', 'Split holes by': 'Dividir los hoyos por', 'All holes': 'Todos los hoyos',
  'Eagle or better': 'Eagle o mejor', 'Birdie': 'Birdie', 'Par': 'Par', 'Bogey': 'Bogey', 'Double bogey or worse': 'Doble bogey o peor',
  'What happens next': 'Qué pasa después', 'After a birdie or better': 'Tras un birdie o mejor', 'After a par': 'Tras un par', 'After a bogey': 'Tras un bogey', 'After a double or worse': 'Tras un doble o peor', 'After two bogeys or worse in a row': 'Tras dos bogeys o peor seguidos', 'Every hole': 'Todos los hoyos',
  'Best and worst holes': 'Mejores y peores hoyos', 'Best holes': 'Mejores hoyos', 'Worst holes': 'Peores hoyos', 'Her average to par': 'Su media al par', 'Against the field': 'Frente al campo',
  'Course': 'Campo', 'Hole': 'Hoyo', 'Yards': 'Yardas', 'Plays': 'Veces', 'Her average': 'Su media', 'Field': 'Campo (media)', 'Vs field': 'Vs campo', 'Birdie %': '% birdie',
  'Course length vs her scoring': 'Longitud del campo y su resultado', 'To par': 'Al par', 'Reset zoom': 'Quitar zoom',
  'Weather against her score': 'Meteorología y su resultado', 'Across the bottom': 'En el eje horizontal', 'High temperature': 'Temperatura máxima', 'Peak wind': 'Viento máximo', 'Peak gust': 'Racha máxima', 'Rain': 'Lluvia',
  'Month': 'Mes', 'When': 'Cuándo', 'By course architect': 'Por arquitecto del campo', 'Architect': 'Arquitecto', 'Designed by': 'Diseñado por', 'regional guess': 'estimación regional', 'Show the courses': 'Ver los campos', 'Green grass': 'Hierba de los greens', 'Fairway grass': 'Hierba de las calles', 'By grass': 'Por tipo de hierba', 'Greens': 'Greens', 'Fairways': 'Calles', 'Grass': 'Hierba', 'Rounds': 'Vueltas', 'Courses': 'Campos', 'To par a round': 'Al par por vuelta', 'Vs field a round': 'Vs campo por vuelta', 'Looked up': 'Verificado', 'confirmed': 'confirmado', 'likely': 'probable', 'listed in a course directory': 'según un directorio de campos', 'source': 'fuente', 'Front or back nine': 'Primeros o segundos nueve', 'Front nine': 'Primeros nueve', 'Back nine': 'Segundos nueve', 'How hard the hole played (field)': 'Dificultad del hoyo (campo)', 'No field scores': 'Sin datos del campo',
  'Against the field per hole': 'Frente al campo por hoyo', 'Holes played': 'Hoyos jugados',
  'Longest par-or-better run': 'Racha más larga de par o mejor', 'Most birdies or better in a row': 'Más birdies o mejor seguidos', 'Bogey-free nines': 'Nueves sin bogey', 'Best month': 'Mejor mes',
});


/* ---------- weather bands, shared by the weather bars and the hole splits; they follow the km/mi switch ---------- */
const WXB = {
  temp: (w) => { if (!w || w.t == null) return null; if (unitGet() === 'mi') { const f = w.t * 9 / 5 + 32; return f < 55 ? 'Under 55°F' : f < 70 ? '55–69°F' : f < 85 ? '70–84°F' : '85°F+'; } return w.t < 13 ? 'Under 13°C' : w.t < 21 ? '13–20°C' : w.t < 29 ? '21–28°C' : '29°C+'; },
  wind: (w) => { if (!w || w.w == null) return null; if (unitGet() === 'mi') { const m = w.w / 1.609; return m < 8 ? 'Calm (under 8 mph)' : m < 15 ? 'Breezy (8–14 mph)' : 'Windy (15+ mph)'; } return w.w < 13 ? 'Calm (under 13 km/h)' : w.w < 24 ? 'Breezy (13–23 km/h)' : 'Windy (24+ km/h)'; },
  rain: (w) => (!w || w.r == null ? null : w.r >= 1 ? 'Rain that day' : 'Dry'),
};
const WXB_ORDER = {
  temp: () => (unitGet() === 'mi' ? ['Under 55°F', '55–69°F', '70–84°F', '85°F+'] : ['Under 13°C', '13–20°C', '21–28°C', '29°C+']),
  wind: () => (unitGet() === 'mi' ? ['Calm (under 8 mph)', 'Breezy (8–14 mph)', 'Windy (15+ mph)'] : ['Calm (under 13 km/h)', 'Breezy (13–23 km/h)', 'Windy (24+ km/h)']),
  rain: () => ['Dry', 'Rain that day'],
};
Object.assign(DIMS, {
  temp: { label: 'Temperature (daily high)', f: (h) => WXB.temp(h.wx) || 'No weather stored', get order() { return [...WXB_ORDER.temp(), 'No weather stored']; }, wx: true },
  wind: { label: 'Wind (daily peak)', f: (h) => WXB.wind(h.wx) || 'No weather stored', get order() { return [...WXB_ORDER.wind(), 'No weather stored']; }, wx: true },
  rain: { label: 'Rain', f: (h) => WXB.rain(h.wx) || 'No weather stored', get order() { return [...WXB_ORDER.rain(), 'No weather stored']; }, wx: true },
});

/* ---------- her score mix by temperature, wind and rain ---------- */
function renderWxMix() {
  const box = $('#wxm-out'); if (!box) return;
  const ids = new Set(cur.ev.map((e) => e.id));
  const hs = curHoles().filter((h) => h.wx);
  if (hs.length < 18) { box.innerHTML = '<div class="empty">No hole-by-hole cards with stored weather in this filter.</div>'; return; }
  const base = mixOf(hs.map((h) => h.d));
  const right = (v) => { const a = d3.mean(v, (h) => h.d); return `<b class="${a < 0 ? 'u' : ''}">${signed(a)}</b> · ${fmtN(v.length)}`; };
  const column = (title, k) => {
    const g = d3.groups(hs, (h) => WXB[k](h.wx)).filter(([b, v]) => b && v.length >= 9);
    const ord = WXB_ORDER[k](); g.sort((a, b) => ord.indexOf(a[0]) - ord.indexOf(b[0]));
    return `<div class="wxcol"><h3>${title}</h3>${g.map(([b, v]) => stackRow(b, v.map((h) => h.d), base, right(v))).join('') || '<div class="empty">Too few holes.</div>'}</div>`;
  };
  box.innerHTML = mixLegend() + `<div class="wxmix">${column("By temperature", "temp")}${column("By wind", "wind")}${column("By rain", "rain")}</div>
    <p class="hint">Every hole she played with weather stored (${fmtN(hs.length)} holes), split by the day's conditions near the course: high temperature, peak wind and whether it rained (1 mm or more). Each bar is her score mix; the notches above and below mark her mix over all of them. Hover or tap a row for the full breakdown. On the right: average to par per hole, then the number of holes. Groups under 9 holes are left out.</p>`;
}

/* ---------- course map: real hole shapes, her scoring on every hole, and a zoom on one hole ---------- */
let cmHole = null, cmRound = '', cmColor = 'avg', cmPart = '';
let cmRCmap = null;
let cmMiss = 'not played';   // what an unscored hole says: 'no hole data' when she played the course but only totals exist
const cmRC = (h) => { if (!cmRCmap) cmRCmap = new Map(D.rounds.filter((r) => r.course).map((r) => [r.id + '|' + r.rn, r.course])); return cmRCmap.get(h.id + '|' + h.rn) || h.e.course; };
const CM_FEAT = { water: ['#7fb8e0', 0.75], fairway: ['#8fcf8a', 0.7], tee: ['#8fcf8a', 0.9], green: ['#3f9f4f', 0.95], bunker: ['#e8d9a8', 1] };
const CM_ORDER = ['water', 'fairway', 'tee', 'bunker', 'green'];
const cmCache = new Map();
function cmGeo(course) {
  if (cmCache.has(course)) return cmCache.get(course);
  const m = (D.maps || {})[course]; let g = null;
  if (m) {
    const pts = (s) => { const a = String(s).trim().split(/\s+/).map(Number), o = []; for (let i = 0; i + 1 < a.length; i += 2) o.push([a[i], a[i + 1]]); return o; };
    const feats = (m.F || []).map(([kind, near, p]) => ({ kind, near: String(near || '').split('|').map(Number), pts: pts(p) }));
    g = { holes: new Map(), feats, fit: m.fit, note: m.note, src: m.src || 'osm' };
    Object.entries(m.H).forEach(([n, p]) => { const path = pts(p); g.holes.set(+n, { path, T: path[0], G: path[path.length - 1], feats: feats.filter((f) => f.near.includes(+n)) }); });
  }
  cmCache.set(course, g); return g;
}
const cmPathLen = (q) => d3.sum(q.path.slice(1), (p, i) => Math.hypot(p[0] - q.path[i][0], p[1] - q.path[i][1]));
function cmAlong(q, yds) {   // the point `yds` back from the green along the hole's line
  const p = q.path; let left = yds;
  for (let i = p.length - 1; i > 0; i--) { const a = p[i], b = p[i - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left <= L || i === 1) { const t = L ? Math.min(1, left / L) : 0; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; } left -= L; }
  return p[0];
}
const cmRot = (q) => { const ux = q.G[0] - q.T[0], uy = q.G[1] - q.T[1], L = Math.hypot(ux, uy) || 1, u = [ux / L, uy / L];
  return (pt) => { const vx = pt[0] - q.T[0], vy = pt[1] - q.T[1]; return [vx * u[1] - vy * u[0], vx * u[0] + vy * u[1]]; }; };
// her scoring as a fill: red under par, grey around par, dark over (the page's score colors)
function cmFill(v) {
  if (v == null) return 'var(--line)';
  if (v < -0.04) return `color-mix(in srgb, var(--sc-birdie) ${Math.round(35 + 65 * Math.min(1, -v / 0.4))}%, var(--sc-par))`;
  if (v > 0.12) return `color-mix(in srgb, var(--sc-dbl) ${Math.round(25 + 75 * Math.min(1, (v - 0.12) / 0.7))}%, var(--sc-par))`;
  return 'var(--sc-par)';
}
function cmStats(H) {
  const fv = H.filter((h) => fOf(h) != null);
  return { n: H.length, avg: d3.mean(H, (h) => h.d), fa: fv.length ? d3.mean(fv, fOf) : null, vf: fv.length ? d3.mean(fv, (h) => fOf(h) - h.d) : null, nf: fv.length,
    yd: Math.round(d3.median(H.map((h) => h.yd).filter(Boolean))) || null, par: d3.mode(H, (h) => h.par) };
}
const cmVal = (s) => (!s ? null : cmColor === 'vf' ? (s.vf == null ? null : -s.vf) : s.avg);

function renderCourseMap() {
  const box = $('#cmap-out'); if (!box) return;
  const ids = new Set(cur.ev.map((e) => e.id));
  let all = courseSel ? curHoles().filter((h) => h.e.course === courseSel) : [];
  // an event played over two courses ("A / B"): each round says which; map one course at a time
  const parts = courseSel && courseSel.includes(' / ') ? [...new Set(all.map(cmRC))].filter((c) => c !== courseSel) : [];
  if (parts.length && !parts.includes(cmPart)) cmPart = parts.find((c) => (D.maps || {})[c]) || parts[0];
  const course = parts.length ? cmPart : courseSel;
  if (parts.length) all = all.filter((h) => cmRC(h) === course);
  const rounds = d3.groups(all, (h) => h.id + '|' + h.rn).map(([k, v]) => ({ k, e: v[0].e, rn: v[0].rn, tp: d3.sum(v, (h) => h.d) })).sort((a, b) => b.e.d.localeCompare(a.e.d) || b.rn - a.rn);
  if (!rounds.some((r) => r.k === cmRound)) cmRound = '';
  const H = cmRound ? all.filter((h) => h.id + '|' + h.rn === cmRound) : all;
  const evHere = new Set(cur.ev.filter((e) => e.course === courseSel).map((e) => e.id));
  const roundsHere = D.rounds.filter((r) => evHere.has(r.id) && rdOk(r.id, r.rn) && (!parts.length || (r.course || courseSel) === course)).length;
  cmMiss = holeFiltered() ? 'not in this filter' : !all.length && roundsHere ? 'no hole data' : 'not played';
  const noHoleNote = !all.length && roundsHere && !holeFiltered() ? `She played ${roundsHere} round${roundsHere === 1 ? '' : 's'} here, but only round totals are available, so the holes aren't coloured. ` : '';
  const geo = cmGeo(course);
  const byHole = d3.group(H, (h) => h.hole);
  const S = new Map([...byHole].map(([n, v]) => [n, cmStats(v)]));
  const holes = geo ? [...new Set([...geo.holes.keys(), ...byHole.keys()])].sort((a, b) => a - b) : [...byHole.keys()].sort((a, b) => a - b);
  if (cmHole != null && !holes.includes(cmHole)) cmHole = null;
  if (!H.length && !geo) { box.innerHTML = `<div class="empty">${noHoleNote ? esc(noHoleNote) + 'There is no hole map for this course yet either.' : `No hole-by-hole scorecards at ${esc(course || 'this course')} in this filter, and no hole map yet.`}</div>`; return; }
  const anyF = [...S.values()].some((s) => s.vf != null);
  if (!anyF) cmColor = 'avg';
  const ctl = `<div class="scbar sp cmctl">${parts.length > 1 ? `<span class="chips" role="group" aria-label="Course">${parts.map((c) => `<button type="button" class="chip" data-cmp="${esc(c)}" aria-pressed="${c === course}">${esc(c)}</button>`).join('')}</span>` : ''}
      <label>Round <select id="cm-round"><option value="">Every round (${rounds.length})</option>${rounds.map((r) => `<option value="${esc(r.k)}"${r.k === cmRound ? ' selected' : ''}>${esc(fD(pD(r.e.d)))} · R${r.rn} · ${tp(r.tp)}</option>`).join('')}</select></label>
      <span class="chips" role="group" aria-label="Color holes by"><button type="button" class="chip" data-cmc="avg" aria-pressed="${cmColor === 'avg'}">Her average</button><button type="button" class="chip" data-cmc="vf" aria-pressed="${cmColor === 'vf'}"${anyF ? '' : ' disabled title="Needs rounds with every player\'s hole scores stored"'}>Against the field</button></span>
      <span class="legend cmleg"><span><i style="background:${cmFill(-0.4)}"></i>Under par</span><span><i style="background:${cmFill(0)}"></i>Around par</span><span><i style="background:${cmFill(0.8)}"></i>Over par</span>${cmColor === 'vf' ? '<span class="sub">(against the field)</span>' : ''}</span></div>`;
  const src = geo ? `${geo.src === 'bluegolf' ? 'Tee and green positions: BlueGolf' : geo.src === 'golfpass' ? 'Hole lines and greens: GolfPass (GolfNow GPS)' : geo.src === 'golfcore' ? 'Tee and green positions: GolfCore' : 'Hole shapes: OpenStreetMap contributors (ODbL)'}${geo.fit ? `, checked against her scorecards (${esc(geo.fit.replace(' yards', ' holes follow her card yardages').replace(' pars match', ' holes match her card pars').replace(' holes match a layout that fits her card', ' holes match a layout that fits her card').replace(' pars', ' par 3s line up'))})` : ', not checked against a scorecard (only round totals exist here)'}${geo.note && geo.src === 'osm' ? '; ' + esc(geo.note) : ''}.` : 'No hole map for this course yet, so holes are drawn straight at the card length.';
  box.innerHTML = ctl + (geo ? '<div class="cmroute fig" id="cm-route"></div>' : '') + '<div class="cmzoom" id="cm-zoom"></div><div class="cmtiles" id="cm-tiles"></div>' +
    `<p class="hint">${noHoleNote}${geo ? 'The whole layout, then every hole turned so the tee is at the bottom and the green at the top, all at one scale. ' : ''}Each hole is colored by her ${cmColor === 'vf' ? 'scoring against the field on it' : 'average to par on it'}${cmRound ? ' in that round' : ''}; rings mark 100, 150 and 200 yards from the green. Click a hole to zoom in. ${src}</p>`;
  if (geo) cmRoute(geo, S);
  cmTiles(geo, holes, S, byHole);
  cmZoom(geo, course, byHole, S, holes);
  box.querySelector('#cm-round').addEventListener('change', (e) => { cmRound = e.target.value; renderCourseMap(); });
  box.querySelectorAll('[data-cmc]').forEach((b) => b.addEventListener('click', () => { cmColor = b.dataset.cmc; renderCourseMap(); }));
  box.querySelectorAll('[data-cmp]').forEach((b) => b.addEventListener('click', () => { cmPart = b.dataset.cmp; cmHole = null; cmRound = ''; renderCourseMap(); }));
}

function cmRoute(geo, S) {
  const fig = $('#cm-route');
  const all0 = [...geo.holes.values()].flatMap((q) => q.path);
  const ex = d3.extent(all0, (q) => q[0]), ey = d3.extent(all0, (q) => q[1]);
  const turn = (ey[1] - ey[0]) > 1.5 * (ex[1] - ex[0]);           // a long, thin layout reads better on its side (north to the right)
  const T = turn ? (q) => [q[1], -q[0]] : (q) => q;
  const all = all0.map(T);
  const W = Math.min(fig.clientWidth || 700, 760), x0 = d3.extent(all, (q) => q[0]), y0 = d3.extent(all, (q) => q[1]);
  x0[0] -= 30; x0[1] += 30; y0[0] -= 30; y0[1] += 30;
  const maxH = W < 560 ? 380 : 460;
  const s = Math.min(W / (x0[1] - x0[0]), maxH / (y0[1] - y0[0])), Wd = (x0[1] - x0[0]) * s, Hh = (y0[1] - y0[0]) * s;
  const X = (q) => ((T(q)[0] - x0[0]) * s).toFixed(1), Y = (q) => ((y0[1] - T(q)[1]) * s).toFixed(1), line = (P) => 'M' + P.map((q) => X(q) + ',' + Y(q)).join('L');
  let svg = `<svg viewBox="0 0 ${Wd.toFixed(0)} ${Hh.toFixed(0)}" width="${Wd.toFixed(0)}" height="${Hh.toFixed(0)}" role="img" aria-label="Course layout, each hole colored by her scoring">`;
  svg += turn ? `<g class="north" transform="translate(14,14)"><path d="M0,0 L16,0 M11,-4 L16,0 L11,4"/><text x="20" y="4">N</text></g>` : `<g class="north" transform="translate(14,22)"><path d="M0,0 L0,-14 M-4,-9 L0,-14 L4,-9"/><text x="6" y="-4">N</text></g>`;
  CM_ORDER.forEach((k) => geo.feats.filter((f) => f.kind === k).forEach((f) => { svg += `<path d="${line(f.pts)}Z" fill="${CM_FEAT[k][0]}" fill-opacity="${CM_FEAT[k][1]}"/>`; }));
  [...geo.holes.entries()].sort((a, b) => a[0] - b[0]).forEach(([n, q]) => {
    const st = S.get(n), c = cmFill(cmVal(st)), sel = cmHole === n;
    svg += `<g class="cmh${sel ? ' sel' : ''}" data-h="${n}" tabindex="0" role="button" aria-label="Hole ${n}"><path d="${line(q.path)}" class="hit"/><path d="${line(q.path)}" class="ln" style="stroke:${c}"/>
      <circle cx="${X(q.G)}" cy="${Y(q.G)}" r="${sel ? 5 : 3.5}" style="fill:${c}" class="gd"/><circle cx="${X(q.T)}" cy="${Y(q.T)}" r="9" style="fill:${c}" class="td"/><text x="${X(q.T)}" y="${(+Y(q.T) + 3.5).toFixed(1)}" class="tn">${n}</text></g>`;
  });
  fig.innerHTML = svg + '</svg>';
  fig.querySelectorAll('.cmh').forEach((g) => {
    const n = +g.dataset.h, st = S.get(n);
    const tip = () => `<b>Hole ${n}</b>${st ? `<span>par ${st.par}${st.yd ? ' · ' + st.yd + ' yds' : ''}</span><br>${st.n} play${st.n === 1 ? '' : 's'}, ${signed(st.avg)} average${st.vf != null ? ` · ${signed(st.vf)} vs the field` : ''}` : '<br>' + (cmMiss === 'no hole data' ? 'No hole-by-hole scores' : 'Not played in this filter')}`;
    g.addEventListener('pointermove', (ev) => tipShow(fig, ev, tip()));
    g.addEventListener('pointerleave', () => tipHide(fig));
    const go = () => { cmHole = cmHole === n ? null : n; renderCourseMap(); if (cmHole) requestAnimationFrame(() => $('#cm-zoom').scrollIntoView({ behavior: 'smooth', block: 'nearest' })); };
    g.addEventListener('click', go); g.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(); } });
  });
}

function cmTiles(geo, holes, S, byHole) {
  const box = $('#cm-tiles');
  const w = 110, h = 200;
  let sc = null;
  if (geo) {
    const L = [], Wd = [];
    holes.forEach((n) => { const q = geo.holes.get(n); if (!q) return; const r = cmRot(q); L.push(r(q.G)[1] + 22); q.path.forEach((pt) => Wd.push(Math.abs(r(pt)[0]) + 22)); });
    if (L.length) sc = Math.min((h - 14) / d3.max(L), (w / 2 - 2) / d3.max(Wd));
  }
  const maxLen = Math.max(250, d3.max(holes, (n) => (S.get(n) || {}).yd) || 450);
  box.innerHTML = holes.map((n, gi) => {
    const st = S.get(n), v = cmVal(st), c = cmFill(v), q = geo && geo.holes.get(n);
    let body = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Hole ${n}">`;
    if (q && sc) {
      const r = cmRot(q), cx = w / 2, yT = h - 10, P = (pt) => { const v2 = r(pt); return [(cx + v2[0] * sc).toFixed(1), (yT - v2[1] * sc).toFixed(1)]; };
      const line = (pts) => 'M' + pts.map((pt) => P(pt).join(',')).join('L');
      body += `<defs><clipPath id="cmc${gi}"><rect width="${w}" height="${h}"/></clipPath></defs><g clip-path="url(#cmc${gi})">`;
      CM_ORDER.forEach((k) => q.feats.filter((f) => f.kind === k).forEach((f) => { body += `<path d="${line(f.pts)}Z" fill="${CM_FEAT[k][0]}" fill-opacity="${CM_FEAT[k][1]}"/>`; }));
      const Gp = P(q.G), total = cmPathLen(q);
      [100, 150, 200].forEach((d) => { if (d < total - 30) { const pt = P(cmAlong(q, d)); body += `<circle cx="${Gp[0]}" cy="${Gp[1]}" r="${(d * sc).toFixed(1)}" class="ring"/><text x="${Math.min(w - 10, +pt[0] + 13)}" y="${+pt[1] + 3}" class="rl">${d}</text>`; } });
      body += `<path d="${line(q.path)}" class="cl" style="stroke:${c}"/>`;
      if (!q.feats.some((f) => f.kind === 'green')) body += `<circle cx="${Gp[0]}" cy="${Gp[1]}" r="${Math.max(4, 14 * sc).toFixed(1)}" fill="${CM_FEAT.green[0]}"/>`;
      body += `<line x1="${Gp[0]}" x2="${Gp[0]}" y1="${Gp[1]}" y2="${+Gp[1] - 11}" class="pole"/><path d="M${Gp[0]},${+Gp[1] - 11} l6,2.2 l-6,2.2 z" class="flag"/></g>`;
    } else {
      const len = (st && st.yd) || ((st && st.par) === 3 ? 160 : (st && st.par) === 5 ? 500 : 380), ys = (h - 30) / maxLen, yG = 16, yTee = Math.min(h - 6, yG + len * ys), cx = w / 2;
      body += `<path d="M${cx},${yTee}L${cx},${yG}" class="fw" style="stroke-width:${(st && st.par) === 3 ? 12 : 22}"/>`;
      [100, 150, 200].forEach((d) => { if (yG + d * ys < yTee - 10) body += `<line x1="8" x2="${w - 8}" y1="${yG + d * ys}" y2="${yG + d * ys}" class="ring"/><text x="${w - 4}" y="${yG + d * ys - 2}" class="rl" text-anchor="end">${d}</text>`; });
      body += `<path d="M${cx},${yTee}L${cx},${yG}" class="cl" style="stroke:${c}"/><circle cx="${cx}" cy="${yG}" r="8" fill="${CM_FEAT.green[0]}"/><line x1="${cx}" x2="${cx}" y1="${yG}" y2="${yG - 11}" class="pole"/><path d="M${cx},${yG - 11} l6,2.2 l-6,2.2 z" class="flag"/>`;
    }
    body += '</svg>';
    return `<button type="button" class="cmt${cmHole === n ? ' sel' : ''}" data-h="${n}" aria-label="Hole ${n}: ${st ? signed(st.avg) + ' average over ' + st.n + ' plays' : cmMiss === 'no hole data' ? 'no hole-by-hole scores' : 'not played in this filter'}">
      <span class="mh"><b>#${n}</b>${st ? `<span>Par ${st.par}${st.yd ? ' · ' + st.yd + 'y' : ''}</span>` : ''}</span>${body}
      <span class="mf">${st ? `<b class="${v != null && v < 0 ? 'u' : ''}">${cmColor === 'vf' ? (st.vf != null ? signed(st.vf) + ' vs field' : 'no field') : signed(st.avg)}</b><span>${st.n}×</span>` : `<span>${cmMiss}</span>`}</span></button>`;
  }).join('');
  box.querySelectorAll('.cmt').forEach((b) => b.addEventListener('click', () => { const n = +b.dataset.h; cmHole = cmHole === n ? null : n; renderCourseMap(); if (cmHole) requestAnimationFrame(() => $('#cm-zoom').scrollIntoView({ behavior: 'smooth', block: 'nearest' })); }));
}

function cmZoom(geo, course, byHole, S, holes) {
  const box = $('#cm-zoom');
  if (cmHole == null) { box.innerHTML = ''; box.hidden = true; return; }
  box.hidden = false;
  const n = cmHole, H = (byHole.get(n) || []).slice().sort((a, b) => b.e.d.localeCompare(a.e.d) || b.rn - a.rn), st = S.get(n);
  const real = geo && geo.holes.get(n);
  const len = (st && st.yd) || (real ? Math.round(cmPathLen(real)) : 380);
  const q = real || { path: [[0, 0], [0, len]], T: [0, 0], G: [0, len], feats: [] };
  const head = `<div class="cmzh"><h3>${esc(course)} · Hole ${n}${st ? ' · Par ' + st.par : ''}${st && st.yd ? ' · ' + st.yd + ' yds' : ''}</h3>
    <span class="cmnav"><button type="button" class="chip" data-cmz="-1">‹ Prev</button><button type="button" class="chip" data-cmz="1">Next ›</button><button type="button" class="chip" data-cmz="0">Close</button></span></div>`;
  // drawing: tee at the bottom, green at the top, rings every 50 yards from the flag
  const r = cmRot(q), pathR = q.path.map(r), Gr = r(q.G);
  const feats = q.feats.map((f) => ({ ...f, r: f.pts.map(r) }));
  const xs = pathR.map((v) => v[0]).concat(-45, 45), ys = pathR.map((v) => v[1]).concat(-15, Gr[1] + 35);
  const W = Math.min(box.clientWidth || 640, 900), narrow = W < 620, pw = narrow ? W : Math.round(W * 0.5), ph = narrow ? 440 : 540;
  const sc = Math.min((pw - 20) / (d3.max(xs) - d3.min(xs) + 60), (ph - 30) / (d3.max(ys) - d3.min(ys)));
  const cx = pw / 2 - ((d3.max(xs) + d3.min(xs)) / 2) * sc, yT = ph - 15 - (0 - d3.min(ys)) * sc;
  const P = (v) => [(cx + v[0] * sc).toFixed(1), (yT - v[1] * sc).toFixed(1)], line = (pts) => 'M' + pts.map((v) => P(v).join(',')).join('L');
  const c = cmFill(cmVal(st));
  let svg = `<svg viewBox="0 0 ${pw} ${ph}" class="cmzsvg" role="img" aria-label="Hole ${n} drawn to scale"><defs><clipPath id="cmzc"><rect width="${pw}" height="${ph}"/></clipPath></defs><g clip-path="url(#cmzc)">`;
  CM_ORDER.forEach((k) => feats.filter((f) => f.kind === k).forEach((f) => { svg += `<path d="${line(f.r)}Z" fill="${CM_FEAT[k][0]}" fill-opacity="${CM_FEAT[k][1]}"/>`; }));
  const Gp = P(Gr);
  if (!feats.some((f) => f.kind === 'fairway') && (!st || st.par !== 3)) svg += `<path d="${line(pathR)}" class="fw" style="stroke-width:${(32 * sc).toFixed(1)}"/>`;
  if (!feats.some((f) => f.kind === 'green')) svg += `<circle cx="${Gp[0]}" cy="${Gp[1]}" r="${(14 * sc).toFixed(1)}" fill="${CM_FEAT.green[0]}"/>`;
  const total = real ? cmPathLen(q) : len;
  for (let d = 50; d < total - 25; d += 50) { const pt = P(r(cmAlong(q, d))); svg += `<circle cx="${Gp[0]}" cy="${Gp[1]}" r="${(d * sc).toFixed(1)}" class="ring"/><text x="${+pt[0] + 14}" y="${+pt[1] + 4}" class="rl big">${d} yds</text>`; }
  svg += `<path d="${line(pathR)}" class="cl" style="stroke:${c}"/>`;
  svg += `<line x1="${Gp[0]}" x2="${Gp[0]}" y1="${Gp[1]}" y2="${+Gp[1] - 18}" class="pole"/><path d="M${Gp[0]},${+Gp[1] - 18} l9,3.2 l-9,3.2 z" class="flag"/>`;
  const Tp = P([0, 0]); svg += `<rect x="${+Tp[0] - 7}" y="${+Tp[1] - 3}" width="14" height="6" rx="1.5" class="teebox"/></g></svg>`;
  // side panel
  let side = '';
  if (!H.length) side = `<div class="empty">${cmMiss === 'no hole data' ? 'She played this course, but only her round totals are available, so there are no scores for this hole.' : 'No plays of this hole in this filter.'}</div>`;
  else {
    const stat = (k, v, s) => `<div><span class="k">${k}</span><b>${v}</b>${s ? `<span class="s">${s}</span>` : ''}</div>`;
    side += `<div class="ministats cmstats">${stat('Plays', st.n)}${stat('Average to par', `<span class="${st.avg < 0 ? 'u' : ''}">${signed(st.avg)}</span>`, `${(st.par + st.avg).toFixed(2)} strokes`)}${st.vf != null ? stat('Against the field', `<span class="${st.vf > 0 ? 'u' : ''}">${signed(st.vf)}</span>`, `field ${signed(st.fa)} over ${st.nf} play${st.nf === 1 ? '' : 's'}`) : ''}${stat('Birdie or better', pc(H.filter((h) => h.d < 0).length / H.length))}</div>`;
    side += stackRow('', H.map((h) => h.d), null, '', 'bare') + `<div class="cmcounts">${SCORE_CATS.map((k) => { const c2 = H.filter((h) => k.f(h.d)).length; return c2 ? `<span><i style="background:${k.c}"></i>${k.k} <b>${c2}</b></span>` : ''; }).join('')}</div>`;
    const yrs = d3.groups(H, (h) => h.e.d.slice(0, 4)).sort((a, b) => a[0].localeCompare(b[0]));
    if (yrs.length > 1) side += `<div class="cmstrip"><span class="k">By year</span><div>${yrs.map(([y, v]) => { const a = d3.mean(v, (h) => h.d); return `<span style="border-bottom-color:${cmFill(a)}" title="${v.length} plays, ${signed(a)} average"><b>${y}</b>${signed(a, 1)} · ${v.length}×</span>`; }).join('')}</div></div>`;
    const rnd = d3.groups(H, (h) => h.rn).sort((a, b) => a[0] - b[0]);
    if (rnd.length > 1) side += `<div class="cmstrip"><span class="k">By round of the event</span><div>${rnd.map(([k, v]) => { const a = d3.mean(v, (h) => h.d); return `<span style="border-bottom-color:${cmFill(a)}" title="${v.length} plays, ${signed(a)} average"><b>R${k}</b>${signed(a, 1)} · ${v.length}×</span>`; }).join('')}</div></div>`;
    side += `<div class="scroll cmplays"><table class="mini-t"><thead><tr><th>Date</th><th>Event</th><th class="n">Rd</th><th class="n">Score</th><th class="n">Field</th></tr></thead><tbody>${H.map((h) => { const f = fOf(h); const sc_ = SCORE_CATS.find((k) => k.f(h.d)); return `<tr data-cme="${esc(h.id)}" tabindex="0" title="Open the scorecard"><td>${esc(fD(pD(h.e.d)))}</td><td>${esc(h.e.ev)}</td><td class="n">${h.rn}</td><td class="n"><i class="cmdot" style="background:${sc_.c}"></i><b>${h.par + h.d}</b> <span class="sub">${tp(h.d)}</span></td><td class="n">${f != null ? signed(f) : '–'}</td></tr>`; }).join('')}</tbody></table></div>`;
  }
  const longer = real && geo.src === 'osm' && st && st.yd && total > st.yd * 1.08 ? ` The map's line starts at the back tee (${Math.round(total)} yds); she played it at ${st.yd}.` : '';
  side += `<p class="hint">${real ? (geo.src === 'golfpass' ? 'Drawn from the real hole line and green, with bunkers and water marked where they sit (their full shapes aren\'t mapped yet), turned so the tee is at the bottom.' : geo.src !== 'osm' ? 'Drawn from the real tee, dogleg and green positions (no fairway or bunker shapes for this course yet), turned so the tee is at the bottom.' : 'Drawn from the real hole: fairways, greens, bunkers, tees and water, turned so the tee is at the bottom.') + ' Rings every 50 yards from the flag, measured along the hole.' + longer : 'No map of this hole yet, so it is drawn straight at the card length, with rings every 50 yards from the flag.'} Where her shots finished will show here once shot data is added. Click a play to open its scorecard.</p>`;
  box.innerHTML = head + `<div class="cmzb"><div class="fig cmzfig">${svg}</div><div class="cmside">${side}</div></div>`;
  box.querySelectorAll('[data-cmz]').forEach((b) => b.addEventListener('click', () => {
    const d = +b.dataset.cmz; if (!d) cmHole = null; else { const i = holes.indexOf(n); cmHole = holes[(i + d + holes.length) % holes.length]; }
    renderCourseMap(); if (!cmHole) requestAnimationFrame(() => $('#cmap-out').scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
  }));
  box.querySelectorAll('tr[data-cme]').forEach((tr) => { const open = () => { scSel = tr.dataset.cme; renderScSelect(); jumpTo('scorecards'); }; tr.addEventListener('click', open); tr.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') open(); }); });
}
Object.assign(ES, {
  'Course map': 'Mapa del campo', 'Her average': 'Su promedio', 'Under par': 'Bajo par', 'Around par': 'Cerca del par', 'Over par': 'Sobre par',
  'By temperature': 'Por temperatura', 'By wind': 'Por viento', 'By rain': 'Por lluvia', 'Rain that day': 'Llovió ese día', 'Dry': 'Seco',
  'Her score mix by the weather': 'Sus resultados según el tiempo', '‹ Prev': '‹ Anterior', 'Next ›': 'Siguiente ›', 'Close': 'Cerrar',
  'Plays': 'Veces jugado', 'Average to par': 'Promedio al par', 'Birdie or better': 'Birdie o mejor', 'By year': 'Por año', 'By round of the event': 'Por vuelta del torneo',
  'Her scores': 'Sus resultados', 'not played': 'sin jugar', 'no hole data': 'sin datos por hoyo', 'Round': 'Vuelta',
});

initFilters(); initAdv(); readHashFilters(); initMasthead(); bind(); bindWidgets(); bindWidgets2(); initSplits(); initDec(); renderModelCard(); render(); initLetTracker(); renderOlympics(); initRivalry(); renderSkillTrend(); renderStrength(); renderPartGame(); renderSituations(); renderTravel(); initFinder(); renderCondField(); renderDanger(); renderWeek(); renderH2HLadder(); renderPartners(); wrapOlympics(); initLang(); booted = true; reveal();
// the few page helpers the add-on scripts (planner.js) use; everything else here stays private to this block
document.addEventListener('cc-units', () => {
  ['trip', 'temp', 'wind', 'rain'].forEach((k) => { ADV_BY[k].c = null; });   // their bands follow the units
  if (curView !== 'practice' && ['temp', 'wind'].some((k) => F.adv && F.adv[k] != null)) render(); else { renderTravel(); renderAdv(); }
});
// A separate set of source indexes and filters drives the same chart DOM.
const official=D;
let personal, saved;
function restoreOfficial(){
  ({D,activeEras,F,byId,roundsBy,mapView,mapSel,courseSel,scSel,cmRound,cmHole,cmPart,sortK,sortDir}=saved);
  $('#fig-rounds')._zoom=saved.zoom;
  allHoles=null; saved=null;
}
function loadPersonal(){
  if(!saved){
    saved={D,activeEras,F,byId,roundsBy,mapView,mapSel,courseSel,scSel,cmRound,cmHole,cmPart,sortK,sortDir,zoom:$('#fig-rounds')._zoom};
    F={era:'All',year:'All',month:'All',q:'',tq:[]};
  }
  const {scope,records}=personal;
  const pairs=scope==='official'?[]:CC_PRACTICE.adapt(records,official.events);
  const only=scope==='personal';
  D={...official,events:[...(only?[]:official.events),...pairs.map(x=>x.event)],
    rounds:[...(only?[]:official.rounds),...pairs.map(x=>x.round).filter(Boolean)]};
  byId=new Map(D.events.map(e=>[e.id,e])); roundsBy=d3.group(D.rounds,r=>r.id);
  activeEras=[...(only?[]:saved.activeEras),...(scope==='official'?[]:['Practice','Casual'])];
  allHoles=mapSel=scSel=courseSel=cmHole=null; cmPart=cmRound=''; mapView='world';
  $('#fig-rounds')._zoom=null;
}
function setPersonal(state, reset){
  personal=state;
  $('.viewtabs [data-view="practice"]').hidden=!state;
  if(!state){
    delete VIEWS.practice;
    if(curView==='practice') showTab('about');
  }else{
    const tournaments=state.scope==='official';
    VIEWS.practice=['practice-home',...(state.analytics?[
      ...VIEWS.results.filter(id=>id!=='map' && (tournaments || ['calendar','rounds','results'].includes(id))),
      'profile','scoring','splits','bestholes','records','scorecards']:[]),
      ...(state.travel?['map','courses',...(tournaments?['travel']:[])]:[])];
    if(curView==='practice'){
      if(reset) F={era:'All',year:'All',month:'All',q:'',tq:[]};
      loadPersonal(); showTab('practice',true);
    }
  }
  renderJump();
}
window.CC_APP = { D, tr: tr_, setPersonal, jumpTo, esc, ES, applyLang, saveFile, signed, planSim, tipShow, tipHide, byId, focusEvent, filtOn, inCur, curEvents: () => cur.ev, refresh: () => showTab(curView, true), units: { get: unitGet, set: unitSet }, planReady: () => !!(RT && RT.events && RT.her && herLvl('LPGA') != null), PLAN_N, travelByTz: (IN && IN.travel_by_tz) || null, watch: (ev) => renderWatch({ ev }), get LANG() { return LANG; } };
}
