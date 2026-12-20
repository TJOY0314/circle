import { mountCalendar } from './calendar.js';
import { POLICY_VERSION, policiesReady, policyText } from './policies.js';
import { slotState, PRODUCTS } from './plans.js';
import { friendlyError, DEVELOPER_EMAIL } from './messages.js';
import { createStore } from './store.js';
import { normalizeProfile, createPresenceSession } from './profile.js';
import { safeColor, toRGB, fromRGB, textColor } from './color.js';
const $=s=>document.querySelector(s), app=$('#app'), modal=$('#modal');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let calendarDevice;
let store,user,projects=[],project,nodes=[],unsubscribe=()=>{},unprojects=()=>{},selected=null,filter='',camera={x:0,y:0,z:1},toastTimer,editorDraft=null;
let releaseConfig={version:'1.2.0'},pendingConsent=false,restoring=false,accountDeletionBusy=false;
let notices=[],readItems=new Set(),unnotices=()=>{},unreads=()=>{},noticeSession=null,noticeFailure='',adminFolder='notices',adminItems={feedback:[],accountInquiries:[]},toolbarOpen=true;
let subscription=null,unplan=()=>{},uncredits=()=>{},creditBalance=0,checkingReward=false,planTimer=null;
let developerMode=false,unfeedback=()=>{},uninquiries=()=>{},authGeneration=0;
let profile=normalizeProfile(null),unprofile=()=>{},presence=null,participants=[],presenceState='connecting',nativeForeground=true,editorSaving=false;
const native=()=>!!window.CircleNative?.isNative;
const compact=()=>window.matchMedia('(max-width: 880px)').matches;
let searchMode='all',activeTags=new Set(),tagColors=new Map(),tagHue=Math.random()*360,nodeLayers=new Map(),layerSequence=0,toolbarRotation=0;
let sidebarOpen;try{const saved=localStorage.getItem('circle-sidebar-open');sidebarOpen=saved===null?!compact():saved==='true'}catch{sidebarOpen=!compact()}
const colors=['#f3f6ed','#e4edd9','#e4edf1','#f4e8d8','#eee7f2','#f5e3e1'];
function raiseToast(){const el=$('#toast');if(!el.classList.contains('show'))return;if(typeof el.showPopover==='function'){if(el.matches(':popover-open'))el.hidePopover();el.showPopover()}}
new MutationObserver(raiseToast).observe(modal,{attributes:true,attributeFilter:['open']});
function toast(s){const el=$('#toast');el.textContent=s;el.classList.add('show');raiseToast();clearTimeout(toastTimer);toastTimer=setTimeout(()=>{el.classList.remove('show');if(typeof el.hidePopover==='function'&&el.matches(':popover-open'))el.hidePopover()},3300)}
async function attempt(fn){try{return await fn()}catch(e){toast(friendlyError(e));console.error(e)}}
function dialog(title,body,action,onSave,extraActions=''){modal.oncancel=null;modal.onclose=null;modal.setAttribute('aria-label',title);modal.innerHTML=`<form><h2>${esc(title)}</h2>${body}<div class="modal-actions">${extraActions}${action==='닫기'?'':'<button type="button" id="cancel">취소</button>'}<button class="primary">${esc(action)}</button></div></form>`;if($('#cancel'))$('#cancel').onclick=()=>modal.close();modal.querySelector('form').onsubmit=async e=>{e.preventDefault();const b=e.submitter||modal.querySelector('button.primary');b.disabled=true;try{await onSave(new FormData(e.target));modal.close()}catch(err){toast(friendlyError(err))}finally{b.disabled=false}};modal.showModal()}
function logo(){return '<div class="logo"><img class="brand-icon" src="circleIcon.png" alt="" width="32" height="32">circle<span style="color:#9aaa90">.</span><small class="app-version">v'+esc(releaseConfig.version||'1.2.0')+'</small></div>'}
function login(){
 calendarDevice?.stop();calendarDevice=null;
 window.CircleNative?.resetCalendar?.('').catch(console.error);
 modal.close();stopNotices();stopPlan();user=null;developerMode=false;unfeedback();uninquiries();unsubscribe();unprojects();unprofile();stopProjectPresence();project=null;app.innerHTML=`<main class="login"><section class="intro">${logo()}<div class="eyebrow" style="margin-top:90px">CONCEPT MANAGEMENT</div><h1 style="margin-top:22px">생각을 잇다,<br>circle.</h1><p>개념어를 등록하고 태그로 분류할 수 있어요.<br>프로젝트를 공유하면 함께 편집할 수 있어요.</p><div class="orbit"><div class="orb a">개념어</div><div class="orb b">태그</div><div class="orb c">메모</div></div><div class="eyebrow">PROJECT MANAGEMENT</div></section><section class="login-form"><div class="mobile-login-brand">${logo()}</div><div class="eyebrow">CIRCLE LOGIN</div><h2>계정으로 로그인</h2><p class="muted">로그인하면 프로젝트를 만들어 보세요.</p><form id="authform"><label for="email">이메일</label><input id="email" type="text" inputmode="email" placeholder="이메일 주소 입력..." required autocomplete="username" autocapitalize="none" spellcheck="false"><label for="password">비밀번호</label><div class="password-field"><input id="password" type="password" placeholder="6자 이상 입력해 주세요" minlength="6" required autocomplete="current-password"><button type="button" id="togglepassword" aria-controls="password" aria-pressed="false" aria-label="비밀번호 표시">표시</button></div><button id="login-submit" type="submit" class="primary" ${store.cloud?'':'disabled'}>로그인 →</button></form><button id="signup" class="quiet" ${store.cloud?'':'disabled'}>계정 생성하기</button><button type="button" id="account-help" class="quiet">계정이 기억나지 않으신가요?</button><div class="divider">또는</div><button type="button" id="googlelogin" class="google-login" ${store.cloud?'':'disabled'}><span aria-hidden="true" class="google-g">G</span> Google 계정으로 로그인</button><button id="demo">체험 모드 ↗</button>${store.cloud?'':'<div class="notice">현재 체험 모드로 이용할 수 있어요. 더 많은 기능은 로그인 후 사용할 수 있습니다.</div>'}</section></main>`;if($('#login-issue'))$('#login-issue').disabled=true;$('#account-help').onclick=accountInquiry;bindPlanControl();$('#togglepassword').onclick=()=>{const field=$('#password'),button=$('#togglepassword');const show=field.type==='password';field.type=show?'text':'password';button.textContent=show?'숨기기':'표시';button.setAttribute('aria-pressed',String(show));button.setAttribute('aria-label',show?'비밀번호 숨기기':'비밀번호 표시')};$('#googlelogin').onclick=async()=>{const button=$('#googlelogin');button.disabled=true;try{await store.loginGoogle()}catch(error){toast(friendlyError(error));}finally{button.disabled=false}};$('#authform').onsubmit=e=>{e.preventDefault();submitLogin()};$('#signup').onclick=()=>{if(!$('#authform').reportValidity())return;const email=$('#email').value,password=$('#password').value;requestConsent(async()=>{pendingConsent=true;try{await store.signup(email,password)}catch(error){pendingConsent=false;throw error}},false,true)};$('#demo').onclick=async()=>{authGeneration++;unfeedback();uninquiries();unsubscribe();unprojects();store=await createStore(true);user={uid:'demo',email:'체험 사용자'};start()}}
