// Finite-state reference model; no sockets, compiler or runtime are exercised.
function verifyPool() {
  const FREE=0, OPENING=1, IDLE=2, LEASED=3, RETIRING=4, EXHAUSTED=5;
  const max=3, globalCap=2, originCap=1, origins=[0,0,1];
  const start={closed:false,slots:origins.map(()=>[FREE,0])};
  const copy=s=>({closed:s.closed,slots:s.slots.map(x=>[...x])});
  const key=s=>JSON.stringify(s);
  const ensure=(ok,msg)=>{if(!ok)throw Error(msg)};
  const active=([phase])=>phase>=OPENING&&phase<=RETIRING;
  const actions=["reserve","connected","connect_failed","checkout","release_clean","release_dirty","cancel","expire","retired"];
  function step(s,i,op,ticket) {
    const [phase,g]=s.slots[i];
    if(ticket!==g)return s;
    let next=phase, gen=g;
    if(op==="reserve"&&phase===FREE&&!s.closed&&g<max&&
        s.slots.filter(active).length<globalCap&&
        s.slots.filter((x,j)=>active(x)&&origins[j]===origins[i]).length<originCap) {
      next=OPENING;gen++;
    } else if(op==="connected"&&phase===OPENING&&!s.closed){next=IDLE}
    else if(op==="connect_failed"&&phase===OPENING){next=RETIRING}
    else if(op==="checkout"&&phase===IDLE&&!s.closed&&g<max){next=LEASED;gen++}
    else if(op==="release_clean"&&phase===LEASED&&!s.closed){next=g===max?RETIRING:IDLE}
    else if((op==="release_dirty"||op==="cancel")&&phase===LEASED){next=RETIRING}
    else if(op==="cancel"&&phase===OPENING){next=RETIRING}
    else if(op==="expire"&&phase===IDLE){next=RETIRING}
    else if(op==="retired"&&phase===RETIRING){next=g===max?EXHAUSTED:FREE}
    if(next===phase&&gen===g)return s;
    const n=copy(s);n.slots[i]=[next,gen];return n;
  }
  function shutdown(s){
    if(s.closed)return s;
    const n=copy(s);n.closed=true;
    for(const x of n.slots)if(active(x))x[0]=RETIRING;
    return n;
  }
  function invariant(s){
    ensure(s.slots.filter(active).length<=globalCap,"global capacity");
    for(const o of [0,1])ensure(s.slots.filter((x,i)=>origins[i]===o&&active(x)).length<=originCap,"origin capacity");
    for(const [p,g] of s.slots){
      ensure(g>=0&&g<=max,"generation range");
      ensure(p!==EXHAUSTED||g===max,"exhaustion");
      ensure(p===FREE||p===EXHAUSTED||g>0,"live generation");
      ensure(!s.closed||[FREE,RETIRING,EXHAUSTED].includes(p),"shutdown admission");
    }
  }
  const seen=new Set([key(start)]), queue=[start];
  let transitions=0, stale=0, retire=0, dirty=0, exhausted=0;
  function visit(s,n,i,op,ticket) {
    transitions++;invariant(n);
    if(i!==-1){
      const [p,g]=s.slots[i], [q,h]=n.slots[i];
      if(ticket!==g){stale++;ensure(n===s,"stale ticket changed state")}
      ensure(h>=g,"generation rollback");
      ensure(p!==EXHAUSTED||q===EXHAUSTED,"exhaustion reopened");
      if(p===RETIRING&&q!==RETIRING){retire++;ensure(op==="retired"&&ticket===g,"premature capacity return")}
      if(p===LEASED&&op==="release_dirty"&&ticket===g){dirty++;ensure(q===RETIRING,"dirty lease reused")}
      if(q===EXHAUSTED&&p!==EXHAUSTED)exhausted++;
      if(p===LEASED&&q===IDLE)ensure(op==="release_clean"&&ticket===g,"unclean reuse");
      if(p!==LEASED&&q===LEASED)ensure(p===IDLE&&op==="checkout"&&h===g+1,"duplicate lease");
    }
    const k=key(n);if(!seen.has(k)){seen.add(k);queue.push(n)}
  }
  for(let pos=0;pos<queue.length;pos++){
    const s=queue[pos];invariant(s);
    visit(s,shutdown(s),-1,"shutdown",-1);
    for(let i=0;i<origins.length;i++)for(const op of actions)for(let t=0;t<=max;t++)visit(s,step(s,i,op,t),i,op,t);
    // Conditional drain: if all physical close receipts arrive, shutdown releases all credits.
    let drain=shutdown(s);
    for(let i=0;i<origins.length;i++)drain=step(drain,i,"retired",drain.slots[i][1]);
    ensure(drain.slots.every(x=>!active(x)),"drain failed");
  }
  ensure(stale>0&&retire>0&&dirty>0&&exhausted>0,"vacuous coverage");
  return {states:seen.size,transitions,stale,retire,dirty,exhausted};
}
console.log(JSON.stringify(verifyPool()));
