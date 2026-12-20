// Store local calendar dates without a time zone. Use UTC for day arithmetic only.
const pad = n => String(n).padStart(2, '0');
const localDay = (now = new Date()) => `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}`;
const dateKey = ms => new Date(ms).toISOString().slice(0,10);
const day = 86400000;
const kinds = {event:'일정', dday:'D-Day', todo:'할 일'};
const short = date => date.slice(5).replace('-', '/');
const range = row => row.start === row.end ? short(row.start) :
 row.start.slice(0,4)===row.end.slice(0,4) ? short(row.start)+' – '+short(row.end) : row.start+' – '+row.end;

export function countdown(date, today = localDay()) {
 const diff = (Date.parse(date)-Date.parse(today))/day;
 return diff === 0 ? 'D-Day' : diff > 0 ? 'D-'+diff : 'D+'+(-diff);
}

export function validEntry(item) {
 const valid = value => typeof value === 'string' && /^[1-9]\d{3}-\d\d-\d\d$/.test(value)
  && Number.isFinite(Date.parse(value)) && dateKey(Date.parse(value)) === value;
 return Object.hasOwn(kinds,item.kind) && typeof item.name === 'string' && !!item.name.trim()
  && valid(item.start) && valid(item.end) && item.start <= item.end
  && (item.kind === 'event' || item.start === item.end)
  && typeof item.done === 'boolean' && (item.kind === 'todo' || !item.done);
}

// Each week is one grid. Allocate the first free row for each inclusive span.
export function monthGrid(month, entries) {
 const first = Date.parse(month+'-01');
 const origin = first - new Date(first).getUTCDay()*day;
 const weeks = [];
 for (let week = origin; week === origin || dateKey(week).startsWith(month); week += 7*day) {
  const dates = Array.from({length:7},(_,i)=>dateKey(week+i*day));
  const segments = [], ends = [];
  for (const item of entries) {
   if (item.start > dates[6] || item.end < dates[0]) continue;
   const start = Math.max(0,(Date.parse(item.start)-week)/day);
   const end = Math.min(6,(Date.parse(item.end)-week)/day);
   let lane = ends.findIndex(last => last < start);
   if (lane < 0) lane = ends.length;
   ends[lane] = end;
   segments.push({item,start,end,lane});
  }
  weeks.push({dates,segments});
 }
 return weeks;
}

