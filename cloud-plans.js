import {FREE_PROJECT_LIMIT,FREE_NODE_LIMIT} from './plans.js';
import {normalizeProfile} from './profile.js';
import {catalog,cleanWallet} from './shop.js?v=136';
import {newId} from './compat.js';
import {conceptRows,changeTargets} from './concept-links.js';
export function cloudPlans({fs,db,auth,native}){
 function onlineUser(){
  const user=auth.currentUser;
  if(!user||globalThis.navigator?.onLine===false)throw Error('온라인 로그인 후 이용해 주세요.');
  return user;
 }
 function transact(user,change){
  const ref=fs.doc(db,'wallets',user.uid);
  return fs.runTransaction(db,async tx=>{
   if(user!==auth.currentUser)throw Error('로그인 계정이 변경됐어요.');
   const previous=(await tx.get(ref)).data()||{};
   const wallet=cleanWallet(previous);
   if(previous.lastReward)wallet.lastReward=previous.lastReward;
   if(!change(wallet,tx))return wallet;
   tx.set(ref,{...wallet,updatedAt:fs.serverTimestamp()});
   return wallet;
  });
 }
 return {
 watchWallet(uid,cb,error){
  return fs.onSnapshot(fs.doc(db,'wallets',uid),{includeMetadataChanges:true},snap=>{
   if(!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites)cb(snap.data()||{});
  },error);
 },
 changeOutfit(action,input){
  return transact(onlineUser(),wallet=>{
   if(action==='buy'){
    const item=catalog.find(p=>p.id===input);
    if(!item)throw Error('상품을 확인해 주세요.');
    if(wallet.owned.includes(input))return false;
    if(wallet.balance<item.price)throw Error('크레딧이 부족해요.');
    wallet.balance-=item.price;
    wallet.owned.push(input);
   }else if(action==='equip'){
    const look=cleanWallet({...wallet,equipped:input}).equipped;
    if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(look).length!==Object.keys(input).length)
     throw Error('보유한 상품만 장착할 수 있어요.');
    wallet.equipped=look;
   }else throw Error('알 수 없는 요청입니다.');
   return true;
  });
 },
 async showReward(){
  const user=onlineUser(),id=newId();
  if(!native())throw Error('Android 앱에서 이용해 주세요.');
  const result=await window.CircleNative.ads.showRewarded({adUnitId:'ca-app-pub-6865660146654329/1010349749'});
  if(result?.earned!==true)return {earned:false};
  await transact(user,(wallet,tx)=>{
   wallet.balance+=50;
   wallet.lastReward=id;
   tx.set(fs.doc(db,'adRewards',id),{uid:user.uid,amount:50,createdAt:fs.serverTimestamp()});
   return true;
  });
  return {earned:true};
 },
 async requestAccountDeletion(nickname){const user=auth.currentUser;if(!user)throw Error('로그인해 주세요.');const ref=fs.doc(db,'accountDeletionRequests',user.uid);await fs.runTransaction(db,async tx=>{const profile=await tx.get(fs.doc(db,'users',user.uid));if(nickname!==normalizeProfile(profile.exists()?profile.data():null,user).nickname)throw Error('닉네임을 정확히 입력해 주세요.');const existing=await tx.get(ref);if(existing.exists())return;tx.set(ref,{uid:user.uid,email:user.email||'',nickname,status:'pending',requestedAt:fs.serverTimestamp()})});return {requested:true}},
 async importOfflineProject(data){
  const uid=auth.currentUser.uid;if(!/^local-[a-zA-Z0-9-]+$/.test(data.localId)||!Array.isArray(data.nodes))throw Error('오프라인 프로젝트 정보를 확인해 주세요.');
  const projectType=data.projectType==='calendar'?'calendar':'concept';
  const rows=projectType==='calendar'
   ? data.nodes.map(({id,name,memo,kind,start,end,done})=>({id,name,memo,kind,start,end,done}))
   : conceptRows(data.nodes).map(({id,name,memo,tags,color,size,x,y,targets})=>({id,name,memo,tags,color,size,x,y,...(targets.length?{targets}:{})}));
  if(new Set(rows.map(n=>n.id)).size!==rows.length||rows.some(n=>typeof n.id!=='string'||! /^[a-zA-Z0-9_-]+$/.test(n.id)))throw Error('개념어 ID를 확인해 주세요.');
  const name=String(data.name||'').trim();if(!name||name.length>60)throw Error('프로젝트 이름을 확인해 주세요.');
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(projectType!=='concept'?{name,rows,projectType}:{name,rows})))),n=>n.toString(16).padStart(2,'0')).join('');
  const ref=fs.doc(db,'projects','offline-'+uid+'-'+data.localId);
  const [existing,owned]=await Promise.all([fs.getDoc(ref),fs.getDocs(fs.query(fs.collection(db,'projects'),fs.where('owner','==',uid)))]);
  if(existing.exists()&&!existing.data().importing){if(existing.data().importHash!==digest)throw Error('이미 전환된 프로젝트입니다. 온라인 프로젝트를 확인해 주세요.');return {id:ref.id}}
  if(!existing.exists()&&owned.size>=FREE_PROJECT_LIMIT)throw Error('프로젝트 한도를 초과했습니다.');
  if(projectType==='concept'&&rows.length>FREE_NODE_LIMIT)throw Error('개념어 한도를 초과했습니다.');
  await fs.runTransaction(db,async tx=>{const p=await tx.get(ref);if(p.exists()){if(p.data().owner!==uid||p.data().deleting||!p.data().importing)throw Error('프로젝트 상태가 변경되었습니다. 다시 시도해 주세요.');tx.update(ref,{name,importHash:digest,importCount:rows.length})}else tx.set(ref,{name,projectType,owner:uid,members:[uid],inviteCode:'',createdAt:fs.serverTimestamp(),importing:true,importHash:digest,importCount:rows.length})});
  const saved=await fs.getDocs(fs.collection(db,'projects',ref.id,'nodes')),ids=new Set(rows.map(n=>n.id));
  const changes=[...saved.docs.filter(n=>!ids.has(n.id)).map(n=>({remove:n.ref})),...rows.map(({id,...fields})=>({ref:fs.doc(db,'projects',ref.id,'nodes',id),fields}))];
  for(let i=0;i<changes.length;i+=100)await fs.runTransaction(db,async tx=>{const p=await tx.get(ref);if(p.data()?.importHash!==digest||!p.data()?.importing||p.data()?.deleting)throw Error('전환 중 프로젝트가 변경되었습니다. 다시 시도해 주세요.');for(const change of changes.slice(i,i+100)){if(change.remove)tx.delete(change.remove);else tx.set(change.ref,{...change.fields,updatedAt:fs.serverTimestamp()})}});
  await fs.runTransaction(db,async tx=>{const p=await tx.get(ref);if(p.data()?.importHash!==digest||p.data()?.deleting)throw Error('다시 전환해 주세요.');tx.update(ref,{importing:false})});return {id:ref.id};
 },
 async createProject(name,uid,projectType='concept'){if(uid!==auth.currentUser?.uid)throw Error('로그인 계정을 확인해 주세요.');const owned=await fs.getDocs(fs.query(fs.collection(db,'projects'),fs.where('owner','==',uid)));if(owned.size>=FREE_PROJECT_LIMIT)throw Error('프로젝트 한도를 초과했습니다.');const ref=fs.doc(fs.collection(db,'projects'));await fs.setDoc(ref,{name,projectType,owner:uid,members:[uid],inviteCode:'',createdAt:fs.serverTimestamp()});return {id:ref.id}},
 async setArrow(pid,from,to,add,initial=[]){
  if(from===to)throw Error('다른 개념어를 선택해 주세요.');
  const ref=id=>fs.doc(db,'projects',pid,'nodes',id);
  await fs.runTransaction(db,async tx=>{
   const [source,target]=await Promise.all([tx.get(ref(from)),tx.get(ref(to))]);
   if(!source.exists()||!target.exists())throw Error('연결할 개념어가 없어요.');
   const targets=changeTargets(source.data().targets??initial,to,add);
   tx.update(source.ref,{targets,updatedAt:fs.serverTimestamp()});
  });
 },
 async saveNode(pid,id,fields,isNew,allowCreate=false){
  const ref=fs.doc(db,'projects',pid,'nodes',id);
  const data={...fields,updatedAt:fs.serverTimestamp()};
  if(!isNew&&!allowCreate)return fs.updateDoc(ref,data);
  // Only concepts use a count quota. Rules check each document against its parent type.
  if(!allowCreate&&!fields.kind){
   const nodes=await fs.getDocs(fs.collection(db,'projects',pid,'nodes'));
   if(nodes.docs.filter(d=>d.data().kind!=='link').length>=FREE_NODE_LIMIT)throw Error('개념어 한도를 초과했습니다.');
  }
  return fs.setDoc(ref,data);
 }
 };
}
