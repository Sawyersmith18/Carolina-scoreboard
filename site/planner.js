/* ---------- season planner: build possible calendars from every announced event, add personal travel, print as PDF ----------
   Plans save to the page's own database in the Claude artifact (the same on every device that opens it), and in the
   browser everywhere else. The event list comes from scripts/planner_2027.json (announced events only). */
(function () {
  const A_ = window.CC_APP; if (!A_) return;
  const { D, esc, ES, applyLang, saveFile } = A_;
  const PL = D.planner;
  const sec = document.getElementById('planner'), tab = document.querySelector('.viewtabs [data-view="plan"]');
  if (!PL || !PL.events || !sec) return;   // app.js removes the tab and section when there is no event list
  const T = (en, es) => (A_.LANG === 'es' ? es : en);
  const TOUR = Object.fromEntries(PL.tours.map((t) => [t.key, t]));
  const TCOL = { LPGA: '#24407a', Epson: '#5a3b8c', LET: '#17655c', WAPT: '#9a4b16', NXXT: '#2a6f97', USWOQ: '#8a1c2b', TRAVEL: '#1f5bd6' };
  const TSHORT = { LPGA: 'LPGA', Epson: 'Epson', LET: 'LET', WAPT: 'WAPT', NXXT: 'NXXT', USWOQ: 'USWO Q', TRAVEL: 'Travel' };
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
  const pct = (v) => (v >= 0.995 ? '>99%' : v < 0.005 ? '<1%' : `${Math.round(v * 100)}%`);
  const weekOf = (s) => { const t = day(s), wd = (new Date(t).getUTCDay() + 6) % 7; return t - wd * 864e5; };   // Monday of that week
  // hours from UTC in a time zone on a date, daylight saving included (for the jet-lag legs)
  const offH = (tz, s) => { if (!tz) return null; try { const v = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(new Date(day(s) + 12 * 36e5)).find((x) => x.type === 'timeZoneName').value; const m = v.match(/GMT(?:([+-])(\d+)(?::(\d+))?)?/); return m ? (m[1] ? (m[1] === '-' ? -1 : 1) * (+m[2] + (+m[3] || 0) / 60) : 0) : null; } catch (e) { return null; } };
  const ZONES = [['Pacific/Honolulu', 'Honolulu'], ['America/Los_Angeles', 'Los Angeles'], ['America/Phoenix', 'Phoenix'], ['America/Denver', 'Denver'], ['America/Chicago', 'Chicago'], ['America/New_York', 'New York'], ['America/Sao_Paulo', 'São Paulo'], ['Europe/London', 'London'], ['Europe/Madrid', 'Madrid'], ['Africa/Johannesburg', 'Johannesburg'], ['Asia/Dubai', 'Dubai'], ['Asia/Kolkata', 'Delhi'], ['Asia/Bangkok', 'Bangkok'], ['Asia/Singapore', 'Singapore / Hong Kong'], ['Asia/Tokyo', 'Tokyo / Seoul'], ['Australia/Sydney', 'Sydney'], ['Pacific/Auckland', 'Auckland']];
  const zoneName = (tz) => (ZONES.find((z) => z[0] === tz) || [, tz || ''])[1];
  const placeOf = (x) => (x.kind === 'travel' ? x.name : String(x.loc || x.ev || '').split(',')[0]);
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
    res.forEach((r) => { for (let i = 0; i < N_; i++) { if (r.money) tot[i] += r.money[i]; if (r.rolex) rx[i] += r.rolex[i]; if (r.cme) cm[i] += r.cme[i]; } });
    for (let i = 0; i < N_; i++) if (res.some((r) => r.pos[i] === 1)) win++;
    const srt = Float64Array.from(tot).sort();
    const cutEv = res.filter((r) => r.hasCut);
    return Object.assign(out, { money: d3.mean(tot), lo: srt[Math.floor(0.1 * N_)], hi: srt[Math.floor(0.9 * N_)], paid: res.filter((r) => r.money).length, noPurse: res.filter((r) => !r.money).length,
      cuts: d3.sum(cutEv, (r) => r.cut), nCut: cutEv.length, noCut: res.length - cutEv.length, top10: d3.sum(res, (r) => r.top10), win: win / N_,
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
      ${prog}<p class="hint">${esc(T(`Each LPGA and LET event is simulated ${N_.toLocaleString('en-US')} times against a typical field for it, with her current level and course fit as in the Predictor. Prize money uses each tour's standard payout table, points what each finish earned in past events; the range is the middle 80% of simulated seasons. It assumes she plays every event in the plan.`, `Cada torneo del LPGA y del LET se simula ${N_.toLocaleString('es-ES')} veces contra un field típico, con su nivel actual y su encaje con el campo, como en el Predictor. Los premios usan la tabla de reparto de cada circuito y los puntos lo que dio cada puesto en torneos pasados; el rango es el 80 % central de las temporadas simuladas. Supone que juega todos los torneos del plan.`))}</p>${skip}`;
  }
  function paintWorth() {
    const box = document.getElementById('pl-worth'); if (!box) return;
    const items = itemsOf(cur());
    box.innerHTML = worthHtml(items);
    document.querySelectorAll('#pl-out .pl-model[data-k]').forEach((el) => { const r = simmed.get(el.dataset.k); el.textContent = simmed.has(el.dataset.k) ? (r ? modelTxt(r) : T('Model: no typical field to simulate', 'Modelo: sin field típico que simular')) : T('Model: simulating…', 'Modelo: simulando…'); });
  }

  // ---------- storage: the artifact's database when there is one, else this browser ----------
  let plans = [], curId = null, mode = 'local', db = null, msg = '';
  const loadLocal = () => { try { const j = JSON.parse(localStorage.getItem(LKEY) || 'null'); if (j && j.plans) { plans = j.plans; curId = j.cur; } } catch (e) { /* storage unavailable */ } };
  const saveLocal = () => { try { localStorage.setItem(LKEY, JSON.stringify({ plans, cur: curId })); return true; } catch (e) { return false; } };
  const newPlan = (name) => ({ id: `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name, items: [], updated: new Date().toISOString() });
  loadLocal();
  if (!plans.length) { const p = newPlan('Plan A'); plans = [p]; curId = p.id; }
  if (!plans.find((p) => p.id === curId)) curId = plans[0].id;
  const cur = () => plans.find((p) => p.id === curId);
  async function persist(p) {
    p.updated = new Date().toISOString();
    if (mode === 'db' && db) {
      try { await db.collection('plans').doc(p.id).set(JSON.parse(JSON.stringify(p))); msg = ''; } catch (e) { msg = T('Could not save: you may not have permission to change this page.', 'No se pudo guardar: puede que no tengas permiso para cambiar esta página.'); }
    } else if (!saveLocal()) msg = T('This browser is not keeping data, so the plan will be lost when the page closes. Download it as a PDF to keep it.', 'Este navegador no guarda datos, así que el plan se perderá al cerrar la página. Descárgalo en PDF para conservarlo.');
    render();
  }
  (async () => {
    try {
      const d_ = window.claude && window.claude.use ? await window.claude.use('db') : null;
      if (!d_) return;
      db = d_; mode = 'db';
      const timer = setTimeout(() => { msg = T('Still loading saved plans…', 'Cargando los planes guardados…'); render(); }, 10000);
      db.collection('plans').onSnapshot((snap) => {
        clearTimeout(timer); msg = '';
        const docs = snap.docs ? snap.docs : snap;
        const got = docs.map((d) => ({ id: d.id, ...(typeof d.data === 'function' ? d.data() : d.data || d) })).filter((p) => p && Array.isArray(p.items));
        if (got.length) { plans = got.sort((a, b) => (a.name || '').localeCompare(b.name || '')); if (!plans.find((p) => p.id === curId)) curId = plans[0].id; }
        render();
      }, () => { clearTimeout(timer); mode = 'local'; msg = T('Could not reach the saved plans; changes stay in this browser for now.', 'No se pudo acceder a los planes guardados; los cambios se quedan en este navegador por ahora.'); render(); });
    } catch (e) { /* this browser only */ }
  })();

  // ---------- plan maths ----------
  const itemsOf = (p) => p.items.map((it) => (it.kind === 'event' ? { ...(byKey[it.key] || it.snap || {}), ...it, tour: (byKey[it.key] || it.snap || {}).tour } : { ...it, tour: 'TRAVEL' })).filter((x) => typeof x.d === 'string').sort((a, b) => a.d.localeCompare(b.d) || (a.kind === 'travel' ? -1 : 1));
  const overlaps = (a, b) => a.d <= (b.end || b.d) && b.d <= (a.end || a.d);
  function analyse(items) {
    const golf = items.filter((x) => x.kind === 'event');
    const weeks = [...new Set(golf.map((x) => weekOf(x.d)))].sort((a, b) => a - b);
    let run = 0, best = 0, runs = [], start = null;
    weeks.forEach((w, i) => { if (i && w - weeks[i - 1] === 7 * 864e5) run++; else { if (start != null) runs.push([start, weeks[i - 1], run]); run = 1; start = w; } best = Math.max(best, run); });
    if (start != null) runs.push([start, weeks[weeks.length - 1], run]);
    let mi = 0; const gaps = new Map();
    golf.forEach((x, i) => { if (i) { const m = miles(golf[i - 1], x); if (m != null) { mi += m; gaps.set(x, m); } } });
    const clash = new Map();
    items.forEach((a, i) => items.forEach((b, j) => { if (i < j && overlaps(a, b)) { clash.set(a, [...(clash.get(a) || []), b]); clash.set(b, [...(clash.get(b) || []), a]); } }));
    const byTour = d3.rollups(golf, (v) => v.length, (x) => x.tour);
    // weeks off between her first and last event, and the longest break
    const wk = 7 * 864e5, off = weeks.length ? Math.round((weeks[weeks.length - 1] - weeks[0]) / wk) + 1 - weeks.length : 0;
    let brk = 0; weeks.forEach((w, i) => { if (i) brk = Math.max(brk, Math.round((w - weeks[i - 1]) / wk) - 1); });
    // jet lag: every move between places with a known time zone (events, and travel with one set)
    const legs = new Map(); let zones = 0, big = null;
    const placed = items.filter((x) => x.tz);
    placed.forEach((x, i) => {
      if (!i) return;
      const a = placed[i - 1], oa = offH(a.tz, a.end || a.d), ob = offH(x.tz, x.d);
      if (oa == null || ob == null) return;
      const dh = ((((ob - oa + 12) % 24) + 24) % 24) - 12, z = Math.round(Math.abs(dh));
      if (!z) return;
      const days = Math.round((day(x.d) - day(a.end || a.d)) / 864e5);
      const leg = { from: a, to: x, z, east: dh > 0, days, tight: z >= 3 && days < z };
      legs.set(x, leg); zones += z; if (!big || z > big.z) big = leg;
    });
    return { golf, weeks: weeks.length, best, long: runs.filter((r) => r[2] >= 4), mi, gaps, clash, byTour, purse: d3.sum(golf, (x) => x.purse || 0), off, brk, legs, zones, big, tight: [...legs.values()].filter((l) => l.tight).length };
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
      <div class="pl-cat">${months.map(([m, es]) => `<h4>${esc(fmtD(m + '-01', { month: 'long', year: 'numeric' }))}</h4>${es.map((e) => { const on = chosen.has(e.key), c = clashName(e); return `<div class="pl-row${on ? ' on' : ''}"><button type="button" class="pl-add" data-k="${esc(e.key)}" aria-pressed="${on}" title="${esc(on ? T('Remove from the plan', 'Quitar del plan') : T('Add to the plan', 'Añadir al plan'))}">${on ? '✓' : '+'}</button><span class="pl-d">${esc(range(e.d, e.end))}${e.tbc ? ' <span class="sub">TBC</span>' : ''}</span>${pill(e.tour)}<span class="pl-n"><b>${esc(e.ev)}</b><span class="sub">${esc(e.loc || e.course || '')}${e.purse ? ' · ' + money(e.purse) : ''}${e.type === 'limited' ? ` · <span>${esc(T('limited field', 'field limitado'))}</span>` : ''}${e.type === 'major' ? ` · <span>${esc(e.tour === 'Epson' ? T('Major Series', 'Major Series') : T('major', 'major'))}</span>` : ''}</span>${c && !on ? `<span class="pl-warn">${esc(T('Clashes with', 'Coincide con'))} ${esc(c)}</span>` : ''}</span></div>`; }).join('')}`).join('') || `<p class="hint">${esc(T('No events match.', 'Ningún torneo coincide.'))}</p>`}</div>`;
    const golfN = A.golf.length;
    const stats = `<div class="pl-stats"><div><span class="k">${esc(T('Tournaments', 'Torneos'))}</span><b>${golfN}</b><span class="s">${A.byTour.map(([t, n]) => `${esc(TSHORT[t])} ${n}`).join(' · ') || '–'}</span></div>
      <div><span class="k">${esc(T('Weeks of golf', 'Semanas de golf'))}</span><b>${A.weeks}</b><span class="s">${esc(T('longest run', 'racha más larga'))}: ${A.best} ${esc(T(A.best === 1 ? 'week' : 'weeks', A.best === 1 ? 'semana' : 'semanas'))}</span></div>
      <div><span class="k">${esc(T('Weeks off', 'Semanas libres'))}</span><b>${A.weeks ? A.off : '–'}</b><span class="s">${esc(T('between her first and last event', 'entre su primer y su último torneo'))}${A.weeks > 1 ? ` · ${esc(T('longest break', 'parón más largo'))}: ${A.brk} ${esc(T(A.brk === 1 ? 'week' : 'weeks', A.brk === 1 ? 'semana' : 'semanas'))}` : ''}</span></div>
      <div><span class="k">${esc(T('Prize money on offer', 'Bolsa en juego'))}</span><b>${A.purse ? money(A.purse) : '–'}</b><span class="s">${esc(T('total purses of the events picked', 'suma de las bolsas de los torneos elegidos'))}</span></div>
      <div><span class="k">${esc(T('Miles between events', 'Millas entre torneos'))}</span><b>${A.mi ? Math.round(A.mi).toLocaleString(loc()) : '–'}</b><span class="s">${esc(T('straight line, event to event', 'en línea recta, de torneo a torneo'))}</span></div>
      <div><span class="k">${esc(T('Time zones crossed', 'Husos horarios cruzados'))}</span><b>${A.zones || '–'}</b><span class="s">${A.big ? `${esc(T('biggest jump', 'mayor salto'))}: ${A.big.z} (${esc(placeOf(A.big.from))} → ${esc(placeOf(A.big.to))})` : esc(T('moves between venues and trips', 'cambios entre sedes y viajes'))}${A.tight ? ` · <span class="pl-tight">${A.tight} ${esc(T(A.tight === 1 ? 'short turnaround' : 'short turnarounds', A.tight === 1 ? 'con poco margen' : 'con poco margen'))}</span>` : ''}</span></div></div>
      ${simOK ? '<div id="pl-worth"></div>' : ''}`;
    const TB = A_.travelByTz;
    const hist = TB && TB.length && A.zones ? `<p class="hint">${esc(T('Her first rounds after a move so far, against her usual level (+ is better):', 'Sus primeras vueltas tras un viaje hasta ahora, frente a su nivel habitual (+ es mejor):'))} ${TB.map((b) => `${esc(T(b.k, b.k.replace('time zones', 'husos')))} <b>${esc(A_.signed(b.sg, 2))}</b> (${b.n})`).join(' · ')}.${TB.some((b) => b.n < 15 && /3|6/.test(b.k)) ? ' ' + esc(T('Few long trips yet, so the bigger moves are rough.', 'Aún hay pocos viajes largos, así que los saltos grandes son orientativos.')) : ''}</p>` : '';
    const list = items.length ? `<div class="pl-list">${items.map((x) => {
      const id = x.kind === 'event' ? x.key : x.id, c = A.clash.get(x), g = A.gaps.get(x), lg = A.legs.get(x);
      const gp = [g ? `${T('about', 'unas')} ${Math.round(g).toLocaleString(loc())} ${T('miles', 'millas')}` : '', lg ? `${lg.z} ${T(lg.z === 1 ? 'time zone' : 'time zones', lg.z === 1 ? 'huso horario' : 'husos horarios')} ${T(lg.east ? 'east' : 'west', lg.east ? 'al este' : 'al oeste')}` : '', lg ? (lg.days >= 0 ? `${lg.days} ${T(lg.days === 1 ? 'day' : 'days', lg.days === 1 ? 'día' : 'días')} ${T('to adjust', 'para adaptarse')}` : T('dates overlap', 'fechas solapadas')) : '', lg && lg.tight ? T('short turnaround', 'poco margen') : ''].filter(Boolean);
      return `${gp.length ? `<div class="pl-gap${lg && lg.tight ? ' tight' : ''}">↓ ${esc(gp.join(' · '))}</div>` : ''}<div class="pl-item${x.kind === 'travel' ? ' trav' : ''}${c ? ' clash' : ''}"><span class="pl-d">${esc(range(x.d, x.end))}</span>${pill(x.tour)}<span class="pl-n"><b>${esc(x.name || x.ev)}</b>${x.loc ? `<span class="sub">${esc(x.loc)}</span>` : x.kind === 'travel' && x.tz ? `<span class="sub">${esc(zoneName(x.tz))}</span>` : ''}${simOK && simable(x) && byKey[x.key] ? `<span class="pl-model" data-k="${esc(x.key)}"></span>` : ''}${c ? `<span class="pl-warn">${esc(T('Clashes with', 'Coincide con'))} ${esc(c.map((y) => y.name || y.ev).join(', '))}</span>` : ''}</span>${x.kind === 'event' ? `<select class="pl-st" data-id="${esc(id)}" aria-label="${esc(T('Status', 'Estado'))}">${STATUS.map(([k]) => `<option value="${k}"${(x.status || 'planned') === k ? ' selected' : ''}>${esc(stLabel(k))}</option>`).join('')}</select>` : '<span class="pl-sp"></span>'}<button type="button" class="pl-del" data-id="${esc(id)}" title="${esc(T('Remove', 'Quitar'))}" aria-label="${esc(T('Remove', 'Quitar'))}">×</button></div>`;
    }).join('')}</div>${A.legs.size ? `<p class="hint pl-note">${esc(T('Time zones use each venue\'s local time on those dates. "Short turnaround" marks a move of 3 or more time zones with fewer days than time zones before the next start (a common rule of thumb is about a day to adjust per time zone).', 'Los husos usan la hora local de cada sede en esas fechas. "Poco margen" marca un cambio de 3 o más husos con menos días que husos antes del siguiente torneo (una regla habitual es un día de adaptación por huso).'))}</p>` : ''}${A.long.length ? `<p class="hint pl-note">${esc(T('Long stretches:', 'Rachas largas:'))} ${A.long.map((r) => `${esc(range(iso(r[0]), iso(r[1] + 6 * 864e5)))} (${r[2]} ${esc(T('weeks in a row', 'semanas seguidas'))})`).join('; ')}.</p>` : ''}` : `<p class="hint">${esc(T('Nothing picked yet. Add events from the list, or add personal travel below.', 'Aún no hay nada. Añade torneos de la lista o un viaje personal abajo.'))}</p>`;
    const travel = `<form class="pl-travel" id="pl-travel"><h4>${esc(T('Add personal travel', 'Añadir un viaje personal'))}</h4><label>${esc(T('What', 'Qué'))} <input name="name" maxlength="60" placeholder="${esc(T('e.g. Japan trip', 'p. ej. viaje a Japón'))}" required></label><label>${esc(T('From', 'Desde'))} <input type="date" name="d" min="${PL.season}-01-01" max="${PL.season + 1}-01-31" required></label><label>${esc(T('To', 'Hasta'))} <input type="date" name="end" min="${PL.season}-01-01" max="${PL.season + 1}-01-31" required></label><label>${esc(T('Time zone (optional)', 'Huso horario (opcional)'))} <select name="tz"><option value="">${esc(T('Not set', 'Sin indicar'))}</option>${ZONES.map(([z, n]) => `<option value="${esc(z)}">${esc(n)}</option>`).join('')}</select></label><button type="submit">${esc(T('Add', 'Añadir'))}</button></form>`;
    const saveTxt = mode === 'db' ? T('Plans save to this page, so they are here on any device that opens it.', 'Los planes se guardan en esta página, así que están en cualquier dispositivo que la abra.') : T('Plans save in this browser on this device.', 'Los planes se guardan en este navegador, en este dispositivo.');
    box.innerHTML = `<div class="pl-bar"><label>${esc(T('Plan', 'Plan'))} <select id="pl-plan">${plans.map((x) => `<option value="${esc(x.id)}"${x.id === curId ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
        <button type="button" id="pl-new">${esc(T('New', 'Nuevo'))}</button><button type="button" id="pl-copy">${esc(T('Copy', 'Copiar'))}</button><button type="button" id="pl-ren">${esc(T('Rename', 'Renombrar'))}</button><button type="button" id="pl-rm">${esc(T('Delete', 'Borrar'))}</button>
        <button type="button" id="pl-pdf" class="pl-pdf">${esc(T('Download PDF', 'Descargar PDF'))}</button></div>
      <p class="hint" id="pl-msg">${esc(msg || saveTxt)}</p>
      <div class="pl-grid"><div class="pl-left"><h3>${esc(T('Announced 2027 events', 'Torneos anunciados de 2027'))}</h3>${catalog}</div>
      <div class="pl-right"><h3>${esc(p.name)}</h3>${stats}${hist}<div class="pl-year" id="pl-year"></div>${list}${travel}</div></div>`;
    drawYear(items);
    paintWorth(); queueSims(items);
    wire(p);
    if (A_.LANG === 'es') applyLang(box);
    built = true;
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
    if (!lanes.length) s += `<text x="${(m.l + W) / 2}" y="${m.t + 12}" text-anchor="middle" class="pl-ax">${esc(T('Picked events show here across the year', 'Los torneos elegidos aparecen aquí a lo largo del año'))}</text>`;
    fig.innerHTML = s + '</svg>';
  }
  function wire(p) {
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
    document.getElementById('pl-travel').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target), name = String(f.get('name') || '').trim().slice(0, 60);
      let a = String(f.get('d') || ''), b = String(f.get('end') || '');
      if (!name || !/^\d{4}-\d\d-\d\d$/.test(a) || !/^\d{4}-\d\d-\d\d$/.test(b)) return;
      if (b < a) [a, b] = [b, a];
      const tz = String(f.get('tz') || ''), it = { kind: 'travel', id: `t${Date.now().toString(36)}`, name, d: a, end: b };
      if (ZONES.some((z) => z[0] === tz)) it.tz = tz;
      p.items.push(it);
      persist(p);
    });
    document.getElementById('pl-plan').addEventListener('change', (e) => { curId = e.target.value; if (mode !== 'db') saveLocal(); render(); });
    const ask = (txt, def) => { try { return window.prompt(txt, def); } catch (e) { return null; } };
    const nextName = () => { const used = new Set(plans.map((x) => x.name)); for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') if (!used.has(`Plan ${c}`)) return `Plan ${c}`; return `Plan ${plans.length + 1}`; };
    document.getElementById('pl-new').addEventListener('click', () => { const n = newPlan(nextName()); plans.push(n); curId = n.id; persist(n); });
    document.getElementById('pl-copy').addEventListener('click', () => { const n = { ...newPlan(`${p.name} (${T('copy', 'copia')})`), items: JSON.parse(JSON.stringify(p.items)) }; plans.push(n); curId = n.id; persist(n); });
    document.getElementById('pl-ren').addEventListener('click', () => { const v = ask(T('Name this plan', 'Nombre del plan'), p.name); if (v && v.trim()) { p.name = v.trim().slice(0, 40); persist(p); } });
    document.getElementById('pl-rm').addEventListener('click', async (e) => {
      const b = e.currentTarget;
      if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = T('Confirm delete', 'Confirmar'); return; }
      plans = plans.filter((x) => x.id !== p.id);
      if (mode === 'db' && db) { try { await db.collection('plans').doc(p.id).delete(); } catch (err) { msg = T('Could not delete: you may not have permission to change this page.', 'No se pudo borrar: puede que no tengas permiso para cambiar esta página.'); } }
      if (!plans.length) plans = [newPlan('Plan A')];
      curId = plans[0].id; if (mode !== 'db') saveLocal(); render();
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
    if (A.mi) sum.push(`~${Math.round(A.mi).toLocaleString(loc())} ${T('miles between events', 'millas entre torneos')}`);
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
      const c = A.clash.get(it), lg = A.legs.get(it), r_ = it.kind === 'event' ? simmed.get(it.key) : null;
      const legT = lg ? `${lg.z} ${T(lg.z === 1 ? 'time zone' : 'time zones', lg.z === 1 ? 'huso' : 'husos')} ${T(lg.east ? 'east' : 'west', lg.east ? 'al este' : 'al oeste')}${lg.days >= 0 ? `, ${lg.days} ${T(lg.days === 1 ? 'day' : 'days', lg.days === 1 ? 'día' : 'días')} ${T('to adjust', 'para adaptarse')}` : ''}${lg.tight ? ` (${T('short turnaround', 'poco margen')})` : ''}` : '';
      const segs = [c ? [`${T('Clashes with', 'Coincide con')} ${c.map((z) => z.name || z.ev).join(', ')}`, [154, 98, 0]] : null, r_ ? [modelTxt(r_), [110, 117, 130]] : null, legT ? [legT, lg.tight ? [154, 98, 0] : [110, 117, 130]] : null].filter(Boolean);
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
