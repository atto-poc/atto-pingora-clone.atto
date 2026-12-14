// Trusted adapter reference. Boolean observations are not proof of real transport state.
export function reusableObservation(e){
  if(!e||typeof e!=="object"||![Object.prototype,null].includes(Object.getPrototypeOf(e)))return false;
  const fields=["framing_complete","body_drained","read_retired","write_retired","transport_healthy","same_origin_identity","deadline_live","keep_alive_allowed"];
  return fields.every(k=>{const d=Object.getOwnPropertyDescriptor(e,k);return d&&Object.hasOwn(d,"value")&&d.value===true;});
}
