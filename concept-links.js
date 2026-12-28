// Legacy cards and links are projected into the map without rewriting shared data.
export function conceptRows(rows){
 const legacy=new Map(),cards=[];
 for(const row of rows){
  if(row.kind==='link'){
   if(!legacy.has(row.from))legacy.set(row.from,new Set());
   legacy.get(row.from).add(row.to);
  }else cards.push(row);
 }
 const ids=new Set(cards.map(n=>n.id));
 return cards.map(n=>{
  const targets=[...new Set(n.targets??legacy.get(n.id)??[])].filter(id=>id!==n.id&&ids.has(id));
  return {size:110,color:'#c9e7d7',tags:[],...n,targets,implicitLinks:!n.targets&&legacy.has(n.id)};
 });
}

export function changeTargets(current,to,add){
 const ids=new Set(current);
 if(add)ids.add(to);else ids.delete(to);
 return [...ids];
}
export function linkLocal(rows,from,to,add){
 const source=rows.find(r=>r.id===from);
 if(!source||from===to||!rows.some(r=>r.id===to))throw Error('연결할 개념어가 없어요.');
 source.targets=changeTargets(source.targets??rows.filter(r=>r.kind==='link'&&r.from===from).map(r=>r.to),to,add);
}
export function withoutNode(rows,id){
 return rows.filter(r=>r.id!==id&&!(r.kind==='link'&&(r.from===id||r.to===id)))
  .map(r=>r.targets?.includes(id)?{...r,targets:r.targets.filter(t=>t!==id)}:r);
}

export function freePosition(nodes,x,y,size){
 const vacant=(a,b)=>nodes.every(n=>Math.hypot(a-n.x,b-n.y)>=(size+n.size)/2+42);
 if(vacant(x,y))return {x,y};
 // Try nearby positions before moving outside the current viewport.
 for(let ring=1;ring<=16;ring++){
  for(let step=0;step<8*ring;step++){
   const angle=(step+.5)*Math.PI/(4*ring),radius=ring*(size+48);
   const a=x+Math.cos(angle)*radius,b=y+Math.sin(angle)*radius;
   if(Math.abs(a)<=100000&&Math.abs(b)<=100000&&vacant(a,b))return {x:a,y:b};
  }
 }
 return {x,y};
}

// Offset the control point to separate reciprocal arrows from each other and tag lines.
export function arrowPath(a,b){
 const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
 if(!d)return '';
 const bend=Math.max(32,Math.min(d*.17,96),(a.size+b.size)/2+32-d);
 const cx=(a.x+b.x)/2-dy/d*bend,cy=(a.y+b.y)/2+dx/d*bend;
 const length=Math.hypot(d/2,bend);
 const start=(a.size/2+3)/length,end=(b.size/2+6)/length;
 return `M${a.x+(cx-a.x)*start} ${a.y+(cy-a.y)*start}Q${cx} ${cy} ${b.x+(cx-b.x)*end} ${b.y+(cy-b.y)*end}`;
}
export function renderArrows(svg,items){
 if(!items.size)return ()=>{};
 const incident=new Map();
 let group;
 for(const {node:a} of items.values()){
  for(const id of a.targets||[]){
   const b=items.get(id)?.node;
   if(!b||a===b)continue;
   if(!group){
    group=document.createElementNS(svg.namespaceURI,'g');
    group.innerHTML='<defs><marker id="concept-tip" markerUnits="userSpaceOnUse" markerWidth="23" markerHeight="20" refX="21" refY="10" orient="auto"><path d="M0 0L22 10L0 20L5 10Z" fill="var(--green)"/></marker></defs>';
   }
   const path=document.createElementNS(svg.namespaceURI,'path');
   path.setAttribute('class','concept-arrow');
   path.setAttribute('marker-end','url(#concept-tip)');
   const update=()=>path.setAttribute('d',arrowPath(a,b));
   for(const endpoint of [a.id,id]){
    if(!incident.has(endpoint))incident.set(endpoint,[]);
    incident.get(endpoint).push(update);
   }
   update();group.append(path);
  }
 }
 if(group)svg.append(group);
 return id=>incident.get(id)?.forEach(update=>update());
}
