import { createQuizEditor } from './quiz-editor.js';
import { enterRoom } from './admission.js';
const games={
 quiz:['Beni ne kadar tanıyorsun?','Kendin hakkında bir test hazırla. Bakalım seni en iyi kim tanıyor?','?','5–20 soru'],
 group:['Kim daha çok?','Grubundan birine gizlice oy ver. Her turda grubun enlerini keşfet.','♡','5 tur'],
 daily:['Günün sorusu','Aynı soruya farklı cevaplar! Önce sen yaz, sonra arkadaşlarının cevaplarını oku.','☀','Her gün yeni']
};
function add(parent,tag,text='',cls=''){
 const e=document.createElement(tag);e.textContent=text;e.className=cls;parent.append(e);return e;
}
function button(parent,text,fn,light=false){
 const b=add(parent,'button',text,light?'soft':'');b.type='button';b.onclick=fn;return b;
}
const note='Odalar ve sonuçlar geçicidir. En fazla 24 saat açık kalır, daha erken kaybolabilir. Aynı sekmeden geri dönebilirsin. Çıkış yapınca veya sekmeyi kapatınca yönetim erişimini kaybedebilirsin.';
const privacy='Kodu veya bağlantıyı alan herkes katılabilir ve daveti iletebilir. Takma adlar doğrulanmaz. Adın ve test puanın odadakilere görünür.';
const storage='friend-rooms';
export function rooms(name,show){
 let saved;
 try{saved=JSON.parse(sessionStorage.getItem(storage))}catch{}
 if(!saved||saved.name!==name)saved={name,secret:crypto.randomUUID(),codes:[]};
 let editor,draft,timer,clock,active=true;
 const prompts={group:Array(5).fill(''),daily:['']};
 function remember(code){
   saved.codes=[code,...saved.codes.filter(c=>c!==code)].slice(0,20);
   try{sessionStorage.setItem(storage,JSON.stringify(saved))}catch{}
 }
 function stop(){clearTimeout(timer);clearInterval(clock)}
 async function api(op,data){
   let response,result;
   try{
     response=await fetch('/api/room',{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(25000),
       body:JSON.stringify({...data,op,secret:saved.secret,name:name||'Misafir'})});
     result=await response.json();
   }catch{throw Object.assign(Error('Bağlantıyı kontrol et.'),{reason:'temporary'})}
   if(!response.ok)throw Object.assign(Error(result.error||'Odaya ulaşılamadı.'),{reason:result.reason});
   return result;
 }
 function page(title,back=home){
   stop();
   const m=document.createElement('main');m.id='main';m.className='play layout-width'+(back?' narrow':'');
   if(back)button(m,'← Geri dön',back,true);
   add(m,'h1',title).tabIndex=-1;show(m);return m;
 }
 function home(){
   const m=page('Merhaba, '+(name||'arkadaşım')+'! 👋',null);
   add(m,'p','Bugün birlikte ne oynayalım?','lead');
   const grid=add(m,'div','','tiles');
   for(const [game,[title,desc,icon,badge]] of Object.entries(games)){
     const card=add(grid,'article','','tile '+game);
     const art=add(card,'div','','art');art.setAttribute('aria-hidden','true');add(art,'b',icon);
     add(card,'small',badge+'   ·   2–50 kişi');
     add(card,'h2',title);add(card,'p',desc);
     if(game==='quiz')button(card,editor?'Teste devam et':'Test oluştur',edit);
     else button(card,'Test oluştur',()=>compose(game));
     button(card,'Oda kur',()=>{
       if(game!=='quiz')return setup(game);
       edit();
       if(!editor.querySelector('[data-complete]').hidden)editor.querySelector('[data-save]').click();
     },true);
     button(card,'Odaya katıl',()=>join(),true);
   }
   if(saved.codes.length){
     add(m,'h2','Son odaların');
     for(const code of saved.codes)button(m,code,()=>room(code),true);
   }
   add(m,'p',note,'fine');
 }
 function edit(){
   editor??=createQuizEditor(home,questions=>{draft=structuredClone(questions);setup('quiz')});
   show(editor);
 }
 function form(m,label,run){
   add(m,'p',privacy,'fine');add(m,'p',note,'fine');
   const error=add(m,'p','','error');error.setAttribute('role','alert');
   const b=button(m,label,async()=>{
     b.disabled=true;b.textContent=label==='Katıl'?'Yer ayrılıyor…':'Oda açılıyor…';
     try{
       const {code}=await run();
       if(!active)return;
       remember(code);
       if(m.isConnected){history.replaceState(null,'','/');room(code)}
     }catch(e){error.textContent=e.message}finally{b.disabled=false;b.textContent=label}
   });
 }
 function field(m,title,tag){return add(add(m,'label',title),tag)}
 function join(code=''){
   const m=page('Odaya katıl');
   const input=field(m,'Oda kodu','input');input.value=code;input.maxLength=16;
   form(m,'Katıl',async()=>{
     const code=input.value.trim().toUpperCase();
     return enterRoom(api,code,()=>m.isConnected);
   });
 }
 function compose(game){
   const m=page(games[game][0]);
   add(m,'p',game==='group'?'Beş tur için sorularını yaz. Her turda oyuncular odadan birini seçer.':'Bugün odandakilere ne sormak istersin? Herkes kendi cevabını yazacak.');
   const inputs=prompts[game].map((value,i)=>{
     const input=field(m,'Soru '+(i+1),'textarea');
     input.value=value;input.maxLength=180;input.required=true;
     input.placeholder=game==='group'?'Kim daha çok sürpriz yapar?':'Birlikte nereye gitmek isterdin?';
     input.oninput=()=>{prompts[game][i]=input.value;input.setCustomValidity('')};
     return input;
   });
   button(m,'Oda ayarları',()=>{
     for(const input of inputs){
       if(!input.value.trim())input.setCustomValidity('Lütfen sorunu yaz.');
       if(!input.reportValidity())return;
     }
     setup(game,prompts[game].map(s=>s.trim()));
   });
 }
 function setup(game,custom){
   const m=page(games[game][0],game==='quiz'?edit:custom?()=>compose(game):home);
   if(game!=='quiz')add(m,'p',custom?'Bu odada yazdığın sorular kullanılacak.':'Bu odada hazır sorular kullanılacak.');
   const capacity=field(m,'Kişi sınırı (sen dahil, 2–50)','input');
   Object.assign(capacity,{type:'number',min:2,max:50,value:8,required:true});
   const mode=field(m,'Nasıl oynayalım?','select');
   add(mode,'option','Birlikte başlayalım');add(mode,'option','Herkes kendi zamanında oynasın');
   let duration;
   if(game==='quiz'){
     duration=field(m,'Soru başına süre','select');
     for(const s of [30,15,60,0])add(duration,'option',s?s+' saniye':'Süresiz').value=s;
     add(m,'p','Sen testi hazırlarsın. Arkadaşların kendi hızlarında çözer. Oda dolana veya kapanana kadar aynı daveti paylaşabilirsiniz.');
   }
   if(game==='group')add(m,'p','Herkes katılınca oyunu başlat. Sonrasında yeni oyuncu alınmaz. Birlikte oynarken turları sen ilerletirsin.');
   form(m,'Oda kur',async()=>{
     if(!capacity.reportValidity())throw Error('2–50 arasında bir tam sayı seç.');
     const result=await api('create',{game,custom,capacity:+capacity.value,live:!mode.selectedIndex,seconds:+(duration?.value||0),questions:game==='quiz'?draft:undefined});
     if(game==='quiz'&&m.isConnected)editor=draft=null;
     return result;
   });
 }
 function room(code){
   const m=page('Oyun odası');
   const invite=add(m,'section','','invite');
   add(invite,'strong',code);
   const url=location.origin+'/#room='+code;
   button(invite,'Daveti paylaş',async()=>{
     try{if(navigator.share)await navigator.share({url});else{await navigator.clipboard.writeText(url);msg.textContent='Bağlantı kopyalandı.'}}
     catch(e){if(e.name!=='AbortError')prompt('Bağlantıyı kopyala',url)}
   },true);
   const msg=add(m,'p','','fine');msg.setAttribute('role','status');
   const area=add(m,'section','','turn');
   const board=add(m,'section','','board');
   const refresh=button(m,'Güncelle',()=>send(),true);
   let busy=false,signature='',answerText='',pending,failures=0;
   async function send(op='state',data={}){
     if(!m.isConnected)return;
     if(busy){
       if(busy==='state'&&op!=='state'&&!pending){
         pending=()=>send(op,data);area.inert=true;
       }
       return;
     }
     busy=op;clearTimeout(timer);refresh.disabled=true;
     if(op!=='state')area.inert=true;
     try{
       const s=await api(op,{code,...data}).catch(async e=>{
         if(e.reason!=='seat'||!m.isConnected)throw e;
         msg.textContent='Odaya yeniden bağlanılıyor…';
         const state=await enterRoom(api,code,()=>m.isConnected);
         return op==='state'?state:api(op,{code,...data});
       });
       if(!m.isConnected)return;
       failures=0;msg.textContent='';draw(s);
       if(!s.closed && !(s.game==='quiz'&&s.question))timer=setTimeout(poll,s.live?5000:18000);
     }catch(e){
       if(!m.isConnected)return;
       msg.textContent=e.message;
       if(e.reason==='temporary'||op!=='state'){
         msg.textContent+=' Oda durumu yeniden kontrol ediliyor.';
         timer=setTimeout(poll,Math.min(30000,2000*2**failures++));
       }
     }finally{
       busy=false;refresh.disabled=false;area.inert=false;
       const next=pending;pending=null;next?.();
     }
   }
   function poll(){if(document.hidden)timer=setTimeout(poll,5000);else send()}
   function draw(s){
     const {game,host,started,closed,done,count,question,roster,live,round}=s;
     const label=p=>p.name+' · '+(p.seat+1);
     m.querySelector('h1').textContent=games[game][0];
     invite.hidden=closed||(game==='group'&&started);
     board.replaceChildren();
     for(const r of s.results.filter(Boolean)){
       add(board,'h3',r.text);
       r.votes.forEach((v,i)=>{if(v)add(board,'p',label(roster[i])+' — '+v+' oy')});
     }
     add(board,'h2','Odadakiler · '+roster.length+' / '+s.capacity);
     for(const p of [...roster].sort((a,b)=>(b.score??-1)-(a.score??-1))){
       const row=add(board,'div','','person');
       add(row,'strong',label(p)+(p.seat===0?' · Kurucu':''));
       add(row,'span',game==='group'?p.votesCast+' / '+count+' oy':p.reply??(p.score!=null?p.score+' / '+count+' doğru · %'+Math.round(p.score/count*100):p.done===count?'Tamamladı':''));
     }
     const sig=JSON.stringify([started,closed,round,done,question,game==='group'?roster.map(p=>p.done):null]);
     if(signature===sig)return;
     signature=sig;clearInterval(clock);area.replaceChildren();
     if(closed){add(area,'h2','Oda kapatıldı');return}
     if(!started){
       add(area,'p',host?'Arkadaşlarını davet et. Hazır olduğunuzda başlat.':'Kurucunun oyunu başlatması bekleniyor.');
       if(host)button(area,'Oyunu başlat',()=>send('start'));
     }else if(game==='quiz'&&host)add(area,'p','Tamamlanan testlerin puanları aşağıda görünecek.');
     else{
       const index=game==='group'&&live?round:done;
       const answer=a=>send('answer',{index,answer:a});
       if(s.feedback&&!question)add(area,'p',(s.feedback.expired?'Süre doldu. ':'')+(s.feedback.right?'✓ Doğru! ':'Doğru cevap: ')+s.feedback.answer,'feedback');
       if(index>=count)add(area,'h2',game==='group'&&live?'Turlar bitti 🎉':'Tamamladın! 🎉');
       else if(game==='quiz'&&!question){
         add(area,'p',s.seconds?'Soruyu açınca '+s.seconds+' saniyen var.':'Süre sınırı yok.');
         button(area,done?'Sonraki soru':'Testi başlat',()=>send('begin',{index}));
       }else{
         add(area,'small','Soru '+(index+1)+' / '+count);
         add(area,'h2',question.text);
         if(game==='quiz'){
           if(s.remaining!==null){
             const end=Date.now()+s.remaining;
             const time=add(area,'strong','');
             clock=setInterval(()=>{
               const left=Math.max(0,Math.ceil((end-Date.now())/1000));time.textContent=left+' sn';
               if(!left&&!busy){clearInterval(clock);signature='';answer(-1)}
             },200);
           }
           question.options.forEach((o,i)=>button(area,'ABCD'[i]+' · '+o,()=>answer(i),true));
         }else if(game==='daily'){
           const input=field(area,'Cevabını yaz. Cevap veren oda üyeleri okuyabilir.','textarea');
           input.maxLength=240;input.value=answerText;input.oninput=()=>answerText=input.value;
           button(area,'Cevabı gönder',()=>answer(input.value));
         }else{
           if(done<=index){
             add(area,'p','Kendini de seçebilirsin. Sadece oy toplamları gösterilir.');
             const options=add(area,'div','','votes');
             roster.forEach(p=>button(options,label(p),()=>answer(p.seat),true));
           }else add(area,'p','Oyun alındı. Turun bitmesini bekle.');
           if(host&&live){
             const missing=roster.filter(p=>p.done<=round).length;
             button(area,'Turu bitir · '+(roster.length-missing)+' oy',()=>{
               if(!missing||confirm('Henüz herkes oy vermedi. Turu bitirelim mi?'))send('next',{round});
             });
           }
         }
       }
     }
     if(host)button(area,'Odayı kapat',()=>{if(confirm('Katılım ve cevap gönderimi sona ersin mi?'))send('close')},true);
   }
   send();
 }
 const code=new URLSearchParams(location.hash.slice(1)).get('room');
 if(code)join(code);else if(location.search==='?create=1')edit();else home();
 return ()=>{active=false;stop();try{sessionStorage.removeItem(storage)}catch{}};
}
