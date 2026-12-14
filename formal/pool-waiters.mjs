// Bounded single-shard waiter reference, not a scheduler or runtime.
function verifyWaiters(){
  const FREE=0,WAIT=1,HELD=2,RETIRING=3,EXHAUSTED=4;
  const maxGeneration=2,maxWait=2,capacity=1;
  const initial={closed:false,slots:[[FREE,0],[FREE,0],[FREE,0]],fifo:[]};
  const active=s=>s.slots.filter(([p])=>p===HELD||p===RETIRING).length;
  const check=(b,msg)=>{if(!b)throw Error(msg)};
  const copy=s=>({closed:s.closed,slots:s.slots.map(x=>[...x]),fifo:[...s.fifo]});
  const terminal=g=>g===maxGeneration?EXHAUSTED:FREE;
  function step(s,id,op,ticket){
    const [p,g]=s.slots[id];
    if(g!==ticket)return s;
    const n=copy(s);
    if(op==="enqueue"&&!s.closed&&p===FREE&&g<maxGeneration&&s.fifo.length<maxWait){
      n.slots[id]=[WAIT,g+1];n.fifo.push(id);
    }else if(op==="grant"&&!s.closed&&p===WAIT&&s.fifo[0]===id&&active(s)<capacity){
      n.slots[id][0]=HELD;n.fifo.shift();
    }else if(op==="cancel"&&p===WAIT){
      n.slots[id][0]=terminal(g);n.fifo=n.fifo.filter(x=>x!==id);
    }else if((op==="cancel"||op==="complete")&&p===HELD){
      n.slots[id][0]=RETIRING;
    }else if(op==="retire"&&p===RETIRING){
      n.slots[id][0]=terminal(g);
    }else return s;
    return n;
  }
  function shutdown(s){
    if(s.closed)return s;
    const n=copy(s);n.closed=true;n.fifo=[];
    n.slots=n.slots.map(([p,g])=>[p===WAIT?terminal(g):p===HELD?RETIRING:p,g]);
    return n;
  }
  function invariant(s){
    check(active(s)<=capacity,"over-issued capacity");
    check(s.fifo.length<=maxWait,"unbounded waiters");
    check(s.fifo.length===new Set(s.fifo).size,"duplicate queued waiter");
    check(s.slots.every(([p,g],i)=>(p===WAIT)===s.fifo.includes(i)),"queue/slot mismatch");
    for(const [p,g] of s.slots){
      check(g>=0&&g<=maxGeneration,"generation bounds");
      check(p!==EXHAUSTED||g===maxGeneration,"exhaustion");
      check([FREE,EXHAUSTED].includes(p)||g>0,"missing ticket");
      if(s.closed)check([FREE,RETIRING,EXHAUSTED].includes(p),"admitted after close");
    }
  }
  const key=s=>JSON.stringify(s),states=[initial],seen=new Set([key(initial)]);
  let edges=0,stale=0,grants=0,queuedCancel=0,retired=0,progressWitness=0;
  function visit(n){invariant(n);edges++;const k=key(n);if(!seen.has(k)){seen.add(k);states.push(n)}}
  for(let j=0;j<states.length;j++){
    const s=states[j];invariant(s);visit(shutdown(s));
    for(let id=0;id<s.slots.length;id++)for(const op of ["enqueue","grant","cancel","complete","retire"])for(let t=0;t<=maxGeneration;t++){
      const n=step(s,id,op,t),[p,g]=s.slots[id],[q,h]=n.slots[id];
      if(t!==g){stale++;check(n===s,"stale event modified waiter")}
      check(h>=g,"ticket rollback");
      if(p===EXHAUSTED)check(q===EXHAUSTED,"ticket wrap");
      if(p!==HELD&&q===HELD){grants++;check(op==="grant"&&s.fifo[0]===id&&t===g,"out-of-order grant")}
      if(p===WAIT&&q!==WAIT&&op==="cancel"){queuedCancel++;check(active(n)===active(s),"cancel refunded unrelated credit")}
      if(active(n)<active(s)){retired++;check(op==="retire"&&p===RETIRING&&t===g,"credit returned before retirement")}
      visit(n);
    }
    // Conditional progress: if a live lease retires and admission stays open,
    // the head can be granted. No claim of scheduler fairness.
    if(!s.closed&&s.fifo.length){
      let n=s;
      for(let i=0;i<n.slots.length;i++){
        const g=n.slots[i][1];
        if(n.slots[i][0]===HELD)n=step(n,i,"complete",g);
        if(n.slots[i][0]===RETIRING)n=step(n,i,"retire",g);
      }
      const head=n.fifo[0];
      check(step(n,head,"grant",n.slots[head][1]).slots[head][0]===HELD,"head unable to progress");
      progressWitness++;
    }
  }
  check(stale&&grants&&queuedCancel&&retired&&progressWitness,"vacuous coverage");
  return {states:seen.size,edges,stale,grants,queuedCancel,retired,progressWitness};
}
console.log(JSON.stringify(verifyWaiters()));
