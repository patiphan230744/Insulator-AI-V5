/* ตั้งค่าจาก Firebase Console > Project settings > Your apps > Web app.
   ค่าชุดนี้ไม่ใช่รหัสผ่านลับ; ความปลอดภัยอยู่ที่ Authentication + Firestore Rules */
const FIREBASE_CONFIG = {
 apiKey: "AIzaSyDp1TH4dS-I8KPJW_REwVLD1WqbCCFmAcU",
 authDomain: "insulator-ai.firebaseapp.com",
 projectId: "insulator-ai",
 storageBucket: "insulator-ai.firebasestorage.app",
 messagingSenderId: "300000522294",
 appId: "1:300000522294:web:86d119242fb70bb1752897",
 measurementId: "G-XFLNCZ6L60"
};
let cloudAuth=null, cloudDb=null, cloudBusy=false;
function cloudReady(){return !!(window.firebase && FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.apiKey !== 'PASTE_API_KEY_HERE' && FIREBASE_CONFIG.projectId && FIREBASE_CONFIG.projectId !== 'PASTE_PROJECT_ID')}
function cloudNotice(t,kind='info'){message('cloudStatus',t,kind)}
function cloudInit(){
 if(!cloudReady()){message('cloudConfigHint','ยังไม่พร้อม: ไม่พบ Firebase SDK หรือ Configuration ที่ถูกต้อง','warn');cloudNotice('เปิดใช้งานข้อมูลภายในเครื่องได้ แต่เชื่อม Cloud ไม่ได้','warn');return}
 try{
  if(!firebase.apps.length)firebase.initializeApp(FIREBASE_CONFIG);
  cloudAuth=firebase.auth();cloudDb=firebase.firestore();
  message('cloudConfigHint','พบการตั้งค่า Firebase: '+FIREBASE_CONFIG.projectId+' — กำลังตรวจสอบบัญชีผู้ใช้ (ยังไม่ยืนยันการอ่าน/เขียน Firestore)','info');
  cloudAuth.onAuthStateChanged(user=>{
   $('authForm').style.display=user?'none':'block';
   $('cloudActions').style.display=user?'block':'none';
   $('cloudUser').textContent=user?'บัญชี: '+user.email:' ';
   cloudNotice(user?'เข้าสู่ระบบแล้ว · เตรียมซิงก์บัญชีส่วนตัว':'ยังไม่ได้เข้าสู่ระบบ',user?'good':'info');
   message('cloudConfigHint',user?'Firebase Authentication: ลงชื่อเข้าใช้แล้ว ('+FIREBASE_CONFIG.projectId+')':'ตั้งค่า Firebase แล้ว แต่ยังไม่ได้ลงชื่อเข้าใช้','info');
   const verify=$('cloudVerify');verify.style.display='none';verify.textContent='';
  });
 }catch(e){message('cloudConfigHint','เริ่ม Firebase ไม่สำเร็จ: '+e.message,'bad');cloudNotice('เชื่อมต่อ Firebase ไม่สำเร็จ: '+e.message,'bad')}
}
async function cloudCheck(){
 const target=$('cloudVerify');target.style.display='block';
 if(cloudBusy){message('cloudVerify','มีการซิงก์ข้อมูลอยู่ กรุณาตรวจสอบอีกครั้งหลังเสร็จ','warn');return}
 cloudBusy=true;
 try{
  const base=cloudBase();
  message('cloudVerify','กำลังอ่านข้อมูลจากเซิร์ฟเวอร์ Firebase...','info');
  // Use server-side counts to avoid treating the local Firestore cache as a verified upload.
  const [ps,rs]=await Promise.all([
   base.collection('projects').get({source:'server'}),
   base.collection('inspections').get({source:'server'})
  ]);
  message('cloudVerify',
   '✅ อ่าน Firestore จากเซิร์ฟเวอร์สำเร็จ\n'+
   'โปรเจกต์ Firebase: '+FIREBASE_CONFIG.projectId+'\n'+
   'บัญชี: '+(cloudAuth.currentUser?.email||'(ไม่พบอีเมล)')+'\n'+
   'เส้นทาง: users / '+base.id+'\n'+
   'โครงการบน Cloud: '+ps.size+'\n'+
   'ประวัติบน Cloud: '+rs.size+'\n'+
   'โครงการในเครื่อง (ไม่รวม legacy): '+projects.filter(p=>p.id!=='legacy').length+'\n'+
   'ประวัติในเครื่อง: '+records.length+'\n'+
   'รายการที่มีภาพบน Cloud: '+rs.docs.filter(d=>!!d.data().image).length,
   'good');
 }catch(e){message('cloudVerify','❌ ยังตรวจสอบ Firestore บนเซิร์ฟเวอร์ไม่ได้: '+e.message+'\nตรวจสอบอินเทอร์เน็ต บัญชี และ Firestore Rules','bad')}
 finally{cloudBusy=false}
}
async function cloudSignIn(){
 if(!cloudAuth){alert('ต้องตั้งค่า Firebase ก่อน');return}
 try{await cloudAuth.signInWithEmailAndPassword($('cloudEmail').value.trim(),$('cloudPassword').value)}
 catch(e){cloudNotice('เข้าสู่ระบบไม่สำเร็จ: '+e.message,'bad')}
}
async function cloudRegister(){
 if(!cloudAuth){alert('ต้องตั้งค่า Firebase ก่อน');return}
 if(!confirm('สร้างบัญชีใหม่ด้วยอีเมลที่ระบุ?'))return;
 try{await cloudAuth.createUserWithEmailAndPassword($('cloudEmail').value.trim(),$('cloudPassword').value)}
 catch(e){cloudNotice('สมัครบัญชีไม่สำเร็จ: '+e.message,'bad')}
}
async function cloudSignOut(){if(cloudAuth)await cloudAuth.signOut()}
function cloudBase(){
 const u=cloudAuth?.currentUser;
 if(!u||!cloudDb)throw Error('กรุณาเข้าสู่ระบบ Firebase ก่อน');
 return cloudDb.collection('users').doc(u.uid);
}
function cloudDownload(){PrivateSync.retry()}
