import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tasteMap} from '../public/map.js';
globalThis.matchMedia=()=>({matches:true});
const {deck}=await import('../public/deck.js');

function node(){
 return {style:{},children:[],classList:{toggle(){}},setAttribute(){},
   replaceChildren(...children){this.children=children},append(child){this.children.push(child)},
   isConnected:true,offsetWidth:360,setPointerCapture(){},parentElement:{}};
}
function mount(){
 const nodes=new Map();
 function get(s){
  if(!nodes.has(s))nodes.set(s,{...node(),querySelector:get});
  return nodes.get(s);
 }
 return get;
}

test('horizontal swipes and direct taps save just one reaction without a seen prompt',async()=>{
 const film={title:'Arrival',genres:'sci-fi drama',imdb:'tt2543164',minutes:'116',year:'2016',
  director:'Denis Villeneuve',cast:'Amy Adams',synopsis:'Example'};
 const get=mount(),screen=get('screen'),actions=[];
 screen.querySelectorAll=()=>[];
 function reset(){
  deck(screen,{film,round:1,count:0,upcoming:[]},{send:async b=>{actions.push(b);return true}});
 }
 function swipe(x,y){
  const card=get('.mn-active');
  const e={isPrimary:true,button:0,target:{closest:()=>false},clientX:100,clientY:100,timeStamp:0};
  card.onpointerdown(e);
  const end={...e,clientX:x+100,clientY:y+100,timeStamp:300};
  card.onpointermove(end);
  assert(card.style.transform.includes('translate('));
  card.onpointerup(end);
 }
 reset();assert.match(screen.innerHTML,/Denis Villeneuve/);
 assert.match(screen.innerHTML,/Amy Adams/);
 assert.match(screen.innerHTML,/tt2543164/);
 swipe(12,8);assert.equal(actions.length,0);
 assert.doesNotMatch(screen.innerHTML,/seen|guide|vote by tap/i);
 swipe(15,120);assert.equal(actions.length,0);
 swipe(130,7);reset();swipe(-120,-40);
 for(const i of [0,1,2]){reset();get('#choice'+i).onclick()}
 assert.deepEqual(actions.map(a=>a.value),[1,-1,-1,0,1]);
 for(const a of actions)assert.deepEqual(Object.keys(a).sort(),['action','title','value']);
});

test('private map, profile switching, on-tap labels and rotation on a phone-sized canvas',()=>{
 const get=mount(),cv=get('canvas');
 const names=['Alpha','Beta','Gamma','Delta'];
 let drawn=[],titles=[];
 const ctx=new Proxy({clearRect(){drawn=[];titles=[]},arc(x,y){drawn.push([x,y])},
  measureText(t){return {width:6*t.length}},fillText(t,x,y){titles.push([t,x,y])}},
  {get:(o,k)=>o[k]||(()=>{})});
 cv.getBoundingClientRect=()=>({width:320,height:340,left:0,top:0});
 cv.getContext=()=>ctx;
 globalThis.ResizeObserver=class{observe(){}};
 globalThis.Option=class{};
 globalThis.window={devicePixelRatio:1};
 globalThis.document={createElement:node};
 globalThis.cancelAnimationFrame=()=>{};
 const map=tasteMap(get('maps'));
 const dots=names.map((name,i)=>({name,group:0,near:[[1,2],[0],[0],[2]][i],pos:[.35*(i%2?1:-1),.32*(i<2?1:-1),i*.06]}));
 const snapshot={round:1,dots,names:['Sci-fi'],mine:[1,-1,0,1]};
 map([snapshot],false);
 assert(get('#friends').hidden);
 assert.deepEqual(titles,[]);
 assert(get('.pick').hidden);
 const points=drawn.slice();
 for(const [clientX,clientY] of points)cv.onpointermove({clientX,clientY,isPrimary:true,pointerType:'mouse'});
 assert.deepEqual(titles,[]);
 const tap=([clientX,clientY])=>{
   const event={button:0,isPrimary:true,clientX,clientY,pointerType:'touch'};
   cv.onpointerdown(event);cv.onpointerup(event);
 };
 tap(points[0]);
 assert(!get('.pick').hidden);
 const key=key=>cv.onkeydown({key,preventDefault(){}});
 key('Home');
 assert.equal(get('#fs-film').textContent,'Alpha');
 assert.deepEqual(titles.map(t=>t[0]),['Alpha','Beta','Gamma']);
 assert.match(get('.scales').textContent,/Beta, Gamma/);
 const label=titles.find(([name])=>name==='Beta');
 tap(label.slice(1));
 assert.equal(get('#fs-film').textContent,label[0]);
 assert.deepEqual(titles.map(t=>t[0]),['Beta','Alpha']);
 key('Home');key('ArrowRight');
 assert.equal(get('#fs-film').textContent,'Beta');
 assert.equal(get('#fs-vote').textContent,'You · Pass');
 key('End');
 assert.equal(get('#fs-film').textContent,'Gamma');
 key('Home');
 tap([2,2]);
 assert.deepEqual(titles,[]);
 assert.equal(get('#fs-film').textContent,'');
 assert.equal(get('.scales').textContent,'');
 key('ArrowRight');
 const selected=get('#fs-film').textContent;
 assert.equal(selected,'Alpha');
 assert.equal(get('#fs-people').children.length,1);
 map([{...snapshot,friends:[{name:'Friend',interest:[-1]}],group:[0]}],false);
 assert(!get('#friends').hidden);
 const before=drawn;
 get('#fs-people').children[1].onclick();
 assert.deepEqual(drawn,before);
 assert.equal(get('#fs-film').textContent,selected);
 assert.equal(get('#fs-vote').textContent,'Low interest');
 assert.deepEqual(titles.map(t=>t[0]),['Alpha','Beta','Gamma']);
 const e={button:0,isPrimary:true,clientX:90,clientY:60};
 cv.onpointerdown(e);cv.onpointermove({...e,clientX:190});cv.onpointerup({...e,clientX:190});
 assert.notDeepEqual(drawn,before);
 assert.deepEqual(titles.map(t=>t[0]),['Alpha','Beta','Gamma']);
 key('Escape');
 assert.deepEqual(titles,[]);
 cv.onpointerdown(e);cv.onpointermove({...e,clientX:110});cv.onpointerup(e);
 assert.deepEqual(titles,[]);
 const long=['Eternal Sunshine of the Spotless Mind','Everything Everywhere All at Once','What We Do in the Shadows','The Banshees of Inisherin'];
 const dense=Array.from({length:60},(_,i)=>({
  name:long[i]||'Film '+i,group:0,near:i===0?[1,2,3]:[],pos:[.01*(i%6),.01*(i%10),0]
 }));
 map([{...snapshot,round:3,dots:dense,mine:dense.map(()=>1)}],true);
 assert.deepEqual(titles,[]);
 tap(drawn[0]);
 assert.deepEqual(titles.map(t=>t[0]),long);
 for(const [i,[title,x,y]] of titles.entries()){
   const half=3*title.length+6;
   assert(x>=half&&x+half<=320&&y>=10&&y<=330);
   for(const [other,u,v] of titles.slice(0,i))assert(Math.abs(v-y)>=21||Math.abs(u-x)>=half+3*other.length+6);
 }
 get('#fs-fit').onclick();
 assert.deepEqual(titles,[]);
});
