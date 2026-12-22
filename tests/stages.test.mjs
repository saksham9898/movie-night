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
 const vote={action:'vote',title:first.film.title,value:-1,seen:true,fatigue:true};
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
 await call(1,{action:'vote',title:second.undo,value:1,fatigue:true},400);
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

test('current ranking lets a unanimous rewatch beat an unseen film with one neutral vote',async t=>{
 const {call,begin}=fixture(t);
 await begin();
 for(let round=1;round<=3;round++){
   for(const i of [0,1,2]){
     let data=await call(i);
     for(let j=0;j<20;j++){
       const title=data.film.title;
       const value=title==='Arrival'?1:title==='Inception'?Number(i!==2):-1;
       data=await call(i,{action:'vote',title,seen:title==='Arrival',value});
     }
   }
   await call(0,{action:'release',round});
 }
 const pick=await call(0);
 assert.equal(pick.film.title,'Arrival');
 assert.equal((await call(1,{action:'nope',title:'Arrival'})).film.title,'Inception');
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
