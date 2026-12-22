// Render only the snapshots that the current voter is entitled to see.
export function tasteMap(root){
 const q=s=>root.querySelector(s),canvas=q('canvas'),ctx=canvas.getContext('2d');
 const history=q('#history'),pi=Math.PI;
 const colors=['#ff967e','#b7cde5','#8ef7bf'],votes=['Pass','Fine by me','Yes'],bands=['Low interest','Mixed','High interest'];
 const clamp=(a,x,b)=>Math.max(a,Math.min(x,b));
 let n=0,who=0,sel=0,w=0,h=0,zoom=1,yaw=.62,tilt=.54,auto=true,visible=[],tags=[],hover=null,prior=new Map(),drag=null;
 let films=[],alphabetical=[],map,profiles=[],snapshots=[],arrival=1,frame;
 const nearby=i=>films[i].near.map(j=>films[j]);
 const grade=p=>who===0?map.mine[p.i]:profiles[who].interest[p.group];
 function details(){
  const p=films[sel],i=grade(p)+1;
  q('#fs-film').textContent=p.name;
  q('#fs-vote').textContent=who===0?'You · '+votes[i]:bands[i];
  q('#fs-vote').style.color=colors[i];
  const group=films.filter(f=>f.group===p.group);
  const yes=group.filter(f=>map.mine[f.i]===1).length;
  const text=who===0?`You said yes to ${yes} of ${group.length} films in this cluster.`:`${profiles[who].name} · ${bands[i].toLowerCase()} across ${group.length} films in this cluster.`;
  q('#fs-summary').textContent=map.names[p.group]+' · '+text;
  q('#mapName').textContent=who===0?'Your taste map':who===profiles.length-1?'Group taste map':profiles[who].name+'’s taste map';
  q('.legend').innerHTML=[2,1,0].map(j=>`<span><i style="background:${colors[j]}"></i>${(who===0?votes:bands)[j]}</span>`).join('');
  const near=nearby(sel);
  q('.scales').textContent=near.length?'Similar films · '+near.map(f=>f.name).join(', '):'';
  canvas.setAttribute('aria-valuenow',String(alphabetical.indexOf(p)+1));
  canvas.setAttribute('aria-valuetext',p.name+' · '+q('#fs-vote').textContent);
 }
 function show(snapshot,animate=false){
  if(!map||snapshot.round!==map.round){who=0;zoom=1;sel=0;prior.clear()}
  map=snapshot;
  films=map.dots.map((dot,i)=>({...dot,i}));n=films.length;
  if(sel>=n)sel=0;
  profiles=[{name:'You'}];
  if(map.friends)profiles.push(...map.friends,{name:'Group',interest:map.group});
  if(!profiles[who])who=0;
  q('#friends').hidden=!map.friends;
  q('#roundLabel').textContent=`R${map.round} · ${n} films`;
  const people=q('#fs-people');
  people.replaceChildren();
  function switchProfile(i){
    who=i;
    Array.from(people.children).forEach((b,j)=>{b.classList.toggle('active',i===j);b.setAttribute('aria-pressed',i===j)});
    q('#access').textContent=who?'Cluster interests':map.friends?'All profiles open':'Personal results';
    details();draw();
  }
  profiles.forEach((profile,i)=>{
    const b=document.createElement('button');
    b.textContent=profile.name;b.onclick=()=>switchProfile(i);people.append(b);
  });
  alphabetical=films.slice().sort((a,b)=>a.name.localeCompare(b.name));
  canvas.setAttribute('aria-valuemax',String(n));
  cancelAnimationFrame(frame);
  arrival=animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches?0:1;
  hover=null;resize();switchProfile(who);
  if(arrival===0){
    const start=performance.now();
    function settle(t){
      arrival=1-Math.pow(1-clamp(0,(t-start)/700,1),3);
      draw();if(arrival<1)frame=requestAnimationFrame(settle);
    }
    frame=requestAnimationFrame(settle);
  }
 }
 history.onchange=()=>show(snapshots[history.selectedIndex]);
 new ResizeObserver(resize).observe(canvas);
 function update(maps,enter){
   snapshots=maps;
   const current=enter?maps[0]:maps.find(m=>m.round===map?.round)||maps[0];
   history.replaceChildren(...maps.map(m=>new Option('Through round '+m.round,m.round)));
   history.value=String(current.round);
   history.parentElement.hidden=maps.length<2;
   show(current,enter);
 }
 function rotate([x,y,z]){
  const a=x*Math.cos(yaw)-z*Math.sin(yaw),b=x*Math.sin(yaw)+z*Math.cos(yaw);
  return [a,b*Math.sin(tilt)-y*Math.cos(tilt),b*Math.cos(tilt)+y*Math.sin(tilt)];
 }
 function line(a,b,col,width=1){
  ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.strokeStyle=col;ctx.lineWidth=width;ctx.stroke();
 }
 function circle(x,y,r,col,stroke=false){
  ctx.beginPath();ctx.arc(x,y,r,0,2*pi);
  if(stroke){ctx.strokeStyle=col;ctx.lineWidth=1.5;ctx.stroke()}else{ctx.fillStyle=col;ctx.fill()}
 }
 function draw(){
  if(!w||!h||!n)return;
  ctx.clearRect(0,0,w,h);
  const raw=films.map(f=>{
    if(arrival===1||f.i<n-20)return rotate(f.pos);
    const start=[Math.sin(f.i*19.2)*.62,Math.cos(f.i*32.6)*.62,0];
    return rotate(f.pos.map((v,k)=>start[k]*(1-arrival)+v*arrival));
  });
  const unit=Math.min(w-46,h-54)*.7;
  const focus=raw[sel],factor=zoom-1;
  const proj=([x,y,z])=>({x:w/2+(x*zoom-focus[0]*factor)*unit,y:h/2+(y*zoom-focus[1]*factor)*unit,z});
  const occupied=[];
  tags=[];
  const hit=(a,b,g=0)=>Math.abs(a.x-b.x)<(a.w+b.w)/2+g&&Math.abs(a.y-b.y)<(a.h+b.h)/2+g;
  function paintText(box,t,ink,bg,font){
   ctx.fillStyle=bg;ctx.beginPath();ctx.roundRect(box.x-box.w/2,box.y-box.h/2,box.w,box.h,5);ctx.fill();
   ctx.fillStyle=ink;ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=font;ctx.fillText(t,box.x,box.y+.3);
  }
  const titleFont='400 '+(w<365?11:12)+'px system-ui';
  const active=hover??sel;
  visible=films.slice(0,n).map(p=>({...p,...proj(raw[p.i]),radius:(w<360?4:4.9)+raw[p.i][2]*.78})).filter(p=>p.x>=9&&p.x<=w-9&&p.y>=10&&p.y<=h-10);
  const dotBoxes=visible.map(p=>({x:p.x,y:p.y,w:p.i===active?22:2*p.radius+3,h:p.i===active?22:2*p.radius+3}));
  const neighbors=nearby(active).map(p=>p.i);
  const at=proj(raw[active]);
  for(const p of visible)if(neighbors.includes(p.i)){
   line(at,p,'#b3edd593',1.1);circle(p.x,p.y,p.radius+3,'#c7efdc7a',true);
  }
  visible.sort((a,b)=>a.z-b.z);
  function mark(p){
   const c=colors[grade(p)+1],radius=p.radius+(p.i===active?1.4:0);
   ctx.shadowBlur=p.i===active?15:8;ctx.shadowColor=c+'a0';circle(p.x,p.y,radius,c);ctx.shadowBlur=0;
   if(p.i===active)circle(p.x,p.y,radius+4,'#fff7e8',true);
  }
  visible.forEach(p=>{if(p.i!==active)mark(p)});
  const top=visible.find(p=>p.i===active);if(top)mark(top);
  const priority=p=>p.i===active?-100:p.i===sel?-90:(neighbors.includes(p.i))?-50:p.i+20;
  const placed=new Map();
  for(const p of visible.slice().sort((a,b)=>priority(a)-priority(b))){
   const chosen=p.i===active;
   if(!chosen&&!auto)continue;
   ctx.font=titleFont;
   const tw=ctx.measureText(p.name).width+10,th=19,edge=chosen?14:8;
   const dx=tw/2+edge,dy=th/2+edge;
   const opts=[[dx,0],[-dx,0],[0,-dy],[0,dy],[dx,-dy],[-dx,-dy],[dx,dy],[-dx,dy],[tw*.22,dy],[-tw*.22,-dy]];
   const prev=prior.get(p.i);
   const order=opts.map((o,i)=>i);if(prev!==undefined)order.unshift(prev);
   let found;
   for(const k of order){
    const [a,b]=opts[k],box={x:p.x+a,y:p.y+b,w:tw,h:th};
    if(box.x-tw/2<3||box.x+tw/2>w-3||box.y-th/2<4||box.y+th/2>h-4)continue;
    if(occupied.some(b=>hit(box,b,3))||dotBoxes.some(d=>hit(box,d,1)))continue;
    found=box;placed.set(p.i,k);break;
   }
   if(!found)continue;
   occupied.push(found);tags.push({...found,i:p.i});
   const x=clamp(found.x-tw/2,p.x,found.x+tw/2),y=clamp(found.y-th/2,p.y,found.y+th/2);
   if(Math.hypot(x-p.x,y-p.y)>12)line({x,y},{x:p.x+(x-p.x)*.68,y:p.y+(y-p.y)*.68},'#dfeee599');
   paintText(found,p.name,chosen?'#142a22':'#f4f4e9',chosen?'#fff6df':'#0a201ce8',titleFont);
  }
  prior=placed;
  q('#fs-sub').disabled=zoom<=1;q('#fs-plus').disabled=zoom>=2.6;
 }
 function fit(){
  yaw=.62;tilt=.54;zoom=1;prior.clear();hover=null;draw();
 }
 function resize(){
  const rect=canvas.getBoundingClientRect();w=rect.width;h=rect.height;
  const pixel=Math.min(window.devicePixelRatio||1,2);
  canvas.width=Math.round(w*pixel);canvas.height=Math.round(h*pixel);ctx.setTransform(pixel,0,0,pixel,0,0);draw();
 }
 function locate(e){
  const rect=canvas.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
  const t=tags.find(t=>Math.abs(t.x-x)<t.w/2&&Math.abs(t.y-y)<t.h/2);
  if(t)return t.i;
  let nearest=null,best=e.pointerType==='mouse'?12:22;
  visible.forEach(p=>{const d=Math.hypot(p.x-x,p.y-y);if(d<best){best=d;nearest=p.i}});
  return nearest;
 }
 canvas.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0)return;
  canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,yaw,tilt,id:locate(e)};hover=null;
 };
 canvas.onpointermove=e=>{
  if(!e.isPrimary)return;
  if(!drag){if(e.pointerType==='mouse'){const i=locate(e);if(hover!==i){hover=i;draw()}}return}
  const x=e.clientX-drag.x,y=e.clientY-drag.y;
  if(Math.hypot(x,y)<4)return;
  yaw=drag.yaw+x*.009;tilt=clamp(.24,drag.tilt-y*.007,1.21);draw();
 };
 canvas.onpointerleave=()=>{if(!drag&&hover!==null){hover=null;draw()}};
 canvas.onpointercancel=()=>{drag=null;hover=null;draw()};
 canvas.onpointerup=e=>{
  if(!drag||!e.isPrimary)return;
  if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6&&drag.id!==null){sel=drag.id;details()}
  drag=null;hover=null;draw();
 };
 q('#fs-mode').onchange=e=>{auto=e.target.value==='Auto';draw()};
 q('#fs-plus').onclick=()=>{zoom=Math.min(2.6,zoom+.4);draw()};
 q('#fs-sub').onclick=()=>{zoom=Math.max(1,zoom-.4);draw()};
 q('#fs-fit').onclick=fit;
 canvas.onkeydown=e=>{
  if(!n||drag||e.altKey||e.ctrlKey||e.metaKey)return;
  const index=alphabetical.indexOf(films[sel]);
  const keys={ArrowLeft:index-1,ArrowDown:index-1,ArrowRight:index+1,ArrowUp:index+1,Home:0,End:n-1};
  if(!Object.hasOwn(keys,e.key))return;
  e.preventDefault();
  sel=alphabetical[clamp(0,keys[e.key],n-1)].i;
  hover=null;details();draw();
 };
 return update;
}
