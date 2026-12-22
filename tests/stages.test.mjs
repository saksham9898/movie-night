import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker from '../worker/index.js';
import {makeSimilarity} from '../src/similarity.mjs';
import {fitSpace,clusterFilms} from '../src/taste.mjs';

function fixture(t){
 const db=new DatabaseSync(':memory:');
 db.exec(readFileSync('drizzle/0000_trips.sql','utf8'));
 t.after(()=>db.close());
 const DB={prepare:q=>({bind:(...params)=>({
   run:()=>({meta:db.prepare(q).run(...params)}),
   first:()=>db.prepare(q).get(...params)
 })})};
 const tokens=Array.from({length:4},()=>crypto.randomUUID());
 async function call(i,body={},status=200,room='main'){
  const response=await worker.fetch(new Request('https://test.invalid/api/trip',{
    method:'POST',headers:{'Content-Type':'application/json','oai-authenticated-user-id':tokens[i],'oai-authenticated-user-email':i===0?'owner@example.invalid':'guest@example.invalid'},
    body:JSON.stringify({room,...body})
  }),{DB,MOVIE_HOST_EMAIL:'owner@example.invalid'});
  const data=await response.json();
  assert.equal(response.status,status,data.detail||body.action);
  for(const token of tokens)assert(!JSON.stringify(data).includes(token));
  return data;
 }
 const setup={action:'setup',name:'Host',people:3};
 async function begin(){
   await call(0,setup);
   await call(1,{action:'join',name:'B'});
   await call(2,{action:'join',name:'C'});
   await call(0,{action:'start'});
 }
 return {call,setup,begin,db,tokens};
}

test('owner alone can set up once, old room IDs cannot select a previous ballot',async t=>{
 const {call,setup,db}=fixture(t);
 const oldId=crypto.randomUUID();
 db.prepare('INSERT INTO movie_trips VALUES (?,0,?)').run(oldId,'{}');
 assert.deepEqual(await call(0,{room:oldId}),{phase:'setup'});
 assert.deepEqual(await call(1),{phase:'waiting'});
 await call(1,setup,400);
 await call(1,{action:'create',people:3,name:'Guest'},400);
 assert.equal((await call(0,setup)).host,true);
 await call(0,setup,400);
 assert.equal((await call(1)).phase,'join');
 assert.equal((await call(0,{room:oldId})).host,true);
 assert.equal(db.prepare('SELECT payload FROM movie_trips WHERE id=?').get(oldId).payload,'{}');
});

test('browser player IDs alone cannot open a hosted ballot',async()=>{
 const req=new Request('https://test.invalid/api/trip',{method:'POST',headers:{'X-Player':crypto.randomUUID(),'Content-Type':'application/json'},body:'{}'});
 assert.equal((await worker.fetch(req,{})).status,401);
});

test('pause, previous vote correction, personal map, and social release boundaries',async t=>{
 const {call,begin}=fixture(t);
 await begin();
 const first=await call(1);
 assert.equal(first.progress,undefined);
 assert.equal(first.upcoming.length,2);
 assert.ok(first.film.cast&&first.film.director&&first.film.imdb);
 const vote={action:'vote',title:first.film.title,value:-1};
 await call(1,{action:'pause',round:1},400);
 await call(0,{action:'pause',round:1});
 await call(1,vote,400);
 assert.equal((await call(1)).film,undefined);
 await call(2,{action:'resume',round:1},400);
 await call(0,{action:'resume',round:1});
 const second=await call(1,vote);
 assert.equal(second.undo,first.film.title);
 assert.equal(second.film.title,first.upcoming[0].title);
 await call(2,{action:'undo',title:second.undo},400);
 assert.equal((await call(1,{action:'undo',title:second.undo})).count,0);
 await call(1,{action:'vote',title:second.undo,value:2},400);
 for(const i of [1,0,2]){
   let data=await call(i);
   assert.equal(data.maps.length,0);
   for(let j=0;j<20;j++){
     data=await call(i,{action:'vote',value:i===1?1:-1,title:data.film.title});
   }
   const map=data.maps[0];
   assert.equal(map.mine.length,20);
   assert(map.mine.every(x=>x===(i===1?1:-1)));
   assert.equal(!!map.friends,i===2);
   assert.equal(!!map.group,i===2);
   assert.equal(data.film,undefined);
   await call(i,{action:'undo',title:first.film.title},400);
 }
 const host=await call(0);
 assert.equal(host.phase,'intermission');
 assert.equal(host.progress.length,3);
 assert(host.maps[0].friends[0].interest.every(x=>x===1));
 assert.equal(JSON.stringify(host).includes('"seen"'),false);
 const advanced=await call(0,{action:'release',round:1});
 assert.equal(advanced.round,2);
 assert.deepEqual(advanced.maps,host.maps);
});

