const sections={border:'테두리',effect:'이펙트',icon:'아이콘',theme:'앱 테마'};
export const catalog=[
 ['border','mint','유리 민트'],['border','coral','살구 산호'],['border','violet','블루베리'],
 ['effect','pulse','잔물결'],['effect','orbit','별의 궤도'],['effect','spark','반딧불'],
 ['icon','leaf','새싹'],['icon','moon','초승달'],['icon','gem','크리스털'],
 ['theme','lagoon','푸른 석호'],['theme','peach','복숭아 정원'],['theme','lilac','라일락 저녁']
].map(([kind,id,name])=>({kind,id,name,price:100}));
const paths={
 leaf:'M12 21V11C12 5 16 3 22 3C22 9 18 12 12 12M12 16C5 16 2 13 2 7C8 7 12 10 12 16',
 moon:'M20 15A9 9 0 0 1 9 3A9.5 9.5 0 1 0 20 15ZM17 3L18 6L21 7L18 8L17 11L16 8L13 7L16 6Z',
 gem:'M2 9L7 3H17L22 9L12 21ZM2 9H22M7 3L12 21L17 3'
};
export function lookHTML(look={},initial='C'){
 const path=paths[look.icon];
 return typeof path==='string'?'<svg viewBox="0 0 24 24" width="68%" height="68%" aria-hidden="true"><path d="'+path+'" stroke="currentColor" fill="none" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/></svg>':initial;
}
export function cleanWallet(data={}){
 const owned=catalog.filter(p=>Array.isArray(data.owned)&&data.owned.includes(p.id));
 const equipped={};
 for(const p of owned)if(data.equipped?.[p.kind]===p.id)equipped[p.kind]=p.id;
 return {owned:owned.map(p=>p.id),equipped,balance:Number.isSafeInteger(data.balance)&&data.balance>=0?data.balance:0};
}
export function outfitForm(wallet){
 return '<fieldset class="outfit"><legend>프로필과 테마 꾸미기</legend>'+Object.entries(sections).map(([kind,name])=>{
  const items=[{id:'',name:'기본'},...catalog.filter(p=>p.kind===kind&&wallet.owned.includes(p.id))];
  const selected=items.find(p=>p.id===wallet.equipped[kind])||items[0];
  return `<details data-kind="${kind}"><summary>${name}<small>${selected.name}</small></summary>
   <div class="wardrobe-grid ${items.length===4?'four':''}" role="radiogroup" aria-label="${name}">${items.map(p=>`
    <label><input type="radio" name="${kind}" value="${p.id}" ${p===selected?'checked':''}>
     <span class="wear-option"><span class="wear-preview" aria-hidden="true"></span><span>${p.name}</span></span></label>`).join('')}</div>
   ${items.length===1?'<p>크레딧 샵에서 구매한 상품이 여기에 표시돼요.</p>':''}</details>`;
 }).join('')+'</fieldset>';
}
function themeSample(id){
 return `<span class="theme-sample" data-theme="${id||'default'}" aria-hidden="true"><i></i></span>`;
}
export function bindOutfit(form,preview){
 const drawers=[...form.querySelectorAll('.outfit details')];
 function refresh(event){
  const look=readOutfit(new FormData(form));
  form.querySelector('#profile-preview').innerHTML=preview(look);
  for(const drawer of drawers){
   if(!drawer.open)continue;
   const kind=drawer.dataset.kind;
   for(const input of drawer.querySelectorAll('input')){
    const option=input.nextElementSibling;
    if(input.checked)drawer.querySelector('summary small').textContent=option.lastElementChild.textContent;
    if(event?.target.name===kind)continue;
    option.firstElementChild.innerHTML=kind==='theme'?themeSample(input.value):preview({...look,[kind]:input.value});
   }
  }
 }
 for(const drawer of drawers)drawer.ontoggle=()=>{
  if(!drawer.open)return;
  for(const other of drawers)if(other!==drawer)other.open=false;
  refresh();
  requestAnimationFrame(()=>{
   if(drawer.open&&drawer.isConnected)drawer.lastElementChild.scrollIntoView({block:'nearest'});
  });
 };
 form.oninput=refresh;
}
export function readOutfit(form){
 const look={};
 for(const kind of Object.keys(sections))if(form.get(kind))look[kind]=form.get(kind);
 return look;
}
function sample({kind,id},wallet,preview){
 if(kind==='theme')return themeSample(id);
 return preview({...wallet.equipped,[kind]:id});
}
export function openShop({dialog,modal,store,native,toast,current,preview}){
 const android=native();
 dialog('크레딧 샵',`<div class="shop"><div class="purse"><span>보유 크레딧</span><strong></strong></div>
  ${android?'<button type="button" class="primary" id="watch-ad">광고 끝까지 보고 50크레딧 받기</button><button type="button" class="quiet" id="ad-privacy">광고 개인정보 설정</button>':'<p>Android 앱에서 광고를 끝까지 보면 50크레딧을 받아요.</p>'}
  <p>베이직 · 각 100크레딧<br>내 프로필에 어울리는지 미리 보고, 구매 후 개인 설정에서 장착해요.</p>
  <div class="shop-tabs">${Object.entries(sections).map(([k,name])=>'<button type="button" data-tab="'+k+'">'+name+'</button>').join('')}</div>
  <div class="wares"></div><p role="status"></p></div>`,'닫기',async()=>{});
 const root=modal.querySelector('.shop'),$=s=>root.querySelector(s);
 let tab='border',busy=false;
 function render(){
  const wallet=current();
  const ready=wallet.ready&&navigator.onLine!==false&&!busy;
  $('.purse strong').textContent=wallet.ready?wallet.balance.toLocaleString('ko-KR'):'—';
  if(android)$('#watch-ad').disabled=!ready;
  for(const b of root.querySelectorAll('[data-tab]'))b.setAttribute('aria-pressed',String(tab===b.dataset.tab));
  $('.wares').innerHTML=catalog.filter(p=>p.kind===tab).map(p=>{
   const owned=wallet.owned.includes(p.id);
   const active=wallet.equipped[p.kind]===p.id;
   const label=active?'장착 중':owned?'보유 중':p.price+' 구매';
   return `<article><div class="sample">${sample(p,wallet,preview)}</div><div><small>BASIC</small><b>${p.name}</b></div><button type="button" aria-label="${p.name} ${label}" data-buy="${p.id}" ${!ready||owned?'disabled':''}>${label}</button></article>`;
  }).join('');
  if(!wallet.ready)$('[role=status]').textContent=store.cloud?'서버에서 보유 내역을 확인해야 구매할 수 있어요.':'로그인하면 구매하고 장착할 수 있어요.';
 }
 root.addEventListener('wallet',()=>{$('[role=status]').textContent='';render()});
 root.onclick=async e=>{
  const b=e.target.closest('button');
  if(!b||busy)return;
  if(b.dataset.tab){tab=b.dataset.tab;render();return}
  const p=catalog.find(x=>x.id===b.dataset.buy);
  if(p&&current().balance<p.price){
   const gap=p.price-current().balance;
   $('[role=status]').textContent=gap+'크레딧이 더 필요해요. Android 앱에서 광고 '+Math.ceil(gap/50)+'회를 시청하면 구매할 수 있어요.';
   return;
  }
  if(p&&!confirm(p.name+' 상품을 100크레딧으로 구매할까요?'))return;
  busy=true;render();$('[role=status]').textContent='';
  try{
   if(p){await store.changeOutfit('buy',p.id);toast(p.name+' 구매 완료 · 개인 설정에서 장착해 주세요.')}
   else if(b.id==='watch-ad'){
    const result=await store.showReward();
    if(!result.earned)toast('광고를 완료하지 않았어요.');
   }else if(b.id==='ad-privacy')await window.CircleNative.ads.privacyOptions();
  }catch(error){$('[role=status]').textContent=error.message||'잠시 후 다시 시도해 주세요.'}
  finally{busy=false;render()}
 };
 render();
}
