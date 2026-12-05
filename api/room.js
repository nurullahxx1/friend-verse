import { getCache } from '@vercel/functions';
import { limiter } from '../server/room-limit.js';
const admit=limiter();
import { randomBytes, createHash, randomInt } from 'node:crypto';
process.env.RUNTIME_CACHE_TIMEOUT ??= '4000';

const daily = ['Yarın nerede uyanmak isterdin?', 'Bugünün bir şarkısı olsa hangisi olurdu?', 'Birlikte öğrenmek istediğin şey ne?', 'Seni son zamanlarda ne güldürdü?', 'Bir günlüğüne hangi yeteneği isterdin?', 'Hangi anını yeniden yaşamak isterdin?', 'Küçükken en sevdiğin oyun neydi?', 'Birlikte hangi yemeği yapalım?', 'Sana iyi gelen küçük bir şey ne?', 'Hayalindeki hafta sonu nasıl geçer?'];
const group = ['Kim daha çok sürpriz yapar?', 'Kim daha çok yeni yerler keşfeder?', 'Kim daha çok şarkı mırıldanır?', 'Kim daha çok fotoğraf çeker?', 'Kim daha çok grubu güldürür?', 'Kim daha çok yeni tatlar dener?', 'Kim daha çok hayal kurar?', 'Kim daha çok plan yapar?'];
class Rule extends Error {}
function check(ok, msg='Bilgileri kontrol et.', reason) { if (!ok) throw Object.assign(new Rule(msg),{reason}); }
const valid=(s,n)=>typeof s==='string' && s.trim() && s.length<=n && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069]/u.test(s);
const operations=new Set(['create','join','state','start','next','close','begin','answer']);
const secretPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
// Bounded per-instance limits. Shared networks need room for 50 active players.
const buckets=new Map();
const salt=randomBytes(32);
let minute;
function allowed(key,limit){
  const now=Math.floor(Date.now()/60000);
  if(now!==minute){buckets.clear();minute=now}
  const digest=createHash('sha256').update(salt).update(key).digest('hex');
  const count=buckets.get(digest)||0;
  if(count>=limit||(!count&&buckets.size>=20000))return false;
  buckets.set(digest,count+1);
  return true;
}
const queues=new Map();
// Share short-lived roster reads across polls, never authorization or writes.
const reads=new Map();
function recent(cache,key){
  const hit=reads.get(key);
  if(hit && hit.until>Date.now())return hit.value;
  if(reads.size>=2000)reads.clear();
  const value=cache.get(key);
  reads.set(key,{value,until:Date.now()+2500});
  return value;
}
async function serial(key,fn){
  const task=(queues.get(key)||Promise.resolve()).catch(()=>{}).then(fn);
  queues.set(key,task);
  try{return await task}finally{if(queues.get(key)===task)queues.delete(key)}
}
export async function play(cache,b,receivedAt=Date.now()){
  check(operations.has(b?.op)&&typeof b.secret==='string'&&secretPattern.test(b.secret));
  const id=createHash('sha256').update(b.secret).digest('hex');
  const {op}=b;
  const code=op==='create'?randomBytes(6).toString('hex').toUpperCase():b.code;
  check(typeof code==='string'&&/^[A-F0-9]{12}$/.test(code),'12 karakterli oda kodunu kontrol et.');
  const key='rooms1-'+code;
  const slot=i=>key+'-seat-'+i;
  const user=i=>key+'-player-'+i;
  return serial(key+(op==='join'||op==='start'?'roster':id),async()=>{
    let room=await cache.get(key);
    const put=async(k,v)=>{
      await cache.set(k,v,{ttl:Math.max(1,Math.ceil((room.until-Date.now())/1000))});
      reads.delete(k);
    };
    if(op==='create'){
      const {game,capacity,live,seconds}=b;
      check(!room&&['quiz','daily','group'].includes(game)&&Number.isInteger(capacity)&&capacity>=2&&capacity<=50&&typeof live==='boolean'&&[0,15,30,60].includes(seconds)&&valid(b.name,30));
      let questions;
      if(game==='quiz'){
        check(Array.isArray(b.questions)&&[5,10,15,20].includes(b.questions.length));
        questions=b.questions.map(item=>{
          check(item&&typeof item==='object');
          const {text,options,correct}=item;
          check(valid(text,180)&&Array.isArray(options)&&options.length===4&&options.every(o=>valid(o,80))&&Number.isInteger(correct)&&correct>=0&&correct<4);
          return {text,options,correct};
        });
      }else if(b.custom!==undefined){
        check(Array.isArray(b.custom)&&b.custom.length===(game==='group'?5:1)&&
          b.custom.every(s=>valid(s,180)),'Soruları kontrol et. Her soru 1–180 karakter olmalı.');
        questions=b.custom.map(s=>({text:s.trim()}));
      }else if(game==='daily') questions=[{text:daily[Math.floor((Date.now()+10800000)/86400000)%daily.length]}];
      else {
        const pool=[...group];
        questions=Array.from({length:5},()=>({text:pool.splice(randomInt(pool.length),1)[0]}));
      }
      room={game,capacity,seconds:game==='quiz'?seconds:0,live,questions,owner:id,until:Date.now()+86400000,started:!live&&game!=='group',round:0};
      await put(user(id),{name:b.name,answers:[]});
      await put(key,room);
      check((await cache.get(key))?.owner===id,'Oda açılamadı. Yeniden dene.');
      return {code};
    }
    check(room&&room.until>Date.now(),'Oda bulunamadı veya süresi doldu.','missing');
    const {owner,game,live,questions,capacity,seconds}=room;
    const host=id===owner;
    if(['start','close','next'].includes(op))check(host,'Bu işlem kullanılamıyor.');
    if(!host&&op!=='join')check(await cache.get(user(id)),'Katılım doğrulanamadı.','seat');
    const shared=['state','begin','answer'].includes(op);
    const seats=room.seats||[owner,...await Promise.all(Array.from({length:capacity-1},(_,i)=>shared?recent(cache,slot(i+1)):cache.get(slot(i+1))))];
    let seat=seats.indexOf(id);
    if(shared&&!room.seats&&!host){
      if(seat<0){
        const fresh=await Promise.all(seats.map((_,i)=>i?cache.get(slot(i)):owner));
        seats.splice(0,seats.length,...fresh);
        seat=seats.indexOf(id);
      }
      if(seat>0&&await cache.get(slot(seat))!==id)seat=-1;
    }
    const duplicates=new Map();
    seats.forEach((value,i)=>{
      if(value&&seats.indexOf(value)<i){
        duplicates.set(i,value);
        seats[i]=null;
      }
    });
    if(op==='join'&&seat<0){
      check(!room.seats&&!room.closed,'Bu oda yeni katılıma kapalı.');
      check(valid(b.name,30));
      const free=seats.map((v,i)=>v?-1:i).filter(i=>i>0);
      check(free.length,'Oda dolu.','full');
      // Stable probe order also gives repeated requests from one player the same preference.
      const first=parseInt(id.slice(0,8),16)%(capacity-1)+1;
      seat=free.find(i=>i>=first)??free[0];
      if(!await cache.get(user(id)))await put(user(id),{name:b.name,answers:[]});
      const occupant=await cache.get(slot(seat));
      check(!occupant||(duplicates.get(seat)===occupant&&
        await cache.get(slot(seats.indexOf(occupant)))===occupant),'Yer ayrılıyor.','seat');
      await put(slot(seat),id);
      check(await cache.get(slot(seat))===id,'Yer ayrılıyor.','seat');
      return {code};
    }
    check(seat>=0,'Katılım doğrulanamadı.','seat');
    const people=await Promise.all(seats.map(v=>!v?null:shared&&v!==id?recent(cache,user(v)):cache.get(user(v))));
    const me=people[seat];
    check(me&&people[0],'Oturum verilerine ulaşılamadı.','temporary');
    const count=questions.length;
    const index=me.answers.length;
    const player=game!=='quiz'||!host;
    if(['start','close','next'].includes(op)){
      check(host&&!room.closed,'Bu işlem kullanılamıyor.');
      if(op==='start'){
        check(!room.started&&people.filter(Boolean).length>=2,'Başlamak için en az iki kişi gerekli.');
        room.started=true;
        if(game==='group'||people.filter(Boolean).length===capacity)room.seats=seats;
      }
      if(op==='next'){
        check(game==='group'&&live&&room.started&&b.round===room.round&&room.round<count);
        room.round++;
      }
      if(op==='close')room.closed=true;
      await put(key,room);
    }
    const current=game==='group'&&live?room.round:index;
    if(op==='begin'||op==='answer'){
      check(player&&room.started&&!room.closed&&current<count&&b.index===current&&index<=current,'Tur değişti. Odayı güncelle.');
      if(op==='begin'){
        check(game==='quiz');
        me.startedAt??=Date.now();
      }else{
        let a=b.answer;
        if(game==='quiz'){
          check(me.startedAt&&Number.isInteger(a)&&a>=-1&&a<4);
          if(seconds&&receivedAt>=me.startedAt+seconds*1000)a=-1;
          me.startedAt=null;
        }else if(game==='group')check(Number.isInteger(a)&&people[a]);
        else check(valid(a,240),'Lütfen kısa bir cevap yaz.');
        me.answers[current]=a;
      }
      await put(user(id),me);
      for(let attempt=0; JSON.stringify(await cache.get(user(id)))!==JSON.stringify(me); attempt++){
        check(attempt<4,'Kayıt doğrulanamadı. Güncelle ve yeniden dene.','temporary');
        await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
      }
    }
    const done=me.answers.length;
    const roster=people.flatMap((p,i)=>p?[{seat:i,name:p.name,done:p.answers.length,
      votesCast:game==='group'?p.answers.filter(Number.isInteger).length:undefined,
      score:game==='quiz'&&i!==0&&p.answers.length===count?p.answers.filter((a,j)=>a===questions[j].correct).length:null,
      reply:game==='daily'&&done?p.answers[0]:undefined}]:[]);
    const results=game==='group'?questions.map((q,j)=>{
      if(!room.closed&&!(live&&room.round>j)&&!seats.every((v,i)=>!v||Number.isInteger(people[i]?.answers[j])))return null;
      return {text:q.text,votes:roster.map(p=>people.filter(v=>v?.answers[j]===p.seat).length)};
    }):[];
    const q=questions[game==='group'&&live?room.round:done];
    const previous=questions[done-1];
    return {code,seat,host,game,capacity,live,seconds,count,done,roster,results,round:room.round,started:room.started,closed:!!room.closed,
      question:room.started&&player&&q&&(game!=='quiz'||me.startedAt)?{text:q.text,options:q.options}:null,
      remaining:me.startedAt&&seconds?Math.max(0,me.startedAt+seconds*1000-Date.now()):null,
      feedback:game==='quiz'&&previous?{expired:me.answers[done-1]===-1,right:previous.correct===me.answers[done-1],answer:previous.options[previous.correct]}:null};
  });
}

