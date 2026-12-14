import {reusableObservation} from "../reference/reuse-policy.mjs";
function testReuse(check){
  const fields=["framing_complete","body_drained","read_retired","write_retired","transport_healthy","same_origin_identity","deadline_live","keep_alive_allowed"];
  let accepted=0,denied=0;
  for(let mask=0;mask<256;mask++){
    const e=Object.fromEntries(fields.map((f,i)=>[f,Boolean(mask&(1<<i))]));
    const allowed=check(e);if(allowed!==(mask===255))throw Error("wrong reuse decision");
    if(allowed)accepted++;else denied++;
  }
  const all=Object.fromEntries(fields.map(f=>[f,true]));
  for(const f of fields){
    for(const val of [undefined,null,1,"true"]){
      const x={...all,[f]:val};if(check(x))throw Error("nonboolean observation accepted");denied++;
    }
    const x={...all};delete x[f];if(check(x))throw Error("missing observation accepted");denied++;
  }
  if(check(Object.create(all))||check(null)||check(true))throw Error("invalid input accepted");
  return {accepted,denied:denied+3};
}
console.log(JSON.stringify(testReuse(reusableObservation)));
