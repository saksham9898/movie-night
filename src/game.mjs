// All trip sizes use the same recommendation and selection rules.
const movies = FILMS;
const size=20, rounds=3;
const mean=a=>a.reduce((v,x)=>v+x,0)/Math.max(1,a.length);
const top=a=>mean(a.sort((a,b)=>b-a).slice(0,3));
const features=['themes','style','genres','directors','companies'];
const weights=[.25,.30,.15,.2,.1];
const channels=features.map((key,j)=>{
  const sets=movies.map(m=>new Set(m[key].split(' ').filter(Boolean)));
  const counts=new Map();
  for(const row of sets) for(const t of row)counts.set(t,(counts.get(t)||0)+1);
  const idf=t=>(1+Math.log((1+movies.length)/(1+counts.get(t))))**2;
  const norm=sets.map(row=>Math.sqrt([...row].reduce((n,t)=>n+idf(t),0)));
  return (i,k)=>{
    let common=0;
    for(const t of sets[i]) if(sets[k].has(t))common+=j<2?idf(t):1;
    return j<2?common/(norm[i]*norm[k]||1):common/(sets[i].size+sets[k].size-common||1);
  };
});
const cache=new Map();
function similarity(i,k){
  const key=Math.min(i,k)*movies.length+Math.max(i,k);
  if(!cache.has(key))cache.set(key,channels.reduce((sum,f,j)=>sum+weights[j]*f(i,k),0));
  return cache.get(key);
}
function discover(s,scheduled){
  if(scheduled.length===size)return scheduled;
  const used=s.rounds.flat().filter(i=>i>=0);
  const pool=movies.map((_,i)=>i).filter(i=>!used.includes(i)&&!scheduled.includes(i)).map(i=>{
    const sim=used.map(k=>similarity(i,k));
    const profile=s.players.map(p=>{
      const yes=[],no=[];
      used.forEach((k,j)=>{
        const v=p.votes[k];
        if(v.value===1)yes.push(sim[j]);
        if(v.value===-1&&!v.fatigue)no.push(sim[j]);
      });
      return top(yes)-.5*top(no);
    });
    const avg=mean(profile);
    const group=avg-.5*Math.sqrt(mean(profile.map(x=>(x-avg)**2)));
    const fit=Math.max(0,Math.min(1,(group+.5)/1.5));
    return {i,relevance:.7*fit+.15*(movies[i].quality??.5)+.15*(movies[i].novelty??.5),
            overlap:Math.max(0,...scheduled.filter(k=>k>=0).map(k=>similarity(i,k))), familiarity:Math.max(0,...sim)};
  });
  const batch=scheduled.slice();
  while(batch.length<size){
    const score=x=>.8*x.relevance-.2*x.overlap-(batch.length>=18?.35*x.familiarity:0);
    const best=pool.reduce((a,b)=>score(a)>=score(b)?a:b);
    batch.push(best.i);
    pool.splice(pool.indexOf(best),1);
    for(const x of pool)x.overlap=Math.max(x.overlap,similarity(x.i,best.i));
  }
  return batch;
}
function rank(s){
  const items=s.rounds.flat().map(i=>{
    const vs=s.players.map(p=>p.votes[i]);
    return {i,no:vs.filter(v=>v.value<0).length,yes:vs.filter(v=>v.value>0).length,
            seen:vs.filter(v=>v.seen).length};
  });
  s.hits=items.filter(x=>s.discoveries.includes(x.i)).filter(x=>!x.seen && x.yes>=.8*s.players.length).length;
  return items.sort((a,b)=>a.no-b.no||b.yes-a.yes||a.seen-b.seen||
         filmAt(s,a.i).title.localeCompare(filmAt(s,b.i).title)).map(x=>x.i);
}
class Invalid extends Error{}
function check(ok,message){if(!ok)throw new Invalid(message)}
function player(name,token){
  check(typeof name==='string'&&name.trim().length>0&&name.trim().length<=26,'Enter a name up to 26 characters.');
  return {name:name.trim(),token,votes:{},picks:[],ready:false,nope:true};
}
// Catalog IDs retain their positions. Trip-specific titles use negative IDs.
const filmAt=(s,i)=>i<0?s.extra[-i-1]:movies[i];
function key(t){return t.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase()}
const catalogIndex=new Map(movies.map((m,i)=>[key(m.title),i]));
function indexOf(s,title){
  if(typeof title!=='string')return null;
  const k=key(title);
  if(catalogIndex.has(k))return catalogIndex.get(k);
  const i=s.extra.findIndex(m=>key(m.title)===k);
  return i===-1?null:-i-1;
}
function upgrade(s){
  s.extra??=[];
  s.discoveries??=s.rounds.slice(1).flat();
  for(const p of s.players){
    p.picks??=Number.isInteger(p.pick)?[p.pick]:[];
    delete p.pick;
    p.ready??=s.phase!=='nominate';
  }
}
function canJoin(s){
  return s.players.length<s.capacity && s.rounds.length<=1;
}
function shuffled(batch){
  const deck=batch.slice();
  for(let i=deck.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [deck[i],deck[j]]=[deck[j],deck[i]];
  }
  return deck;
}
function pending(s){
  const used=new Set(s.rounds.flat());
  const lists=s.players.map(p=>p.picks.filter(i=>!used.has(i)));
  const batch=[];
  // Take at most one new film from each person per pass, rotating first pick.
  while(batch.length<size && lists.some(a=>a.length)){
    for(let i=0;i<lists.length && batch.length<size;i++){
      const q=lists[(i+s.rounds.length)%lists.length];
      while(q.length && used.has(q[0]))q.shift();
      if(q.length){const k=q.shift();batch.push(k);used.add(k)}
    }
  }
  return batch;
}
function next(s){
  const picks=pending(s);
  let batch;
  if(s.rounds.length){
    batch=discover(s,picks);
    s.discoveries.push(...batch.slice(picks.length));
  }else{
    batch=[...new Set([...picks,...movies.map((_,i)=>i)])].slice(0,size);
  }
  s.phase='vote';
  s.rounds.push(batch);
  for(const p of s.players)p.deck=shuffled(batch);
}
function apply(s,p,b){
  const host=p===s.players[0];
  let film=indexOf(s,b.title);
  switch(b.action){
    case 'nominate':
    case 'remove': {
      check(s.rounds.length<rounds,'All three rounds have been set.');
      check(typeof b.title==='string'&&b.title.trim()&&b.title.length<=140,'Enter a film title up to 140 characters.');
      if(film===null){
        check(b.action==='nominate'&&b.custom===true,'Choose a result or add your own title.');
        film=-s.extra.push({title:b.title.trim().replace(/\s+/gu,' '),custom:true});
      }
      check(!s.rounds.flat().includes(film),'This film is already on a ballot.');
      if(b.action==='nominate'){
        if(!p.picks.includes(film))p.picks.push(film);
      }else p.picks=p.picks.filter(i=>i!==film);
      break;
    }
    case 'start':
      check(!p.ready && s.rounds.length<=1,'Voting has already started for you.');
      if(s.phase==='nominate')next(s);
      p.ready=true;
      break;
    case 'vote':
      check(s.phase==='vote'&&p.ready&&film!==null&&film===p.deck[0],'This card has already changed. Refresh your ballot.');
      check([-1,0,1].includes(b.value)&&(!b.fatigue||(b.value===-1&&b.seen===true)),'Invalid vote.');
      p.votes[film]={value:b.value,seen:b.seen===true,fatigue:b.fatigue===true};
      p.deck.shift();
      if(s.players.length===s.capacity && s.players.every(x=>!x.deck.length)){
        if(s.rounds.length<rounds)next(s);
        else {s.phase='watch';s.queue=rank(s)}
      }
      break;
    case 'nope': case 'watched':
      check(s.phase==='watch'&&film===s.queue[0],'The group has already moved on.');
      if(b.action==='nope'){check(p.nope,'You already spent your Nope.');p.nope=false}
      else{check(host,'Only the host can mark a movie watched.');s.watched++}
      s.queue.shift();if(!s.queue.length)s.phase='done';break;
    default:throw new Invalid('Unknown action.');
  }
}
function view(s,p){
  const out={name:p.name,host:p===s.players[0],phase:s.phase,round:s.rounds.length,
    people:s.capacity,joined:s.players.length,nope:p.nope};
  if(s.rounds.length<rounds){
    out.options=movies.map(x=>x.title).sort();
    out.locked=s.rounds.flat().map(i=>filmAt(s,i).title);
    out.picks=p.picks.map(i=>({title:filmAt(s,i).title,round:s.rounds.findIndex(r=>r.includes(i))+1}));
    out.nominated=s.players.filter(x=>x.picks.length).length;
  }
  if(!p.ready)Object.assign(out,{phase:'nominate',names:s.players.map(x=>x.name)});
  else if(s.phase==='vote')Object.assign(out,{count:size-p.deck.length,
    finished:s.players.filter(x=>!x.deck.length).length,film:filmAt(s,p.deck[0])});
  else Object.assign(out,{film:filmAt(s,s.queue[0]),watched:s.watched,reports:[{hits:s.hits,total:s.discoveries.length}]});
  return out;
}
const uuid=()=>crypto.randomUUID();
const json=(x,status=200)=>Response.json(x,{status,headers:{'Cache-Control':'no-store'}});
export async function api(req,store){
  try{
    check(req.method==='POST'&&req.headers.get('Content-Type')?.startsWith('application/json'),'Use a JSON POST.');
    const b=await req.json();
    check(b&&typeof b==='object','Missing request.');
    const token=req.headers.get('X-Player')||'';
    check(/^[a-f0-9-]{36}$/.test(token),'Please reopen the trip in your original browser.');
    if(b.action==='create'){
      check(Number.isInteger(b.people)&&b.people>=2&&b.people<=12,'Choose 2–12 players.');
      const id=uuid(),p=player(b.name,token);
      const s={players:[p],capacity:b.people,phase:'nominate',rounds:[],watched:0,extra:[],discoveries:[]};
      await store.insert(id,JSON.stringify(s));
      return json({...view(s,p),room:id});
    }
    check(typeof b.room==='string'&&/^[a-f0-9-]{36}$/.test(b.room),'Invalid trip link.');
    for(let attempt=0;attempt<16;attempt++){
      const row=await store.get(b.room);
      check(row,'Trip not found. Check your link.');
      const s=JSON.parse(row.payload);
      upgrade(s);
      let p=s.players.find(x=>x.token===token);
      if(!p&&b.action!=='join')return json({phase:'join',open:canJoin(s)});
      if(!b.action||(p&&b.action==='join'))return json(view(s,p));
      if(b.action==='join'){
        check(canJoin(s),'This trip is full.');
        p=player(b.name,token);
        check(!s.players.some(x=>x.name.toLowerCase()===p.name.toLowerCase()),'That name is taken.');
        if(s.rounds.length)p.deck=shuffled(s.rounds[0]);
        s.players.push(p);
      }else apply(s,p,b);
      if(await store.update(b.room,row.version,JSON.stringify(s)))return json(view(s,p));
      await new Promise(resolve=>setTimeout(resolve,5+Math.random()*Math.min(200,12*(attempt+1))));
    }
    return json({detail:'Busy room. Please try again.'},409);
  }catch(e){
    if(e instanceof Invalid || e instanceof SyntaxError)return json({detail:e.message},400);
    console.error(e.message);
    return json({detail:'Storage unavailable. Try again shortly.'},503);
  }
}
