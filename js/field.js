'use strict';
let accountSuffix='',registering=false;
function feedback(e){
 const code=e.code||'';
 const messages={'auth/invalid-credential':'ตรวจสอบอีเมลและรหัสผ่านอีกครั้ง','auth/unauthorized-domain':'ต้องเพิ่มโดเมนเว็บใน Firebase Authentication','auth/operation-not-allowed':'ยังไม่ได้เปิดวิธีเข้าใช้นี้ใน Firebase','auth/email-already-in-use':'อีเมลนี้มีบัญชีแล้ว','auth/popup-closed-by-user':'ปิดหน้าต่างเข้าสู่ระบบแล้ว'};
 $( $('verify').hidden?'feedback':'verificationStatus').textContent=messages[code]||e.message||String(e);
}
$('switchAuth').onclick=()=>{
 registering=!registering;
 $('access').classList.toggle('register',registering);
 $('welcome').textContent=$('submitAuth').textContent=registering?'สมัครสมาชิก':'เข้าสู่ระบบ';
 $('pass').autocomplete=registering?'new-password':'current-password';
 $('fullName').required=$('again').required=registering;
 $('switchAuth').textContent=registering?'มีบัญชีแล้ว? เข้าสู่ระบบ':'ยังไม่มีบัญชี? สมัครสมาชิก';
 $('feedback').textContent='';
};
$('reveal').onclick=()=>{
 const show=$('pass').type==='password';
 $('pass').type=$('again').type=show?'text':'password';
 $('reveal').textContent=show?'ซ่อนรหัสผ่าน':'แสดงรหัสผ่าน';
};
$('access').onsubmit=async e=>{
 e.preventDefault();
 if(!cloudAuth)return feedback('เชื่อมต่อ Firebase ไม่สำเร็จ กรุณาโหลดหน้าใหม่');
 const email=$('email').value.trim(),pass=$('pass').value;
 $('submitAuth').disabled=true;
 try{
  if(registering){
   if(!$('fullName').value.trim())return feedback('กรุณาระบุชื่อ');
   if(pass!==$('again').value)return feedback('รหัสผ่านไม่ตรงกัน');
   const {user}=await cloudAuth.createUserWithEmailAndPassword(email,pass);
   await user.updateProfile({displayName:$('fullName').value.trim()});
   await user.sendEmailVerification();$('verificationStatus').textContent='ส่งอีเมลแล้ว';
  }else await cloudAuth.signInWithEmailAndPassword(email,pass);
 }catch(e){feedback(e)}finally{$('submitAuth').disabled=false}
};
$('google').onclick=async()=>{try{await cloudAuth.signInWithPopup(new firebase.auth.GoogleAuthProvider())}catch(e){feedback(e)}};
$('forgot').onclick=async()=>{
 if(!$('email').reportValidity())return;
 try{await cloudAuth.sendPasswordResetEmail($('email').value.trim());feedback('หากมีบัญชีนี้ กรุณาตรวจกล่องอีเมลเพื่อเปลี่ยนรหัสผ่าน')}catch(e){feedback(e)}
};
$('resend').onclick=async()=>{try{await cloudAuth.currentUser.sendEmailVerification();feedback('ส่งอีเมลแล้ว')}catch(e){feedback(e)}};
$('verified').onclick=async()=>{try{await cloudAuth.currentUser.reload();if(cloudAuth.currentUser.emailVerified)location.reload();else feedback('ยังไม่ได้ยืนยัน กรุณาตรวจอีเมล')}catch(e){feedback(e)}};
function moduleFile(name){
 return new Promise((resolve,reject)=>{
  const s=document.createElement('script');s.src='js/'+name+'.js?v=history26';s.onload=resolve;
  s.onerror=()=>reject(new Error('โหลดส่วนประกอบไม่สำเร็จ กรุณารีเฟรช'));document.body.append(s);
 });
}
async function session(user){
 if(accountSuffix){
  if(!user||accountSuffix!==':'+user.uid){document.body.classList.add('locked');location.reload()}
  return;
 }
 $('verify').hidden=!user;$('access').hidden=!!user;
 if(!user)return;
 $('destination').textContent=user.email;
 if(!user.emailVerified)return;
 $('verificationStatus').textContent='กำลังเปิดพื้นที่ส่วนตัว…';
 $('pass').value=$('again').value='';
 accountSuffix=':'+user.uid;DBNAME+=accountSuffix;FALLBACK+=accountSuffix;
 await Promise.all(['projects','v5-data'].map(moduleFile));
 await moduleFile('v5-ai');await moduleFile('v5-enhancements');
 readProjects();syncSelectors();await initStorage();renderProjects();V5.init();refreshDashboard();
 $('inspector').value=user.displayName||'';
 setupViews();drawInbox();showTrash();
 if(cloudAuth.currentUser?.uid===user.uid)document.body.classList.remove('locked');
}
function setMode(cfg,state){
 const t=$('modeTag');
 t.dataset.state=state||'unknown';
 t.textContent=({busy:'กำลังวิเคราะห์',ok:'API ตอบกลับแล้ว',error:'เชื่อมต่อไม่สำเร็จ'})[state]||(cfg.mode==='api'?'API ยังไม่ทดสอบ':'โหมดทดลอง');
}
function logList(){try{return JSON.parse(localStorage.getItem('alerts'+accountSuffix)||'[]')}catch{return []}}
function storeLog(list){try{localStorage.setItem('alerts'+accountSuffix,JSON.stringify(list.slice(0,80)))}catch{}drawInbox()}
function notifyLocal(text){storeLog([{text,date:new Date().toLocaleString('th-TH'),read:false},...logList()])}
function drawInbox(){
 const items=logList(),count=items.filter(x=>!x.read).length;
 $('bell').dataset.count=count||'';$('events').replaceChildren();
 if(!items.length)$('events').textContent='ไม่มีการแจ้งเตือน';
 for(const item of items){
  const p=document.createElement('p');p.textContent=(item.read?'':'● ')+item.text+' · '+item.date;$('events').append(p);
 }
}
function openInbox(){drawInbox();$('inbox').showModal()}
$('readAll').onclick=()=>storeLog(logList().map(x=>({...x,read:true})));
$('eraseEvents').onclick=()=>storeLog([]);
const newestFirst=(a,b)=>new Date(b.date)-new Date(a.date);
function latest(list){
 const seen=new Set();
 return list.filter(r=>{const key=JSON.stringify([r.projectId,String(r.pole).toUpperCase(),r.insulatorId||r.id]);if(seen.has(key))return false;seen.add(key);return true});
}
function dashboard(list){
 const today=new Date(),range=$('period').value;
 const rows=list.filter(r=>{
  const d=new Date(r.date);
  return range==='all'||(d.getFullYear()===today.getFullYear()&&d.getMonth()===today.getMonth()&&(range==='month'||today.getDate()===d.getDate()))
 }).sort(newestFirst);
 const unique=latest(rows);
 $('projectTotal').textContent=projects.length;
 $('inspectionTotal').textContent=unique.length;
 $('damaged').textContent=unique.filter(r=>r.damage>0).length;
 $('criticalTotal').textContent=unique.filter(r=>r.damage>=4).length;
 $('basis').textContent='ผลล่าสุดรายลูกในโครงการที่เลือก'+(unique.some(r=>r.demo)?' · รวมผลจำลอง':'');
 $('recent').replaceChildren();
 if(!rows.length)$('recent').textContent='ยังไม่มีผลตรวจในช่วงนี้';
 for(const r of rows.slice(0,2)){
  const b=document.createElement('button');b.className='line';
  b.textContent=r.pole+' / '+(r.insulatorId||'–')+' · '+new Date(r.date).toLocaleDateString('th-TH');
  const chip=document.createElement('span');chip.className='chip';chip.textContent=(r.demo?'ทดลอง · ':'')+'ระดับ '+r.damage;
  b.append(chip);b.onclick=()=>V5.openPole(r.projectId,r.pole);$('recent').append(b);
 }
}
function hasPoleGPS(gps){
 return !!gps&&[gps.lat,gps.lng].every(v=>v!=null&&String(v).trim()!=='')&&isValidCoordinate(+gps.lat,+gps.lng);
}
function coordinateText(gps){return Number(gps.lat).toFixed(5)+', '+Number(gps.lng).toFixed(5)}
function renderCoordinateList(rows){
 const root=$('mapNumbers');root.replaceChildren();
 root.hidden=$('coords').getAttribute('aria-pressed')!=='true';
 for(const row of rows){
  const btn=document.createElement('button'),name=document.createElement('strong'),value=document.createElement('span');
  btn.type='button';name.textContent=row.pole;
  if($('mapProject').value==='all')name.textContent+=' · '+projectName(row.projectId);
  value.textContent=hasPoleGPS(row.gps)?coordinateText(row.gps):'ยังไม่มีพิกัด';
  btn.append(name,value);
  btn.onclick=()=>V5.openPole(row.projectId||'legacy',row.pole);
  root.append(btn);
 }
}
function polePin(r){
 const d=r.damage==null?null:Number(r.damage),level=d==null?'–':Number(d);
 const tone=d==null?'gray':d===0?'green':d<=2?'yellow':d===3?'orange':'red';
 const coords=coordinateText(r.gps);
 const html='<span class="pinArt"><span class="poleLabel">'+escapeHTML(r.pole)+'</span><span class="bolt"><b class="'+tone+'">'+level+'</b></span><span class="xy">'+coords+'</span></span>';
 return L.marker([+r.gps.lat,+r.gps.lng],{title:String(r.pole)+' · '+level,icon:L.divIcon({className:'pin',iconSize:[32,32],iconAnchor:[16,16],html})});
}
// Offset only the artwork. Leaflet keeps the actual coordinates for navigation.
let pinLeaders;
function pinScale(){
 const el=$('map'),size=map.getSize();
 const xy=$('coords').getAttribute('aria-pressed')==='true';
 el.classList.toggle('noXY',!xy);$('mapNumbers').hidden=!xy;
 map.off('moveend resize',pinScale).on('moveend resize',pinScale);
 if(!size.x||!size.y)return;
 if(!pinLeaders)pinLeaders=L.layerGroup().addTo(map);
 pinLeaders.clearLayers();
 const items=[];
 for(const marker of markers){
  const node=marker.getElement();if(!node)continue;
  const p=map.latLngToContainerPoint(marker.getLatLng());
  const group=node.querySelector('.pinArt');
  group.style.transform='';
  if(p.x>=0&&p.x<=size.x&&p.y>=0&&p.y<=size.y)items.push({marker,node,p,group});
 }
 const placed=[{x:0,y:0,w:50,h:84}];
 const overflow=[];
 const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
 const hits=(a,b)=>a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h;
 for(const item of items){
  const {p,node,group}=item;
  const w=Math.max(54,group.querySelector('.poleLabel').offsetWidth+10,group.querySelector('.xy').offsetWidth+10);
  const h=xy?94:72,top=50;
  let best=null,score=Infinity;
  function tryAt(cx,cy){
   const x=clamp(cx-w/2,2,size.x-w-2),y=clamp(Math.round(cy-top),2,size.y-h-19);
   const dx=Math.round(x+w/2-p.x),dy=y+top-p.y,d=dx*dx+dy*dy;
   if(d>=score)return;
   const rect={x,y,w,h};
   if(placed.some(other=>hits(rect,other)))return;
   best={dx,dy,rect};score=d;
  }
  tryAt(p.x,p.y);
  if(score>0){
   for(const box of placed){
    tryAt(p.x,box.y-h+top);tryAt(p.x,box.y+box.h+top);
    tryAt(box.x-w/2,p.y);tryAt(box.x+box.w+w/2,p.y);
   }
  }
  if(!best){
   for(let y=2;y+h<=size.y-19;y+=h)for(let x=2;x+w<=size.x-2;x+=w)tryAt(x+w/2,y+top);
  }
  if(!best){overflow.push(item);continue}
  const {dx,dy,rect}=best;placed.push(rect);
  group.style.transform='translate('+dx+'px,'+dy+'px)';
  const length=Math.hypot(dx,dy);
  if(length>16){
   const start=item.marker.getLatLng(),end=map.containerPointToLatLng([p.x+dx,p.y+dy]);
   const opts={interactive:false,color:'#22589e',weight:2};
   L.polyline([start,end],opts).addTo(pinLeaders);
   L.circleMarker(start,{...opts,color:'white',fillColor:'#22589e',fillOpacity:1,radius:4}).addTo(pinLeaders);
  }
 }
 // If there is physically no space left, keep every pin and provide a readable list.
 let list=$('visiblePoles');
 if(!list){
  list=document.createElement('div');list.id='visiblePoles';el.after(list);
 }
 list.replaceChildren();list.hidden=xy||!overflow.length;
 if(!xy&&overflow.length){
  list.textContent='หมุดอยู่ใกล้กัน · แตะรายการเพื่อดูรายละเอียด';
  for(const {marker,group} of items){
   const b=document.createElement('button');b.type='button';b.style.display='block';
   b.textContent=group.querySelector('.poleLabel').textContent+(xy?' · '+group.querySelector('.xy').textContent:'');
   b.onclick=()=>marker.fire('click');list.append(b);
  }
 }
}
$('coords').onclick=()=>{
 const on=$('coords').getAttribute('aria-pressed')!=='true';
 $('coords').setAttribute('aria-pressed',String(on));$('coords').textContent='พิกัด • '+(on?'เปิด':'ปิด');$('mapNumbers').hidden=!on;if(map)pinScale();
};
function step(i){
 document.querySelectorAll('#scan > .card').forEach((el,j)=>el.hidden=i!==j);
 [...$('steps').children].forEach((b,j)=>b.classList.toggle('chosen',j===i));
 if(i===1||i===3)$('photoStatus').before($('canvas'));
 if(i===3)$('aiModeBanner').before($('canvas'));
 window.scrollTo(0,0);
}
function setupSurveyNavigation(){
 const trail=[],links=$('pageLinks'),navigate=window.go;
 function show(id){
  links.hidden=!['projectsPage','scan','poleDetail'].includes(id);
  navigate(id);
 }
 window.go=function(id){
  const current=document.querySelector('.page.active')?.id;
  if(id==='home')trail.length=0;
  else if(current&&current!==id){
   trail.push({id:current,y:window.scrollY,stage:[...$('steps').children].findIndex(el=>el.classList.contains('chosen'))});
   if(trail.length>40)trail.shift();
  }
  show(id);
 };
 $('pageBack').onclick=()=>{
  const last=trail.pop();
  if(!last||last.id==='home'){window.go('home');return}
  show(last.id);
  if(last.id==='scan')step(Math.max(last.stage,0));
  window.scrollTo(0,last.y);
 };
}
function setupViews(){
 setupSurveyNavigation();
 const paths=['M3 10L12 3L21 10V21H15V14H9V21H3Z','M2 7H7L9 4H15L17 7H22V21H2ZM16 14A4 4 0 1 1 8 14A4 4 0 1 1 16 14','M2 5L9 2L15 5L22 2V19L15 22L9 19L2 22ZM9 2V19M15 5V22','M3 4V10H9M3 10A9 9 0 1 1 4 17M12 7V12L16 14','M12 2L21 7V17L12 22L3 17V7ZM16 12A4 4 0 1 1 8 12A4 4 0 1 1 16 12'];
 document.querySelectorAll('nav span').forEach((s,i)=>s.innerHTML='<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="'+paths[i]+'"/></svg>');
 document.querySelectorAll('#scan > .card').forEach((card,i)=>{
  if(i===3)return;
  const b=document.createElement('button');b.className='btn';b.textContent=['ถัดไป · เลือกภาพ','ถัดไป · พิกัด','ถัดไป · วิเคราะห์'][i];b.onclick=()=>step(i+1);card.append(b);
  if(i===1){const quick=document.createElement('button');quick.textContent='ข้ามไปวิเคราะห์ก่อน';quick.onclick=()=>step(3);card.append(quick)}
 });
 step(0);
 $('settings').insertAdjacentHTML('beforeend','<div class="card"><h3>ถังขยะในเครื่อง</h3><p class="note">กู้คืนได้ภายใน 30 วัน ล้างรายการหมดอายุเมื่อเปิดแอปหรือหน้าตั้งค่า ไม่มีผลกับสำเนาบน Cloud</p><div id="trashList"></div></div>');
 $('settings').append($('aboutLink'));$('aboutLink').hidden=false;
 document.querySelectorAll('#settings > .card').forEach(card=>{
  const h=card.querySelector('h3'),details=document.createElement('details'),summary=document.createElement('summary');
  summary.textContent=h.textContent;h.remove();details.append(summary,...card.childNodes);card.append(details);
  if(card.contains($('aiMode')))$('modeTag').addEventListener('click',()=>details.open=true,true);
 });
 setupReports();
}
cloudInit();
if(cloudAuth)cloudAuth.onAuthStateChanged(user=>session(user).catch(feedback));
else feedback('โหลดระบบบัญชีไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วรีเฟรช');
function reportRows(){
 const rows=filteredRecords().filter(r=>{
  const date=new Date(r.date);if(!Number.isFinite(+date))return !$('from').value&&!$('until').value&&!$('level').value;const local=new Date(+date-date.getTimezoneOffset()*60000).toISOString().slice(0,10);
  return (!$('from').value||local>=$('from').value)&&(!$('until').value||local<=$('until').value)&&(!$('level').value||+r.damage===+$('level').value);
 }).sort(newestFirst);
 return $('onlyLast').checked?latest(rows):rows;
}
function setupReports(){
 $('filters').insertAdjacentHTML('beforeend','<div class="mini"><label>จากวันที่<input type="date" id="from"></label><label>ถึงวันที่<input type="date" id="until"></label></div><label>ระดับความเสียหาย<select id="level"><option value="">ทุกระดับ</option></select></label><label><input type="checkbox" id="onlyLast"> เฉพาะครั้งล่าสุดรายลูก</label>');
 for(let i=0;i<6;i++)$('level').add(new Option(i,i));
 ['from','until','level','onlyLast'].forEach(id=>$(id).onchange=showHistory);
 $('newest').className='chosen';
 $('newest').onclick=()=>{$('groupList').hidden=true;$('newest').className='chosen';$('grouped').className='';$('historyProject').value='all';showHistory()};
 $('grouped').onclick=()=>{
  $('newest').className='';$('grouped').className='chosen';$('groupList').hidden=false;
  $('groupList').textContent=projects.length?'เลือกโครงการ':'ยังไม่มีโครงการ';
  for(const p of projects){
   const b=document.createElement('button');b.textContent=p.name;
   b.onclick=()=>{$('historyProject').value=p.id;$('groupList').textContent=p.name;showHistory()};$('groupList').append(b);
  }
 };
 const btn=document.querySelector('[onclick="exportCSV()"]');
 btn.textContent='เลือกรายการและส่งออกรายงาน';btn.onclick=previewReport;
 document.body.insertAdjacentHTML('beforeend','<dialog id="preview"><div class="line"><strong>ตัวอย่างรายงาน</strong><button onclick="this.closest(\'dialog\').close()">ปิด</button></div><button id="toggleRows">ยกเลิกทั้งหมด</button><div id="choices"></div><p id="selectedCount"></p><label><input style="width:auto;min-height:0" type="checkbox" id="withPhotos"> แนบภาพใน PDF</label><button class="btn" id="pdf">พิมพ์ / บันทึก PDF</button><button class="btn light" id="excel">Excel (.xlsx)</button><button id="csv">CSV</button></dialog><section hidden id="printout"></section>');
}
function previewReport(){
 const rows=reportRows();if(!rows.length)return alert('ไม่มีข้อมูลตามตัวกรอง');
 const root=$('choices');root.replaceChildren();
 const checks=rows.map(r=>{
  const label=document.createElement('label'),box=document.createElement('input');
  box.type='checkbox';box.checked=true;box.style='width:auto;min-height:0';
  label.append(box,' '+projectName(r.projectId)+' · '+r.pole+' / '+(r.insulatorId||'–')+' · '+dateText(r.date)+' · ระดับ '+r.damage+(r.demo?' (จำลอง)':''));
  root.append(label);return box;
 });
 const selected=()=>rows.filter((r,i)=>checks[i].checked);
 const count=()=>{const n=selected().length;$('selectedCount').textContent='เลือก '+n+' จาก '+rows.length+' รายการ';$('toggleRows').textContent=n===rows.length?'ยกเลิกทั้งหมด':'เลือกทั้งหมด';$('pdf').disabled=$('csv').disabled=$('excel').disabled=!n};
 root.onchange=count;$('toggleRows').onclick=()=>{const all=selected().length===rows.length;checks.forEach(c=>c.checked=!all);count()};count();
 $('csv').onclick=()=>exportCSV(selected());$('excel').onclick=()=>exportCSV(selected(),true);
 $('pdf').onclick=async()=>{
  const out=$('printout');out.textContent='Insulator AI · รายงานผลตรวจ '+selected().length+' รายการ';
  for(const r of selected()){
   const el=document.createElement('article'),h=document.createElement('h3'),p=document.createElement('p');
   h.textContent=projectName(r.projectId)+' · '+r.pole+' / '+(r.insulatorId||'–');
   p.textContent=[dateText(r.date),r.inspector,r.demo?'ผลจำลอง':'API','ความเสียหาย '+r.damage+'/5','ความสกปรก '+r.dirt+'/3',r.gps?r.gps.lat+', '+r.gps.lng:'ไม่มีพิกัด',r.remarks].join(' · ');
   el.append(h,p);out.append(el);
   if($('withPhotos').checked&&/^data:image\/(jpeg|png|webp);base64,/.test(r.image)){const img=new Image();img.src=r.image;el.append(img);await img.decode().catch(()=>{})}
  }
  $('preview').close();window.print();
 };
 $('preview').showModal();
}

