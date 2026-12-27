import {loginEmail,friendlyError} from '../messages.js';
import {adminStore} from './access.js';
import {openDashboard} from './dashboard.js';

export function startAdmin({auth,fs,db,onAuthStateChanged,signInWithEmailAndPassword,signOut,home}){
 const app=document.querySelector('#app'),modal=document.querySelector('#modal'),message=document.querySelector('#toast');
 const store={...adminStore({fs,db,a:auth}),logout:()=>signOut(auth)};
 let close=null,generation=0,notice='',timer;
 function toast(text){
  message.textContent=text;
  message.hidden=false;
  message.showPopover?.();
  clearTimeout(timer);
  timer=setTimeout(()=>{message.hidePopover?.();message.hidden=true},3200);
 }
 function login(){
  app.innerHTML=`<main class="ops-signin"><form>
   <div class="ops-brand"><i></i>circle<span>ADMIN</span></div>
   <h1>관리자 로그인</h1>
   <p>관리 권한이 있는 계정으로 로그인해 주세요.</p>
   <label>아이디 또는 이메일<input name="login" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
   <label>비밀번호<input name="password" type="password" autocomplete="current-password" required></label>
   <p role="alert"></p><button type="submit" class="ops-primary">로그인</button>
  </form></main>`;
  const form=app.querySelector('form'),error=form.querySelector('[role=alert]'),button=form.querySelector('button');
  if(home){
   const link=document.createElement('a');
   link.className='ops-back';link.href=home;link.textContent='Circle로 돌아가기';
   form.append(link);
  }
  error.textContent=notice;notice='';
  form.onsubmit=async e=>{
   e.preventDefault();if(button.disabled)return;
   const data=new FormData(form);
   error.textContent='';button.disabled=true;button.textContent='로그인 중…';
   try{
    await signInWithEmailAndPassword(auth,loginEmail(data.get('login')),data.get('password'));
   }catch(err){
    error.textContent=friendlyError(err);
    button.disabled=false;button.textContent='로그인';
   }
  };
 }

 let waiting=false;
 function pause(){
  ++generation;
  close?.();close=null;
  waiting=true;
  app.innerHTML=`<main class="ops-signin"><section>
   <div class="ops-brand"><i></i>circle<span>ADMIN</span></div>
   <h1>연결을 확인해 주세요</h1>
   <p>인터넷에 연결되면 관리 권한을 다시 확인해요.</p>
   <button type="button" class="ops-primary" data-retry>다시 시도</button>
   <button type="button" data-logout>로그아웃</button>
  </section></main>`;
  app.querySelector('[data-retry]').onclick=()=>check(auth.currentUser);
  app.querySelector('[data-logout]').onclick=()=>store.logout().catch(err=>toast(friendlyError(err)));
 }
 async function check(user){
  const current=++generation;
  waiting=false;
  close?.();close=null;
  if(!user){login();return}
  if(navigator.onLine===false){pause();return}
  app.innerHTML='<div class="ops-status">관리 권한을 확인하고 있어요.</div>';
  try{
   const allowed=await store.isDeveloper();
   if(current!==generation||auth.currentUser?.uid!==user.uid)return;
   if(!allowed){
    notice='이 계정에는 관리 권한이 없어요.';
    await store.logout();
    return;
   }
   close=openDashboard({app,store,user,modal,toast,onOffline:pause});
  }catch(err){
   if(current!==generation)return;
   if(navigator.onLine===false||['unavailable','deadline-exceeded','auth/network-request-failed'].includes(err.code)){
    pause();
    return;
   }
   notice=friendlyError(err);
   await store.logout();
  }
 }
 window.addEventListener('online',()=>{if(waiting)check(auth.currentUser)});
 onAuthStateChanged(auth,check);
}
