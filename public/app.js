import {deck,loadPosters} from './deck.js';
import {tasteMap} from './map.js';

const el=id=>document.getElementById(id),screen=el('screen'),dialog=el('confirm');
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const put=(id,value)=>el(id).textContent=value;
const updateMap=tasteMap(el('maps'));

let epoch,entryState,current,page='home',timer,writing=false,revision=0;

function ask(title,detail,choices=['Confirm'],hard=false){
 const word=el('resetWord');
 el('typeReset').hidden=!hard;
 word.value='';
 word.oninput=null;
 dialog.classList.toggle('danger',hard);
 put('question',title);put('detail',detail);el('choices').replaceChildren();
 dialog.returnValue='';
 return new Promise(resolve=>{
   choices.forEach((text,i)=>{
    const b=document.createElement('button');b.textContent=text;
    if(hard){
      b.disabled=true;
      word.oninput=()=>{b.disabled=word.value!=='RESET'};
    }
    b.onclick=()=>dialog.close(String(i));el('choices').append(b);
   });
   el('cancel').onclick=()=>dialog.close('');
   dialog.onclose=()=>resolve(dialog.returnValue===''?null:Number(dialog.returnValue));
   dialog.showModal();
   if(hard)word.focus();
 });
}
async function confirm(title,detail,action){
 if(await ask(title,detail)!==null)send(action);
}
async function request(body){
 const res=await fetch('/api/trip',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({...body,epoch}),signal:AbortSignal.timeout(15000)});
 const data=await res.json();
 if(!res.ok)throw Error(data.detail||'Could not load Movie Night.');
 return data;
}

// Writes supersede in-flight polls. A late read must never replace a newer ballot.
async function send(body={},delay=0){
 if(writing)return false;
 clearTimeout(timer);
 const seq=++revision;
 writing=!!body.action;
 if(writing)put('error','');
 let failed=false;
 try{
  let [data]=await Promise.all([request(body),new Promise(resolve=>setTimeout(resolve,delay))]);
  if(seq!==revision)return false;
  put('error','');
  // Drop all old UI, gestures and map snapshots after any reset.
  if(epoch!==undefined&&epoch!==(data.epoch??0)){
    location.reload();
    return true;
  }
  epoch=data.epoch??0;
  if(['setup','waiting','join'].includes(data.phase)){
   const state=JSON.stringify(data);
   if(entryState===state&&screen.children.length&&!el('retry'))return true;
   entryState=state;
   current=null;entry(data);return true;
  }
  entryState=null;
  const old=current;
  current=data;
  if(JSON.stringify(old)===JSON.stringify(data))return true;
  const changed=old?.round!==data.round||old?.phase!==data.phase;
  if(changed||old?.paused!==data.paused||old?.film?.title!==data.film?.title)dialog.close('');
  if(body.action==='vote'&&data.count===20)page='maps';
  else if(changed&&!(data.phase==='intermission'&&page==='host'))page='home';
  // Progress from another voter must not disturb a gesture or an open synopsis.
  if(!body.action&&!changed&&page==='home'&&data.phase==='vote'&&data.film&&old.film?.title===data.film.title)return true;
  const enter=changed||body.action==='vote'&&data.count===20;
  render(enter);
  return true;
 }catch(e){
  if(seq!==revision)return false;
  failed=true;put('error',e.message);
  if(!current&&!el('entry')){
   screen.innerHTML='<button class="wide" id="retry">Try again</button>';
   el('retry').onclick=()=>send();
  }
  return false;
 }finally{
   if(seq===revision){
     writing=false;
     timer=setTimeout(()=>send(),failed&&body.action?200:current?.phase==='done'?12000:4000);
   }
 }
}

