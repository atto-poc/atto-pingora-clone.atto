import assert from "node:assert/strict";
import {PoolLedger} from "../reference/pool-ledger.mjs";
import {checkoutLive,releaseObserved} from "../reference/pool-policy.mjs";
const fields=["framing_complete","body_drained","read_retired","write_retired","transport_healthy","same_origin_identity","deadline_live","keep_alive_allowed"];
let checks=0;
for(let mask=0;mask<256;mask++){
  const p=new PoolLedger(["a"],1,1,10), idle=p.connected(p.reserve("a"));
  const {lease}=checkoutLive(p,idle,1,0,0,10,5);assert(lease);
  const o=Object.fromEntries(fields.map((f,i)=>[f,Boolean(mask&(1<<i))]));
  const next=releaseObserved(p,lease,o,2,0,10,5);assert(next);
  assert.equal(p.snapshot().slots[0].phase,mask===255?"idle":"retiring");
  assert.equal(releaseObserved(p,lease,o,2,0,10,5),null);
  if(mask!==255){assert.equal(p.reserve("a"),null);assert(p.retired(next))}
  checks++;
}
for(const [now,opened,lastIdle,age,idle] of [[5,0,0,10,5],[10,0,9,10,5],[0,1,1,10,5],[2,0,0,0,5]]){
  const p=new PoolLedger(["a"],1,1), t=p.connected(p.reserve("a"));
  const expired=checkoutLive(p,t,now,opened,lastIdle,age,idle);assert.equal(expired.lease,null);assert(expired.retirement);assert.equal(p.snapshot().charged,1);assert(p.retired(expired.retirement));checks++;
}
const p=new PoolLedger(["a"],1,1),opening=p.reserve("a"),idle=p.connected(opening),{lease}=checkoutLive(p,idle,1,0,0,10,5);
assert(lease);for(const wrong of [opening,idle,lease,{}])assert.deepEqual(checkoutLive(p,wrong,99,0,0,10,5),{lease:null,retirement:null});
assert.equal(p.snapshot().slots[0].phase,"leased");
const clean=Object.fromEntries(fields.map(f=>[f,true]));
const retirement=releaseObserved(p,lease,clean,10,0,10,5);assert(retirement);assert.equal(p.snapshot().slots[0].phase,"retiring");assert(p.retired(retirement));
console.log("PASS pool-policy composition",checks+1,"histories");
