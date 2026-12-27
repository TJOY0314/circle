import { newId } from './compat.js';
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
 const valid = value => {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d\d-\d\d$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && dateKey(time) === value;
 };
 return !!item && Object.prototype.hasOwnProperty.call(kinds,item.kind) && typeof item.name === 'string' && !!item.name.trim()
  && valid(item.start) && (item.start === item.end || (valid(item.end) && item.start < item.end))
  && (item.kind === 'event' || item.start === item.end)
  && typeof item.done === 'boolean' && (item.kind === 'todo' || !item.done);
}

// Assign an event only to the weeks it touches, including adjacent-month days.
export function monthGrid(month, entries) {
 const first = Date.parse(month + '-01');
 const leading = new Date(first).getUTCDay();
 const origin = first - leading * day;
 const days = new Date(Date.UTC(Number(month.slice(0,4)), Number(month.slice(5)), 0)).getUTCDate();
 const weeks = Array.from({length:Math.ceil((leading + days) / 7)}, (_, i) => ({
  dates:Array.from({length:7}, (_, j) => dateKey(origin + (i * 7 + j) * day)),
  segments:[]
 }));
 const ends = weeks.map(() => []);
 const cursors = weeks.map(() => Array(7).fill(0));
 const lastDate = weeks[weeks.length-1].dates[6];
 for (const item of entries) {
  if (item.end < weeks[0].dates[0] || (lastDate[0] !== '+' && item.start > lastDate)) continue;
  const from = Math.max(0, (Date.parse(item.start) - origin) / day);
  const to = Math.min(weeks.length * 7 - 1, (Date.parse(item.end) - origin) / day);
  for (let w = Math.floor(from / 7); w * 7 <= to; w++) {
   const start = Math.max(0, from - w * 7);
   const end = Math.min(6, to - w * 7);
   // A lane already occupied on this weekday can't become free for that
   // same weekday later in the pass, even if the input wasn't sorted.
   let lane = cursors[w][start];
   while (lane < ends[w].length && ends[w][lane] >= start) lane++;
   cursors[w][start] = lane + 1;
   ends[w][lane] = end;
   weeks[w].segments.push({item, start, end, lane});
  }
 }
 return weeks;
}

export function shiftPeriod(month, offset, annual=false) {
 const index=Number(month.slice(0,4))*12+Number(month.slice(5))-1+offset*(annual?12:1);
 return index<12000||index>=120000 ? month : Math.floor(index/12)+'-'+pad(index%12+1);
}

export function yearSummary(year, entries) {
 const months = Array.from({length:12}, (_, i) => {
  const month = year + '-' + pad(i+1);
  const days = new Date(Date.UTC(Number(year), i+1, 0)).getUTCDate();
  return {month, marks:Array(days).fill(''), total:0, weekday:new Date(month+'-01').getUTCDay()};
 });
 const start = year+'-01-01', end = year+'-12-31';
 for (const row of entries) {
  if (row.done || row.end < start || row.start > end) continue;
  const from = row.start < start ? 0 : Number(row.start.slice(5,7))-1;
  const to = row.end > end ? 11 : Number(row.end.slice(5,7))-1;
  for (let i = from; i <= to; i++) {
   const summary = months[i], {month, marks} = summary;
   summary.total++;
   const first = row.start.startsWith(month) ? Number(row.start.slice(-2)) : 1;
   const last = row.end.startsWith(month) ? Number(row.end.slice(-2)) : marks.length;
   for (let d = first-1; d < last; d++) {
    if (!marks[d] || row.kind === 'dday') marks[d] = row.kind;
   }
  }
 }
 return months;
}

