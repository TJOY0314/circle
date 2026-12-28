// All admin operations still require Firestore developerAccess/{uid}.enabled.
export function adminStore({fs,db,a}){
 const ref=uid=>fs.doc(db,'developerAccess',uid);
 const enabled=s=>s.exists()&&s.data().enabled===true;
 return {
 async getExcessRewards(){
  const q=fs.query(fs.collection(db,'adRewards'),fs.where('amount','>',50));
  const result=await fs.getDocsFromServer(q);
  return result.docs.map(d=>({...d.data(),id:d.id}))
   .filter(r=>typeof r.amount==='number'&&r.amount>50)
   .sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
 },
 async isDeveloper(){
  const uid=a.currentUser?.uid;
  if(!uid)return false;
  const access=await fs.getDocFromServer(ref(uid));
  return a.currentUser?.uid===uid && enabled(access);
 },
 watchAccess(uid,cb,error){
  return fs.onSnapshot(ref(uid),doc=>cb(enabled(doc)),error);
 },
 watchAccountInquiries(cb,error){return fs.onSnapshot(fs.query(fs.collection(db,'accountInquiries'),fs.orderBy('createdAt','desc')),s=>cb(s.docs.map(d=>({id:d.id,...d.data()}))),error)},
 async publishNotice(title,body){title=String(title||'').trim();body=String(body||'').trim();if(!title||title.length>100||!body||body.length>10000)throw Error('제목은 100자, 내용은 10000자 이내로 입력해 주세요.');await fs.addDoc(fs.collection(db,'notices'),{title,body,publishedAt:fs.serverTimestamp()})},
 watchRelease(cb,error){return fs.onSnapshot(fs.doc(db,'publicSettings','release'),s=>cb(s.exists()?s.data():null),error)},
 async saveRelease(version){if(!/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(version)||version.length>40)throw Error('버전을 1.0.0 형식으로 입력해 주세요.');return fs.setDoc(fs.doc(db,'publicSettings','release'),{version,updatedAt:fs.serverTimestamp()})},
 watchNotices(cb,error){return fs.onSnapshot(fs.query(fs.collection(db,'notices'),fs.orderBy('publishedAt','desc')),s=>cb(s.docs.map(d=>({id:d.id,...d.data()}))),error)},
 watchReads(uid,cb,error){return fs.onSnapshot(fs.collection(db,'users',uid,'readingHistory'),s=>cb(s.docs.map(d=>d.id)),error)},
 markRead(kind,id){if(!['notices','feedback','accountInquiries'].includes(kind))throw Error('잘못된 메뉴입니다.');return fs.setDoc(fs.doc(db,'users',a.currentUser.uid,'readingHistory',kind+'_'+id),{kind,itemId:id,readAt:fs.serverTimestamp()})},
 deleteMessage(kind,id){if(!['notices','feedback','accountInquiries'].includes(kind))throw Error('잘못된 메뉴입니다.');return fs.deleteDoc(fs.doc(db,kind,id))},
 watchFeedback(cb,error){return fs.onSnapshot(fs.query(fs.collection(db,'feedback'),fs.orderBy('createdAt','desc')),snapshot=>cb(snapshot.docs.map(doc=>({id:doc.id,...doc.data()}))),error)},
 async getAccountDeletionRequests(){const result=await fs.getDocs(fs.collection(db,'accountDeletionRequests'));return result.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.requestedAt?.seconds||0)-(a.requestedAt?.seconds||0))},
 };
}
