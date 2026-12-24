'use strict';
// Private backup. The account's IndexedDB and localStorage are the durable outbox:
// on every new session compare them with confirmed server snapshots, never an empty cache.
const PrivateSync=(()=>{
 const collections=['projects','poles','inspections'];
 let owner='',base,unsub=[],remote={},timer,retry,active=false,again=false,revision=0,epoch=0,delay=3000;
 const current=()=>!!owner&&cloudAuth?.currentUser?.uid===owner&&accountSuffix===':'+owner;
 const hiddenKey=()=> 'INSULATOR_REMOVED_RECORDS'+accountSuffix;
 const json=v=>JSON.parse(JSON.stringify(v));
 const time=v=>Date.parse(v)||0;
 const hasImage=v=>typeof v==='string'&&/^data:image\/(jpeg|png|webp);base64,/i.test(v);
 function status(text,kind='info'){
  if(!current())return;
  cloudNotice(text,kind);
  for(const id of ['syncHome','syncSaved','syncHistory']){
   const t=$(id);if(t){t.textContent=text;t.style.color=kind==='warn'?'#92400e':kind==='good'?'#126444':'#365779'}
  }
 }
 function markRemoved(items,restore=false){
  const ids=new Set(JSON.parse(localStorage.getItem(hiddenKey())||'[]'));
  for(const r of items)restore?ids.delete(r.id):ids.add(r.id);
  localStorage.setItem(hiddenKey(),JSON.stringify([...ids]));
 }
 function stop(){
  epoch++;unsub.forEach(f=>f());unsub=[];remote={};
  clearTimeout(retry);clearTimeout(timer);
 }
 function fail(e,reconnect=false){
  if(!current())return;
  const denied=e?.code==='permission-denied';
  const space=e?.name==='QuotaExceededError';
  status(denied?'ซิงก์ไม่ได้ · ตรวจสอบสิทธิ์บัญชี Firebase':space?'พื้นที่เครื่องไม่พอ · ยังซิงก์ไม่ครบ':!navigator.onLine?'ออฟไลน์ · รอซิงก์เมื่อเชื่อมต่อ':'ซิงก์ยังไม่ครบ · จะลองใหม่อัตโนมัติ','warn');
  clearTimeout(retry);
  retry=setTimeout(()=>{if(current())reconnect?listen():schedule()},delay);
  delay=Math.min(delay*2,120000);
 }
 function listen(){
  if(!current())return;
  stop();
  if(!navigator.onLine){status('ออฟไลน์ · รอซิงก์เมื่อเชื่อมต่อ','warn');return}
  if(storageMode==='none'){status('พื้นที่จัดเก็บในเครื่องไม่พร้อม · ยังไม่ได้ซิงก์','warn');return}
  base=cloudBase();
  const started=epoch;
  status('กำลังตรวจข้อมูลในบัญชี…');
  retry=setTimeout(()=>{if(current()&&started===epoch&&!ready())fail(null,true)},60000);
  for(const col of collections){
   const off=base.collection(col).onSnapshot({includeMetadataChanges:true},snap=>{
    if(!current()||started!==epoch||snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
    remote[col]=new Map(snap.docs.map(d=>[d.id,d.data()]));
    if(ready())schedule();
   },e=>{if(started===epoch){stop();fail(e,true)}});
   unsub.push(off);
  }
 }
 function ready(){return collections.every(c=>remote[c])}
 function schedule(){
  if(!current())return;
  if(!navigator.onLine){status('ออฟไลน์ · รอซิงก์เมื่อเชื่อมต่อ','warn');return}
  if(!ready())return;
  clearTimeout(timer);timer=setTimeout(run,120);
 }
 function changed(){
  revision++;
  status('บันทึกในเครื่องแล้ว · รอสำรองขึ้นบัญชี');
  schedule();
 }
 async function exclusions(){
  const projectsOut=new Set(JSON.parse(localStorage.getItem(DELETED_KEY)||'[]'));
  const rowsOut=new Set(JSON.parse(localStorage.getItem(hiddenKey())||'[]'));
  if(storageMode==='indexeddb'){
   const keys=await trashOperation((store,done)=>{const q=store.getAllKeys();q.onsuccess=()=>done(q.result)});
   const known=new Set(records.map(r=>r.id));
   for(const k of keys){
    if(k.startsWith('project:')&&!projectExists(k.slice(8)))projectsOut.add(k.slice(8));
    if(k.startsWith('inspection:')&&!known.has(k.slice(11)))rowsOut.add(k.slice(11));
   }
  }
  return {projectsOut,rowsOut};
 }
 function cleanRecord(r){
  const data={...r};
  if(!hasImage(data.image))data.image='';
  return data;
 }
 async function storeRows(rows){
  if(!rows.length)return;
  if(storageMode==='indexeddb'){
   await new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE);
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('storage'));
    for(const row of rows){
     const q=store.get(row.id);
     q.onsuccess=()=>{
      if(!q.result)store.put(row);
      else if(!q.result.image&&row.image)store.put({...q.result,image:row.image,imageInCloud:true});
     };
    }
   });
   records=await idbGetAll();
  }else{
   const merged=new Map(records.map(r=>[r.id,r]));
   for(const r of rows)merged.set(r.id,r);
   const next=[...merged.values()];
   localStorage.setItem(FALLBACK,JSON.stringify(next));records=next;
  }
  records.sort(newestFirst);
 }
 // Keep the inspection canvas in the same document as the result. Only shrink
 // unusually large legacy images, never replace the local original.
 async function photo(src){
  if(!hasImage(src))return '';
  if(src.length<=760000)return src;
  const img=new Image();img.src=src;await img.decode();
  const c=document.createElement('canvas');
  const scale=Math.min(1,980/Math.max(img.width,img.height));
  c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));
  c.getContext('2d').drawImage(img,0,0,c.width,c.height);
  for(const quality of [.75,.55,.35]){
   const value=c.toDataURL('image/jpeg',quality);
   if(value.length<=760000)return value;
  }
  throw Error('image');
 }
 async function push(job,started,version){
  const {col,id,data}=job;
  const ref=base.collection(col).doc(id);
  const image=col==='inspections'?await photo(data.image):'';
  await cloudDb.runTransaction(async tx=>{
   const snap=await tx.get(ref);
   if(!current()||epoch!==started||version!==revision||projectBusy)return;
   const existing=snap.data();
   if(col==='inspections'){
    if(!existing){
     tx.set(ref,json({...data,image,imageInCloud:!!image,cloudUpdatedAt:new Date().toISOString()}));
    }else if(image&&!existing.image&&existing.projectId===data.projectId&&existing.date===data.date){
     tx.update(ref,{image,imageInCloud:true,cloudUpdatedAt:new Date().toISOString()});
    }
   }else if(!existing)tx.set(ref,json(data));
   else if(col==='poles'&&newer(data,existing))tx.set(ref,json(data),{merge:true});
  });
 }
 function newer(a,b){
  const pin=time(a.pinEditedAt)-time(b.pinEditedAt);
  return pin?pin>0:time(a.updatedAt)>time(b.updatedAt);
 }
 function refresh(){
  syncSelectors();renderProjects();refreshDashboard();updateCount();V5.refreshPins();
  if($('history').classList.contains('active')&&!$('historyList').classList.contains('drill'))showHistory();
  if(map&&$('mapPage').classList.contains('active')&&!cancelPinEdit&&$('pickLocation').hidden&&!$('sheet').open)loadMap();
 }
 async function run(){
  if(!current()||!ready())return;
  if(active){again=true;return}
  if(projectBusy||cloudBusy){schedule();return}
  active=true;again=false;clearTimeout(retry);
  const started=epoch,version=revision,source=remote;
  const stale=()=>!current()||started!==epoch||version!==revision||projectBusy;
  try{
   const {projectsOut,rowsOut}=await exclusions();
   if(stale())return;
   const known=new Set(projects.map(p=>p.id)),added=[];
   for(const [id,p] of source.projects){
    if(id===p.id&&!known.has(id)&&!projectsOut.has(id)&&p.name&&!isLegacyProjectLike(p))added.push(p);
   }
   if(added.length){
    if(!activeProjectId){
     const latest=[...source.inspections.values()].filter(r=>!rowsOut.has(r.id)&&!projectsOut.has(r.projectId)).sort(newestFirst)[0];
     if(latest)added.sort((a,b)=>Number(b.id===latest.projectId)-Number(a.id===latest.projectId));
    }
    const old=projects,activeId=activeProjectId;
    projects=projects.concat(added);
    if(!activeProjectId)activeProjectId=projects[0].id;
    try{storeProjects()}catch(e){projects=old;activeProjectId=activeId;throw e}
   }
   const pins=V5.importCloudPoles([...source.poles.values()].filter(p=>!projectsOut.has(p.projectId)));
   const local=new Map(records.map(r=>[r.id,r])),incoming=[];
   for(const [id,r] of source.inspections){
    if(r.id!==id||!r.pole||!r.date||rowsOut.has(id)||projectsOut.has(r.projectId))continue;
    const old=local.get(id);
    if(!old)incoming.push(cleanRecord(r));
    else if(!old.image&&hasImage(r.image)&&old.date===r.date&&old.projectId===r.projectId)incoming.push({...old,image:r.image,imageInCloud:true});
   }
   if(incoming.length){cloudBusy=true;try{await storeRows(incoming)}finally{cloudBusy=false}}
   if(!current())return;
   if(incoming.length||pins||added.length)refresh();
   if(stale())return;
   const jobs=[];
   for(const p of projects)if(!source.projects.has(p.id)&&!projectsOut.has(p.id)&&!isLegacyProjectLike(p))jobs.push({col:'projects',id:p.id,data:p});
   for(const p of V5.cloudPoleItems()){
    const old=source.poles.get(p.id);
    if(!projectsOut.has(p.data.projectId)&&(!old||newer(p.data,old)))jobs.push(p);
   }
   for(const r of records){
    if(!visibleRecord(r)||rowsOut.has(r.id)||projectsOut.has(r.projectId)||r.inspectorUid&&r.inspectorUid!==owner)continue;
    const old=source.inspections.get(r.id);
    if(!old||(!old.image&&hasImage(r.image)&&old.date===r.date&&old.projectId===r.projectId))jobs.push({col:'inspections',id:r.id,data:r});
   }
   if(jobs.length){
    status('กำลังสำรองข้อมูลส่วนตัว · '+jobs.length+' รายการ');
    let failure;
    for(let i=0;i<jobs.length;i+=4){
     if(stale())return;
     const results=await Promise.allSettled(jobs.slice(i,i+4).map(j=>push(j,started,version)));
     failure=failure||results.find(v=>v.status==='rejected');
    }
    if(failure)throw failure.reason;
    if(!stale())again=true;
   }else{
    delay=3000;
    const saved=records.filter(r=>visibleRecord(r)&&source.inspections.has(r.id));
    const photos=saved.filter(r=>hasImage(source.inspections.get(r.id)?.image)).length;
    const missing=saved.length-photos;
    status('ซิงก์แล้ว · ผลตรวจ '+saved.length+' รายการ · มีภาพ '+photos+' รายการ','good');
    if(missing)cloudNotice('ซิงก์แล้ว · ยังไม่มีรูปใน Cloud '+missing+' รายการ เปิดเว็บจากเบราว์เซอร์ที่เคยบันทึกรูปด้วยบัญชีเดิมเพื่อเติมรูปอัตโนมัติ','info');
   }
  }catch(e){if(current()&&started===epoch){again=false;fail(e)}}
  finally{active=false;if(again||revision!==version)schedule()}
 }
 function start(user){
  owner=user.uid;
  window.addEventListener('online',listen);
  window.addEventListener('offline',()=>{stop();status('ออฟไลน์ · รอซิงก์เมื่อเชื่อมต่อ','warn')});
  window.addEventListener('pageshow',e=>{if(e.persisted)listen()});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&current()){if(!ready())listen();else schedule()}});
  listen();
 }
 return {start,changed,markRemoved,newer,retry:listen,stop};
})();
