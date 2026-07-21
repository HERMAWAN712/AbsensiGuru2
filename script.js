// ---------------------------------------------------------------------
// LAPISAN DATA — GOOGLE SHEETS SEBAGAI DATABASE
// Di platform asli (Codelet/Canva), window.dataSdk disuntikkan otomatis
// lewat script /_sdk/... Saat dibuka lokal (VS Code / hosting sendiri),
// script itu tidak ada, sehingga window.dataSdk perlu diganti secara
// manual di sini. Pengganti ini berkomunikasi langsung dengan Google
// Apps Script Web App yang terhubung ke spreadsheet Anda:
//   https://docs.google.com/spreadsheets/d/1m4vDpXy2Z3iu3ZuAKG-FuIPQ-rxE7jALzeQGUnSGiuc
// Setiap init() akan MEMBACA seluruh data dari sheet "Records".
// Setiap create()/update() akan MENULIS ke sheet "Records" tersebut.
// Jadi spreadsheet inilah "database" sesungguhnya dari aplikasi ini.
//
// CARA MENGISI URL:
//  1. Deploy Google Apps Script (lihat panduan di Portal Admin /
//     README.md) sebagai Web App, salin URL hasil deploy-nya.
//  2. Tempel URL itu ke DEFAULT_SPREADSHEET_WEB_APP_URL di bawah ini
//     agar SEMUA pengguna (semua Guru & Admin, di perangkat mana pun)
//     otomatis memakai spreadsheet yang sama sebagai database.
//     (Bisa juga diisi sementara lewat form "Integrasi Spreadsheet" di
//     Portal Admin, tapi itu hanya tersimpan di browser tersebut saja.)
// ---------------------------------------------------------------------
const DEFAULT_SPREADSHEET_WEB_APP_URL = ""; // <-- TEMPEL URL WEB APP APPS SCRIPT ANDA DI SINI

// Pembungkus aman untuk lucide.createIcons(): kalau library ikon dari CDN
// gagal/telat dimuat (mis. jaringan lambat atau diblokir firewall sekolah),
// panggilan ini TIDAK BOLEH menghentikan jalannya kode lain sesudahnya —
// cukup lewati render ikon-nya saja, sisanya tetap jalan normal.
function safeIcons(){
  try{
    if(window.lucide && typeof lucide.createIcons === "function") lucide.createIcons();
  }catch(err){
    console.warn("Ikon (lucide) gagal dimuat, dilewati saja:", err);
  }
}

function getWebAppUrl(){
  return (localStorage.getItem("sheets_script_url") || DEFAULT_SPREADSHEET_WEB_APP_URL || "").trim();
}

if(!window.dataSdk){
  window.dataSdk=(function(){
    const OFFLINE_CACHE_KEY="portal_kehadiran_guru_offline_cache";
    let onDataChanged=null;

    function offlineRead(){try{return JSON.parse(localStorage.getItem(OFFLINE_CACHE_KEY)||"[]")}catch(e){return[]}}
    function offlineWrite(data){localStorage.setItem(OFFLINE_CACHE_KEY,JSON.stringify(data))}
    function offlineId(){return "local_"+Date.now().toString(36)+"_"+Math.random().toString(36).slice(2,8)}

    async function fetchAll(){
      const url=getWebAppUrl();
      if(!url)return null;
      const res=await fetch(`${url}?t=${Date.now()}`,{method:"GET"});
      if(!res.ok)throw new Error("HTTP "+res.status);
      const json=await res.json();
      if(json.status!=="SUCCESS")throw new Error(json.message||"Gagal memuat data dari spreadsheet.");
      return json.data||[];
    }

    async function sendAction(action,data){
      const url=getWebAppUrl();
      if(!url)return null;
      const res=await fetch(url,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({action,data})});
      if(!res.ok)throw new Error("HTTP "+res.status);
      const json=await res.json();
      if(json.status!=="SUCCESS")throw new Error(json.message||"Gagal menyimpan ke spreadsheet.");
      return json;
    }

    return{
      async init({onDataChanged:cb}){
        onDataChanged=cb;
        if(!getWebAppUrl()){
          console.warn("URL Apps Script belum diisi — data sementara disimpan lokal di browser ini saja (bukan ke Google Sheets).");
          onDataChanged(offlineRead());
          return{isOk:true};
        }
        try{
          const data=await fetchAll();
          offlineWrite(data);
          onDataChanged(data);
          return{isOk:true};
        }catch(err){
          console.error("Gagal memuat data dari Google Sheets:",err);
          onDataChanged(offlineRead());
          return{isOk:false};
        }
      },
      async create(payload){
        if(!getWebAppUrl()){
          const data=offlineRead();
          data.push({...payload,__backendId:offlineId()});
          offlineWrite(data);
          onDataChanged&&onDataChanged(data);
          return{isOk:true};
        }
        try{
          await sendAction("create",payload);
          const data=await fetchAll();
          offlineWrite(data);
          onDataChanged&&onDataChanged(data);
          return{isOk:true};
        }catch(err){
          console.error("Gagal menyimpan ke Google Sheets:",err);
          return{isOk:false};
        }
      },
      async update(payload){
        if(!getWebAppUrl()){
          const data=offlineRead();
          const idx=data.findIndex(r=>r.__backendId===payload.__backendId);
          if(idx>=0)data[idx]={...payload};
          offlineWrite(data);
          onDataChanged&&onDataChanged(data);
          return{isOk:true};
        }
        try{
          await sendAction("update",{...payload,id:payload.__backendId});
          const data=await fetchAll();
          offlineWrite(data);
          onDataChanged&&onDataChanged(data);
          return{isOk:true};
        }catch(err){
          console.error("Gagal memperbarui data di Google Sheets:",err);
          return{isOk:false};
        }
      },
      async uploadFile(payload){
        // Karya siswa (file) hanya bisa disimpan permanen kalau spreadsheet
        // (Apps Script) sudah terhubung. Tanpa itu, kembalikan url:null —
        // pemanggil akan otomatis memakai penyimpanan sementara di sesi
        // browser ini saja (perilaku lama, hanya untuk demo/lokal).
        const url=getWebAppUrl();
        if(!url)return{isOk:true,url:null};
        try{
          const result=await sendAction("uploadWork",payload);
          return{isOk:true,url:result.url||null};
        }catch(err){
          console.error("Gagal mengunggah file karya siswa ke Drive:",err);
          return{isOk:false,url:null,message:err.message||""};
        }
      },
      async remove(payload){
        if(!getWebAppUrl()){
          const data=offlineRead();
          const idx=data.findIndex(r=>r.__backendId===payload.__backendId);
          if(idx>=0)data.splice(idx,1);
          offlineWrite(data);
          onDataChanged&&onDataChanged(data);
          return{isOk:true};
        }
        try{
          await sendAction("delete",{id:payload.__backendId});
          const data=await fetchAll();
          offlineWrite(data);
          onDataChanged&&onDataChanged(data);
          return{isOk:true};
        }catch(err){
          console.error("Gagal menghapus data di Google Sheets:",err);
          return{isOk:false};
        }
      }
    };
  })();
}
// ---------------------------------------------------------------------

