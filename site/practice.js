/* Personal rounds adapter. Never writes to CC_DATA or to a network service. */
(function (root) {
  'use strict';
  const sum = a => a.reduce((s, x) => s + x, 0);
  const integer = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const clean = (v, n) => String(v ?? '').trim().slice(0, n);
  function validate(input) {
    const r = {...input};
    r.id = clean(r.id, 80);
    r.date = clean(r.date, 10);
    r.course = clean(r.course, 150);
    r.tees = clean(r.tees, 80);
    r.notes = clean(r.notes, 1000);
    r.location = clean(r.location, 150);
    if ((r.lat!=null||r.lon!=null) && (!Number.isFinite(r.lat)||!Number.isFinite(r.lon)||Math.abs(r.lat)>90||Math.abs(r.lon)>180)) throw Error('Check latitude and longitude or leave both blank.');
    r.partners = [...new Set((Array.isArray(r.partners) ? r.partners : []).map(p => clean(p, 80)).filter(Boolean))].slice(0, 20);
    if (!/^personal-[a-zA-Z0-9-]+$/.test(r.id) || !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || !Number.isFinite(Date.parse(r.date)) || new Date(r.date).toISOString().slice(0,10) !== r.date || !r.course) throw Error('Choose a valid date and course.');
    if (!['Practice', 'Casual'].includes(r.kind) || !['Stroke play','Two-ball practice','Scramble','Other'].includes(r.format)) throw Error('Choose a round type and format.');
    if (!integer(r.holes, 1, 18) || !integer(r.start, 1, 18) || r.start + r.holes > 19) throw Error('Choose a valid range of holes.');
    if (!integer(r.score, r.holes, r.holes * 30)) throw Error('Enter a valid total score.');
    if (r.par != null && !integer(r.par, r.holes * 3, r.holes * 6)) throw Error('Enter a valid total par or leave it blank.');
    r.card = Array.isArray(r.card) ? r.card : [];
    if (r.card.length) {
      if (r.card.length !== r.holes || r.card.some(h => !integer(h.score,1,30) || !integer(h.par,3,6))) throw Error('Fill every hole score and par, or use total score only.');
      if (sum(r.card.map(h=>h.score)) !== r.score || sum(r.card.map(h=>h.par)) !== r.par) throw Error('Hole totals must match the round.');
      r.card = r.card.map(h => {
        if (h.putts != null && !integer(h.putts,0,h.score)) throw Error('Putts must be between zero and the hole score.');
        if (h.fw != null && !['Y','N'].includes(h.fw)) throw Error('Invalid fairway value.');
        if (h.gir != null && !['Y','N'].includes(h.gir)) throw Error('Invalid green value.');
        return {score:h.score, par:h.par, putts:h.putts ?? null, gir:h.gir ?? null, fw:h.par === 3 ? null : h.fw ?? null};
      });
    }
    for(const [k,max] of [['putts',r.score],['gir',r.holes],['fw',r.holes],['fwPossible',r.holes]]) if(r[k]!=null && !integer(r[k],0,max)) throw Error('Check the advanced totals.');
    if (r.fw != null && (r.fwPossible == null || r.fw > r.fwPossible)) throw Error('Enter fairways hit and opportunities.');
    if (r.card.length) {
      const all = (k, hs=r.card) => hs.length && hs.every(h=>h[k]!=null);
      const f = r.card.filter(h=>h.par!==3);
      if(all('putts')) r.putts=sum(r.card.map(h=>h.putts));
      if(all('gir')) r.gir=r.card.filter(h=>h.gir==='Y').length;
      if(all('fw', f)) {r.fw=f.filter(h=>h.fw==='Y').length; r.fwPossible=f.length;}
    }
    return r;
  }
  function adapt(records, events) {
    const byCourse = new Map();
    for (const e of events) if (e.course && (!byCourse.has(e.course) || e.ll)) byCourse.set(e.course,e);
    return records.map(r => {
      const v=byCourse.get(r.course)||{};
      const full=r.format==='Stroke play' && r.holes===18 && r.start===1;
      const e={id:r.id,d:r.date,end:r.date,dp:'day',era:r.kind,cat:r.kind,tour:r.kind,tt:r.format,ev:r.course+' · '+r.kind+' · '+r.holes+' holes',course:r.course,loc:v.loc||r.location,city:v.city||'',st:v.st||'',ctry:v.ctry||'',iso:v.iso||null,ll:v.ll||(r.lat!=null?[r.lat,r.lon]:null),pos:'',pn:null,mc:'',win:false,r:[r.score],tot:r.score,tp:r.par==null?null:r.score-r.par, lvl:full&&r.card.length?'Hole-by-hole':'Round scores',src:'Personal log',note:r.notes,personal:true,holes:r.holes};
      const round=full?{id:r.id,rn:1,sc:r.score,par:r.par,tp:e.tp,team:false,course:r.course,src:'Personal log',putts:r.putts??null,gir:r.gir??null,fairways:r.fw??null,fairways_possible:r.fwPossible??null,personal:true}:null;
      if(round&&r.card.length) {
        round.p=r.card.map(h=>h.par).join(''); round.s=r.card.map(h=>h.score).join(',');
        if(r.card.some(h=>h.putts!=null)) round.pu=r.card.map(h=>h.putts??'NA').join(',');
        if(r.card.some(h=>h.gir!=null)) round.gi=r.card.map(h=>h.gir??'-').join('');
        if(r.card.some(h=>h.fw!=null)) round.fw=r.card.map(h=>h.fw??'-').join('');
      }
      return {event:e,round};
    });
  }
  const api={validate,adapt};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  else root.CC_PRACTICE=api;
})(typeof window==='undefined'?globalThis:window);