export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  const h=req.headers;
  const reject=(status,error)=>res.status(status).json({error});
  if(req.method!=='POST')return reject(405,'Geçersiz işlem.');
  const local=!process.env.VERCEL&&/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(h.host);
  if(!h.host||h.origin!==(local?'http://':'https://')+h.host||
    (h['sec-fetch-site']&&h['sec-fetch-site']!=='same-origin'))return reject(403,'İstek kaynağı kabul edilmedi.');
  if(!/^application\/json(?:\s*;|$)/i.test(h['content-type']||''))return reject(415,'Geçersiz biçim.');
  if(Number(h['content-length'])>65536)return reject(413,'İstek çok büyük.');
  try{
    const ip=process.env.VERCEL?h['x-forwarded-for']?.split(',')[0]:req.socket?.remoteAddress;
    const limited=()=>{
      res.setHeader('Retry-After','60');
      return reject(429,'Çok fazla istek. Bir dakika sonra yeniden dene.');
    };
    if(!allowed('ip:'+ip,3000))return limited();
    check(req.body&&operations.has(req.body.op)&&typeof req.body.secret==='string'&&secretPattern.test(req.body.secret));
    if(Buffer.byteLength(JSON.stringify(req.body))>65536)return reject(413,'İstek çok büyük.');
    if(!allowed('session:'+req.body.secret,120)||
      (req.body.op==='create'&&(!allowed('create:'+ip,60)||!allowed('create-session:'+req.body.secret,10)))||
      (req.body.op==='join'&&!allowed('join:'+ip,600)))return limited();
    const receivedAt=Date.now();
    const runtime=globalThis[Symbol.for('@vercel/request-context')]?.get()?.cache;
    if(process.env.VERCEL&&(!ip||process.env.VERCEL_REGION!=='iad1'||(!runtime&&
      (!process.env.RUNTIME_CACHE_ENDPOINT||!process.env.RUNTIME_CACHE_HEADERS||
      process.env.RUNTIME_CACHE_DISABLE_BUILD_CACHE==='true'))))throw Error('Shared cache unavailable');
    if(!await admit(getCache({keyHashFunction:key=>key}),ip,req.body.secret,req.body.op,receivedAt))return limited();
    let result;
    for(let attempt=0;;attempt++){
      try{
        result=await play(getCache(),req.body,receivedAt);
        break;
      }catch(error){
        // A different function instance may still see the preceding round.
        // Only retry indexed operations rejected before any write.
        if(attempt>=2 || !['begin','answer','next'].includes(req.body.op) ||
          !(error instanceof Rule) || !/^(Tur değişti|Bilgileri kontrol)/.test(error.message))throw error;
        await new Promise(resolve=>setTimeout(resolve,900));
      }
    }
    // Allow regional cache writes to propagate before the next interaction.
    if(req.body.op!=='state'){
      await new Promise(resolve=>setTimeout(resolve,700));
      if(result.remaining!=null)result.remaining=Math.max(0,result.remaining-700);
    }
    res.json(result);
  }catch(e){
    res.status(e instanceof Rule?400:503).json({reason:e instanceof Rule?e.reason:'temporary',error:e instanceof Rule?e.message:'Odaya ulaşamadık. Yeniden dene.'});
  }
}