const ENROLS=[
  {code:"GURU-SITI",name:"Ibu Siti Rahma, S.Pd.",school:"SMA Negeri 1 Jakarta",active:true},
  {code:"GURU-ANDI",name:"Bapak Andi Pratama, M.Pd.",school:"SMA Negeri 2 Bandung",active:true},
  {code:"GURU-DEWI",name:"Ibu Dewi Lestari, S.Pd.",school:"SMP Negeri 5 Surabaya",active:true},
  {code:"GURU-RUDI",name:"Bapak Rudi Hartono, S.Kom.",school:"SMK Negeri 1 Jakarta",active:true},
  {code:"GURU-HERMAWAN",name:"Bapak Hermawan",school:"",active:true}
];
const ADMIN_CODES=["4DM1N"];
const CLASSES=[
  {key:"tka",field:"siswa_tka",label:"TKA"},{key:"tkb",field:"siswa_tkb",label:"TKB"},
  ...Array.from({length:12},(_,i)=>({key:`kelas${i+1}`,field:`siswa_kelas${i+1}`,label:`Kelas ${i+1}`}))
];
const MAX_RECORDS=999,MAX_ATTACHMENT=5*1024*1024,MAX_WORK=10*1024*1024;
let records=[],teacher="",school="",sdkReady=false,busy=false,pendingLeave="",attachmentName="",editingEnrol=null,editingAdmin=null,toastTimer;
const pendingWork={1:null,2:null},sessionFiles=new Map(),$=id=>document.getElementById(id);
const screens={login:$("login-screen"),teacher:$("teacher-dashboard"),admin:$("admin-dashboard")};

