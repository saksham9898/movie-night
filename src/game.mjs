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
function discover(s){
  const used=s.rounds.flat();
  const pool=movies.map((_,i)=>i).filter(i=>!used.includes(i)).map(i=>{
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
            overlap:0, familiarity:Math.max(...sim)};
  });
  const batch=[];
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
  s.hits=items.slice(size).filter(x=>!x.seen && x.yes>=.8*s.players.length).length;
  return items.sort((a,b)=>a.no-b.no||b.yes-a.yes||a.seen-b.seen||
         movies[a.i].title.localeCompare(movies[b.i].title)).map(x=>x.i);
}
class Invalid extends Error{}
function check(ok,message){if(!ok)throw new Invalid(message)}
function player(name,token){
  check(typeof name==='string'&&name.trim().length>0&&name.trim().length<=26,'Enter a name up to 26 characters.');
  return {name:name.trim(),token,votes:{},pick:null,nope:true};
}
function next(s,batch){
  s.phase='vote';
  s.rounds.push(batch);
  for(const p of s.players){
    p.deck=batch.slice();
    for(let i=p.deck.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [p.deck[i],p.deck[j]]=[p.deck[j],p.deck[i]];
    }
  }
}
function apply(s,p,b){
  const host=p===s.players[0], film=movies.findIndex(m=>m.title===b.title);
  switch(b.action){
    case 'nominate':
      check(s.phase==='nominate'&&film>=0,'Nominations are closed or film unavailable.');
      p.pick=film;break;
    case 'start':
      check(host&&s.phase==='nominate'&&s.players.length===s.capacity,'Wait for everyone to join.');
      next(s,[...new Set([...s.players.map(x=>x.pick).filter(i=>i!==null),...movies.map((_,i)=>i)])].slice(0,size));
      break;
    case 'vote':
      check(s.phase==='vote'&&film===p.deck[0],'This card has already changed. Refresh your ballot.');
      check([-1,0,1].includes(b.value)&&(!b.fatigue||(b.value===-1&&b.seen===true)),'Invalid vote.');
      p.votes[film]={value:b.value,seen:b.seen===true,fatigue:b.fatigue===true};
      p.deck.shift();
      if(s.players.every(x=>!x.deck.length)){
        if(s.rounds.length<rounds)next(s,discover(s));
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
  if(s.phase==='nominate')Object.assign(out,{options:movies.map(x=>x.title).sort(),
    pick:movies[p.pick]?.title, nominated:s.players.filter(x=>x.pick!==null).length,
    names:s.players.map(x=>x.name)});
  else if(s.phase==='vote')Object.assign(out,{count:size-p.deck.length,
    finished:s.players.filter(x=>!x.deck.length).length,film:movies[p.deck[0]]});
  else Object.assign(out,{film:movies[s.queue[0]],watched:s.watched,reports:[{hits:s.hits}]});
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
      check(Number.isInteger(b.people)&&b.people>=3&&b.people<=12,'Choose 3–12 players.');
      const id=uuid(),p=player(b.name,token);
      const s={players:[p],capacity:b.people,phase:'nominate',rounds:[],watched:0};
      await store.insert(id,JSON.stringify(s));
      return json({...view(s,p),room:id});
    }
    check(typeof b.room==='string'&&/^[a-f0-9-]{36}$/.test(b.room),'Invalid trip link.');
    for(let attempt=0;attempt<16;attempt++){
      const row=await store.get(b.room);
      check(row,'Trip not found. Check your link.');
      const s=JSON.parse(row.payload);
      let p=s.players.find(x=>x.token===token);
      if(!p&&b.action!=='join')return json({phase:'join',open:s.phase==='nominate'&&s.players.length<s.capacity});
      if(!b.action||(p&&b.action==='join'))return json(view(s,p));
      if(b.action==='join'){
        check(s.phase==='nominate'&&s.players.length<s.capacity,'Trip is full or voting has started.');
        p=player(b.name,token);
        check(!s.players.some(x=>x.name.toLowerCase()===p.name.toLowerCase()),'That name is taken.');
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
