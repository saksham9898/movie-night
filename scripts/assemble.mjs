import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs';
import {clusterFilms} from '../src/taste.mjs';
import {makeEngine,fold} from '../src/engine.mjs';
const read=path=>readFileSync(path,'utf8');
function rows(path){
  const [first,...data]=read(path).trimEnd().split(/\r?\n/);
  const keys=first.split('|');
  return data.map(row=>{
    const cells=row.split('|');
    if(cells.length!==keys.length)throw Error('Check '+row);
    return Object.fromEntries(keys.map((k,i)=>[k,cells[i]]));
  });
}
const films=rows('src/films.psv');
if(new Set(films.map(m=>m.title)).size!==films.length||films.length<60)throw Error('Invalid catalog');
const credits=new Map(rows('src/credits.psv').map(row=>[row.title,row]));
for(const film of films){
  const extra=credits.get(film.title);
  if(!extra?.cast||!extra.director||!extra.synopsis||!/^tt\d{7,8}$/.test(extra.imdb)||!Number(extra.minutes))throw Error('Check credits for '+film.title);
  Object.assign(film,extra);
}
const chunks=readdirSync('model').filter(f=>f.endsWith('.jsonl')).sort().map(f=>read('model/'+f).trimEnd());
const catalog=chunks.flatMap(chunk=>chunk.split('\n').map(line=>JSON.parse(line)));
const keys=[],seeds=[],gems=[];
for(const [i,row] of catalog.entries()){
  const [title,year,imdb,language]=row;
  if(i<films.length&&films[i].imdb!==imdb)throw Error('Legacy index mismatch '+i);
  keys.push(language?fold(title)+'|'+fold(row[15])+'|'+fold(title+year):'');
  if(row[12]==='seed')seeds.push(i);
  if(row[12]==='gem')gems.push(i);
}
const data='const chunks='+JSON.stringify(chunks)+';\n'+
  'const lines=[]; function readRow(i){const n=Math.floor(i/2000);return JSON.parse((lines[n]??=chunks[n].split("\\n"))[i%2000])}\n'+
  'const engine=makeEngine('+[films,keys.join('\n'),seeds,gems].map((x,i)=>JSON.stringify(x)+(i===1?'.split("\\n")':'')).join(',')+',readRow);';
const game=read('src/game.mjs');
const assets={};
for(const file of readdirSync('public')){
  const type={svg:'image/svg+xml',html:'text/html',js:'text/javascript',css:'text/css'}[file.split('.').pop()];
  if(type)assets['/'+file]={type,body:read('public/'+file)};
}
mkdirSync('worker',{recursive:true});
writeFileSync('worker/index.js',[fold.toString(),makeEngine.toString(),clusterFilms.toString(),data,game,read('src/site.mjs').replace('ASSETS',()=>JSON.stringify(assets))].join('\n'));
