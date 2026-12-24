const PROJECTS_KEY='INSULATOR_SURVEY_PROJECTS_V1'+accountSuffix,ACTIVE_KEY='INSULATOR_SURVEY_ACTIVE_V1'+accountSuffix;
let projects=[],activeProjectId='';
function isLegacyProjectLike(projectOrId){
 const p=typeof projectOrId==='string' ? (projects.find(x=>x.id===projectOrId)||{id:projectOrId}) : (projectOrId||{});
 const id=String(p.id||'').trim();
 const name=String(p.name||'').trim();
 const office=String(p.office||'').trim();
 const prefix=String(p.prefix||'').trim().toUpperCase();
 return !id || id==='legacy' || /ข้อมูลเดิม/.test(name) || /^งานตรวจสอบทั่วไป/.test(name) || prefix==='LP-' || (!office && /ข้อมูลเดิม/.test(name));
}
function readProjects(){
 try{const v=JSON.parse(localStorage.getItem(PROJECTS_KEY)||'[]');projects=Array.isArray(v)?v:[]}catch(e){projects=[]}
 // Keep legacy inspections intact in history, but never show legacy/demo project entries in project UIs.
 projects=projects.filter(p=>p&&!isLegacyProjectLike(p));
 try{activeProjectId=localStorage.getItem(ACTIVE_KEY)||''}catch(e){}
 if(!projects.some(p=>p.id===activeProjectId))activeProjectId=projects[0]?.id||'';
 try{storeProjects()}catch(e){console.warn('Unable to persist projects',e)}
}
function storeProjects(){localStorage.setItem(PROJECTS_KEY,JSON.stringify(projects));localStorage.setItem(ACTIVE_KEY,activeProjectId)}
function projectName(id){
 if(!id||id==='legacy')return 'ไม่ระบุโครงการ';
 const p=projects.find(p=>p.id===id);
 return p&&!isLegacyProjectLike(p)?p.name:'ไม่ระบุโครงการ';
}
window.isLegacyProjectLike=isLegacyProjectLike;
function statusName(status){return ({inspected:'ตรวจแล้ว / รอยืนยัน',followup:'ต้องตรวจซ้ำ',completed:'ยืนยันผลแล้ว'})[status]||'ตรวจแล้ว / รอยืนยัน'}
function createProject(){
 const name=$('pName').value.trim(),office=$('pOffice').value.trim(),prefix=$('pPrefix').value.trim()||'P-';
 if(!name||!office){alert('กรุณาใส่ชื่อโครงการและหน่วยงาน');return}
 if(projects.some(p=>p.name===name&&p.office===office)){alert('มีโครงการนี้อยู่แล้ว');return}
 const oldActive=activeProjectId;
 const p={id:'p'+Date.now().toString(36)+Math.random().toString(36).slice(2,8),name,office,prefix,description:$('pDesc').value.trim(),createdAt:new Date().toISOString()};
 projects.push(p);activeProjectId=p.id;
 try{storeProjects()}catch(e){projects.pop();activeProjectId=oldActive;alert('บันทึกโครงการไม่ได้: '+e.message);return}
 PrivateSync.changed();
 $('pName').value='';$('pDesc').value='';
 $('pole').value='';$('units').value='';clearGPS();
 syncSelectors();renderProjects();refreshDashboard();
 openProjectSurvey(p.id);
}
function openProjectSurvey(id){
 if(activeProjectId!==id)chooseProject(id);
 if(activeProjectId!==id)return;
 go('scan');
 step(0);
}
function chooseProject(id){
 if(isLegacyProjectLike(id)||!projects.some(p=>p.id===id))return;
 const old=activeProjectId;activeProjectId=id;
 try{storeProjects()}catch(e){activeProjectId=old;alert('เปลี่ยนโครงการไม่ได้');return}
 syncSelectors();renderProjects();refreshDashboard();
}
const DELETED_KEY='INSULATOR_DELETED_PROJECTS'+accountSuffix;
let projectBusy=false;
function projectExists(id){return projects.some(p=>p.id===id&&!isLegacyProjectLike(p))}
function visibleRecord(r){return !r.projectId||r.projectId==='legacy'||projectExists(r.projectId)}
async function deletedSurveyIds(){
 const ids=new Set(JSON.parse(localStorage.getItem(DELETED_KEY)||'[]'));
 // Also recognize projects moved to the old trash before this version.
 const keys=await trashOperation((store,done)=>{
  const req=store.getAllKeys();req.onsuccess=()=>done(req.result);
 });
 for(const k of keys)if(k.startsWith('project:')&&!projectExists(k.slice(8)))ids.add(k.slice(8));
 return ids;
}
async function changeSurvey(project,bundle,restore){
 const id=project.id,oldPins=V5.projectPins(id),before=projects,oldActive=activeProjectId;
 const oldDeleted=localStorage.getItem(DELETED_KEY)||'[]';
 const deleted=new Set(JSON.parse(oldDeleted));
 const rows=bundle?.rows||records.filter(r=>r.projectId===id),pins=bundle?.pins||oldPins;
 const others=records.filter(r=>r.projectId!==id);
 const occupied=new Set(others.map(r=>r.id));
 if(restore&&rows.some(row=>occupied.has(row.id)))throw Error('รหัสประวัติซ้ำกับอีกโครงการ');
 const next=restore?[...others,...rows]:others;
 if(restore){deleted.delete(id);projects=[...projects,project];if(!activeProjectId)activeProjectId=id}
 else{deleted.add(id);projects=projects.filter(p=>p.id!==id);if(activeProjectId===id)activeProjectId=projects[0]?.id||''}
 try{
  localStorage.setItem(DELETED_KEY,JSON.stringify([...deleted]));
  storeProjects();
  V5.replacePins(id,restore?pins:[]);
  if(rows.length){
   if(storageMode==='indexeddb'){
    await new Promise((resolve,reject)=>{
     const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE);
     tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('บันทึกประวัติไม่สำเร็จ'));
     try{for(const row of rows)restore?store.put(row):store.delete(row.id)}
     catch(e){tx.abort();reject(e)}
    });
   }else if(storageMode==='localstorage')localStorage.setItem(FALLBACK,JSON.stringify(next));
   else throw Error('ไม่พบพื้นที่จัดเก็บประวัติ');
  }
 }catch(e){
  projects=before;activeProjectId=oldActive;
  localStorage.setItem(DELETED_KEY,oldDeleted);
  storeProjects();V5.replacePins(id,oldPins);throw e;
 }
 records=next.sort(newestFirst);
 PrivateSync.changed();
 if(!restore&&oldActive===id){
  V5.resetInspectionDraft();
  $('pole').value=$('units').value=$('remarks').value='';
  $('v5PoleNotice').textContent='เลือกโครงการและกรอกรหัสเสา';
  clearGPS();
 }
}
function refreshSurveyViews(){
 syncSelectors();renderProjects();V5.refreshPins();refreshDashboard();updateCount();
 $('groupList').replaceChildren();$('groupList').hidden=true;
 $('mapDetail').replaceChildren();$('sheet').close();
 if(map)loadMap();
 window.InsulatorV5Enhancements?.renderSearch();
 showHistory();
}
async function restoreSurvey(item,bundle){
 if(projectExists(item.id))return;
 projectBusy=true;
 try{await changeSurvey(item,bundle,true)}finally{projectBusy=false}
}
async function removeProject(id){
 if(projectBusy||cloudBusy)return alert('กำลังจัดการข้อมูล กรุณาลองอีกครั้ง');
 const project=projects.find(p=>p.id===id);
 if(!project||isLegacyProjectLike(id))return;
 const rows=records.filter(r=>r.projectId===id),pins=V5.projectPins(id);
 const count=V5.projectStats(id).total;
 if(!confirm('ย้ายโครงการ “'+project.name+'” พร้อมเสา '+count+' ต้น หมุด และประวัติ '+rows.length+' รายการ ไปถังขยะในเครื่อง 30 วัน? สำเนาบน Cloud จะยังอยู่'))return;
 projectBusy=true;
 try{
  const bundle={rows,pins};
  await retain('project',[project],bundle);
  await changeSurvey(project,bundle,false);
 }catch(e){alert('ย้ายโครงการไม่สำเร็จ '+e.message);return}
 finally{projectBusy=false}
 refreshSurveyViews();showTrash();
}
function renderProjects(){
 const root=$('projectList');root.replaceChildren();
 for(const p of projects){
  const count=new Set(records.filter(r=>(r.projectId||'legacy')===p.id).map(r=>String(r.pole).toLowerCase())).size;
  const div=document.createElement('div');div.className='project'+(p.id===activeProjectId?' selected':'');
  const stats=window.V5?.projectStats(p.id)||{total:count,inspected:count};
  const progress=stats.total?Math.round(stats.inspected/stats.total*100):0;
  div.innerHTML='<b>'+escapeHTML(p.name)+'</b> '+(p.id===activeProjectId?'<span class="chip">ใช้งานอยู่</span>':'')+'<p class="note">'+escapeHTML(p.office)+' · '+stats.total+' เสา · '+escapeHTML(p.prefix||'P-')+'</p><div class="project-progress"><div style="width:'+progress+'%"></div></div><p class="note">ตรวจแล้ว '+stats.inspected+'/'+stats.total+' เสา ('+progress+'%)</p><p class="note">'+escapeHTML(p.description||'')+'</p><button class="select">เลือกใช้งาน</button><button class="remove">ลบโครงการ</button>';
  const selectButton=div.querySelector('.select');
  const survey=document.createElement('button');
  survey.type='button';survey.className='survey';survey.textContent='สำรวจ';
  survey.onclick=()=>openProjectSurvey(p.id);
  selectButton.before(survey);
  selectButton.hidden=p.id===activeProjectId;
  selectButton.onclick=()=>openProjectSurvey(p.id);
  div.querySelector('.remove').onclick=()=>removeProject(p.id);
  root.append(div);
 }
}
function syncSelectors(){
 for(const id of ['scanProject','mapProject','historyProject']){
  const select=$(id),current=select.value;select.replaceChildren();
  if(id!=='scanProject')select.add(new Option('ทุกโครงการ','all'));
  else if(!projects.length)select.add(new Option('กรุณาสร้างโครงการสำรวจก่อน',''));
  for(const p of projects)select.add(new Option(p.office+' — '+p.name,p.id));
  select.value=id==='scanProject'?activeProjectId:([...select.options].some(o=>o.value===current)?current:'all');
 }
}
function refreshDashboard(){
 const p=projects.find(p=>p.id===activeProjectId);
 $('activeProjectLabel').textContent=p&&!isLegacyProjectLike(p)?p.name+' · '+p.office:'ยังไม่ได้เลือกโครงการ';
 const list=records.filter(r=>(r.projectId||'legacy')===activeProjectId);
 $('poleTotal').textContent=new Set(list.map(r=>String(r.pole).toLowerCase())).size;
 $('inspectionTotal').textContent=list.length;
 dashboard(list);
}
function filteredRecords(){
 const q=$('search').value.trim().toLowerCase(),p=$('historyProject').value,status=$('historyStatus').value;
 const insulator=$('historyInsulator')?.value||'all';
 const includeLegacy=$('includeLegacyHistory')?.checked===true;
 // A pair of coordinates searches a ~15 m radius. Single values can match either coordinate.
 const pair=q.match(/^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/);
 const pairLat=pair?Number(pair[1]):null,pairLng=pair?Number(pair[2]):null;
 const validPair=!!pair && isValidCoordinate(pairLat,pairLng);
 return records.filter(r=>{
  if(!visibleRecord(r))return false;
  if(!includeLegacy&&(!r.projectId||r.projectId==='legacy'))return false;
  if((p!=='all'&&(r.projectId||'legacy')!==p)||(status!=='all'&&(r.status||'inspected')!==status))return false;
  if(insulator!=='all'&&(insulator==='__unassigned__'?!!r.insulatorId:String(r.insulatorId||'')!==insulator))return false;
  if(!q)return true;
  const lat=Number(r.gps?.lat),lng=Number(r.gps?.lng);
  const hasGPS=r.gps!=null && isValidCoordinate(lat,lng);
  if(validPair){
   if(!hasGPS)return false;
   const toRad=x=>x*Math.PI/180;
   const dLat=toRad(lat-pairLat),dLng=toRad(lng-pairLng);
   const a=Math.sin(dLat/2)**2+Math.cos(toRad(pairLat))*Math.cos(toRad(lat))*Math.sin(dLng/2)**2;
   return 6371000*2*Math.asin(Math.min(1,Math.sqrt(a)))<=15;
  }
  return projectName(r.projectId).toLowerCase().includes(q)||String(r.pole||'').toLowerCase().includes(q)||String(r.insulatorId||'').toLowerCase().includes(q)||String(r.inspector||'').toLowerCase().includes(q)||
   (hasGPS&&(String(r.gps.lat).includes(q)||String(r.gps.lng).includes(q)||lat.toFixed(6).includes(q)||lng.toFixed(6).includes(q)));
 });
}
function downloadText(text,filename,type){
 const blob=new Blob([text],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function exportProjects(){downloadText(JSON.stringify(projects,null,2),'InsulatorAI_Projects.json','application/json')}
function exportCSV(list=reportRows(),xlsx=false){
 if(!list.length){alert('ไม่มีข้อมูลตามตัวกรอง');return}
 const rows=[['โครงการ','การไฟฟ้า','รหัสเสา','รหัสลูกถ้วยที่ตรวจ','ผู้ตรวจ','วันที่','สถานะ','จำนวนลูกถ้วย','ความเสียหาย','ความสกปรก','พื้นที่เสียหาย %','Latitude','Longitude','แหล่งผลตรวจ','หมายเหตุ']];
 for(const r of list){const p=projects.find(p=>p.id===(r.projectId||'legacy'));
 rows.push([p?.name||'',p?.office||'',r.pole,r.insulatorId||'ไม่ระบุ (ข้อมูลเดิม)',r.inspector,r.date,statusName(r.status),r.units??'',r.damage,r.dirt,r.percent,r.gps?.lat??'',r.gps?.lng??'',(r.demo?"DEMO":"API"),r.remarks||''])}
 if(xlsx)return workbook(rows);
 const csvCell=x=>'"'+String(x??'').replace(/^[=+@\-\t\r]/,"'$&").replace(/"/g,'""')+'"';
 downloadText('\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n'),'InsulatorAI_Survey.csv','text/csv;charset=utf-8');
}
