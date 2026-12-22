(function(){
  const {D,esc,setPersonal}=CC_APP, $=id=>document.getElementById('pg-'+id);
  const state={records:[],scope:'personal',analytics:false,travel:false};
  let api,filter;
  const opt=(v,t=v)=>'<option value="'+esc(v)+'">'+esc(t)+'</option>';
  const btn=(k,v)=>'<button type="button" class="chip" data-action="'+k+'">'+v+'</button>';
  const avg=xs=>xs.length?(xs.reduce((a,b)=>a+b,0)/xs.length).toFixed(2):'—';
  const summary=(k,v)=>'<div><span class="k">'+esc(k)+'</span><b>'+esc(v)+'</b></div>';
  const today=()=>{const d=new Date();return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10);};
  const field=(name,label,type='number',extra='')=>'<label>'+label+'<input name="'+name+'" type="'+type+'" '+(type==='number'?'inputmode="numeric" min="0" ':'')+extra+'></label>';
  const select=(name,label,values)=>'<label>'+label+'<select name="'+name+'">'+values.map(v=>opt(v)).join('')+'</select></label>';
  const status=s=>$('status').textContent=s;
  function edit(r={},again=false){
    const box=$('editor');box.hidden=false;
    const recent=[...new Set(state.records.map(x=>x.course))];
    const courses=[...new Set([...recent,...D.events.map(x=>x.course),...Object.keys(D.maps||{})].filter(Boolean))];
    box.innerHTML=`<form class="pg-form" id="pg-form">
      <h3>${again?'Play again':r.id?'Edit round':'Log a round'}</h3>
      <div class="pg-actions">${recent.slice(0,4).map((c,i)=>btn(i,esc(c))).join('')}</div>
      <div class="pg-form-grid mt">
      ${field('course','Course','text','list="pg-courses" maxlength="150" placeholder="Search or add a course" required')}
      ${field('date','Date','date','required')}
      ${select('holes','Holes',[18,9,...Array.from({length:17},(_,i)=>i+1).filter(i=>i!==9)])}
      ${field('score','Total score','number','class="pg-score" required')}
      ${select('kind','Round',['Practice','Casual'])}
      ${field('partners','Playing partners','text','placeholder="Separate names with commas"')}
      </div><datalist id="pg-courses">${courses.map(c=>opt(c)).join('')}</datalist>
      <details id="pg-extra"><summary>Round details · tees, format &amp; notes</summary>
      <div class="pg-form-grid">${field('tees','Tees','text')}${field('par','Total par')}${field('start','Starting hole','number','required max="18"')}${select('format','Format',['Stroke play','Scramble','Two-ball practice','Other'])}${field('location','City or location','text')}${field('lat','Latitude (optional)','text','placeholder="42.15"')}${field('lon','Longitude (optional)','text','placeholder="-88.13"')}<span class="hint pg-wide">Known courses use existing map pins. Add coordinates for a new course to include it on the travel map.</span><label class="pg-wide">Notes<textarea name="notes" maxlength="1000"></textarea></label></div></details>
      <details id="pg-advanced"><summary>Advanced stats · GIR, fairways &amp; putts</summary>
      <div class="pg-form-grid">${field('gir','Greens hit')}${field('fw','Fairways hit')}${field('fwPossible','Fairways possible')}${field('putts','Putts')}</div><p class="hint">Leave untracked stats blank. Complete hole stats replace totals.</p></details>
      <label><span><input type="checkbox" name="card"> Enter hole by hole</span></label>
      <div class="pg-hole-grid" id="pg-grid" hidden></div>
      <p role="alert" id="pg-error"></p><div class="pg-actions"><button class="btn">Save round</button>${btn('cancel','Cancel')}</div></form>`;
    const form=$('form'),el=form.elements,grid=$('grid');
    for(const [k,v] of Object.entries({start:1,holes:18,...r,date:again?today():r.date||today(),partners:(r.partners||[]).join(', ')})){
      if(el.namedItem(k)&&k!=='card'&&v!=null&&!(again&&['score','gir','putts','fw','fwPossible','notes'].includes(k)))el.namedItem(k).value=v;
    }
    const num=k=>el[k].value.trim()===''?null:+el[k].value;
    const ids=()=>Array.from({length:num('holes')},(_,i)=>i);
    function total(){
      if(!el.card.checked)return;
      for(const k of ['par','score']){
        const values=ids().map(i=>num(k+i));
        el[k].value=values.every(Boolean)?values.reduce((a,b)=>a+b,0):'';
      }
    }
    function draw(event){
      const on=el.card.checked;
      grid.hidden=!on;el.score.readOnly=el.par.readOnly=on;
      if(!on){grid.replaceChildren();return;}
      const course=el.course.value;
      const pars=D.rounds.find(x=>x.p&&(x.course||CC_APP.byId.get(x.id)?.course)===course)?.p;
      const start=num('start')||1;
      const old=new FormData(form);
      grid.innerHTML=ids().map(i=>'<div class="pg-hole"><b>Hole '+(i+start)+'</b>'+field('par'+i,'Par','number','required max="6"')+field('score'+i,'Score','number','required max="30"')+field('putts'+i,'Putts')+select('gir'+i,'GIR',['','Y','N'])+select('fw'+i,'Fairway',['','Y','N'])+'</div>').join('');
      ids().forEach(i=>{
        const h=r.card?.[i];
        for(const k of ['par','score','putts','gir','fw']){
          const input=el[k+i];
          const changePar=k==='par'&&['course','start'].includes(event?.target.name);
          input.value=changePar?(pars?.[i+start-1]??''):(old.get(k+i)??((!again||k==='par')?h?.[k]:null)??(k==='par'?pars?.[i+start-1]:'')??'');
          if(!['par','score'].includes(k))input.parentElement.className='pg-advanced-hole';
        }
      });total();
    }
    el.card.checked=!!r.card?.length;
    $('advanced').ontoggle=()=>form.classList.toggle('pg-advanced',$('advanced').open);
    for(const k of ['holes','start','course','card'])el[k].onchange=draw;
    grid.oninput=total;draw();
    form.onclick=e=>{
      const key=e.target.dataset.action;if(!key)return;
      if(key==='cancel'){box.hidden=true;box.replaceChildren();}else{el.course.value=recent[key];draw({target:el.course});}
    };
    form.onsubmit=async e=>{
      e.preventDefault();const b=e.submitter;b.disabled=true;
      try{
        const data={id:again||!r.id?'personal-'+crypto.randomUUID():r.id,partners:el.partners.value.split(','),card:[]};
        for(const k of ['course','date','kind','format','tees','location','notes'])data[k]=el[k].value;
        for(const k of ['lat','lon','holes','score','par','start','gir','fw','fwPossible','putts'])data[k]=num(k);
        if(el.card.checked)data.card=ids().map(i=>({par:num('par'+i),score:num('score'+i),gir:el['gir'+i].value||null,fw:el['fw'+i].value||null,putts:num('putts'+i)}));
        await api.save(CC_PRACTICE.validate(data));box.hidden=true;box.replaceChildren();status('Round saved.');
      }catch(err){$('error').textContent=err.code?'Save failed. Check your connection and access.':err.message;b.disabled=false;}
    };
    box.scrollIntoView({block:'start'});(r.course?el.score:el.course).focus({preventScroll:true});
  }
  $('add').onclick=()=>edit();
  $('history').onclick=async e=>{
    const k=e.target.dataset.action;if(!k||!api)return;
    const r=state.records.find(v=>v.id===e.target.closest('article').dataset.id);
    if(k==='delete'){if(confirm(CC_APP.tr('Delete this round for everyone?')))try{await api.remove(r.id);status('Round deleted.');}catch{status('Delete failed.');}}
    else edit(r,k==='again');
  };
  function log(){
    const rows=state.records,stroke=rows.filter(r=>r.format==='Stroke play');
    const rate=(k,d)=>{
      const xs=rows.filter(r=>r[k]!=null&&r[d]>0);
      return xs.length?Math.round(100*d3.sum(xs,x=>x[k])/d3.sum(xs,x=>x[d]))+'%':'—';
    };
    const means=n=>avg(stroke.filter(r=>r.holes===n).map(r=>r.score));
    $('summary').innerHTML=summary('Rounds',rows.length)+summary('18-hole avg',means(18))+summary('9-hole avg',means(9))+summary('GIR',rate('gir','holes'))+summary('Fairways',rate('fw','fwPossible'))+summary('Putts / 18',avg(rows.filter(r=>r.holes===18&&r.putts!=null).map(r=>r.putts)));
    $('history').innerHTML=rows.map(r=>`<article data-id="${r.id}"><div><strong>${r.score}</strong>${esc(r.course)}<p class="hint">${esc([r.date,r.kind,r.holes+' holes',r.tees,r.location,...r.partners].filter(Boolean).join(' · '))}</p>
      <details><summary>Details</summary>${esc([r.format,r.notes,...['par','gir','fw','putts'].filter(k=>r[k]!=null).map(k=>k+' '+r[k])].filter(Boolean).join(' · '))}
      ${r.card.map((h,i)=>'<p class="hint">'+[i+r.start,'Par '+h.par,h.score+' strokes',h.putts!=null?h.putts+' putts':'',h.gir?'GIR '+h.gir:'',h.fw?'FW '+h.fw:''].filter(Boolean).join(' · ')+'</p>').join('')}</details></div>
      ${api?'<div class="pg-round-actions">'+btn('again','Play again')+btn('edit','Edit')+btn('delete','Delete')+'</div>':''}</article>`).join('')||'<p class="hint">No rounds yet.</p>';
    $('partners').innerHTML=[...d3.rollup(rows.flatMap(r=>r.partners),a=>a.length,x=>x)].sort((a,b)=>b[1]-a[1]).map(([name,n])=>'<p>'+esc(name)+' · '+n+'</p>').join('')||'No partners recorded.';
  }
  for(const k of ['analytics','travel'])$(k).onclick=()=>{$(k).setAttribute('aria-expanded',state[k]=!state[k]);setPersonal(state);};
  const scopes=document.querySelectorAll('[data-pg-scope]');
  scopes.forEach(b=>b.onclick=()=>{
    scopes.forEach(x=>x.setAttribute('aria-pressed',x===b));state.scope=b.dataset.pgScope;setPersonal(state,true);
  });
  $('reset').onclick=()=>setPersonal(state,true);
  for(const k of ['year','month','course'])$(k).onchange=e=>{
    if(k==='course')filter.tq=e.target.value?[{k:'course',v:e.target.value}]:[];
    else filter[k]=e.target.value;
    setPersonal(state);
  };
  window.Personal={
    receive(rows,access){
      api=access;$('add').hidden=!api;
      state.records=rows.flatMap(x=>{try{return [CC_PRACTICE.validate(x)];}catch{return [];}}).sort((a,b)=>b.date.localeCompare(a.date));
      if(rows.length!==state.records.length)status('Some invalid records were skipped.');
      log();setPersonal(state);
    },
    disable(){
      api=null;state.records=[];setPersonal(null);log();$('editor').replaceChildren();$('editor').hidden=true;
    },
    filters(data,F){
      filter=F;
      $('year').innerHTML=opt('All')+[...new Set(data.events.map(x=>x.d.slice(0,4)))].sort().reverse().map(y=>opt(y)).join('');
      $('month').innerHTML=opt('All')+Array.from({length:12},(_,i)=>opt(i+1,new Date(2020,i,1).toLocaleString('en',{month:'short'}))).join('');
      $('course').innerHTML=opt('','All courses')+[...new Set(data.events.map(x=>x.course).filter(Boolean))].sort().map(c=>opt(c)).join('');
      $('year').value=F.year;$('month').value=F.month;$('course').value=F.tq[0]?.v||'';
      const ok=(d,c)=>(F.year==='All'||F.year===d.slice(0,4))&&(F.month==='All'||+F.month===+d.slice(5,7))&&(!F.tq.length||c===F.tq[0].v);
      const a=state.records.filter(r=>r.holes===18&&r.format==='Stroke play'&&ok(r.date,r.course));
      const b=D.rounds.filter(r=>{const e=CC_APP.byId.get(r.id);return e&&!r.team&&r.sc&&ok(e.d,e.course);});
      $('compare').textContent='18-hole stroke averages · Personal '+avg(a.map(r=>r.score))+' ('+a.length+') · Tournament '+avg(b.map(r=>r.sc))+' ('+b.length+')';
    }
  };
})();