function localDateKey(){const p=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Jakarta",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()),m=Object.fromEntries(p.map(x=>[x.type,x.value]));return `${m.year}-${m.month}-${m.day}`}
function longDate(){return new Intl.DateTimeFormat("id-ID",{timeZone:"Asia/Jakarta",weekday:"long",day:"numeric",month:"long",year:"numeric"}).format(new Date())}
function fmtDate(v){if(!v)return"—";return new Intl.DateTimeFormat("id-ID",{timeZone:"Asia/Jakarta",day:"numeric",month:"short",year:"numeric"}).format(new Date(v.includes("T")?v:`${v}T12:00:00+07:00`))}
function fmtTime(v){if(!v)return"—";return new Intl.DateTimeFormat("id-ID",{timeZone:"Asia/Jakarta",hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date(v)).replace(".",":")}
function fmtDateTime(v){return v?`${fmtDate(v)}, ${fmtTime(v)} WIB`:"—"}
function jakartaMinutes(){const p=new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Jakarta",hour:"2-digit",minute:"2-digit",hour12:false}).formatToParts(new Date()),m=Object.fromEntries(p.map(x=>[x.type,x.value]));return +m.hour*60 + +m.minute}
function showScreen(name){Object.entries(screens).forEach(([k,v])=>v.classList.toggle("hidden",k!==name));window.scrollTo({top:0,behavior:"smooth"})}
function toast(msg,tone="dark"){const e=$("toast");e.textContent=msg;e.className=`toast is-visible fixed bottom-5 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md rounded-2xl px-5 py-4 text-center font-semibold text-white shadow-2xl ${tone==="error"?"bg-rose-700":tone==="success"?"bg-teal-700":"bg-slate-900"}`;clearTimeout(toastTimer);toastTimer=setTimeout(()=>e.classList.remove("is-visible"),3200)}
function showError(id,msg){const e=$(id);e.textContent=msg;e.classList.toggle("hidden",!msg)}
function dataError(msg){showError("teacher-data-error",msg);showError("admin-data-error",msg)}
function emptyRecord(){return{teacher_name:"",date:"",check_in:"",check_out:"",status:"",note:"",attachment_name:"",materi:"",karya_semester1_name:"",karya_semester1_date:"",karya_semester1_url:"",karya_semester2_name:"",karya_semester2_date:"",karya_semester2_url:"",record_type:"attendance",siswa_tka:"",siswa_tkb:"",siswa_kelas1:"",siswa_kelas2:"",siswa_kelas3:"",siswa_kelas4:"",siswa_kelas5:"",siswa_kelas6:"",siswa_kelas7:"",siswa_kelas8:"",siswa_kelas9:"",siswa_kelas10:"",siswa_kelas11:"",siswa_kelas12:"",siswa_school:"",siswa_date:"",pengaduan_judul:"",pengaduan_kategori:"",pengaduan_pesan:"",pengaduan_status:"",pengaduan_date:""}}
function normalize(r){return{...emptyRecord(),...r,record_type:r.record_type||"attendance"}}
function attendanceRecords(){return records.filter(r=>r.record_type==="attendance")}
function studentRecords(){return records.filter(r=>r.record_type==="student_count")}
function complaintRecords(){return records.filter(r=>r.record_type==="complaint")}
function todayRecord(){return attendanceRecords().find(r=>r.teacher_name===teacher&&r.date===localDateKey())}
function teacherAttendanceRecord(){return attendanceRecords().find(r=>r.teacher_name===teacher)}
function schoolFor(name){return ENROLS.find(x=>x.name===name)?.school||"Belum tercatat"}
function statusOf(r){if(["Izin","Sakit"].includes(r.status))return r.status;if(r.check_in)return r.status||"Hadir";return r.status||"Tidak Hadir"}
function statusClass(s){if(s==="Izin")return"status-izin";if(s==="Sakit")return"status-sakit";if(["Tidak Hadir","Alfa"].includes(s))return"status-alfa";if(s==="Diproses")return"status-diproses";if(s==="Selesai")return"status-selesai";if(s==="Baru")return"status-baru";return"status-hadir"}
function classValue(r,c){return Math.max(0,Number(r[c.field])||0)}
function studentTotal(r){return CLASSES.reduce((sum,c)=>sum+classValue(r,c),0)}
function latestReports(){const map=new Map();studentRecords().forEach(r=>{const p=map.get(r.teacher_name);if(!p||(r.siswa_date||"")>(p.siswa_date||""))map.set(r.teacher_name,r)});return [...map.values()]}
function setBusy(v){busy=v;document.querySelectorAll("button[type='submit'],#checkin-button,#checkout-button,#save-leave,#semester1-save,#semester2-save").forEach(b=>{if(b.closest("#guru-login-form,#admin-login-form,#sheets-integration-form"))return;b.disabled=v||!sdkReady});updateTeacher()}

async function createRecord(payload){if(records.length>=MAX_RECORDS){toast("Batas 999 catatan telah tercapai.","error");return false}setBusy(true);dataError("");const result=await window.dataSdk.create(payload);setBusy(false);if(!result.isOk){dataError("Data belum berhasil disimpan ke spreadsheet. Periksa koneksi atau URL Apps Script.");toast("Gagal menyimpan data.","error");return false}return true}
async function updateRecord(payload){setBusy(true);dataError("");const result=await window.dataSdk.update(payload);setBusy(false);if(!result.isOk){dataError("Perubahan belum berhasil disimpan ke spreadsheet. Periksa koneksi atau URL Apps Script.");toast("Gagal memperbarui data.","error");return false}return true}
async function deleteRecordById(id){setBusy(true);dataError("");const result=await window.dataSdk.remove({__backendId:id});setBusy(false);if(!result||!result.isOk){dataError("Data belum berhasil dihapus. Periksa koneksi atau URL Apps Script.");toast("Gagal menghapus data.","error");return false}return true}
function baseAttendance(){return{...emptyRecord(),teacher_name:teacher,date:localDateKey(),record_type:"attendance"}}
function syncList(hostId,items,templateId,update){const host=$(hostId),existing=new Map([...host.children].map(e=>[e.dataset.id,e]));items.forEach(item=>{let e=existing.get(item.__backendId);if(!e){e=$(templateId).content.cloneNode(true).firstElementChild;host.appendChild(e)}else existing.delete(item.__backendId);e.dataset.id=item.__backendId;update(e,item)});existing.forEach(e=>e.remove());safeIcons()}

function updateTeacher(){
  if(!teacher)return;
  $("teacher-name").textContent=teacher;$("teacher-school").textContent=`Asal Sekolah: ${school||"Belum diisi"}`;$("today-date").textContent=longDate();
  if(!$("complaint-name").value)$("complaint-name").value=teacher;
  const r=todayRecord(),mins=jakartaMinutes(),ci=true,co=true;
  $("attendance-window").textContent="[Mode Uji Coba] Sesi Absen Masuk & Pulang aktif sepanjang hari (00:00–23:59 WIB).";
  $("attendance-status").textContent=r?statusOf(r):"Belum Check In";$("checkin-time").textContent=fmtTime(r?.check_in);$("checkout-time").textContent=fmtTime(r?.check_out);
  $("checkin-button").disabled=busy||!sdkReady||!ci||!!r?.check_in||["Izin","Sakit"].includes(r?.status);$("checkout-button").disabled=busy||!sdkReady||!co||!r?.check_in||!!r?.check_out;
  $("materi-field").classList.toggle("hidden",!!r?.check_in||["Izin","Sakit"].includes(r?.status));$("materi-display").classList.toggle("hidden",!r?.materi);$("materi-text").textContent=r?.materi||"";
  updateWork(1);updateWork(2);renderHistory();renderTeacherStudents();renderTeacherComplaints();
}
function updateWork(sem){const r=teacherAttendanceRecord(),saved=r?.[`karya_semester${sem}_name`]||"",date=r?.[`karya_semester${sem}_date`]||"",url=r?.[`karya_semester${sem}_url`]||"",pending=pendingWork[sem],name=pending?.name||saved,status=$(`semester${sem}-status`);status.textContent=saved?"Sudah upload":"Belum upload";status.className=`rounded-full px-3 py-1 text-xs font-bold ${saved?"status-uploaded":"status-pending"}`;$(`semester${sem}-name`).classList.toggle("hidden",!name);$(`semester${sem}-name`).textContent=name;$(`semester${sem}-time`).textContent=date?`Terakhir disimpan: ${fmtDateTime(date)}`:"Belum ada file tersimpan.";const dl=$(`semester${sem}-download`);dl.dataset.url=url;dl.disabled=!(url||sessionFiles.has(`${teacher}|${sem}`));document.querySelector(`label[for="semester${sem}-input"]`).classList.toggle("has-file",!!pending)}
function renderHistory(){const list=attendanceRecords().filter(r=>r.teacher_name===teacher&&(r.check_in||r.status)).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5);$("history-loading").classList.add("hidden");$("history-empty").classList.toggle("hidden",!!list.length);syncList("history-list",list,"history-template",(e,r)=>{e.querySelector(".history-date").textContent=fmtDate(r.date);e.querySelector(".history-times").textContent=`Masuk ${fmtTime(r.check_in)} • Pulang ${fmtTime(r.check_out)}`;const s=statusOf(r),b=e.querySelector(".history-status");b.textContent=s;b.className=`canva-tag history-status h-fit rounded-full px-3 py-1 text-sm font-bold ${statusClass(s)}`;e.querySelector(".history-note").textContent=r.note?`Catatan: ${r.note}`:""})}
function fillClassValues(host,r){host.replaceChildren(...CLASSES.map(c=>{const d=document.createElement("div");d.textContent=`${c.label}: ${classValue(r,c).toLocaleString("id-ID")}`;return d}))}
function renderTeacherStudents(){if(!teacher)return;const list=studentRecords().filter(r=>r.teacher_name===teacher).sort((a,b)=>(b.siswa_date||"").localeCompare(a.siswa_date||""));$("teacher-student-empty").classList.toggle("hidden",!!list.length);syncList("teacher-student-list",list,"teacher-student-template",(e,r)=>{e.querySelector(".teacher-student-school").textContent=r.siswa_school||school;e.querySelector(".teacher-student-time").textContent=fmtDateTime(r.siswa_date);e.querySelector(".teacher-student-total").textContent=studentTotal(r).toLocaleString("id-ID");fillClassValues(e.querySelector(".student-values"),r)})}
function renderTeacherComplaints(){if(!teacher)return;const list=complaintRecords().filter(r=>r.teacher_name===teacher).sort((a,b)=>(b.pengaduan_date||"").localeCompare(a.pengaduan_date||""));$("teacher-complaint-empty").classList.toggle("hidden",!!list.length);syncList("teacher-complaint-list",list,"teacher-complaint-template",(e,r)=>{e.querySelector(".teacher-complaint-title").textContent=r.pengaduan_judul;e.querySelector(".teacher-complaint-meta").textContent=`${r.pengaduan_kategori} • ${fmtDateTime(r.pengaduan_date)}`;e.querySelector(".teacher-complaint-message").textContent=r.pengaduan_pesan;const s=r.pengaduan_status||"Baru",b=e.querySelector(".teacher-complaint-status");b.textContent=s;b.className=`canva-tag teacher-complaint-status rounded-full px-3 py-1 text-xs font-bold ${statusClass(s)}`})}

$("tab-guru").addEventListener("click",()=>{$("tab-guru").className="canva-tabs flex-1 border-b-2 border-teal-700 pb-3 text-center font-bold text-teal-800";$("tab-admin").className="canva-tabs flex-1 border-b-2 border-transparent pb-3 text-center font-medium text-slate-500";$("guru-login").classList.remove("hidden");$("admin-login").classList.add("hidden")});
$("tab-admin").addEventListener("click",()=>{$("tab-admin").className="canva-tabs flex-1 border-b-2 border-teal-700 pb-3 text-center font-bold text-teal-800";$("tab-guru").className="canva-tabs flex-1 border-b-2 border-transparent pb-3 text-center font-medium text-slate-500";$("admin-login").classList.remove("hidden");$("guru-login").classList.add("hidden")});
$("guru-code").addEventListener("input",e=>{e.target.value=e.target.value.toUpperCase();$("guru-login-error").classList.add("hidden")});$("admin-code").addEventListener("input",e=>{e.target.value=e.target.value.toUpperCase();$("admin-login-error").classList.add("hidden")});
$("guru-login-form").addEventListener("submit",e=>{e.preventDefault();const match=ENROLS.find(x=>x.code===$("guru-code").value.trim().toUpperCase()&&x.active);if(!match){$("guru-login-error").classList.remove("hidden");return}teacher=match.name;school=match.school;$("complaint-date").value=localDateKey();showScreen("teacher");updateTeacher()});
$("admin-login-form").addEventListener("submit",e=>{e.preventDefault();if(!ADMIN_CODES.includes($("admin-code").value.trim().toUpperCase())){$("admin-login-error").classList.remove("hidden");return}$("admin-login-error").classList.add("hidden");refreshFilters();renderAdminAll();showScreen("admin")});
function logout(){teacher="";school="";$("guru-code").value="";$("admin-code").value="";showScreen("login")}$("teacher-logout").addEventListener("click",logout);$("admin-logout").addEventListener("click",logout);

$("checkin-button").addEventListener("click",async()=>{const mins=jakartaMinutes(),materi=$("materi-input").value.trim();if(!materi)return toast("Materi hari ini wajib diisi.","error");const r=todayRecord(),payload={...(r||baseAttendance()),check_in:new Date().toISOString(),status:"Hadir",materi},ok=r?await updateRecord(payload):await createRecord(payload);if(ok){$("materi-input").value="";toast("Check In berhasil dicatat.","success")}});
$("checkout-button").addEventListener("click",async()=>{const r=todayRecord(),mins=jakartaMinutes();if(!r)return toast("Harap lakukan Check In terlebih dahulu.","error");if(await updateRecord({...r,check_out:new Date().toISOString()}))toast("Check Out berhasil dicatat.","success")});
document.querySelectorAll("[data-note]").forEach(b=>b.addEventListener("click",async()=>{const note=b.dataset.note,r=todayRecord();if(["Izin","Sakit"].includes(note)){if(r?.check_in)return toast("Izin atau sakit tidak dapat dipilih setelah Check In.","error");pendingLeave=note;$("attachment-panel").classList.remove("hidden");$("attachment-requirement").textContent=note==="Izin"?"Unggah surat izin resmi yang sudah ditandatangani.":"Unggah surat keterangan dokter.";return}const payload={...(r||baseAttendance()),status:note,note},ok=r?await updateRecord(payload):await createRecord(payload);if(ok)toast(`Catatan ${note} berhasil disimpan.`,"success")}));
$("attachment-input").addEventListener("change",e=>{const f=e.target.files[0];attachmentName="";$("attachment-name").classList.add("hidden");if(!f)return;const ext=f.name.split(".").pop().toLowerCase();if(!["pdf","doc","docx","jpg","jpeg","png"].includes(ext)||f.size>MAX_ATTACHMENT){e.target.value="";showError("attachment-error","Gunakan PDF, DOC, DOCX, JPG, JPEG, atau PNG maksimal 5 MB.");return}attachmentName=f.name;$("attachment-name").textContent=f.name;$("attachment-name").classList.remove("hidden");showError("attachment-error","")});
$("save-leave").addEventListener("click",async()=>{if(!pendingLeave||!attachmentName)return toast("Pilih lampiran terlebih dahulu.","error");const r=todayRecord(),payload={...(r||baseAttendance()),status:pendingLeave,note:pendingLeave,check_in:"",check_out:"",attachment_name:attachmentName},ok=r?await updateRecord(payload):await createRecord(payload);if(ok){$("attachment-panel").classList.add("hidden");toast(`Laporan ${pendingLeave} tersimpan.`,"success");pendingLeave="";attachmentName=""}});
$("cancel-leave").addEventListener("click",()=>{$("attachment-panel").classList.add("hidden");pendingLeave="";attachmentName=""});

function fileToBase64(f){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",").pop());reader.onerror=()=>reject(reader.error);reader.readAsDataURL(f)})}
[1,2].forEach(sem=>{$(`semester${sem}-input`).addEventListener("change",e=>{const f=e.target.files[0];pendingWork[sem]=null;if(!f)return updateWork(sem);const ext=f.name.split(".").pop().toLowerCase();if(!["zip","jpg","jpeg","png"].includes(ext)||f.size>MAX_WORK){e.target.value="";return toast("Gunakan ZIP, JPG, JPEG, atau PNG maksimal 10 MB.","error")}pendingWork[sem]=f;updateWork(sem)});$(`semester${sem}-save`).addEventListener("click",async()=>{const f=pendingWork[sem];if(!f)return toast(`Pilih file Semester ${sem} terlebih dahulu.`,"error");setBusy(true);let uploadedUrl="";try{const base64=await fileToBase64(f);const uploadResult=await window.dataSdk.uploadFile({base64,filename:f.name,mimeType:f.type,teacher,semester:sem});if(!uploadResult.isOk){setBusy(false);dataError("File belum berhasil diunggah ke Drive. Periksa koneksi atau URL Apps Script.");toast(uploadResult.message?`Gagal mengunggah file: ${uploadResult.message}`:"Gagal mengunggah file.","error");return}uploadedUrl=uploadResult.url||""}catch(err){console.error("Gagal membaca/mengunggah file:",err);setBusy(false);toast("Gagal membaca file untuk diunggah.","error");return}const r=teacherAttendanceRecord(),payload={...(r||baseAttendance())};payload[`karya_semester${sem}_name`]=f.name;payload[`karya_semester${sem}_date`]=new Date().toISOString();payload[`karya_semester${sem}_url`]=uploadedUrl;const ok=r?await updateRecord(payload):await createRecord(payload);if(ok){const old=sessionFiles.get(`${teacher}|${sem}`);if(old)URL.revokeObjectURL(old.url);sessionFiles.set(`${teacher}|${sem}`,{url:URL.createObjectURL(f),name:f.name});pendingWork[sem]=null;updateWork(sem);toast(`Karya Semester ${sem} berhasil dicatat${uploadedUrl?"":" (sementara, di sesi ini saja — hubungkan spreadsheet untuk simpan permanen)"}.`,"success")}});$(`semester${sem}-download`).addEventListener("click",()=>openWork($(`semester${sem}-download`).dataset.url,teacher,sem))});
function openWork(url,name,sem){if(url)return window.open(url,"_blank","noopener");const f=sessionFiles.get(`${name}|${sem}`);if(!f)return toast("File asli tidak tersedia setelah halaman dimuat ulang.","error");const a=document.createElement("a");a.href=f.url;a.download=f.name;document.body.appendChild(a);a.click();a.remove()}

