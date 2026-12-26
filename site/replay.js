/* Win-probability replay, margins and "one shot better", from scripts/replay.py (window.REPLAY).
   Adds two sections after "Finish against the field". Uses d3, tipShow/tipHide, byId and focusEvent from app.js. */
(() => {
  const R = window.REPLAY; if (!R || !(R.events || []).length) return;
  // app.js keeps its helpers inside a block, so they come through window.CC_APP
  const A_ = window.CC_APP || {};
  const tipShow = A_.tipShow || (() => {}), tipHide = A_.tipHide || (() => {}), byId = A_.byId || new Map(), focusEvent = A_.focusEvent || (() => {});
  const EV = R.events, kept = () => (A_.inCur ? EV.filter((e) => A_.inCur(e.e)) : EV);   // the events the page's filters keep
  const es = () => A_.LANG === 'es';
  const t = (en, sp) => (es() && sp != null ? sp : en);
  const h = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const sgn = (v) => (v > 0 ? '+' + v : String(v));
  const pct = (v) => (v == null ? '–' : v >= 99.95 ? '100%' : v > 0 && v < 0.1 ? '<0.1%' : v.toFixed(v < 10 ? 1 : 0) + '%');
  const dlabel = (d) => { try { return new Date(d + 'T12:00:00').toLocaleDateString(es() ? 'es-ES' : 'en-US', { month: 'short', year: 'numeric' }); } catch (e) { return d; } };
  const open = (id) => { try { const e = byId.get(id); if (e) focusEvent(e); } catch (x) { /* not on this page */ } };

  const css = document.createElement('style');
  css.textContent = '.rp-bar{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;margin-bottom:8px}.rp-bar select{font:500 13px/1.2 var(--sans);padding:5px 8px;border:1px solid var(--rule);border-radius:6px;background:var(--plate);color:var(--ink);max-width:100%}' +
    '.rp-leg{display:flex;gap:14px;flex-wrap:wrap;font:500 12px var(--cond);text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}.rp-leg i{display:inline-block;width:18px;height:3px;vertical-align:middle;margin-right:5px;border-radius:2px}' +
    '.rp-lines path{fill:none;stroke-width:2.4}.rp-win{stroke:var(--red)}.rp-top{stroke:var(--gold-ink)}.rp-cut{stroke:var(--muted);stroke-dasharray:5 4}' +
    '.mg-dot{cursor:pointer;stroke:var(--plate);stroke-width:1}.mg-in{fill:var(--ink)}.mg-out{fill:var(--plate);stroke:var(--red);stroke-width:2}.mg-zero{stroke:var(--ink);stroke-width:1.5}' +
    '.ob-list{display:grid;gap:4px;margin-top:6px}.ob-row{display:grid;grid-template-columns:minmax(0,1fr) 120px 54px;gap:8px;align-items:center;font-size:13px}.ob-row span.b{height:10px;background:var(--gold-ink);border-radius:2px;display:block}.ob-row .n{text-align:right;font-variant-numeric:tabular-nums}';
  document.head.appendChild(css);

  const anchor = document.getElementById('field') || document.getElementById('events');
  if (!anchor) return;
  const s1 = document.createElement('section'); s1.className = 'sec'; s1.id = 'replay';
  const s2 = document.createElement('section'); s2.className = 'sec'; s2.id = 'margins';
  anchor.after(s1); s1.after(s2);
  if (A_.refresh) setTimeout(A_.refresh, 0);   // put them on the Vs the field tab with the rest

  /* ---------------- 1. win-probability replay ---------------- */
  const withRp = EV.filter((e) => (e.rp || []).length);
  let pick = (() => {   // default: the most recent event with hole-by-hole checkpoints, else the latest
    const hol = withRp.filter((e) => e.rp.length >= 18 * Math.min(2, e.rounds));
    return (hol.length ? hol[hol.length - 1] : withRp[withRp.length - 1] || {}).e;
  })();
  function drawReplay() {
    const e = withRp.find((x) => x.e === pick); if (!e || !s1.querySelector('#rp-fig')) return;
    const fig = s1.querySelector('#rp-fig'), out = s1.querySelector('#rp-out');
    const pts = e.rp, holeLevel = pts.length > e.rounds * 2;
    const W = fig.clientWidth || 900, H = 320, m = { l: 46, r: 14, t: 16, b: 34 };
    const xi = (p) => (p[0] - 1) * 18 + p[1];
    const x = d3.scaleLinear().domain([0, Math.max(...pts.map(xi))]).range([m.l, W - m.r]);
    const y = d3.scaleLinear().domain([0, 100]).range([H - m.b, m.t]);
    const line = (k) => d3.line().defined((p) => p[k] != null).x((p) => x(xi(p))).y((p) => y(p[k]));
    const start = [[1, 0, null, null, null, null]];
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${h(t('Her chance to win, finish top 10 and make the cut through the event', 'Su probabilidad de ganar, acabar top 10 y pasar el corte durante el torneo'))}">`;
    [0, 25, 50, 75, 100].forEach((v) => { svg += `<line class="gl" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${v}%</text>`; });
    for (let r = 1; r <= e.rounds; r++) {
      const a = x((r - 1) * 18), b = x(r * 18);
      if (r > 1) svg += `<line class="gl" x1="${a}" x2="${a}" y1="${m.t}" y2="${H - m.b}" style="stroke-dasharray:none"/>`;
      svg += `<text class="lab" x="${(a + b) / 2}" y="${H - 10}" text-anchor="middle">${t('Round', 'Vuelta')} ${r}</text>`;
    }
    if (e.cut_after) svg += `<text class="lab" x="${x(e.cut_after * 18) - 4}" y="${m.t + 10}" text-anchor="end">${t('Cut', 'Corte')}</text>`;
    // before a shot: everyone level
    const first = pts[0], n = e.n || 100;
    const p0 = [1, 0, +(100 / n).toFixed(1), Math.min(100, +(1000 / n).toFixed(1)), e.cut_after ? +(100 * Math.min(1, (e.made || n) / n)).toFixed(1) : null, null];
    const series = [p0, ...pts];
    svg += `<g class="rp-lines">${e.cut_after ? `<path class="rp-cut" d="${line(4)(series.filter((p) => p[0] <= e.cut_after))}"/>` : ''}<path class="rp-top" d="${line(3)(series)}"/><path class="rp-win" d="${line(2)(series)}"/></g>`;
    svg += `<line id="rp-hair" x1="0" x2="0" y1="${m.t}" y2="${H - m.b}" style="stroke:var(--muted);opacity:0"/><rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}" fill="transparent" id="rp-hit"/>`;
    fig.innerHTML = svg + '</svg>';
    const hit = fig.querySelector('#rp-hit'), hair = fig.querySelector('#rp-hair');
    hit.addEventListener('pointermove', (evt) => {
      const r = fig.querySelector('svg').getBoundingClientRect(); const px = ((evt.clientX - r.left) / r.width) * W;
      const p = series.reduce((a, b) => (Math.abs(x(xi(b)) - px) < Math.abs(x(xi(a)) - px) ? b : a));
      hair.setAttribute('x1', x(xi(p))); hair.setAttribute('x2', x(xi(p))); hair.style.opacity = 0.6;
      const when = p[1] === 0 ? t('Before the first shot', 'Antes del primer golpe') : p[1] === 18 ? t(`After round ${p[0]}`, `Tras la vuelta ${p[0]}`) : t(`Round ${p[0]}, after hole ${p[1]}`, `Vuelta ${p[0]}, tras el hoyo ${p[1]}`);
      tipShow(fig, evt, `<b>${h(when)}</b>${p[5] ? `<span>${t('Position', 'Posición')} ${p[5]}${p[1] && p[1] < 18 ? t(' (everyone after the same holes)', ' (todas tras los mismos hoyos)') : ''}</span>` : ''}<br>${t('Win', 'Ganar')} <b style="display:inline">${pct(p[2])}</b> · ${t('Top 10', 'Top 10')} <b style="display:inline">${pct(p[3])}</b>${p[4] != null ? ` · ${t('Cut', 'Corte')} <b style="display:inline">${pct(p[4])}</b>` : ''}`);
    });
    hit.addEventListener('pointerleave', () => { hair.style.opacity = 0; tipHide(fig); });
    // the story in three numbers
    const live = pts.slice(0, -1);
    const peak = live.length ? live.reduce((a, b) => (b[3] > a[3] ? b : a)) : pts[0];
    const peakW = live.length ? live.reduce((a, b) => (b[2] > a[2] ? b : a)) : pts[0];
    let swing = null, prev = p0;
    pts.forEach((p) => { const k = p[4] != null && prev[4] != null ? 4 : 3; const d = p[k] - prev[k]; if (!swing || Math.abs(d) > Math.abs(swing.d)) swing = { p, d, k }; prev = p; });
    const at = (p) => (p[1] === 18 ? t(`after round ${p[0]}`, `tras la vuelta ${p[0]}`) : t(`R${p[0]}, hole ${p[1]}`, `V${p[0]}, hoyo ${p[1]}`));
    out.innerHTML = `<div class="ministats">
      <div><span class="k">${t('Finish', 'Puesto')}</span><b>${h(e.pos || '–')}</b><span class="s">${h(e.ev)} · ${e.n} ${t('players', 'jugadoras')}</span></div>
      <div><span class="k">${t('Best top-10 chance', 'Mejor opción de top 10')}</span><b>${pct(peak[3])}</b><span class="s">${h(at(peak))}</span></div>
      <div><span class="k">${t('Best win chance', 'Mejor opción de ganar')}</span><b>${pct(peakW[2])}</b><span class="s">${h(at(peakW))}</span></div>
      ${swing ? `<div><span class="k">${t('Biggest single swing', 'Mayor cambio de una vez')}</span><b>${sgn(Math.round(swing.d))} pts</b><span class="s">${h((swing.k === 4 ? t('cut chance, ', 'opción de corte, ') : t('top-10 chance, ', 'opción de top 10, ')) + at(swing.p))}</span></div>` : ''}</div>
      <p class="hint">${holeLevel ? t('Hole by hole: every player is compared after the same number of holes, whatever their tee time.', 'Hoyo a hoyo: se compara a todas tras el mismo número de hoyos, sea cual sea su hora de salida.') : t('Round by round: hole-by-hole cards for the whole field are not stored for this event.', 'Vuelta a vuelta: no hay tarjetas hoyo a hoyo de todo el field para este torneo.')} <a href="#" id="rp-open">${t('Open the event', 'Abrir el torneo')}</a></p>`;
    out.querySelector('#rp-open').addEventListener('click', (ev2) => { ev2.preventDefault(); open(e.e); });
  }
  let wanted = pick;   // her own choice, kept while a filter hides it
  function renderReplay() {
    const list = kept().filter((e) => (e.rp || []).length);
    if (list.length) { const w = list.find((e) => e.e === wanted), hol = list.filter((e) => e.rp.length >= 18 * Math.min(2, e.rounds)); pick = (w || hol[hol.length - 1] || list[list.length - 1]).e; }
    const opts = [...list].reverse().map((e) => `<option value="${h(e.e)}"${e.e === pick ? ' selected' : ''}>${h(`${e.d.slice(0, 4)} · ${e.ev} · ${e.pos || '–'}${e.rp.length > e.rounds * 2 ? '' : ' ' + t('(by round)', '(por vuelta)')}`)}</option>`).join('');
    s1.innerHTML = `<h2>${t('How the week unfolded', 'Cómo se desarrolló la semana')}</h2>
      <p class="note">${t("Her live chance to win, to finish in the top 10 and to make the cut, after every hole where the whole field's cards are stored, or after every round. It's a scoreboard-only model: from any point everyone is treated as equally good, and each player's remaining holes get the same luck, taken from how spread out that event's scores were. So the line shows how the scoreboard moved, not how good she is. Before the first shot everyone is level; the last point is what happened.", 'Su probabilidad en directo de ganar, acabar top 10 y pasar el corte, tras cada hoyo cuando hay tarjetas de todo el field, o tras cada vuelta. Es un modelo solo de marcador: desde cualquier punto todas se consideran igual de buenas y los hoyos que faltan tienen la misma suerte, medida por lo repartidos que estuvieron los resultados de ese torneo. Así la línea muestra cómo se movió el marcador, no cuánto vale ella. Antes del primer golpe todas están igualadas; el último punto es lo que pasó.')}</p>
      <div class="card">${list.length ? '' : `<div class="empty">${t('No event with the whole field stored in this filter.', 'Ningún torneo con el field completo en este filtro.')}</div></div>`}`;
    if (!list.length) return;
    s1.querySelector('.card').innerHTML = `<div class="rp-bar"><label>${t('Event', 'Torneo')} <select id="rp-ev">${opts}</select></label>
      <div class="rp-leg"><span><i style="background:var(--red)"></i>${t('Win', 'Ganar')}</span><span><i style="background:var(--gold-ink)"></i>${t('Top 10', 'Top 10')}</span><span><i style="background:var(--muted)"></i>${t('Make the cut', 'Pasar el corte')}</span></div></div>
      <div class="fig" id="rp-fig" style="min-height:320px"></div><div id="rp-out"></div>`;
    s1.querySelector('#rp-ev').addEventListener('change', (ev) => { pick = wanted = ev.target.value; drawReplay(); });
    drawReplay();
  }

  /* ---------------- 2. margins and one shot better ---------------- */
  let mSeason = 'all';
  function drawMargins() {
    const fig = s2.querySelector('#mg-fig'), sum = s2.querySelector('#mg-sum'); if (!fig) return;
    const ev = kept().filter((e) => mSeason === 'all' || e.season === mSeason);
    const lanes = [['cut', t('Cut line', 'Línea de corte')], ['top10', t('Top 10', 'Top 10')], ['win', t('Winning score', 'Ganadora')]];
    const W = fig.clientWidth || 900, lh = 70, m = { l: 120, r: 20, t: 22, b: 30 }, H = m.t + lanes.length * lh + m.b, lim = 10;
    const x = d3.scaleLinear().domain([-lim, lim]).range([m.l, W - m.r]);
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${h(t('Strokes inside or outside the cut line, the top 10 and the winning score at each event', 'Golpes dentro o fuera del corte, del top 10 y del resultado ganador en cada torneo'))}">`;
    [-10, -5, 0, 5, 10].forEach((v) => { svg += `<line class="gl" x1="${x(v)}" x2="${x(v)}" y1="${m.t}" y2="${H - m.b}"${v === 0 ? ' style="stroke:var(--ink);stroke-dasharray:none;opacity:.5"' : ''}/><text x="${x(v)}" y="${H - 10}" text-anchor="middle">${v === 0 ? t('on the number', 'justo') : (v > 0 ? '+' : '') + v + (Math.abs(v) === 10 ? '+' : '')}</text>`; });
    svg += `<text class="lab" x="${x(-lim)}" y="${m.t - 8}">${t('← short by', '← le faltaron')}</text><text class="lab" x="${x(lim)}" y="${m.t - 8}" text-anchor="end">${t('to spare →', 'de margen →')}</text>`;
    const dots = [];
    lanes.forEach(([k, label], i) => {
      const cy = m.t + i * lh + lh / 2;
      svg += `<text class="lab" x="${m.l - 10}" y="${cy + 4}" text-anchor="end">${h(label)}</text>`;
      const pts = ev.filter((e) => e.mg && e.mg[k] != null);
      const bins = d3.group(pts, (e) => Math.max(-lim, Math.min(lim, e.mg[k])));
      bins.forEach((arr, v) => arr.forEach((e, j) => { const off = (j % 2 ? 1 : -1) * Math.ceil(j / 2) * 7; dots.push({ e, k, v: e.mg[k], cx: x(v), cy: cy + Math.max(-lh / 2 + 6, Math.min(lh / 2 - 6, off)) }); }));
    });
    dots.forEach((d, i) => { svg += `<circle class="mg-dot ${d.v >= 0 ? 'mg-in' : 'mg-out'}" data-i="${i}" cx="${d.cx.toFixed(1)}" cy="${d.cy.toFixed(1)}" r="5"/>`; });
    fig.innerHTML = svg + '</svg>';
    fig.querySelectorAll('circle[data-i]').forEach((c) => {
      const d = dots[+c.dataset.i];
      const txt = d.k === 'cut' ? (d.v >= 0 ? t(`Made the cut with ${d.v} to spare`, `Pasó el corte con ${d.v} de margen`) : t(`Missed the cut by ${-d.v}`, `Falló el corte por ${-d.v}`))
        : d.k === 'top10' ? (d.v >= 0 ? t(`Inside the top 10 by ${d.v}`, `Dentro del top 10 por ${d.v}`) : t(`${-d.v} outside the top 10`, `A ${-d.v} del top 10`))
          : d.v > 0 ? t(`Won by ${d.v}`, `Ganó por ${d.v}`) : d.v === 0 ? t('Tied for the lowest total', 'Empatada en el mejor total') : t(`${-d.v} behind the winner`, `A ${-d.v} de la ganadora`);
      c.addEventListener('pointerenter', (evt) => tipShow(fig, evt, `<b>${h(d.e.ev)}</b><span>${h(dlabel(d.e.d))} · ${h(d.e.pos || '')}</span><br>${h(txt)}`));
      c.addEventListener('pointerleave', () => tipHide(fig));
      c.addEventListener('click', () => open(d.e.e));
    });
    const cnt = (k, f) => ev.filter((e) => e.mg && e.mg[k] != null && f(e.mg[k])).length;
    sum.innerHTML = `<div><span class="k">${t('Missed the cut by 1 or 2', 'Falló el corte por 1 o 2')}</span><b>${cnt('cut', (v) => v < 0 && v >= -2)}</b><span class="s">${t('of', 'de')} ${cnt('cut', (v) => v < 0)} ${t('missed cuts', 'cortes fallados')}</span></div>
      <div><span class="k">${t('Made it on the number', 'Pasó justo')}</span><b>${cnt('cut', (v) => v === 0)}</b><span class="s">${t('right on the cut line', 'en la misma línea de corte')}</span></div>
      <div><span class="k">${t('1–2 shots outside the top 10', 'A 1–2 golpes del top 10')}</span><b>${cnt('top10', (v) => v < 0 && v >= -2)}</b><span class="s">${t('of', 'de')} ${cnt('top10', () => true)} ${t('events', 'torneos')}</span></div>
      <div><span class="k">${t('Within 3 of the winner', 'A 3 o menos de la ganadora')}</span><b>${cnt('win', (v) => v >= -3)}</b><span class="s">${t('including wins', 'incluidas victorias')}</span></div>`;
    // one shot better
    const ob = s2.querySelector('#ob-out');
    const fin = ev.filter((e) => e.ob && e.ob.gain);
    const k1 = (k) => ({
      places: d3.sum(fin, (e) => e.ob.gain[k - 1]),
      cuts: ev.filter((e) => e.mg && e.mg.cut != null && e.mg.cut < 0 && e.mg.cut >= -k).length,
      top10: ev.filter((e) => e.mg && e.mg.top10 != null && e.mg.top10 < 0 && e.mg.top10 >= -k).length,
      lead: ev.filter((e) => e.mg && e.mg.win != null && e.mg.win < 0 && e.mg.win >= -k).length,
      pts: d3.sum(fin, (e) => (e.ob.pts ? e.ob.pts[k - 1] : 0)), hasPts: fin.some((e) => e.ob.pts),
    });
    const rows = [1, 2, 3].map(k1);
    const top = [...fin].sort((a, b) => b.ob.gain[0] - a.ob.gain[0]).slice(0, 8);
    const mx = Math.max(1, ...top.map((e) => e.ob.gain[0]));
    ob.innerHTML = `<table class="mini-t"><thead><tr><th>${t('Fewer strokes in every event', 'Golpes menos en cada torneo')}</th><th class="n">${t('Places gained', 'Puestos ganados')}</th><th class="n">${t('Extra cuts', 'Cortes de más')}</th><th class="n">${t('Extra top 10s', 'Top 10 de más')}</th><th class="n">${t('Tied for the lead', 'Empatada en cabeza')}</th>${rows[0].hasPts ? `<th class="n">${t('Rolex points', 'Puntos Rolex')}</th>` : ''}</tr></thead>
      <tbody>${rows.map((r, i) => `<tr><td>${i + 1} ${t(i ? 'strokes' : 'stroke', i ? 'golpes' : 'golpe')}</td><td class="n"><b>${r.places}</b></td><td class="n">${r.cuts}</td><td class="n">${r.top10}</td><td class="n">${r.lead}</td>${r.hasPts ? `<td class="n">${r.pts.toFixed(2)}</td>` : ''}</tr>`).join('')}</tbody></table>
      <p class="hint">${t(`Across ${ev.length} events with the whole field stored${mSeason === 'all' ? '' : ' in ' + mSeason}. Places gained are summed over the events she finished; extra cuts count the cuts missed by that many strokes or fewer.`, `En ${ev.length} torneos con el field completo${mSeason === 'all' ? '' : ' en ' + mSeason}. Los puestos ganados se suman en los torneos que terminó; los cortes de más cuentan los cortes fallados por esos golpes o menos.`)}${rows[0].hasPts ? ' ' + t('Rolex points use each event\'s own points table, where it is stored.', 'Los puntos Rolex usan la tabla de puntos de cada torneo, cuando está guardada.') : ''}</p>
      <h3 class="mt">${t('Where one shot was worth the most places', 'Dónde un golpe valía más puestos')}</h3>
      <div class="ob-list">${top.map((e) => `<div class="ob-row"><span>${h(e.d.slice(0, 4) + ' · ' + e.ev)} <span class="s" style="color:var(--muted)">(${h(e.pos)})</span></span><span><span class="b" style="width:${(100 * e.ob.gain[0]) / mx}%"></span></span><span class="n">+${e.ob.gain[0]}</span></div>`).join('')}</div>`;
  }
  function renderMargins() {
    const seasons = [...new Set(kept().map((e) => e.season))].sort(), any = seasons.length > 0;
    if (!seasons.includes(mSeason)) mSeason = 'all';
    s2.innerHTML = `<h2>${t('Margins: how close it was', 'Márgenes: lo cerca que estuvo')}</h2>
      <p class="note">${t('Every event with the whole field stored, placed by how many strokes she was inside or outside three lines: the cut, the top-10 total and the winning total. Filled dots right of the centre line cleared it; open dots on the left fell short by that many. Click a dot to open the event.', 'Cada torneo con el field completo, situado según los golpes que estuvo dentro o fuera de tres líneas: el corte, el total del top 10 y el total ganador. Los puntos rellenos a la derecha de la línea central la superaron; los huecos de la izquierda se quedaron a esos golpes. Pulsa un punto para abrir el torneo.')}</p>
      ${any ? '' : `<div class="card"><div class="empty">${t('No event with the whole field stored in this filter.', 'Ningún torneo con el field completo en este filtro.')}</div></div>`}`;
    if (!any) return;
    s2.insertAdjacentHTML('beforeend', `<div class="card"><div class="seg" role="group" id="mg-season">${['all', ...seasons].map((s) => `<button type="button" data-s="${h(s)}" aria-pressed="${mSeason === s}">${s === 'all' ? t('All', 'Todo') : h(s)}</button>`).join('')}</div>
      <div class="fig" id="mg-fig" style="min-height:262px"></div><div class="ministats" id="mg-sum"></div></div>
      <div class="card mt2"><h3>${t('One shot better', 'Un golpe mejor')}</h3><p class="hint" style="margin-top:0">${t('What one, two or three fewer strokes in each event would have changed, against the same fields.', 'Lo que habrían cambiado uno, dos o tres golpes menos en cada torneo, contra los mismos rivales.')}</p><div id="ob-out"></div></div>`);
    s2.querySelectorAll('#mg-season button').forEach((b) => b.addEventListener('click', () => { mSeason = b.dataset.s; s2.querySelectorAll('#mg-season button').forEach((x) => x.setAttribute('aria-pressed', x === b)); drawMargins(); }));
    drawMargins();
  }

  const renderAll = () => { renderReplay(); renderMargins(); };
  renderAll();
  let lastKey = kept().map((e) => e.e).join();
  document.addEventListener('cc-filters', () => { const k = kept().map((e) => e.e).join(); if (k !== lastKey) { lastKey = k; renderAll(); } });
  let lastW = 0;
  new ResizeObserver(() => { const w = s1.clientWidth; if (Math.abs(w - lastW) > 20) { lastW = w; drawReplay(); drawMargins(); } }).observe(s1);
  ['lang-en', 'lang-es'].forEach((id) => { const b = document.getElementById(id); if (b) b.addEventListener('click', () => setTimeout(renderAll, 0)); });
})();