test('all 60 ballot films are excluded, including unanimous favourites',async t=>{
 const {call,begin}=fixture(t);
 const ballot=new Set();
 await begin();
 for(let round=1;round<=3;round++){
   for(const i of [0,1,2]){
     let data=await call(i);
     for(let j=0;j<20;j++){
       const title=data.film.title;
       ballot.add(title);
       const value=title==='Inception'?1:0;
       data=await call(i,{action:'vote',title,seen:true,value});
     }
   }
   await call(0,{action:'release',round});
 }
 const pick=await call(0);
 assert.equal(ballot.size,60);
 const titles=s=>s.shortlist.map(x=>x.film.title);
 const initial=titles(pick);
 assert.equal(new Set(initial).size,5);
 assert(initial.every(t=>!ballot.has(t)));
 assert.deepEqual(titles(await call(1)),initial);
 assert(!JSON.stringify(pick).includes('seenBy'));
 await call(1,{action:'seen',title:initial[2],seen:true},400);
 await call(1,{action:'watched',title:initial[2]},400);
 const replaced=await call(1,{action:'nope',title:initial[2]});
 assert(!replaced.nope);
 assert.deepEqual(titles(replaced).slice(0,4),initial.filter((_,i)=>i!==2));
 assert(!initial.includes(titles(replaced)[4]));
 await call(0,{action:'nope',title:initial[2]},400);
 const expanded=await call(2,{action:'more',after:replaced.moreAfter});
 assert.equal(expanded.shortlist.length,10);
 assert.deepEqual(titles(expanded).slice(0,5),titles(replaced));
 assert.equal(new Set([...ballot,...titles(expanded),initial[2]]).size,71);
 await call(2,{action:'more',after:replaced.moreAfter},400);
 const watched=await call(0,{action:'watched',title:initial[3]});
 assert.equal(watched.shortlist.length,9);
 assert.deepEqual(watched.history,[initial[3]]);
 assert.deepEqual(titles(watched),titles(await call(1)));
 await call(0,{action:'watched',title:initial[3]},400);
});

test('map geometry is finite, reproducible and independent of votes',()=>{
 const [head,...data]=readFileSync('src/films.psv','utf8').trimEnd().split(/\r?\n/);
 const keys=head.split('|');
 const films=data.map(row=>Object.fromEntries(row.split('|').map((v,i)=>[keys[i],v])));
 const sim=makeSimilarity(films),pos=fitSpace(films.length,sim);
 assert.deepEqual(pos,fitSpace(films.length,sim));
 assert.equal(pos.length,112);
 assert(pos.every(v=>v.length===3&&v.every(Number.isFinite)));
 const sets=clusterFilms(Array.from({length:20},(_,i)=>i),sim);
 assert(sets.length>1&&sets.every(g=>g.length>=4));
 assert(Math.max(...pos.map(v=>Math.hypot(...v))) < .714, 'all dots fit at default map zoom');
});

test('worker serves the same client modules and styles as the static site',async()=>{
 for(const file of ['index.html','app.js','deck.js','style.css','map.js']){
   const response=await worker.fetch(new Request('https://test.invalid/'+file),{});
   assert.equal(response.status,200);
   assert.equal(await response.text(),readFileSync('public/'+file,'utf8'));
 }
});

function readGame(db){
 return JSON.parse(db.prepare("SELECT payload FROM movie_trips WHERE id='main'").get().payload);
}
function resetRequest({phase,round,epoch},scope){
 return {action:'reset',phase,round,epoch,scope};
}
async function finishBallots(call){
 for(let i=0;i<3;i++){
  let s=await call(i);
  while(s.film&&s.phase==='vote'){
   s=await call(i,{action:'vote',title:s.film.title,value:i-1,epoch:s.epoch});
  }
 }
 const completed=await call(0);
 assert.equal(completed.phase,'intermission');
 return completed;
}

