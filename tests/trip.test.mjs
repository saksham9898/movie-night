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
  async function call(i,b={},expected=200){
    const req=new Request('https://test.invalid/api/trip',{method:'POST',headers:{'oai-authenticated-user-id':keys[i],'oai-authenticated-user-email':i===0?'owner@example.invalid':'guest@example.invalid','Content-Type':'application/json'},body:JSON.stringify(b)});
    const res=await worker.fetch(req,{DB,MOVIE_HOST_EMAIL:'owner@example.invalid'});
    const data=await res.json();
    if(expected)assert.equal(res.status,expected,JSON.stringify(data));
    for(const k of ['votes','players','tokens','queue','deck'])assert(!(k in data));
    return data;
  }
  await call(0,{action:'setup',people:n,name:'Host'});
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
    await call(0,{action:'release',round},400);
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
    const ready=await call(0);
    assert.equal(ready.phase,'intermission');
    assert.equal(ready.finished,n);
    assert.equal(ready.film,undefined);
    assert.equal(ready.maps.length,round);
    const map=ready.maps[0];
    assert.equal(map.dots.length,20*round);
    assert.equal(map.friends.length,n-1);
    for(const friend of map.friends){
      assert.deepEqual(Object.keys(friend).sort(),['interest','name']);
      assert.equal(friend.interest.length,map.names.length);
    }
    for(let g=0;g<map.names.length;g++)assert(map.dots.filter(d=>d.group===g).length>=4);
    assert.deepEqual(map.dots,(await call(1)).maps[0].dots);
    if(round>1)assert.deepEqual(map.dots.slice(0,-20).map(d=>d.pos),ready.maps[1].dots.map(d=>d.pos));
    await call(1,{action:'release',round},400);
    await call(0,{action:'release',round:round-1},400);
    const unlock=await Promise.all([0,0].map(i=>call(i,{action:'release',round},null)));
    assert.equal(unlock.filter(x=>x.detail).length,1);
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
