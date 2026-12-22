const size=20, rounds=3;
const mean=a=>a.reduce((v,x)=>v+x,0)/Math.max(1,a.length);
const {movie,similarity,picks}=engine;
const filmInfo=i=>i==null?undefined:movie(i).info;
class Invalid extends Error{}
function check(ok,message){if(!ok)throw new Invalid(message)}
function player(name,token){
  check(typeof name==='string'&&name.trim().length>0&&name.trim().length<=26,'Enter a name up to 26 characters.');
  return {name:name.trim(),token,votes:{},picks:[],nope:true};
}
function next(s,batch){
  s.phase='vote';
  s.paused=false;
  s.rounds.push(batch);
  for(const p of s.players){
    p.undo=null;
    p.deck=batch.slice();
    for(let i=p.deck.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [p.deck[i],p.deck[j]]=[p.deck[j],p.deck[i]];
    }
  }
}
// Advance the epoch on every reset so requests from old tabs cannot replay
// against a reshuffled deck, even if the next film happens to be identical.
function reset(s,p,b){
  check(p===s.players[0],'Only the host can reset the game.');
  check(b.phase===s.phase&&b.round===s.rounds.length,'The stage changed. Review the game before resetting.');
  const epoch=(s.epoch??0)+1;
  if(b.scope==='hard'){
    check(b.confirmation==='RESET','Type RESET to confirm.');
    // Overwrite all game data while keeping the row version monotonic.
    return {epoch};
  }
  check(s.rounds.length>0,'Voting has not started yet.');
  check(b.scope==='round'||b.scope==='voting','Unknown reset option.');
  const players=s.players.map(x=>({...player(x.name,x.token),picks:picks(x)}));
  const fresh={epoch,capacity:s.capacity,players,phase:'nominate',rounds:[],watched:0};
  if(b.scope==='round'){
    fresh.rounds=s.rounds.slice(0,-1);
    for(const id of fresh.rounds.flat()){
      players.forEach((x,i)=>{x.votes[id]=s.players[i].votes[id]});
    }
    next(fresh,s.rounds.at(-1));
  }
  return fresh;
}
// V8 persisted one ranked queue.
// Preserve that order and any votes, including in games already at the reveal.
function upgradeReveal(s){
  if(s.phase!=='watch'||s.shown)return;
  s.shown=s.queue.slice(0,5);
  s.reserves=s.queue.splice(5);
  s.exhausted=!s.reserves.length;
  s.history=[];
  delete s.seenBy;
}
function extend(s,count){
  const batch=s.reserves
    ? s.reserves.splice(0,count)
    : engine.select(s,true,{exclude:s.shown,context:count===1?s.queue.slice(-4):[],count});
  s.shown.push(...batch);
  s.queue.push(...batch);
  if(batch.length<count||s.reserves?.length===0)s.exhausted=true;
}
function apply(s,p,b){
  const host=p===s.players[0];
  const current=b.action==='undo'?p.undo:p.deck?.[0];
  const film=current!=null&&filmInfo(current).title===b.title?current:-1;
  switch(b.action){
    case 'nominate':case 'remove':{
      const id=engine.idFor(b.title);
      check(s.phase==='nominate'&&id>=0,'Nominations are closed or film unavailable.');
      const list=picks(p);
      p.picks=b.action==='remove'?list.filter(x=>x!==id):list.includes(id)?list:[...list,id];
      delete p.pick;
      break;
    }
    case 'start':
      check(host&&s.phase==='nominate'&&s.players.length===s.capacity,'Wait for everyone to join.');
      next(s,engine.select(s));
      break;
    case 'pause': case 'resume':
      check(host && s.phase==='vote' && b.round===s.rounds.length,'Only the host can change this round.');
      s.paused=b.action==='pause';break;
    case 'release':
      check(host && s.phase==='intermission' && b.round===s.rounds.length,'Wait for all ballots and the host.');
      if(s.rounds.length<rounds)next(s,engine.select(s));
      else{
        Object.assign(s,{phase:'watch',discovery:true,queue:[],shown:[],history:[]});
        extend(s,5);
      }
      break;
    case 'undo':
      check(s.phase==='vote'&&!s.paused&&p.deck.length&&p.undo===film,'That vote is locked.');
      p.deck.unshift(film);delete p.votes[film];p.undo=null;break;
    case 'vote':
      check(!s.paused,'Voting is paused.');
      check(s.phase==='vote'&&film===p.deck[0],'This card has already changed. Refresh your ballot.');
      check([-1,0,1].includes(b.value),'Invalid vote.');
      p.votes[film]={value:b.value};
      p.deck.shift();
      p.undo=p.deck.length?film:null;
      if(s.players.every(x=>!x.deck.length)){
        s.phase='intermission';
      }
      break;
    case 'more':
      check(s.phase==='watch'&&!s.exhausted&&b.after===s.shown.length,'The shortlist has changed. Refresh to see it.');
      extend(s,5);
      break;
    case 'nope': case 'watched':{
      check(s.phase==='watch','The group has already moved on.');
      const index=s.queue.findIndex(id=>filmInfo(id).title===b.title);
      check(index>=0,'That film is no longer on the shortlist.');
      const id=s.queue[index];
      if(b.action==='nope'){
        check(p.nope,'You already spent your Nope.');
        p.nope=false;
      }else{
        check(host,'Only the host can mark a movie watched.');
        s.watched++;s.history.push(id);
      }
      s.queue.splice(index,1);
      if(b.action!=='watched'&&!s.exhausted)extend(s,1);
      if(!s.queue.length)s.phase='done';
      break;
    }
    default:throw new Invalid('Unknown action.');
  }
}
const layouts=new Map();
function layout(ids){
  const key=ids.join(',');
  if(layouts.has(key))return layouts.get(key);
  const groups=clusterFilms(ids,similarity);
  const names=groups.map(group=>{
    const freq=new Map();
    for(const i of group){
      for(const t of filmInfo(i).genres.split(' '))if(t)freq.set(t,(freq.get(t)||0)+1);
    }
    return [...freq].sort((a,b)=>b[1]-a[1]).slice(0,2).map(([t])=>t).join(' · ');
  });
  const dots=ids.map((id,j)=>({
    name:filmInfo(id).title, pos:movie(id).pos, group:groups.findIndex(g=>g.includes(id)),
    near:ids.map((k,i)=>({i,sim:i===j?0:similarity(id,k)}))
      .filter(x=>x.sim>0).sort((a,b)=>b.sim-a.sim).slice(0,3).map(x=>x.i)
  }));
  if(layouts.size>=48)layouts.delete(layouts.keys().next().value);
  const result={dots,groups,names};
  layouts.set(key,result);
  return result;
}
function profile(s,p,round,shared){
  const ids=s.rounds.slice(0,round).flat();
  const {dots,groups,names}=layout(ids);
  const result={round,dots,names,mine:ids.map(i=>p.votes[i].value)};
  if(shared){
    // Only share broad cluster bands. Ignore legacy rewatch-only passes.
    const scores=s.players.map(person=>groups.map(group=>{
      const votes=group.map(i=>person.votes[i]).filter(v=>!v.fatigue);
      return votes.length<3?0:mean(votes.map(v=>v.value));
    }));
    const band=x=>x>=.4?1:x<=-.25?-1:0;
    result.friends=s.players.flatMap((person,i)=>person===p?[]:
      [{name:person.name,interest:scores[i].map(band)}]);
    result.group=groups.map((_,j)=>band(mean(scores.map(row=>row[j]))));
  }
  return result;
}
function view(s,p){
  const out={epoch:s.epoch??0,name:p.name,host:p===s.players[0],phase:s.phase,round:s.rounds.length,
    people:s.capacity,joined:s.players.length,nope:p.nope};
  if(s.phase==='nominate'){
    const titles=picks(p).map(i=>filmInfo(i).title);
    return {...out,picks:titles,pick:titles[0],names:s.players.map(x=>x.name),
      nominated:s.players.filter(x=>picks(x).length).length};
  }
  const voting=s.phase==='vote';
  if(voting||s.phase==='intermission'){
    out.count=size-p.deck.length;
    out.paused=!!s.paused;
    out.finished=s.players.filter(x=>!x.deck.length).length;
    if(out.host)out.progress=s.players.map(x=>({name:x.name,count:size-x.deck.length}));
    if(voting&&!s.paused&&p.deck.length){
      out.film=filmInfo(p.deck[0]);
      out.upcoming=p.deck.slice(1,3).map(filmInfo);
      out.undo=filmInfo(p.undo)?.title;
    }
  }else{
    out.watched=s.watched;
    out.history=(s.history||[]).map(i=>filmInfo(i).title);
    out.discovery=!!s.discovery;
    out.shortlist=s.queue.map(i=>({
      film:filmInfo(i),
      because:s.discovery?engine.reason(s,p,i):''
    }));
    if(s.phase==='watch'&&!s.exhausted)out.moreAfter=s.shown.length;
    // Older clients still address the first film by title.
    Object.assign(out,out.shortlist[0]);
  }
  const shared=out.round-Number(voting);
  out.maps=[];
  if(voting&&!p.deck.length)out.maps.push(profile(s,p,out.round,false));
  for(let i=shared;i>0;i--)out.maps.push(profile(s,p,i,true));
  return out;
}
const json=(x,status=200)=>Response.json(x,{status,headers:{'Cache-Control':'no-store'}});
export async function api(req,store,hostEmail){
  try{
    check(req.method==='POST'&&req.headers.get('Content-Type')?.startsWith('application/json'),'Use a JSON POST.');
    const b=await req.json();
    check(b&&typeof b==='object','Missing request.');
    const token=req.headers.get('oai-authenticated-user-id');
    if(!token)return json({detail:'Sign in to Movie Night and reload the page.'},401);
    const owner=!!hostEmail && req.headers.get('oai-authenticated-user-email')?.toLowerCase()===hostEmail.toLowerCase();
    // Only this single record participates in the trip. Previous test rooms stay isolated.
    const room='main';
    for(let attempt=0;attempt<16;attempt++){
      const row=await store.get(room);
      const s=row?JSON.parse(row.payload):{};
      upgradeReveal(s);
      const epoch=s.epoch??0;
      if(b.action)check((b.epoch??0)===epoch,'The game was reset. Refresh to continue.');
      const entry=()=>({phase:owner?'setup':'waiting',...(epoch?{epoch}:{})});
      if(b.action==='setup'){
        check(owner,'Only the site owner can open nominations.');
        check(!s.players,'Movie Night has already been set up.');
        check(Number.isInteger(b.people)&&b.people>=2&&b.people<=12,'Choose 2–12 players.');
        const p=player(b.name,token);
        const initial={epoch,players:[p],capacity:b.people,phase:'nominate',rounds:[],watched:0};
        const payload=JSON.stringify(initial);
        const saved=row?await store.update(room,row.version,payload):await store.insert(room,payload);
        check(saved,'Movie Night has already been set up.');
        return json(view(initial,p));
      }
      if(!s.players){
        check(!b.action,'Wait for the host to open nominations.');
        return json(entry());
      }
      let p=s.players.find(x=>x.token===token);
      if(b.action==='reset'){
        const fresh=reset(s,p,b);
        check(await store.update(room,row.version,JSON.stringify(fresh)),'The game changed. Review it before resetting.');
        return json(fresh.players?view(fresh,fresh.players[0]):{phase:'setup',epoch:fresh.epoch});
      }
      if(!p&&b.action!=='join')return json({phase:'join',epoch,open:s.phase==='nominate'&&s.players.length<s.capacity});
      if(b.action==='search'){
        check(s.phase==='nominate'&&typeof b.query==='string','Search is closed.');
        return json({results:engine.search(b.query)});
      }
      if(!b.action||(p&&b.action==='join'))return json(view(s,p));
      if(b.action==='join'){
        check(s.phase==='nominate'&&s.players.length<s.capacity,'Trip is full or voting has started.');
        p=player(b.name,token);
        check(!s.players.some(x=>x.name.toLowerCase()===p.name.toLowerCase()),'That name is taken.');
        s.players.push(p);
      }else apply(s,p,b);
      if(await store.update(room,row.version,JSON.stringify(s)))return json(view(s,p));
      await new Promise(resolve=>setTimeout(resolve,5+Math.random()*Math.min(200,12*(attempt+1))));
    }
    return json({detail:'Busy room. Please try again.'},409);
  }catch(e){
    if(e instanceof Invalid || e instanceof SyntaxError)return json({detail:e.message},400);
    console.error(e.message);
    return json({detail:'Storage unavailable. Try again shortly.'},503);
  }
}
