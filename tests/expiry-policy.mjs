import {expiryDecision} from "../reference/expiry-policy.mjs";
function testExpiry(decide){
  let cases=0;
  for(let now=0;now<9;now++)for(let opened=0;opened<9;opened++)for(let idle=0;idle<9;idle++)for(let age=0;age<5;age++)for(let limit=0;limit<5;limit++){
    const result=decide(now,opened,idle,age,limit);
    const expected=age===0||limit===0||opened>idle||idle>now?"invalid":now>=opened+age?"age":now>=idle+limit?"idle":"live";
    if(result!==expected)throw Error("boundary mismatch");cases++;
  }
  const m=Number.MAX_SAFE_INTEGER;
  for(const [args,expected] of [[[m,m-5,m-2,6,3],"live"],[[m,m-5,m-2,5,3],"age"],[[m,m-5,m-2,6,2],"idle"],[[m+1,0,0,1,1],"invalid"],[[1,2,1,1,1],"invalid"],[[1,0,0,1.5,1],"invalid"],[[NaN,0,0,1,1],"invalid"]]){
    if(decide(...args)!==expected)throw Error("wide/invalid boundary");cases++;
  }
  return {cases};
}
console.log(JSON.stringify(testExpiry(expiryDecision)));
