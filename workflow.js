import {newId} from './compat.js';

export function openWorkflow({projects,store,uid,esc,toast}){
 const key='circle-flow-'+uid;
 const sources=projects.filter(p=>!p.deleting&&!p.importing);
 const panel=document.createElement('dialog');
 panel.className='flow';
 panel.setAttribute('aria-label','워크플로우');
 panel.innerHTML=`
  <header><strong>워크플로우</strong><button data-close>닫기</button></header>
  <section><select aria-label="다이어그램"></select><button data-new>＋ 새로 만들기</button><button data-delete>삭제</button></section>
  <section><select aria-label="프로젝트"></select><select aria-label="항목"></select><button class="primary" data-add>추가</button></section>
  <p>카드를 끌어 이동해요. 두 카드를 차례로 눌러 연결하거나 연결을 해제해요.</p>
  <div class="flow-scroll"><div class="flow-board"></div></div>
  <footer><span>이 기기에 사본으로 자동 저장</span><button disabled data-remove>선택 항목 삭제</button></footer>`;
 document.body.append(panel);
 const $=s=>panel.querySelector(s);
 const [list,source,item]=panel.querySelectorAll('select');
 const board=$('.flow-board'),remove=$('[data-remove]');
 let diagrams=[],selected=null,rows=[],stop=()=>{};
 try{diagrams=JSON.parse(localStorage.getItem(key)||'[]')}catch{panel.remove();toast('워크플로우를 불러오지 못했어요.');return}
 const blank=name=>({name,cards:[],links:[]});
 if(!diagrams.length)diagrams.push(blank('내 워크플로우'));
 let doc=diagrams[0];
 function save(){
  try{localStorage.setItem(key,JSON.stringify(diagrams))}
  catch{$('footer span').textContent='저장 실패 · 기기 저장 공간을 확인해 주세요.'}
 }
 function refresh(){
  list.replaceChildren(...diagrams.map((d,i)=>new Option(d.name,i)));
  list.value=String(diagrams.indexOf(doc));
  selected=null;draw();$('.flow-scroll').scrollTo(0,0);
 }
 list.onchange=()=>{doc=diagrams[list.selectedIndex];refresh()};
 $('[data-new]').onclick=()=>{
  const name=prompt('새 워크플로우 이름')?.trim();
  if(!name)return;
  doc=blank(name.slice(0,60));diagrams.push(doc);save();refresh();
 };
 $('[data-delete]').onclick=()=>{
  if(!confirm(doc.name+' 다이어그램을 삭제할까요?'))return;
  diagrams.splice(diagrams.indexOf(doc),1);
  if(!diagrams.length)diagrams.push(blank('내 워크플로우'));
  doc=diagrams[0];save();refresh();
 };
 for(const p of sources)source.add(new Option((p.projectType==='calendar'?'일정 · ':'개념어 · ')+p.name,p.id));
 function load(){
  stop();stop=()=>{};
  const p=sources[source.selectedIndex];
  const status=text=>{item.replaceChildren(new Option(text));$('[data-add]').disabled=true};
  if(!p)return status('프로젝트가 없어요');
  status('불러오는 중…');
  const show=data=>{
   if(source.value!==p.id||!panel.isConnected)return;
   rows=data;
   if(!rows.length)return status('항목이 없어요');
   item.replaceChildren(...rows.map((r,i)=>new Option(r.name+(r.start?' · '+r.start:''),i)));
   $('[data-add]').disabled=false;
  };
  if(p.offline||!store.cloud)show(store.calendarRows(p.id));
  else stop=store.watchNodes(p.id,show,()=>status('불러오기 실패'));
 }
 source.onchange=load;
 $('[data-add]').onclick=()=>{
  const p=sources[source.selectedIndex],r=rows[item.selectedIndex];
  let x=24,y=24;
  while(doc.cards.some(c=>Math.abs(c.x-x)<178&&Math.abs(c.y-y)<90)){
   x+=232;if(x+180>Math.max(300,$('.flow-scroll').clientWidth)){x=24;y+=132}
  }
  doc.cards.push({id:newId(),x,y,title:r.name,source:p.name,date:r.start||'',calendar:p.projectType==='calendar'});
  save();draw();board.lastElementChild.scrollIntoView({block:'nearest',inline:'nearest'});
 };
 remove.onclick=()=>{
  doc.cards=doc.cards.filter(c=>c.id!==selected);
  doc.links=doc.links.filter(pair=>!pair.includes(selected));
  selected=null;save();draw();
 };
 function lines(){
  const cards=new Map(doc.cards.map(c=>[c.id,c]));
  $('svg').innerHTML='<defs><marker id="flow-tip" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#458267"/></marker></defs>'+doc.links.map(([a,b])=>{
   const from=cards.get(a),to=cards.get(b);
   const dx=to.x-from.x,dy=to.y-from.y;
   const t=Math.min(.48,88/Math.abs(dx),44/Math.abs(dy));
   return `<line x1="${from.x+84}" y1="${from.y+40}" x2="${to.x+84-dx*t}" y2="${to.y+40-dy*t}" stroke="#458267" stroke-width="2" marker-end="url(#flow-tip)"/>`;
  }).join('');
 }
 function draw(){
  remove.disabled=!selected;
  board.innerHTML='<svg width="100%" height="100%"></svg>';
  board.style.width=Math.max(1400,...doc.cards.map(c=>c.x+420))+'px';
  board.style.height=Math.max(1000,...doc.cards.map(c=>c.y+300))+'px';
  lines();
  for(const c of doc.cards){
   const el=document.createElement('button');
   el.className=c.calendar?'event':'concept';
   el.setAttribute('aria-pressed',String(c.id===selected));
   el.innerHTML=`<small>${esc(c.source)}</small><b>${esc(c.title)}</b><small>${esc(c.date|| (c.calendar?'일정':'개념어'))}</small>`;
   el.title=c.title;
   const place=()=>{el.style.left=c.x+'px';el.style.top=c.y+'px'};
   place();board.append(el);
   let drag,moved=false;
   el.onpointerdown=e=>{
    if(!e.isPrimary)return;
    el.setPointerCapture(e.pointerId);moved=false;
    drag={x:e.clientX,y:e.clientY,left:c.x,top:c.y};
   };
   el.onpointermove=e=>{
    if(!drag||!e.isPrimary)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!moved&&Math.hypot(dx,dy)<5)return;
    moved=true;c.x=Math.max(0,drag.left+dx);c.y=Math.max(0,drag.top+dy);place();lines();
   };
   el.onpointerup=el.onpointercancel=()=>{drag=null;if(moved){save();draw()}};
   el.onclick=e=>{
    if(moved&&e.detail)return;
    if(!selected)selected=c.id;
    else{
     if(selected!==c.id){
      const i=doc.links.findIndex(pair=>pair.includes(selected)&&pair.includes(c.id));
      if(i<0)doc.links.push([selected,c.id]);else doc.links.splice(i,1);
      save();
     }
     selected=null;
    }
    draw();
   };
  }
 }
 $('[data-close]').onclick=()=>panel.close();
 panel.onclose=()=>{stop();panel.remove()};
 panel.showModal();refresh();load();
}