function updateLiveTotal(){$("student-total-live").textContent=CLASSES.reduce((sum,c)=>sum+(parseInt($(`student-${c.key}`).value)||0),0).toLocaleString("id-ID")}
CLASSES.forEach(c=>$(`student-${c.key}`).addEventListener("input",updateLiveTotal));
$("student-report-form").addEventListener("submit",async e=>{e.preventDefault();const values=CLASSES.map(c=>Number($(`student-${c.key}`).value));if(values.some(v=>!Number.isInteger(v)||v<0)){showError("student-error","Semua jumlah siswa harus berupa bilangan bulat nol atau lebih.");return}showError("student-error","");const payload={...emptyRecord(),record_type:"student_count",teacher_name:teacher,siswa_school:school||"Belum diisi",siswa_date:new Date().toISOString()};CLASSES.forEach((c,i)=>payload[c.field]=String(values[i]));if(await createRecord(payload)){CLASSES.forEach(c=>$(`student-${c.key}`).value=0);updateLiveTotal();toast("Laporan jumlah siswa per kelas berhasil dikirim.","success")}});

$("complaint-form").addEventListener("submit",async e=>{e.preventDefault();const title=$("complaint-subject").value.trim(),message=$("complaint-message").value.trim();if(!title||!message){showError("complaint-error","Judul dan isi pesan wajib diisi.");return}showError("complaint-error","");const date=$("complaint-date").value||localDateKey(),payload={...emptyRecord(),record_type:"complaint",teacher_name:$("complaint-name").value.trim()||teacher,pengaduan_judul:title,pengaduan_kategori:$("complaint-category").value,pengaduan_pesan:message,pengaduan_status:"Baru",pengaduan_date:new Date(`${date}T12:00:00+07:00`).toISOString()};if(await createRecord(payload)){$("complaint-subject").value="";$("complaint-message").value="";toast("Permintaan / pengaduan berhasil dikirim.","success")}});

