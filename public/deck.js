const motion=!matchMedia('(prefers-reduced-motion: reduce)').matches;
const colors=['#ba6553','#749db0','#ae844b','#8d74a7','#59947c'];

export function ticket(film,vote=false){
 const m=Object.fromEntries(Object.entries(film).map(([k,v])=>[k,String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')]));
 const time=Number(m.minutes),url='https://images.metahub.space/poster/medium/'+m.imdb+'/img';
 // All fields are build-time catalog data. No user-provided markup.
 return `<article class="mn-ticket ${vote?'mn-active':''}">
   <div class="poster" style="--accent:${colors[+m.year%5]}">
    <span>${m.title}</span>
    <img class="blur" referrerpolicy="no-referrer" alt="" draggable="false" src="${url}">
    <img referrerpolicy="no-referrer" alt="" draggable="false" src="${url}">
   </div>
   <div class="mn-body"><h2>${m.title}</h2>
    <div class="mn-sub">${m.year} · ${Math.floor(time/60)}h ${time%60}m · ${m.genres.split(' ').join(' · ')}</div>
    <div class="mn-credits"><span>Director</span><span>${m.director||'Unavailable'}</span><span>Cast</span><span>${m.cast||'Unavailable'}</span></div>
    <p class="mn-synopsis" ${vote?'hidden':''}>${m.synopsis}</p>
    ${vote?`<div class="mn-stub mn-row"><span>${m.language==='hi'?'Hindi':m.language==='en'?'English':'Movie Night'}</span>
     <button id="more" aria-expanded="false">Synopsis ↓</button></div>`:''}
   </div>
   <div class="mn-stamp" aria-hidden="true"></div>
 </article>`;
}

export function loadPosters(screen){
 for(const img of screen.querySelectorAll('.poster img')){
   const ready=()=>img.naturalWidth?img.classList.add('loaded'):img.remove();
   img.onload=img.onerror=ready;
   if(img.complete)ready();
 }
}

const options=['Pass','Fine by me','Yes'];
export function direction(x,y){
 if(Math.abs(y)<Math.max(12,Math.abs(x)*.24))return -1;
 return (y<0?0:3)+(Math.abs(x)<Math.abs(y)*.46?1:x<0?0:2);
}
export function deck(screen,s,{send,ask}){
 const id=s.film.title;
 const q=selector=>screen.querySelector(selector);
 const hint=offset=>options.map((label,i)=>'<span>'+['↖','↑','↗','↙','↓','↘'][offset+i]+' '+label+'</span>').join('');
 const bars=Array.from({length:20},(_,i)=>`<i class="${i<s.count?'voted':i===s.count?'next':''}"></i>`);
 const backs=s.upcoming.map((movie,i)=>`<div class="mn-ticket mn-back" data-depth="${i+1}" aria-hidden="true"
    style="background:${i?'#699181':'#a3c5b2'}">${ticket(movie)}</div>`).reverse();
 screen.innerHTML=`<div class="mn-meta"><span>Round ${s.round} / 3</span><span>${s.count} of 20 rated</span></div>
  <div class="mn-track">${bars.join('')}</div>
  <div class="mn-board">
   <div class="mn-guide top"><small>Haven’t seen</small><div>${hint(0)}</div></div>
   <div class="mn-stack">${backs.join('')}${ticket(s.film,true)}</div>
   <div class="mn-guide bottom"><div>${hint(3)}</div><small>Seen</small></div>
  </div>
  <div class="mn-hint"><button id="guide" aria-pressed="false">Show guide</button> · <button id="tap">Vote by tap</button>${s.undo?' · <button id="undo">Undo</button>':''}</div>
  <div class="mn-aim" aria-live="polite">Swipe up if new to you, down if seen.</div>`;
 loadPosters(screen);
 const card=q('.mn-active'),board=q('.mn-board'),aim=q('.mn-aim');
 const zones=[...screen.querySelectorAll('.mn-guide span')];
 let pinned=false;
 function guide(show,index=-1,ready=false){
  board.classList.toggle('guiding',show);
  zones.forEach((z,i)=>{
    z.classList.toggle('active',i===index);
    z.classList.toggle('ready',i===index&&ready);
  });
  aim.textContent=!show?'Swipe up if new to you, down if seen.':index<0?'Left to pass, straight for fine, right for yes':
   (ready?'Release':'Keep dragging')+' · '+options[index%3]+' · '+(index<3?'Haven’t seen':'Seen');
 }
 q('#guide').onclick=()=>{
  if(locked||drag)return;
  pinned=!pinned;guide(pinned);
  q('#guide').textContent=pinned?'Hide guide':'Show guide';
  q('#guide').setAttribute('aria-pressed',String(pinned));
 };
 const back=Array.from(screen.querySelectorAll('.mn-back'));
 let drag=null,locked=false;
 function lift(amount){
  for(const b of back){
    const d=Number(b.dataset.depth)-amount;
    b.style.transform=`translateY(${d*7}px) scaleX(${1-d*.055})`;
  }
 }
 lift(0);
 function spring(){
  card.style.transition='transform .32s cubic-bezier(.2,1.4,.35,1),opacity .18s';
  card.style.transform='';card.style.opacity='1';guide(pinned);lift(0);
 }
 function toggle(){
   const p=card.querySelector('p');
   p.hidden=!p.hidden;q('#more').textContent=p.hidden?'Synopsis ↓':'Less ↑';
   q('#more').setAttribute('aria-expanded',!p.hidden);
 }
 q('#more').onclick=toggle;
 if(s.undo)q('#undo').onclick=()=>{if(!locked)send({action:'undo',title:s.undo})};
 q('#tap').onclick=async()=>{
   if(locked||drag)return;
   const seen=await ask('Have you seen it?',id,['Haven’t seen','Seen']);
   if(seen===null||!card.isConnected)return;
   const choice=await ask(seen?'How did you like it?':'Would you watch it?',id,
     seen?['Disliked it','It was okay','Loved it']:options);
   if(choice!==null&&card.isConnected)cast(choice+3*seen);
 };
 async function cast(index){
  if(locked)return;
  locked=true;
  const value=index%3-1,seen=index>=3;
  const body={action:'vote',value,seen,title:id};
  guide(false);aim.textContent=options[index%3]+' · '+(seen?'Seen':'Haven’t seen');
  lift(1);
  card.style.transition='transform .24s ease-in,opacity .24s ease-in';
  card.style.transform=`translate(${value*155}%,${(seen?1:-1)*(value===0?138:86)}%) rotate(${value*24}deg)`;
  card.style.opacity=0;
  const ok=await send(body,motion?240:0);
  if(!ok&&card.isConnected){spring();locked=false}
 }
 card.onpointerdown=e=>{
  if(locked||drag||!e.isPrimary||e.button!==0||e.target.closest('button,label'))return;
  drag={x:e.clientX,y:e.clientY,id:e.pointerId};card.setPointerCapture(e.pointerId);card.style.transition='none';
 };
 function track(e){
  const x=e.clientX-drag.x,y=e.clientY-drag.y,d=Math.hypot(x,y);
  const index=direction(x,y),ready=d>=Math.min(68,card.offsetWidth*.18)&&index>=0;
  const pull=Math.min(1,d/85);
  const scale=pull/Math.max(1,d);
  guide(d>=7||pinned,index,ready);
  card.style.transform='translate('+x*scale*33+'px,'+y*scale*19+'px) rotate('+x*scale*4+'deg) scale('+(1-pull*.1)+')';
  lift(pull*.7);
  return {index,ready,d};
 }
 card.onpointermove=e=>{if(drag&&drag.id===e.pointerId)track(e)};
 card.onlostpointercapture=card.onpointercancel=e=>{
  if(drag&&drag.id===e.pointerId){drag=null;spring()}
 };
 card.onpointerup=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const {index,ready,d}=track(e);
  drag=null;
  if(ready)cast(index);
  else{spring();if(d<7)toggle()}
 };
}