async function submitLogin(){
 const button=$('#login-submit');button.disabled=true;
 try{await store.login($('#email').value,$('#password').value)}catch(error){toast(friendlyError(error))}finally{button.disabled=false}
}
async function handleAuth(nextUser){
 const generation=++authGeneration;modal.close();user=nextUser;
 calendarDevice?.stop();calendarDevice=null;
 if(user)window.CircleNative?.resetCalendar?.(user.uid).catch(console.error);stopNotices();unfeedback();uninquiries();if(developerMode)app.innerHTML='<p style="padding:24px">계정을 확인하는 중입니다.</p>';developerMode=false;
 if(!user){login();return}
 if(navigator.onLine===false){start();return}
 let allowed=false;
 try{allowed=await store.isDeveloper()}catch(error){console.error(error)}
 if(generation!==authGeneration)return;
 if(allowed){developerMode=true;openDeveloper();return}
 let consentNeeded=false;try{consentNeeded=store.needsConsent&&await store.needsConsent()}catch(error){toast(friendlyError(error));await store.logout();return}
 if(consentNeeded){if(generation!==authGeneration)return;if(pendingConsent){try{await store.acceptConsent();pendingConsent=false}catch(error){pendingConsent=false;toast(friendlyError(error));await store.logout();return}}else{return requestConsent(async()=>{await store.acceptConsent();handleAuth(nextUser)},true)}}
 if(user.email?.toLowerCase()===DEVELOPER_EMAIL){await store.logout();toast('개발자 접근 권한이 없습니다. 계정 설정을 확인해 주세요.');return}
 start();
}
function sendIssue(){
 if(!store?.cloud||!user)return toast('로그인 후 이슈를 전송할 수 있습니다. 체험 모드에서는 전송되지 않습니다.');
 dialog('이슈 전송','<p>불편한 점이나 개선 의견을 알려주세요. 보낸 내용은 개발자에게 전달됩니다.</p><label for="issue-message">내용</label><textarea id="issue-message" name="message" rows="7" maxlength="4000" required placeholder="어떤 화면에서 무슨 문제가 발생했나요?"></textarea>','전송',async form=>{
  await store.sendFeedback(form.get('message'),{...profile,platform:native()?'android':'web',projectName:project?.name||''});toast('이슈를 전송했습니다!');
 });
}
function openDeveloper(){
 startPlan();unsubscribe();unprojects();unprofile();stopProjectPresence();project=null;unfeedback();uninquiries();adminItems={feedback:[],accountInquiries:[]};adminFolder='notices';
 app.innerHTML=`<main class="developer-screen"><header class="topbar"><div>${logo()}<p class="developer-label">개발자 모드</p></div><div class="topbar-actions">${planControl()}<button id="send-issue" class="icon-button issue-button" aria-label="이슈 전송">!</button><button id="developer-delete-account" class="danger">계정 삭제</button><button id="developer-logout">로그아웃</button></div></header><section class="feedback-content"><button id="edit-release">▰ 표시 버전 수정</button><button id="deletion-requests">▰ 계정 삭제 요청</button><button id="credit-alerts">▰ 크레딧 초과 수령 기록</button><nav class="admin-folders" aria-label="▰ 개발자 메뉴"><button id="folder-notices">▰ 공지사항</button><button id="folder-feedback">▰ 이슈</button><button id="folder-accountInquiries">▰ 문의사항</button></nav><section id="pane-notices"><button id="compose-notice" class="primary">전체 공지 작성</button><h1>공지사항</h1><div id="admin-notice-list"></div></section><section id="pane-feedback" hidden><h1>이슈</h1><p id="feedback-status" role="status"></p><div id="feedback-list"></div></section><section id="pane-accountInquiries" hidden><h1>문의사항</h1><div id="inquiry-list"></div></section></section></main>`;
 for(const kind of ['notices','feedback','accountInquiries'])$('#folder-'+kind).onclick=()=>{adminFolder=kind;renderAdmin()};
 $('#edit-release').onclick=editRelease;$('#developer-delete-account').onclick=()=>attempt(confirmAccountDeletion);$('#credit-alerts').onclick=()=>attempt(showCreditAlerts);$('#deletion-requests').onclick=()=>attempt(showAccountDeletionRequests);$('#compose-notice').onclick=composeNotice;$('#send-issue').onclick=sendIssue;$('#developer-logout').onclick=()=>attempt(()=>store.logout());bindPlanControl();
 uninquiries=store.watchAccountInquiries?.(items=>{adminItems.accountInquiries=items;renderAdmin()},error=>{adminItems.accountInquiries=[];if($('#inquiry-list'))$('#inquiry-list').textContent=friendlyError(error)})||(()=>{});
 unfeedback=store.watchFeedback(items=>{adminItems.feedback=items;renderAdmin()},error=>{adminItems.feedback=[];if($('#feedback-list'))$('#feedback-list').innerHTML='';if($('#feedback-status'))$('#feedback-status').textContent=friendlyError(error)});renderAdmin();
}
function messageDate(item){return (item.publishedAt||item.createdAt)?.toDate?.().toLocaleString('ko-KR')||'전송 중'}
function messageTitle(kind,item){return kind==='notices'?item.title:kind==='feedback'?(item.nickname||'사용자')+' · 이슈':item.email}
function messageBody(kind,item){return kind==='notices'?item.body:item.message}
function messageCards(kind,items,admin=false){return items.length?items.map(item=>'<article class="feedback-card"><button type="button" class="message-open" data-kind="'+kind+'" data-message="'+esc(item.id)+'"><span class="read-label">'+(readItems.has(kind+'_'+item.id)?'읽음':'안 읽음')+'</span><h3>'+esc(messageTitle(kind,item))+'</h3><time>'+esc(messageDate(item))+'</time><p class="feedback-message message-preview">'+esc(messageBody(kind,item))+'</p><span class="message-more">전체 보기 →</span></button>'+(admin?'<button type="button" class="danger" data-delete-kind="'+kind+'" data-delete-message="'+esc(item.id)+'">삭제</button>':'')+'</article>').join(''):'등록된 내용이 없습니다.'}
function bindMessageCards(){
 document.querySelectorAll('[data-message]').forEach(button=>button.onclick=()=>{const kind=button.dataset.kind;const item=(kind==='notices'?notices:adminItems[kind]).find(i=>i.id===button.dataset.message);if(item)openMessage(kind,item)});
 document.querySelectorAll('[data-delete-message]').forEach(button=>button.onclick=()=>{const kind=button.dataset.deleteKind,id=button.dataset.deleteMessage;dialog('삭제 확인','<p>이 내용을 삭제할까요? 삭제 후에는 복구할 수 없습니다.</p>','삭제',async()=>{await store.deleteMessage(kind,id);toast('삭제했습니다.')})});
}
function renderAdmin(){if(!developerMode||!$('#admin-notice-list'))return;for(const kind of ['notices','feedback','accountInquiries']){$('#pane-'+kind).hidden=kind!==adminFolder;$('#folder-'+kind).setAttribute('aria-pressed',String(kind===adminFolder))}$('#admin-notice-list').innerHTML=noticeFailure?esc(noticeFailure):messageCards('notices',notices,true);$('#feedback-list').innerHTML=messageCards('feedback',adminItems.feedback,true);$('#inquiry-list').innerHTML=messageCards('accountInquiries',adminItems.accountInquiries,true);bindMessageCards()}
function stopNotices(){unnotices();unreads();unnotices=unreads=()=>{};noticeSession=null;notices=[];readItems=new Set();noticeFailure=''}
function startNotices(){
 const key=(user?.uid||'guest')+':'+!!store.cloud;if(noticeSession===key)return;stopNotices();noticeSession=key;
 if(!user){try{readItems=new Set(JSON.parse(localStorage.getItem('circle-notice-reads-guest'))||[])}catch{}}
 if(user&&store.watchReads)unreads=store.watchReads(user.uid,ids=>{if(noticeSession!==key)return;readItems=new Set(ids);refreshNoticeViews()},error=>toast(friendlyError(error)));
 if(store.watchNotices)unnotices=store.watchNotices(items=>{if(noticeSession!==key)return;notices=items;noticeFailure='';refreshNoticeViews()},error=>{if(noticeSession!==key)return;noticeFailure=friendlyError(error);notices=[];refreshNoticeViews()});
}
function refreshNoticeViews(){const unread=notices.some(item=>!readItems.has('notices_'+item.id));$('#notices-button')?.classList.toggle('has-unread',unread);$('#notices-button')?.setAttribute('aria-label',unread?'공지사항 · 읽지 않은 새 공지 있음':'공지사항');if(modal.open&&$('#notice-list')){$('#notice-list').innerHTML=noticeFailure?esc(noticeFailure):messageCards('notices',notices);bindMessageCards()}renderAdmin()}
async function recordRead(kind,id){const key=kind+'_'+id,session=noticeSession;if(readItems.has(key))return;try{if(user&&store.markRead)await store.markRead(kind,id);if(noticeSession!==session)return;readItems.add(key);if(!user)localStorage.setItem('circle-notice-reads-guest',JSON.stringify([...readItems]));refreshNoticeViews()}catch(error){toast(friendlyError(error))}}
function openMessage(kind,item){dialog(messageTitle(kind,item),'<time>'+esc(messageDate(item))+'</time><p class="feedback-message">'+esc(messageBody(kind,item))+'</p>','닫기',async()=>{},'<button type="button" id="message-back">목록으로</button>');$('#message-back').onclick=()=>{modal.close();if(!developerMode)showNotices()};recordRead(kind,item.id)}
function noticeControl(){return '<button type="button" id="notices-button" class="icon-button" aria-label="공지사항" title="공지사항"><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 9h5l11-5v16L9 15H4zM8 15l2 6H6l-2-6M20 9h2v6h-2"/></svg></button>'}
function planControl(){return '<div class="plan-control"><button type="button" id="plan-button" class="credit-text" aria-label="크레딧 및 슬롯"><span id="credit-balance">'+creditBalance.toLocaleString('ko-KR')+' 크레딧</span></button></div>'+noticeControl()}
function refreshPlan(){if($('#credit-balance'))$('#credit-balance').textContent=creditBalance.toLocaleString('ko-KR')+' 크레딧';if($('#shop-credit-balance'))$('#shop-credit-balance').textContent=creditBalance.toLocaleString('ko-KR')+' 크레딧';if($('#plan-button'))$('#plan-button').disabled=!user}
function bindPlanControl(){if($('#plan-button'))$('#plan-button').onclick=showPlan;if($('#notices-button'))$('#notices-button').onclick=showNotices;refreshPlan();startRelease();startNotices();refreshNoticeViews()}
function stopPlan(){uncredits();uncredits=()=>{};creditBalance=0;unplan();unplan=()=>{};clearTimeout(planTimer);subscription=null}
function startPlan(){stopPlan();if(user&&store.watchCredits)uncredits=store.watchCredits(user.uid,value=>{creditBalance=value||0;refreshPlan();checkPendingRewards()},error=>toast(friendlyError(error)));if(!user||!store.watchSlots)return;unplan=store.watchSlots(user.uid,value=>{subscription=value;refreshPlan();if(modal.open&&$('#slot-status'))$('#slot-status').textContent=slotSummary()},error=>toast(friendlyError(error)))}
function slotSummary(){const state=slotState(subscription);return '소유 프로젝트 '+projects.filter(p=>p.owner===user?.uid).length+' / '+state.projects+'개, \n소유 프로젝트마다 개념어 최대 '+state.concepts+'개'}
function showPlan(){
 if(!user)return;
 dialog('크레딧 및 슬롯','<section class="slot-status-card"><span class="slot-status-label">현재 이용 한도 : </span><p id="slot-status">'+esc(slotSummary())+'</p></section><div class="credit-summary"><i class="credit-coin" aria-hidden="true"></i><strong id="shop-credit-balance">'+creditBalance.toLocaleString('ko-KR')+' 크레딧</strong></div><p>슬롯을 개방하면 한도가 늘어납니다.</p><div class="slot-products">'+PRODUCTS.map(p=>'<button type="button" data-product="'+p.id+'" '+(!store.cloud||navigator.onLine===false?'disabled':'')+'><span class="product-shape shape-'+p.id+'" aria-hidden="true"></span><strong>'+p.name+'</strong><span>'+(p.projects?'프로젝트 1개 추가':'')+(p.projects&&p.concepts?' + ':'')+(p.concepts?'개념어 50개 추가':'')+'</span><b>'+p.price.toLocaleString('ko-KR')+' 크레딧</b></button>').join('')+'</div><button type="button" id="reward-ad" class="primary" '+(!native()||!store.cloud||navigator.onLine===false?'disabled':'')+'>광고 1회 시청 · 500 크레딧 받기</button><p>'+(native()?'광고를 끝까지 시청하고 보상 확인이 완료되면 지급됩니다.':'광고 시청은 안드로이드 앱에서 이용해 주세요.')+'</p>'+(native()?'<button type="button" id="ad-privacy" class="quiet">광고 개인정보 설정</button>':'')+'<p>오프라인에서는 해당 기능을 이용할 수 없습니다.</p>','닫기',async()=>{});
 document.querySelectorAll('[data-product]').forEach(button=>{const requestId=crypto.randomUUID();button.onclick=async()=>{button.disabled=true;try{await store.redeemCredits(button.dataset.product,requestId);dialog('한도 확장 완료','<p>크레딧으로 한도를 추가했습니다.</p>','닫기',async()=>{})}catch(error){toast(friendlyError(error))}finally{button.disabled=false}}});
 if($('#reward-ad'))$('#reward-ad').onclick=async()=>{const button=$('#reward-ad');button.disabled=true;try{const result=await store.watchRewardAd();if(!result.earned){toast('광고 시청을 완료하지 않아 크레딧이 지급되지 않았습니다.');return}toast('광고 보상을 확인하고 있습니다.');for(let i=0;i<20;i++){if(await checkPendingRewards())return;await new Promise(resolve=>setTimeout(resolve,1500))}toast('보상 확인이 지연되고 있습니다. 확인 후 계정에 자동 반영됩니다.')}catch(error){toast(friendlyError(error))}finally{button.disabled=false}};
 if($('#ad-privacy'))$('#ad-privacy').onclick=()=>attempt(()=>window.CircleNative.ads.privacyOptions());
}
async function checkPendingRewards(){if(checkingReward||!user||!store.pendingRewards||navigator.onLine===false)return false;const uid=user.uid;checkingReward=true;try{for(const sessionId of store.pendingRewards()){const status=await store.rewardStatus(sessionId);if(user?.uid!==uid)return false;if(status.granted){store.ackReward(sessionId);dialog('500 크레딧 지급 완료!','<p>광고 시청 보상으로 500 크레딧을 받았습니다!</p>','닫기',async()=>{});return true}}return false}catch{return false}finally{checkingReward=false}}
let unrelease=()=>{},releaseStore=null;
function startRelease(){if(releaseStore===store)return;unrelease();releaseStore=store;if(store.watchRelease)unrelease=store.watchRelease(value=>{releaseConfig={version:value?.version||'1.2.0'};document.querySelectorAll('.app-version').forEach(el=>el.textContent='v'+releaseConfig.version)},error=>console.error('Version settings:',error))}
function editRelease(){dialog('▰ 표시 버전 수정','<label for="release-version">전체 사용자에게 표시할 버전</label><input id="release-version" name="version" required maxlength="40" value="'+esc(releaseConfig.version)+'"><p>저장하면 사용자 화면의 버전 표시에 반영돼요.</p>','저장',async f=>{await store.saveRelease(f.get('version').trim());toast('표시 버전을 저장했어요.')})}

