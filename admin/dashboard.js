import {friendlyError} from '../messages.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tabs={feedback:'이슈',accountInquiries:'계정 문의',notices:'공지사항',settings:'관리'};
const icons={
 feedback:'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M12 8v5m0 3v.2',
 accountInquiries:'M3 5h18v14H3z M3 6l9 7 9-7',
 notices:'M3 9v6h5l12 5V4L8 9H3m5 0v6m-3 0 2 6h4l-2-5',
 settings:'M3 7h6m4 0h8M3 17h10m4 0h4M9 4h4v6H9zM13 14h4v6h-4z',
 search:'M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14m5 12 6 6',
 exit:'M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5',
 arrow:'M9 6l6 6-6 6'
};
const icon=key=>`<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[key]}"/></svg>`;
const title=(kind,r)=>kind==='notices'?r.title:kind==='feedback'?r.nickname||'사용자':r.email;
const body=r=>r.message??r.body??'';
const longFormat=new Intl.DateTimeFormat('ko-KR',{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
const shortFormat=new Intl.DateTimeFormat('ko-KR',{month:'short',day:'numeric'});
function date(row,format=longFormat){
 const value=(row.publishedAt||row.createdAt||row.requestedAt)?.toDate?.();
 return value ? format.format(value) : '처리 중';
}
const platform=r=>[r.platform==='android'?'Android':'웹',r.projectName].filter(Boolean).join(' · ');

export function openDashboard({app,store,user,modal,toast,sendIssue,deleteAccount,showPlan,onOffline}) {
 const $=selector=>document.querySelector(selector);
 const rows={feedback:[],accountInquiries:[],notices:[]},failures={},ready=new Set(),stops=[];
 let selected='feedback',read=new Set(),query='',onlyUnread=false,release='',active=true;
 const unread=(k,r)=>!read.has(k+'_'+r.id);
 const counts={feedback:0,accountInquiries:0,notices:0,settings:0};
 function recount(k){
  counts[k]=rows[k].reduce((total,row)=>total+Number(unread(k,row)),0);
 }
 const run=fn=>Promise.resolve().then(fn).catch(err=>{if(active)toast(friendlyError(err))});
 app.innerHTML=`<main class="ops">
  <aside class="ops-rail">
   <div class="ops-brand"><i></i>circle<span>ADMIN</span></div>
   <div class="ops-caption">운영 메뉴</div>
   <nav aria-label="관리 메뉴">${Object.entries(tabs).map(([k,name])=>`<button type="button" data-tab="${k}">${icon(k)}<span>${name}</span><b id="ops-badge-${k}" hidden></b></button>`).join('')}</nav>
   <div class="ops-user"><span>${esc(user.email||'관리자')}</span><button data-action="logout" aria-label="로그아웃" title="로그아웃">${icon('exit')}</button></div>
  </aside>
  <section class="ops-work">
   <header><div><h1 id="ops-title"></h1><p id="ops-summary" aria-live="polite"></p></div>
    <button data-action="compose" class="ops-primary" id="ops-compose">＋ 공지 작성</button></header>
   <div id="ops-tools"><label>${icon('search')}<input type="search" id="ops-query" aria-label="목록 검색" placeholder="이름, 내용, 프로젝트 검색"></label>
    <button id="ops-filter" data-action="filter" aria-pressed="false">안 읽음</button></div>
   <div id="ops-list"></div>
  </section></main>`;
 const root=$('.ops');
 const filter=$('#ops-filter'),search=$('#ops-query'),list=$('#ops-list');
 function render(changedTab){
  if(!active)return;
  root.querySelectorAll('[data-tab]').forEach(el=>{
   const key=el.dataset.tab,badge=$('#ops-badge-'+key);
   el.setAttribute('aria-current',key===selected?'page':'false');
   const count=counts[key];
   badge.hidden=!count;
   badge.textContent=String(count);
  });
  if(changedTab && changedTab!==selected)return;
  const k=selected,settings=k==='settings';
  $('#ops-title').textContent=tabs[k];
  $('#ops-tools').hidden=settings;
  $('#ops-compose').hidden=k!=='notices';
  filter.setAttribute('aria-pressed',String(onlyUnread));
  if(settings){
   $('#ops-summary').textContent='서비스 설정과 계정 기록을 확인해요.';
   const actions=[['version','표시 버전',release?'v'+release:'버전 설정'],['deletions','계정 삭제 요청','접수 목록']];
   if(store.getExcessRewards)actions.push(['rewards','크레딧 지급 점검','1회 50 초과']);
   if(sendIssue)actions.push(['report','이슈 전송',''],['plan','크레딧 샵',''],['deleteSelf','내 계정 삭제 요청','']);
   list.innerHTML=actions.map(([action,label,hint])=>`<button data-action="${action}" class="ops-setting">${label}<small>${esc(hint)}</small>${icon('arrow')}</button>`).join('');
   return;
  }
  const result=rows[k].filter(r=>(!onlyUnread||unread(k,r))&&
   (!query||r.searchText.includes(query)));
  $('#ops-summary').textContent=`전체 ${rows[k].length}건 · 안 읽음 ${counts[k]}건`;
  const empty=failures[k]||(!ready.has(k)?'목록을 불러오고 있어요.':query?'검색 결과가 없어요.':onlyUnread?'모두 읽었어요.':'아직 등록된 내용이 없어요.');
  list.innerHTML=result.length?result.map(r=>`<button class="ops-row" data-row="${esc(r.id)}">
   <span class="ops-symbol ${k}">${icon(k)}</span>
   <span class="ops-copy"><strong>${unread(k,r)?'<i aria-label="안 읽음"></i>':''}${esc(title(k,r))}</strong>
   <span>${esc(body(r))}</span><small>${k==='feedback'?esc(platform(r))+' · '+esc(date(r,shortFormat)):esc(date(r))}</small></span>
   ${icon('arrow')}</button>`).join(''):`<div class="ops-empty">${icon(k)}<p>${esc(empty)}</p></div>`;
 }
 function form(heading,html,action,submit,extra=''){
  if(!active)return;
  modal.onclose=null;modal.oncancel=null;
  modal.setAttribute('aria-label',heading);
  modal.innerHTML=`<form class="ops-form"><h2>${esc(heading)}</h2>${html}
   <div class="ops-actions">${extra}<button type="button" data-close>${action?'취소':'닫기'}</button>
   ${action?`<button class="ops-primary" type="submit">${action}</button>`:''}</div></form>`;
  const f=modal.querySelector('form');
  f.querySelector('[data-close]').onclick=()=>modal.close();
  f.onsubmit=e=>{
   e.preventDefault();
   if(!submit||f.dataset.busy)return;
   f.dataset.busy='true';
   const save=f.querySelector('[type=submit]');
   save.disabled=true;
   run(async()=>{
    try{
     await submit(new FormData(f));
     if(active&&f.isConnected)modal.close();
    }finally{save.disabled=false;delete f.dataset.busy}
   });
  };
  if(!modal.open)modal.showModal();
 }
 function detail(k,r){
  const metadata=k==='feedback'?`<p>${esc(platform(r))}</p><p>UID · ${esc(r.uid)}</p>`:'';
  form(title(k,r),`<small>${esc(date(r))}</small>${metadata}<div class="ops-body">${esc(body(r))}</div>`,
    null,null,'<button type="button" class="ops-danger" data-remove>삭제</button>');
  modal.querySelector('[data-remove]').onclick=()=>form('삭제 확인',`<p>${esc(title(k,r))} 항목을 삭제할까요? 삭제 후에는 복구할 수 없어요.</p>`,'삭제',async()=>{
   await store.deleteMessage(k,r.id);toast('삭제했어요.');
  });
  if(unread(k,r))run(async()=>{await store.markRead(k,r.id);read.add(k+'_'+r.id);recount(k);render(k)});
 }
 async function records(type){
  if(type==='rewards'){
   form('크레딧 지급 점검','<p>광고 보상 한 건이 50크레딧을 초과한 기록만 표시해요. 여러 건의 합계는 제외해요.</p><div id="ops-records" role="status">서버에서 확인 중…</div>');
   const target=$('#ops-records');
   try{
    const items=await store.getExcessRewards();
    if(!active||!target.isConnected)return;
    target.innerHTML=items.length?`<p>초과 지급 ${items.length}건 · ${new Set(items.map(r=>r.uid)).size}명</p>`+
     items.map(r=>`<article><strong>${esc(r.amount)}크레딧</strong><p>${esc(date(r))}</p><p>UID · ${esc(r.uid)}</p><small>기록 ID · ${esc(r.id)}</small></article>`).join('')
     :'50크레딧을 초과한 지급 기록이 없어요.';
   }catch(err){if(active&&target.isConnected)target.textContent='조회 실패 · '+friendlyError(err)}
   return;
  }
  const hint='접수된 요청이에요. 이 화면에서는 계정을 삭제하지 않아요.';
  form('계정 삭제 요청',`<p>${hint}</p><div id="ops-records">불러오는 중…</div>`);
  const target=$('#ops-records');
  try{
   const items=await store.getAccountDeletionRequests();
   if(active&&target.isConnected)target.innerHTML=items.map(r=>`<article><strong>${esc(r.email||r.uid)}</strong>
    <p>UID · ${esc(r.uid)}</p><p>${esc(r.nickname)} · ${esc(date(r))}</p></article>`).join('')||'현재 기록이 없어요.';
  }catch(err){if(active)target.textContent=friendlyError(err)}
 }
 const actions={
  logout:()=>store.logout(),filter:()=>{onlyUnread=!onlyUnread;render()},
  rewards:()=>records('rewards'),deletions:()=>records('deletions'),report:sendIssue,plan:showPlan,deleteSelf:deleteAccount,
  compose:()=>form('전체 공지 작성','<label>제목<input name="title" maxlength="100" required></label><label>내용<textarea name="body" rows="8" maxlength="10000" required></textarea></label><p>게시하면 모든 사용자에게 표시돼요.</p>','공지 게시',async data=>{
   await store.publishNotice(data.get('title'),data.get('body'));toast('공지를 게시했어요.');
  }),
  version:()=>form('표시 버전 수정',`<label>버전<input name="version" maxlength="40" required placeholder="1.2.3" value="${esc(release)}"></label><p>모든 사용자의 화면에 표시돼요. 설치된 앱 버전은 바뀌지 않아요.</p>`,'저장',async data=>{
   await store.saveRelease(data.get('version').trim());toast('표시 버전을 변경했어요.');
  })
 };
 root.onclick=e=>{
  const button=e.target.closest('button');
  if(!button||!active)return;
  const {tab,action,row}=button.dataset;
  if(tab){
   selected=tab;query=search.value='';onlyUnread=false;render();$('.ops-work').scrollTop=0;
  }else if(action)run(actions[action]);
  else if(row){
   const item=rows[selected].find(r=>r.id===row);
   if(item)detail(selected,item);
  }
 };
 search.oninput=()=>{query=search.value.trim().toLowerCase();render()};
 const offline=onOffline??revoke;
 function stop(){
  if(!active)return;
  active=false;
  window.removeEventListener('offline',offline);
  stops.forEach(fn=>fn());
  modal.close();modal.innerHTML='';root.remove();
 }
 function revoke(){
  if(!active)return;
  stop();
  app.innerHTML='<p class="ops-status">관리자 연결이 종료됐어요. 다시 로그인해 주세요.</p>';
  store.logout().catch(()=>toast('로그아웃에 실패했어요. 앱을 다시 열어 주세요.'));
 }
 window.addEventListener('offline',offline);
 const error=err=>{if(err.code==='permission-denied')revoke();else if(active)toast(friendlyError(err))};
 stops.push(store.watchAccess(user.uid,enabled=>{if(!enabled)revoke()},revoke));
 stops.push(store.watchRelease(value=>{release=value?.version||'';render('settings')},error));
 stops.push(store.watchReads(user.uid,ids=>{read=new Set(ids);Object.keys(rows).forEach(recount);render()},error));
 for(const [k,method] of Object.entries({feedback:'watchFeedback',notices:'watchNotices',accountInquiries:'watchAccountInquiries'})){
  stops.push(store[method](items=>{
   rows[k]=items.map(r=>({...r,searchText:[title(k,r),body(r),r.uid,r.projectName,r.platform].join(' ').toLowerCase()}));
   ready.add(k);delete failures[k];recount(k);render(k)},err=>{
   rows[k]=[];counts[k]=0;failures[k]=friendlyError(err);error(err);render(k);
  }));
 }
 render();
 return stop;
}
