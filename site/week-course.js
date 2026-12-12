/* "The week ahead" as a course card: the next event, each course she may play (designer, year, par,
   length, a short history and the big events it has hosted), the forecast once it is within range and
   the usual weather for those dates. Data comes from scripts/week_ahead.py (next starts + scripts/course_library.json),
   embedded by build_site.py as window.WEEK_AHEAD. */
(() => {
  // WEEK_AHEAD is one card or the next few (scripts/week_ahead.py); show the first whose 'until' date has not passed
  const today = new Date().toISOString().slice(0, 10);
  const W = [].concat(window.WEEK_AHEAD || []).find((w) => !w.until || w.until >= today), host = document.getElementById('wk-out');
  if (!W || !host) return;
  // append: keep the dashboard's own week-ahead card and add the course card under it
  if (W.none) { if (!W.append) host.innerHTML = `<div class="empty">${String(W.none === true ? 'No start announced yet.' : W.none).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</div>`; return; }
  if (W.append && !(W.courses || []).length) return;   // nothing to add under the dashboard's own card
  let box = host;
  if (W.append) { box = document.createElement('div'); box.className = 'card'; box.id = 'wk-course'; box.style.marginTop = '12px'; host.after(box); }
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const css = document.createElement('style');
  css.textContent = '.wc-head{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px 20px;align-items:baseline;margin-bottom:6px}' +
    '.wc-head b{font-size:22px}.wc-k{font:500 12px/1.2 var(--cond);text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}' +
    '.wc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;margin:12px 0}' +
    '.wc-c{border:1px solid var(--rule);border-radius:6px;padding:12px;background:var(--paper)}.wc-c h4{margin:0 0 4px;font-size:16px}' +
    '.wc-c .wc-meta{font-size:12px;color:var(--muted);margin-bottom:6px}.wc-c p{margin:4px 0;font-size:13.5px;line-height:1.45}' +
    '.wc-c ul{margin:6px 0 0;padding-left:18px;font-size:13px}.wc-wx{display:flex;flex-wrap:wrap;gap:10px 28px;margin:8px 0}' +
    '.wc-wx b{display:block;font-size:18px}.wc-note{font-size:13.5px;line-height:1.5;margin:6px 0}';
  document.head.appendChild(css);
  const d0 = new Date(W.start + 'T12:00:00'), d1 = new Date(W.end + 'T12:00:00');
  const days = Math.ceil((d0 - new Date()) / 864e5);
  const fmt = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const when = days > 1 ? `in ${days} days` : days === 1 ? 'tomorrow' : days >= -2 ? 'this week' : 'finished';
  const head = W.append   // under the dashboard's own card: no second title or forecast
    ? `<div class="wc-head"><div><span class="wc-k">The course · ${esc(W.event)}</span></div></div>`
    : `<div class="wc-head"><div><span class="wc-k">${esc(W.label || 'Next start')} · ${esc(W.tour)}</span><br><b>${esc(W.event)}</b></div>
      <div class="wc-k">${esc(W.place)} · ${fmt(d0)}–${fmt(d1)} · ${when}</div></div>`;
  box.innerHTML = `${head}
    ${W.format || W.first ? `<p class="wc-note">${esc(W.format || '')}${W.first ? ' ' + esc(W.first) : ''}</p>` : ''}
    <div class="wc-wx" id="wc-wx"><div${W.append ? ' hidden' : ''}><span class="wc-k">Forecast</span><b>–</b><span class="wc-k">${days > 15 ? 'about two weeks before the start' : 'loading…'}</span></div><div id="wc-norm"><span class="wc-k">Usual for these dates</span><b>–</b><span class="wc-k">loading…</span></div></div>
    <div class="wc-grid">${(W.courses || []).map((c) => `<div class="wc-c"><h4>${esc(c.name)}</h4>
      <div class="wc-meta">${esc([c.designer, c.opened && 'opened ' + c.opened, c.par && 'par ' + c.par, c.length].filter(Boolean).join(' · '))}</div>
      <p>${esc(c.summary)}</p>${(c.events || []).length ? `<div class="wc-k" style="margin-top:6px">Big events here</div><ul>${c.events.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
      ${c.src ? `<p class="wc-meta" style="margin-top:6px"><a href="${esc(c.src)}" target="_blank" rel="noopener">source</a></p>` : ''}</div>`).join('')}</div>
    ${W.next ? `<p class="wc-note"><b>Then:</b> ${esc(W.next)}</p>` : ''}
    ${W.append ? '' : '<div id="wk-watch"></div>'}
    ${(W.sources || []).length ? `<p class="hint">Sources: ${W.sources.map(([t, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`).join(' · ')}</p>` : ''}`;
  // her tee times and playing partners (raw/next_tee.json, from scripts/let_manual.py) in the dashboard's own watch guide
  if (!W.append && window.CC_APP && window.CC_APP.watch) window.CC_APP.watch({ d: W.start, tour: W.tour, ev: W.event });
  const F = (t) => Math.round(t * 9 / 5 + 32), mph = (k) => Math.round(k / 1.609);
  const nrounds = Math.round((d1 - d0) / 864e5) + 1;
  if (!W.append && days <= 15 && days >= -nrounds) {
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${W.lat}&longitude=${W.lon}&daily=temperature_2m_max,temperature_2m_min,wind_speed_10m_max,precipitation_sum&timezone=auto&forecast_days=16`)
      .then((r) => r.json()).then((j) => {
        const ix = j.daily.time.map((t, i) => (t >= W.start && t <= W.end ? i : -1)).filter((i) => i >= 0);
        if (!ix.length) return;
        const hi = Math.max(...ix.map((i) => j.daily.temperature_2m_max[i])), lo = Math.min(...ix.map((i) => j.daily.temperature_2m_min[i]));
        const wind = Math.max(...ix.map((i) => j.daily.wind_speed_10m_max[i])), rain = ix.reduce((s, i) => s + (j.daily.precipitation_sum[i] || 0), 0);
        document.querySelector('#wc-wx > div').innerHTML = `<span class="wc-k">Forecast</span><b>${F(hi)}°F high · ${F(lo)}°F low</b><span class="wc-k">wind up to ${mph(wind)} mph · ${rain < 0.5 ? 'dry' : rain.toFixed(1) + ' mm rain'}</span>`;
      }).catch(() => { document.querySelector('#wc-wx > div').innerHTML = '<span class="wc-k">Forecast</span><b>–</b><span class="wc-k">not reachable from this page</span>'; });
  }
  // the usual weather for the same dates over the last ten years
  const yr = d0.getFullYear(), md0 = W.start.slice(5), md1 = W.end.slice(5);
  fetch(`https://archive-api.open-meteo.com/v1/archive?latitude=${W.lat}&longitude=${W.lon}&start_date=${yr - 10}-01-01&end_date=${yr - 1}-12-31&daily=temperature_2m_max,temperature_2m_min,wind_speed_10m_max,precipitation_sum&timezone=auto`)
    .then((r) => r.json()).then((j) => {
      const ix = j.daily.time.map((t, i) => (t.slice(5) >= md0 && t.slice(5) <= md1 ? i : -1)).filter((i) => i >= 0);
      if (!ix.length) throw new Error('no days');
      const avg = (k) => ix.reduce((s, i) => s + (j.daily[k][i] || 0), 0) / ix.length;
      const wet = ix.filter((i) => j.daily.precipitation_sum[i] >= 1).length / ix.length;
      document.getElementById('wc-norm').innerHTML = `<span class="wc-k">Usual for these dates</span><b>${F(avg('temperature_2m_max'))}°F high · ${F(avg('temperature_2m_min'))}°F low</b><span class="wc-k">wind ${mph(avg('wind_speed_10m_max'))} mph on average · rain on ${Math.round(wet * 100)}% of days (${yr - 10}–${yr - 1})</span>`;
    }).catch(() => { document.getElementById('wc-norm').innerHTML = '<span class="wc-k">Usual for these dates</span><b>–</b><span class="wc-k">not reachable from this page</span>'; });
})();