function ensureMetricCards(){const host=$("class-metrics");if(host.children.length)return;CLASSES.forEach(c=>{const e=$("class-metric-template").content.cloneNode(true).firstElementChild;e.dataset.classKey=c.key;e.querySelector(".class-metric-label").textContent=c.label;host.appendChild(e)})}
function renderStudentAdmin(){ensureMetricCards();const latest=latestReports(),totals=Object.fromEntries(CLASSES.map(c=>[c.key,0]));latest.forEach(r=>CLASSES.forEach(c=>totals[c.key]+=classValue(r,c)));CLASSES.forEach(c=>{const e=$("class-metrics").querySelector(`[data-class-key="${c.key}"]`);e.querySelector(".class-metric-value").textContent=totals[c.key].toLocaleString("id-ID")});$("grand-total").textContent=CLASSES.reduce((s,c)=>s+totals[c.key],0).toLocaleString("id-ID");renderSchoolSummary(latest);renderStudentDetails(studentRecords())}
function renderSchoolSummary(reports){const schools=new Map();reports.forEach(r=>{const name=r.siswa_school||schoolFor(r.teacher_name),item=schools.get(name)||{__backendId:name,name,teachers:new Set()};item.teachers.add(r.teacher_name);CLASSES.forEach(c=>item[c.key]=(item[c.key]||0)+classValue(r,c));schools.set(name,item)});const list=[...schools.values()].sort((a,b)=>a.name.localeCompare(b.name,"id"));$("school-summary-empty").classList.toggle("hidden",!!list.length);syncList("school-summary-list",list,"school-summary-template",(e,item)=>{e.querySelector(".school-summary-name").textContent=item.name;e.querySelector(".school-summary-meta").textContent=`${item.teachers.size} Guru dengan laporan terbaru`;e.querySelector(".school-summary-total").textContent=CLASSES.reduce((s,c)=>s+(item[c.key]||0),0).toLocaleString("id-ID");const host=e.querySelector(".school-values");host.replaceChildren(...CLASSES.map(c=>{const d=document.createElement("div");d.textContent=`${c.label}: ${(item[c.key]||0).toLocaleString("id-ID")}`;return d}))})}
function renderStudentDetails(list){const rows=[];[...list].sort((a,b)=>(b.siswa_date||"").localeCompare(a.siswa_date||"")).forEach(r=>rows.push(r));$("admin-student-area").classList.toggle("hidden",!rows.length);$("admin-student-empty").classList.toggle("hidden",!!rows.length);syncList("admin-student-list",rows,"admin-student-template",(e,r)=>{e.querySelector(".admin-student-teacher").textContent=r.teacher_name||"Tanpa Nama";e.querySelector(".admin-student-total").textContent=`Total: ${studentTotal(r).toLocaleString("id-ID")}`;e.querySelector(".admin-student-time").textContent=fmtDateTime(r.siswa_date)})}

function renderAdminComplaints(){const list=complaintRecords().sort((a,b)=>(b.pengaduan_date||"").localeCompare(a.pengaduan_date||"")),counts={Baru:0,Diproses:0,Selesai:0};list.forEach(r=>counts[r.pengaduan_status||"Baru"]++);$("complaint-new-count").textContent=counts.Baru;$("complaint-process-count").textContent=counts.Diproses;$("complaint-done-count").textContent=counts.Selesai;$("admin-complaint-area").classList.toggle("hidden",!list.length);$("admin-complaint-empty").classList.toggle("hidden",!!list.length);syncList("admin-complaint-list",list,"admin-complaint-template",(e,r)=>{e.querySelector(".admin-complaint-teacher").textContent=r.teacher_name||"Tanpa nama";e.querySelector(".admin-complaint-time").textContent=fmtDateTime(r.pengaduan_date);const cat=e.querySelector(".admin-complaint-category");cat.textContent=r.pengaduan_kategori;cat.className=`admin-complaint-category mt-2 inline-flex rounded-full px-2 py-1 text-xs font-bold ${r.pengaduan_kategori==="Pengaduan"?"status-pengaduan":"status-permintaan"}`;e.querySelector(".admin-complaint-title").textContent=r.pengaduan_judul;e.querySelector(".admin-complaint-message").textContent=r.pengaduan_pesan;const s=r.pengaduan_status||"Baru",b=e.querySelector(".admin-complaint-status");b.textContent=s;b.className=`canva-tag admin-complaint-status rounded-full px-3 py-1 text-xs font-bold ${statusClass(s)}`;e.querySelectorAll("[data-status]").forEach(btn=>btn.disabled=busy||btn.dataset.status===s)})}
$("admin-complaint-list").addEventListener("click",async e=>{const b=e.target.closest("[data-status]"),row=e.target.closest("[data-id]");if(!b||!row)return;const r=records.find(x=>x.__backendId===row.dataset.id);if(r&&await updateRecord({...r,pengaduan_status:b.dataset.status}))toast(`Status diubah menjadi ${b.dataset.status}.`,"success")});

