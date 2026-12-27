import {startAdmin} from './client.js';

try {
 const [core,authSdk,fs]=await Promise.all([
  import('https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js'),
  import('https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js'),
  import('https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js')
 ]);
 // An admin tab must not log the regular Circle account in or out.
 const firebase=core.initializeApp(window.CIRCLE_FIREBASE_CONFIG,'circle-admin');
 const {initializeAuth,browserSessionPersistence,onAuthStateChanged,signInWithEmailAndPassword,signOut}=authSdk;
 const auth=initializeAuth(firebase,{persistence:browserSessionPersistence});
 startAdmin({auth,fs,db:fs.getFirestore(firebase),onAuthStateChanged,signInWithEmailAndPassword,signOut,home:'../'});
} catch {
 document.querySelector('#app').innerHTML='<main class="ops-status"><section>관리자 페이지를 열 수 없어요. 연결을 확인해 주세요. <a href="./">다시 시도</a></section></main>';
}
