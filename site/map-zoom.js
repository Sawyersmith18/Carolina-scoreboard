/* Free zoom and pan for the "Where she has played" map (loaded by index.html after app.js).
   Each time app.js redraws the map (new SVG in #fig-map) this attaches d3.zoom on top of the map's own fit:
   + / − buttons, pinch, or Ctrl/⌘ + scroll zoom in up to 24x; drag pans once zoomed; ⟲ goes back.
   Pins keep their size, so a clump of courses spreads apart as you zoom in.
   Picking a course inside the same state or country keeps the zoom, so you can work through a clump. */
(() => {
  const fig = document.getElementById('fig-map');
  if (!fig || !window.d3) return;
  const css = document.createElement('style');
  css.textContent = '.mapzoom{position:absolute;right:8px;top:8px;display:flex;flex-direction:column;align-items:flex-end;gap:4px;z-index:4}' +
    '.mapzoom button{width:36px;height:36px;border:1px solid var(--rule);border-radius:6px;background:var(--plate);color:var(--ink);' +
    'font:600 20px/1 var(--sans);cursor:pointer;box-shadow:0 1px 3px rgba(0,0,0,.15)}.mapzoom button:hover{border-color:var(--ink)}' +
    '.mapzoom button[hidden],.mapzoom .zh[hidden]{display:none}.mapzoom .zh{font:500 11px/1.2 var(--sans);color:var(--muted);text-align:right;' +
    'background:color-mix(in srgb,var(--plate) 85%,transparent);padding:2px 5px;border-radius:4px;white-space:nowrap}' +
    '#fig-map svg.zoomed{cursor:grab}#fig-map svg.zoomed:active{cursor:grabbing}';
  document.head.appendChild(css);
  // the map's current translate + scale, read from the SVG itself (d3 writes it as scale(k) or scale(k,k))
  const parse = (g) => {
    const m = g.node() && g.node().transform.baseVal.consolidate();
    return m ? { x: m.matrix.e, y: m.matrix.f, k: m.matrix.a } : { x: 0, y: 0, k: 1 };
  };
  const same = (a, b) => a && b && Math.abs(a.k - b.k) < 1e-6 && Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01;
  let seen = null;
  let last = null;   // { pins, base, u } of the previous map, so a redraw of the same area keeps the zoom
  const attach = () => {
    const svgEl = fig.querySelector('svg');
    if (!svgEl || svgEl === seen) return;
    seen = svgEl;
    const svg = d3.select(svgEl), land = svg.select('g.land'), pinsG = svg.select('g.pins');
    const pins = () => pinsG.selectAll(':scope > g');
    const vb = svgEl.viewBox.baseVal, W = vb.width || svgEl.clientWidth, H = vb.height || svgEl.clientHeight;
    const key = pins().data().map((p) => p.k).sort().join('|');
    const start = parse(land);
    const carry = last && last.u.k > 1.001 && last.pins === key && same(last.base, start) ? last.u : null;
    let base = carry ? start : null;   // the map's own fit (world, region or state), read once its zoom animation is over
    const me = { pins: key, base, u: d3.zoomIdentity };
    last = me;
    const ctl = document.createElement('div');
    ctl.className = 'mapzoom';
    ctl.innerHTML = '<button type="button" data-z="in" aria-label="Zoom in" title="Zoom in">+</button>' +
      '<button type="button" data-z="out" aria-label="Zoom out" title="Zoom out">−</button>' +
      '<button type="button" data-z="reset" aria-label="Reset zoom" title="Back to the full view" hidden>⟲</button>' +
      '<span class="zh" hidden>Drag to move</span>';
    const zoomed = () => d3.zoomTransform(svgEl).k > 1.001;
    const apply = (u) => {
      if (!base) base = me.base = parse(land);
      me.u = u;
      const t = { k: u.k * base.k, x: u.x + u.k * base.x, y: u.y + u.k * base.y };
      land.interrupt().attr('transform', `translate(${t.x},${t.y}) scale(${t.k})`);
      pins().interrupt().attr('transform', (p) => `translate(${t.x + t.k * p.x},${t.y + t.k * p.y})`);
      const z = u.k > 1.001;
      ctl.querySelector('[data-z=reset]').hidden = !z;
      ctl.querySelector('.zh').hidden = !z;
      svgEl.classList.toggle('zoomed', z);
    };
    const zoom = d3.zoom()
      .scaleExtent([1, 24])
      .extent([[0, 0], [W, H]])
      .translateExtent([[0, 0], [W, H]])
      // scroll zooms only with Ctrl/⌘ (a trackpad pinch sends that); one finger or a mouse drag only pans once zoomed in,
      // so the page still scrolls normally over the map and a click still picks a state
      .filter((e) => {
        if (e.type === 'wheel') return e.ctrlKey || e.metaKey;
        if (e.type === 'touchstart') return e.touches.length > 1 || zoomed();
        return !e.button && zoomed();
      })
      // a trackpad pinch sends many small steps; one notch of Ctrl + mouse wheel is capped at about 1.4x so it is not jumpy
      .wheelDelta((e) => Math.max(-0.5, Math.min(0.5, -e.deltaY * (e.deltaMode === 1 ? 0.05 : e.deltaMode ? 1 : 0.002) * (e.ctrlKey ? 10 : 1))))
      .on('start', () => { if (!base) base = me.base = parse(land); })
      .on('zoom', (e) => apply(e.transform));
    svg.call(zoom).on('dblclick.zoom', null).style('touch-action', 'pan-y');
    if (carry) svg.call(zoom.transform, d3.zoomIdentity.translate(carry.x, carry.y).scale(carry.k));
    ctl.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      e.stopPropagation();
      if (b.dataset.z === 'reset') svg.transition().duration(300).call(zoom.transform, d3.zoomIdentity);
      else svg.transition().duration(250).call(zoom.scaleBy, b.dataset.z === 'in' ? 2 : 0.5);
    });
    fig.appendChild(ctl);
  };
  new MutationObserver(attach).observe(fig, { childList: true });
  attach();
})();