test('hard reset requires the host and exact confirmation, clears the record and allows fresh setup',async t=>{
 const {call,setup,db}=fixture(t);
 await call(0,setup);
 await call(1,{action:'join',name:'Guest'});
 const original=await call(0,{action:'nominate',title:'Coherence'});
 const request=resetRequest(original,'hard');
 const confirmed={...request,confirmation:'RESET'};
 for(const i of [1,2])await call(i,confirmed,400);
 for(const confirmation of [undefined,'reset',' RESET','RESE',true])await call(0,{...request,confirmation},400);
 for(const scope of ['round','voting'])await call(0,{...request,scope},400);
 assert.deepEqual(await call(0),original);
 assert.deepEqual(await call(0,confirmed),{phase:'setup',epoch:1});
 assert.deepEqual(readGame(db),{epoch:1});
 assert.equal((await call(1)).phase,'waiting');
 await call(1,{...setup,epoch:1},400);
 await call(0,setup,400);
 const fresh=await call(0,{...setup,epoch:1,people:2});
 assert.equal(fresh.host,true);
 assert.equal(fresh.nominated,0);
 assert.equal(fresh.joined,1);
 await call(0,confirmed,400);
 assert.equal((await call(1)).phase,'join');
 await call(1,{action:'join',name:'Guest',epoch:1});
 assert.equal((await call(0,{action:'start',epoch:1})).count,0);
});

test('restart a paused second round preserves the previous maps and re-deals just the current 20',async t=>{
 const {call,db,begin}=fixture(t);
 await begin();
 const earlier=await finishBallots(call);
 await call(0,{action:'release',round:1});
 const second=await call(1);
 await call(1,{action:'vote',title:second.film.title,value:1});
 const paused=await call(0,{action:'pause',round:2});
 const before=readGame(db);
 for(const scope of ['round','voting','hard'])await call(1,{...resetRequest(paused,scope),confirmation:'RESET'},400);
 await call(0,resetRequest(earlier,'round'),400);
 await call(0,resetRequest(paused,'unknown'),400);
 const request=resetRequest(paused,'round');
 const restart=await call(0,request);
 assert.deepEqual(restart.maps,earlier.maps);
 assert.equal(restart.paused,false);
 assert.equal(restart.round,2);
 assert.equal(restart.finished,0);
 assert(restart.progress.every(x=>x.count===0));
 const after=readGame(db);
 assert.deepEqual(after.rounds,before.rounds);
 for(const p of after.players){
  assert.deepEqual(new Set(p.deck),new Set(before.rounds[1]));
  assert.deepEqual(new Set(Object.keys(p.votes).map(Number)),new Set(before.rounds[0]));
  assert.equal(p.undo,null);
 }
 await call(0,request,400);
 await call(1,{action:'vote',title:(await call(1)).film.title,value:1},400);
 const ready=await finishBallots(call);
 const reopened=await call(0,resetRequest(ready,'round'));
 assert.equal(reopened.phase,'vote');
 assert.deepEqual(reopened.maps,earlier.maps);
});

test('restart voting clears picks and histories after reveal while keeping players and nominations',async t=>{
 const {call,setup,db}=fixture(t);
 await call(0,setup);
 for(const i of [1,2])await call(i,{action:'join',name:'Guest '+i});
 await call(1,{action:'nominate',title:'Coherence'});
 await call(0,{action:'start'});
 for(let round=1;round<=3;round++){
  await finishBallots(call);
  await call(0,{action:'release',round});
 }
 const watched=await call(0,{action:'watched',title:(await call(0)).film.title});
 await call(1,{action:'nope',title:watched.film.title});
 const reveal=await call(0);
 const restarted=await call(0,resetRequest(reveal,'voting'));
 assert.equal(restarted.phase,'nominate');
 assert.equal(restarted.joined,3);
 assert.equal(restarted.round,0);
 assert.equal((await call(1)).pick,'Coherence');
 const game=readGame(db);
 assert.equal(game.watched,0);
 assert.equal(game.queue,undefined);
 assert.equal(game.hits,undefined);
 assert(game.players.every(p=>p.nope&&!p.deck&&!p.undo&&!Object.keys(p.votes).length));
 const first=await call(0,{action:'start',epoch:restarted.epoch});
 assert.equal(first.round,1);
 assert.deepEqual(first.maps,[]);
 assert.equal(first.count,0);
});