function requestConsent(onAccepted,signedIn=false,signup=false){
 let complete=false,busy=false;modal.onclose=null;modal.oncancel=null;
 modal.setAttribute('aria-label','가입 동의');
 const body=['terms','privacy'].map((kind,i)=>'<div class="consent-row"><label><input type="checkbox" id="consent-'+kind+'" required> [필수] '+(i?'개인정보 수집 및 이용에 동의':'이용약관에 동의')+'</label><button type="button" id="details-'+kind+'">자세히 보기</button></div><div id="policy-'+kind+'" class="policy-full" hidden>'+esc(policyText(kind))+'</div>').join('');
 modal.innerHTML='<form id="consent-form"><h2>계정 생성 동의</h2>'+body+'<label class="consent-age"><input type="checkbox" id="consent-age14" name="age14" required> [필수] 만 12세 이상입니다.</label><div class="modal-actions"><button type="button" id="consent-close">닫기</button><button type="submit" id="consent-submit" class="primary" disabled>'+(signup?'계정 생성하기':'동의하고 계속')+'</button></div></form>';
 const checks=['terms','privacy','age14'].map(k=>$('#consent-'+k)),submit=$('#consent-submit'),close=$('#consent-close');
 const ready=()=>checks.every(el=>el.checked),update=()=>{submit.disabled=busy||!ready()};checks.forEach(el=>el.onchange=update);close.onclick=()=>modal.close();
 modal.oncancel=e=>{if(busy)e.preventDefault()};modal.onclose=()=>{modal.onclose=null;if(signedIn&&!complete)attempt(()=>store.logout())};
 $('#consent-form').onsubmit=async event=>{event.preventDefault();if(busy||!ready())return;busy=true;complete=true;update();close.disabled=true;checks.forEach(el=>el.disabled=true);try{await onAccepted();if($('#consent-form'))modal.close()}catch(error){complete=false;toast(friendlyError(error))}finally{busy=false;close.disabled=false;checks.forEach(el=>el.disabled=false);update()}};
 for(const kind of ['terms','privacy'])$('#details-'+kind).onclick=()=>{const pane=$('#policy-'+kind);pane.hidden=!pane.hidden;$('#details-'+kind).setAttribute('aria-expanded',String(!pane.hidden))};update();modal.showModal();
}
function accountInquiry(){
 if(!store.cloud)return toast('계정 문의는 로그인 후 이용할 수 있습니다.');
 dialog('계정 찾기 문의','<p>계정을 찾는 데 도움이 될 정보를 보내 주세요. 비밀번호는 적지 마세요.</p><label for="recovery-email">답변받을 이메일</label><input type="email" id="recovery-email" name="email" maxlength="254" required autocomplete="email"><label for="recovery-message">문의 내용</label><textarea id="recovery-message" name="message" rows="6" maxlength="4000" required></textarea>','개발자에게 보내기',async form=>{await store.sendAccountInquiry(form.get('email'),form.get('message'));toast('계정 문의가 개발자에게 전달되었습니다.')});
}
async function showNotices(){
 dialog('공지사항','<div id="notice-list" role="status"></div>','닫기',async()=>{});startNotices();
 if(!store.watchNotices&&!store.getNotices){$('#notice-list').textContent='체험 모드에서는 공지사항을 조회할 수 없습니다.';return}
 if(!store.watchNotices){try{notices=await store.getNotices()}catch(error){noticeFailure=friendlyError(error)}}refreshNoticeViews();
}
function composeNotice(){dialog('전체 공지 작성','<label for="notice-title">제목</label><input id="notice-title" name="title" maxlength="100" required><label for="notice-body">내용</label><textarea id="notice-body" name="body" rows="8" maxlength="10000" required></textarea><p>전송하면 모든 사용자가 볼 수 있습니다.</p>','전체 공지 전송',async form=>{await store.publishNotice(form.get('title'),form.get('body'));toast('공지사항을 게시했습니다.')})}
function recentVisits(){try{return JSON.parse(localStorage.getItem('circle-visits-'+user?.uid))||{}}catch{return {}}}
function orderedProjects(){const visits=recentVisits();return [...projects].sort((a,b)=>(Number(visits[b.id])||0)-(Number(visits[a.id])||0))}
function recordVisit(id){try{const visits=recentVisits();visits[id]=Date.now();localStorage.setItem('circle-visits-'+user.uid,JSON.stringify(visits))}catch{}}
function setToolbar(open){if(toolbarOpen!==open)toolbarRotation+=180;toolbarOpen=open;if($('#toolbar-handle'))$('#toolbar-handle').style.setProperty('--handle-rotation',toolbarRotation+'deg');$('#toolbar-container')?.classList.toggle('toolbar-collapsed',!open);const bar=$('#workspace-toolbar');if(bar)bar.inert=!open;$('#toolbar-handle')?.setAttribute('aria-expanded',String(open));$('#toolbar-handle')?.setAttribute('aria-label',open?'상단 메뉴 접기':'상단 메뉴 펼치기')}
function bindToolbar(){const handle=$('#toolbar-handle');if(!handle)return;setToolbar(toolbarOpen);let gesture=null,suppressClick=false;handle.onclick=()=>{if(suppressClick){suppressClick=false;return}setToolbar(!toolbarOpen)};handle.addEventListener('pointerdown',event=>{gesture={id:event.pointerId,x:event.clientX,y:event.clientY};suppressClick=false;handle.setPointerCapture(event.pointerId)});handle.addEventListener('pointerup',event=>{if(!gesture||event.pointerId!==gesture.id)return;const dy=event.clientY-gesture.y,dx=event.clientX-gesture.x;if(Math.abs(dy)>24&&Math.abs(dy)>Math.abs(dx)){setToolbar(dy>0);suppressClick=true}gesture=null});handle.addEventListener('pointercancel',()=>{gesture=null})}
function bindSidebarGestures(){
 if(!native())return;const shell=$('.shell');if(!shell?.addEventListener)return;let gesture=null;
 shell.addEventListener('pointerdown',event=>{if(event.pointerType==='mouse'||event.isPrimary===false)return;const close=sidebarOpen&&$('#sidebar')?.contains(event.target);if(!close&&event.clientX>24)return;if(event.target.closest('input,textarea,button,a'))return;gesture={id:event.pointerId,x:event.clientX,y:event.clientY,close};shell.setPointerCapture(event.pointerId)},true);
 shell.addEventListener('pointerup',event=>{if(!gesture||gesture.id!==event.pointerId)return;const dx=event.clientX-gesture.x,dy=event.clientY-gesture.y;if(Math.abs(dy)<Math.abs(dx)*0.6&&Math.abs(dx)>64){if(gesture.close&&dx<0)setSidebar(false);else if(!gesture.close&&dx>0)setSidebar(true)}gesture=null});
 shell.addEventListener('pointercancel',()=>{gesture=null});
}
function avatar(person,extra=''){
 const p=normalizeProfile(person);
 return `<span class="avatar ${extra}" style="background:${p.color};color:${textColor(p.color)}" aria-hidden="true">${esc(Array.from(p.nickname)[0])}</span>`;
}
function setSidebar(open,focus=false){
 open=native()||compact()?open:true;sidebarOpen=open;try{localStorage.setItem('circle-sidebar-open',String(open))}catch{}
 $('.shell')?.classList.toggle('sidebar-expanded',open);
 const sidebar=$('#sidebar');if(sidebar)sidebar.inert=!open;
 $('#sidebar-toggle')?.setAttribute('aria-expanded',String(open));
 $('#sidebar-toggle')?.setAttribute('aria-label',open?'사이드바 접기':'사이드바 펼치기');if(focus)(open?$('#sidebar-close'):$('#sidebar-toggle'))?.focus();
}
function stopProjectPresence(){presence?.stop();presence=null;participants=[];presenceState='connecting'}
function leaveProject(){if(!closeEditor())return;unsubscribe();stopProjectPresence();project=null;if(compact())sidebarOpen=false;renderProjects()}
function refreshPeople(){
 if($('#profile-name'))$('#profile-name').textContent=profile.nickname;
 if($('#profile-avatar'))$('#profile-avatar').innerHTML=avatar(profile);
 if(!$('#participants'))return;
 const others=participants.filter(p=>p.uid!==user?.uid);
 const people=[{...profile,uid:user?.uid},...others];
 $('#participants').innerHTML=people.map(p=>`<div class="participant">${avatar(p)}<span>${esc(p.nickname)}${p.uid===user?.uid?'<small>나</small>':''}</span><i class="online-dot ${presenceState==='live'?'':'pending'}" aria-label="${presenceState==='live'?'접속 중...':'연결 확인 중...'}"></i></div>`).join('');
 $('#participant-count').textContent=presenceState==='live'?String(people.length):'—';
 $('#presence-status').textContent=presenceState==='live'?'지금 이 프로젝트를 보고 있어요':presenceState==='error'?'참여자 정보를 연결하지 못했습니다.':navigator.onLine===false?'오프라인 · 다시 연결하는 중...':'참여자 연결 중...';
}
function updatePresenceActivity(){presence?.setActive(nativeForeground&&!document.hidden&&navigator.onLine!==false)}
function startProjectPresence(){
 stopProjectPresence();if(!project||project.offline)return;
 presence=createPresenceSession({store,projectId:project.id,uid:user.uid,profile:()=>profile,
  onChange:state=>{participants=state.participants;presenceState=state.state;refreshPeople()},
  onError:error=>{console.error(error);toast('참여자 연결을 확인해 주세요.')} });
 updatePresenceActivity();refreshPeople();
}
async function confirmAccountDeletion(){
 if(!store.cloud||!user)return;if(navigator.onLine===false)return toast('계정 삭제는 인터넷 연결 후 진행해 주세요.');const expected=store.getDeletionNickname?await store.getDeletionNickname():profile.nickname;
 modal.onclose=null;modal.oncancel=null;modal.setAttribute('aria-label','계정 삭제 요청 확인');
 modal.innerHTML='<form id="account-delete-form"><h2>계정 삭제를 요청할까요?</h2><p>요청은 개발자에게 전달되며, 실제 계정 삭제까지 약 1주일이 걸릴 수 있습니다. 접수 즉시 계정이 삭제되는 것은 아닙니다.</p><p>개발자가 실제 삭제를 처리하면 계정과 소유 프로젝트는 복구할 수 없습니다. 요청 접수 단계에서는 계정과 데이터가 유지됩니다.</p><p>현재 닉네임 <strong>'+esc(expected)+'</strong>을 아래에 정확히 입력해 주세요.</p><label for="delete-account-nickname">닉네임 확인</label><input id="delete-account-nickname" name="nickname" autocomplete="off" spellcheck="false" required><p id="account-delete-status" role="status"></p><div class="modal-actions"><button type="button" id="account-delete-cancel">취소</button><button type="submit" class="danger" id="confirm-delete-account" disabled>▰ 계정 삭제 요청</button></div></form>';
 const input=$('#delete-account-nickname'),button=$('#confirm-delete-account'),cancel=$('#account-delete-cancel');let busy=false;
 const update=()=>{button.disabled=busy||input.value!==expected};input.oninput=update;update();cancel.onclick=()=>modal.close();modal.oncancel=event=>{if(busy)event.preventDefault()};
 $('#account-delete-form').onsubmit=async event=>{event.preventDefault();if(busy||input.value!==expected)return;busy=true;accountDeletionBusy=true;update();input.disabled=true;cancel.disabled=true;$('#account-delete-status').textContent='삭제 요청을 보내고 있습니다…';
 try{const result=await store.requestAccountDeletion(input.value);if(!result.requested)throw Error('요청 접수를 확인하지 못했습니다. 다시 시도해 주세요.');await store.logout();accountDeletionBusy=false;login();dialog('삭제 요청이 접수되었습니다','<p>개발자가 요청을 확인한 뒤 처리합니다. 실제 계정 삭제까지 약 1주일이 걸릴 수 있습니다.</p>','닫기',async()=>{})}catch(error){$('#account-delete-status').textContent=friendlyError(error);busy=false;accountDeletionBusy=false;input.disabled=false;cancel.disabled=false;update()}};
 modal.showModal();input.focus();
}
function editProfile(){
 dialog('내 프로필 설정',`<div class="profile-preview" id="profile-preview">${avatar(profile)}</div><label for="nickname">닉네임</label><input name="nickname" id="nickname" value="${esc(profile.nickname)}" maxlength="30" required autocomplete="nickname"><label for="profilecolor">프로필 원 색상</label><input type="color" name="color" id="profilecolor" value="${profile.color}"><p>이 이름과 색상이 프로젝트 참여자 목록에 표시됩니다.</p>`,'저장하기',async form=>{
  const nickname=form.get('nickname').trim();if(!nickname)throw Error('닉네임을 입력하세요.');
  const updated=normalizeProfile({nickname,color:form.get('color')});await store.saveProfile(user.uid,updated);profile=updated;refreshPeople();presence?.refresh();toast('프로필을 저장했습니다.');
 });
 const preview=()=>{$('#profile-preview').innerHTML=avatar({nickname:$('#nickname').value,color:$('#profilecolor').value})};
 $('#nickname').oninput=preview;$('#profilecolor').oninput=preview;
}
function shell(content,map=false){
 app.innerHTML=`<div class="shell"><div class="sidebar-swipe-edge" aria-hidden="true"></div><button class="sidebar-backdrop" id="sidebar-backdrop" aria-label="사이드바 닫기" tabindex="-1"></button><aside class="sidebar" id="sidebar" aria-label="프로젝트 사이드바"><div class="sidebar-heading">${logo()}<button id="sidebar-close" class="quiet icon-button" aria-label="사이드바 접기">‹</button></div>${map?'<section class="members-section"><div class="side-label">현재 접속중 :  <span id="participant-count">—</span></div><p id="presence-status" class="presence-status">참여자 연결 중...</p><div id="participants"></div></section>':'<div class="workspace-intro">개념어와 일정을 관리해요.<br>초대 코드로 공동 편집할 수 있어요.</div>'}<button class="navitem" id="help">ⓘ 사용 가이드</button><div class="side-label">${map?(project?.projectType==='calendar'?'D-Day':'해시태그'):'워크스페이스'}</div><div id="tags">${map?'':'<p class="muted workspace-note">폴더를 선택하면 프로젝트를 열 수 있어요.</p>'}</div><div class="side-bottom"><button id="profile-settings" class="profile-button" aria-label="내 프로필 설정"><span id="profile-avatar">${avatar(profile)}</span><span><strong id="profile-name">${esc(profile.nickname)}</strong><small>프로필 설정</small></span><span aria-hidden="true">⚙</span></button><div class="account-actions"><button id="logout" class="quiet logout-button">로그아웃 ↗</button>${store.cloud?'<button id="delete-account" class="quiet danger">계정 삭제</button>':''}</div></div></aside><main class="workspace ${map?'map-workspace':'projects-workspace'}"><div class="toolbar-container" id="toolbar-container"><header class="topbar" id="workspace-toolbar"><div class="topbar-left"><button id="sidebar-toggle" class="icon-button" aria-controls="sidebar" aria-label="사이드바 펼치기" aria-expanded="false">☰</button><div class="breadcrumb"><small>워크스페이스</small><strong>${map?'<button id="project-title" class="project-title" '+(project.owner===user.uid?'':'disabled')+' title="프로젝트 이름 수정">'+esc(project.name)+'</button>':'프로젝트 폴더'}</strong></div></div><div class="topbar-actions">${planControl()}<button type="button" id="send-issue" class="icon-button issue-button" aria-label="이슈 전송" title="이슈 전송">!</button>${map?'<button id="home">프로젝트 폴더로 이동</button><button id="invite">팀 코드 공유</button>':'<button id="join">＋ 초대 코드로 참여</button>'}</div></header></div>${map&&native()?'<button type="button" id="toolbar-handle" aria-controls="workspace-toolbar" aria-expanded="true" aria-label="상단 메뉴 접기"><span aria-hidden="true"></span></button>':''}<div class="content-view">${content}</div></main></div>`;
 setSidebar(sidebarOpen);bindToolbar();bindSidebarGestures();refreshPeople();$('#send-issue').onclick=sendIssue;bindPlanControl();
 $('#sidebar-toggle').onclick=()=>setSidebar(!sidebarOpen,true);$('#sidebar-close').onclick=()=>setSidebar(false,true);$('#sidebar-backdrop').onclick=()=>setSidebar(false,true);
 $('#profile-settings').onclick=editProfile;if($('#delete-account'))$('#delete-account').onclick=()=>attempt(confirmAccountDeletion);
 if(map){$('#home').onclick=leaveProject;$('#project-title').onclick=()=>renameProject(project)};
 $('#help').onclick=()=>project?.projectType==='calendar'
  ? dialog('캘린더 사용 가이드','<p>연간 보기에서 월을 선택하거나 상단의 연월을 눌러 원하는 달로 이동해요.</p><p>날짜를 눌러 일정, D-Day, 할 일을 추가해요. 여러 날에 걸친 일정은 종료일을 지정해요.</p><p>달력의 색상 막대나 목록에서 항목을 눌러 수정하거나 삭제할 수 있어요. 온라인 프로젝트에 초대된 멤버도 함께 편집할 수 있어요.</p>','닫기',async()=>{})
  : dialog('circle 사용 가이드','<p>개념 추가 버튼으로 개념어를 등록해 주세요. 원을 누르면 메모·태그·색상·크기를 편집할 수 있어요.<br><br>한 손가락으로 이동하고, 두 손가락을 벌리거나 모아 확대·축소하세요.<br>검색 범위를 선택하고 쉼표로 여러 검색어를 구분해 주세요. 태그는 # 없이 검색할 수 있어요.<br>좌측 태그를 누르면 연결선을 켜거나 끌 수 있어요.<br><br>☰ 버튼으로 사이드바를 펼치면 접속중인 참여자와 프로필 설정을 볼 수 있습니다.</p>','닫기',async()=>{});
 $('#logout').onclick=()=>attempt(async()=>{if(!closeEditor())return;unsubscribe();unprojects();unprofile();stopProjectPresence();if(store.cloud)await store.logout();else{store=await createStore();login()}});
 if(map)$('#invite').onclick=()=>share(project);else $('#join').onclick=join;
}
function start(){
 calendarDevice?.stop();
 calendarDevice=window.CircleNative?.calendarDevice?.({uid:user.uid,store,dialog,modal,toast,open:pid=>{
  const target=projects.find(item=>item.id===pid);
  if(!target||modal.open||!closeEditor())return;
  openProject(target,true);
 }});
 startPlan();developerMode=false;unfeedback();uninquiries();unprofile();stopProjectPresence();profile=normalizeProfile(null,user);unprofile=store.watchProfile(user.uid,value=>{profile=normalizeProfile(value,user);refreshPeople();presence?.refresh()},error=>{console.error(error);toast('프로필 정보를 불러오지 못했습니다. 다시 시도해 주세요.')});projects=[];unprojects();unprojects=store.watchProjects(user.uid,p=>{projects=p.filter(item=>!item.deleting||item.owner===user.uid);calendarDevice?.update(projects);if(project){const current=p.find(item=>item.id===project.id);if(!current||current.deleting){dirty=false;editorSaving=false;closeEditor();unsubscribe();stopProjectPresence();project=null;toast('프로젝트가 삭제되어 폴더로 돌아갑니다.')}else{project=current;if($('#project-title'))$('#project-title').textContent=current.name;if($('.map-title h2'))$('.map-title h2').textContent=current.name}}if(!project)renderProjects()},e=>toast(friendlyError(e)));renderProjects()}
