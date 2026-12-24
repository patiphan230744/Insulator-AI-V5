'use strict';
(()=>{
 if(!cloudAuth||!cloudDb)return;
 const db=cloudDb,server={source:'server'},root=db.collection('sharedProjects');
 function el(tag,text='',cls=''){
  const n=document.createElement(tag);n.textContent=text;n.className=cls;return n;
 }
 function btn(text,fn,cls=''){
  const b=el('button',text,cls);b.type='button';b.onclick=fn;return b;
 }
 function input(label){
  const n=el('input');n.placeholder=label;n.setAttribute('aria-label',label);return n;
 }
 const menu=btn('โครงการร่วม  ›',()=>{if(allowed()){box.showModal();home()}},'btn');
 menu.id='teamEntry';menu.hidden=true;
 document.querySelector('#projectsPage h2').after(menu);
 const box=el('dialog'),top=el('div','','hdr'),title=el('strong'),main=el('div');
 box.id='teamBox';box.setAttribute('aria-label','โครงการร่วม');
 top.append(title,btn('ปิด',()=>box.close(),'light'));box.append(top,main);document.body.append(box);
 document.head.append(el('style',`
 #teamEntry[hidden],#teamBox [hidden]{display:none!important}
 #teamEntry{margin:0 0 12px;width:100%;text-align:left}
 #teamBox{margin:auto;width:min(94vw,510px);padding:0;max-height:88dvh;overflow:auto;color:#103762;overflow-wrap:anywhere}
 #teamBox>div{padding:14px}#teamBox .hdr{position:sticky;top:0;z-index:1;background:#eaf3ff;display:flex;align-items:center;justify-content:space-between;gap:8px}
 #teamBox button{width:100%;border:0;border-radius:12px;min-height:44px;background:#0c55ae;color:white;padding:10px 12px;margin:5px 0;white-space:normal;overflow-wrap:anywhere}
 #teamBox .light,#teamBox .row{background:#eef5ff;color:#17447e}
 #teamBox .row{text-align:left;border:1px solid #d5e4f6}
 #teamBox .hdr button{width:auto;background:white;margin:0}
 #teamBox small{display:block;font-weight:400;color:#466284;margin:5px 0}
 #teamBox input:not([type=checkbox]),#teamBox select{width:100%;font-size:16px;margin:5px 0}
 #teamBox label{display:flex;align-items:center;gap:8px;margin:10px 0}
 #teamBox input[type=checkbox]{width:20px;height:20px}
 #teamBox img{width:100%;height:auto;border-radius:12px}
 #teamBox article{padding:12px 0;border-top:1px solid #d5e4f6}
 `));
 let uid='',enabled=false,session=0,view=0,offStaff=()=>{},stops=[];
 const allowed=()=>enabled&&uid&&cloudAuth.currentUser?.uid===uid;
 const current=t=>t===view&&box.open&&allowed();
 function reset(){
  ++view;stops.splice(0).forEach(f=>f());main.replaceChildren();box.scrollTop=0;
 }
 function hide(){enabled=false;menu.hidden=true;reset();if(box.open)box.close()}
 function auth(user){
  const s=++session;offStaff();hide();uid=user?.uid||'';
  if(!user?.emailVerified)return;
  offStaff=db.collection('staffApprovals').doc(uid).onSnapshot({includeMetadataChanges:true},snap=>{
   if(s!==session)return;
   if(snap.metadata.fromCache||snap.metadata.hasPendingWrites||snap.data()?.active!==true){hide();return}
   enabled=true;menu.hidden=false;
  },()=>{if(s===session)hide()});
 }
 cloudAuth.onAuthStateChanged(auth);
 box.addEventListener('close',reset);
 window.addEventListener('pagehide',()=>auth(null));
 window.addEventListener('pageshow',e=>{if(e.persisted)auth(cloudAuth.currentUser)});
 const roles={owner:'เจ้าของ',editor:'ผู้ร่วมบันทึก',viewer:'ผู้ดูอย่างเดียว'};
 const err=e=>e.code==='permission-denied'?'กรุณาตรวจสิทธิ์เจ้าหน้าที่และสมาชิกโครงการ':e.hint||'ทำรายการไม่ได้ กรุณาลองอีกครั้ง ('+(e.code||e.name)+')';
 function fail(hint){throw Object.assign(Error(hint),{hint})}
 function start(name,back){
  reset();title.textContent=name;
  if(back)main.append(btn('‹ กลับ',back,'light'));
  return view;
 }
 function action(text,t,run){
  const b=btn(text,async()=>{
   if(!current(t)||b.disabled)return;
   b.disabled=true;
   try{await run()}catch(e){if(current(t))alert(err(e))}
   finally{b.disabled=false}
  });return b;
 }
 function home(){
  const t=start('โครงการร่วม'),list=el('div'),name=input('ชื่อโครงการร่วม');
  name.maxLength=100;
  main.append(el('small','UID ของฉัน · '+uid),name,action('＋ สร้างโครงการร่วม',t,async()=>{
   const value=name.value.trim();if(!value)fail('กรุณาใส่ชื่อโครงการ');
   const ref=root.doc();
   await ref.set({id:ref.id,name:value,ownerUid:uid,createdAt:new Date().toISOString(),members:{[uid]:'owner'},memberUids:[uid]});
   if(current(t))open(ref);
  }),el('h3','โครงการที่เป็นสมาชิก'),list);
  list.textContent='กำลังโหลด…';
  stops.push(root.where('memberUids','array-contains',uid).onSnapshot({includeMetadataChanges:true},snap=>{
   if(!current(t))return;
   list.replaceChildren();
   if(snap.metadata.fromCache){list.textContent='รอการเชื่อมต่อ…';return}
   if(snap.empty)list.textContent='ยังไม่มีโครงการร่วม';
   for(const d of snap.docs){
    const p=d.data(),b=btn(p.name||d.id,()=>open(d.ref),'row');
    b.append(el('small',roles[p.members?.[uid]]+' · '+p.memberUids.length+' คน'));list.append(b);
   }
  },e=>{if(current(t))list.textContent=err(e)}));
 }
 function open(ref){
  const t=start('โครงการร่วม',home),content=el('div','กำลังโหลด…');main.append(content);
  stops.push(ref.onSnapshot({includeMetadataChanges:true},snap=>{
   if(!current(t))return;
   const p=snap.data();
   if(snap.metadata.fromCache||!p?.members?.[uid]){content.textContent='รอตรวจสอบสมาชิก…';return}
   const role=p.members[uid];
   content.replaceChildren(el('h3',p.name),el('small',roles[role]+' · '+p.memberUids.length+' คน'));
   if(p.ownerUid===uid)content.append(btn('จัดการสมาชิก',()=>members(ref,p),'light'));
   if(role==='editor'||role==='owner')content.append(btn('＋ เพิ่มจากผลตรวจของฉัน',()=>share(ref,p)));
   content.append(btn('ดูประวัติและภาพตามเสาไฟ ›',()=>history(ref,p),'row'));
  },e=>{if(current(t))content.textContent=err(e)}));
 }
 function listenAccess(ref,t){
  stops.push(ref.onSnapshot({includeMetadataChanges:true},s=>{
   if(current(t)&&(s.metadata.fromCache||!s.data()?.members?.[uid]))home();
  },()=>{if(current(t))home()}));
 }
 function members(ref,p){
  const t=start('จัดการสมาชิก',()=>open(ref)),query=input('ค้นหาชื่อหรือรหัสพนักงาน'),list=el('div'),id=input('UID สมาชิก'),role=el('select');
  role.setAttribute('aria-label','สิทธิ์สมาชิก');
  role.add(new Option(roles.viewer,'viewer'));role.add(new Option(roles.editor,'editor'));
  const names=new Map(),roster=el('div');
  main.append(el('strong',p.name),el('small','ผู้ที่เพิ่มจะเห็นประวัติและรูปทั้งหมดเมื่อได้รับอนุมัติเป็นเจ้าหน้าที่ ตรวจ UID ก่อนเพิ่ม'),query,list,id,role);
  async function modify(target,value){
   if(!/^[A-Za-z0-9_-]{20,128}$/.test(target)||target===uid)fail('ตรวจ UID สมาชิกอีกครั้ง');
   if(!confirm((value?roles[value]:'นำสมาชิกออก')+' · '+(names.get(target)||'')+'\n'+target+'\nโครงการ '+p.name))return;
   await db.runTransaction(async tx=>{
    const snap=await tx.get(ref),now=snap.data();
    if(!current(t)||now.ownerUid!==uid||now.members[target]!==p.members[target])fail('สมาชิกเปลี่ยนแปลง กรุณาเปิดใหม่');
    const members={...now.members};if(value)members[target]=value;else delete members[target];
    const memberUids=Object.keys(members);
    if(memberUids.length>50)fail('สมาชิกครบ 50 คนแล้ว');
    tx.update(ref,{members,memberUids});
   });
   if(current(t))open(ref);
  }
  main.append(action('เพิ่มหรือเปลี่ยนสิทธิ์สมาชิก',t,()=>modify(id.value.trim(),role.value)),el('h3','สมาชิกปัจจุบัน'),roster);
  function render(){
   roster.replaceChildren();
   for(const v of p.memberUids){
    const label=(names.get(v)||v)+' · '+roles[p.members[v]];
    if(v===uid){roster.append(el('small',label));continue}
    const edit=btn(label,()=>{id.value=v;role.value=p.members[v];id.focus()},'row');
    edit.append(el('small',v));roster.append(edit,action('นำออกจากโครงการ',t,()=>modify(v,null)));
   }
  }
  render();
  db.collection('userDirectory').where('listed','==',true).get(server).then(s=>{
   if(!current(t))return;
   for(const d of s.docs)names.set(d.id,[d.data().name,d.data().staff,d.data().office].filter(Boolean).join(' · '));
   render();
   query.oninput=()=>{
    list.replaceChildren();const term=query.value.trim().toLowerCase();if(!term)return;
    for(const [v,label] of names)if(uid!==v&&label.toLowerCase().includes(term)){
     const b=btn(label,()=>{id.value=v;list.replaceChildren();query.value=label},'row');b.append(el('small',v));list.append(b);
    }
   };query.oninput();
  }).catch(()=>{if(current(t))list.textContent='ค้นหารายชื่อไม่ได้ ใช้ UID ได้'});
 }
 async function jpeg(src){
  if(!/^data:image\/(jpeg|png|webp);base64,/i.test(src))fail('ไม่มีภาพที่รองรับ');
  const img=new Image();img.src=src;await img.decode();
  if(src.startsWith('data:image/jpeg;base64,')&&src.length<=740000)return src;
  const c=el('canvas');
  for(const edge of [1440,1000,720]){
   const scale=Math.min(1,edge/Math.max(img.width,img.height));
   c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));
   c.getContext('2d').drawImage(img,0,0,c.width,c.height);
   const result=c.toDataURL('image/jpeg',.8);if(result.length<=740000)return result;
  }
  fail('ภาพใหญ่เกินไป กรุณาเลือกภาพอื่น');
 }
 function check(label,on){
  const line=el('label'),b=el('input');b.type='checkbox';b.checked=on;line.append(b,el('span',label));main.append(line);return b;
 }
 function share(ref,p){
  const t=start('เลือกผลตรวจ',()=>open(ref)),sel=el('select'),preview=el('div');
  listenAccess(ref,t);
  const mine=records.filter(r=>r.inspectorUid===uid&&r.pole&&r.id&&r.date).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  main.append(el('strong',p.name));
  if(!mine.length){main.append(el('p','บันทึกผลตรวจของตัวเองก่อน แล้วกลับมาเลือกส่งเข้าโครงการร่วม'));return}
  sel.setAttribute('aria-label','ผลตรวจส่วนตัว');
  mine.forEach((r,i)=>sel.add(new Option(projectName(r.projectId)+' · '+r.pole+' / '+r.insulatorId+' · '+new Date(r.date).toLocaleString('th-TH'),String(i))));
  main.append(sel,preview);
  const photo=check('แนบภาพผลตรวจ',true),gps=check('แนบพิกัด GPS',false);
  sel.onchange=()=>{
   const r=mine[sel.selectedIndex];
   preview.replaceChildren(el('small',(r.demo?'ผลจำลอง · ':'')+'เสียหาย '+r.damage+' · สกปรก '+r.dirt+' · ผู้ตรวจ '+r.inspector));
   photo.disabled=!r.image;photo.checked=!!r.image;gps.checked=false;gps.disabled=!r.gps;
   if(r.image){const img=el('img');img.alt='ภาพที่จะส่ง';img.src=r.image;preview.append(img)}
  };sel.onchange();
  main.append(el('small','สมาชิกในโครงการเห็นผลที่เลือก รวมถึงสมาชิกที่เพิ่มภายหลัง ประวัติที่ส่งแล้วแก้ไขหรือลบเองไม่ได้'),action('เพิ่มในประวัติร่วม',t,async()=>{
   const r=mine[sel.selectedIndex],withPhoto=photo.checked,withGps=gps.checked;
   if(!confirm('ส่งผลตรวจ '+r.pole+' / '+r.insulatorId+' ไปยัง '+p.name+'\n'+(withPhoto?'แนบรูป':'ไม่แนบรูป')+' · '+(withGps?'แนบ GPS':'ไม่แนบ GPS')+'\nสมาชิกโครงการจะเห็นรายการนี้'))return;
   const key=uid+'_'+encodeURIComponent(r.id),dest=ref.collection('inspections').doc(key);
   const data={id:key,projectId:ref.id,authorUid:uid,pole:String(r.pole),insulatorId:String(r.insulatorId||''),inspector:String(r.inspector||''),date:String(r.date),damage:r.damage??null,dirt:r.dirt??null,demo:!!r.demo,imageInCloud:withPhoto};
   if(withGps)data.gps={lat:r.gps.lat,lng:r.gps.lng};
   if(withPhoto)data.image=await jpeg(r.image);
   if(!current(t))return;
   await db.runTransaction(async tx=>{
    const prev=await tx.get(dest);if(!current(t)||prev.exists)fail('ผลตรวจนี้อยู่ในโครงการแล้ว');
    tx.set(dest,data);
   });
   if(current(t))history(ref,p);
  }));
 }
 function history(ref,p){
  const t=start('ประวัติร่วม',()=>open(ref)),groups=new Map(),list=el('div'),notice=el('small');
  listenAccess(ref,t);main.append(el('strong',p.name),list,notice);
  let selected=null;
  function draw(){
   list.replaceChildren();
   if(selected===null){
    for(const [pole,docs] of groups)list.append(btn('เสา '+pole+' · '+docs.length+' ผลตรวจ ›',()=>{selected=pole;draw()},'row'));
    return;
   }
   list.append(btn('‹ เสาทั้งหมด',()=>{selected=null;draw()},'light'),el('h3','เสา '+selected));
   for(const r of groups.get(selected)){
    const card=el('article');
    card.append(el('strong','ลูกถ้วย '+(r.insulatorId||'–')),el('small',new Date(r.date).toLocaleString('th-TH')+' · '+(r.inspector||'–')),el('small',(r.demo?'ผลจำลอง · ':'')+'เสียหาย '+r.damage+' · สกปรก '+r.dirt));
    if(r.gps)card.append(el('small','GPS '+r.gps.lat+', '+r.gps.lng));
    if(/^data:image\/jpeg;base64,/.test(r.image||'')){const img=el('img');img.loading='lazy';img.alt='ลูกถ้วย '+r.insulatorId;img.src=r.image;card.append(img)}
    else card.append(el('small','ไม่มีภาพแนบ'));
    list.append(card);
   }
  }
  let last;
  const more=action('โหลดประวัติเพิ่ม',t,async()=>{
   let q=ref.collection('inspections').orderBy('date','desc').limit(8);
   if(last)q=q.startAfter(last);
   const s=await q.get(server);if(!current(t))return;
   for(const d of s.docs){
    const r=d.data();if(!groups.has(r.pole))groups.set(r.pole,[]);
    groups.get(r.pole).push(r);last=d;
   }
   more.hidden=s.size<8;notice.textContent=!groups.size?'ยังไม่มีผลตรวจร่วม':more.hidden?'':'ยังมีผลตรวจเพิ่มเติม';draw();
  });main.append(more);more.click();
 }
})();