export function mountCalendar({root,left,pid,store,dialog,modal,esc,attempt,onError}) {
 let today = localDay(), month = today.slice(0,7), entries = [], timer;
 const field = name => modal.querySelector('[name="'+name+'"]');
 const find = id => entries.find(row=>row.id===id);
 const overlaps = date => entries.filter(row=>row.start<=date && row.end>=date);
 const dateForNew = () => today.startsWith(month) ? today : month+'-01';

 function edit(date, row, kind = row?.kind || 'event') {
  const sameDay = row ? [] : overlaps(date);
  const title = row ? '항목 수정' : date.replaceAll('-','. ')+' 등록';
  const related = sameDay.length ? '<div class="cal-related">'+sameDay.map(item=>
   `<button type="button" data-edit="${esc(item.id)}">${kinds[item.kind]} · ${esc(item.name)}</button>`).join('')+'</div>' : '';
  dialog(title, related+`
   <div class="cal-form">
    <label>유형<select name="kind">${Object.entries(kinds).map(([id,text])=>
     `<option value="${id}" ${kind===id?'selected':''}>${text}</option>`).join('')}</select></label>
    <label>제목<input name="name" required maxlength="80" placeholder="제목을 입력해 주세요" value="${esc(row?.name||'')}"></label>
    <label><span id="cal-start-label">시작일</span><input name="start" type="date" required min="1000-01-01" max="9999-12-31" value="${date}"></label>
    <label id="cal-end-label">종료일<input name="end" type="date" required max="9999-12-31" value="${row?.end||date}"></label>
    <label>메모<textarea name="memo" maxlength="20000" rows="3">${esc(row?.memo||'')}</textarea></label>
   </div>`, '저장', async form=>{
   const kind=form.get('kind'), start=form.get('start');
   const current=row && find(row.id);
   const data={kind,start,end:kind==='event'?form.get('end'):start,
    name:form.get('name').trim(),memo:form.get('memo'),done:kind==='todo' && !!current?.done};
   if(!data.name)throw Error('제목을 입력해 주세요.');
   if(!validEntry(data))throw Error('시작일과 종료일을 확인해 주세요.');
   if(row && !current)throw Error('이미 삭제된 항목이에요.');
   if(row && ['name','memo','kind','start','end'].some(key=>current[key]!==row[key]))
    throw Error('다른 멤버가 수정했어요. 항목을 다시 열어 변경 내용을 확인해 주세요.');
   if(row?.kind==='todo' && kind==='todo')delete data.done;
   await store.saveNode(pid,row?.id||crypto.randomUUID(),data,!row);
   if(root.isConnected){month=start.slice(0,7);render()}
  },row?'<button type="button" class="danger" id="cal-delete">삭제</button>':'');
  let previousStart=date;
  const syncDates=()=>{
   const event=field('kind').value==='event';
   modal.querySelector('#cal-start-label').textContent=event?'시작일':'날짜';
   modal.querySelector('#cal-end-label').hidden=!event;
   field('end').disabled=!event;
   field('end').min=field('start').value;
   if(field('end').value===previousStart || field('end').value<field('start').value)field('end').value=field('start').value;
   previousStart=field('start').value;
  };
  field('kind').onchange=field('start').onchange=syncDates;
  syncDates();
  modal.querySelectorAll('[data-edit]').forEach(button=>button.onclick=()=>{
   const current=find(button.dataset.edit);
   if(current)edit(current.start,current);
  });
  if(row)modal.querySelector('#cal-delete').onclick=()=>attempt(async()=>{
   if(!confirm('이 항목을 삭제할까요?'))return;
   await store.deleteNode(pid,row.id);
   modal.close();
  });
 }

 function weekHtml({dates,segments}) {
  const days=dates.map((date,i)=>`
   <button class="cal-day ${date.startsWith(month)?'':'outside'}" style="grid-column:${i+1}" data-date="${date}"
    aria-label="${date} 일정 등록" ${date===today?'aria-current="date"':''}><span>${Number(date.slice(-2))}</span></button>`).join('');
  const bars=segments.map(({item,start,end,lane})=>`
   <button class="cal-bar ${item.kind} ${item.done?'complete':''} ${item.start<dates[0]?'continues':''} ${item.end>dates[6]?'more-days':''}"
    data-edit="${esc(item.id)}" style="grid-column:${start+1}/${end+2};grid-row:${lane+2}"
    title="${range(item)} · ${esc(item.name)}">${item.kind==='dday'?'◆ ':item.kind==='todo'?(item.done?'✓ ':'□ '):''}${esc(item.name)}</button>`).join('');
  const tracks=segments.reduce((count,segment)=>Math.max(count,segment.lane+1),0);
  return '<div class="cal-week" style="grid-template-rows:32px '+(tracks?'repeat('+tracks+',24px) ':'')+'minmax(8px,1fr)">'+days+bars+'</div>';
 }

 function list(rows,empty) {
  return rows.map(row=>{
   const id=esc(row.id), todo=row.kind==='todo';
   return `<div class="cal-item ${row.kind} ${row.done?'complete':''}">
    ${todo?`<input type="checkbox" data-done="${id}" aria-label="${esc(row.name)} 완료" ${row.done?'checked':''}>`:''}
    <button data-edit="${id}">${row.kind==='dday'?`<b>${countdown(row.start,today)}</b>`:''}
     <span>${esc(row.name)}</span><small>${row.start.startsWith(today.slice(0,4))?range(row):row.start+(row.start===row.end?'':' – '+row.end)}</small>
    </button></div>`;
  }).join('')||`<p class="cal-empty">${empty}</p>`;
 }
 function render() {
  const monthRows=entries.filter(row=>row.start.slice(0,7)<=month && row.end.slice(0,7)>=month);
  const dday=list(entries.filter(row=>row.kind==='dday').sort((a,b)=>
   Number(a.start<today)-Number(b.start<today) || (a.start<today?b.start.localeCompare(a.start):a.start.localeCompare(b.start))),
   '등록된 D-Day가 없어요.');
  const tasks=entries.filter(row=>row.kind==='todo').sort((a,b)=>Number(a.done)-Number(b.done));
  left.innerHTML=dday;
  root.innerHTML=`
   <section class="cal-main">
    <div class="cal-head">
     <h2 aria-live="polite">${month.slice(0,4)}년 ${Number(month.slice(5))}월</h2>
     <button data-shift="-1" aria-label="이전 달">‹</button><button data-shift="0">오늘</button><button data-shift="1" aria-label="다음 달">›</button>
    </div>
    <div class="cal-grid">
     <div class="cal-weekdays">${[...'일월화수목금토'].map(d=>'<span>'+d+'</span>').join('')}</div>
     ${monthGrid(month,entries).map(weekHtml).join('')}
    </div>
   </section>
   <aside class="cal-lists">
    <section class="cal-narrow-dday"><h3>D-Day</h3>${dday}</section>
    <section><h3>할 일 <small>${tasks.filter(row=>row.done).length}/${tasks.length}</small><button data-add="todo" aria-label="할 일 추가">＋</button></h3>
     ${list(tasks,'할 일을 추가해 보세요.')}</section>
    <section><h3>${Number(month.slice(5))}월 일정<button data-add="event" aria-label="일정 추가">＋</button></h3>
     ${list(monthRows.filter(row=>row.kind!=='todo'),'이번 달에 등록된 일정이 없어요.')}</section>
   </aside>`;
 }
 function click(event) {
  const button=event.target.closest('button');
  if(!button)return;
  const data=button.dataset;
  if(data.shift!==undefined){
   const offset=Number(data.shift);
   const target=offset?new Date(Date.UTC(+month.slice(0,4),+month.slice(5)-1+offset,1)):new Date();
   if(target.getUTCFullYear()<1000||target.getUTCFullYear()>9999)return;
   month=(offset?dateKey(target):localDay()).slice(0,7);
   render();
  }else if(data.date)edit(data.date);
  else if(data.add)edit(dateForNew(),null,data.add);
  else if(data.edit){const row=find(data.edit);if(row)edit(row.start,row)}
 }
 root.onclick=left.onclick=click;
 root.onchange=event=>{
  const input=event.target, row=find(input.dataset.done);
  if(!row)return;
  input.disabled=true;
  attempt(async()=>{
   try{await store.saveNode(pid,row.id,{done:input.checked},false)}
   catch(error){render();throw error}
  });
 };
 function refreshDay(){
  const now=new Date();
  today=localDay(now);
  render();
  timer=setTimeout(refreshDay,new Date(now.getFullYear(),now.getMonth(),now.getDate()+1)-now+100);
 }
 refreshDay();
 const stop=store.watchNodes(pid,rows=>{
  entries=rows.filter(validEntry).sort((a,b)=>a.start.localeCompare(b.start)||b.end.localeCompare(a.end)||a.id.localeCompare(b.id));
  render();
 },onError);
 return ()=>{clearTimeout(timer);stop();if(modal.querySelector('.cal-form'))modal.close()};
}
