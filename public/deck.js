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
     <button id="more" aria-expanded="false">Synopsis</button></div>`:''}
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
export function deck(screen,s,{send}){
 const id=s.film.title;
 const q=selector=>screen.querySelector(selector);
 const bars=Array.from({length:20},(_,i)=>`<i class="${i<s.count?'voted':i===s.count?'next':''}"></i>`);
 const backs=s.upcoming.map((movie,i)=>`<div class="mn-ticket mn-back" data-depth="${i+1}" aria-hidden="true"
    style="background:${i?'#699181':'#a3c5b2'}">${ticket(movie)}</div>`).reverse();
 screen.innerHTML=`<div class="mn-meta"><span>Round ${s.round} / 3</span><span>${s.count} of 20 rated</span></div>
  <div class="mn-track">${bars.join('')}</div>
  <div class="mn-stack">${backs.join('')}${ticket(s.film,true)}</div>
  <div class="mn-actions ballot-choices">${options.map((label,i)=>`<button id="choice${i}">${label}</button>`).join('')}</div>
  <div class="mn-hint"><span class="mn-aim" aria-live="polite"></span>${s.undo?'<button id="undo">Undo</button>':''}</div>`;
 loadPosters(screen);
 const card=q('.mn-active'),aim=q('.mn-aim'),stamp=q('.mn-stamp');
 const buttons=options.map((_,i)=>q('#choice'+i));
 const hint='Swipe left to pass, right for yes, or tap a choice.';
 function feedback(value,ready=false){
  buttons.forEach((button,i)=>button.classList.toggle('target',value!==0&&value===i-1));
  aim.textContent=value?(ready?'Release for ':'Keep dragging for ')+options[value+1]:hint;
  stamp.style.opacity=value?(ready?'1':'.65'):'0';
  stamp.style.color=value<0?'#ffae91':'#bef7cf';
  stamp.textContent=value?options[value+1].toUpperCase():'';
 }
 feedback(0);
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
  card.style.transform='';card.style.opacity='1';feedback(0);lift(0);
 }
 function toggle(){
   const p=card.querySelector('p');
   p.hidden=!p.hidden;q('#more').textContent=p.hidden?'Synopsis':'Less';
   q('#more').setAttribute('aria-expanded',!p.hidden);
 }
 q('#more').onclick=toggle;
 if(s.undo)q('#undo').onclick=()=>{if(!locked)send({action:'undo',title:s.undo})};
 buttons.forEach((button,i)=>button.onclick=()=>{if(!drag)cast(i-1)});
 async function cast(value){
  if(locked)return;
  locked=true;
  const body={action:'vote',value,title:id};
  aim.textContent=options[value+1];
  lift(1);
  card.style.transition='transform .23s ease-in,opacity .21s ease-in';
  card.style.transform=value?'translateX('+value*155+'%) rotate('+value*18+'deg)':'scale(.92)';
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
  const value=Math.abs(x)>Math.max(7,Math.abs(y)*.95)?Math.sign(x):0;
  const ready=value!==0&&Math.abs(x)>=Math.min(70,card.offsetWidth*.2);
  const pull=Math.min(1,Math.abs(x)/85);
  feedback(value,ready);
  card.style.transform='translate('+x+'px,'+Math.max(-20,Math.min(20,y*.22))+'px) rotate('+Math.max(-14,Math.min(14,x*.052))+'deg)';
  lift(pull*.7);
  return {value,ready,d};
 }
 card.onpointermove=e=>{if(drag&&drag.id===e.pointerId)track(e)};
 card.onlostpointercapture=card.onpointercancel=e=>{
  if(drag&&drag.id===e.pointerId){drag=null;spring()}
 };
 card.onpointerup=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const {value,ready,d}=track(e);
  drag=null;
  if(ready)cast(value);
  else{spring();if(d<7)toggle()}
 };
}
