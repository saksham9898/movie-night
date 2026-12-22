import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../worker/index.js';
for(const n of [2,3,10,11,12])test(n+' people cast '+60*n+' votes in three rounds',async()=>{
  const db=new DatabaseSync(':memory:');
  db.exec(readFileSync('drizzle/0000_trips.sql','utf8'));
  const DB={prepare:q=>({bind:(...args)=>({
    run:async()=>({meta:db.prepare(q).run(...args)}),
    first:async()=>db.prepare(q).get(...args)
  })})};
  const keys=Array.from({length:n+1},()=>crypto.randomUUID());
  let room;
  async function call(i,b={},expected=200){
    const req=new Request('https://test.invalid/api/trip',{method:'POST',headers:{'X-Player':keys[i],'Content-Type':'application/json'},body:JSON.stringify({...b,room})});
    const res=await worker.fetch(req,{DB});
    const data=await res.json();
    if(expected)assert.equal(res.status,expected,JSON.stringify(data));
    for(const k of ['votes','players','tokens','queue','deck'])assert(!(k in data));
    return data;
  }
  if(n===2)for(const people of [1,13])await call(0,{action:"create",name:"Host",people},400);
  room=(await call(0,{action:'create',people:n,name:'Host'})).room;
  assert.equal((await call(1)).phase,'join');
  const all=Array.from({length:n},(_,i)=>i);
  await Promise.all(all.slice(1).map(i=>call(i,{action:'join',name:'Guest '+i})));
  await call(n,{action:'join',name:'Overflow'},400);
  await call(1,{action:'nominate',title:'Coherence'});
  await Promise.all(all.slice(1).map(i=>call(i,{action:'start'})));
  await call(0,{action:'start'});
  const seen=new Set();
  for(let round=1;round<=3;round++){
    const batches=await Promise.all(all.map(async i=>{
      let card=await call(i);
      const batch=[];
      for(let j=0;j<20;j++){
        assert.equal(card.round,round);assert.equal(card.count,j);
        const title=card.film.title;
        batch.push(title);
        const vote={action:'vote',title,value:(i+j)%3-1,seen:j===0};
        card=await call(i,vote);
        if(j===0)await call(i,vote,400);
      }
      return batch.sort();
    }));
    for(const b of batches)assert.deepEqual(b,batches[0]);
    if(round===1)assert(batches[0].includes('Coherence'));
    for(const t of batches[0]){assert(!seen.has(t));seen.add(t)}
  }
  let result=await call(0);assert.equal(result.phase,'watch');
  const title=result.film.title;
  const race=await Promise.all([0,1].map(i=>call(i,{action:'nope',title},null)));
  assert.equal(race.filter(x=>x.detail).length,1);
  const used=race.findIndex(x=>!x.detail);
  result=await call(used);assert.equal(result.nope,false);assert.notEqual(result.film.title,title);
  await call(used,{action:'nope',title:result.film.title},400);
  await call(1,{action:'watched',title:result.film.title},400);
  assert.equal((await call(0,{action:'watched',title:result.film.title})).watched,1);
  db.close();
});

test('start alone, fill 20, join later, nominate search results and custom titles across rounds',async()=>{
  let state;
  const store={insert:async(id,payload)=>{state={id,payload,version:0}},
    get:async id=>id===state.id?state:null,
    update:async(id,v,payload)=>{state={id,payload,version:v+1};return true}};
  const tokens=[crypto.randomUUID(),crypto.randomUUID(),crypto.randomUUID()];
  const {api}=await import('../worker/index.js');
  async function call(i,action,fields={},status=200){
    const req=new Request('https://test.invalid/api/trip',{method:'POST',headers:{'X-Player':tokens[i],'Content-Type':'application/json'},body:JSON.stringify({action,room:state?.id,...fields})});
    const res=await api(req,store);
    const data=await res.json();
    assert.equal(res.status,status,JSON.stringify(data));return data;
  }
  const create=await call(0,'create',{name:'Host',people:3});
  assert(create.options.includes('Coherence'));
  for(let i=0;i<24;i++)await call(0,'nominate',{title:'Custom '+i,custom:true});
  await call(0,'nominate',{title:'   CUSTOM  23 ',custom:true});
  const removed=await call(0,'remove',{title:'Custom 23'});
  assert.equal(removed.picks.length,23);
  await call(0,'start');
  async function vote(i){
    let out=await call(i);
    const deck=[];
    for(let n=0;n<20;n++){
      deck.push(out.film.title);
      out=await call(i,'vote',{title:out.film.title,value:1});
    }
    return deck.sort();
  }
  const first=await vote(0);
  assert(first.includes('Custom 0'));
  assert.equal((await call(0)).round,1);
  assert.equal((await call(1)).open,true);
  for(let i=1;i<3;i++){
    const join=await call(i,'join',{name:'Friend '+i});
    assert.deepEqual(join.picks,[]);
    assert.equal(join.round,1);
    await call(i,'nominate',{title:'Coherence'});
    await call(i,'nominate',{title:'Arrival'});
    await call(i,'start');
    assert.deepEqual(await vote(i),first);
  }
  const second=await vote(1);
  assert(second.includes('Coherence')&&second.includes('Arrival')&&second.includes('Custom 22'));
  await call(1,'nominate',{title:'Late add',custom:true});
  await call(1,'nominate',{title:'Arrival'},400);
  assert.deepEqual(await vote(0),second);
  assert.deepEqual(await vote(2),second);
  await call(0,'nominate',{title:'Too late',custom:true},400);
  const third=await vote(2);
  assert(third.includes('Late add'));
  assert.equal(new Set([...first,...second,...third]).size,60);
  assert.deepEqual(await vote(1),third);
  assert.deepEqual(await vote(0),third);
  const watch=await call(0);
  assert.equal(watch.phase,'watch');
  assert.equal(watch.reports[0].total,34);
});

test('rotate through multiple nominators and keep saved legacy picks',async()=>{
  const {api}=await import('../worker/index.js');
  const tokens=[crypto.randomUUID(),crypto.randomUUID(),crypto.randomUUID()];
  const p=t=>({name:t,token:t,pick:null,nope:true,votes:{}});
  const s={players:tokens.map(p),capacity:3,rounds:[],phase:'nominate',watched:0};
  s.players[0].picks=Array.from({length:24},(_,i)=>i);
  s.players[1].pick=42;s.players[2].pick=43;
  let saved;
  const store={get:async()=>({payload:JSON.stringify(s),version:0}),update:async(id,v,payload)=>{saved=JSON.parse(payload);return true}};
  const response=await api(new Request('https://test.invalid/api/trip',{method:'POST',headers:{'X-Player':tokens[2],'Content-Type':'application/json'},body:JSON.stringify({room:crypto.randomUUID(),action:'start'})}),store);
  assert.equal(response.status,200);
  assert.deepEqual(saved.rounds[0].slice(0,3),[0,42,43]);
  assert.equal(saved.players[0].deck.length,20);
});
