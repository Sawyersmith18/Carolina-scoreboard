/* Season planner. Drafts live in memory until explicitly saved. */
(function () {
  const A_ = window.CC_APP; if (!A_) return;
  const { D, esc, ES, applyLang, saveFile } = A_;
  const PL = D.planner;
  const sec = document.getElementById('planner'), tab = document.querySelector('.viewtabs [data-view="plan"]');
  if (!PL || !PL.events || !sec) return;   // app.js removes the tab and section when there is no event list
  const T = (en, es) => (A_.LANG === 'es' ? es : en);
  const TOUR = Object.fromEntries(PL.tours.map((t) => [t.key, t]));
  const TCOL = { LPGA: '#24407a', Epson: '#5a3b8c', LET: '#17655c', LETAS: '#58761a', WAPT: '#9a4b16', NXXT: '#2a6f97', USWOQ: '#8a1c2b', TRAVEL: '#1f5bd6' };
  const TSHORT = { LPGA: 'LPGA', Epson: 'Epson', LET: 'LET', LETAS: 'LETAS', WAPT: 'WAPT', NXXT: 'NXXT', USWOQ: 'USWO Q', TRAVEL: 'Travel' };
  const STATUS = [['planned', 'Planned', 'Prevista'], ['entered', 'Entered', 'Inscrita'], ['alternate', 'Alternate', 'Reserva'], ['longshot', 'Long shot', 'Difícil']];
  const tshort = (t) => (t === 'TRAVEL' ? T('Travel', 'Viaje') : TSHORT[t] || t);
  const stLabel = (k) => { const s = STATUS.find((x) => x[0] === k) || STATUS[0]; return T(s[1], s[2]); };
  const who = D.player_name || 'Carolina López-Chacarra';
  const LKEY = 'planner-' + who.normalize('NFKD').replace(/[^\w]/g, '').toLowerCase() + '-' + PL.season;
  const byKey = Object.fromEntries(PL.events.map((e) => [e.key, e]));
  const day = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const loc = () => (A_.LANG === 'es' ? 'es-ES' : 'en-US');
  const fmtD = (s, o) => new Intl.DateTimeFormat(loc(), { timeZone: 'UTC', ...o }).format(new Date(day(s)));
  const range = (a, b) => { if (!b || a === b) return fmtD(a, { month: 'short', day: 'numeric' }); const sameM = a.slice(5, 7) === b.slice(5, 7); return sameM ? `${fmtD(a, { month: 'short', day: 'numeric' })}–${fmtD(b, { day: 'numeric' })}` : `${fmtD(a, { month: 'short', day: 'numeric' })} – ${fmtD(b, { month: 'short', day: 'numeric' })}`; };
  const miles = (a, b) => { if (a.lat == null || b.lat == null) return null; const r = Math.PI / 180, dl = (b.lat - a.lat) * r, dn = (b.lon - a.lon) * r; const h = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dn / 2) ** 2; return 3958.8 * 2 * Math.asin(Math.sqrt(h)); };
  const money = (v) => (v >= 1e6 ? `$${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)}M` : v >= 1e4 ? `$${Math.round(v / 1e3)}K` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${Math.round(v)}`);
  const f1 = (v) => v.toLocaleString(A_.LANG === 'es' ? 'es-ES' : 'en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const U = () => (A_.units ? A_.units.get() : 'mi');
  const dist = (mi) => (U() === 'km' ? mi * 1.609344 : mi);
  const distTxt = (mi, short) => `${Math.round(dist(mi)).toLocaleString(loc())} ${U() === 'km' ? 'km' : short ? T('mi', 'mi') : T('miles', 'millas')}`;
  const pct = (v) => (v >= 0.995 ? '>99%' : v < 0.005 ? '<1%' : `${Math.round(v * 100)}%`);
  const weekOf = (s) => { const t = day(s), wd = (new Date(t).getUTCDay() + 6) % 7; return t - wd * 864e5; };   // Monday of that week
  // hours from UTC in a time zone on a date, daylight saving included (for the jet-lag legs)
  const offH = (tz, s) => { if (!tz) return null; try { const v = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(new Date(day(s) + 12 * 36e5)).find((x) => x.type === 'timeZoneName').value; const m = v.match(/GMT(?:([+-])(\d+)(?::(\d+))?)?/); return m ? (m[1] ? (m[1] === '-' ? -1 : 1) * (+m[2] + (+m[3] || 0) / 60) : 0) : null; } catch (e) { return null; } };
  // places a personal trip can go (city, time zone, map pin), and each player's home bases (player.json / raw/home_bases.json)
  const CITIES = [['Honolulu', 'Pacific/Honolulu', 21.307, -157.858, 'USA'], ['Los Angeles', 'America/Los_Angeles', 34.052, -118.244, 'USA'], ['Phoenix', 'America/Phoenix', 33.448, -112.074, 'USA'], ['Denver', 'America/Denver', 39.739, -104.99, 'USA'], ['Chicago', 'America/Chicago', 41.878, -87.63, 'USA'], ['New York', 'America/New_York', 40.713, -74.006, 'USA'], ['Orlando', 'America/New_York', 28.538, -81.379, 'USA'], ['Mexico City', 'America/Mexico_City', 19.433, -99.133, 'Mexico'], ['São Paulo', 'America/Sao_Paulo', -23.551, -46.633, 'Brazil'], ['London', 'Europe/London', 51.507, -0.128, 'UK'], ['Madrid', 'Europe/Madrid', 40.417, -3.704, 'Spain'], ['Paris', 'Europe/Paris', 48.857, 2.352, 'France'], ['Johannesburg', 'Africa/Johannesburg', -26.204, 28.047, 'South Africa'], ['Dubai', 'Asia/Dubai', 25.205, 55.271, 'UAE'], ['Delhi', 'Asia/Kolkata', 28.614, 77.209, 'India'], ['Bangkok', 'Asia/Bangkok', 13.756, 100.502, 'Thailand'], ['Singapore', 'Asia/Singapore', 1.352, 103.82, 'Singapore'], ['Hong Kong', 'Asia/Hong_Kong', 22.32, 114.169, 'Hong Kong'], ['Shanghai', 'Asia/Shanghai', 31.23, 121.474, 'China'], ['Seoul', 'Asia/Seoul', 37.567, 126.978, 'South Korea'], ['Tokyo', 'Asia/Tokyo', 35.676, 139.65, 'Japan'], ['Sydney', 'Australia/Sydney', -33.869, 151.209, 'Australia'], ['Auckland', 'Pacific/Auckland', -36.848, 174.763, 'New Zealand']].map(([name, tz, lat, lon, ctry]) => ({ name, tz, lat, lon, ctry }));
  const HOME = (D.home_bases || []).filter((b) => b && b.name && b.lat != null && b.lon != null);
  const baseOf = (n) => (n ? HOME.find((b) => b.name === n) || null : null);
  const cityOf = (x) => (x.place ? baseOf(x.place) || CITIES.find((c) => c.name === x.place) : x.tz ? CITIES.find((c) => c.tz === x.tz) || (x.tz === 'Asia/Tokyo' ? CITIES.find((c) => c.name === 'Tokyo') : null) : null) || null;
  const countryOf = (x) => { if (x.ctry) return x.ctry; const l = String(x.loc || ''), last = l.split(',').pop().trim(); return /^[A-Z]{2}$/.test(last) ? 'USA' : last || null; };
  const placeOf = (x) => (x.kind === 'home' ? x.name.split(',')[0] : x.kind === 'travel' ? x.name : String(x.loc || x.ev || '').split(',')[0]);
  // what each planned LPGA/LET event is worth, simulated in small steps so the page stays responsive
  const simOK = !!(A_.planReady && A_.planReady()), N_ = A_.PLAN_N || 1;
  const simmed = new Map(), simQ = []; let simBusy = false;
  const simable = (x) => x.kind === 'event' && (x.tour === 'LPGA' || x.tour === 'LET');
  function queueSims(items) {
    if (!simOK) return;
    items.filter((x) => simable(x) && byKey[x.key] && !simmed.has(x.key) && !simQ.includes(x.key)).forEach((x) => simQ.push(x.key));
    if (!simBusy && simQ.length) { simBusy = true; setTimeout(stepSim, 20); }
  }
  function stepSim() {
    const k = simQ.shift();
    if (k) { let r = null; try { r = A_.planSim(byKey[k]); } catch (e) { r = null; } simmed.set(k, r); }
    paintWorth();
    if (simQ.length) setTimeout(stepSim, 0); else simBusy = false;
  }
  const modelTxt = (r) => (r ? `${T('Model', 'Modelo')}: ${r.hasCut ? `${pct(r.cut)} ${T('cut', 'corte')}` : T('no cut', 'sin corte')} · top 10 ${pct(r.top10)}${r.expMoney != null ? ` · ~${money(r.expMoney)}` : ''}` : '');
  function worthOf(items) {
    const golf = items.filter((x) => x.kind === 'event'), sim = golf.filter((x) => simable(x) && byKey[x.key]);
    const res = sim.filter((x) => simmed.get(x.key)).map((x) => simmed.get(x.key));
    const out = { golf, sim, done: sim.filter((x) => simmed.has(x.key)).length, res, skipped: golf.filter((x) => !simable(x)) };
    if (!res.length) return out;
    const tot = new Float64Array(N_), rx = new Float64Array(N_), cm = new Float64Array(N_); let win = 0;
    // each event counts only in the simulated seasons where she gets in (her entry chance; 1 where none is given)
    const inP = sim.filter((x) => simmed.get(x.key)).map((x) => { const o = entOf(x.key); return o && o.p != null ? o.p : 1; });
    const plays = res.map((r, j) => { let h = 2166136261; const k = String(j) + (r.purse || ''); for (const ch of k) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); const u8 = new Uint8Array(N_); for (let i = 0; i < N_; i++) { h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; u8[i] = (h / 4294967296) < inP[j] ? 1 : 0; } return u8; });
    res.forEach((r, j) => { const pl_ = plays[j]; for (let i = 0; i < N_; i++) { if (!pl_[i]) continue; if (r.money) tot[i] += r.money[i]; if (r.rolex) rx[i] += r.rolex[i]; if (r.cme) cm[i] += r.cme[i]; } });
    for (let i = 0; i < N_; i++) if (res.some((r, j) => plays[j][i] && r.pos[i] === 1)) win++;
    const srt = Float64Array.from(tot).sort();
    const cutEv = res.filter((r) => r.hasCut);
    return Object.assign(out, { money: d3.mean(tot), lo: srt[Math.floor(0.1 * N_)], hi: srt[Math.floor(0.9 * N_)], paid: res.filter((r) => r.money).length, noPurse: res.filter((r) => !r.money).length,
      cuts: d3.sum(cutEv, (r) => r.cut * inP[res.indexOf(r)]), nCut: cutEv.length, noCut: res.length - cutEv.length, top10: d3.sum(res, (r, j) => r.top10 * inP[j]), win: win / N_, weighted: inP.some((p) => p < 1),
      rolex: res.some((r) => r.rolex) ? d3.mean(rx) : null, cme: res.some((r) => r.cme) ? d3.mean(cm) : null });
  }
  function worthHtml(items) {
    const W_ = worthOf(items); if (!W_.golf.length) return '';
    const skipTours = [...new Set(W_.skipped.map((x) => TSHORT[x.tour] || x.tour))];
    const skip = W_.skipped.length ? `<p class="hint">${esc(T(`Not estimated: ${W_.skipped.length} ${skipTours.join(' and ')} ${W_.skipped.length === 1 ? 'event' : 'events'} (the simulator needs stored fields from that tour first).`, `Sin estimar: ${W_.skipped.length} ${W_.skipped.length === 1 ? 'torneo' : 'torneos'} de ${skipTours.join(' y ')} (el simulador necesita antes fields guardados de ese circuito).`))}</p>` : '';
    const prog = W_.done < W_.sim.length ? `<p class="hint">${esc(T(`Simulating ${W_.done} of ${W_.sim.length} events…`, `Simulando ${W_.done} de ${W_.sim.length} torneos…`))}</p>` : '';
    if (!W_.res.length) return `<h4 class="pl-wh">${esc(T('What this calendar is worth', 'Lo que vale este calendario'))}</h4>${prog || skip}`;
    const tile = (k, b, s_) => `<div><span class="k">${esc(k)}</span><b>${esc(b)}</b><span class="s">${esc(s_)}</span></div>`;
    return `<h4 class="pl-wh">${esc(T('What this calendar is worth', 'Lo que vale este calendario'))}</h4><div class="pl-stats w4">
      ${tile(T('Expected prize money', 'Premios esperados'), W_.paid ? money(W_.money) : '–', W_.paid ? `${T('likely range', 'rango probable')} ${money(W_.lo)}–${money(W_.hi)}${W_.noPurse ? ` · ${W_.noPurse} ${T(W_.noPurse === 1 ? 'event with no 2027 purse yet' : 'events with no 2027 purse yet', W_.noPurse === 1 ? 'torneo aún sin bolsa para 2027' : 'torneos aún sin bolsa para 2027')}` : ''}` : T('no purses announced yet', 'aún sin bolsas anunciadas'))}
      ${tile(T('Cuts made', 'Cortes superados'), W_.nCut ? `${f1(W_.cuts)} / ${W_.nCut}` : '–', `${T('expected, of the events with a cut', 'esperados, de los torneos con corte')}${W_.noCut ? ` · ${W_.noCut} ${T('with no cut', 'sin corte')}` : ''}`)}
      ${tile(T('Top-10 finishes', 'Top 10'), f1(W_.top10), `${T('chance of at least one win', 'opción de ganar al menos uno')}: ${pct(W_.win)}`)}
      ${tile(T('Rolex ranking points', 'Puntos del ranking Rolex'), W_.rolex != null ? Math.round(W_.rolex).toLocaleString(loc()) : '–', W_.cme != null ? `${T('Race to CME Globe points', 'puntos de la Race to CME Globe')}: ${Math.round(W_.cme).toLocaleString(loc())}` : T('expected', 'esperados'))}</div>
      ${prog}<p class="hint">${esc(T(`Each LPGA and LET event is simulated ${N_.toLocaleString('en-US')} times against a typical field for it, with her current level and course fit as in the Predictor. Prize money uses each tour's standard payout table, points what each finish earned in past events; the range is the middle 80% of simulated seasons. ${W_.weighted ? ' Each event counts only as often as she is expected to get in (the badges); events that depend on exemptions or qualifying count as if she plays.' : ' It assumes she plays every event in the plan.'}`, `Cada torneo del LPGA y del LET se simula ${N_.toLocaleString('es-ES')} veces contra un field típico, con su nivel actual y su encaje con el campo, como en el Predictor. Los premios usan la tabla de reparto de cada circuito y los puntos lo que dio cada puesto en torneos pasados; el rango es el 80 % central de las temporadas simuladas. ${W_.weighted ? ' Cada torneo cuenta solo tantas veces como se espera que entre (los distintivos); los que dependen de exenciones o de una clasificación cuentan como si jugara.' : ' Supone que juega todos los torneos del plan.'}`))}</p>${skip}`;
  }
  function paintWorth() {
    const box = document.getElementById('pl-worth'); if (!box) return;
    const items = itemsOf(cur());
    box.innerHTML = worthHtml(items);
    document.querySelectorAll('#pl-out .pl-model[data-k]').forEach((el) => { const r = simmed.get(el.dataset.k); el.textContent = simmed.has(el.dataset.k) ? (r ? modelTxt(r) : T('Model: no typical field to simulate', 'Modelo: sin field típico que simular')) : T('Model: simulating…', 'Modelo: simulando…'); });
  }

  const newPlan = (name) => ({ id: `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name, items: [], updated: new Date().toISOString() });
  let plans=[newPlan('Plan A')],curId=plans[0].id,msg='',cloud=null;
  const cur=()=>plans.find(x=>x.id===curId);
  const saved=new Set(),dirty=new Set();
  const old=()=>{try{return JSON.parse(localStorage.getItem(LKEY))?.plans||[];}catch{return [];}};
  function receive(rows){
    const keys=new Set(rows.map(x=>x.id));
    plans=plans.filter(x=>{
      if(!saved.has(x.id)||keys.has(x.id))return true;
      saved.delete(x.id); return dirty.has(x.id);
    });
    for(const r of rows){
      if(!/^p[a-z0-9-]+$/i.test(r.id)||!Array.isArray(r.items)||typeof r.name!=='string')continue;
      if(r.items.some(i=>!i || (i.kind==='event'?!Object.hasOwn(byKey,i.key):i.kind!=='travel'||typeof i.name!=='string'||![i.d,i.end].every(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)))))continue;
      const idx=plans.findIndex(x=>x.id===r.id);
      if(idx>=0&&dirty.has(r.id))continue;
      saved.add(r.id);
      if(idx<0)plans.push(r);else plans[idx]=r;
    }
    if(plans.length>1 && !saved.has(curId) && !dirty.has(curId) && !cur()?.items.length && saved.size){
      plans=plans.filter(x=>x.id!==curId);
    }
    if(!plans.length)plans.push(newPlan('Plan A'));
    if(!cur())curId=plans[0].id;
    render();
  }
  function persist(p,quiet){
    p.updated=new Date().toISOString();dirty.add(p.id);msg='';
    if(!quiet)render();
  }
  async function save(p){
    if(!cloud)return A_.jumpTo('dashboard-settings');
    if(!cloud.edit)return;
    const data=JSON.parse(JSON.stringify(p));
    msg='Saving…'; render();
    try{
      await cloud.save(data);
      saved.add(p.id);
      if(p.updated===data.updated)dirty.delete(p.id);
      msg=dirty.has(p.id)?'More changes to save.':'Saved · visible to approved members of this dashboard.';
    }catch{msg='Save failed. Your draft is still open. Try again.';}
    render();
  }

  // ---------- plan maths ----------
  const itemsOf = (p) => p.items.map((it) => (it.kind === 'event' ? { ...(byKey[it.key] || it.snap || {}), ...it, tour: (byKey[it.key] || it.snap || {}).tour } : { ...it, tour: 'TRAVEL' })).filter((x) => typeof x.d === 'string').sort((a, b) => a.d.localeCompare(b.d) || (a.kind === 'travel' ? -1 : 1));
  const overlaps = (a, b) => a.d <= (b.end || b.d) && b.d <= (a.end || a.d);
  // ---------- will she get in? (D.entry, from scripts/entry_odds.py) ----------
  const ENT = (D.entry && D.entry.events) || {};
  const ENT_L = { in: ['In', 'Dentro'], open: ['Open entry', 'Inscripción abierta'], likely: ['Likely', 'Probable'], bubble: ['Bubble', 'En el límite'], unlikely: ['Unlikely', 'Difícil'], mq: ['Monday qualifier', 'Previa del lunes'], criteria: ['Exemptions only', 'Solo exenciones'], qualifier: ['Qualifying', 'Clasificación'], points: ['Points list', 'Lista de puntos'], none: ['No status', 'Sin estatus'], entered: ['Entered', 'Inscrita'], reserve: ['Reserve list', 'Reserva'], withdrawn: ['Withdrawn', 'Retirada'], reshuffle: ['After reshuffle', 'Tras la reorganización'] };
  const entOf = (k) => ENT[k] || null;
  const entP = (k) => { const o = entOf(k); return o && o.p != null && o.b !== 'mq' ? o.p : null; };   // chance of a start (null: not a number we can give)
  const entBadge = (k, long) => {
    const o = entOf(k); if (!o) return '';
    const l = ENT_L[o.b] || [o.b, o.b], pc_ = o.p != null && o.b !== 'none' && o.b !== 'open' ? ` · ${o.b === 'mq' ? `${pct(o.p)} ${T('if in', 'si entra')}` : pct(o.p)}` : '';
    return `<span class="pl-entry e-${esc(o.b)}" title="${esc(o.why || '')}">${esc(T(l[0], l[1]))}${pc_}</span>${long && o.why ? `<span class="pl-why">${esc(o.why)}</span>` : ''}`;
  };
  // other events that week she would get into, for an event that looks unlikely
  const altsFor = (e) => {
    const o = entOf(e.key); if (!o || (o.p != null && o.p >= 0.7 && o.b !== 'mq')) return [];
    return PL.events.filter((x) => x.key !== e.key && overlaps(e, x) && (entP(x.key) ?? 0) >= 0.7).slice(0, 3);
  };
  // a plan's route: where she is, stop by stop, and each flight's miles, time zones and days to adjust
  function routeOf(p, items) {
    const pts = [], sb = baseOf(p.start);
    if (sb && items.length) pts.push({ kind: 'home', start: true, name: sb.name, place: sb.name.split(',')[0], lat: sb.lat, lon: sb.lon, tz: sb.tz, ctry: sb.ctry, d: items[0].d, end: items[0].d });
    items.forEach((x) => {
      const c = x.kind === 'travel' ? cityOf(x) : x.lat != null && x.lon != null ? { lat: x.lat, lon: x.lon, tz: x.tz } : null;
      if (c) pts.push({ kind: x.kind, x, name: x.kind === 'travel' ? x.name : x.ev, place: x.kind === 'travel' ? (c.name || x.name) : placeOf(x), lat: c.lat, lon: c.lon, tz: c.tz || x.tz, ctry: x.kind === 'travel' ? c.ctry : countryOf(x), d: x.d, end: x.end || x.d, tour: x.tour, status: x.status });
      const hb = baseOf(x.after);
      if (hb) pts.push({ kind: 'home', after: x, name: hb.name, place: hb.name.split(',')[0], lat: hb.lat, lon: hb.lon, tz: hb.tz, ctry: hb.ctry, d: x.end || x.d, end: x.end || x.d });
    });
    pts.forEach((b, i) => {
      if (!i) return;
      const a = pts[i - 1], mi = miles(a, b);
      if (mi == null || mi < 15) return;
      const oa = offH(a.tz, a.end), ob = offH(b.tz, b.d);
      let dh = oa != null && ob != null ? ob - oa : ((((b.lon - a.lon + 180) % 360) + 360) % 360 - 180) / 15;
      dh = ((((dh + 12) % 24) + 24) % 24) - 12;
      const z = Math.round(Math.abs(dh)), days = a.kind !== 'home' && b.kind !== 'home' ? Math.round((day(b.d) - day(a.end)) / 864e5) : null;
      b.leg = { a, b, mi, z, east: dh > 0, days, tight: days != null && z >= 3 && days < z };
    });
    return { pts };
  }
  const legBits = (lg) => (lg ? [`${T('about', U() === 'km' ? 'unos' : 'unas')} ${distTxt(lg.mi)}`, lg.z ? `${lg.z} ${T(lg.z === 1 ? 'time zone' : 'time zones', lg.z === 1 ? 'huso horario' : 'husos horarios')} ${T(lg.east ? 'east' : 'west', lg.east ? 'al este' : 'al oeste')}` : '', lg.z && lg.days != null ? (lg.days >= 0 ? `${lg.days} ${T(lg.days === 1 ? 'day' : 'days', lg.days === 1 ? 'día' : 'días')} ${T('to adjust', 'para adaptarse')}` : T('dates overlap', 'fechas solapadas')) : '', lg.tight ? T('short turnaround', 'poco margen') : ''].filter(Boolean) : []);
  function analyse(items, p = cur()) {
    const golf = items.filter((x) => x.kind === 'event');
    const weeks = [...new Set(golf.map((x) => weekOf(x.d)))].sort((a, b) => a - b);
    let run = 0, best = 0, runs = [], start = null;
    weeks.forEach((w, i) => { if (i && w - weeks[i - 1] === 7 * 864e5) run++; else { if (start != null) runs.push([start, weeks[i - 1], run]); run = 1; start = w; } best = Math.max(best, run); });
    if (start != null) runs.push([start, weeks[weeks.length - 1], run]);
    const clash = new Map();
    items.forEach((a, i) => items.forEach((b, j) => { if (i < j && overlaps(a, b)) { clash.set(a, [...(clash.get(a) || []), b]); clash.set(b, [...(clash.get(b) || []), a]); } }));
    const byTour = d3.rollups(golf, (v) => v.length, (x) => x.tour);
    // weeks off between her first and last event, and the longest break
    const wk = 7 * 864e5, off = weeks.length ? Math.round((weeks[weeks.length - 1] - weeks[0]) / wk) + 1 - weeks.length : 0;
    let brk = 0; weeks.forEach((w, i) => { if (i) brk = Math.max(brk, Math.round((w - weeks[i - 1]) / wk) - 1); });
    // the flights: every stop with a place (events, trips with a city), plus the season's start and any flights home
    const R_ = routeOf(p, items), legTo = new Map(), homeAfter = new Map();
    R_.pts.forEach((pt) => { if (pt.kind === 'home' && pt.after) homeAfter.set(pt.after, pt); else if (pt.x && pt.leg) legTo.set(pt.x, pt.leg); });
    const legs = R_.pts.map((pt) => pt.leg).filter(Boolean), zl = legs.filter((l) => l.z);
    const big = zl.length ? zl.reduce((a, b) => (b.z > a.z ? b : a)) : null;
    return { golf, weeks: weeks.length, best, long: runs.filter((r) => r[2] >= 4), mi: d3.sum(legs, (l) => l.mi), flights: legs.filter((l) => l.mi * 1.609344 >= 400).length, hours: d3.sum(legs, (l) => (l.mi * 1.609344 >= 400 ? (l.mi * 1.609344) / 780 + 0.75 : 0)), home: R_.pts.some((x) => x.kind === 'home'), clash, byTour, purse: d3.sum(golf, (x) => x.purse || 0), off, brk, legTo, homeAfter, zones: d3.sum(legs, (l) => l.z), big, tight: legs.filter((l) => l.tight).length, route: R_ };
  }

  // ---------- render ----------
  let tourOn = new Set(PL.tours.map((t) => t.key)), q = '', built = false;
  function render() {
    const box = document.getElementById('pl-out'); if (!box) return;
    const p = cur(), items = itemsOf(p), A = analyse(items), chosen = new Set(p.items.filter((i) => i.kind === 'event').map((i) => i.key));
    const ev = PL.events.filter((e) => tourOn.has(e.tour) && (!q || (e.ev + ' ' + (e.loc || '') + ' ' + (e.course || '')).toLowerCase().includes(q)));
    const months = d3.groups(ev, (e) => e.d.slice(0, 7));
    const clashName = (e) => { const c = items.filter((x) => !(x.kind === 'event' && x.key === e.key) && overlaps(e, x)); return c.length ? c.map((x) => x.name || x.ev).join(', ') : ''; };
    const pill = (t) => `<span class="pl-tour" style="--c:${TCOL[t] || '#555'}">${esc(tshort(t))}</span>`;
    const later = PL.tours.filter((t) => t.note);
    const catalog = `<div class="pl-chips">${PL.tours.map((t) => `<button type="button" class="pl-chip${tourOn.has(t.key) ? ' on' : ''}" data-t="${t.key}" style="--c:${TCOL[t.key]}">${esc(TSHORT[t.key])} <span class="sub">${t.n}</span></button>`).join('')}</div>
      <input type="search" id="pl-q" class="pl-q" placeholder="${esc(T('Search events or places', 'Buscar torneos o lugares'))}" value="${esc(q)}">
      ${later.length ? `<ul class="pl-later">${later.map((t) => `<li><b>${esc(TSHORT[t.key])}</b> <span>${esc(T(t.note, ES[t.note] || t.note))}</span></li>`).join('')}</ul>` : ''}
      <div class="pl-cat">${months.map(([m, es]) => `<h4>${esc(fmtD(m + '-01', { month: 'long', year: 'numeric' }))}</h4>${es.map((e) => { const on = chosen.has(e.key), c = clashName(e); return `<div class="pl-row${on ? ' on' : ''}"><button type="button" class="pl-add" data-k="${esc(e.key)}" aria-pressed="${on}" title="${esc(on ? T('Remove from the plan', 'Quitar del plan') : T('Add to the plan', 'Añadir al plan'))}">${on ? '✓' : '+'}</button><span class="pl-d">${esc(range(e.d, e.end))}${e.tbc ? ' <span class="sub">TBC</span>' : ''}</span>${pill(e.tour)}<span class="pl-n"><b>${esc(e.ev)}</b>${entBadge(e.key)}<span class="sub">${esc(e.loc || e.course || '')}${e.purse ? ' · ' + money(e.purse) : ''}${e.type === 'limited' ? ` · <span>${esc(T('limited field', 'field limitado'))}</span>` : ''}${e.type === 'major' ? ` · <span>${esc(e.tour === 'Epson' ? T('Major Series', 'Major Series') : T('major', 'major'))}</span>` : ''}</span>${c && !on ? `<span class="pl-warn">${esc(T('Clashes with', 'Coincide con'))} ${esc(c)}</span>` : ''}</span></div>`; }).join('')}`).join('') || `<p class="hint">${esc(T('No events match.', 'Ningún torneo coincide.'))}</p>`}</div>`;
    const golfN = A.golf.length;
    const stats = `<div class="pl-stats"><div><span class="k">${esc(T('Tournaments', 'Torneos'))}</span><b>${golfN}</b><span class="s">${A.byTour.map(([t, n]) => `${esc(TSHORT[t])} ${n}`).join(' · ') || '–'}</span></div>
      <div><span class="k">${esc(T('Weeks of golf', 'Semanas de golf'))}</span><b>${A.weeks}</b><span class="s">${esc(T('longest run', 'racha más larga'))}: ${A.best} ${esc(T(A.best === 1 ? 'week' : 'weeks', A.best === 1 ? 'semana' : 'semanas'))}</span></div>
      <div><span class="k">${esc(T('Weeks off', 'Semanas libres'))}</span><b>${A.weeks ? A.off : '–'}</b><span class="s">${esc(T('between her first and last event', 'entre su primer y su último torneo'))}${A.weeks > 1 ? ` · ${esc(T('longest break', 'parón más largo'))}: ${A.brk} ${esc(T(A.brk === 1 ? 'week' : 'weeks', A.brk === 1 ? 'semana' : 'semanas'))}` : ''}</span></div>
      <div><span class="k">${esc(T('Prize money on offer', 'Bolsa en juego'))}</span><b>${A.purse ? money(A.purse) : '–'}</b><span class="s">${esc(T('total purses of the events picked', 'suma de las bolsas de los torneos elegidos'))}</span></div>
      <div><span class="k">${esc(U() === 'km' ? T('Kilometres flown', 'Kilómetros de vuelo') : T('Miles flown', 'Millas de vuelo'))}</span><b>${A.mi ? Math.round(dist(A.mi)).toLocaleString(loc()) : '–'}</b><span class="s">${A.flights ? `${A.flights} ${esc(T(A.flights === 1 ? 'flight' : 'flights', A.flights === 1 ? 'vuelo' : 'vuelos'))} · ${esc(T('about', 'unas'))} ${Math.round(A.hours)} ${esc(T('hours in the air', 'horas de vuelo'))}${A.home ? ` · ${esc(T('with flights home', 'con vuelos a casa'))}` : ''}` : esc(T('straight line, stop to stop', 'en línea recta, de parada en parada'))}</span></div>
      <div><span class="k">${esc(T('Time zones crossed', 'Husos horarios cruzados'))}</span><b>${A.zones || '–'}</b><span class="s">${A.big ? `${esc(T('biggest jump', 'mayor salto'))}: ${A.big.z} (${esc(A.big.a.place)} → ${esc(A.big.b.place)})` : esc(T('moves between venues and trips', 'cambios entre sedes y viajes'))}${A.tight ? ` · <span class="pl-tight">${A.tight} ${esc(T(A.tight === 1 ? 'short turnaround' : 'short turnarounds', A.tight === 1 ? 'con poco margen' : 'con poco margen'))}</span>` : ''}</span></div></div>
      ${simOK ? '<div id="pl-worth"></div>' : ''}`;
    const TB = A_.travelByTz;
    const hist = TB && TB.length && A.zones ? `<p class="hint">${esc(T('Her first rounds after a move so far, against her usual level (+ is better):', 'Sus primeras vueltas tras un viaje hasta ahora, frente a su nivel habitual (+ es mejor):'))} ${TB.map((b) => `${esc(T(b.k, b.k.replace('time zones', 'husos')))} <b>${esc(A_.signed(b.sg, 2))}</b> (${b.n})`).join(' · ')}.${TB.some((b) => b.n < 15 && /3|6/.test(b.k)) ? ' ' + esc(T('Few long trips yet, so the bigger moves are rough.', 'Aún hay pocos viajes largos, así que los saltos grandes son orientativos.')) : ''}</p>` : '';
    const list = items.length ? `<div class="pl-list">${items.map((x) => {
      const id = x.kind === 'event' ? x.key : x.id, c = A.clash.get(x), lg = A.legTo.get(x), hm = A.homeAfter.get(x);
      const gp = legBits(lg), hp = hm && hm.leg ? legBits(hm.leg) : [];
      const after = HOME.length ? `<label class="pl-after">✈ ${esc(T('Then', 'Después'))} <select data-id="${esc(id)}" aria-label="${esc(T('Where she flies next', 'A dónde vuela después'))}"><option value="">${esc(T('on to the next stop', 'a la siguiente parada'))}</option>${HOME.map((b) => `<option value="${esc(b.name)}"${x.after === b.name ? ' selected' : ''}>${esc(T('home to', 'a casa,'))} ${esc(b.name)}</option>`).join('')}</select></label>` : '';
      return `${gp.length ? `<div class="pl-gap${lg && lg.tight ? ' tight' : ''}">↓ ${lg && lg.a.kind === 'home' ? esc(T(`from ${lg.a.place}`, `desde ${lg.a.place}`)) + ' · ' : ''}${esc(gp.join(' · '))}</div>` : ''}<div class="pl-item${x.kind === 'travel' ? ' trav' : ''}${c ? ' clash' : ''}"><span class="pl-d">${esc(range(x.d, x.end))}</span>${pill(x.tour)}<span class="pl-n"><b>${esc(x.name || x.ev)}</b>${x.kind === 'event' ? entBadge(x.key, true) : ''}${x.kind === 'event' && altsFor(x).length ? `<span class="pl-alt">${esc(T('Same week, likely in', 'Esa semana, probable'))}: ${altsFor(x).map((y) => `${esc(tshort(y.tour))} ${esc(y.ev)} (${pct(entP(y.key))})`).join(' · ')}</span>` : ''}${x.loc ? `<span class="sub">${esc(x.loc)}</span>` : x.kind === 'travel' && cityOf(x) ? `<span class="sub">${esc(cityOf(x).name)}</span>` : ''}${simOK && simable(x) && byKey[x.key] ? `<span class="pl-model" data-k="${esc(x.key)}"></span>` : ''}${c ? `<span class="pl-warn">${esc(T('Clashes with', 'Coincide con'))} ${esc(c.map((y) => y.name || y.ev).join(', '))}</span>` : ''}${after}</span>${x.kind === 'event' ? `<select class="pl-st" data-id="${esc(id)}" aria-label="${esc(T('Status', 'Estado'))}">${STATUS.map(([k]) => `<option value="${k}"${(x.status || 'planned') === k ? ' selected' : ''}>${esc(stLabel(k))}</option>`).join('')}</select>` : '<span class="pl-sp"></span>'}<button type="button" class="pl-del" data-id="${esc(id)}" title="${esc(T('Remove', 'Quitar'))}" aria-label="${esc(T('Remove', 'Quitar'))}">×</button></div>${hm ? `<div class="pl-home">✈ ${esc(T(`Home to ${hm.name}`, `A casa, ${hm.name}`))}${hp.length ? ' · ' + esc(hp.join(' · ')) : ''}</div>` : ''}`;
    }).join('')}</div>${A.zones ? `<p class="hint pl-note">${esc(T('Time zones use each venue\'s local time on those dates. "Short turnaround" marks a move of 3 or more time zones with fewer days than time zones before the next start (a common rule of thumb is about a day to adjust per time zone).', 'Los husos usan la hora local de cada sede en esas fechas. "Poco margen" marca un cambio de 3 o más husos con menos días que husos antes del siguiente torneo (una regla habitual es un día de adaptación por huso).'))}</p>` : ''}${A.long.length ? `<p class="hint pl-note">${esc(T('Long stretches:', 'Rachas largas:'))} ${A.long.map((r) => `${esc(range(iso(r[0]), iso(r[1] + 6 * 864e5)))} (${r[2]} ${esc(T('weeks in a row', 'semanas seguidas'))})`).join('; ')}.</p>` : ''}` : `<p class="hint">${esc(T('Nothing picked yet. Add events from the list, or add personal travel below.', 'Aún no hay nada. Añade torneos de la lista o un viaje personal abajo.'))}</p>`;
    const travel = `<form class="pl-travel" id="pl-travel"><h4>${esc(T('Add personal travel', 'Añadir un viaje personal'))}</h4><label>${esc(T('What', 'Qué'))} <input name="name" maxlength="60" placeholder="${esc(T('e.g. Japan trip', 'p. ej. viaje a Japón'))}" required></label><label>${esc(T('From', 'Desde'))} <input type="date" name="d" min="${PL.season}-01-01" max="${PL.season + 1}-01-31" required></label><label>${esc(T('To', 'Hasta'))} <input type="date" name="end" min="${PL.season}-01-01" max="${PL.season + 1}-01-31" required></label><label>${esc(T('Where (optional)', 'Dónde (opcional)'))} <select name="place"><option value="">${esc(T('Not set', 'Sin indicar'))}</option>${HOME.length ? `<optgroup label="${esc(T('Home bases', 'Casas'))}">${HOME.map((b) => `<option value="${esc(b.name)}">${esc(b.name)}</option>`).join('')}</optgroup>` : ''}<optgroup label="${esc(T('Cities', 'Ciudades'))}">${CITIES.map((c_) => `<option value="${esc(c_.name)}">${esc(c_.name)}</option>`).join('')}</optgroup></select></label><button type="submit">${esc(T('Add', 'Añadir'))}</button></form>`;
    const saveTxt=!cloud?'Draft only. Sign in with editor access to save.':!cloud.edit?'View only · changes are temporary.':dirty.has(p.id)||!saved.has(p.id)?'Draft · Save makes this plan visible to approved members of this dashboard.':'Saved · visible to approved members of this dashboard.';
    const controls=(cloud&&!cloud.edit?'':'<button type="button" id="pl-save" class="btn">'+(!cloud?T('Sign in to save','Inicia sesión para guardar'):T('Save','Guardar'))+'</button>')+
      (cloud?.edit&&old().length?'<button type="button" id="pl-import">Import old plans</button>':'');
    box.innerHTML = `<div class="pl-bar"><label>${esc(T('Plan', 'Plan'))} <select id="pl-plan">${plans.map((x) => `<option value="${esc(x.id)}"${x.id === curId ? ' selected' : ''}>${esc(x.name)}${saved.has(x.id)?" · Saved":" · Draft"}</option>`).join('')}</select></label>
        ${controls}<button type="button" id="pl-new">${esc(T('New', 'Nuevo'))}</button><button type="button" id="pl-copy">${esc(T('Copy', 'Copiar'))}</button><button type="button" id="pl-ren">${esc(T('Rename', 'Renombrar'))}</button><button type="button" id="pl-rm">${esc(T('Delete', 'Borrar'))}</button>
        <button type="button" id="pl-fly" class="pl-fly">✈ ${esc(T('Fly this plan', 'Volar este plan'))}</button><button type="button" id="pl-pdf" class="pl-pdf">${esc(T('Download PDF', 'Descargar PDF'))}</button></div>
      <p class="hint" id="pl-msg">${esc(msg || saveTxt)}</p>
      ${entryStrip(items)}
      <div class="pl-grid"><div class="pl-left"><h3>${esc(T('Announced 2027 events', 'Torneos anunciados de 2027'))}</h3>${catalog}</div>
      <div class="pl-right"><h3>${esc(p.name)}${p.star ? ` <span class="pl-starred">★ ${esc(T('our schedule', 'nuestro calendario'))}</span>` : ''}</h3>
        <div class="pl-opts">${HOME.length ? `<label>${esc(T('Season starts from', 'La temporada empieza en'))} <select id="pl-start"><option value="">${esc(T('the first stop', 'la primera parada'))}</option>${HOME.map((b) => `<option value="${esc(b.name)}"${p.start === b.name ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>` : ''}
        <div class="seg pl-units" role="group" aria-label="${esc(T('Distance units', 'Unidades de distancia'))}">${[['mi', T('Miles', 'Millas')], ['km', 'Km']].map(([u, l]) => `<button type="button" data-u="${u}" aria-pressed="${U() === u}">${esc(l)}</button>`).join('')}</div>
        <button type="button" id="pl-star" aria-pressed="${!!p.star}" title="${esc(T('Use this plan\'s flights home for her travel record as the season is played', 'Usar los vuelos a casa de este plan para su registro de viajes según se juega la temporada'))}">${p.star ? '★' : '☆'} ${esc(p.star ? T('Our schedule', 'Nuestro calendario') : T('Mark as our schedule', 'Marcar como nuestro calendario'))}</button></div>
        ${stats}${hist}<div class="pl-year" id="pl-year"></div>${list}${travel}</div></div>`;
    drawYear(items);
    paintWorth(); queueSims(items);
    wire(p);
    if (A_.LANG === 'es') applyLang(box);
    built = true;
    document.dispatchEvent(new CustomEvent('cc-plans'));
  }
  function entryStrip(items) {
    const E = D.entry; if (!E || !E.status || !E.status.length) return '';
    const golf = items.filter((x) => x.kind === 'event'), known = golf.filter((x) => entP(x.key) != null);
    const exp = d3.sum(known, (x) => entP(x.key)), other = golf.length - known.length;
    const plan = golf.length ? `<p class="pl-exp"><b>${esc(T('Starts she should get', 'Torneos que debería jugar'))}: ${f1(exp)} ${esc(T('of', 'de'))} ${known.length}</b>${other ? ` ${esc(T(`· ${other} more depend on a qualifier, exemptions or points`, `· ${other} más dependen de una previa, exenciones o puntos`))}` : ''}${golf.some((x) => (entP(x.key) ?? 1) < 0.7 || (entOf(x.key) || {}).b === 'mq') ? ` · ${esc(T('events below 70% show what else she could play that week', 'los torneos por debajo del 70 % muestran qué más podría jugar esa semana'))}` : ''}</p>` : '';
    return `<details class="pl-strip" open><summary>${esc(T('Will she get in? Her 2027 status', '¿Entrará? Su estatus para 2027'))}${E.as_of ? ` <span class="sub">${esc(T('checked', 'comprobado el'))} ${esc(fmtD(E.as_of, { month: 'short', day: 'numeric', year: 'numeric' }))}</span>` : ''}</summary>
      <ul>${E.status.map((x) => `<li>${`<span class="pl-tour" style="--c:${TCOL[x.tour] || '#555'}">${esc(tshort(x.tour))}</span>`} ${esc(x.text)}${x.live ? `<span class="pl-live">${esc(x.live)}</span>` : ''}${x.reshuffle ? `<span class="pl-why">${esc(x.reshuffle)}</span>` : ''}</li>`).join('')}</ul>${plan}
      <p class="hint">${esc(T('Each event\'s badge compares her place in line with how deep the same event\'s 2026 field went (LET: Q-School Category 16 players; Epson: numbers on the January priority list). Hover or tap a badge for the reason. Her numbers, categories and entry-list places refresh three times a week from the tours\' own lists; once she is on an event\'s entry list the badge shows that instead. Monday-qualifier odds are her chance of taking one of the two places once she is in the qualifier. Sponsor invitations are not counted.', 'Cada distintivo compara su puesto en la lista con lo profundo que llegó el field del mismo torneo en 2026 (LET: jugadoras de la categoría 16 de la Q-School; Epson: números de la lista de prioridad de enero). Pasa el ratón o toca un distintivo para ver el motivo. Sus números, categorías y puestos en las listas de inscritas se actualizan tres veces por semana desde las listas de los propios circuitos; cuando ya figura en la lista de un torneo, el distintivo lo muestra. La probabilidad de la previa del lunes es la de ganar una de las dos plazas una vez dentro de la previa. No se cuentan las invitaciones.'))}</p></details>`;
  }
  function drawYear(items) {
    const fig = document.getElementById('pl-year'); if (!fig) return;
    const W = Math.max(320, fig.clientWidth || 560), lanes = [...new Set(items.map((x) => x.tour))].sort((a, b) => Object.keys(TCOL).indexOf(a) - Object.keys(TCOL).indexOf(b));
    const m = { l: 52, r: 8, t: 18, b: 6 }, lh = 16, Hh = m.t + m.b + Math.max(1, lanes.length) * (lh + 4);
    const x = d3.scaleUtc().domain([Date.UTC(PL.season, 0, 1), Date.UTC(PL.season + 1, 0, 1)]).range([m.l, W - m.r]);
    let s = `<svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="${esc(T('The plan across the year', 'El plan a lo largo del año'))}">`;
    for (let i = 0; i < 12; i++) { const a = x(Date.UTC(PL.season, i, 1)); s += `<line x1="${a}" x2="${a}" y1="${m.t - 4}" y2="${Hh - m.b}" stroke="var(--rule)"/><text x="${a + 3}" y="${m.t - 6}" class="pl-ax">${esc(new Intl.DateTimeFormat(loc(), { month: 'narrow', timeZone: 'UTC' }).format(new Date(Date.UTC(PL.season, i, 2))))}</text>`; }
    lanes.forEach((t, i) => {
      const y = m.t + i * (lh + 4);
      s += `<text x="${m.l - 6}" y="${y + 12}" text-anchor="end" class="pl-ax">${esc(tshort(t))}</text>`;
      items.filter((it) => it.tour === t).forEach((it) => { const a = x(day(it.d)), b = x(day(it.end || it.d) + 864e5); s += `<rect x="${a}" y="${y}" width="${Math.max(3, b - a)}" height="${lh}" rx="2" fill="${TCOL[t]}"${it.status === 'longshot' || it.status === 'alternate' ? ' fill-opacity=".45"' : ''}><title>${esc((it.name || it.ev) + ' · ' + range(it.d, it.end))}</title></rect>`; });
    });
    if (!lanes.length) s += `<text x="${(m.l + W) / 2}" y="${m.t + 12}" text-anchor="middle" class="pl-ax">${esc(T('Picked events show here across the year', 'Aquí se verán los torneos elegidos'))}</text>`;
    fig.innerHTML = s + '</svg>';
  }
  function wire(p) {
    document.getElementById('pl-save')?.addEventListener('click',()=>save(p));
    document.getElementById('pl-import')?.addEventListener('click',async()=>{
      if(!confirm(A_.tr('Move plans from this browser to this dashboard for all approved members and remove the local copies?')))return;
      try{
        for(const x of old()){
          if(!/^p[a-z0-9-]+$/i.test(x.id)||!Array.isArray(x.items))throw Error();
          await cloud.save(x);
        }
        localStorage.removeItem(LKEY);msg='Imported to this dashboard for all approved members.';
      }catch{msg='Import incomplete. Local copies retained.';}
      render();
    });
    if(saved.has(p.id)&&!cloud?.edit)document.getElementById('pl-rm').disabled=true;
    const $$ = (sel) => document.querySelectorAll('#pl-out ' + sel);
    $$('.pl-chip').forEach((b) => b.addEventListener('click', () => { const t = b.dataset.t; if (tourOn.has(t) && tourOn.size > 1) tourOn.delete(t); else tourOn.add(t); render(); }));
    const qi = document.getElementById('pl-q');
    qi.addEventListener('input', () => { q = qi.value.trim().toLowerCase(); const pos = qi.selectionStart; render(); const n = document.getElementById('pl-q'); n.focus(); n.setSelectionRange(pos, pos); });
    $$('.pl-add').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.k, i = p.items.findIndex((x) => x.kind === 'event' && x.key === k);
      if (i >= 0) p.items.splice(i, 1); else { const e = byKey[k]; p.items.push({ kind: 'event', key: k, status: 'planned', snap: { tour: e.tour, ev: e.ev, d: e.d, end: e.end, loc: e.loc, lat: e.lat, lon: e.lon, purse: e.purse, tz: e.tz } }); }
      persist(p);
    }));
    $$('.pl-del').forEach((b) => b.addEventListener('click', () => { p.items = p.items.filter((x) => (x.kind === 'event' ? x.key : x.id) !== b.dataset.id); persist(p); }));
    $$('.pl-st').forEach((s) => s.addEventListener('change', () => { const it = p.items.find((x) => x.key === s.dataset.id); if (it) { it.status = s.value; persist(p); } }));
    $$('.pl-after select').forEach((s) => s.addEventListener('change', () => { const it = p.items.find((x) => (x.kind === 'event' ? x.key : x.id) === s.dataset.id); if (it) { if (baseOf(s.value)) it.after = s.value; else delete it.after; persist(p); } }));
    const st_ = document.getElementById('pl-start');
    if (st_) st_.addEventListener('change', () => { if (baseOf(st_.value)) p.start = st_.value; else delete p.start; persist(p); });
    const star = document.getElementById('pl-star');
    if (star) star.addEventListener('click', async () => {
      const on = !p.star;
      for (const x of plans) { if (x.id !== p.id && x.star) { x.star = false; await persist(x, true); } }
      p.star = on; persist(p);
    });
    $$('.pl-units [data-u]').forEach((b) => b.addEventListener('click', () => A_.units && A_.units.set(b.dataset.u)));
    const fly = document.getElementById('pl-fly');
    if (fly) fly.addEventListener('click', () => document.dispatchEvent(new CustomEvent('cc-fly', { detail: { plan: p.id } })));
    document.getElementById('pl-travel').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target), name = String(f.get('name') || '').trim().slice(0, 60);
      let a = String(f.get('d') || ''), b = String(f.get('end') || '');
      if (!name || !/^\d{4}-\d\d-\d\d$/.test(a) || !/^\d{4}-\d\d-\d\d$/.test(b)) return;
      if (b < a) [a, b] = [b, a];
      const pl_ = String(f.get('place') || ''), it = { kind: 'travel', id: `t${Date.now().toString(36)}`, name, d: a, end: b };
      const c_ = baseOf(pl_) || CITIES.find((x) => x.name === pl_);
      if (c_) { it.place = c_.name; it.tz = c_.tz; }
      p.items.push(it);
      persist(p);
    });
    document.getElementById('pl-plan').addEventListener('change', (e) => { curId = e.target.value; msg=''; render(); });
    const ask = (txt, def) => { try { return window.prompt(txt, def); } catch (e) { return null; } };
    const nextName = () => { const used = new Set(plans.map((x) => x.name)); for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') if (!used.has(`Plan ${c}`)) return `Plan ${c}`; return `Plan ${plans.length + 1}`; };
    document.getElementById('pl-new').addEventListener('click', () => { const n = newPlan(nextName()); plans.push(n); curId = n.id; persist(n); });
    document.getElementById('pl-copy').addEventListener('click', () => { const n = { ...newPlan(`${p.name} (${T('copy', 'copia')})`), items: JSON.parse(JSON.stringify(p.items)) }; plans.push(n); curId = n.id; persist(n); });
    document.getElementById('pl-ren').addEventListener('click', () => { const v = ask(T('Name this plan', 'Nombre del plan'), p.name); if (v && v.trim()) { p.name = v.trim().slice(0, 40); persist(p); } });
    document.getElementById('pl-rm').addEventListener('click', async (e) => {
      const b = e.currentTarget;
      if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = T('Confirm delete', 'Confirmar'); return; }
      if(saved.has(p.id)){
        try{await cloud.remove(p.id);}catch{msg='Unable to delete this plan.';render();return;}
      }
      dirty.delete(p.id);saved.delete(p.id);
      plans=plans.filter(x=>x.id!==p.id);
      if (!plans.length) plans = [newPlan('Plan A')];
      curId = plans[0].id; msg=''; render();
    });
    document.getElementById('pl-pdf').addEventListener('click', () => pdf(p));
  }

  // ---------- PDF ----------
  async function jsPDFlib() {
    if (window.jspdf) return window.jspdf.jsPDF;
    const src = document.getElementById('jspdf-src');
    if (src) { const s = document.createElement('script'); s.textContent = src.textContent; document.head.appendChild(s); }
    else await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/jspdf.umd.min.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
    return window.jspdf.jsPDF;
  }
  const ascii = (s) => String(s ?? '').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...').replace(/[^\x00-\xff]/g, '');
  async function pdf(p) {
    const m_ = document.getElementById('pl-msg');
    let JS; try { JS = await jsPDFlib(); } catch (e) { if (m_) m_.textContent = T('The PDF maker did not load here.', 'El generador de PDF no se cargó aquí.'); return; }
    const items = itemsOf(p), A = analyse(items);
    if (simOK) items.filter((x) => simable(x) && byKey[x.key] && !simmed.has(x.key)).forEach((x) => { let r = null; try { r = A_.planSim(byKey[x.key]); } catch (e) { r = null; } simmed.set(x.key, r); });
    const WV = simOK ? worthOf(items) : null;
    const doc = new JS({ orientation: 'landscape', unit: 'pt', format: 'letter' });
    const W = 792, H = 612, L = 36, R = W - 36;
    const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    const txt = (s, x, y, o) => doc.text(ascii(s), x, y, o);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.setTextColor(31, 36, 48); txt(who, L, 50);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(12); doc.setTextColor(91, 98, 112);
    txt(`${T(`${PL.season} season plan`, `Plan de la temporada ${PL.season}`)}: ${p.name}`, L, 68);
    doc.setFontSize(9); txt(`${T('Made', 'Hecho el')} ${new Intl.DateTimeFormat(loc(), { dateStyle: 'medium' }).format(new Date())}`, R, 50, { align: 'right' });
    // summary
    doc.setFontSize(10); doc.setTextColor(31, 36, 48);
    const sum = [`${A.golf.length} ${T('tournaments', 'torneos')}${A.byTour.length ? ' (' + A.byTour.map(([t, n]) => `${TSHORT[t]} ${n}`).join(', ') + ')' : ''}`, `${A.weeks} ${T('weeks of golf', 'semanas de golf')}`, `${T('longest run', 'racha más larga')} ${A.best} ${T(A.best === 1 ? 'week' : 'weeks', A.best === 1 ? 'semana' : 'semanas')}`];
    if (A.purse) sum.push(`${money(A.purse)} ${T('prize money on offer', 'en bolsas')}`);
    if (A.weeks > 1) sum.push(`${A.off} ${T(A.off === 1 ? 'week off' : 'weeks off', A.off === 1 ? 'semana libre' : 'semanas libres')}`);
    if (A.mi) sum.push(`~${distTxt(A.mi)} ${T('flown', 'de vuelo')}${A.home ? T(' (with flights home)', ' (con vuelos a casa)') : ''}`);
    if (A.flights) sum.push(`${A.flights} ${T(A.flights === 1 ? 'flight' : 'flights', A.flights === 1 ? 'vuelo' : 'vuelos')}, ~${Math.round(A.hours)} ${T('hours in the air', 'horas de vuelo')}`);
    if (A.zones) sum.push(`${A.zones} ${T('time zones crossed', 'husos cruzados')}${A.tight ? ` (${A.tight} ${T(A.tight === 1 ? 'short turnaround' : 'short turnarounds', 'con poco margen')})` : ''}`);
    const sl = doc.splitTextToSize(ascii(sum.join('  ·  ')), R - L);
    doc.text(sl, L, 90);
    let yS = (sl.length - 1) * 12, yM = 104 + yS;
    if (WV && WV.res && WV.res.length) {
      const w = [];
      if (WV.paid) w.push(`${T('expected prize money', 'premios esperados')} ${money(WV.money)} (${T('likely', 'probable')} ${money(WV.lo)}-${money(WV.hi)})`);
      if (WV.nCut) w.push(`${T('cuts made', 'cortes')} ${f1(WV.cuts)} / ${WV.nCut}`);
      w.push(`${T('top 10s', 'top 10')} ${f1(WV.top10)}`, `${T('a win', 'una victoria')} ${pct(WV.win)}`);
      if (WV.rolex != null) w.push(`${Math.round(WV.rolex)} ${T('Rolex points', 'puntos Rolex')}`);
      doc.setTextColor(91, 98, 112); doc.setFontSize(9.5);
      txt(`${T('Model', 'Modelo')}: ${w.join('  ·  ')}`, L, yM); yS += 12;
    }
    // year strip
    const lanes = [...new Set(items.map((x) => x.tour))].sort((a, b) => Object.keys(TCOL).indexOf(a) - Object.keys(TCOL).indexOf(b));
    const x0 = L + 48, x1 = R, y0 = 112 + yS, lh = 13, X = (t) => x0 + ((t - Date.UTC(PL.season, 0, 1)) / (Date.UTC(PL.season + 1, 0, 1) - Date.UTC(PL.season, 0, 1))) * (x1 - x0);
    const yEnd = y0 + 10 + Math.max(1, lanes.length) * (lh + 3);
    doc.setDrawColor(222, 225, 230); doc.setLineWidth(0.5); doc.setFontSize(8); doc.setTextColor(122, 129, 144);
    for (let i = 0; i < 12; i++) { const a = X(Date.UTC(PL.season, i, 1)); doc.line(a, y0, a, yEnd); txt(new Intl.DateTimeFormat(loc(), { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(PL.season, i, 2))), a + 2, y0 + 7); }
    lanes.forEach((t, i) => {
      const y = y0 + 10 + i * (lh + 3);
      doc.setTextColor(91, 98, 112); txt(tshort(t), x0 - 6, y + 9.5, { align: 'right' });
      items.filter((it) => it.tour === t).forEach((it) => {
        const a = X(day(it.d)), b = X(day(it.end || it.d) + 864e5), c = rgb(TCOL[t]);
        const soft = it.status === 'longshot' || it.status === 'alternate';
        doc.setFillColor(...(soft ? c.map((v) => Math.round(v + (255 - v) * 0.55)) : c)); doc.rect(a, y, Math.max(2, b - a), lh, 'F');
      });
    });
    // table
    let y = yEnd + 26;
    const cols = [[L, T('Dates', 'Fechas')], [L + 92, T('Tour', 'Circuito')], [L + 150, T('Event', 'Torneo')], [L + 430, T('Where', 'Dónde')], [L + 600, T('Status', 'Estado')]];
    const head = () => { doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(122, 129, 144); cols.forEach(([cx, t]) => txt(t.toUpperCase(), cx, y)); doc.setDrawColor(31, 36, 48); doc.setLineWidth(1); doc.line(L, y + 5, R, y + 5); y += 18; doc.setFont('helvetica', 'normal'); };
    const fit = (s, w) => { s = ascii(s); if (doc.getTextWidth(s) <= w) return s; while (s.length > 3 && doc.getTextWidth(s + '...') > w) s = s.slice(0, -1); return s.trimEnd() + '...'; };
    head();
    items.forEach((it) => {
      const c = A.clash.get(it), lg = A.legTo.get(it), hm = A.homeAfter.get(it), r_ = it.kind === 'event' ? simmed.get(it.key) : null;
      const legT = lg && lg.z ? `${lg.a.kind === 'home' ? T(`from ${lg.a.place}: `, `desde ${lg.a.place}: `) : ''}${lg.z} ${T(lg.z === 1 ? 'time zone' : 'time zones', lg.z === 1 ? 'huso' : 'husos')} ${T(lg.east ? 'east' : 'west', lg.east ? 'al este' : 'al oeste')}${lg.days != null && lg.days >= 0 ? `, ${lg.days} ${T(lg.days === 1 ? 'day' : 'days', lg.days === 1 ? 'día' : 'días')} ${T('to adjust', 'para adaptarse')}` : ''}${lg.tight ? ` (${T('short turnaround', 'poco margen')})` : ''}` : '';
      const homeT = hm ? `${T(`then home to ${hm.place}`, `luego a casa, ${hm.place}`)}${hm.leg ? ` (~${distTxt(hm.leg.mi, true)})` : ''}` : '';
      const segs = [c ? [`${T('Clashes with', 'Coincide con')} ${c.map((z) => z.name || z.ev).join(', ')}`, [154, 98, 0]] : null, r_ ? [modelTxt(r_), [110, 117, 130]] : null, legT ? [legT, lg.tight ? [154, 98, 0] : [110, 117, 130]] : null, homeT ? [homeT, [31, 91, 214]] : null].filter(Boolean);
      const rowH = segs.length ? 24 : 16;
      if (y + rowH > H - 50) { doc.addPage(); y = 50; head(); }
      if (it.kind === 'travel') { doc.setFillColor(232, 239, 253); doc.rect(L - 4, y - 11, R - L + 8, rowH, 'F'); }
      else if (c) { doc.setFillColor(255, 244, 220); doc.rect(L - 4, y - 11, R - L + 8, rowH, 'F'); }
      doc.setFontSize(9.5); doc.setTextColor(31, 36, 48);
      doc.setFont('helvetica', 'bold'); txt(range(it.d, it.end), L, y);
      doc.setFont('helvetica', 'bold'); doc.setTextColor(...rgb(TCOL[it.tour] || '#555555')); txt(tshort(it.tour), L + 92, y);
      doc.setTextColor(31, 36, 48); doc.setFont('helvetica', it.kind === 'travel' ? 'bold' : 'normal'); doc.text(fit(it.name || it.ev, 272), L + 150, y);
      doc.setFont('helvetica', 'normal'); doc.setTextColor(91, 98, 112); doc.text(fit(it.loc || '', 165), L + 430, y);
      doc.setTextColor(31, 36, 48); txt(it.kind === 'travel' ? T('Personal', 'Personal') : stLabel(it.status || 'planned'), L + 600, y);
      let sx = L + 150; const end = R;
      doc.setFontSize(8);
      segs.forEach(([t_, col], i) => {
        const room = end - sx; if (room < 30) return;
        const cap = i === 0 && segs.length > 1 ? Math.min(room, (end - L - 150) * 0.5) : room;
        const f_ = fit(t_, cap); doc.setTextColor(...col); doc.text(f_, sx, y + 10); sx += doc.getTextWidth(f_) + 12;
      });
      doc.setDrawColor(230, 232, 236); doc.setLineWidth(0.5); doc.line(L, y + rowH - 11, R, y + rowH - 11);
      y += rowH;
    });
    if (!items.length) { doc.setFontSize(10); doc.setTextColor(91, 98, 112); txt(T('Nothing in this plan yet.', 'Este plan aún está vacío.'), L, y); }
    // footer on every page
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(122, 129, 144);
      txt(T('Planning sketch: getting into each event depends on her status, rankings and the field. Announced events only; WAPT, NXXT and U.S. Women\'s Open qualifying dates are added when released. LET dates are provisional.', 'Borrador de planificación: entrar en cada torneo depende de su categoría, sus rankings y el field. Solo torneos anunciados; las fechas del WAPT, el NXXT y la clasificación del U.S. Women\'s Open se añaden cuando se publiquen. Las fechas del LET son provisionales.') + (WV && WV.res && WV.res.length ? ' ' + T('Model figures simulate each LPGA and LET event against a typical field with her current level; they assume she plays every event.', 'Las cifras del modelo simulan cada torneo del LPGA y del LET contra un field típico con su nivel actual; suponen que juega todos los torneos.') : ''), L, H - 30, { maxWidth: R - L - 40 });
      txt(`${i}/${pages}`, R, H - 26, { align: 'right' });
    }
    const slug = (v) => v.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w -]/g, '').trim().replace(/\s+/g, '-');
    const fn = `${slug(who)}-${PL.season}-${slug(p.name) || 'plan'}.pdf`;
    await saveFile(fn, doc.output('blob'), m_);
  }

  // what the flight map needs: the plans, a plan's route, and the starred plan's flights home for the season as played
  document.addEventListener('cc-units', () => { if (built) render(); });
  window.CC_PLANNER = {
    connect(api){cloud=api;render();}, receive,
    plans: () => plans.map((x) => ({ id: x.id, name: x.name, star: !!x.star })),
    route: (id) => { const x = plans.find((y) => y.id === id); return x ? routeOf(x, itemsOf(x)).pts : []; },
    starred: () => { const x = plans.find((y) => y.star); return x ? { id: x.id, name: x.name, start: baseOf(x.start), items: itemsOf(x) } : null; },
    baseOf, cityOf, season: PL.season,
  };
  // first draw when the tab opens; redraw on language change and resize
  const show = () => { if (!document.getElementById('planner') || document.getElementById('planner').hidden) return; render(); };
  document.addEventListener('click', (e) => {
    if (!e.target.closest) return;
    if (e.target.closest('.viewtabs [data-view="plan"]')) setTimeout(show, 0);
    if (e.target.closest('#lang-en, #lang-es') && built) setTimeout(render, 0);
  });
  window.addEventListener('resize', () => { if (built) { const p = cur(); drawYear(itemsOf(p)); } });
  render();
})();