function projectIcon(type){
 const shape=type==='calendar'
  ? '<rect x="5" y="8" width="38" height="36" rx="6"/><path d="M5 18h38M15 4v8M33 4v8" stroke-linecap="round"/><path d="M13 25h4m5 0h4m5 0h4M13 34h4m5 0h4m5 0h4" stroke-width="4"/>'
  : '<circle cx="24" cy="24" r="20"/><circle cx="24" cy="24" r="11" fill="currentColor" stroke="none"/>';
 return '<svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" fill="#f6faf3" stroke="currentColor" stroke-width="3">'+shape+'</svg>';
}
function renderProjects(){shell(`<section class="projects"><div class="eyebrow">PROJECTS</div><div class="projects-header"><div><h1>프로젝트 목록</h1><p>편집할 프로젝트를 선택해 주세요.</p></div>${native()?'':'<button class="primary" id="newproject">＋ 새 프로젝트</button>'}</div><div class="cards">${orderedProjects().map(p=>`<article class="folder"><span class="project-mode ${p.offline?'offline':'online'}">${p.offline?'오프라인':'온라인'}</span><button type="button" class="folder-image" data-open="${esc(p.id)}" aria-label="${esc(p.name)} ${p.projectType==='calendar'?'캘린더':'개념어'} 프로젝트 열기">${projectIcon(p.projectType)}</button><button class="more" data-share="${esc(p.id)}" aria-label="${esc(p.name)} 초대 옵션">···</button><button class="open" data-open="${esc(p.id)}">${esc(p.name)}</button><span class="muted" style="font-size:11px">${p.projectType==='calendar'?'캘린더':'개념어'} · ${p.members?.length||1}명 참여</span></article>`).join('')}</div>${projects.length?'':'<div class="empty">등록된 프로젝트가 없어요. 새 프로젝트를 생성해 주세요.</div>'}</section>${native()?'<button type="button" class="primary project-add" id="newproject" aria-label="새 프로젝트 만들기" title="새 프로젝트 만들기"><span aria-hidden="true">+</span></button>':''}`);$('#newproject').onclick=()=>dialog('프로젝트 생성','<fieldset class="project-types"><legend>프로젝트 유형</legend><label><input type="radio" name="projectType" value="concept" checked> 개념어 관리</label><label><input type="radio" name="projectType" value="calendar"> 캘린더</label></fieldset><label for="pname">프로젝트 이름</label><input id="pname" name="name" maxlength="60" required placeholder="예: 업무 자료"><label class="offline-choice"><input type="checkbox" name="offline"> 오프라인 프로젝트로 만들기 (기기에 저장)</label>','프로젝트 만들기',async f=>{if(!f.get('name').trim())throw Error('프로젝트 이름을 입력하세요.');await store.createProject(f.get('name').trim(),user.uid,!!f.get('offline')||navigator.onLine===false,f.get('projectType'))});document.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>openProject(projects.find(p=>p.id===b.dataset.open)));document.querySelectorAll('[data-share]').forEach(b=>b.onclick=()=>projectOptions(projects.find(p=>p.id===b.dataset.share)))}
function join(){if(!store.cloud)return toast('팀 참여는 로그인하면 사용할 수 있어요.');dialog('프로젝트 참여','<p>공유받은 초대 코드를 입력하면 프로젝트를 함께 보고 편집할 수 있어요.</p><label for="code">팀 초대 코드</label><input name="code" id="code" required autocomplete="off">','프로젝트 참여',async f=>{await store.join(f.get('code').trim());toast('프로젝트에 참여했습니다.')})}
function renameProject(p){if(p.owner!==user.uid)return;if(!closeEditor())return;dialog('프로젝트 이름 수정','<label for="project-name">프로젝트 이름</label><input id="project-name" name="name" maxlength="60" required value="'+esc(p.name)+'">','저장',async form=>{const name=form.get('name').trim();if(!name)throw Error('프로젝트 이름을 입력해 주세요.');await store.renameProject(p.id,name,user.uid);toast('프로젝트 이름을 변경했습니다.')})}
function projectOptions(p){
 const owned=p.owner===user.uid;
 modal.setAttribute('aria-label','프로젝트 옵션');
 modal.innerHTML=`<h2>${esc(p.name)}</h2><p>${p.deleting?'삭제를 마치지 못했습니다. 다시 시도해 주세요.':owned?'프로젝트를 관리하세요.':'프로젝트 관리는 소유자만 할 수 있습니다.'}</p><div class="project-options"><button type="button" id="option-invite" ${p.offline||!owned||p.deleting||!store.cloud?'disabled':''}>팀 코드 생성</button><button type="button" id="option-rename" ${!owned||p.deleting?'disabled':''}>프로젝트 이름 수정</button><button type="button" id="option-delete" class="danger" ${!owned?'disabled':''}>프로젝트 삭제</button>${p.offline?'<button type="button" id="option-online" '+(navigator.onLine===false?'disabled':'')+'>온라인 프로젝트로 전환</button>':''}<button type="button" id="option-close" class="quiet">닫기</button></div>`;
 $('#option-close').onclick=()=>modal.close();if($('#option-online'))$('#option-online').onclick=()=>dialog('온라인 프로젝트로 전환','<p>이 기기에 저장된 내용을 계정의 온라인 프로젝트로 올립니다. 전환이 완료된 후에는 인터넷 연결이 있어야 열 수 있습니다. 전환에 실패하면 기기 원본은 유지됩니다.</p>','전환',async()=>{await store.convertOfflineProject(p.id);toast('온라인 프로젝트로 전환했습니다.')});
 $('#option-invite').onclick=()=>{if(!owned)return;modal.close();share(p)};
 $('#option-rename').onclick=()=>{if(!owned)return;modal.close();renameProject(p)};
 $('#option-delete').onclick=()=>{if(!owned)return;modal.close();dialog('프로젝트 삭제',`<p><strong>${esc(p.name)}</strong> 프로젝트와 그 안의 ${p.projectType==='calendar'?'일정·D-Day·할 일을':'개념·메모를'} 모두 삭제해요. 다른 참여자도 더 이상 접근할 수 없으며 되돌릴 수 없습니다.</p>`,'삭제',async()=>{await store.deleteProject(p.id,user.uid);toast('프로젝트를 삭제했습니다.')})};
 modal.showModal();
}
async function share(p){
 if(!store.cloud)return toast('체험 프로젝트는 공유되지 않아요. 로그인 후 이용해주세요.');
 if(p.owner!==user.uid)return toast('초대 코드는 프로젝트 소유자가 생성할 수 있어요.');
 dialog('프로젝트에 초대하기','<p>새 코드를 생성하면 기존 코드는 만료됩니다. 코드를 받은 로그인 사용자는 이 프로젝트를 편집할 수 있습니다.</p>','코드 생성',async()=>{
  const code=await store.invite(p);
  setTimeout(()=>dialog('팀 초대 코드',`<p>이 코드를 함께 작업할 사람에게 공유하세요.</p><input id="sharecode" readonly value="${esc(code)}" aria-label="초대 코드">`,'복사',async()=>{
   await (native()?window.CircleNative.copyText(code):navigator.clipboard.writeText(code));toast('초대 코드를 복사했습니다.');
  }),0);
 });
}
function openProject(p,fromDevice=false){if(!p.offline&&navigator.onLine===false)return toast('온라인 프로젝트는 오프라인에서 열 수 없습니다.');if(p.deleting)return projectOptions(p);recordVisit(p.id);stopProjectPresence();if(compact())sidebarOpen=false;project=p;selected=null;filter='';searchMode='all';activeTags.clear();tagColors.clear();nodeLayers.clear();layerSequence=0;nodes=[];camera={x:0,y:0,z:1};
 if(p.projectType==='calendar'){
  unsubscribe();
  shell('<div class="calendar-view"></div>',true);
  startProjectPresence();
  unsubscribe=mountCalendar({fromDevice,device:calendarDevice,root:$('.calendar-view'),left:$('#tags'),pid:p.id,store,dialog,modal,esc,attempt,onError:error=>toast(friendlyError(error))});
  return;
 }
 shell(`<div class="canvas" id="canvas"><div class="world" id="world"><svg class="edges" id="edges"></svg><div id="nodes"></div></div><div class="searchbox"><div class="search-inner"><select id="search-mode" aria-label="검색 범위"><option value="all">통합</option><option value="name">이름</option><option value="tag">태그</option></select><input id="search" aria-label="개념 또는 해시태그 검색" placeholder="검색어를 입력해 주세요..."><button id="clear" aria-label="검색 초기화">×</button></div><div class="search-help" id="searchhelp">여러 검색어는 쉼표로 구분해 주세요.</div></div><div class="map-title"><div class="eyebrow" style="margin-bottom:10px">PROJECT</div><h2>${esc(p.name)}</h2><p id="count"></p></div><div class="bottom-tools"><div><div class="hint">드래그하여 이동 · 스크롤하여 확대/축소</div><div class="toolgroup"><button id="minus" aria-label="축소">−</button><span class="zoom" id="zoom">100%</span><button id="plus" aria-label="확대">＋</button><span style="color:#ddd">│</span><button id="fit" aria-label="전체 보기">⛶</button></div></div><button class="primary concept-add" id="add" aria-label="개념어 만들기" title="개념어 만들기"><span aria-hidden="true">+</span></button></div></div>`,true);bindCanvas();startProjectPresence();let first=true;unsubscribe();unsubscribe=store.watchNodes(p.id,ns=>{nodes=ns;draw();if(first){fit(nodes);first=false}},e=>toast(friendlyError(e)));$('#add').onclick=()=>{if(!closeEditor())return;const rect=$('#canvas').getBoundingClientRect();edit({id:crypto.randomUUID(),name:'',memo:'',tags:[],color:colors[0],size:150,x:(rect.width/2-camera.x)/camera.z,y:(rect.height/2-camera.y)/camera.z},true)}}
