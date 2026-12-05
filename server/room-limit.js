import {createHash,randomUUID} from 'node:crypto';

// One cumulative contribution per worker. Merging by maximum avoids
// double counting stale snapshots. Runtime Cache is eventually consistent.
export function limiter(){
  const worker=randomUUID(), local=new Map();
  let window;
  return async function admit(cache,ip,secret,op,now=Date.now()){
    const minute=Math.floor(now/60000);
    if(window!==minute){local.clear();window=minute}
    async function count(scope,value,limits){
      const key='quota-'+createHash('sha256').update([minute,scope,value].join(':')).digest('hex');
      let entry=local.get(key);
      if(!entry){
        if(local.size>=20000)return false;
        entry={counts:{[worker]:[0,0,0]},write:Promise.resolve()};
        local.set(key,entry);
      }
      const remote=await cache.get(key);
      for(const [id,counts] of Object.entries(remote??{})){
        const old=entry.counts[id]??[0,0,0];
        entry.counts[id]=counts.map((v,i)=>Math.max(v,old[i]));
      }
      const totals=[0,0,0];
      for(const counts of Object.values(entry.counts))
        counts.forEach((v,i)=>totals[i]+=v);
      const action=op==='create'?1:op==='join'?2:0;
      const ok=totals[0]<limits[0]&&totals[action]<limits[action];
      if(ok){
        entry.counts[worker][0]++;
        if(action)entry.counts[worker][action]++;
      }
      // Coalesce simultaneous writes on the same worker.
      if(!entry.pending){
        entry.pending=entry.write.catch(()=>{}).then(async()=>{
          entry.pending=null;
          await cache.set(key,structuredClone(entry.counts),{ttl:75});
        });
        entry.write=entry.pending;
      }
      await entry.pending;
      if(ok){
        // Reject lost reservations or observed oversubscription before processing.
        const reserved=entry.counts[worker].slice();
        if(op==='create')await new Promise(resolve=>setTimeout(resolve,450));
        let snapshot=await cache.get(key);
        for(let retry=0;!snapshot&&retry<3;retry++){
          await new Promise(resolve=>setTimeout(resolve,350));
          snapshot=await cache.get(key);
        }
        if(!snapshot)throw Error('Quota unavailable');
        if(scope==='session'&&op==='create'&&
          (!snapshot[worker]||snapshot[worker][1]<reserved[1]))return false;
        const merged={...entry.counts};
        for(const [id,values] of Object.entries(snapshot))
          merged[id]=values.map((v,i)=>Math.max(v,merged[id]?.[i]??0));
        for(const i of new Set([0,action]))
          if(Object.values(merged).reduce((sum,v)=>sum+v[i],0)>limits[i])return false;
      }
      return ok;
    }
    return (await Promise.all([
      count('network',ip,[3000,60,600]),
      count('session',secret,[120,10,120])
    ])).every(Boolean);
  };
}
