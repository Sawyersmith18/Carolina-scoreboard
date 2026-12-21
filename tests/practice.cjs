const assert = require('node:assert/strict');
const {validate,adapt} = require('../site/practice.js');
const example = {id:'personal-test',course:'Test',date:'2026-12-20',format:'Stroke play',kind:'Practice',start:1,holes:18,score:72,par:72};
const card = Array.from({length:18},()=>({score:4,par:4,putts:2,gir:'Y',fw:'N'}));
const r=validate({...example,card,partners:['Alex','Alex','']});
assert.deepEqual(r.partners,['Alex']);
assert.deepEqual([r.gir,r.fw,r.fwPossible,r.putts],[18,0,18,36]);
const partial=validate({...example,card:[{score:4,par:4},...card.slice(1)]});
assert.equal(partial.putts,undefined);
const events=Object.freeze([Object.freeze({course:'Test',ll:[41,-88]})]);
const [full,nine,fun]=adapt([r,validate({...example,holes:9,score:35,par:36}),validate({...example,format:'Scramble'})],events);
assert.equal(full.round.sc,72);
assert.equal(full.round.p,'4'.repeat(18));
assert.deepEqual(full.event.ll,[41,-88]);
assert.equal(nine.round,null);
assert.equal(fun.round,null);
for (const invalid of [{date:'2026-02-30'},{score:0},{score:73,card},{fw:12,fwPossible:10},{lat:92,lon:0},{start:10},{holes:0}]) {
  assert.throws(()=>validate({...example,...invalid}));
}