function renderAttendance(){const name=$("attendance-teacher-filter").value,date=$("attendance-date-filter").value,list=attendanceRecords().filter(r=>(!name||r.teacher_name===name)&&(!date||r.date===date)&&(r.check_in||r.status)),c={present:0,permit:0,sick:0,absent:0};list.forEach(r=>{const s=statusOf(r);if(["Hadir","Terlambat"].includes(s))c.present++;else if(s==="Izin")c.permit++;else if(s==="Sakit")c.sick++;else c.absent++});$("summary-present").textContent=c.present;$("summary-permit").textContent=c.permit;$("summary-sick").textContent=c.sick;$("summary-absent").textContent=c.absent;$("summary-context").textContent=`${list.length} laporan tersimpan`;$("attendance-report-area").classList.toggle("hidden",!list.length);$("attendance-empty").classList.toggle("hidden",!!list.length);syncList("attendance-report-list",list.sort((a,b)=>b.date.localeCompare(a.date)),"attendance-row-template",(e,r)=>{e.querySelector(".attendance-teacher").textContent=r.teacher_name;e.querySelector(".attendance-school").textContent=schoolFor(r.teacher_name);e.querySelector(".attendance-materi").textContent=r.materi?`Materi: ${r.materi}`:"";e.querySelector(".attendance-date").textContent=fmtDate(r.date);e.querySelector(".attendance-times").textContent=`Masuk ${fmtTime(r.check_in)} • Pulang ${fmtTime(r.check_out)}`;const s=statusOf(r),b=e.querySelector(".attendance-row-status");b.textContent=s;b.className=`canva-tag attendance-row-status rounded-full px-3 py-1 text-sm font-bold ${statusClass(s)}`;e.querySelector(".attendance-attachment").textContent=r.attachment_name||"Tanpa lampiran"})}
function workRows(){const rows=[];attendanceRecords().forEach(r=>[1,2].forEach(sem=>{if(r[`karya_semester${sem}_name`]){rows.push({...r,__backendId:`${r.__backendId}-${sem}`,__realId:r.__backendId,semester:sem,name:r[`karya_semester${sem}_name`],uploadDate:r[`karya_semester${sem}_date`]||"",url:r[`karya_semester${sem}_url`]||""})}}));return rows}
function renderAdminWork(){const teacherFilter=$("work-teacher-filter").value,sem=$("work-semester-filter").value,rows=workRows().filter(r=>(!teacherFilter||r.teacher_name===teacherFilter)&&(!sem||String(r.semester)===sem));$("admin-work-area").classList.toggle("hidden",!rows.length);$("admin-work-empty").classList.toggle("hidden",!!rows.length);syncList("admin-work-list",rows,"work-row-template",(e,r)=>{e.querySelector(".work-teacher").textContent=r.teacher_name;e.querySelector(".work-row-semester").textContent=`Semester ${r.semester}`;e.querySelector(".work-file").textContent=r.name||"Belum upload";const st=e.querySelector(".work-status");st.textContent=r.name?"Sudah upload":"Belum upload";st.className=`work-status mt-1 inline-flex rounded-full px-2 py-1 text-xs font-bold ${r.name?"status-uploaded":"status-pending"}`;e.querySelector(".work-time").textContent=fmtDateTime(r.uploadDate);const b=e.querySelector(".work-row-download"),sessionAvailable=sessionFiles.has(`${r.teacher_name}|${r.semester}`),available=!!r.url||sessionAvailable;b.classList.toggle("hidden",!available);b.dataset.teacher=r.teacher_name;b.dataset.semester=r.semester;b.dataset.url=r.url||"";b.querySelector("[data-template-id='work-row-download-text']").textContent=r.url?"Lihat / Unduh":"Unduh (sesi ini)"})}
$("admin-work-list").addEventListener("click",e=>{const b=e.target.closest(".work-row-download");if(b)openWork(b.dataset.url,b.dataset.teacher,+b.dataset.semester)});

// --- Aksi Edit / Hapus tabel admin ---
function toggleConfirm(row,confirmSel,deleteSel){row.querySelector(deleteSel).classList.add("hidden");row.querySelector(confirmSel).classList.remove("hidden");row.querySelector(confirmSel).classList.add("flex")}

$("admin-student-list").addEventListener("click",async e=>{const row=e.target.closest("[data-id]");if(!row)return;const r=records.find(x=>x.__backendId===row.dataset.id);if(!r)return;if(e.target.closest(".student-edit"))return openEditModal("student",r);if(e.target.closest(".student-delete"))return toggleConfirm(row,".student-confirm",".student-delete");if(e.target.closest(".student-cancel-delete"))return renderStudentAdmin();if(e.target.closest(".student-confirm-delete")){if(await deleteRecordById(r.__backendId))toast("Laporan jumlah siswa dihapus.","success")}});

$("attendance-report-list").addEventListener("click",async e=>{const row=e.target.closest("[data-id]");if(!row)return;const r=records.find(x=>x.__backendId===row.dataset.id);if(!r)return;if(e.target.closest(".attendance-edit"))return openEditModal("attendance",r);if(e.target.closest(".attendance-delete"))return toggleConfirm(row,".attendance-confirm",".attendance-delete");if(e.target.closest(".attendance-cancel-delete"))return renderAttendance();if(e.target.closest(".attendance-confirm-delete")){if(await deleteRecordById(r.__backendId))toast("Laporan kehadiran dihapus.","success")}});

$("admin-work-list").addEventListener("click",async e=>{const row=e.target.closest("[data-id]");if(!row)return;const realId=row.dataset.id.replace(/-(1|2)$/,"");const sem=+row.dataset.id.slice(-1);const r=records.find(x=>x.__backendId===realId);if(!r)return;if(e.target.closest(".work-edit"))return openEditModal("work",{...r,semester:sem,name:r[`karya_semester${sem}_name`],__realId:realId});if(e.target.closest(".work-delete"))return toggleConfirm(row,".work-confirm",".work-delete");if(e.target.closest(".work-cancel-delete"))return renderAdminWork();if(e.target.closest(".work-confirm-delete")){const payload={...r};payload[`karya_semester${sem}_name`]="";payload[`karya_semester${sem}_date`]="";if(await updateRecord(payload))toast("Karya siswa dihapus.","success")}});

$("admin-complaint-list").addEventListener("click",async e=>{const row=e.target.closest("[data-id]");if(!row)return;const r=records.find(x=>x.__backendId===row.dataset.id);if(!r)return;if(e.target.closest(".complaint-edit"))return openEditModal("complaint",r);if(e.target.closest(".complaint-delete"))return toggleConfirm(row,".complaint-confirm",".complaint-delete");if(e.target.closest(".complaint-cancel-delete"))return renderAdminComplaints();if(e.target.closest(".complaint-confirm-delete")){if(await deleteRecordById(r.__backendId))toast("Permintaan / pengaduan dihapus.","success")}});

function fieldRow(label,type,field,value,options){const d=document.createElement("div");const l=document.createElement("label");l.className="mb-1.5 block text-sm font-semibold text-slate-700";l.textContent=label;let input;if(type==="select"){input=document.createElement("select");input.className="field";(options||[]).forEach(o=>{const op=document.createElement("option");op.value=o;op.textContent=o;if(o===value)op.selected=true;input.appendChild(op)})}else if(type==="textarea"){input=document.createElement("textarea");input.className="field";input.value=value}else{input=document.createElement("input");input.type=type;input.className="field";input.value=value}input.dataset.field=field;d.appendChild(l);d.appendChild(input);return d}

