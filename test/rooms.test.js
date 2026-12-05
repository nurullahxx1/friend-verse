import {test} from 'node:test';
import assert from 'node:assert/strict';
import handler,{play} from '../api/room.js';
import {limiter} from '../server/room-limit.js';
test('independent workers share quotas across networks and reset each minute',async()=>{
 const cache=new Map(), workers=[limiter(),limiter()];
 for(let i=0;i<10;i++)assert(await workers[i%2](cache,i,'same','create',0));
 assert.equal(await limiter()(cache,11,'same','create',0),false);
 assert(await workers[0](cache,11,'same','create',60000));
});
test('rejects foreign origins, invalid payloads and excessive room creation',async()=>{
 const secret=crypto.randomUUID();
 async function status(headers={},body={op:'create',secret}){
  const res={setHeader(){},status(n){this.code=n;return this},json(){}};
  await handler({method:'POST',headers:{host:'example.org',origin:'https://example.org','content-type':'application/json',...headers},body},res);
  return res.code;
 }
 assert.equal(await status({origin:'https://other.example'}),403);
 assert.equal(await status({'content-type':'application/jsonp'}),415);
 assert.equal(await status({'content-length':'70000'}),413);
 assert.equal(await status({}, {op:'state',secret:[secret]}),400);
 assert.equal(await status({}, {op:'unknown',secret}),400);
 let blocked=false;
 for(let i=0;i<22&&!blocked;i++)blocked=await status()===429;
 assert.ok(blocked);
});
test('50 seats, private scoring, group voting and daily reveal',async()=>{
 const store=new Map();
 const cache={get:k=>structuredClone(store.get(k)),set:(k,v)=>store.set(k,structuredClone(v))};
 const users=Array.from({length:51},()=>crypto.randomUUID());
 let code;
 const run=(i,op,data)=>play(cache,{secret:users[i],name:'A',op,code,...data});
 for(const game of ['quiz','group','daily']){
  ({code}=await run(0,'create',{game,capacity:50,live:true,seconds:30,questions:Array(5).fill({text:'?',options:['a','b','c','d'],correct:2})}));
  await Promise.all(users.slice(1,50).map((_,i)=>run(i+1,'join')));
  await assert.rejects(run(50,'join'));
  await assert.rejects(run(1,'start'));
  await assert.rejects(run(1,'close'));
  await assert.rejects(run(50,'state'));
  assert.equal((await run(0,'start')).roster.length,50);
  if(game==='quiz'){
   for(let index=0;index<5;index++){
    assert.equal((await run(1,'begin',{index})).question.correct,undefined);
    await run(1,'answer',{index,answer:2});
   }
   assert.equal((await run(2,'state')).roster.find(p=>p.score===5).done,5);
  }else if(game==='group'){
    await run(1,'answer',{index:0,answer:0});
    assert.equal((await run(0,'next',{round:0})).results[0].votes[0],1);
    const late=await run(2,'answer',{index:1,answer:0});
    assert.equal(late.roster.find(p=>p.seat===late.seat).votesCast,1);
    assert.equal(late.results[1],null);
    await assert.rejects(run(2,'answer',{index:1,answer:0}));
  }else{
    await run(0,'answer',{index:0,answer:'A'});
    assert.equal((await run(1,'state')).roster[0].reply,undefined);
    assert.equal((await run(1,'answer',{index:0,answer:'B'})).roster[0].reply,'A');
  }
 }
});
