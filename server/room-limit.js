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
      return ok;
    }
    return (await Promise.all([
      count('network',ip,[3000,60,600]),
      count('session',secret,[120,10,120])
    ])).every(Boolean);
  };
}
