import {PoolLedger} from "../reference/pool-ledger.mjs";
function differential(Pool){
  // Independent abstract integer phase table. Replay histories against fresh ledgers.
  const max=3,initial={closed:false,slots:[{p:"free",g:0},{p:"free",g:0}]};
  const key=s=>JSON.stringify(s);
  const active=p=>!["free","exhausted"].includes(p);
  const assert=(b,m)=>{if(!b)throw Error(m)};
  function next(s,op,i){
    const n=JSON.parse(JSON.stringify(s)),t=n.slots[i];
    if(op==="shutdown"){
      n.closed=true;for(const x of n.slots)if(active(x.p))x.p="retiring";
    }else if(op==="reserve"){
      if(!s.closed&&t.p==="free"&&t.g<max&&s.slots.filter(x=>active(x.p)).length<1){t.p="opening";t.g++}
    }else if(op==="connected"&&t.p==="opening"&&!s.closed){t.p=t.g===max?"retiring":"idle"}
    else if(op==="checkout"&&t.p==="idle"&&!s.closed&&t.g<max){t.p="leased";t.g++}
    else if(op==="clean"&&t.p==="leased"){t.p=!s.closed&&t.g<max?"idle":"retiring"}
    else if(op==="dirty"&&t.p==="leased"){t.p="retiring"}
    else if(op==="revoke"&&["opening","idle","leased"].includes(t.p)){t.p="retiring"}
    else if(op==="retire"&&t.p==="retiring"){t.p=t.g===max?"exhausted":"free"}
    return n;
  }
  function build(history){
    const p=new Pool(["a","b"],1,1,max),tokens=[null,null],spent=[];
    function apply(op,i){
      if(op==="shutdown"){
        const old=p.snapshot().slots,drains=p.shutdown();let j=0;
        for(let k=0;k<2;k++)if(active(old[k].phase)){
          const token=drains[j++];if(tokens[k]!==token)spent.push(tokens[k]);tokens[k]=token;
        }
        return;
      }
      const t=tokens[i];let result=null;
      if(op==="reserve")result=p.reserve(["a","b"][i]);
      if(op==="connected")result=p.connected(t);
      if(op==="checkout")result=p.checkout(t);
      if(op==="clean"||op==="dirty")result=p.release(t,op==="clean");
      if(op==="revoke")result=p.revoke(t);
      if(op==="retire"){if(p.retired(t)){spent.push(t);tokens[i]=null}return}
      if(result){if(t)spent.push(t);tokens[i]=result}
    }
    for(const [op,i] of history)apply(op,i);
    return {p,apply,spent};
  }
  function snapshot(p){const s=p.snapshot();return {closed:s.closed,slots:s.slots.map(x=>({p:x.phase,g:x.generation}))}}
  const ops=["reserve","connected","checkout","clean","dirty","revoke","retire"];
  const queue=[{s:initial,h:[]}],seen=new Set([key(initial)]);let edges=0,stale=0;
  for(let j=0;j<queue.length;j++){
    const {s,h}=queue[j];const actions=[["shutdown",0],...ops.flatMap(op=>[[op,0],[op,1]])];
    for(const [op,i] of actions){
      const {p,apply,spent}=build(h);assert(key(snapshot(p))===key(s),"replay mismatch");apply(op,i);
      const n=next(s,op,i);assert(key(snapshot(p))===key(n),"transition mismatch "+op+" "+key(s));edges++;
      for(const t of spent.filter(Boolean)){
        const before=key(snapshot(p));assert(p.connected(t)===null&&p.checkout(t)===null&&p.release(t,true)===null&&p.revoke(t)===null&&!p.retired(t),"spent ticket accepted");assert(key(snapshot(p))===before,"spent changed state");stale++;
      }
      if(!seen.has(key(n))){seen.add(key(n));queue.push({s:n,h:[...h,[op,i]]})}
    }
  }
  assert(stale>0&&edges>100,"vacuous");
  return {states:seen.size,edges,spentTicketChecks:stale};
}
console.log(JSON.stringify(differential(PoolLedger)));