// One-sheet OOXML export. Text cells are inline strings, never formulas.
function workbook(rows){
 const base='http://schemas.openxmlformats.org/',ss=base+'spreadsheetml/2006/main',rels=base+'officeDocument/2006/relationships';
 const link=(type,path)=>'<Relationships xmlns="'+base+'package/2006/relationships"><Relationship Id="rId1" Type="'+rels+'/'+type+'" Target="'+path+'"/></Relationships>';
 const types='application/vnd.openxmlformats-officedocument.spreadsheetml.';
 const cells=rows.map(row=>'<row>'+row.map(v=>typeof v==='number'&&Number.isFinite(v)?'<c><v>'+v+'</v></c>':'<c t="inlineStr"><is><t>'+escapeHTML(String(v??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,''))+'</t></is></c>').join('')+'</row>').join('');
 const files={
  '[Content_Types].xml':'<Types xmlns="'+base+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="'+types+'sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="'+types+'worksheet+xml"/></Types>',
  '_rels/.rels':link('officeDocument','xl/workbook.xml'),
  'xl/workbook.xml':'<workbook xmlns="'+ss+'" xmlns:r="'+rels+'"><sheets><sheet name="ผลตรวจ" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':link('worksheet','worksheets/sheet1.xml'),
  'xl/worksheets/sheet1.xml':'<worksheet xmlns="'+ss+'"><cols><col min="1" max="16" width="23" customWidth="1"/></cols><sheetData>'+cells+'</sheetData></worksheet>'
 };
 const entries=[],dir=[],enc=new TextEncoder(),short=n=>[n&255,n>>>8&255],word=n=>[...short(n),...short(n>>>16)];
 let size=0;
 for(const [name,text] of Object.entries(files)){
  const data=enc.encode(text),filename=enc.encode(name);
  let crc=-1;
  for(const byte of data){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}
  const fields=[20,0,0,0,0,0,0,0,33,0,...word(~crc),...word(data.length),...word(data.length),...short(filename.length),0,0];
  const hdr=new Uint8Array([80,75,3,4,...fields,...filename]);
  entries.push(hdr,data);
  dir.push(80,75,1,2,20,0,...fields,...Array(10).fill(0),...word(size),...filename);size+=hdr.length+data.length;
 }
 const n=Object.keys(files).length;
 const end=new Uint8Array([80,75,5,6,0,0,0,0,...short(n),...short(n),...word(dir.length),...word(size),0,0]);
 downloadText(new Blob([...entries,new Uint8Array(dir),end]),'InsulatorAI.xlsx',types+'sheet');
}

