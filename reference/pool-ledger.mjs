// Executable host reference only; no actual sockets or guest compiler.
export class PoolLedger {
  #slots; #global; #perOrigin; #max; #closed=false; #tickets=new WeakMap();
  constructor(origins,globalCap,perOriginCap,maxGeneration=Number.MAX_SAFE_INTEGER){
    const valid=n=>Number.isSafeInteger(n)&&n>0;
    if(!Array.isArray(origins)||!origins.length||!Array.from({length:origins.length},(_,i)=>i).every(i=>{
      const d=Object.getOwnPropertyDescriptor(origins,String(i));
      return d&&Object.hasOwn(d,"value")&&typeof d.value==="string"&&d.value.length>0;
    })||!valid(globalCap)||!valid(perOriginCap)||!valid(maxGeneration))throw new RangeError("invalid limits");
    this.#slots=Array.from({length:origins.length},(_,i)=>({origin:Object.getOwnPropertyDescriptor(origins,String(i)).value,phase:"free",generation:0,ticket:null}));
    this.#global=globalCap;this.#perOrigin=perOriginCap;this.#max=maxGeneration;
  }
  #active(s){return !["free","exhausted"].includes(s.phase)}
  #issue(i,phase,increment=false){
    const s=this.#slots[i];if(increment)s.generation++;
    const ticket=Object.freeze({});s.phase=phase;s.ticket=ticket;
    this.#tickets.set(ticket,{i,g:s.generation,phase});return ticket;
  }
  #lookup(t,phase){
    if(typeof t!=="object"||t===null)return -1;
    const a=this.#tickets.get(t);if(!a||a.phase!==phase)return -1;
    const s=this.#slots[a.i];return s.ticket===t&&s.generation===a.g&&s.phase===phase?a.i:-1;
  }
  reserve(origin){
    if(this.#closed||this.#slots.filter(s=>this.#active(s)).length>=this.#global||
      this.#slots.filter(s=>s.origin===origin&&this.#active(s)).length>=this.#perOrigin)return null;
    const i=this.#slots.findIndex(s=>s.origin===origin&&s.phase==="free"&&s.generation<this.#max);
    return i<0?null:this.#issue(i,"opening",true);
  }
  connected(t){const i=this.#lookup(t,"opening");if(i<0||this.#closed)return null;
    return this.#issue(i,this.#slots[i].generation===this.#max?"retiring":"idle");
  }
  checkout(t){const i=this.#lookup(t,"idle");if(i<0||this.#closed||this.#slots[i].generation>=this.#max)return null;return this.#issue(i,"leased",true)}
  release(t,clean){const i=this.#lookup(t,"leased");if(i<0||typeof clean!=="boolean")return null;return this.#issue(i,clean&&!this.#closed&&this.#slots[i].generation<this.#max?"idle":"retiring")}
  expire_idle(t){const i=this.#lookup(t,"idle");return i<0?null:this.#issue(i,"retiring")}
  revoke(t){for(const phase of ["opening","idle","leased"]){const i=this.#lookup(t,phase);if(i>=0)return this.#issue(i,"retiring")}return null}
  retired(t){const i=this.#lookup(t,"retiring");if(i<0)return false;const s=this.#slots[i];s.phase=s.generation===this.#max?"exhausted":"free";s.ticket=null;return true}
  shutdown(){this.#closed=true;const result=[];for(let i=0;i<this.#slots.length;i++){const s=this.#slots[i];if(this.#active(s))result.push(s.phase==="retiring"?s.ticket:this.#issue(i,"retiring"))}return result}
  snapshot(){return {closed:this.#closed,charged:this.#slots.filter(s=>this.#active(s)).length,slots:this.#slots.map(({origin,phase,generation})=>({origin,phase,generation}))}}
}