function entry(data){
 if(data.phase==='waiting'){
  screen.innerHTML='<div class="eyebrow">3 rounds · 20 films each</div><h1 id="waiting">Movie night</h1><p>Waiting for the host to open nominations. This page will update automatically.</p>';
  return;
 }
 const setup=data.phase==='setup';
 if(!setup&&!data.open){screen.textContent='Voting is closed to new participants. To resume, sign in with the account you used to join.';return}
 screen.innerHTML=`<div class="eyebrow">3 rounds · 20 films each</div>
   <h1>${setup?'Welcome, host':'Join movie night'}</h1>
   <p>${setup?'Choose the total number of voters, including you. Everyone needs site access before they can join.':'Vote privately. After everyone finishes, you can compare taste profiles.'}</p>
   <form class="panel" id="entry"><label for="name">Your name</label>
   <input id="name" maxlength="26" required autocomplete="given-name" placeholder="First name or nickname">
   ${setup?`<label for="people">Group size, including you</label><select id="people">${Array.from({length:11},(_,i)=>`<option>${i+2}</option>`).join('')}</select>`:''}
   <button class="primary">${setup?'Open nominations':'Join'}</button></form>
   <p>Your ballot is saved to your signed-in account.</p>`;
 el('entry').onsubmit=e=>{
  e.preventDefault();
  send({action:setup?'setup':'join',name:el('name').value,people:Number(el('people')?.value)});
 };
}
function nominations(s){
 const previous=el('films'),typing=previous&&document.activeElement===previous;
 const query=previous?.value||'';
 screen.innerHTML=`<div class="eyebrow">${s.joined} of ${s.people} joined</div><h1>Movie night</h1>
  <p>${s.names.map(esc).join(' · ')}</p>
  ${s.host?'<button id="invite" class="wide">Copy invitation link</button>':''}
  <p>Rate 60 familiar films over three rounds. We’ll use your votes to find five more films for the group, from hidden gems to big favourites.</p>
  <div class="panel"><label for="films">Suggest a film <small>· Optional</small></label>
    <input id="films" type="search" autocomplete="off" placeholder="Search 20,000 films by title">
    <div id="hits" aria-live="polite"></div>
    <div id="saved">${s.picks.map((title,i)=>`<button data-index="${i}" aria-label="Remove ${esc(title)}">${esc(title)} ×</button>`).join('')}</div>
    <small>English and Hindi · 1960 onwards. Add as many as you like. We rotate through suggestions for up to four slots each round.</small>
  </div>
  ${s.host?'<button class="primary" id="start">Open round 1</button>':'<p>You’re in. Voting opens when the host starts round 1.</p>'}`;
 const input=el('films'),hits=el('hits');
 let delay,seq=0;
 function search(){
   clearTimeout(delay);
   const generation=++seq,q=input.value.trim();
   hits.replaceChildren();
   if(!q)return;
   hits.textContent='Searching…';
   delay=setTimeout(async()=>{
    try{
     const {results}=await request({action:'search',query:q});
     if(generation!==seq||!input.isConnected)return;
     hits.textContent=results?.length?'':'No matching films.';
     for(const film of results||[]){
       const b=document.createElement('button');
       b.disabled=s.picks.includes(film.title);
       b.innerHTML=`<span>${esc(film.title)}<small>${film.year} · ${film.language==='hi'?'Hindi':'English'}${film.director?' · '+esc(film.director):''}</small></span><strong>${b.disabled?'Added':'＋'}</strong>`;
       b.onclick=()=>{if(!writing){input.value='';send({action:'nominate',title:film.title})}};
       hits.append(b);
     }
    }catch(e){if(generation===seq)hits.textContent=e.message}
   },180);
 }
 input.oninput=search;input.value=query;
 if(typing)input.focus();
 if(query)search();
 for(const button of el('saved').querySelectorAll('button')){
   button.onclick=()=>send({action:'remove',title:s.picks[Number(button.dataset.index)]});
 }
 if(!s.host)return;
 el('invite').onclick=async()=>{
  const link=location.origin+'/';
  try{await navigator.clipboard.writeText(link);put('invite','Link copied')}
  catch{window.prompt('Copy this invitation',link)}
 };
 el('start').disabled=s.joined<s.people;
 el('start').onclick=()=>confirm('Open round 1?','Nominations will close and everyone will receive their first 20 films.',{action:'start'});
}
async function resetGame(s,scope,label,detail){
 const hard=scope==='hard';
 const choice=await ask(label+'?',detail+' This cannot be undone.',[label],hard);
 if(choice===null)return;
 const confirmation=hard?el('resetWord').value:undefined;
 await send({action:'reset',scope,phase:s.phase,round:s.round,confirmation});
}
function host(s){
 const results=s.phase==='watch'||s.phase==='done';
 el('roundControls').hidden=!s.progress;
 el('restarts').hidden=!s.round;
 const extra=results?' This also clears the reveal, watched count and vetoes.':'';
 put('roundHelp','Clear everyone’s votes for round '+s.round+' and reopen the same 20 films in a new order.'+(s.round>1?' Earlier rounds stay intact.':'')+extra);
 el('restartRound').onclick=()=>resetGame(s,'round','Restart round '+s.round,el('roundHelp').textContent);
 el('restartVoting').onclick=()=>resetGame(s,'voting','Restart voting',el('votingHelp').textContent);
 el('hardReset').onclick=()=>resetGame(s,'hard','Hard reset',el('hardHelp').textContent);
 if(!s.progress){
   put('phase',results?'Results':'Nominations');
   put('head',results?'Voting complete':s.joined+' of '+s.people+' joined');
   return;
 }
 const ready=s.phase==='intermission',final=s.round===3;
 const release=final?'Reveal the shortlist':'Release round '+(s.round+1);
 put('phase',ready?'Intermission':s.paused?'Paused':'Voting open');
 put('head','Round '+s.round+' of 3');
 el('road').innerHTML=['Round 1','Round 2','Round 3','Reveal'].map((t,i)=>
   `<span class="stage ${i===s.round-1?'now':i<s.round-1?'past':''}">${t}</span>`).join('');
 put('caption',ready?'Round complete':'Voting progress');
 put('status',ready?'Everyone’s in.':s.finished+' of '+s.people+' finished');
 el('meter').innerHTML=s.progress.map(p=>`<span><i style="width:${p.count*5}%;background:${p.count===20?'#347456':'#d5794b'}"></i></span>`).join('');
 put('notice',ready?'Everyone can explore the group’s taste maps. '+(final?'The five recommendations stay hidden until you reveal them.':'The next round stays closed until you release it.'):
   s.paused?'Voting is paused. All submitted votes are saved.':'Personal maps appear after 20 votes. Group profiles unlock when everyone finishes.');
 el('players').innerHTML=s.progress.map(({name,count})=>`<div class="voter"><span class="initial">${esc(Array.from(name)[0])}</span><b>${esc(name)}</b>
  ${count===20?'<small>Finished</small>':`<span class="mini"><i style="width:${count*5}%"></i></span><small class="pending">${count} / 20</small>`}</div>`).join('');
 el('pause').hidden=ready;
 put('pause',s.paused?'Resume voting':'Pause voting');
 el('pause').onclick=()=>send({action:s.paused?'resume':'pause',round:s.round});
 el('next').disabled=!ready;put('next',release);
 el('next').onclick=()=>confirm(release+'?',final?'Show all five films to everyone now? Choose what to watch together.':'Open the next 20 films for everyone? Completed maps stay available.',{action:'release',round:s.round});
 put('note',ready?'Only you can release this stage.':'All ballots are required before release.');
}
function watch(s){
 const open=new Set([...screen.querySelectorAll('.recommendation[open]')].map(x=>x.dataset.imdb));
 const history=s.watched?`<div class="watched-list"><div class="eyebrow">Watched together · ${s.watched}</div>
   ${s.history.map(esc).join(' · ')}</div>`:'';
 if(!s.shortlist.length){
   screen.innerHTML=`<h1>That’s a wrap.</h1>${history}`;
   return;
 }
 screen.innerHTML=`<div class="eyebrow"><span>Group picks</span><span>${s.watched} watched</span></div>
   <h1>Your shortlist</h1>
   <p class="intro">Choose together. Tap a film for details and why it made the list.</p>
   <div class="shortlist">${s.shortlist.map(({film:m,because},i)=>{
     const minutes=Number(m.minutes);
     const lang=m.language==='hi'?'Hindi':m.language==='en'?'English':'';
     const genres=m.genres.split(' ').map(genre=>genre==='sci-fi'?'Sci-fi':genre[0].toUpperCase()+genre.slice(1));
     return `<details class="recommendation ${i===0?'featured':''}" data-imdb="${esc(m.imdb)}" ${open.has(m.imdb)?'open':''}>
      <summary>
       <span class="poster"><span>${esc(m.year)}</span><img alt="" referrerpolicy="no-referrer" src="https://images.metahub.space/poster/medium/${esc(m.imdb)}/img"></span>
       <span class="film-label">
        ${i===0?'<span class="best">Best group match</span>':''}
        <strong>${esc(m.title)}</strong>
        <span class="genres">${genres.slice(0,3).map(esc).join(' · ')}</span>
        <span class="facts">${esc(m.year)} · ${Math.floor(minutes/60)}h ${minutes%60}m ${lang?'· '+lang:''}</span>
       </span>
       <span class="disclose" aria-hidden="true"></span>
      </summary>
      <div class="film-notes">
       <p>${esc(m.synopsis)}</p>
       <div class="mn-credits"><span>Director</span><span>${esc(m.director||'Unavailable')}</span><span>Cast</span><span>${esc(m.cast||'Unavailable')}</span></div>
       <div class="why"><b>Why this film?</b> ${esc(because||'It fits the group’s tastes and adds variety to the shortlist.')}</div>
       <div class="film-actions">
        <button class="pass" data-action="nope" ${s.nope?'':'disabled'}>${s.nope?'Use my Nope':'Nope used'}</button>
        ${s.host?'<button data-action="watched">Mark watched</button>':''}
       </div>
      </div>
     </details>`;
   }).join('')}</div>
   ${s.moreAfter!=null?'<button class="wide" id="moreFilms">Show 5 more</button>':''}
   ${history}`;
 loadPosters(screen);
 screen.querySelectorAll('.recommendation').forEach((row,i)=>{
   const title=s.shortlist[i].film.title;
   row.querySelector('[data-action=nope]').onclick=()=>confirm('Spend your only Nope?',
     'Remove “'+title+'” for everyone.'+(s.moreAfter!=null?' A new pick will take its place.':''),{action:'nope',title});
   if(s.host)row.querySelector('[data-action=watched]').onclick=()=>confirm('Mark “'+title+'” watched?',
     'Move this film to Watched together for everyone.',{action:'watched',title});
 });
 if(el('moreFilms'))el('moreFilms').onclick=async()=>{
   const start=s.shortlist.length;
   if(await send({action:'more',after:s.moreAfter})){
     const first=screen.querySelectorAll('.recommendation')[start];
     first?.querySelector('summary').focus({preventScroll:true});
     first?.scrollIntoView({block:'nearest'});
   }
 };
}
function show(to){
 if(writing)return;
 page=to;render(false);
}
function render(enter){
 const s=current,canHost=s.host,complete=s.phase==='intermission'||(s.phase==='vote'&&s.count===20);
 if(page==='home'&&complete)page='maps';
 const nav=el('nav');
 nav.replaceChildren();
 function link(text,to){
  const b=document.createElement('button');b.textContent=text;b.onclick=()=>show(to);nav.append(b);
 }
 if(page!=='home'&&!complete)link(s.phase==='nominate'?'Nominations':s.phase==='vote'?'Ballot':'Results','home');
 if(s.maps?.length&&page!=='maps')link('Taste maps','maps');
 if(canHost&&page!=='host')link('Host controls','host');
 put('who',s.name+(s.host?' · Host':'')+' · '+s.people+' people · Private ballot');
 for(const id of ['screen','maps','host'])el(id).hidden=id!==(page==='home'?'screen':page);
 if(page==='host'){host(s);return}
 if(page==='maps'){
  updateMap(s.maps,enter);
  if(!s.maps[0].friends)put('access',s.finished+' of '+s.people+' finished · Private');
  el('backHost').hidden=!canHost&&complete;
  put('backHost',canHost?'Host controls':s.phase==='vote'?'Back to ballot':'Back to results');
  el('backHost').onclick=()=>show(canHost?'host':'home');
  if(complete)put('who',s.name+' · '+(s.phase==='intermission'?(s.round===3?'Waiting for the host to reveal the shortlist.':'Waiting for the host to release round '+(s.round+1)+'.'):'Group profiles unlock when everyone finishes.'));
  return;
 }
 if(s.phase==='nominate')nominations(s);
 else if(s.phase==='vote'){
   if(s.paused)screen.innerHTML='<h1>Voting paused</h1><p>Your votes are saved. Voting resumes when the host reopens this round.</p>';
   else deck(screen,s,{send});
 }else watch(s);
}
send();