// Separate recovery store. Fail closed if a backup cannot be committed.
function trashOperation(run){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('InsulatorTrash'+accountSuffix,1);
  req.onupgradeneeded=()=>req.result.createObjectStore('items',{keyPath:'key'});
  req.onerror=()=>reject(req.error);
  req.onsuccess=()=>{
   const database=req.result,tx=database.transaction('items','readwrite'),store=tx.objectStore('items');
   let result;
   tx.oncomplete=()=>{database.close();resolve(result)};
   tx.onabort=()=>{database.close();reject(tx.error)};
   run(store,value=>{result=value});
  };
 });
}
async function retain(kind,values){
 const time=Date.now();
 await trashOperation(store=>values.forEach(item=>store.put({key:kind+':'+item.id,kind,item,time,by:cloudAuth.currentUser.email})));
}
async function showTrash(){
 const root=$('trashList');
 try{
  const items=await trashOperation((store,done)=>{
   const req=store.getAll();req.onsuccess=()=>{
    const active=[];
    for(const rec of req.result){
     if(Date.now()-rec.time>=30*86400000)store.delete(rec.key);else active.push(rec);
    }
    done(active);
   };
  });
  root.textContent=items.length?'':'ไม่มีรายการในถังขยะ';
  for(const {key,kind,item,time,by} of items){
   const row=document.createElement('p'),button=document.createElement('button');
   row.textContent=(kind==='project'?item.name:item.pole+' / '+item.insulatorId)+' · '+dateText(time)+' · '+by+' ';
   button.textContent='กู้คืน';button.onclick=async()=>{
    try{
     if(kind==='project'){
      if(!projects.some(p=>p.id===item.id)){projects.push(item);try{storeProjects()}catch(e){projects.pop();throw e}}
     }else if(!records.some(r=>r.id===item.id)){
      if(item.projectId&&!isLegacyProjectLike(item.projectId)&&!projects.some(p=>p.id===item.projectId))return alert('กรุณากู้คืนโครงการก่อน');
      await writeRecord(item);
     }
     await trashOperation(s=>s.delete(key));syncSelectors();refreshDashboard();showTrash();
    }catch(e){alert('กู้คืนไม่สำเร็จ '+e.message)}
   };
   row.append(button);root.append(row);
  }
 }catch{root.textContent='ไม่สามารถเปิดถังขยะได้'}
}
