import {TimedPool} from "../reference/timed-pool.mjs";
function ok(b,m){if(!b)throw Error(m)}
const clean=Object.fromEntries(["framing_complete","body_drained","read_retired","write_retired","transport_healthy","same_origin_identity","deadline_live","keep_alive_allowed"].map(x=>[x,true]));
let cases=0;
for(let age=1;age<=4;age++)for(let idle=1;idle<=4;idle++)for(let connected=0;connected<=4;connected++)for(let wait=0;wait<=4;wait++){
  const p=new TimedPool(["a"],1,1,age,idle,10),opening=p.reserve("a",0),c=p.connected(opening,connected);
  if(connected>=age){ok(c.retirement&&!c.idle,"expired opening");ok(p.retired(c.retirement),"close receipt")}
  else {
    const now=connected+wait;const r=p.checkout(c.idle,now);
    if(now>=age||wait>=idle){ok(r.retirement&&!r.lease,"expiry");ok(p.retired(r.retirement),"close receipt")}
    else {ok(r.lease&&!r.retirement,"lease");const result=p.release(r.lease,clean,now);ok(result.idle&&!result.retirement,"clean release");ok(p.release(r.lease,clean,999)===null,"stale release");ok(p.checkout(result.idle,now).lease,"stale timestamp cannot alter clock")}
  }
  cases++;
}
const p=new TimedPool(["a","a"],2,2,5,3,2);
const a=p.reserve("a",0),b=p.reserve("a",0);
const ca=p.connected(a,1),cb=p.connected(b,1);
let rejected=false;try{p.checkout(ca.idle,0)}catch{rejected=true}ok(rejected,"rollback");
const l=p.checkout(ca.idle,1).lease;ok(l,"lease");
const r=p.release(l,clean,1);ok(r.retirement&&!r.idle,"generation exhaustion");
ok(p.snapshot().charged===2&&p.retired(r.retirement)&&p.snapshot().charged===1,"retirement accounting");
ok(p.checkout(cb.idle,1).lease,"other origin slot unaffected");
const q=new TimedPool(["a"],1,1,10,5,1);const qr=q.connected(q.reserve("a",0),1);ok(qr.retirement&&!qr.idle&&q.retired(qr.retirement),"opening generation exhausted");
console.log("PASS ticket-owned clock",cases,"histories and multi-slot/rollback checks");
