// Integer monotonic tick reference; no clock reads or socket operations.
export function expiryDecision(now,opened,lastIdle,ageLimit,idleLimit){
  const valid=x=>Number.isSafeInteger(x)&&x>=0;
  if(![now,opened,lastIdle,ageLimit,idleLimit].every(valid)||ageLimit===0||idleLimit===0||opened>lastIdle||lastIdle>now)return "invalid";
  if(now-opened>=ageLimit)return "age";
  if(now-lastIdle>=idleLimit)return "idle";
  return "live";
}
