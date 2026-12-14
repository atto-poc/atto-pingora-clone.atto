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

let shutdownCases=0;
for(const first of ["free","opening","idle","leased","retiring"])for(const second of ["free","opening","idle","leased","retiring"]){
  const p=new TimedPool(["a","b"],2,1,100,100,10);
  function reach(origin,phase){
    if(phase==="free")return null;
    const opening=p.reserve(origin,0);
    if(phase==="opening")return opening;
    const idle=p.connected(opening,1).idle;
    if(phase==="idle")return idle;
    const lease=p.checkout(idle,1).lease;
    return phase==="leased"?lease:p.revoke(lease,1);
  }
  // All transitions run at the same logical time after setup.
  // Reserve at time zero before either connection is completed.
  const opens=[first==="free"?null:p.reserve("a",0),second==="free"?null:p.reserve("b",0)];
  function advance(opening,phase){
    if(!opening||phase==="opening")return opening;
    const idle=p.connected(opening,1).idle;
    if(phase==="idle")return idle;
    const lease=p.checkout(idle,1).lease;
    return phase==="leased"?lease:p.revoke(lease,1);
  }
  const old=[advance(opens[0],first),advance(opens[1],second)];
  const before=p.snapshot().charged,receipts=p.shutdown(2);
  ok(receipts.length===before&&p.snapshot().charged===before,"shutdown retains charge");
  ok(p.snapshot().closed&&p.reserve("a",999)===null,"sealed admission");
  const repeated=p.shutdown(0);
  ok(repeated.every((x,i)=>x===receipts[i]),"idempotent shutdown");
  for(const t of [...opens,...old].filter(Boolean)){
    ok(p.connected(t,999)===null,"late connect");
    ok(p.checkout(t,999).lease===null,"late checkout");
    ok(p.release(t,clean,999)===null,"late release");
    ok(p.revoke(t,999)===null,"late revoke");
    if(!receipts.includes(t))ok(!p.retired(t),"stale retirement");
  }
  for(const t of receipts){ok(p.retired(t)&&!p.retired(t),"exactly once retirement")}
  ok(p.snapshot().charged===0&&p.shutdown(2).length===0,"drained");
  shutdownCases++;
}
console.log("PASS shutdown fencing",shutdownCases,"phase pairs");

let getterCalls=0,denied=0;
const sparse=Array(2);sparse[1]="a";
const accessor=["a"];Object.defineProperty(accessor,"0",{get(){getterCalls++;return "a"}});
for(const origins of [sparse,accessor]){try{new TimedPool(origins,2,2,100,100,10)}catch{denied++}}
ok(denied===2&&getterCalls===0,"reject sparse/accessor origins");
for(const observed of [Object.create(clean),Object.defineProperty({...clean},"framing_complete",{get(){getterCalls++;return true}})]){
  const p=new TimedPool(["a"],1,1,100,100,10);
  const lease=p.checkout(p.connected(p.reserve("a",0),1).idle,1).lease;
  const result=p.release(lease,observed,2);
  ok(result.retirement&&!result.idle&&p.retired(result.retirement),"untrusted observation retires connection");denied++;
}
ok(getterCalls===0,"never invoke observation getter");
console.log("PASS dense pool admission and observation records",denied);
