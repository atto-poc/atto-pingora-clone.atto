// Abstract bounded stream model, not a wire/guest execution.
function verifyStream(){
  // Capacity 3 bytes, max chunk 2; finite abstract I/O transitions.
  const cap=3, chunk=2;
  const initial={phase:"reading",pending:"read",read:0,written:0,buffer:0,eof:false,committed:false,outcome:"none"};
  const key=s=>JSON.stringify(s);
  const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
  const terminal=s=>s.outcome!=="none";
  function successors(s){
    if(terminal(s))return [["late",s]];
    const out=[];
    const add=(name,patch)=>out.push([name,{...s,...patch}]);
    const fail=(name)=>add(name,{phase:"cleanup",outcome:s.committed?"aborted":"error",buffer:0,pending:s.pending});
    if(s.phase==="cleanup"){
      if(s.pending!=="none")add("retire_io",{pending:"none"});
      return out;
    }
    fail("cancel");
    fail("timeout");
    fail("io_failure");
    if(s.pending==="read"){
      add("eof",{phase:"closing",pending:"close",eof:true});
      for(let n=1;n<=chunk;n++){
        if(n>cap-s.read){
          add("overflow",{phase:"cleanup",outcome:s.committed?"aborted":"error",buffer:0,pending:"none"});
        }else{
          add("read_"+n,{phase:"writing",pending:"write",read:s.read+n,buffer:n,committed:true});
        }
      }
    }
    if(s.pending==="write")add("write_done",{phase:"reading",pending:"read",written:s.written+s.buffer,buffer:0});
    if(s.pending==="close")add("close_done",{phase:"finishing",pending:"finish",committed:true});
    if(s.pending==="finish")add("finish_done",{phase:"done",pending:"none",outcome:"success"});
    return out;
  }
  // Terminal outcome is logical. Physical retirement remains an independent
  // transition even when cancellation won.
  function events(s){
    if(terminal(s)){
      if(s.pending!=="none")return [["late_completion",{...s}],["physical_retire",{...s,pending:"none"}]];
      return [["late_completion",s]];
    }
    return successors(s);
  }
  const queue=[initial],seen=new Set([key(initial)]);
  let edges=0,success=0,aborts=0,errors=0,physical=0,overflows=0;
  for(let j=0;j<queue.length;j++){
    const s=queue[j];
    assert(s.read>=s.written&&s.read<=cap,"byte budget");
    assert(s.buffer>=0&&s.buffer<=chunk,"buffer budget");
    if(!terminal(s))assert(s.read===s.written+s.buffer,"live conservation");
    if(s.outcome==="success")assert(s.eof&&s.read===s.written&&s.buffer===0&&s.pending==="none"&&s.committed,"premature success");
    if(s.outcome==="aborted")assert(s.committed,"abort before commit");
    if(s.outcome==="error")assert(!s.committed,"second response");
    for(const [op,n] of events(s)){
      edges++;
      if(terminal(s))assert(s.outcome===n.outcome&&s.written===n.written&&s.committed===n.committed,"late publication");
      if(op==="overflow"){overflows++;assert(n.outcome!=="success"&&n.written===s.written,"overflow write")}
      if(op==="physical_retire"){physical++;assert(n.pending==="none"&&n.outcome===s.outcome,"retirement changed outcome")}
      if(n.outcome!==s.outcome){
        if(n.outcome==="success")success++;
        if(n.outcome==="aborted")aborts++;
        if(n.outcome==="error")errors++;
      }
      const k=key(n);if(!seen.has(k)){seen.add(k);queue.push(n)}
    }
  }
  assert(success>0&&aborts>0&&errors>0&&physical>0&&overflows>0,"vacuous checks");
  return {states:seen.size,edges,success,aborts,errors,physical,overflows};
}
console.log(JSON.stringify(verifyStream()));
