const motion=!matchMedia('(prefers-reduced-motion: reduce)').matches;
const colors=['#ba6553','#749db0','#ae844b','#8d74a7','#59947c'];

export function ticket(m,vote=false,seen=false){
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
    <div class="mn-credits"><span>Director</span><span>${m.director}</span><span>Cast</span><span>${m.cast}</span></div>
    <p class="mn-synopsis" ${vote?'hidden':''}>${m.synopsis}</p>
    ${vote?`<div class="mn-stub mn-row"><label><input id="seen" type="checkbox" ${seen?'checked':''}> Already seen</label>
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

export function deck(screen,s,{send,ask,seen}){
 const id=s.film.title;
 const q=selector=>screen.querySelector(selector);
 const bars=Array.from({length:20},(_,i)=>`<i class="${i<s.count?'voted':i===s.count?'next':''}"></i>`);
 const backs=s.upcoming.map((movie,i)=>`<div class="mn-ticket mn-back" data-depth="${i+1}" aria-hidden="true"
    style="background:${i?'#699181':'#a3c5b2'}">${ticket(movie)}</div>`).reverse();
 screen.innerHTML=`<div class="mn-meta"><span>Round ${s.round} / 3</span><span>${s.count} of 20 rated</span></div>
  <div class="mn-track">${bars.join('')}</div>
  <div class="mn-stack">${backs.join('')}${ticket(s.film,true,seen.has(id))}</div>
  <div class="mn-actions"><button><b>←</b>Pass</button><button><b>↑</b>Fine by me</button><button><b>→</b>Yes</button></div>
  <div class="mn-hint">Swipe or tap a choice ${s.undo?'<button id="undo">Undo last vote</button>':''}</div>`;
 loadPosters(screen);
 const card=q('.mn-active'),stamp=card.querySelector('.mn-stamp'),check=q('#seen');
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
  card.style.transform='';card.style.opacity='1';stamp.style.opacity=0;lift(0);
 }
 function toggle(){
   const p=card.querySelector('p');
   p.hidden=!p.hidden;q('#more').textContent=p.hidden?'Synopsis ↓':'Less ↑';
   q('#more').setAttribute('aria-expanded',!p.hidden);
 }
 q('#more').onclick=toggle;
 check.onchange=()=>check.checked?seen.add(id):seen.delete(id);
 if(s.undo)q('#undo').onclick=()=>{if(!locked)send({action:'undo',title:s.undo})};
 async function cast(value){
  if(locked)return;
  locked=true;
  const body={action:'vote',value,seen:check.checked,title:id};
  if(value===-1&&body.seen){
   spring();
   const reason=await ask('Why pass?','Both choices count as a pass. Skipping a rewatch won’t count against similar films.',['Just skipping a rewatch','Not my taste']);
   if(reason===null||!card.isConnected){locked=false;return}
   body.fatigue=reason===0;
  }
  lift(1);
  card.style.transition='transform .24s ease-in,opacity .24s ease-in';
  card.style.transform=`translate(${value*155}%,${value===0?-138:-21}%) rotate(${value*24}deg)`;
  card.style.opacity=0;
  const ok=await send(body,motion?240:0);
  if(!ok&&card.isConnected){spring();locked=false}
 }
 screen.querySelectorAll('.mn-actions button').forEach((b,i)=>b.onclick=()=>cast(i-1));
 card.onpointerdown=e=>{
  if(locked||!e.isPrimary||e.button!==0||e.target.closest('button,label'))return;
  drag={x:e.clientX,y:e.clientY,t:e.timeStamp};card.setPointerCapture(e.pointerId);card.style.transition='none';
 };
 const direction=(x,y)=>-y>Math.abs(x)?0:Math.sign(x);
 card.onpointermove=e=>{
  if(!drag||!e.isPrimary)return;
  const x=e.clientX-drag.x,y=e.clientY-drag.y,v=direction(x,y);
  const f=Math.min(1,Math.max(Math.abs(x),-y)/(card.offsetWidth*.21));
  card.style.transform=`translate(${x}px,${y}px) rotate(${x*.055}deg)`;
  stamp.textContent=['PASS','FINE BY ME','YES'][v+1];
  stamp.style.color=['#ffa184','#a1dfff','#adffc8'][v+1];stamp.style.opacity=f;lift(f*.7);
 };
 card.onpointercancel=()=>{drag=null;spring()};
 card.onpointerup=e=>{
  if(!drag||!e.isPrimary)return;
  const x=e.clientX-drag.x,y=e.clientY-drag.y,d=Math.max(Math.abs(x),-y),dt=Math.max(16,e.timeStamp-drag.t);
  drag=null;
  if(Math.abs(x)+Math.abs(y)<7){spring();toggle();return}
  if((y<0||Math.abs(x)>y)&&(d>card.offsetWidth*.21||(d>27&&d/dt>.55)))cast(direction(x,y));
  else spring();
 };
}
