import {newId} from './compat.js';

export function flowRows(rows){
 const cards=rows.filter(r=>r.kind==='card'||r.kind==='event').map(r=>({...r,title:r.name}));
 const ids=new Set(cards.map(c=>c.id));
 const links=rows.filter(r=>r.kind==='link'&&ids.has(r.from)&&ids.has(r.to)&&r.from!==r.to);
 return {cards,links};
}
const fields=(name,kind='card')=>({name,kind,memo:'',source:'',date:'',from:'',to:'',x:0,y:0});
export function openWorkflow({panel,pid,store,toast}){
 panel.innerHTML=`
  <section><button data-new>＋ 새 카드</button><button data-rename disabled>이름 변경</button><button data-remove disabled>삭제</button></section>
  <p>두 카드를 차례로 누르면 연결하거나 해제할 수 있어요.</p>
  <div class="flow-scroll"><div class="flow-board"></div></div>
  <footer><span role="status">불러오는 중…</span></footer>`;
 const $=s=>panel.querySelector(s);
 const board=$('.flow-board'),remove=$('[data-remove]'),rename=$('[data-rename]');
 const status=$('[role=status]');
 let selected=null,doc=flowRows([]),moving=null,frame=0,closed=false;
 const fail=()=>toast('워크플로우를 동기화하지 못했어요. 연결과 접근 권한을 확인해 주세요.');
 const run=async fn=>{try{await fn()}catch{fail()}};
 const save=(id,data)=>store.saveNode(pid,id,data,true);
 function add(name){
  let x=24,y=24;
  while(doc.cards.some(c=>Math.abs(c.x-x)<178&&Math.abs(c.y-y)<90)){
   x+=232;if(x+180>Math.max(300,$('.flow-scroll').clientWidth)){x=24;y+=132}
  }
  run(async()=>{
   const id=newId();
   await save(id,{...fields(name),x,y});
   if(!closed)document.getElementById('flow-'+id)?.scrollIntoView({block:'nearest',inline:'nearest'});
  });
 }
 $('[data-new]').onclick=()=>{
  const name=prompt('새 카드 이름')?.trim();
  if(name)add(name.slice(0,80));
 };
 rename.onclick=()=>{
  const c=doc.cards.find(c=>c.id===selected);
  if(!c)return;
  const name=prompt('카드 이름',c.title)?.trim();
  if(name)run(()=>store.saveNode(pid,c.id,{name:name.slice(0,80)},false));
 };
 remove.onclick=()=>{
  const id=selected;
  if(!id||!confirm('선택한 카드와 연결선을 삭제할까요?'))return;
  const links=doc.links.filter(r=>r.from===id||r.to===id);
  selected=null;
  run(async()=>{
   await store.deleteNode(pid,id);
   await Promise.all(links.map(r=>store.deleteNode(pid,r.id)));
  });
 };
 function connect(a,b){
  const old=doc.links.find(r=>r.from===a&&r.to===b||r.from===b&&r.to===a);
  if(old)return store.deleteNode(pid,old.id);
  return save('link_'+[a,b].sort().join('_'),{...fields('연결','link'),from:a,to:b});
 }
 // Cache incident edges so dragging only updates paths touching this card.
 const incident=new Map();
 function buildLines(){
  incident.clear();
  const cards=new Map(doc.cards.map(c=>[c.id,c]));
  const svg=board.querySelector('svg');
  svg.innerHTML='<defs><marker id="flow-tip" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#458267"/></marker></defs>';
  for(const {from:a,to:b} of doc.links){
   const from=cards.get(a),to=cards.get(b);
   const line=document.createElementNS('http://www.w3.org/2000/svg','line');
   line.setAttribute('stroke','#458267');
   line.setAttribute('stroke-width','2');
   line.setAttribute('marker-end','url(#flow-tip)');
   function update(){
    const dx=to.x-from.x,dy=to.y-from.y;
    const t=Math.min(.48,88/Math.abs(dx),44/Math.abs(dy));
    line.setAttribute('x1',from.x+84);line.setAttribute('y1',from.y+40);
    line.setAttribute('x2',to.x+84-dx*t);line.setAttribute('y2',to.y+40-dy*t);
   }
   for(const id of [a,b]){
    if(!incident.has(id))incident.set(id,[]);
    incident.get(id).push(update);
   }
   update();svg.append(line);
  }
 }
 function selectCard(id){
  if(selected)document.getElementById('flow-'+selected)?.setAttribute('aria-pressed','false');
  selected=id;
  if(id)document.getElementById('flow-'+id)?.setAttribute('aria-pressed','true');
  remove.disabled=rename.disabled=!id;
 }
 function draw(){
  if(closed||moving)return;
  if(!doc.cards.some(c=>c.id===selected))selected=null;
  remove.disabled=rename.disabled=!selected;
  board.innerHTML='<svg width="100%" height="100%"></svg>';
  board.style.width=Math.max(1400,...doc.cards.map(c=>c.x+420))+'px';
  board.style.height=Math.max(1000,...doc.cards.map(c=>c.y+300))+'px';
  status.textContent='카드 '+doc.cards.length+' · 연결 '+doc.links.length;
  buildLines();
  const fragment=document.createDocumentFragment();
  for(const c of doc.cards){
   const el=document.createElement('button');
   el.id='flow-'+c.id;
   el.setAttribute('aria-pressed',String(c.id===selected));
   el.textContent=c.title;
   el.title=c.title;
   const place=()=>{el.style.left=c.x+'px';el.style.top=c.y+'px'};
   place();fragment.append(el);
   let drag,moved=false;
   el.onpointerdown=e=>{
    if(!e.isPrimary||moving||e.button!==0)return;
    el.setPointerCapture?.(e.pointerId);moved=false;moving=c;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:c.x,top:c.y};
   };
   el.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!moved&&Math.hypot(dx,dy)<5)return;
    moved=true;c.x=Math.min(100000,Math.max(0,drag.left+dx));c.y=Math.min(100000,Math.max(0,drag.top+dy));
    if(!frame)frame=requestAnimationFrame(()=>{frame=0;place();incident.get(c.id)?.forEach(update=>update())});
   };
   el.onpointerup=el.onpointercancel=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const start=drag;
    drag=null;moving=null;
    if(e.type!=='pointerup'){
     cancelAnimationFrame(frame);frame=0;
     c.x=start.left;c.y=start.top;
     draw();return;
    }
    if(moved){
     cancelAnimationFrame(frame);frame=0;
     if(doc.cards.some(r=>r.id===c.id))run(()=>store.moveNode(pid,c.id,c.x,c.y));
     draw();
    }else if(!doc.cards.includes(c)){
     // A remote snapshot arrived between pointerdown and click.
     requestAnimationFrame(draw);
    }
   };
   el.onlostpointercapture=e=>{if(drag)el.onpointercancel(e)};
   el.onclick=e=>{
    if(moved&&e.detail)return;
    if(!selected)selectCard(c.id);
    else{
     const a=selected;selectCard(null);
     if(a!==c.id)run(()=>connect(a,c.id));
    }
   };
  }
  board.append(fragment);
 }

 const unwatch=store.watchNodes(pid,data=>{
  doc=flowRows(data);
  if(!moving)draw();
 },fail);
 return ()=>{closed=true;cancelAnimationFrame(frame);unwatch()};
}
