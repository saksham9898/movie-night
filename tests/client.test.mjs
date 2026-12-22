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

test('live drag, snap back, three swipe directions and seen-pass dialog',async()=>{
 const film={title:'Arrival',genres:'sci-fi drama',imdb:'tt2543164',minutes:'116',year:'2016',
  director:'Denis Villeneuve',cast:'Amy Adams',synopsis:'Example'};
 const get=mount(),screen=get('screen'),seen=new Set(),actions=[];
 screen.querySelectorAll=()=>[];
 function reset(){
  deck(screen,{film,round:1,count:0,upcoming:[]},{send:async b=>{actions.push(b);return true},seen,ask:async()=>0});
 }
 function swipe(x,y){
  const card=get('.mn-active');
  const e={isPrimary:true,button:0,target:{closest:()=>false},clientX:100,clientY:100,timeStamp:0};
  card.onpointerdown(e);
  const end={...e,clientX:x+100,clientY:y+100,timeStamp:300};
  card.onpointermove(end);
  assert(card.style.transform.includes(`translate(${x}px,${y}px)`));
  card.onpointerup(end);
 }
 reset();assert.match(screen.innerHTML,/Denis Villeneuve/);
 assert.match(screen.innerHTML,/Amy Adams/);
 assert.match(screen.innerHTML,/tt2543164/);
 swipe(12,8);assert.equal(actions.length,0);
 swipe(130,7);reset();swipe(0,-120);reset();
 get('#seen').checked=true;get('#seen').onchange();swipe(-98,5);
 await Promise.resolve();
 assert.deepEqual(actions.map(a=>a.value),[1,0,-1]);
 assert.equal(actions[2].fatigue,true);
 assert.equal(actions[2].seen,true);
});

test('private map, profile switching, automatic labels and rotation on a phone-sized canvas',()=>{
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
 const dots=names.map((name,i)=>({name,group:0,near:[],pos:[.35*(i%2?1:-1),.32*(i<2?1:-1),i*.06]}));
 const snapshot={round:1,dots,names:['Sci-fi'],mine:[1,-1,0,1]};
 map([snapshot],false);
 assert(get('#friends').hidden);
 assert(titles.length>=2);
 assert.equal(get('#fs-film').textContent,'Alpha');
 const tap=([clientX,clientY])=>{
   const event={button:0,isPrimary:true,clientX,clientY,pointerType:'touch'};
   cv.onpointerdown(event);cv.onpointerup(event);
 };
 const label=titles.find(([name])=>name!=='Alpha');
 tap(label.slice(1));
 assert.equal(get('#fs-film').textContent,label[0]);
 const key=key=>cv.onkeydown({key,preventDefault(){}});
 key('Home');key('ArrowRight');
 assert.equal(get('#fs-film').textContent,'Beta');
 assert.equal(get('#fs-vote').textContent,'You · Pass');
 key('End');
 assert.equal(get('#fs-film').textContent,'Gamma');
 key('Home');
 // The selected dot is drawn last. In on-tap mode, pick a different, unlabelled dot.
 get('#fs-mode').onchange({target:{value:'On tap'}});
 tap(drawn[0]);
 assert.notEqual(get('#fs-film').textContent,'Alpha');
 const selected=get('#fs-film').textContent;
 get('#fs-mode').onchange({target:{value:'Auto'}});
 assert.equal(get('#fs-people').children.length,1);
 map([{...snapshot,friends:[{name:'Friend',interest:[-1]}],group:[0]}],false);
 assert(!get('#friends').hidden);
 const before=drawn;
 get('#fs-people').children[1].onclick();
 assert.deepEqual(drawn,before);
 assert.equal(get('#fs-film').textContent,selected);
 assert.equal(get('#fs-vote').textContent,'Low interest');
 get('#fs-mode').onchange({target:{value:'On tap'}});
 assert.equal(titles.length,1);
 const e={button:0,isPrimary:true,clientX:90,clientY:60};
 cv.onpointerdown(e);cv.onpointermove({...e,clientX:190});cv.onpointerup({...e,clientX:190});
 assert.notDeepEqual(drawn,before);
});
