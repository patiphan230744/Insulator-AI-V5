'use strict';
const People=(()=>{
 const el=id=>document.getElementById(id);
 const node=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;n.className=cls;return n};
 const button=(text,action,cls='')=>{const b=node('button',text,cls);b.type='button';b.onclick=action;return b};
 let notice='',user,me,key,photo='',list=[],profiles=new Map(),mode='person',selected='',generation=0,shared=new Set();
 const server={source:'server'};
 const reports=()=>cloudDb.collection('verifiedReports');
 const profile=()=>cloudDb.collection('verifiedProfiles').doc(user.uid);
 const doc=r=>reports().doc(user.uid+'_'+r.id);
 const publicFields=consent=>({audience:'verified',shared:consent.checked,name:me.name,office:me.office,role:me.role,avatar:me.avatar});
 const avatar=p=>{
  const a=node('span',(p.name||'ผ').slice(0,1),'portrait');
  if(p.avatar?.startsWith('data:image/jpeg;base64,')){const img=node('img');img.alt='';img.src=p.avatar;a.replaceChildren(img)}
  return a;
 };
 function identity(p,detail){
  const wrap=node('span','','personHead'),info=node('span');
  info.append(node('strong',p.name),node('small',[p.role,p.office].filter(Boolean).join(' · ')));
  if(p.listed&&p.staff)info.append(node('small','รหัสพนักงาน '+p.staff));
  if(detail)info.append(node('small',detail));
  wrap.append(avatar(p),info);return wrap;
 }
 async function thumbnail(src,size){
  if(!src)return '';
  const img=new Image();img.src=src;await img.decode();
  const scale=Math.min(1,size/Math.max(img.naturalWidth,img.naturalHeight));
  const canvas=node('canvas');canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  const data=canvas.toDataURL('image/jpeg',0.74);
  if(data.length>450000)throw Error('photo');return data;
 }
 // Owner-only data on users/{uid}. Public shares use the separate whitelist above.
 const fields={name:'myName',office:'myOffice',role:'myRole',staff:'staffCode',phone:'myPhone',avatar:null};
 const names=Object.keys(fields);
 let stamps={},draft={},stopProfile,retry,sessionId=0,sending=false,queued=false;
 const current=()=>user?.emailVerified&&cloudAuth.currentUser?.uid===user.uid&&accountSuffix===':'+user.uid;
 const status=text=>{el('profileSync').textContent=text;el('profileOpen').title=text};
 const cache=(values,times)=>localStorage.setItem(key,JSON.stringify({...values,_updated:times}));
 function readLocal(){
  const old=JSON.parse(localStorage.getItem(key)||'{}')||{};
  for(const field of names){
   if(typeof old[field]!=='string')continue;
   const time=old._updated?.[field];
   // Previously saved profiles had no edit time. Only fill gaps from those devices.
   if((Number.isSafeInteger(time)&&time>=0)||(!old._updated&&old[field].trim())){
    stamps[field]=time??0;me[field]=old[field];
   }
  }
 }
 function merge(remote){
  const values={...me},times={...stamps},patch={};
  for(const field of names){
   const entry=remote?.[field],local=times[field];
   if(typeof entry?.value==='string'&&Number.isSafeInteger(entry.at)&&entry.at>=0&&(local===undefined||entry.at>=local)){
    values[field]=entry.value;times[field]=entry.at;
   }else if(local!==undefined)patch[field]={value:me[field],at:local};
  }
  return {values,times,patch};
 }
 function applyRemote(remote){
  const {values,times,patch}=merge(remote);
  if(names.some(f=>me[f]!==values[f]||stamps[f]!==times[f])){
   if(el('profileDialog').open){
    for(const [field,id] of Object.entries(fields)){
     if(id&&el(id).value===draft[field]){el(id).value=values[field];draft[field]=values[field]}
    }
    if(photo===draft.avatar){photo=draft.avatar=values.avatar;el('avatarPreview').replaceChildren(avatar(values))}
    el('accountName').textContent=values.name||'ตั้งชื่อผู้ตรวจสอบ';
   }
   me=values;stamps=times;apply();cache(me,stamps);
  }
  return Object.keys(patch).length>0;
 }
 function syncFailure(e){
  if(!current())return;
  clearTimeout(retry);
  if(e.code==='permission-denied')return status('ซิงก์โปรไฟล์ไม่ได้ กรุณาตรวจสอบสิทธิ์บัญชี');
  if(e.name==='QuotaExceededError')return status('พื้นที่เก็บข้อมูลในเครื่องไม่พอ');
  status('ยังซิงก์โปรไฟล์ไม่สำเร็จ · จะลองใหม่อัตโนมัติ');
  retry=setTimeout(listen,15000);
 }
 async function push(){
  if(!current())return;
  if(!navigator.onLine){status('ออฟไลน์ · รอซิงก์โปรไฟล์');return}
  if(sending){queued=true;return}
  const epoch=sessionId;
  sending=true;queued=false;
  status('กำลังซิงก์โปรไฟล์…');
  try{
   const ref=cloudBase();
   await cloudDb.runTransaction(async tx=>{
    const snap=await tx.get(ref);
    if(!current()||sessionId!==epoch)return;
    const {patch}=merge(snap.data()?.privateProfileV1);
    if(Object.keys(patch).length)tx.set(ref,{privateProfileV1:patch},{merge:true});
   });
   if(current()&&sessionId===epoch&&!queued)status('ซิงก์โปรไฟล์แล้ว');
  }catch(e){if(sessionId===epoch)syncFailure(e)}
  finally{sending=false;if(queued&&current())push()}
 }
 function listen(){
  if(!current())return;
  const epoch=++sessionId;
  clearTimeout(retry);stopProfile?.();
  if(!navigator.onLine)return status('ออฟไลน์ · รอซิงก์โปรไฟล์');
  status('กำลังตรวจสอบโปรไฟล์…');
  try{
   stopProfile=cloudBase().onSnapshot({includeMetadataChanges:true},snap=>{
    if(!current()||epoch!==sessionId||snap.metadata.hasPendingWrites||snap.metadata.fromCache)return;
    try{
     if(applyRemote(snap.data()?.privateProfileV1))push();
     else status('ซิงก์โปรไฟล์แล้ว');
    }catch(e){syncFailure(e)}
   },syncFailure);
  }catch(e){syncFailure(e)}
 }
 function startProfile(){
  window.addEventListener('online',listen);
  window.addEventListener('offline',listen);
  window.addEventListener('pageshow',e=>{if(e.persisted)listen()});
  el('profileRetry').onclick=listen;
  listen();
 }
 function apply(){
  el('profileOpen').replaceChildren(avatar(me));
  el('inspector').readOnly=true;el('inspector').value=me.name;
  el('inspector').placeholder='แตะเพื่อตั้งชื่อในโปรไฟล์';
 }
 // records is the signed-in account's private store. Older rows predate inspectorUid.
 // A one-time snapshot, never a standing permission for future inspections.
 let bulkBusy=false;
 const mine=r=>!r.inspectorUid||r.inspectorUid===user.uid;
 const ownRows=()=>records.filter(r=>mine(r)&&visibleRecord(r));
 function showSharedCount(){
  el('sharedTotal').textContent='แชร์อยู่ '+shared.size+' รายการ';
  el('stopAll').hidden=!shared.size;
 }
 function reportData(r,image,gps){
  return {audience:'verified',shared:true,consentId:r.id,uid:user.uid,id:r.id,
   project:projectName(r.projectId),pole:r.pole,unit:r.insulatorId||'',date:r.date,
   damage:r.damage,dirt:r.dirt,percent:r.percent,demo:!!r.demo||r.modelVersion==='DEMO',
   image,lat:gps?Number(r.gps.lat):null,lng:gps?Number(r.gps.lng):null};
 }
 async function bulk(remove){
  if(bulkBusy||!current())return;
  const notify=text=>el('bulkStatus').textContent=text;
  if(!navigator.onLine)return notify('กรุณาออนไลน์ก่อนเปลี่ยนการแชร์');
  if(!remove&&!me.name.trim())return notify('กรุณาบันทึกชื่อในโปรไฟล์ก่อน');
  const photos=el('allImages').checked,points=el('allPoints').checked;
  bulkBusy=true;
  const controls=['shareAll','stopAll','allImages','allPoints'].map(el);
  controls.forEach(b=>b.disabled=true);
  let done=0;
  try{
   notify('กำลังตรวจสอบประวัติในบัญชี…');
   await syncOwner();
   if(!current()||!el('profileDialog').open)return;
   if(remove){
    const targets=[...shared].map(id=>({id}));
    if(!targets.length)return notify('ยังไม่มีรายการที่แชร์');
    if(!confirm('หยุดแชร์ผลตรวจทั้ง '+targets.length+' รายการ รวมรูปและพิกัดที่แนบไว้ใช่ไหม? ประวัติส่วนตัวและการค้นหาโปรไฟล์จะคงเดิม'))return notify('ยกเลิกแล้ว');
    await revoke(targets);
    return notify('หยุดแชร์ผลตรวจทั้งหมดแล้ว');
   }
   // Check historical rows against this account's private Firestore path.
   const saved=await cloudBase().collection('inspections').get(server);
   if(!current()||!el('profileDialog').open)return;
   const byId=new Map(saved.docs.map(d=>[d.id,d.data()]));
   const rows=ownRows();
   if(!rows.length)return notify('ยังไม่มีผลตรวจในบัญชีนี้');
   const valid=rows.every(r=>{
    const s=byId.get(r.id);
    return s&&s.id===r.id&&mine(s)&&s.date===r.date&&s.projectId===r.projectId&&s.pole===r.pole;
   });
   if(!valid)return notify('มีรายการที่ยังไม่ตรงกับข้อมูลในบัญชี กรุณารอซิงก์แล้วลองใหม่');
   const account=publicFields({checked:true});
   const legacy=rows.filter(r=>!r.inspectorUid).length;
   const photoFor=r=>photos&&(r.image||byId.get(r.id).image);
   const withGPS=r=>points&&hasPoleGPS(r.gps);
   const summary=['แชร์ผลตรวจ '+rows.length+' รายการ รวมผลจำลอง '+rows.filter(r=>r.demo||r.modelVersion==='DEMO').length+' รายการ',
    'ผู้ใช้ที่ยืนยันอีเมลทุกคน รวมถึงคนนอกหน่วยงาน จะเห็นชื่อ '+account.name+' รูปโปรไฟล์ ตำแหน่ง หน่วยงาน ชื่อโครงการ รหัสเสาและลูกถ้วย วันเวลา และผลตรวจ',
    'แนบภาพ '+rows.filter(photoFor).length+' รายการ · พิกัด '+rows.filter(withGPS).length+' รายการ',
    'แทนที่รายการเดิมที่ตรงกันตามตัวเลือกนี้ ไม่แชร์รายการในอนาคต',
    legacy?'รวม '+legacy+' รายการเก่าที่ไม่มีรหัสบัญชีผู้ตรวจ ยืนยันว่าคุณเป็นผู้ตรวจและมีสิทธิ์แชร์ทุกรายการหรือไม่?':'ยืนยันการแชร์ทั้งหมดหรือไม่?'];
   if(!confirm(summary.join('\n\n')))return notify('ยกเลิกแล้ว ยังไม่ได้เปลี่ยนการแชร์');
   const payload=[];
   for(const r of rows){
    const src=photoFor(r);
    let image='';
    if(src){
     if(!/^data:image\/(jpeg|png|webp);base64,/i.test(src))throw Error('photo');
     try{image=await thumbnail(src,800)}catch{image=await thumbnail(src,480)}
    }
    payload.push(reportData(r,image,withGPS(r)));
   }
   // Keep each write below the Firestore request limit, including photos.
   while(done<payload.length){
    const part=[];
    let bytes=0;
    for(let i=done;i<payload.length&&part.length<350&&bytes<6000000;i++){
     part.push(payload[i]);bytes+=payload[i].image.length+5000;
    }
    notify('กำลังแชร์ '+done+' / '+payload.length+' รายการ…');
    await cloudDb.runTransaction(async tx=>{
     if(!current()||!navigator.onLine||!rows.every(r=>records.includes(r)&&visibleRecord(r)))throw Error('changed');
     tx.set(profile(),account);
     for(const data of part)tx.set(doc(data),data);
    });
    for(const data of part)shared.add(data.id);
    done+=part.length;remember();
   }
   notify('แชร์แล้ว '+done+' รายการ · ผู้ดูสามารถกดรีเฟรชที่ประวัติของผู้อื่น');
  }catch(e){
   notify((done?'สำเร็จแล้ว '+done+' รายการ · ':'')+(e.message==='changed'?'ประวัติเปลี่ยนไป กรุณาตรวจสอบแล้วลองใหม่':reason(e)));
  }finally{
   bulkBusy=false;controls.forEach(b=>b.disabled=false);showSharedCount();
  }
 }
 function updateStats(){
  if(!current())return;
  const sites=new Set(),poles=new Set();
  let total=0,damaged=0,demos=0;
  for(const r of records){
   if(!mine(r)||!visibleRecord(r))continue;
   const project=r.projectId||'legacy',pole=String(r.pole??'').trim().toLowerCase();
   if(project!=='legacy')sites.add(project);
   if(pole)poles.add(JSON.stringify([project,pole]));
   total++;
   if(r.damage>0)damaged++;
   if(r.demo||r.modelVersion==='DEMO')demos++;
  }
  const counts=el('myCounts');
  counts.textContent=sites.size+' โครงการ · '+poles.size+' เสา · ตรวจ '+total+' ครั้ง · พบความเสียหาย '+damaged+' ครั้ง';
  if(demos)counts.append(node('div','รวมผลจำลอง '+demos+' ครั้ง'));
 }
 const directory=()=>cloudDb.collection('userDirectory');
 let entries=new Map(),readVersion=0,writing=false;
 function lockEntry(){
  el('publishEntry').disabled=el('listStaff').disabled=true;
  el('hideEntry').hidden=el('retryEntry').hidden=true;
 }
 async function readEntry(){
  if(writing)return;
  const token=++readVersion;
  lockEntry();
  const state=el('directoryState');
  state.textContent='กำลังตรวจสอบสถานะ…';
  try{
   const snap=await directory().doc(user.uid).get(server);
   if(!current()||token!==readVersion)return;
   const info=snap.data();
   el('listStaff').checked=!!info?.staff;
   el('listStaff').disabled=el('publishEntry').disabled=false;
   el('publishEntry').textContent=info?'อัปเดตรายชื่อ':'เปิดให้ค้นหา';
   el('hideEntry').hidden=!info;
   state.textContent=info?'เปิดให้ค้นหาแล้ว · '+info.name+(info.staff?' · แสดงรหัส '+info.staff:' · ซ่อนรหัสพนักงาน'):'ปิดการค้นหาอยู่';
  }catch{
   if(token===readVersion){state.textContent='ตรวจสอบสถานะไม่ได้ กรุณาเชื่อมต่อแล้วลองใหม่';el('retryEntry').hidden=false}
  }
 }
 async function changeEntry(remove){
  if(writing||!current())return;
  const state=el('directoryState'),ref=directory().doc(user.uid);
  const {name,role,office,avatar,staff}=me;
  const data={listed:true,name,role,office,avatar};
  if(!remove){
   if(!name.trim()||photo!==draft.avatar||Object.entries(fields).some(([k,id])=>id&&el(id).value.trim()!==draft[k]))
    return state.textContent='กรุณาบันทึกโปรไฟล์ก่อน แล้วเปิดหน้านี้อีกครั้ง';
   if(el('listStaff').checked){
    if(!staff)return state.textContent='กรุณาบันทึกรหัสพนักงานก่อน หรือเอาเครื่องหมายออก';
    data.staff=staff;
   }
   if(!confirm('ให้ผู้ใช้ที่ยืนยันอีเมลทุกคน รวมถึงคนนอกหน่วยงาน ค้นหาและเห็นข้อมูลนี้หรือไม่?\n'+[name,role,office,avatar?'รูปโปรไฟล์':'',data.staff?'รหัสพนักงาน '+staff:'ซ่อนรหัสพนักงาน'].filter(Boolean).join(' · ')))return;
  }
  if(!navigator.onLine)return state.textContent='กรุณาออนไลน์ก่อนเปลี่ยนสถานะ';
  writing=true;readVersion++;lockEntry();state.textContent='กำลังบันทึก…';
  try{
   await cloudDb.runTransaction(async tx=>{
    if(!current())throw Error('blocked');
    if(remove)tx.delete(ref);else tx.set(ref,data);
   });
   writing=false;await readEntry();
  }catch{
   writing=false;state.textContent='เปลี่ยนสถานะไม่สำเร็จ กรุณาตรวจสอบอีกครั้ง';el('retryEntry').hidden=false;
  }
 }
 function open(){
  draft={...me};
  if(!bulkBusy){
   el('allImages').checked=el('allPoints').checked=false;
   el('bulkPanel').open=false;
   el('bulkStatus').textContent='';
   el('sharedTotal').textContent='ตรวจสอบการแชร์…';
   syncOwner().catch(()=>{el('sharedTotal').textContent='ตรวจสอบยอดแชร์ไม่ได้'});
  }
  el('accountName').textContent=me.name||'ตั้งชื่อผู้ตรวจสอบ';
  updateStats();
  el('myAccount').textContent=user.email+' · '+(user.emailVerified?'ยืนยันแล้ว':'ยังไม่ยืนยัน');
  for(const [id,v] of Object.entries({myName:me.name,myRole:me.role,myOffice:me.office,staffCode:me.staff,myPhone:me.phone}))el(id).value=v||'';
  photo=me.avatar;el('avatarPreview').replaceChildren(avatar(me));el('avatarFile').value='';
  el('profileMessage').textContent='';el('profileDialog').showModal();readEntry();
 }
 function init(u){
  user=u;key='surveyProfile:'+u.uid;
  me={name:u.displayName||'',role:'',office:'',avatar:'',staff:'',phone:''};
  try{readLocal();shared=new Set(JSON.parse(localStorage.getItem(key+':verifiedShares')||'[]'))}catch{}
  apply();startProfile();
  el('shareAll').onclick=()=>bulk(false);
  el('stopAll').onclick=()=>bulk(true);
  el('publishEntry').onclick=()=>changeEntry(false);
  el('hideEntry').onclick=()=>changeEntry(true);
  el('retryEntry').onclick=readEntry;
  document.addEventListener('surveycountschange',()=>{if(el('profileDialog').open)updateStats()});
  // Recover the owner's sharing state on a different browser without importing other accounts' private data.
  syncOwner().catch(()=>{});
  el('profileOpen').onclick=el('inspector').onclick=open;
  el('removeAvatar').onclick=()=>{photo='';el('avatarFile').value='';el('avatarPreview').replaceChildren(avatar({...me,avatar:''}))};
  el('avatarFile').onchange=async e=>{
   const file=e.target.files[0];if(!file)return;
   const url=URL.createObjectURL(file);
   const saveButton=el('profileForm').querySelector('button.btn:not([type])');saveButton.disabled=true;
   try{photo=await thumbnail(url,140);el('avatarPreview').replaceChildren(avatar({...me,avatar:photo}))}
   catch{el('profileMessage').textContent='อ่านภาพไม่ได้ กรุณาเลือกภาพใหม่'}
   finally{URL.revokeObjectURL(url);saveButton.disabled=false}
  };
  el('profileForm').onsubmit=async e=>{
   e.preventDefault();const name=el('myName').value.trim();
   if(!name){el('profileMessage').textContent='กรุณาระบุชื่อ';return}
   const updated={name,avatar:photo,role:el('myRole').value.trim(),office:el('myOffice').value.trim(),staff:el('staffCode').value.trim(),phone:el('myPhone').value.trim()};
   if(!current())return;
   const times={...stamps},values={...me};
   for(const field of names){
    if(updated[field]!==draft[field]||(field==='name'&&times.name===undefined)){
     times[field]=Math.max(Date.now(),(times[field]||0)+1);
     values[field]=updated[field];
    }
   }
   try{cache(values,times)}catch{el('profileMessage').textContent='บันทึกไม่ได้ กรุณาตรวจพื้นที่ในเครื่อง';return}
   me=values;stamps=times;apply();el('profileDialog').close();push();
   if(shared.size)alert('บันทึกข้อมูลส่วนตัวแล้ว หากต้องการเปลี่ยนโปรไฟล์ที่คนอื่นเห็น ให้กดอัปเดตการแชร์จากรายการที่แชร์ไว้')
  };
  el('mine').onclick=()=>tab(false);el('others').onclick=()=>tab(true);
  el('byTime').onclick=()=>view('time');el('byPerson').onclick=()=>view('person');
  el('peopleSearch').oninput=el('peopleDate').onchange=()=>{selected='';render()};
  el('peopleReset').onclick=()=>{el('peopleSearch').value=el('peopleDate').value=selected='';render()};
  el('peopleReload').onclick=reload;
 }
 function tab(other){
  el('teamHistory').hidden=!other;el('personalHistory').hidden=other;
  el('others').classList.toggle('chosen',other);el('mine').classList.toggle('chosen',!other);
  if(other)reload();else{generation++;list=[];profiles.clear();entries.clear();el('peopleList').replaceChildren();showHistory()}
 }
 async function syncOwner(){
  await allowed();
  const rows=await reports().where('audience','==','verified').where('shared','==',true).where('uid','==',user.uid).get(server);
  const saved=rows.empty||el('profileDialog').open?null:await profile().get(server);
  shared=new Set(rows.docs.map(d=>d.data().id));remember();
  if(current()&&saved?.exists&&!Object.keys(stamps).length&&!localStorage.getItem(key)&&!el('profileDialog').open){
   const {name,role,office,avatar}=saved.data();
   me={...me,name,role,office,avatar};apply();
  }
 }
 async function allowed(){
  if(!cloudDb||!user.emailVerified||cloudAuth.currentUser?.uid!==user.uid)throw Error('blocked');
 }
 function reason(e){
  if(e.message==='photo')return 'รูปใหญ่เกินไป กรุณาแชร์โดยไม่แนบภาพ';
  if(e.message==='blocked'||e.code==='permission-denied')return 'กรุณายืนยันอีเมลแล้วเข้าสู่ระบบใหม่ หากยังไม่สำเร็จให้ติดต่อผู้ดูแล';
  return 'เชื่อมต่อข้อมูลที่แชร์ไม่ได้ กรุณาลองอีกครั้ง';
 }
 function remember(){showSharedCount();try{localStorage.setItem(key+':verifiedShares',JSON.stringify([...shared]))}catch{}}
 async function revoke(rows){
  for(let i=0;i<rows.length;i+=400){
   const batch=cloudDb.batch();
   const part=rows.slice(i,i+400);
   for(const r of part)batch.delete(doc(r));
   await batch.commit();
   for(const r of part)shared.delete(r.id);
   remember();
  }
  if(!shared.size){
   try{
    const remaining=await reports().where('audience','==','verified').where('shared','==',true).where('uid','==',user.uid).limit(1).get(server);
    if(remaining.empty)await profile().delete();
   }catch{}
  }
 }
 async function beforeTrash(rows){
  if(bulkBusy){alert('กรุณารอให้การแชร์เสร็จก่อนลบ');throw Error('busy')}
  const sent=rows.filter(r=>mine(r)&&shared.has(r.id));
  if(!sent.length)return;
  try{await revoke(sent)}catch(e){alert('ยังหยุดแชร์ไม่ได้ กรุณาเชื่อมต่ออินเทอร์เน็ตก่อนลบ');throw e}
 }
 function attach(box,r){
  if(!r.inspectorUid||r.inspectorUid!==user.uid){
   if(!r.inspectorUid&&shared.has(r.id)){
    const undo=button('หยุดแชร์รายการนี้',async()=>{
     try{await revoke([r]);undo.replaceWith(node('p','หยุดแชร์แล้ว','note'))}catch(e){alert(reason(e))}
    },'btn light');box.append(undo);
   }else if(!r.inspectorUid)box.append(button('แชร์ประวัติเก่าจากโปรไฟล์ของฉัน',()=>{open();el('bulkPanel').open=true},'btn light'));
   return;
  }
  const bio=button('',open,'personLink');bio.append(identity(me,'โปรไฟล์ของฉัน'));box.prepend(bio);
  const details=node('details'),status=node('p','','note');
  details.append(node('summary','แชร์กับผู้ใช้ที่ยืนยันอีเมลทุกคน'));
  
  function option(label){
   const l=node('label','','shareOption'),input=node('input');input.type='checkbox';
   l.append(input,document.createTextNode(label));details.append(l);return input;
  }
  const image=r.image?option('แนบภาพผลตรวจ'):null;
  const point=hasPoleGPS(r.gps)?option('แนบพิกัดเสาให้ผู้ใช้ที่ยืนยันอีเมลทุกคนเห็น'):null;
  const consent=option('ยินยอมให้ผู้ใช้ที่ยืนยันอีเมลทุกคนเห็นโปรไฟล์และผลตรวจเฉพาะรายการนี้');
  consent.checked=false;consent.autocomplete='off';
  const send=button('แชร์ผลตรวจ',async()=>{
   if(!consent.checked)return;
   if(!me.name){open();return}
   if(!confirm('แชร์โปรไฟล์ของคุณ ชื่อโครงการ รหัสเสาและลูกถ้วย วันเวลา และผลตรวจครั้งนี้กับผู้ใช้ที่ยืนยันอีเมลทุกคนหรือไม่?'))return;
   consent.disabled=true;send.disabled=true;stop.disabled=true;
   const previouslyShared=shared.has(r.id);
   try{
    await allowed();
    const data=reportData(r,image?.checked?await thumbnail(r.image,800):'',point?.checked&&hasPoleGPS(r.gps));
    if(!records.some(x=>x.id===r.id)||!projectExists(r.projectId))throw Error('missing');
    shared.add(r.id);remember();
    const batch=cloudDb.batch();batch.set(profile(),publicFields(consent));batch.set(doc(r),data);await batch.commit();
    status.textContent='แชร์แล้ว';stop.hidden=false;send.textContent='อัปเดตการแชร์';
   }catch(e){if(!previouslyShared){shared.delete(r.id);try{remember()}catch{}}status.textContent=reason(e)}
   finally{consent.checked=false;consent.disabled=false;send.disabled=true;stop.disabled=false}
  },'btn');
  send.disabled=true;
  consent.onchange=()=>{send.disabled=!consent.checked};
  const stop=button('หยุดแชร์',async()=>{
   try{await revoke([r]);stop.hidden=true;send.textContent='แชร์ผลตรวจ';status.textContent='หยุดแชร์แล้ว'}
   catch(e){status.textContent=reason(e)}
  },'btn light');
  stop.hidden=!shared.has(r.id);
  if(!stop.hidden){send.textContent='อัปเดตการแชร์';status.textContent='เลือกภาพและพิกัดใหม่ก่อนอัปเดต'}
  details.append(send,stop,status);box.querySelector('.deleteButton').before(details);
 }
 async function reload(){
  const token=++generation;list=[];profiles.clear();entries.clear();selected='';el('peopleList').replaceChildren();
  notice='กำลังโหลดประวัติที่แชร์…';el('peopleStatus').textContent=notice;
  try{
   await allowed();
   const [p,r,directoryRows]=await Promise.all([cloudDb.collection('verifiedProfiles').where('audience','==','verified').where('shared','==',true).get(server),reports().where('audience','==','verified').where('shared','==',true).get(server),directory().where('listed','==',true).get(server)]);
   if(token!==generation)return;
   entries=new Map(directoryRows.docs.filter(d=>d.id!==user.uid).map(d=>[d.id,d.data()]));
   profiles=new Map(p.docs.map(d=>[d.id,d.data()]));
   list=r.docs.map(d=>d.data()).sort(newestFirst).filter(x=>x.uid!==user.uid&&profiles.has(x.uid));
   notice='';render();
  }catch(e){if(token===generation){notice=reason(e);el('peopleStatus').textContent=notice}}
 }
 function view(m){
  el('peopleSearch').placeholder=m==='person'?'ชื่อ นามสกุล รหัสพนักงาน หรือหน่วยงาน':'ชื่อผู้ตรวจ หน่วยงาน โครงการ รหัสเสา หรือลูกถ้วย';
  selected='';mode=m;el('byTime').classList.toggle('chosen',m==='time');el('byPerson').classList.toggle('chosen',m==='person');render();
 }
 const day=s=>{const d=new Date(s);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
 function render(){
  const root=el('peopleList');root.replaceChildren();
  if(notice){el('peopleStatus').textContent=notice;return}
  const q=el('peopleSearch').value.trim().toLowerCase(),date=el('peopleDate').value;
  if(mode==='person'&&!selected){
   const sorted=[...entries].sort((a,b)=>a[1].name.localeCompare(b[1].name,'th'));
   for(const [uid,p] of sorted){
    if(![p.name,p.role,p.office,p.staff].some(v=>v&&v.toLowerCase().includes(q))&&q)continue;
    const rows=list.filter(r=>r.uid===uid&&(!date||day(r.date)===date));
    if(date&&!rows.length)continue;
    const card=node('div','','card');
    card.append(bio(uid,rows.length?'แชร์ '+rows.length+' ครั้ง · ล่าสุด '+dateText(rows[0].date):'ยังไม่มีผลตรวจที่แชร์'));root.append(card);
   }
   el('peopleStatus').textContent=root.childElementCount?'พบ '+root.childElementCount+' บัญชี':date?'ไม่พบรายการ ลองล้างวันที่ตรวจ':'ไม่พบผู้ใช้ที่เปิดให้ค้นหา';
   return;
  }
  const matches=list.filter(r=>{
   const p=profiles.get(r.uid);
   return (!selected||r.uid===selected)&&(!date||day(r.date)===date)&&(mode==='person'||[p.name,p.office,p.role,r.project,r.pole,r.unit,day(r.date)].join(' ').toLowerCase().includes(q));
  });
  const groups=new Set(matches.map(r=>r.uid));
  el('peopleStatus').textContent=matches.length?groups.size+' ผู้ตรวจ · '+matches.length+' รายการที่แชร์':'ไม่พบผลตรวจที่แชร์ตรงกับรายการนี้';
  if(selected){
   const all=list.filter(r=>r.uid===selected),card=node('div','','card');
   card.append(button('← ย้อนกลับ',()=>{selected='';render()}),identity(mode==='person'?entries.get(selected):profiles.get(selected),'แชร์ทั้งหมด '+all.length+' ครั้ง · พบความเสียหาย '+all.filter(r=>r.damage>0).length+' ครั้ง'));
   root.append(card);
  }
  function bio(uid,detail){
   const b=button('',()=>{selected=uid;render();window.scrollTo(0,0)},'personLink');b.append(identity(mode==='person'?entries.get(uid):profiles.get(uid),detail));return b;
  }
  for(const r of matches){
   const card=node('article','','card');
   if(!selected)card.append(bio(r.uid,dateText(r.date)));else card.append(node('small',dateText(r.date)));
   card.append(node('h3',r.project),node('div','เสา '+r.pole+' · ลูกถ้วย '+r.unit),node('p',(r.demo?'ผลจำลอง · ':'')+'เสียหาย '+r.damage+'/5 · คราบ '+r.dirt+'/3 · พื้นที่ '+r.percent+'%','note'));
   if(r.image?.startsWith('data:image/jpeg;base64,')){const img=node('img','','sharedPhoto');img.alt='ภาพผลตรวจ';img.loading='lazy';img.src=r.image;card.append(img)}
   if(isValidCoordinate(r.lat,r.lng)){
    const a=node('a','ดูตำแหน่งบนแผนที่');a.href='https://www.google.com/maps/search/?api=1&query='+r.lat+','+r.lng;a.target='_blank';a.rel='noopener noreferrer';card.append(a);
   }
   root.append(card);
  }
 }
 return {init,open,name:()=>me.name,attach,beforeTrash,revisit:()=>{if(!el('teamHistory').hidden)reload()}};
})();