test('concurrent resets of an existing v4 ballot only succeed once',async t=>{
 const {db,begin,call}=fixture(t);
 await begin();
 const s=readGame(db);
 delete s.epoch;
 db.prepare("UPDATE movie_trips SET payload=? WHERE id='main'").run(JSON.stringify(s));
 const request=resetRequest(await call(0),'round');
 const outcomes=await Promise.allSettled([call(0,request),call(0,request)]);
 assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);
 assert.match(outcomes.find(x=>x.status==='rejected').reason.message,/game changed|game was reset/);
 assert.equal(readGame(db).epoch,1);
});

test('after the last pick the host can replay round three, then reset all active game data',async t=>{
 const {db,begin,call}=fixture(t);
 await begin();
 for(let round=1;round<=3;round++){
   await finishBallots(call);
   await call(0,{action:'release',round});
 }
 let result=await call(0);
 for(let i=0;i<5;i++)result=await call(0,{action:'watched',title:result.film.title});
 assert.equal(result.phase,'done');
 const replay=await call(0,resetRequest(result,'round'));
 assert.equal(replay.phase,'vote');
 assert.equal(replay.round,3);
 assert.equal(replay.maps.length,2);
 assert.equal(readGame(db).watched,0);
 assert.equal(readGame(db).queue,undefined);
 const ready=await finishBallots(call);
 const revealed=await call(0,{action:'release',round:3,epoch:ready.epoch});
 assert.equal(revealed.phase,'watch');
 await call(0,{...resetRequest(revealed,'hard'),confirmation:'RESET'});
 assert.deepEqual(readGame(db),{epoch:2});
 assert.equal((await call(2)).phase,'waiting');
});

test('optional nominations are searchable, private, removable and shared fairly',async t=>{
 const {call,setup,db}=fixture(t);
 await call(0,setup);
 for(const i of [1,2])await call(i,{action:'join',name:'Guest '+i});
 const find=query=>call(1,{action:'search',query});
 const hits=(await find('taare zameen par')).results;
 assert.equal(hits[0].language,'hi');
 assert.equal((await find('the godfather')).results[0].title,'The Godfather');
 assert.equal((await find('')).results.length,0);
 const films=(await find('love')).results;
 assert(films.length>=10&&films.length<=14);
 for(const {title} of films)await call(1,{action:'nominate',title});
 const state=await call(1,{action:'nominate',title:films[0].title});
 assert.equal(state.picks.length,films.length);
 assert.deepEqual((await call(0)).picks,[]);
 assert.equal((await call(1,{action:'remove',title:films[1].title})).picks.length,films.length-1);
 await call(2,{action:'nominate',title:'Coherence'});
 await call(0,{action:'start'});
 await call(1,{action:'search',query:'alien'},400);
 const game=readGame(db);
 assert.equal(game.rounds[0].length,20);
 assert.equal(game.rounds[0].filter(i=>game.players[1].picks.includes(i)).length,3);
 assert(game.rounds[0].includes(game.players[2].picks[0]));
});

test('existing reveal keeps the remaining order and only unmasks five at once',async t=>{
 const {db,call,begin}=fixture(t);
 await begin();
 for(let round=1;round<=3;round++){
   await finishBallots(call);
   await call(0,{action:'release',round});
 }
 const first=await call(0);
 const all=await call(0,{action:'more',after:first.moreAfter});
 const game=readGame(db);
 delete game.shown;
 delete game.history;
 game.seenBy=[0];
 game.watched=1;
 db.prepare("UPDATE movie_trips SET payload=? WHERE id='main'").run(JSON.stringify(game));
 const migrated=await call(1);
 assert.equal(migrated.watched,1);
 assert.equal(migrated.shortlist.length,5);
 assert.deepEqual(migrated.shortlist.map(x=>x.film.title),first.shortlist.map(x=>x.film.title));
 const next=await call(1,{action:'nope',title:first.shortlist[1].film.title});
 assert.equal(next.shortlist[4].film.title,all.shortlist[5].film.title);
 assert.equal(next.nope,false);
});

test('ballot stores only preference, even if an older tab submits additional flags',async t=>{
 const {db,call,begin}=fixture(t);
 await begin();
 const first=await call(1);
 await call(1,{action:'vote',title:first.film.title,value:1,seen:true});
 assert.deepEqual(Object.values(readGame(db).players[1].votes),[{value:1}]);
});
