import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {fold,makeEngine,finalists} from '../src/engine.mjs';
const rows=readdirSync('model').filter(x=>x.endsWith('.jsonl')).sort()
  .flatMap(x=>readFileSync('model/'+x,'utf8').trimEnd().split('\n').map(line=>JSON.parse(line)));
const ids=role=>rows.flatMap((r,i)=>r[12]===role?[i]:[]);
const engine=makeEngine([],rows.map(r=>fold(r[0])+'|'),ids('seed'),finalists(rows),i=>rows[i]);
test('stable catalog IDs, supported languages, vectors and bounded 3D dots',()=>{
 assert.equal(new Set(rows.map(r=>r[2])).size,rows.length);
 assert.equal(new Set(rows.map(r=>r[0])).size,rows.length);
 assert(rows.filter(r=>r[3]).length>=20000);
 for(const r of rows){
   assert(Math.hypot(...r[14])<.714);
   if(!r[3])continue;
   assert(r[1]>=1960&&['en','hi'].includes(r[3]));
   assert.equal(r[13].length,72);
 }
});
function simulate(genre){
 const s={rounds:[],players:[{votes:{}},{votes:{}}]};
 for(let j=0;j<3;j++){
   const batch=engine.select(s);
   assert.equal(batch.length,20);
   assert.equal(batch.filter(i=>rows[i][3]==='hi').length,4);
   s.rounds.push(batch);
   for(const i of batch)for(const p of s.players)p.votes[i]={value:engine.movie(i).tags.includes(genre)?1:-1};
 }
 const picks=engine.select(s,true);
 assert.equal(picks.length,5);
 assert(new Set(picks.map(i=>engine.movie(i).tags[0])).size>=3);
 assert.deepEqual(picks,engine.select(s,true));
 // Older ballots with explicit seen fields must rank the same way.
 for(const p of s.players)for(const v of Object.values(p.votes))v.seen=v.value===1;
 assert.deepEqual(picks,engine.select(s,true));
 assert.equal(new Set([...picks,...s.rounds.flat()]).size,60+picks.length);
 assert(picks.every(i=>rows[i][12]&&rows[i][9]>=666));
 assert(picks.slice(0,5).filter(i=>rows[i][3]==='en').length>=4);
 return {s,picks};
}
test('contrasting votes adapt later rounds and yield different out-of-ballot picks',()=>{
 const sci=simulate('sci-fi'),rom=simulate('romance');
 assert.deepEqual(sci.s.rounds[0],rom.s.rounds[0]);
 assert.notDeepEqual(sci.s.rounds[1],rom.s.rounds[1]);
 assert.notEqual(sci.picks[0],rom.picks[0]);
 for(const [scenario,genre] of [[sci,'sci-fi'],[rom,'romance']]){
   assert(scenario.picks.slice(0,5).some(i=>engine.movie(i).tags.includes(genre)));
 }
});
test('weaker sequels stay close to the original in rating taste',()=>{
 const find=title=>rows.findIndex(r=>r[0]===title);
 const taste=(a,b)=>{
   const [x,y]=[a,b].map(t=>engine.movie(find(t)).vec.slice(0,32));
   return x.reduce((sum,v,k)=>sum+v*y[k],0);
 };
 for(const [a,b] of [['Jaws','Jaws 2'],['Ghostbusters','Ghostbusters II'],['Rocky','Rocky III'],['The Hangover','The Hangover Part II']])
   assert(taste(a,b)>.3,a+' / '+b+' '+taste(a,b));
 const hangover=find('The Hangover');
 assert(engine.similarity(hangover,find('The Hangover Part II'))>engine.similarity(hangover,find('The Terminal')));
});
test('co-directors match in any order and are named in the explanation',()=>{
 const find=title=>rows.findIndex(r=>r[0]===title);
 const a=find('Uncut Gems'),b=find('Heaven Knows What');
 assert.notEqual(rows[a][6],rows[b][6]);
 const reason=engine.reason({rounds:[[a]]},{votes:{[a]:{value:1}}},b);
 assert.equal(reason,'You liked Uncut Gems. Both films were directed by Benny Safdie and Josh Safdie.');
});
test('great films can be revealed at any level of fame, unless they were on the ballot',()=>{
 const find=title=>rows.findIndex(r=>r[0]===title);
 const pool=new Set(finalists(rows));
 for(const title of ['Good Time','The Apartment','The Elephant Man','Arrival','Song of the Sea','A Clockwork Orange','Shame'])assert(pool.has(find(title)),title);
 const {s,picks}=simulate('sci-fi');
 assert(picks.some(i=>rows[i][12]!=='gem'));
 assert(picks.every(i=>!s.rounds.flat().includes(i)));
});
test('explanations name the most telling link and use only films the player liked',()=>{
 const find=title=>rows.findIndex(r=>r[0]===title);
 const why=(votes,target)=>{
   const entries=Object.entries(votes).map(([title,value])=>[find(title),value]);
   assert(entries.every(([i])=>i>=0)&&find(target)>=0);
   return engine.reason({rounds:[entries.map(([i])=>i)]},
     {votes:Object.fromEntries(entries.map(([i,value])=>[i,{value}]))},find(target));
 };
 assert.equal(why({Interstellar:1},'I Origins'),'You liked Interstellar. Both films are tagged sci-fi.');
 assert.equal(why({'A Beautiful Mind':1},'The Imitation Game'),'You liked A Beautiful Mind. People who like one tend to like the other.');
 assert.equal(why({Interstellar:-1,'A Beautiful Mind':0},'I Origins'),'');
});
