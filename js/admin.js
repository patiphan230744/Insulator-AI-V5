'use strict';
// Firestore allows staffApprovals list only to the verified administrator.
// Individual staff can get their own document, so a single get is insufficient.
(()=>{
 if(!cloudAuth||!cloudDb)return;
 const server={source:'server'}, db=cloudDb;
 const make=(tag,text='',cls='')=>{
  const n=document.createElement(tag);n.textContent=text;n.className=cls;return n;
 };
 const button=(label,action,cls='')=>{
  const b=make('button',label,cls);b.type='button';b.onclick=action;return b;
 };
 const menu=button('จัดการระบบ  ›',()=>openPanel());
 menu.id='adminEntry';menu.hidden=true;
 document.querySelector('#settings h2').after(menu);
 const panel=make('dialog');panel.id='adminPanel';panel.setAttribute('aria-label','จัดการระบบ');
 const head=make('div','','bar'),body=make('div'),title=make('strong','จัดการระบบ');
 head.append(title,button('ปิด',()=>panel.close(),'light'));
 panel.append(head,body);document.body.append(panel);
 const style=make('style',`
 #adminEntry[hidden]{display:none!important}
 #adminEntry{background:#104b98;color:white;width:100%;text-align:left;padding:13px 16px;margin:0 0 10px;border-radius:14px}
 #adminPanel{padding:0;margin:auto;width:min(94vw,510px);max-height:88dvh;overflow-y:auto;color:#143254;font-size:15px}
 #adminPanel>div{padding:14px}
 #adminPanel .bar{position:sticky;top:0;z-index:1;background:#eff6ff;display:flex;align-items:center;justify-content:space-between;gap:8px}
 #adminPanel button{width:100%;margin:5px 0;min-height:44px;background:#0b55ad;color:white;padding:10px 12px;border:0;border-radius:12px;overflow-wrap:anywhere;white-space:normal}
 #adminPanel .light{background:#e6f0ff;color:#134889}
 #adminPanel .bar button{width:auto;margin:0;background:white}
 #adminPanel .danger{background:#fff1f1;color:#a02027}
 #adminPanel .row{text-align:left;background:#f5f8fd;color:#17355d;border:1px solid #dae6f4}
 #adminPanel small{display:block;font-size:12px;color:#536883;font-weight:400}
 #adminPanel article{border-top:1px solid #d6e3f5;margin-top:14px;padding-top:14px}
 #adminPanel img{width:100%;height:auto;border-radius:12px;display:block;margin:8px 0}
 #adminPanel input,#adminPanel textarea,#adminPanel select{width:100%;box-sizing:border-box;font-size:16px}
 #adminPanel [hidden]{display:none!important}
 `);document.head.append(style);
 let session=0,view=0,owner;
 const valid=t=>panel.open&&t===view&&owner&&owner===cloudAuth.currentUser;
 const clear=()=>{view++;body.replaceChildren();panel.scrollTop=0};
 panel.addEventListener('close',clear);
 async function check(user){
  const ticket=++session;
  owner=null;menu.hidden=true;if(panel.open)panel.close();clear();
  if(!user?.emailVerified)return;
  try{
   await db.collection('staffApprovals').limit(1).get(server);
   if(ticket===session&&cloudAuth.currentUser===user){owner=user;menu.hidden=false}
  }catch{/* Denied or offline: keep closed. */}
 }
 cloudAuth.onIdTokenChanged(check);
 window.addEventListener('online',()=>check(cloudAuth.currentUser));
 window.addEventListener('pagehide',()=>check(null));
 window.addEventListener('pageshow',e=>{if(e.persisted)check(cloudAuth.currentUser)});
 function openPanel(){
  if(!owner||owner!==cloudAuth.currentUser)return;
  panel.showModal();directory();
 }
 function errorText(e){
  if(e?.message==='changed')return 'ข้อมูลเปลี่ยนแล้ว กรุณาโหลดใหม่';
  const code=String(e?.code||e?.name||'unknown').replace(/^firestore\//,'');
  const message={
   'permission-denied':'ไม่มีสิทธิ์อ่านหรือแก้ไขรายการนี้',
   'unauthenticated':'กรุณาเข้าสู่ระบบใหม่',
   'unavailable':'ติดต่อ Firestore ไม่ได้ชั่วคราว',
   'deadline-exceeded':'หมดเวลารอข้อมูล',
   'resource-exhausted':'ใช้ทรัพยากรหรือโควตาเกินกำหนด',
   'failed-precondition':'Firestore ยังไม่พร้อมสำหรับคำขอนี้',
   'invalid-argument':'รูปแบบคำขอไม่ถูกต้อง',
   'aborted':'คำขอถูกยกเลิก กรุณาลองอีกครั้ง'
  }[code];
  return (message||'เกิดข้อผิดพลาด')+' ('+code+')';
 }
 async function directory(){
  clear();const t=view;title.textContent='จัดการระบบ';
  body.append(make('small','บัญชีจาก Firestore · ค้นหาด้วยชื่อหรือเปิดด้วย UID'));
  const input=make('input');input.placeholder='ชื่อหรือ UID จาก Firebase';input.type='search';
  const list=make('div'),status=make('small','กำลังโหลดรายชื่อ…');
  const byId=button('เปิดด้วย UID',()=>{
   const id=input.value.trim();
   if(!/^[A-Za-z0-9_-]{20,128}$/.test(id))return alert('กรุณากรอก UID ให้ครบ');
   detail(id,'ตรวจสอบบัญชี');
  },'light');
  body.append(input,byId,status,list);
  try{
   const sets=await Promise.all(['users','userDirectory','staffApprovals'].map(c=>db.collection(c).get(server)));
   if(!valid(t))return;
   const names=new Map();
   for(const set of sets)for(const d of set.docs){
    const r=d.data();
    names.set(d.id,r.name||r.privateProfileV1?.name?.value||names.get(d.id)||'ไม่ระบุชื่อ');
   }
   const filter=()=>{
    list.replaceChildren();let count=0;
    for(const [id,name] of names){
     if(!(name+' '+id).toLowerCase().includes(input.value.trim().toLowerCase()))continue;
     const b=button(name,()=>detail(id,name),'row');
     b.append(make('small',id));list.append(b);count++;
    }
    status.textContent='พบ '+count+' บัญชีใน Firestore';
   };
   input.oninput=filter;filter();
  }catch(e){if(valid(t))status.textContent=errorText(e)}
 }
 async function detail(id,name){
  clear();const t=view;title.textContent='ข้อมูลผู้ใช้';
  body.append(button('‹ รายชื่อผู้ใช้',directory,'light'),make('h3',name),make('small',id));
  const staff=db.collection('staffApprovals').doc(id),base=db.collection('users').doc(id);
  const roles=make('div'),rows=make('div'),more=button('โหลดผลตรวจเพิ่ม',()=>page(),'light');
  body.append(roles,make('small','สิทธิ์เจ้าหน้าที่ใช้กับโครงการร่วมที่ตรวจสถานะอนุมัติ'),make('h3','ผลตรวจส่วนตัวบนคลาวด์'),rows);
  const notice=make('small');notice.setAttribute('role','status');
  body.append(notice,more);
  const results=base.collection('inspections');
  let last, simple=false, size=3;
  async function fetchPage(){
   let q=results;
   if(!simple)q=q.orderBy(firebase.firestore.FieldPath.documentId(),'desc');
   if(last)q=q.startAfter(last);
   return q.limit(size).get(server);
  }
  async function page(){
   if(!valid(t)||more.disabled)return;
   more.disabled=true;more.textContent='กำลังโหลด…';notice.textContent='';
   try{
    let snap;
    try{snap=await fetchPage()}
    catch(e){
     if(!valid(t))return;
     const code=String(e?.code||'').replace(/^firestore\//,'');
     if(['permission-denied','unauthenticated','unavailable','resource-exhausted'].includes(code))throw e;
     if(!last&&!simple){
      simple=true;
     }else if(size===1)throw e;
     size=1;
     snap=await fetchPage();
    }
    if(!valid(t))return;
    if(!last&&snap.empty)rows.append(make('p','ยังไม่มีผลตรวจบนคลาวด์'));
    for(const d of snap.docs){
     try{rows.append(record(d,t))}
     catch(e){rows.append(make('small','แสดงผลตรวจ '+d.id+' ไม่ได้ · '+errorText(e)))}
     last=d;
    }
    if(simple&&!snap.empty)notice.textContent='แสดงตามลำดับรหัสจากเก่าไปใหม่';
    more.hidden=snap.size<size;more.textContent='โหลดผลตรวจเพิ่ม';
   }catch(e){
    if(valid(t)){notice.textContent='โหลดผลตรวจไม่ได้ · '+errorText(e);more.textContent='ลองอีกครั้ง'}
   }finally{more.disabled=false}
  }
  page();
  try{
   const s=await staff.get(server);if(!valid(t))return;
   const active=s.data()?.active===true;
   const label=active?'ถอนสิทธิ์เจ้าหน้าที่':'อนุมัติเจ้าหน้าที่';
   const b=button(label,async()=>{
    if(!valid(t)||!confirm(label+' ให้ '+name+'\nUID '+id+' ?'))return;
    b.disabled=true;
    try{
     await db.runTransaction(async tx=>{
      const now=await tx.get(staff);
      if(!valid(t)||(now.data()?.active===true)!==active)throw Error('changed');
      tx.set(staff,{active:!active},{merge:true});
     });
     if(valid(t))detail(id,name);
    }catch(e){if(valid(t)){alert(errorText(e));b.disabled=false}}
   },active?'danger':'');
   roles.append(make('p',active?'อนุมัติแล้ว':'ยังไม่อนุมัติ'),b);
  }catch(e){if(valid(t))roles.textContent=errorText(e)}
 }
 // Compare stored fields only. Query and transaction snapshots can differ in metadata.
 function fingerprint(snap){
  return JSON.stringify(snap.data(),(_,v)=>v&&Object.getPrototypeOf(v)===Object.prototype?
   Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
 }
 function record(doc,t,saved=false){
  const r=doc.data(),a=make('article'),label='เสา '+(r.pole||'–')+' · '+(r.insulatorId||'–');
  const date=r.date?(typeof r.date.toDate==='function'?r.date.toDate():new Date(r.date)).toLocaleString('th-TH'):'ไม่ระบุวันที่';
  const wrap=make('div'),toggle=button('ลูกถ้วย '+(r.insulatorId||'ไม่ระบุรหัส')+' · เสา '+(r.pole||'–'),expand,'row');
  const hint=make('small');
  toggle.append(make('small',(r.demo?'ผลจำลอง · ':'')+date),hint);wrap.append(toggle,a);
  let image;
  function expand(){
   a.hidden=!a.hidden;
   toggle.setAttribute('aria-expanded',String(!a.hidden));
   hint.textContent=a.hidden?(image?'ดูภาพและรายละเอียด ›':'ดูรายละเอียด ›'):'ซ่อนรายละเอียด ▴';
   if(!a.hidden&&image&&!image.src)image.src=r.image;
  }
  a.append(make('small','ผู้ตรวจ '+(r.inspector||'–')));
  if(/^data:image\/(jpeg|png|webp);base64,/i.test(r.image||'')){
   const img=make('img');image=img;img.loading='lazy';img.alt=label;a.append(img);
  }else a.append(make('small','ไม่มีภาพบนคลาวด์'));
  a.append(make('p','เสียหาย '+(r.damage??'–')+' · สกปรก '+(r.dirt??'–')));
  if(r.gps)a.append(make('small','GPS '+r.gps.lat+', '+r.gps.lng));
  const status=make('select');
  for(const [v,label] of [['inspected','ตรวจแล้ว / รอยืนยัน'],['followup','ต้องตรวจซ้ำ'],['completed','ยืนยันผลแล้ว']])status.add(new Option(label,v));
  status.setAttribute('aria-label','สถานะงาน');
  if(!Array.from(status.options).some(o=>o.value===r.status))status.add(new Option('คงสถานะเดิม',''));
  status.value=r.status||'';
  const notes=make('textarea');notes.value=r.remarks||'';notes.placeholder='หมายเหตุ';notes.setAttribute('aria-label','หมายเหตุ');
  const result=make('small',saved?'บันทึกแล้ว':'');
  async function change(remove){
   const patch={remarks:notes.value.trim()};if(status.value)patch.status=status.value;
   if(!valid(t)||!confirm((remove?'ลบผลตรวจบนคลาวด์ถาวร':'บันทึกสถานะและหมายเหตุบนคลาวด์')+' · '+label+'?\nไม่เปลี่ยนสำเนาในเครื่องหรือที่แชร์ไว้ ข้อมูลที่ลบอาจซิงก์กลับจากเครื่องเดิม'))return;
   save.disabled=del.disabled=notes.disabled=status.disabled=true;
   try{
    await db.runTransaction(async tx=>{
     const fresh=await tx.get(doc.ref);
     if(!valid(t)||!fresh.exists||fingerprint(fresh)!==fingerprint(doc))throw Error('changed');
     if(remove)tx.delete(doc.ref);else tx.update(doc.ref,patch);
    });
    if(valid(t)){
     if(remove)wrap.replaceChildren(make('small',label+' · ลบจากคลาวด์แล้ว'));
     else {
      const latest=await doc.ref.get(server);
      if(valid(t)&&latest.exists)wrap.replaceWith(record(latest,t,true));
     }
    }
   }catch(e){if(valid(t)){result.textContent=errorText(e);save.disabled=del.disabled=notes.disabled=status.disabled=false}}
  }
  const save=button('บันทึกการแก้ไข',()=>change(false)),del=button('ลบผลตรวจบนคลาวด์',()=>change(true),'danger');
  a.append(status,notes,save,del,result);a.hidden=saved;expand();return wrap;
 }
})();
