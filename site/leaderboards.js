/* Results-only leaderboard dialog. Uses the shared dashboard's typography, colors and table styles. */
(() => {
  const D = window.CC_DATA, boards = D && D.leaderboards;
  const tbody = document.querySelector('#t-results tbody');
  if (!boards || !tbody || !Object.keys(boards).length) return;
  const events = new Map(D.events.map(e => [e.id, e]));
  const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const t = (en, es) => document.documentElement.lang === 'es' ? es : en;
  const css = document.createElement('style');
  css.textContent = `
    #t-results .lb-link{font:inherit;color:inherit;cursor:pointer;text-decoration:underline;text-decoration-color:var(--red);text-underline-offset:3px;background:none;border:0;padding:0;text-align:left}
    #t-results .lb-link:hover{color:var(--red)}
    #lb-dialog{box-sizing:border-box;width:min(760px,calc(100% - 24px));max-height:calc(100dvh - 24px);padding:0;border:1px solid var(--rule);border-radius:6px;background:var(--plate);color:var(--ink);overflow:auto;box-shadow:0 14px 48px #0004}
    #lb-dialog::backdrop{background:#0008}
    #lb-dialog .lb-inner{padding:clamp(12px,2vw,20px)}
    #lb-dialog .lb-head{display:flex;gap:12px;justify-content:space-between;align-items:flex-start}
    #lb-dialog h2{font:600 clamp(20px,3vw,26px)/1.2 var(--serif);margin:0}
    #lb-dialog .lb-meta{color:var(--muted);font-size:13px;margin:5px 0 8px}
    #lb-dialog .lb-tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0 12px}
    #lb-dialog .lb-tools input{flex:1;min-width:130px}
    #lb-dialog .lb-scroll{position:relative;max-height:min(495px,58dvh);overflow:auto;border:1px solid var(--rule);border-radius:4px;overscroll-behavior:contain}
    #lb-dialog table{border-collapse:separate;border-spacing:0;min-width:100%;width:max-content}
    #lb-dialog th{position:sticky;top:0;background:var(--plate);z-index:1}
    #lb-dialog td{padding:8px;white-space:nowrap}
    #lb-dialog .lb-self td{background:color-mix(in srgb,var(--gold) 19%,var(--plate));font-weight:700}
    #lb-dialog .lb-self td:first-child{box-shadow:inset 3px 0 var(--red)}
    #lb-dialog .lb-foot{margin:9px 0 0;font-size:12px;color:var(--muted);overflow-wrap:anywhere}
    #lb-dialog .lb-close{flex-shrink:0}
    @media(max-width:520px){#lb-dialog .lb-scroll{max-height:54dvh}#lb-dialog td{padding:7px}#lb-dialog .lb-inner{padding:12px}}
  `;
  document.head.append(css);
  const dialog = document.createElement('dialog');
  dialog.id = 'lb-dialog';
  dialog.setAttribute('aria-labelledby','lb-title');
  document.body.append(dialog);
  let opener = null;
  dialog.addEventListener('close', () => { if (opener?.isConnected) opener.focus(); });
  dialog.addEventListener('click', e => { if (e.target === dialog) { const b = dialog.getBoundingClientRect(); if(e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) dialog.close(); } });
  function enhance() {
    for (const tr of tbody.querySelectorAll('tr[data-id]')) {
      if (!boards[tr.dataset.id]) continue;
      const name = tr.querySelector('td.ev > div:first-child');
      if (!name || name.querySelector('.lb-link')) continue;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'lb-link'; b.textContent = name.textContent;
      b.dataset.leaderboard = tr.dataset.id; b.setAttribute('aria-haspopup','dialog');
      name.replaceChildren(b);
    }
  }
  new MutationObserver(enhance).observe(tbody,{childList:true,subtree:true});
  enhance();
  tbody.addEventListener('click', e => {
    const btn = e.target.closest('[data-leaderboard]');
    if (btn) { opener=btn; open(btn.dataset.leaderboard); }
  });
  function open(id) {
    const b = boards[id], e = events.get(id); if (!b || !e) return;
    const roundNums = [...new Set(b.rows.flatMap(r=>Object.keys(r[3]||{}).map(Number)))].sort((a,b)=>a-b);
    // A one-round board needs only Total, avoiding a duplicate score column.
    const rcols = roundNums.length > 1 ? roundNums : [];
    const partial = b.coverage === 'partial';
    const count = b.rows.length;
    const date = e.d ? new Date(e.d+'T12:00:00').toLocaleDateString(document.documentElement.lang==='es'?'es-ES':'en-US',{year:'numeric',month:'short',day:'numeric'}) : '';
    dialog.innerHTML = `<div class="lb-inner"><div class="lb-head"><div><h2 id="lb-title">${h(e.ev)}</h2><p class="lb-meta">${h([date,e.course,e.loc].filter(Boolean).join(' · '))}</p></div><button type="button" class="btn lb-close" autofocus>${t('Close','Cerrar')}</button></div>
      <div class="lb-tools"><span class="pill ${partial?'miss':'hole'}">${partial?t('Partial leaderboard','Clasificación parcial'):t('Complete leaderboard','Clasificación completa')}</span><span class="lb-meta">${count} ${t('documented players','jugadoras documentadas')}</span></div>
      <div class="lb-tools"><input type="search" aria-label="${t('Search players','Buscar jugadoras')}" placeholder="${t('Search players','Buscar jugadoras')}" autocomplete="off">${b.rows.some(r=>r[4])?`<button type="button" class="btn lb-jump">${h(t('Find '+D.player_name,'Ver '+D.player_name))}</button>`:''}</div>
      <div class="lb-scroll" tabindex="0" aria-label="${t('Leaderboard scores','Resultados')}"><table><thead><tr><th>${t('Pos','Puesto')}</th><th>${t('Player','Jugadora')}</th>${rcols.map(n=>`<th class="n">R${n}</th>`).join('')}<th class="n">${t('Total','Total')}</th></tr></thead><tbody></tbody></table></div>
      <p class="lb-foot">${partial?t('Only documented scores are shown; missing positions remain blank.','Solo se muestran resultados documentados; los puestos desconocidos quedan en blanco.') : ''} ${rcols.length?t('Totals are the sum of recorded rounds.','Los totales suman las vueltas registradas.') : ''} ${b.source?h(t('Source: ','Fuente: ')+b.source):''}</p></div>`;
    const search = dialog.querySelector('input'), scroll=dialog.querySelector('.lb-scroll'), rows=scroll.querySelector('tbody');
    function draw() {
      const q = search.value.toLowerCase().trim();
      const filtered = b.rows.filter(r=>r[0].toLowerCase().includes(q));
      rows.innerHTML = filtered.length ? filtered.map(r=>`<tr${r[4]?' class="lb-self"':''}><td>${h(r[1]||'—')}</td><td>${h(r[0])}</td>${rcols.map(n=>`<td class="n">${h(r[3][n]??'—')}</td>`).join('')}<td class="n">${h(r[2]??'—')}</td></tr>`).join('') : `<tr><td colspan="${rcols.length+3}">${t('No matching players','No hay coincidencias')}</td></tr>`;
      scroll.scrollTop=0;
    }
    search.addEventListener('input',draw);
    dialog.querySelector('.lb-close').addEventListener('click',()=>dialog.close());
    dialog.querySelector('.lb-jump')?.addEventListener('click',()=>{search.value='';draw();const row=rows.querySelector('.lb-self'); if(row) scroll.scrollTop=Math.max(0,row.offsetTop-60);});
    draw(); dialog.showModal();
  }
})();
