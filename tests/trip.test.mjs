import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../worker/index.js';
for(const n of [3,10,11,12])test(n+' people cast '+60*n+' votes in three rounds',async()=>{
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
  room=(await call(0,{action:'create',people:n,name:'Host'})).room;
  assert.equal((await call(1)).phase,'join');
  await call(0,{action:'start'},400);
  const all=Array.from({length:n},(_,i)=>i);
  await Promise.all(all.slice(1).map(i=>call(i,{action:'join',name:'Guest '+i})));
  await call(n,{action:'join',name:'Overflow'},400);
  await call(1,{action:'nominate',title:'Coherence'});
  await call(1,{action:'start'},400);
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
  const race=await Promise.all([1,2].map(i=>call(i,{action:'nope',title},null)));
  assert.equal(race.filter(x=>x.detail).length,1);
  const used=race.findIndex(x=>!x.detail)+1;
  result=await call(used);assert.equal(result.nope,false);assert.notEqual(result.film.title,title);
  await call(used,{action:'nope',title:result.film.title},400);
  await call(used,{action:'watched',title:result.film.title},400);
  assert.equal((await call(0,{action:'watched',title:result.film.title})).watched,1);
  db.close();
});
