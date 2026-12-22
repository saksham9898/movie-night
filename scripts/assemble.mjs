import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
const read=path=>readFileSync(path,'utf8');
const [header,...rows]=read('src/films.psv').trimEnd().split(/\r?\n/);
const films=rows.map(row=>Object.fromEntries(row.split('|').map((v,i)=>[header.split('|')[i],v])));
if(new Set(films.map(m=>m.title)).size!==films.length||films.length<60)throw Error('Invalid catalog');
const game=read('src/game.mjs').replace('FILMS',()=>JSON.stringify(films));
mkdirSync('worker',{recursive:true});
writeFileSync('worker/index.js',game+read('src/site.mjs').replace('PAGE',()=>JSON.stringify(read('public/index.html'))));