let editingRecordId=null,editingRecordType=null;
function openEditModal(type,record){editingRecordId=type==="work"?record.__realId:record.__backendId;editingRecordType=type;const form=$("admin-edit-form");form.replaceChildren();const title=$("admin-edit-title");
  if(type==="student"){title.textContent="Edit Laporan Jumlah Siswa";const wrap=document.createElement("div");wrap.className="grid grid-cols-2 gap-3 sm:grid-cols-4 max-h-64 overflow-y-auto pr-1";CLASSES.forEach(c=>{const d=document.createElement("div");const l=document.createElement("label");l.className="mb-1 block text-xs font-semibold text-slate-600";l.textContent=c.label;const i=document.createElement("input");i.type="number";i.min="0";i.step="1";i.className="field";i.dataset.field=c.field;i.value=classValue(record,c);d.appendChild(l);d.appendChild(i);wrap.appendChild(d)});form.appendChild(wrap)}
  else if(type==="attendance"){title.textContent="Edit Laporan Kehadiran";form.appendChild(fieldRow("Status","select","status",record.status||"Hadir",["Hadir","Terlambat","Izin","Sakit","Tidak Hadir"]));form.appendChild(fieldRow("Materi Pelajaran","text","materi",record.materi||""))}
  else if(type==="complaint"){title.textContent="Edit Permintaan / Pengaduan";form.appendChild(fieldRow("Judul","text","pengaduan_judul",record.pengaduan_judul||""));form.appendChild(fieldRow("Kategori","select","pengaduan_kategori",record.pengaduan_kategori||"Permintaan",["Permintaan","Pengaduan"]));form.appendChild(fieldRow("Isi Pesan","textarea","pengaduan_pesan",record.pengaduan_pesan||""))}
  else if(type==="work"){title.textContent=`Edit Nama File Karya Semester ${record.semester}`;form.appendChild(fieldRow("Nama File","text",`karya_semester${record.semester}_name`,record.name||""))}
  const actions=document.createElement("div");actions.className="mt-2 flex gap-3";const save=document.createElement("button");save.type="submit";save.className="canva-button primary-btn min-h-11 rounded-xl px-5 font-bold";save.textContent="Simpan Perubahan";const cancel=document.createElement("button");cancel.type="button";cancel.className="canva-button secondary-btn min-h-11 rounded-xl border px-5 font-bold";cancel.textContent="Batal";cancel.addEventListener("click",closeEditModal);actions.appendChild(save);actions.appendChild(cancel);form.appendChild(actions);
  $("admin-edit-modal").classList.remove("hidden");$("admin-edit-modal").classList.add("flex");safeIcons()}
function closeEditModal(){editingRecordId=null;editingRecordType=null;$("admin-edit-modal").classList.add("hidden");$("admin-edit-modal").classList.remove("flex")}
$("admin-edit-close").addEventListener("click",closeEditModal);
$("admin-edit-modal").addEventListener("click",e=>{if(e.target.id==="admin-edit-modal")closeEditModal()});
$("admin-edit-form").addEventListener("submit",async e=>{e.preventDefault();const r=records.find(x=>x.__backendId===editingRecordId);if(!r)return closeEditModal();const fields=[...$("admin-edit-form").querySelectorAll("[data-field]")];const payload={...r};fields.forEach(f=>{const isNumber=f.type==="number";payload[f.dataset.field]=isNumber?String(Math.max(0,parseInt(f.value)||0)):f.value.trim()});const ok=await updateRecord(payload);if(ok){toast("Perubahan berhasil disimpan.","success");closeEditModal()}});

function refreshFilters(){["attendance-teacher-filter","work-teacher-filter"].forEach(id=>{const s=$(id),old=s.value;[...s.options].slice(1).forEach(o=>o.remove());[...new Set([...ENROLS.map(x=>x.name),...attendanceRecords().map(x=>x.teacher_name)])].filter(Boolean).sort().forEach(n=>{const o=document.createElement("option");o.value=n;o.textContent=n;s.appendChild(o)});s.value=old})}
$("attendance-filter-form").addEventListener("submit",e=>e.preventDefault());$("work-filter-form").addEventListener("submit",e=>e.preventDefault());$("attendance-teacher-filter").addEventListener("change",renderAttendance);$("attendance-date-filter").addEventListener("change",renderAttendance);$("attendance-reset").addEventListener("click",()=>{$("attendance-teacher-filter").value="";$("attendance-date-filter").value="";renderAttendance()});$("work-teacher-filter").addEventListener("change",renderAdminWork);$("work-semester-filter").addEventListener("change",renderAdminWork);$("work-reset").addEventListener("click",()=>{$("work-teacher-filter").value="";$("work-semester-filter").value="";renderAdminWork()});



function renderEnrol(){const active=ENROLS.filter(x=>x.active).length;$("enrol-count").textContent=`${active} enrol aktif`;$("enrol-list").replaceChildren(...ENROLS.map((x,i)=>{const e=$("enrol-row-template").content.cloneNode(true).firstElementChild;e.dataset.index=i;e.querySelector(".enrol-row-code").textContent=x.code;e.querySelector(".enrol-row-teacher").textContent=x.name;e.querySelector(".enrol-row-school").textContent=x.school||"Asal sekolah belum diisi";const s=e.querySelector(".enrol-row-status");s.textContent=x.active?"Aktif":"Nonaktif";s.className=`canva-tag enrol-row-status rounded-full px-3 py-1 text-xs font-bold ${x.active?"status-aktif":"status-nonaktif"}`;return e}));safeIcons()}
function resetEnrol(){editingEnrol=null;$("enrol-form").reset();$("enrol-active").checked=true;$("enrol-cancel-edit").classList.add("hidden");document.querySelector(".enrol-add").classList.remove("hidden");document.querySelector(".enrol-edit").classList.add("hidden");showError("enrol-error","")}
$("enrol-form").addEventListener("submit",e=>{e.preventDefault();const code=$("enrol-code").value.trim().toUpperCase(),name=$("enrol-name").value.trim(),schoolName=$("enrol-school").value.trim();if(!code||!name){showError("enrol-error","Kode enrol dan nama Guru wajib diisi.");return}if(ENROLS.some((x,i)=>x.code===code&&i!==editingEnrol))return toast("Kode enrol sudah digunakan.","error");const item={code,name,school:schoolName,active:$("enrol-active").checked};const isNew = editingEnrol===null;isNew?ENROLS.push(item):ENROLS[editingEnrol]=item;resetEnrol();renderEnrol();refreshFilters();toast("Data enrol berhasil disimpan.","success")});
$("enrol-cancel-edit").addEventListener("click",resetEnrol);
$("enrol-list").addEventListener("click",e=>{const row=e.target.closest("[data-index]");if(!row)return;const i=+row.dataset.index,x=ENROLS[i];if(e.target.closest(".enrol-row-edit")){editingEnrol=i;$("enrol-code").value=x.code;$("enrol-name").value=x.name;$("enrol-school").value=x.school;$("enrol-active").checked=x.active;$("enrol-cancel-edit").classList.remove("hidden");document.querySelector(".enrol-add").classList.add("hidden");document.querySelector(".enrol-edit").classList.remove("hidden")}if(e.target.closest(".enrol-row-delete")){row.querySelector(".enrol-row-delete").classList.add("hidden");row.querySelector(".enrol-confirm").classList.remove("hidden");row.querySelector(".enrol-confirm").classList.add("flex")}if(e.target.closest(".enrol-cancel-delete"))renderEnrol();if(e.target.closest(".enrol-confirm-delete")){ENROLS.splice(i,1);resetEnrol();renderEnrol();refreshFilters();toast("Data enrol dihapus.","success")}});

