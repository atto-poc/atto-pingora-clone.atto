// Trusted transport adapter boundary only. No real socket evidence.
import {reusableObservation} from "./reuse-policy.mjs";
import {expiryDecision} from "./expiry-policy.mjs";
// The caller binds monotonic opened/lastIdle values to the current opaque ticket.
// A stale or wrong-phase ticket cannot revoke a live lease.
export function checkoutLive(pool,ticket,now,opened,lastIdle,ageLimit,idleLimit){
  if(expiryDecision(now,opened,lastIdle,ageLimit,idleLimit)!=="live")
    return {lease:null,retirement:pool.expire_idle(ticket)};
  return {lease:pool.checkout(ticket),retirement:null};
}
export function releaseObserved(pool,ticket,observation,now,opened,ageLimit,idleLimit){
  // A leased socket is not idle. Idle age starts at successful release.
  const clean=reusableObservation(observation)&&expiryDecision(now,opened,now,ageLimit,idleLimit)==="live";
  return pool.release(ticket,clean);
}
