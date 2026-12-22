// Authentication identifies a user. Firestore rules authorize each player separately.
(async function(){
  const {D,esc,jumpTo}=CC_APP, $=id=>document.getElementById(id);
  const player=/^Caroline\b/i.test(D.player_name)?'caroline':'carolina';
  const status=s=>$('account-status').textContent=s;
  const open=()=>jumpTo('dashboard-settings');
  const trigger=$('account-open'), panel=$('account-panel');
  trigger.onclick=()=>{
    panel.hidden=!panel.hidden;
    trigger.setAttribute('aria-expanded',String(!panel.hidden));
  };
  const fail=e=>status('Could not complete that action. Check your connection and permissions. '+(e.code||''));
  const run=fn=>async e=>{e.preventDefault();try{await fn(e);}catch(err){fail(err);}};
  const button=(id,title)=>'<button class="btn" type="button" id="'+id+'">'+esc(title)+'</button>';
  status('Connecting to sign-in…');
  const link=location.href;
  if(new URL(link).searchParams.has('oobCode')) history.replaceState(null,'',location.pathname+'#about');
  // No fallback credential. A key shipped to a browser is always public.
  const apiKey = '__GOLF_FIREBASE_BROWSER_KEY__';
  if (!/^AIza[\w-]{35}$/.test(apiKey)) {
    return status('Sign-in and cloud saves are temporarily unavailable. You can still plan trips and export PDFs.');
  }
  try{
    const sdk='https://www.gstatic.com/firebasejs/11.10.0/';
    const [app,a,f]=await Promise.all(['app','auth','firestore'].map(x=>import(sdk+'firebase-'+x+'.js')));
    const project=app.initializeApp({
      apiKey,authDomain:'golf-dashboards.firebaseapp.com',
      projectId:'golf-dashboards',storageBucket:'golf-dashboards.firebasestorage.app',
      messagingSenderId:'619565544448',appId:'1:619565544448:web:3439aa8fadeb71f7e214e5'
    });
    const auth=a.getAuth(project), db=f.getFirestore(project);
    const base='players/'+player+'/', doc=path=>f.doc(db,base+path);
    let active,authorized=false,stops=[];
    function clear(){
      stops.splice(0).forEach(stop=>stop());
      $('access').replaceChildren(); $('pg-settings').hidden=true;
      if(authorized){
        document.body.hidden=true;
        location.reload();
        return true;
      }
    }
    function watch(ref,fn){
      stops.push(f.onSnapshot(ref,{includeMetadataChanges:true},snap=>{
        if(!snap.metadata.fromCache && !snap.metadata.hasPendingWrites) fn(snap);
      },err=>{fail(err);if(authorized)clear();}));
    }
    function collection(path,fn){
      watch(f.collection(db,base+path),s=>fn(s.docs.map(d=>({...d.data(),id:d.id}))));
    }
    function login(){
      $('account-open').textContent='Sign in';
      $('account').innerHTML='<h3>Private dashboard access</h3><p class="hint">Sign in to request access or open saved plans.</p><form class="pg-actions">'+button('google-login','Continue with Google')+'<input type="email" required autocomplete="email" placeholder="Email address" aria-label="Email address"><button class="chip">Email a sign-in link</button></form>';
      $('google-login').onclick=run(()=>a.signInWithPopup(auth,new a.GoogleAuthProvider()));
      $('account').querySelector('form').onsubmit=run(async e=>{
        const email=e.target.querySelector('input').value.trim();
        await a.sendSignInLinkToEmail(auth,email,{url:location.origin+location.pathname,handleCodeInApp:true});
        status('Check your inbox. Open the link and confirm your email address. Keep this tab open if you have a draft.');
      });
    }
    function manage(){
      const box=$('access');
      box.innerHTML='<h3>Manage access · '+esc(D.player_name)+'</h3><p class="hint">Viewers can read rounds and shared plans. Editors can also change them. Saved plans are visible to all approved members here.</p><form class="pg-actions"><input type="email" required placeholder="Email address" aria-label="Member email"><select aria-label="Access level"><option>viewer</option><option>editor</option></select><button class="btn">Grant access</button></form><div id="requests"></div><div id="members"></div>';
      async function decide(email,role){
        if(!email || email.includes('/'))throw Error();
        const batch=f.writeBatch(db);
        if(role==='remove')batch.delete(doc('members/'+email));
        else batch.set(doc('members/'+email),{role});
        batch.delete(doc('requests/'+email));
        await batch.commit();status('Access updated.');
      }
      box.querySelector('form').onsubmit=run(async e=>{
        const form=e.target;
        await decide(form.querySelector('input').value.trim().toLowerCase(),form.querySelector('select').value);form.reset();
      });
      for(const path of ['requests','members'])collection(path,rows=>{
        const pending=path==='requests';
        if(pending)$('account-open').textContent='Account'+(rows.length?' ('+rows.length+')':'');
        $(path).replaceChildren();
        for(const r of rows){
          const line=document.createElement('div');line.className='pg-actions';
          line.textContent=r.id+' · '+(pending?'Pending':r.role);
          for(const [key,title] of [['viewer','Viewer'],['editor','Editor'],pending?['declined','Decline']:['remove','Revoke']]){
            if(key===r.role)continue;
            const b=document.createElement('button');b.className='chip';b.textContent=title;
            b.onclick=run(()=>decide(r.id,key));line.append(b);
          }
          $(path).append(line);
        }
      });
    }
    function allow(user,role){
      authorized=true;status('Access · '+role);
      const edit=role!=='viewer', mine='users/'+user.uid, pref=doc(mine);
      $('pg-settings').hidden=false;
      $('pg-visible').onchange=run(async e=>{
        const value=e.target.checked;e.target.checked=!value;
        await f.setDoc(pref,{visible:value});
      });
      let stopRounds;
      watch(pref,s=>{
        const visible=s.data()?.visible===true;
        $('pg-visible').checked=visible;
        if(!visible){stopRounds?.();stopRounds=null;Personal.disable();return;}
        if(stopRounds)return;
        stopRounds=f.onSnapshot(f.collection(db,base+'rounds'),{includeMetadataChanges:true},snap=>{
          if(!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites)
            Personal.receive(snap.docs.map(d=>({...d.data(),id:d.id})),edit?{
              save:r=>f.setDoc(doc('rounds/'+r.id),r),remove:id=>f.deleteDoc(doc('rounds/'+id))
            }:null);
        },fail);
        stops.push(stopRounds);
      });
      if(window.CC_PLANNER){
        const path='sharedPlans';
        CC_PLANNER.connect({edit,save:p=>f.setDoc(doc(path+'/'+p.id),p),
          remove:id=>f.deleteDoc(doc(path+'/'+id))});
        collection(path,rows=>CC_PLANNER.receive(rows));
      }
    }
    async function session(user){
      if(clear())return;
      active=user;status('');
      if(!user)return login();
      $('account-open').textContent='Account';
      $('account').innerHTML='<div class="pg-actions">'+esc(user.email)+button('logout','Sign out')+'</div>';
      $('logout').onclick=run(()=>a.signOut(auth));
      if(!user.emailVerified || !user.email)return status('Verify your email to continue.');
      const email=user.email.toLowerCase();
      const admin=await f.getDocFromServer(f.doc(db,'admins',user.uid));
      if(active!==user)return;
      if(admin.exists()){
        watch(f.doc(db,'admins',user.uid),snap=>{if(!snap.exists())clear();});
        manage();allow(user,'admin');return;
      }
      let currentRole;
      watch(doc('members/'+email),s=>{
        const role=s.data()?.role;
        if(authorized)return currentRole===role?undefined:clear();
        currentRole=role;
        $('access').replaceChildren();
        if(['viewer','editor'].includes(role))return allow(user,role);
        if(role==='declined')return status('Access was declined. Contact the dashboard owner.');
        status('Approval required for '+D.player_name+'.');
        $('access').innerHTML=button('request','Request access');
        $('request').onclick=run(async()=>{
          await f.setDoc(doc('requests/'+email),{uid:user.uid});status('Request sent.');
        });
        const ref=doc('requests/'+email);
        f.getDocFromServer(ref).then(x=>{if(x.exists()&&active===user&&!authorized&&$('request')){$('access').replaceChildren();status('Awaiting approval.');}}).catch(fail);
      });
    }
    if(a.isSignInWithEmailLink(auth,link)){
      open();
      const email=prompt(CC_APP.tr('Confirm the email address that received this sign-in link'));
      if(email)try{await a.signInWithEmailLink(auth,email.trim(),link);}catch(e){alert(CC_APP.tr('Link expired or email did not match. Request a new link.'));}
    }
    a.onAuthStateChanged(auth,u=>session(u).catch(fail));
  }catch(err){status('Sign-in unavailable. Reload to retry. Public tools remain available.');}
})();
