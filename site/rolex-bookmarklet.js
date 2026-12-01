(async () => {
  if (!/rolexrankings\.com$/.test(location.hostname)) { alert('Open www.rolexrankings.com first, then click this bookmark again.'); return; }
  const j = async (u) => (await fetch(u)).json();
  const L = await j('/core/rankings/list?count=3000');
  const rows = L.list.items.filter((i) => i.rank).map((i) => [`${i.name_first} ${i.name_last}`.trim(), i.country_code, i.rank, i.points_average]);
  const det = await j('/core/player/detail?count=300&id=12313');
  const her = det.list.items.map((i) => ({ id: i.id, name: i.name, tour: i.tour, year: i.year, week: i.week_num, pos: i.pos, points: i.points || 0, rank_after: i.rank_after }));
  const events = {};
  for (const h of her) { const e = await j(`/core/event/detail?count=300&id=${h.id}`); events[h.id] = { name: e.event.tournament_name, tour: e.event.tour, start: e.event.start_date, end: e.event.end_date, points: e.list.items.map((i) => [i.sort_pos, i.pos, i.points || 0]) }; }
  const snap = { week: L.week.publish_date, source: 'Rolex Rankings (browser)', rows, player: det.player, her, events };
  const gz = new Blob([JSON.stringify(snap)]).stream().pipeThrough(new CompressionStream('gzip'));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await new Response(gz).blob());
  a.download = `rolex_snapshot_${snap.week}.json.gz`;
  document.body.appendChild(a); a.click();
  alert(`Saved ${a.download}: ${rows.length} players, her ${her.length} ranked events. Put it in the repo's raw/rolex_inbox folder and push.`);
})();
