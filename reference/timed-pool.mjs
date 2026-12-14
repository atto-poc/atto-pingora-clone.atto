// Host adapter reference: timestamps are owned by this wrapper, never provided
// by a lease holder. A trusted monotonic tick is still required at each operation.
import {PoolLedger} from "./pool-ledger.mjs";
import {reusableObservation} from "./reuse-policy.mjs";
import {expiryDecision} from "./expiry-policy.mjs";
export class TimedPool {
  #pool; #tickets=new WeakMap(); #now=0; #age; #idle;
  constructor(origins,globalCap,perOriginCap,ageLimit,idleLimit,maxGeneration){
    if(![ageLimit,idleLimit].every(x=>Number.isSafeInteger(x)&&x>0))throw RangeError("limits");
    this.#pool=new PoolLedger(origins,globalCap,perOriginCap,maxGeneration);
    this.#age=ageLimit;this.#idle=idleLimit;
  }
  #tick(now){if(!Number.isSafeInteger(now)||now<this.#now)throw RangeError("nonmonotonic clock");this.#now=now}
  #get(ticket,phase){const t=this.#tickets.get(ticket);return t?.phase===phase?t:null}
  #replace(old,next,phase,meta){if(old)this.#tickets.delete(old);if(next)this.#tickets.set(next,{...meta,phase});return next}
  reserve(origin,now){
    this.#tick(now);const before=this.#pool.snapshot().slots;
    const ticket=this.#pool.reserve(origin);if(!ticket)return null;
    const after=this.#pool.snapshot().slots;
    const slot=after.findIndex((s,i)=>s.phase==="opening"&&before[i].phase==="free");
    if(slot<0)throw Error("reservation refinement");
    return this.#replace(null,ticket,"opening",{opened:now,lastIdle:now,slot});
  }
  connected(ticket,now){
    const t=this.#get(ticket,"opening");if(!t)return null;this.#tick(now);
    let next=this.#pool.connected(ticket);
    // Generation exhaustion may return a retirement receipt instead of idle.
    // Probe the underlying receipt by expiring only if it actually is idle.
    if(now-t.opened>=this.#age){const expired=this.#pool.expire_idle(next);if(expired)next=expired;return {idle:null,retirement:this.#replace(ticket,next,"retiring",t)}}
    // Determine phase without spending an idle ticket: reservation metadata binds origin slot below.
    const active=this.#pool.snapshot().slots;
    // Underlying ledger issues retiring when its generation is exhausted.
    // Track slot index at reservation instead of inferring from other slots.
    if(active[t.slot].phase==="retiring")return {idle:null,retirement:this.#replace(ticket,next,"retiring",t)};
    return {idle:this.#replace(ticket,next,"idle",{...t,lastIdle:now}),retirement:null};
  }
  checkout(ticket,now){
    const t=this.#get(ticket,"idle");if(!t)return {lease:null,retirement:null};this.#tick(now);
    if(expiryDecision(now,t.opened,t.lastIdle,this.#age,this.#idle)!=="live")
      return {lease:null,retirement:this.#replace(ticket,this.#pool.expire_idle(ticket),"retiring",t)};
    return {lease:this.#replace(ticket,this.#pool.checkout(ticket),"leased",t),retirement:null};
  }
  release(ticket,observation,now){
    const t=this.#get(ticket,"leased");if(!t)return null;this.#tick(now);
    const clean=reusableObservation(observation)&&now-t.opened<this.#age;
    const next=this.#pool.release(ticket,clean);
    const phase=this.#pool.snapshot().slots[t.slot].phase;
    return phase==="idle"?{idle:this.#replace(ticket,next,"idle",{...t,lastIdle:now}),retirement:null}:{idle:null,retirement:this.#replace(ticket,next,"retiring",t)};
  }
  retired(ticket){if(!this.#get(ticket,"retiring"))return false;const ok=this.#pool.retired(ticket);if(ok)this.#tickets.delete(ticket);return ok}
  snapshot(){return this.#pool.snapshot()}
}
