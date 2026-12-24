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
 const notice=make('div','','note');notice.hidden=true;menu.after(notice);
 let session=0,view=0,owner;
 // Only after the server-only admin check. The transaction must also pass
 // Firestore's admin-only staffApprovals write rule. Never use a selected UID.
 async function ensureStaff(user,ticket){
  const current=()=>ticket===session&&owner===user&&cloudAuth.currentUser===user;
  if(!current())return;
  const ref=db.collection('staffApprovals').doc(user.uid);
  try{
   await db.runTransaction(async tx=>{
    const snap=await tx.get(ref);
    if(!current())throw Error('session');
    if(snap.data()?.active!==true)tx.set(ref,{active:true},{merge:true});
   });
   if(current())notice.hidden=true;
  }catch(e){
   if(!current())return;
   notice.replaceChildren(make('small','เปิดสิทธิ์โครงการร่วมไม่สำเร็จ · '+errorText(e)),
    button('ลองอีกครั้ง',()=>ensureStaff(user,ticket),'light'));
   notice.hidden=false;
  }
 }
 const valid=t=>panel.open&&t===view&&owner&&owner===cloudAuth.currentUser;
 const clear=()=>{view++;body.replaceChildren();panel.scrollTop=0};
 panel.addEventListener('close',clear);
 async function check(user){
  const ticket=++session;
  owner=null;menu.hidden=true;notice.hidden=true;if(panel.open)panel.close();clear();
  if(!user?.emailVerified)return;
  try{
   await db.collection('staffApprovals').limit(1).get(server);
   if(ticket===session&&cloudAuth.currentUser===user){owner=user;menu.hidden=false;await ensureStaff(user,ticket)}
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
  const roles=make('div'),rows=make('div');
  body.append(roles,make('small','สิทธิ์เจ้าหน้าที่ใช้กับโครงการร่วมที่ตรวจสถานะอนุมัติ'),make('h3','ผลตรวจส่วนตัวบนคลาวด์'),rows);
  const results=base.collection('inspections'),catalog=new Map();
  let step=0;
  const live=k=>valid(t)&&k===step;
  function begin(){rows.replaceChildren();panel.scrollTop=0;return ++step}
  function retry(e,fn){rows.append(make('small',errorText(e)),button('ลองอีกครั้ง',fn,'light'))}
  async function projectsList(){
   const k=begin();rows.append(make('small','กำลังโหลดโครงการ…'));
   try{
    const snap=await base.collection('projects').get(server);
    if(!live(k))return;
    catalog.clear();rows.replaceChildren();
    for(const d of snap.docs){
     const p=d.data();catalog.set(d.id,p);
     const b=button('โครงการ '+(p.name||d.id)+' ›',()=>polesList(d.id),'row');
     b.append(make('small',p.office||d.id));rows.append(b);
    }
    if(!catalog.size)rows.append(make('small','ยังไม่มีโครงการบนคลาวด์'));
    rows.append(button('ค้นหาผลตรวจที่ไม่มีโครงการ',()=>polesList(null),'light'));
   }catch(e){if(live(k)){rows.replaceChildren();retry(e,projectsList)}}
  }
  async function polesList(pid){
   const k=begin(),groups=new Map(),name=pid===null?'ผลตรวจที่ไม่มีโครงการ':catalog.get(pid)?.name||pid;
   const list=make('div'),msg=make('small','กำลังค้นหาเสา…');
   rows.append(button('‹ โครงการทั้งหมด',projectsList,'light'),make('strong',name),list,msg);
   const poleName=r=>String(r.pole||'ไม่ระบุเสา').trim();
   function group(project,pole){
    const key=JSON.stringify([project,pole]);
    if(!groups.has(key))groups.set(key,{project,pole,refs:[]});
    return groups.get(key);
   }
   function showPoles(){
    if(!live(k))return;
    list.replaceChildren();
    for(const g of [...groups.values()].sort((a,b)=>a.pole.localeCompare(b.pole,'th',{numeric:true}))){
     const b=button('เสา '+g.pole+' ›',()=>photos(g),'row');
     b.append(make('small',(pid===null?(g.project||'ไม่ระบุโครงการ')+' · ':'')+g.refs.length+' ผลตรวจ'));list.append(b);
    }
    msg.textContent=groups.size?'เลือกเสาเพื่อดูภาพลูกถ้วย':'ยังไม่มีเสาหรือผลตรวจในโครงการนี้';
   }
   function photos(g){
    const page=begin(),cards=make('div'),more=button('ดูผลตรวจเพิ่ม',next,'light');
    rows.append(button('‹ '+name,()=>polesList(pid),'light'),make('strong','เสา '+g.pole),cards,more);
    if(!g.refs.length)cards.append(make('small','ยังไม่มีผลตรวจสำหรับเสานี้'));
    let offset=0;
    async function next(){
     more.disabled=true;
     while(offset<g.refs.length){
      if(!live(page))return;
      const ref=g.refs[offset];
      try{
       const d=await ref.get(server);
       if(!live(page))return;
       if(d.exists&&(d.data().projectId||'')===g.project&&poleName(d.data())===g.pole)cards.append(record(d,t));
       offset++;
       if(offset%3===0)break;
      }catch(e){if(live(page)){more.textContent=errorText(e)+' · ลองอีกครั้ง';more.disabled=false}return}
     }
     more.hidden=offset>=g.refs.length;more.disabled=false;more.textContent='ดูผลตรวจเพิ่ม';
    }
    next();
   }
   try{
    if(pid!==null){
     const pins=await base.collection('poles').where('projectId','==',pid).get(server);
     if(!live(k))return;
     for(const pin of pins.docs)group(pid,poleName(pin.data()));
    }
    const query=pid===null?results:results.where('projectId','==',pid);
    let last;
    do{
     const snap=await (last?query.startAfter(last):query).limit(3).get(server);
     if(!live(k))return;
     for(const d of snap.docs){
      const r=d.data(),project=r.projectId||'';
      if(pid===null&&catalog.has(project))continue;
      group(project,poleName(r)).refs.unshift(d.ref);
     }
     last=snap.size===3?snap.docs[2]:null;
     msg.textContent='กำลังรวบรวมผลตรวจ · พบ '+groups.size+' เสา';
    }while(last);
    showPoles();
   }catch(e){if(live(k)){msg.textContent='';retry(e,()=>polesList(pid))}}
  }
  projectsList();
  try{
   const s=await staff.get(server);if(!valid(t))return;
   const active=s.data()?.active===true;
   if(id===owner.uid){
    roles.textContent=active?'แอดมิน · เปิดสิทธิ์เจ้าหน้าที่อัตโนมัติแล้ว':'แอดมิน · รอเปิดสิทธิ์เจ้าหน้าที่อัตโนมัติ';
    return;
   }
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
  const wrap=a;
  a.append(make('strong','ลูกถ้วย '+(r.insulatorId||'ไม่ระบุรหัส')),make('small',(r.demo?'ผลจำลอง · ':'')+date));
  a.append(make('small','ผู้ตรวจ '+(r.inspector||'–')));
  if(/^data:image\/(jpeg|png|webp);base64,/i.test(r.image||'')){
   const img=make('img');img.src=r.image;img.loading='lazy';img.alt=label;a.append(img);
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
  a.append(status,notes,save,del,result);return wrap;
 }
})();