function sceneNodes(){const list=nodes.map(n=>editorDraft?.id===n.id?{...n,...editorDraft.fields}:n);if(editorDraft?.isNew&&!list.some(n=>n.id===editorDraft.id))list.push({...editorDraft.origin,...editorDraft.fields});return list}
function dragNode(id){return nodes.find(n=>n.id===id)||(editorDraft?.isNew&&editorDraft.id===id?editorDraft.origin:null)}
function searchTerms(){return [...new Set(filter.toLocaleLowerCase().split(',').map(q=>q.trim()).filter(Boolean))]}
function normalizedTag(t){return t.replace(/^#/, '').toLocaleLowerCase()}
function tagMatches(t,q){return normalizedTag(t).includes(q.replace(/^#/,''))}
function matches(){const list=sceneNodes(),terms=searchTerms();return !terms.length?list:list.filter(n=>terms.some(q=>(searchMode!=='tag'&&!q.startsWith('#')&&n.name.toLocaleLowerCase().includes(q))||(searchMode!=='name'&&n.tags.some(t=>tagMatches(t,q)))))}
function tagColor(t){const key=normalizedTag(t);try{const saved=JSON.parse(localStorage.getItem('circle-tag-colors:'+user?.uid+':'+project?.id)||'{}');if(/^#[0-9a-f]{6}$/i.test(saved[key]))return saved[key]}catch{};if(!tagColors.has(key)){tagColors.set(key,'hsl('+Math.round((tagHue+tagColors.size*137.508)%360)+' 65% 38%)')}return tagColors.get(key)}
function visibleTagGroups(list){const groups=new Map(),terms=searchTerms();for(const n of list)for(const t of new Set(n.tags.map(normalizedTag))){if(activeTags.has(t)||(searchMode!=='name'&&terms.some(q=>tagMatches(t,q)))){if(!groups.has(t))groups.set(t,[]);groups.get(t).push(n)}}return groups}
function connectionLines(list){const pairs=new Map();for(const [tag,members] of visibleTagGroups(list)){for(let i=0;i<members.length;i++)for(let j=i+1;j<members.length;j++){let a=members[i],b=members[j];if(a.id>b.id)[a,b]=[b,a];const key=JSON.stringify([a.id,b.id]);if(!pairs.has(key))pairs.set(key,[]);pairs.get(key).push({a,b,tag})}}return [...pairs.values()].flatMap(group=>group.map(({a,b,tag},i)=>{const distance=Math.hypot(b.x-a.x,b.y-a.y)||1,offset=(i-(group.length-1)/2)*6,dx=-(b.y-a.y)/distance*offset,dy=(b.x-a.x)/distance*offset;return '<line class="edge-outline" x1="'+(a.x+dx)+'" y1="'+(a.y+dy)+'" x2="'+(b.x+dx)+'" y2="'+(b.y+dy)+'"/><line data-edge-tag="'+esc(tag)+'" x1="'+(a.x+dx)+'" y1="'+(a.y+dy)+'" x2="'+(b.x+dx)+'" y2="'+(b.y+dy)+'" style="stroke:'+tagColor(tag)+'"/>'})).join('')}
function touchNode(id){nodeLayers.set(id,++layerSequence);document.querySelectorAll('[data-node]').forEach(el=>{if(el.dataset.node===id)el.style.zIndex=String(layerSequence)})}
function displayedTags(n){const terms=searchTerms();return terms.length?(searchMode==='name'?[]:n.tags.filter(t=>terms.some(q=>tagMatches(t,q)))):n.tags.slice(0,2)}
function editTagColor(tag){dialog('연결선 색상','<label for="tag-line-color">#'+esc(tag)+' 연결선 색상</label><input id="tag-line-color" name="color" type="color" value="'+(/^#[0-9a-f]{6}$/i.test(tagColor(tag))?tagColor(tag):'#527d49')+'">','저장',async f=>{const color=f.get('color');if(!/^#[0-9a-f]{6}$/i.test(color))throw Error('색상을 선택해 주세요.');const key='circle-tag-colors:'+user?.uid+':'+project?.id;let saved={};try{saved=JSON.parse(localStorage.getItem(key)||'{}')}catch{};saved[normalizedTag(tag)]=color;localStorage.setItem(key,JSON.stringify(saved));draw()})}
function draw(){if(!$('#nodes'))return;const list=sceneNodes(),found=matches(),ids=new Set(found.map(n=>n.id));$('#nodes').innerHTML=list.map(n=>`<button class="node ${filter&&!ids.has(n.id)?'dim':''} ${selected===n.id?'selected':''}" data-node="${esc(n.id)}" aria-label="${esc(n.name)} 메모 편집" style="z-index:${nodeLayers.get(n.id)||0};left:${n.x-n.size/2}px;top:${n.y-n.size/2}px;width:${n.size}px;height:${n.size}px;--node-label-size:${Math.max(14,n.size*20/150)}px;--node-tag-size:${Math.max(11,n.size*12/150)}px;--node-gap:${n.size/22}px;background:${safeColor(n.color)};color:${textColor(n.color)}"><strong>${esc(n.name)}</strong><small>${displayedTags(n).map(t=>'#'+esc(t)).join('　')}</small></button>`).join('');$('#edges').innerHTML=connectionLines(list);$('#count').textContent=`${list.length}개의 개념`;const tags=[...new Set(list.flatMap(n=>n.tags))];$('#tags').innerHTML=tags.map(t=>`<div class="tag-entry"><button class="tag-row" data-tag="${esc(t)}" aria-pressed="${activeTags.has(normalizedTag(t))}"><span class="tag-dot" style="background:${tagColor(t)}"></span># ${esc(t)}<span class="tag-count">${list.filter(n=>n.tags.includes(t)).length}</span></button><button type="button" class="tag-color-edit" data-tag-color="${esc(t)}" aria-label="${esc(t)} 연결선 색상 수정" title="연결선 색상 수정" style="color:${tagColor(t)}">◉</button></div>`).join('')||'<div class="muted" style="font-size:11px;padding:12px">개념어에 태그를 등록해 주세요.</div>';document.querySelectorAll('[data-tag]').forEach(b=>b.onclick=()=>{const tag=normalizedTag(b.dataset.tag);if(activeTags.has(tag))activeTags.delete(tag);else activeTags.add(tag);draw()});document.querySelectorAll('[data-tag-color]').forEach(b=>b.onclick=()=>editTagColor(b.dataset.tagColor));transform()}
function transform(animate=false){$('#world')?.classList.toggle('animate',animate);if($('#world'))$('#world').style.transform=`translate(${camera.x}px,${camera.y}px) scale(${camera.z})`;if($('#zoom'))$('#zoom').textContent=Math.round(camera.z*100)+'%'}
function fit(list){if(!list.length)return;const el=$('#canvas');let left=Math.min(...list.map(n=>n.x-n.size/2)),right=Math.max(...list.map(n=>n.x+n.size/2)),top=Math.min(...list.map(n=>n.y-n.size/2)),bottom=Math.max(...list.map(n=>n.y+n.size/2));const width=el.clientWidth-($('#editor')?Math.min(350,el.clientWidth-5):0);camera.z=Math.max(.02,Math.min(1.3,(Math.max(100,width-100))/(right-left),Math.max(100,el.clientHeight-250)/(bottom-top)));camera.x=width/2-(left+right)/2*camera.z;camera.y=el.clientHeight/2+35-(top+bottom)/2*camera.z;transform(true)}
function search(){filter=$('#search').value.trim();draw();const found=matches();$('#searchhelp').textContent=filter?(found.length?`${found.length}개의 개념을 찾았어요!`:'일치하는 개념이 없어요'):'여러 검색어는 쉼표로 구분해 주세요.';if(found.length)fit(found)}
function zoom(f,x,y){const old=camera.z;camera.z=Math.max(.02,Math.min(3,old*f));camera.x=x-(x-camera.x)*camera.z/old;camera.y=y-(y-camera.y)*camera.z/old;transform()}
function bindCanvas(){
 const c=$('#canvas'),pointers=new Map();let drag=null,pinch=null;
 const point=e=>({x:e.clientX,y:e.clientY});
 function startPinch(){
  const [a,b]=[...pointers.values()],r=c.getBoundingClientRect();
  const x=(a.x+b.x)/2-r.left,y=(a.y+b.y)/2-r.top;
  pinch={distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),z:camera.z,worldX:(x-camera.x)/camera.z,worldY:(y-camera.y)/camera.z};
 }
 function persistDrag(){
  if(!drag?.id||!drag.moved)return;
  const n=dragNode(drag.id);
  if(n&&(!editorDraft?.isNew||editorDraft.id!==n.id))attempt(()=>store.moveNode(project.id,n.id,n.x,n.y));
 }
 c.onpointerdown=e=>{
  if(e.button!==0||e.target.closest('.searchbox,.bottom-tools'))return;
  e.preventDefault();window.getSelection()?.removeAllRanges();pointers.set(e.pointerId,point(e));c.setPointerCapture(e.pointerId);
  if(pointers.size>=2){persistDrag();drag=null;startPinch();return}
  const b=e.target.closest('[data-node]'),n=b?dragNode(b.dataset.node):null;if(n)touchNode(n.id);
  drag={id:n?.id,sx:e.clientX,sy:e.clientY,cx:camera.x,cy:camera.y,nx:n?.x,ny:n?.y,moved:false};
 };
 c.onpointermove=e=>{
  if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,point(e));
  if(pinch&&pointers.size>=2){
   const [a,b]=[...pointers.values()],r=c.getBoundingClientRect();
   camera.z=Math.max(.02,Math.min(3,pinch.z*Math.hypot(a.x-b.x,a.y-b.y)/pinch.distance));
   camera.x=(a.x+b.x)/2-r.left-pinch.worldX*camera.z;camera.y=(a.y+b.y)/2-r.top-pinch.worldY*camera.z;transform();return;
  }
  if(!drag)return;const dx=e.clientX-drag.sx,dy=e.clientY-drag.sy;
  if(Math.hypot(dx,dy)>4)drag.moved=true;if(!drag.moved)return;
  if(drag.id){const n=dragNode(drag.id);if(!n)return;n.x=drag.nx+dx/camera.z;n.y=drag.ny+dy/camera.z;draw()}
  else{camera.x=drag.cx+dx;camera.y=drag.cy+dy;transform()}
 };
 function endPointer(e,cancelled=false){
  if(!pointers.has(e.pointerId))return;pointers.delete(e.pointerId);
  if(pinch){
   if(pointers.size>=2)startPinch();
   else{pinch=null;const remaining=[...pointers.values()][0];drag=remaining?{sx:remaining.x,sy:remaining.y,cx:camera.x,cy:camera.y,moved:true}:null}
  }else if(drag){
   const d=drag;persistDrag();drag=null;
   if(!cancelled&&!d.moved){
    if(d.id){const n=dragNode(d.id);if(n&&editorDraft?.id!==d.id&&closeEditor())edit(n)}
    else if($('#editor'))closeEditor();
   }
  }
  if(c.hasPointerCapture(e.pointerId))c.releasePointerCapture(e.pointerId);
 }
 c.onpointerup=e=>endPointer(e);c.onpointercancel=e=>endPointer(e,true);c.onlostpointercapture=e=>endPointer(e,true);
 c.onkeydown=e=>{const b=e.target.closest('[data-node]');if(b&&(e.key==='Enter'||e.key===' ')){e.preventDefault();if(editorDraft?.id!==b.dataset.node&&closeEditor())edit(dragNode(b.dataset.node))}};
 c.addEventListener('wheel',e=>{e.preventDefault();const r=c.getBoundingClientRect();zoom(Math.exp(-e.deltaY*.0015),e.clientX-r.left,e.clientY-r.top)},{passive:false});
 $('#plus').onclick=()=>zoom(1.2,c.clientWidth/2,c.clientHeight/2);$('#minus').onclick=()=>zoom(1/1.2,c.clientWidth/2,c.clientHeight/2);$('#fit').onclick=()=>fit(matches());
 $('#search-mode').onchange=()=>{searchMode=$('#search-mode').value;search()};
 let timer;$('#search').oninput=()=>{clearTimeout(timer);timer=setTimeout(search,180)};$('#clear').onclick=()=>{clearTimeout(timer);$('#search').value='';search()};
}

let dirty=false;
function closeEditor(){if(editorSaving)return false;if(dirty&&!confirm('저장하지 않은 변경 사항을 닫을까요?'))return false;$('#editor')?.remove();$('.content-view')?.classList.remove('editing');dirty=false;selected=null;editorDraft=null;draw();return true}
function edit(n,isNew=false){touchNode(n.id);selected=n.id;editorDraft={id:n.id,isNew,origin:{...n},fields:{name:n.name,memo:n.memo,tags:[...n.tags],color:safeColor(n.color),size:n.size}};draw();if(compact())setSidebar(false);const panel=document.createElement(compact()?'dialog':'aside');panel.className='editor';panel.id='editor';panel.setAttribute('aria-label',isNew?'개념어 만들기':'개념 편집');panel.innerHTML=`<div class="editor-head"><h2>${isNew?'개념어 만들기':'개념 편집'}</h2><button class="quiet" id="closeeditor" aria-label="편집 닫기">×</button></div><div class="preview-circle" id="preview" style="background:${safeColor(n.color)};color:${textColor(n.color)}">${esc(n.name||'새 개념어')}</div><form id="editform"><label for="nname">개념 이름</label><input id="nname" name="name" maxlength="80" required value="${esc(n.name)}" placeholder="개념어 이름을 입력해 주세요."><label for="memo">내용</label><textarea id="memo" name="memo" rows="7" maxlength="20000" placeholder="개념어에 대한 설명을 입력해 주세요.">${esc(n.memo)}</textarea><label for="ntags">해시태그</label><input id="ntags" name="tags" value="${esc(n.tags.map(t=>'#'+t).join(' '))}" placeholder="#아이디어 #학습"><p class="muted" style="font-size:10px">공백 또는 쉼표로 태그를 구분하세요.</p><label>원의 색상</label><div class="swatches">${colors.map((c,i)=>`<button type="button" aria-label="색상 ${i+1}" class="swatch ${c===n.color?'chosen':''}" data-color="${c}" style="background:${c}"></button>`).join('')}</div><div class="color-panel"><label for="customcolor">직접 선택 · RGB</label><div class="color-picker-row"><input type="color" id="customcolor" aria-label="색상 패널 열기" value="${safeColor(n.color)}"><output id="colorhex">${safeColor(n.color).toUpperCase()}</output></div><div class="rgb-fields">${toRGB(n.color).map((value,i)=>`<label for="rgb${i}">${['R','G','B'][i]}<input type="number" id="rgb${i}" data-channel="${i}" min="0" max="255" step="1" required value="${value}" inputmode="numeric"></label>`).join('')}</div></div><label for="size">원의 크기 <span id="sizeval" class="muted">${n.size}px</span></label><input type="range" min="90" max="250" step="1" name="size" id="size" value="${n.size}"><div class="editor-actions"><button type="button" class="quiet danger" id="delete" ${isNew?'disabled':''}>삭제</button><button class="primary">저장하기</button></div></form>`;$('.content-view').append(panel);$('.content-view').classList.add('editing');if(panel.tagName==='DIALOG'){panel.showModal();panel.oncancel=e=>{e.preventDefault();closeEditor()};panel.addEventListener('click',e=>{if(e.target===panel){const r=panel.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeEditor()}})}let color=safeColor(n.color);const updateDraft=()=>{if(!editorDraft||editorDraft.id!==n.id)return;editorDraft.fields={name:$('#nname').value,memo:$('#memo').value,tags:[...new Set($('#ntags').value.split(/[\s,#]+/).filter(Boolean))].slice(0,20),color,size:Number($('#size').value)};const preview=$('#preview');preview.textContent=$('#nname').value||'새 개념어';preview.style.background=color;preview.style.color=textColor(color);preview.style.width=$('#size').value+'px';preview.style.height=$('#size').value+'px';preview.style.fontSize='16px';$('#sizeval').textContent=$('#size').value+'px';draw()};const applyColor=value=>{color=safeColor(value);dirty=true;$('#customcolor').value=color;$('#colorhex').textContent=color.toUpperCase();toRGB(color).forEach((value,i)=>{$('#rgb'+i).value=value});document.querySelectorAll('.swatch').forEach(b=>b.classList.toggle('chosen',b.dataset.color===color));$('#preview').style.background=color;$('#preview').style.color=textColor(color);updateDraft()};$('#customcolor').oninput=e=>applyColor(e.target.value);document.querySelectorAll('[data-channel]').forEach(input=>input.oninput=()=>{const fields=[0,1,2].map(i=>$('#rgb'+i));if(fields.every(f=>f.value!==''&&f.checkValidity()))applyColor(fromRGB(fields.map(f=>Number(f.value))))});$('#closeeditor').onclick=closeEditor;$('#editform').oninput=()=>{dirty=true;updateDraft()};updateDraft();document.querySelectorAll('[data-color]').forEach(b=>b.onclick=()=>{applyColor(b.dataset.color)});$('#editform').onsubmit=e=>{e.preventDefault();attempt(async()=>{if(!$('#nname').value.trim())throw Error('개념 이름을 입력하세요.');const data={name:$('#nname').value.trim(),memo:$('#memo').value,tags:[...new Set($('#ntags').value.split(/[\s,#]+/).filter(Boolean))].slice(0,20),color,size:Number($('#size').value)};const b=e.submitter||$('#editform button.primary');b.disabled=true;editorSaving=true;try{await store.saveNode(project.id,n.id,isNew?{...data,x:editorDraft.origin.x,y:editorDraft.origin.y}:data,isNew);dirty=false;editorSaving=false;closeEditor();toast('개념을 저장했습니다.')}finally{editorSaving=false;b.disabled=false}})};$('#delete').onclick=()=>{if(editorSaving)return;if(confirm('이 개념과 메모를 삭제할까요?'))attempt(async()=>{await store.deleteNode(project.id,n.id);dirty=false;closeEditor();toast('개념을 삭제했습니다.')})}}
function handleAppBack(){
 if(accountDeletionBusy)return true;
 if(modal.open){modal.close();return true}
 if($('#editor')){closeEditor();return true}
 if($('#search')?.value){$('#search').value='';search();return true}
 if(sidebarOpen&&compact()){setSidebar(false);return true}
 if(project){leaveProject();return true}
 return false;
}
window.addEventListener('circle:back',event=>{if(handleAppBack())event.preventDefault()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!modal.open){if($('#editor'))closeEditor();else if(sidebarOpen&&compact())setSidebar(false,true);else if($('#search')){$('#search').value='';search()}}});window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
document.addEventListener('visibilitychange',()=>{updatePresenceActivity();refreshPlan()});
window.addEventListener('online',()=>{updatePresenceActivity();presence?.refresh()});
window.addEventListener('offline',updatePresenceActivity);
window.addEventListener('circle:active',event=>{nativeForeground=event.detail.isActive;updatePresenceActivity()});
window.addEventListener('pagehide',()=>presence?.setActive(false));
window.addEventListener('pageshow',updatePresenceActivity);
function updateViewport(){
 const view=window.visualViewport;
 document.documentElement.style.setProperty('--viewport-height',Math.round(view?.height||window.innerHeight)+'px');
 document.documentElement.style.setProperty('--viewport-top',Math.round(view?.offsetTop||0)+'px');
}
window.addEventListener('resize',updateViewport);
window.matchMedia('(max-width: 880px)').addEventListener?.('change',event=>{
 if(!native()&&$('.shell'))setSidebar(!event.matches);
});window.visualViewport?.addEventListener('resize',updateViewport);window.visualViewport?.addEventListener('scroll',updateViewport);updateViewport();
try{store=await createStore();if(store.cloud)store.onAuth(handleAuth);else login()}catch(e){app.innerHTML='<p style="padding:40px">서비스에 연결하지 못했습니다. 인터넷 연결을 확인하고 새로고침해 주세요.</p>';toast(friendlyError(e))}


window.addEventListener('offline',()=>{if(project&&!project.offline){dirty=false;editorSaving=false;closeEditor();unsubscribe();stopProjectPresence();project=null;renderProjects();toast('연결이 끊겨 온라인 프로젝트를 닫았습니다. 오프라인 프로젝트만 열 수 있습니다.')}});
if(!native()&&'serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});

async function showCreditAlerts(){dialog('▰ 크레딧 초과 수령 기록','<p>1회 지급액이 500을 초과한 기록입니다. 500 이하의 반복 수령은 이 목록으로 탐지하지 못합니다.</p><div id="credit-alert-list">불러오는 중…</div>','닫기',async()=>{});try{const rows=await store.getCreditAlerts();if(!$('#credit-alert-list'))return;$('#credit-alert-list').innerHTML=rows.length?rows.map(r=>'<article><strong>'+esc(r.email||r.uid)+'</strong><p>계정 UID: '+esc(r.uid)+'</p><p>'+esc(r.amount)+' 크레딧 · '+esc(r.createdAt?.toDate?.().toLocaleString('ko-KR')||'')+'</p></article>').join(''):'500 크레딧을 초과한 수령 기록이 없습니다.'}catch(error){if($('#credit-alert-list'))$('#credit-alert-list').textContent=friendlyError(error)}}

async function showAccountDeletionRequests(){dialog('▰ 계정 삭제 요청','<p>접수된 요청입니다. 이 화면에서는 계정이 자동 삭제되지 않습니다. 계정 UID로 대상을 확인한 뒤 개인정보와 계정을 직접 처리해 주세요.</p><div id="deletion-request-list">불러오는 중…</div>','닫기',async()=>{});try{const rows=await store.getAccountDeletionRequests();if(!$('#deletion-request-list'))return;$('#deletion-request-list').innerHTML=rows.length?rows.map(r=>'<article><strong>'+esc(r.email||r.uid)+'</strong><p>UID: '+esc(r.uid)+'</p><p>닉네임: '+esc(r.nickname)+'</p><p>접수: '+esc(r.requestedAt?.toDate?.().toLocaleString('ko-KR')||'')+'</p></article>').join(''):'접수된 계정 삭제 요청이 없습니다.'}catch(error){if($('#deletion-request-list'))$('#deletion-request-list').textContent=friendlyError(error)}}