const recentPeriods=new Map();
export function mountCalendar({root,left,pid,store,dialog,modal,esc,attempt,onError,device,fromDevice}) {
 let today = localDay(), month = today.slice(0,7), entries = [], timer, annual=false;
 const previous=recentPeriods.get(pid);
 if(!fromDevice && previous?.day===today)({month,annual}=previous);
 const field = name => modal.querySelector('[name="'+name+'"]');
 const byId = new Map();
 const find = id => byId.get(id);
 const overlaps = date => entries.filter(row=>row.start<=date && row.end>=date);
 const dateForNew = () => today.startsWith(annual?month.slice(0,4):month) ? today : month+'-01';
 function move(target,yearView=false){
  month=target;annual=yearView;
  recentPeriods.set(pid,{month,annual,day:today});
  render();root.scrollTop=0;
 }
 function jump(){
  dialog('연월 이동',`<div class="cal-form"><label>연도<input name="year" type="number" inputmode="numeric" min="1000" max="9999" required value="${month.slice(0,4)}"></label>
   <label>월<select name="month">${Array.from({length:12},(_,i)=>`<option value="${pad(i+1)}" ${i+1===Number(month.slice(5))?'selected':''}>${i+1}월</option>`).join('')}</select></label></div>`,
   '이동',async form=>move(Number(form.get('year'))+'-'+form.get('month')));
  field('year').select();
 }
 function overview(rows){
  return '<div class="cal-year">'+yearSummary(month.slice(0,4),rows).map(({month:key,marks,total,weekday})=>`
   <button class="cal-mini" data-month="${key}" aria-label="${key} 월간 보기, 일정 및 할 일 ${total}건" aria-pressed="${key===month}">
    <span class="cal-mini-title">${Number(key.slice(5))}월 <small>${total?total+'건':''}</small></span>
    <span class="cal-mini-grid">${[...'일월화수목금토'].map(d=>'<b>'+d+'</b>').join('')}
    ${marks.map((mark,i)=>`<span class="${mark} ${today===key+'-'+pad(i+1)?'current':''}" ${i===0?'style="grid-column:'+(weekday+1)+'"':''}>${i+1}</span>`).join('')}</span>
   </button>`).join('')+'</div>';
 }

 function edit(date, row, kind = row?.kind || 'event') {
  const sameDay = row ? [] : overlaps(date);
  const title = row ? '항목 수정' : date.replace(/-/g,'. ')+' 등록';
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
   await store.saveNode(pid,row?.id||newId(),data,!row);
   if(root.isConnected)move(start.slice(0,7));
   if(device && kind==='dday' && row?.kind!=='dday' && start>=today){
    setTimeout(()=>{if(root.isConnected&&!modal.open)attempt(()=>device.offerAlerts(pid))},0);
   }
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
  const days=dates.map((date,i)=>date<'1000-01-01'||date[0]==='+'?'<span aria-hidden="true"></span>':`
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
 let dday='', tasks=[];
 function refreshLists() {
  const dates=entries.filter(row=>row.kind==='dday').sort((a,b)=>
   Number(a.start<today)-Number(b.start<today) || (a.start<today?b.start.localeCompare(a.start):a.start.localeCompare(b.start)));
  dday=list(dates,'등록된 D-Day가 없어요.');
  tasks=entries.filter(row=>row.kind==='todo').sort((a,b)=>Number(a.done)-Number(b.done));
  left.innerHTML=dday;
 }
 function render() {
  const period=annual?month.slice(0,4):month;
  const monthRows=entries.filter(row=>row.start.slice(0,period.length)<=period && row.end.slice(0,period.length)>=period);

  root.innerHTML=`
   <section class="cal-main">
    <div class="cal-head">
     <h2 aria-live="polite"><button data-jump title="연월 이동">${month.slice(0,4)}년${annual?'':' '+Number(month.slice(5))+'월'} ▾</button></h2>
     <div class="cal-modes"><button data-mode="month" aria-pressed="${!annual}">월간</button><button data-mode="year" aria-pressed="${annual}">연간</button></div>
     <button data-shift="-1" aria-label="${annual?'이전 해':'이전 달'}">‹</button><button data-shift="0">오늘</button><button data-shift="1" aria-label="${annual?'다음 해':'다음 달'}">›</button>
    </div>
    ${device?'<button class="cal-device" data-device>D-Day 알림 · 홈 화면 위젯 설정</button>':''}
    ${annual?overview(monthRows):`<div class="cal-grid">
     <div class="cal-weekdays">${[...'일월화수목금토'].map(d=>'<span>'+d+'</span>').join('')}</div>
     ${monthGrid(month,entries).map(weekHtml).join('')}
    </div>`}
   </section>
   <aside class="cal-lists">
    <section class="cal-narrow-dday"><h3>D-Day</h3>${dday}</section>
    <section><h3>할 일 <small>${tasks.filter(row=>row.done).length}/${tasks.length}</small><button data-add="todo" aria-label="할 일 추가">＋</button></h3>
     ${list(tasks,'할 일을 추가해 보세요.')}</section>
    <section><h3>${annual?period+'년':Number(month.slice(5))+'월'} 일정<button data-add="event" aria-label="일정 추가">＋</button></h3>
     ${list(monthRows.filter(row=>row.kind!=='todo'),'등록된 일정이 없어요.')}</section>
   </aside>`;
 }
 function click(event) {
  const button=event.target.closest('button');
  if(!button)return;
  const data=button.dataset;
  if(data.mode)move(month,data.mode==='year');
  else if(data.month)move(data.month);
  else if(data.jump!==undefined)jump();
  else if(data.device!==undefined)attempt(()=>device.settings(pid));
  else if(data.shift!==undefined){
   const offset=Number(data.shift);
   move(offset?shiftPeriod(month,offset,annual):localDay().slice(0,7),annual && offset!==0);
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
  refreshLists();
  render();
  timer=setTimeout(refreshDay,new Date(now.getFullYear(),now.getMonth(),now.getDate()+1)-now+100);
 }
 refreshDay();
 const stop=store.watchNodes(pid,rows=>{
  byId.clear();
  entries=rows.filter(validEntry).sort((a,b)=>a.start.localeCompare(b.start)||b.end.localeCompare(a.end)||a.id.localeCompare(b.id));
  for(const row of entries)byId.set(row.id,row);
  refreshLists();
  render();
 },onError);
 return ()=>{clearTimeout(timer);stop();if(modal.querySelector('.cal-form,.cal-settings'))modal.close()};
}
