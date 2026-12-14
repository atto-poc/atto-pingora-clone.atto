import {PoolLedger} from "../reference/pool-ledger.mjs";
function testPool(Pool){
  let checks=0;const ok=(b,m)=>{checks++;if(!b)throw Error(m)};
  const p=new Pool(["a","a","b"],2,1,4),q=new Pool(["a"],1,1,4);
  const a=p.reserve("a"),b=p.reserve("b");ok(a&&b,"reserve");ok(p.reserve("a")===null,"origin cap");
  ok(q.connected(a)===null,"foreign");ok(p.connected({})===null,"forged");
  const ai=p.connected(a);ok(ai&&p.connected(a)===null,"opening spent");const lease=p.checkout(ai);ok(lease&&p.checkout(ai)===null,"exclusive");
  const idle=p.release(lease,true);ok(idle&&p.release(lease,true)===null,"release spent");
  const l2=p.checkout(idle);ok(l2&&p.revoke(lease)===null,"stale");const ret=p.release(l2,false);ok(ret&&p.snapshot().charged===2,"charged retirement");
  ok(p.reserve("a")===null,"no early refund");ok(!p.retired(l2),"wrong phase");ok(p.retired(ret)&&!p.retired(ret),"single receipt");
  const a2=p.reserve("a");ok(a2,"new reserve");const drains=p.shutdown();ok(drains.length===2&&p.reserve("b")===null,"seal");
  ok(p.connected(a2)===null&&p.connected(b)===null,"late connect");for(const t of drains)ok(p.retired(t),"drain");
  ok(p.snapshot().charged===0&&p.shutdown().length===0,"drained");
  const tiny=new Pool(["a"],1,1,1);const tr=tiny.connected(tiny.reserve("a"));ok(tiny.snapshot().slots[0].phase==="retiring","exhausted opening retires");ok(tiny.retired(tr)&&tiny.reserve("a")===null,"no wrap");
  for(const limits of [[0,1,1],[1,0,1],[1,1,Infinity]]){let rejected=false;try{new Pool(["a"],...limits)}catch{rejected=true}ok(rejected,"invalid limits")}
  return {checks};
}
console.log(JSON.stringify(testPool(PoolLedger)));
