import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs';
import {fitSpace,clusterFilms} from '../src/taste.mjs';
import {makeSimilarity} from '../src/similarity.mjs';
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
const positions=fitSpace(films.length,makeSimilarity(films));
const game=read('src/game.mjs').replace('FILMS',()=>JSON.stringify(films)).replace('POSITIONS',()=>JSON.stringify(positions));
const assets={};
for(const file of readdirSync('public')){
  const type={html:'text/html',js:'text/javascript',css:'text/css'}[file.split('.').pop()];
  if(type)assets['/'+file]={type,body:read('public/'+file)};
}
mkdirSync('worker',{recursive:true});
writeFileSync('worker/index.js',[makeSimilarity.toString(),clusterFilms.toString(),game,read('src/site.mjs').replace('ASSETS',()=>JSON.stringify(assets))].join('\n'));