function renderAdminEnrol(){$("admin-enrol-count").textContent=`${ADMIN_CODES.length} admin aktif`;$("admin-enrol-list").replaceChildren(...ADMIN_CODES.map((code,i)=>{const e=$("admin-enrol-row-template").content.cloneNode(true).firstElementChild;e.dataset.index=i;e.querySelector(".admin-enrol-row-code").textContent=code;return e}));safeIcons()}
function resetAdminEnrol(){editingAdmin=null;$("admin-enrol-form").reset();$("admin-enrol-cancel").classList.add("hidden");document.querySelector(".admin-enrol-add").classList.remove("hidden");document.querySelector(".admin-enrol-edit").classList.add("hidden");showError("admin-enrol-error","")}
$("admin-enrol-form").addEventListener("submit",e=>{e.preventDefault();const code=$("admin-enrol-code").value.trim().toUpperCase();if(!code){showError("admin-enrol-error","Kode enrol Admin tidak boleh kosong.");return}if(ADMIN_CODES.some((x,i)=>x===code&&i!==editingAdmin))return toast("Kode enrol Admin sudah digunakan.","error");editingAdmin===null?ADMIN_CODES.push(code):ADMIN_CODES[editingAdmin]=code;resetAdminEnrol();renderAdminEnrol();toast("Data enrol Admin berhasil disimpan.","success")});
$("admin-enrol-cancel").addEventListener("click",resetAdminEnrol);
$("admin-enrol-list").addEventListener("click",e=>{const row=e.target.closest("[data-index]");if(!row)return;const i=+row.dataset.index;if(e.target.closest(".admin-enrol-row-edit")){editingAdmin=i;$("admin-enrol-code").value=ADMIN_CODES[i];$("admin-enrol-cancel").classList.remove("hidden");document.querySelector(".admin-enrol-add").classList.add("hidden");document.querySelector(".admin-enrol-edit").classList.remove("hidden")}if(e.target.closest(".admin-enrol-row-delete")){if(ADMIN_CODES.length<=1)return toast("Harus ada minimal satu kode Admin aktif.","error");row.querySelector(".admin-enrol-row-delete").classList.add("hidden");row.querySelector(".admin-enrol-confirm").classList.remove("hidden");row.querySelector(".admin-enrol-confirm").classList.add("flex")}if(e.target.closest(".admin-enrol-cancel-delete"))renderAdminEnrol();if(e.target.closest(".admin-enrol-confirm-delete")){ADMIN_CODES.splice(i,1);resetAdminEnrol();renderAdminEnrol();toast("Kode Admin dihapus.","success")}});

function renderAdminAll(){renderAttendance();renderStudentAdmin();renderAdminComplaints();renderAdminWork();renderEnrol();renderAdminEnrol()}

// Pengaturan URL Google Apps Script (database spreadsheet) dari Portal Admin
document.addEventListener("DOMContentLoaded", () => {
  const urlInput = $("sheets-script-url");
  if (urlInput) {
    urlInput.value = getWebAppUrl();
  }

  $("sheets-integration-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const url = urlInput.value.trim();
    if (url && !url.startsWith("https://")) {
      toast("URL Web App harus menggunakan HTTPS.", "error");
      return;
    }
    localStorage.setItem("sheets_script_url", url);
    toast("URL database spreadsheet berhasil disimpan! Memuat ulang data...", "success");
    setBusy(true);
    await init();
  });

  $("test-sync").addEventListener("click", async () => {
    const url = getWebAppUrl();
    if (!url) {
      toast("Harap simpan URL Web App Apps Script terlebih dahulu.", "error");
      return;
    }
    toast("Menguji koneksi ke spreadsheet...", "dark");
    try {
      const res = await fetch(`${url}?t=${Date.now()}`, { method: "GET" });
      if (!res.ok) {
        toast(`Koneksi gagal: server merespons HTTP ${res.status}. Pastikan deployment Apps Script sudah versi terbaru (bukan versi lama).`, "error");
        return;
      }
      let json;
      try {
        json = await res.json();
      } catch (parseErr) {
        toast("Koneksi gagal: respons bukan JSON yang valid. Biasanya berarti URL mengarah ke halaman login Google, bukan ke Web App — pastikan akses deployment diset ke 'Anyone'.", "error");
        return;
      }
      if (json.status === "SUCCESS") {
        toast(`Koneksi berhasil! ${Array.isArray(json.data) ? json.data.length : 0} baris data ditemukan di spreadsheet.`, "success");
      } else {
        toast(`Koneksi gagal: ${json.message || "Respons tidak dikenali."}`, "error");
      }
    } catch (err) {
      console.error("Uji koneksi gagal:", err);
      if (location.protocol === "file:") {
        toast("Koneksi gagal karena halaman ini dibuka langsung dari file (file://), bukan dari server web. Browser memblokir permintaan seperti ini. Jalankan lewat server lokal (mis. ekstensi 'Live Server' di VS Code, atau 'python -m http.server') lalu buka lewat http://localhost, baru coba lagi.", "error");
        return;
      }
      toast("Koneksi gagal terkirim (biasanya karena CORS/deployment). Pastikan: (1) deployment dibuat ulang setiap kali kode diubah, (2) akses diset 'Anyone', (3) URL diakhiri dengan /exec.", "error");
    }
  });
});

async function init(){const result=await window.dataSdk.init({onDataChanged(data){records=(Array.isArray(data)?data:[]).map(normalize);$("history-loading").classList.add("hidden");refreshFilters();updateTeacher();renderAdminAll()}});sdkReady=result.isOk;if(!result.isOk)dataError(getWebAppUrl()?(location.protocol==="file:"?"Spreadsheet belum terhubung: halaman ini dibuka lewat file:// sehingga browser memblokir koneksi ke server. Jalankan lewat server lokal (http://localhost) agar bisa terhubung.":"Spreadsheet belum dapat terhubung. Periksa URL Apps Script atau muat ulang halaman."):"Belum terhubung ke spreadsheet — data tersimpan sementara di browser ini saja.");setBusy(false)}
document.addEventListener("DOMContentLoaded",()=>{safeIcons();$("complaint-date").value=localDateKey();renderEnrol();renderAdminEnrol();ensureMetricCards();setBusy(true);init()});
