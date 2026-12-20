import {normalizeProfile} from './profile.js';
export function cloudPlans({fs,db,auth,native}){
 const pendingKey=()=> 'circle-client-rewards-'+auth.currentUser?.uid;
 const pending=()=>{try{return JSON.parse(localStorage.getItem(pendingKey()))||[]}catch{return []}};
 const ack=id=>{localStorage.setItem(pendingKey(),JSON.stringify(pending().filter(x=>x!==id)))};
 const slots={circle:[0,1],squre:[1,0],pentagon:[1,1]}, prices={circle:990,squre:1990,pentagon:2500};
 return {
 pendingRewards:pending,ackReward:ack,
 async requestAccountDeletion(nickname){const user=auth.currentUser;if(!user)throw Error('로그인해 주세요.');const ref=fs.doc(db,'accountDeletionRequests',user.uid);await fs.runTransaction(db,async tx=>{const profile=await tx.get(fs.doc(db,'users',user.uid));if(nickname!==normalizeProfile(profile.exists()?profile.data():null,user).nickname)throw Error('닉네임을 정확히 입력해 주세요.');const existing=await tx.get(ref);if(existing.exists())return;tx.set(ref,{uid:user.uid,email:user.email||'',nickname,status:'pending',requestedAt:fs.serverTimestamp()})});return {requested:true}},
 async getAccountDeletionRequests(){const result=await fs.getDocs(fs.collection(db,'accountDeletionRequests'));return result.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.requestedAt?.seconds||0)-(a.requestedAt?.seconds||0))},
 watchSlots(uid,cb,error){return fs.onSnapshot(fs.doc(db,'entitlements',uid),s=>cb(s.exists()?s.data():null),error)},
 watchCredits(uid,cb,error){return fs.onSnapshot(fs.doc(db,'wallets',uid),s=>cb(s.exists()?s.data().balance:0),error)},
 async redeemCredits(productId,requestId){const uid=auth.currentUser.uid;if(!slots[productId])throw Error('상품을 확인해 주세요.');const wallet=fs.doc(db,'wallets',uid),ent=fs.doc(db,'entitlements',uid),receipt=fs.doc(db,'creditRedemptions',uid+'_'+requestId);await fs.runTransaction(db,async tx=>{const [w,e,r]=await Promise.all([tx.get(wallet),tx.get(ent),tx.get(receipt)]);if(r.exists()){if(r.data().productId!==productId)throw Error('이미 사용된 요청입니다.');return;}const balance=w.exists()?w.data().balance||0:0;if(balance<prices[productId])throw Error('크레딧이 부족합니다.');const old=e.exists()?e.data():{};tx.set(wallet,{balance:balance-prices[productId],updatedAt:fs.serverTimestamp()});tx.set(ent,{projectSlots:(old.projectSlots||0)+slots[productId][0],conceptSlots:(old.conceptSlots||0)+slots[productId][1],updatedAt:fs.serverTimestamp()});tx.set(receipt,{uid,productId,requestId,price:prices[productId],createdAt:fs.serverTimestamp()})})},
 async watchRewardAd(){if(!native())throw Error('광고는 Android 앱에서 이용해 주세요.');const uid=auth.currentUser.uid,sessionId=crypto.randomUUID(),result=await window.CircleNative.ads.showRewarded({adUnitId:'ca-app-pub-6865660146654329/1010349749',sessionId,userId:uid});if(!result.earned)return result;if(auth.currentUser?.uid!==uid)throw Error('광고를 시작한 계정으로 다시 로그인해 주세요.');localStorage.setItem(pendingKey(),JSON.stringify([...pending(),sessionId]));await this.rewardStatus(sessionId);return {...result,sessionId}},
 async rewardStatus(sessionId){const uid=auth.currentUser.uid,wallet=fs.doc(db,'wallets',uid),receipt=fs.doc(db,'clientRewards',sessionId);await fs.runTransaction(db,async tx=>{const existing=await tx.get(receipt);if(existing.exists()){if(existing.data().uid!==uid)throw Error('잘못된 보상 기록입니다.');return}const current=await tx.get(wallet);tx.set(wallet,{...(current.data()||{}),balance:(current.data()?.balance||0)+500,lastReward:sessionId,updatedAt:fs.serverTimestamp()});tx.set(receipt,{uid,email:auth.currentUser.email||'',amount:500,createdAt:fs.serverTimestamp()})});return {granted:true}},
 async getCreditAlerts(){const result=await fs.getDocs(fs.query(fs.collection(db,'clientRewards'),fs.where('amount','>',500)));return result.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0))},
 async importOfflineProject(data){
  const uid=auth.currentUser.uid;if(!/^local-[a-zA-Z0-9-]+$/.test(data.localId)||!Array.isArray(data.nodes))throw Error('오프라인 프로젝트 정보를 확인해 주세요.');
  const projectType=data.projectType==='calendar'?'calendar':'concept';
  const rows=projectType==='calendar'
   ? data.nodes.map(({id,name,memo,kind,start,end,done})=>({id,name,memo,kind,start,end,done}))
   : data.nodes.map(({id,name,memo,tags,color,size,x,y})=>({id,name,memo,tags,color,size,x,y}));
  if(new Set(rows.map(n=>n.id)).size!==rows.length||rows.some(n=>typeof n.id!=='string'||! /^[a-zA-Z0-9_-]+$/.test(n.id)))throw Error('개념어 ID를 확인해 주세요.');
  const name=String(data.name||'').trim();if(!name||name.length>60)throw Error('프로젝트 이름을 확인해 주세요.');
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(projectType==='calendar'?{name,rows,projectType}:{name,rows})))),n=>n.toString(16).padStart(2,'0')).join('');
  const ref=fs.doc(db,'projects','offline-'+uid+'-'+data.localId);
  const [existing,ent,owned]=await Promise.all([fs.getDoc(ref),fs.getDoc(fs.doc(db,'entitlements',uid)),fs.getDocs(fs.query(fs.collection(db,'projects'),fs.where('owner','==',uid)))]);
  if(existing.exists()&&!existing.data().importing){if(existing.data().importHash!==digest)throw Error('이미 전환된 프로젝트입니다. 온라인 프로젝트를 확인해 주세요.');return {id:ref.id}}
  if(!existing.exists()&&owned.size>=3+(ent.data()?.projectSlots||0))throw Error('프로젝트 한도를 초과했습니다.');
  if(projectType!=='calendar'&&rows.length>50+50*(ent.data()?.conceptSlots||0))throw Error('개념어 한도를 초과했습니다.');
  await fs.runTransaction(db,async tx=>{const p=await tx.get(ref);if(p.exists()){if(p.data().owner!==uid||p.data().deleting||!p.data().importing)throw Error('프로젝트 상태가 변경되었습니다. 다시 시도해 주세요.');tx.update(ref,{name,importHash:digest,importCount:rows.length})}else tx.set(ref,{name,projectType,owner:uid,members:[uid],inviteCode:'',createdAt:fs.serverTimestamp(),importing:true,importHash:digest,importCount:rows.length})});
  const saved=await fs.getDocs(fs.collection(db,'projects',ref.id,'nodes')),ids=new Set(rows.map(n=>n.id));
  const changes=[...saved.docs.filter(n=>!ids.has(n.id)).map(n=>({remove:n.ref})),...rows.map(({id,...fields})=>({ref:fs.doc(db,'projects',ref.id,'nodes',id),fields}))];
  for(let i=0;i<changes.length;i+=100)await fs.runTransaction(db,async tx=>{const p=await tx.get(ref);if(p.data()?.importHash!==digest||!p.data()?.importing||p.data()?.deleting)throw Error('전환 중 프로젝트가 변경되었습니다. 다시 시도해 주세요.');for(const change of changes.slice(i,i+100)){if(change.remove)tx.delete(change.remove);else tx.set(change.ref,{...change.fields,updatedAt:fs.serverTimestamp()})}});
  await fs.runTransaction(db,async tx=>{const p=await tx.get(ref);if(p.data()?.importHash!==digest||p.data()?.deleting)throw Error('다시 전환해 주세요.');tx.update(ref,{importing:false})});return {id:ref.id};
 },
 async createProject(name,uid,projectType='concept'){if(uid!==auth.currentUser?.uid)throw Error('로그인 계정을 확인해 주세요.');const slotsDoc=await fs.getDoc(fs.doc(db,'entitlements',uid)),owned=await fs.getDocs(fs.query(fs.collection(db,'projects'),fs.where('owner','==',uid)));if(owned.size>=3+(slotsDoc.data()?.projectSlots||0))throw Error('프로젝트 한도를 초과했습니다.');const ref=fs.doc(fs.collection(db,'projects'));await fs.setDoc(ref,{name,projectType,owner:uid,members:[uid],inviteCode:'',createdAt:fs.serverTimestamp()});return {id:ref.id}},
 async saveNode(pid,id,fields,isNew,allowCreate=false){const ref=fs.doc(db,'projects',pid,'nodes',id);if(isNew&&!allowCreate){const project=await fs.getDoc(fs.doc(db,'projects',pid)),owner=project.data()?.owner;if(project.data()?.projectType==='calendar')return fs.setDoc(ref,{...fields,updatedAt:fs.serverTimestamp()});const ent=await fs.getDoc(fs.doc(db,'entitlements',owner)),nodes=await fs.getDocs(fs.collection(db,'projects',pid,'nodes'));if(nodes.size>=50+50*(ent.data()?.conceptSlots||0))throw Error('개념어 한도를 초과했습니다.');await fs.setDoc(ref,{...fields,updatedAt:fs.serverTimestamp()});return}if(allowCreate)return fs.setDoc(ref,{...fields,updatedAt:fs.serverTimestamp()});return fs.updateDoc(ref,{...fields,updatedAt:fs.serverTimestamp()})}
 };
}
