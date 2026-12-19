import {NAMES,COUNTS,WEEK,dateISO,plan,HIJRI_MONTHS,hijriKey,hijriDates,hijriParts,formatHijriDay,formatHijriFull,showHijriDate,parseHijriDate,readHijriMonth,shiftHijriMonth,normalizeSaudiMobile,reportDays,periodReportText,isWeekend,lastTeachingDay,readonlySheetURL,readonlyWhatsAppURL} from './core.mjs';
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=formatHijriDay;
const num=n=>new Intl.NumberFormat('ar-SA').format(n);
const span=a=>a?.length?a.map(x=>NAMES[x.s]+' '+num(x.from)+(x.from===x.to?'':' إلى '+num(x.to))).join('، '):'مراجعة عامة';
const legacyKey='athat-wird-demo-v1',today=dateISO();let key=legacyKey,holdsKey='wird-shares-revisions-v1';
const initial={selected:'t1',students:[{id:'t1',name:'الطالب التجريبي ١',group:'الأول المتوسط · الفصل ١',log:[{d:lastTeachingDay(today),attendance:'حاضر',rating:'متقن',memo:'سورة النبأ، ١ إلى ١٠',review:'الإخلاص والفلق',next:'سورة النبأ، ١١ إلى ١٦',outcome:'اكتمل'}],plans:[]},{id:'t2',name:'الطالب التجريبي ٢',group:'الأول المتوسط · الفصل ١',log:[],plans:[]}]};
let state=structuredClone(initial);
let tab='register',guardian=false,preview=null,planDraft=null,status='',role='loading', shares={}, holds={}, busy=false, selectedRemote=null;
let period=hijriKey(today), anchor=today, mode='month', recordBack='register', feedbackStore=new Map(),feedbackLoading=new Set(), feedbackDraft=null;
let identity=null,emailEnabled=false,legacyEnabled=true,emailSent=false,phoneEnabled=false,phonePending=null,phoneNumber='',enrollment={circles:[],requests:[]},joinCircle=null,requestDetail=null;
const joinId=/^\/join\/([a-f0-9-]{36})$/.exec(location.pathname)?.[1];
const requestId=/^\/request\/([a-f0-9-]{36})$/.exec(location.pathname)?.[1];
const emailPath=()=>/^\/(read|join|request)\/[a-zA-Z0-9-]{1,50}$/.test(location.pathname)?location.pathname+location.search:'/';
let emailProof=location.pathname==='/verify-email'?(new URLSearchParams(location.hash.slice(1)).get('token')||''):'';
if(emailProof)window.history?.replaceState(null,'','/verify-email');

const enrollmentReturn=()=>role==='teacher'?'سجل الطلاب':'ورقة الطالب';
const readId=/^\/read\/([a-zA-Z0-9-]{1,50})$/.exec(location.pathname)?.[1];
const wantedMonth=readId?new URLSearchParams(location.search).get('month'):null;if(hijriDates(wantedMonth).length)period=wantedMonth;
let remoteSheets=[], refreshBusy=false, pending=new Map(), publishQueue=Promise.resolve();
let sheetBack='register',dailyPaperBack='daily',dirty=false,dailyDay=today,dailyDemo=false,dailySelected=null,dailyWeekly=false,dailyChecked=new Set(),dailyQueue=[];
const tracked=new Set(['record','plan','share-form','student-form','teacher-form','guardian-feedback','guardian-mobile','contact-profile']);
const returnLabel=()=>tab==='phone-link'?'الحلقات والطلبات':tab==='request'?'الطلبات والحلقات':tab==='enrollment'?enrollmentReturn():tab==='record'?(recordBack==='sheet'?'ورقة الطالب':'سجل الطلاب'):tab==='plans'?'ورقة الطالب':tab==='roster'||tab==='daily'?'سجل الطلاب':tab==='daily-dispatch'?'قائمة التقارير':tab==='daily-paper'?(dailyPaperBack==='daily-dispatch'?'دفعة التقارير':'قائمة التقارير'):tab==='sheet'&&guardian&&role==='teacher'?'عرض المعلم':tab==='sheet'&&role==='teacher'?(sheetBack==='roster'?'الطلاب والمعلم':'سجل الطلاب'):'';
function resetDraft(){dirty=false;feedbackDraft=null;planDraft=null;preview=null;}
function discardAllowed(){
 if(dirty&&!window.confirm('عندك تغييرات غير محفوظة. هل تريد الرجوع بدون حفظها؟'))return false;
 resetDraft();return true;
}
function goBack(){
 if(!returnLabel()||!discardAllowed())return;
 if(tab==='phone-link'){phonePending=null;phoneNumber='';tab='enrollment';}
 else if(tab==='request')tab='enrollment';
 else if(tab==='enrollment')tab=role==='teacher'?'register':'sheet';
 else if(tab==='record')tab=recordBack;
 else if(tab==='plans')tab='sheet';
 else if(tab==='roster'||tab==='daily')tab='register';
 else if(tab==='daily-dispatch')tab='daily';
 else if(tab==='daily-paper')tab=dailyPaperBack;
 else if(tab==='sheet'&&role==='teacher'&&guardian){guardian=false;tab='sheet';}
 else if(tab==='sheet'&&role==='teacher')tab=sheetBack;
 status='';render();document.querySelector('#view h1')?.focus?.();void loadFeedback(true);
}
function backBar(){
 const label=returnLabel();return label?'<div class="screen back-bar"><button type="button" class="back-link" data-action="back"><span aria-hidden="true">›</span> رجوع إلى '+label+'</button></div>':'';
}
window.addEventListener('beforeunload',e=>{if(!dirty)return;e.preventDefault();e.returnValue='';});

const remember=()=>{try{localStorage.setItem(holdsKey,JSON.stringify(holds));}catch{}};
function openTeacherStorage(){
 key=identity.owner?legacyKey:'wird-teacher-v2:'+identity.accountKey;holdsKey=identity.owner?'wird-shares-revisions-v1':'wird-shares-v2:'+identity.accountKey;
 state=identity.owner?structuredClone(initial):{selected:'',students:[],teacherName:identity.name||''};
 try{const p=JSON.parse(localStorage.getItem(key));if(Array.isArray(p?.students)&&p.students.every(v=>Array.isArray(v.log)&&Array.isArray(v.plans)))state=p;}catch{}
 try{holds=JSON.parse(localStorage.getItem(holdsKey)||'{}')||{};}catch{holds={};}
}
async function loadEnrollment(){
 enrollment=await api('/api/enrollment');
 if(role==='teacher'){
  let changed=false;
  for(const req of enrollment.requests){
   if(req.status!=='accepted')continue;
   const old=state.students.find(s=>s.id===req.id), mobile=normalizeSaudiMobile(req.guardianMobile);
   if(old){if(mobile&&old.enrollmentMobile!==mobile){if(!old.guardianMobile||old.guardianMobile===old.enrollmentMobile)old.guardianMobile=mobile;old.enrollmentMobile=mobile;changed=true;}continue;}
   const s=req.sheet||{id:req.id,name:req.student,group:req.circle,log:[],plans:[]};
   if(mobile){s.guardianMobile=mobile;s.enrollmentMobile=mobile;}
   state.students.push(s);if(req.revision)holds[s.id]=req.revision;changed=true;
  }
  if(changed){state.selected=state.selected||state.students[0]?.id;remember();try{localStorage.setItem(key,JSON.stringify(state));}catch{}}
 }
 if(joinId&&role!=='teacher'){try{joinCircle=await api('/api/join/'+joinId);}catch(e){status=e.message;}}
}
async function openRequest(id){
 try{requestDetail=await api('/api/enrollment/'+id);tab='request';}
 catch(e){status=e.message;}
 render();
}
async function copyTask(path,message){
 const value=new URL(path,location.origin).href;
 try{await navigator.clipboard.writeText(value);status=message;}catch{status=value;}
 render();
}

async function api(path,method='GET',body){
 const r=await fetch(path,{method,credentials:'same-origin',cache:'no-store',...(body?{headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})});
 const d=await r.json();if(!r.ok){const e=new Error(d.error||'تعذر الاتصال.');e.code=r.status;throw e;}return d;
}
function shareForm(s){
 const a=shares[s.id],viaMobile=(a?.email||'').endsWith('@wird.invalid'),wa=a&&!pending.has(s.id)?readonlyWhatsAppURL(location.origin,s.id,period,s.guardianMobile):'',msg=pending.has(s.id)?'هناك تعديل محفوظ محليًا ولم يصل بعد إلى ورقة ولي الأمر.':a?'آخر تحديث سحابي: '+formatHijriFull(dateISO(new Date(a.updatedAt))):'هذه الورقة غير مشاركة.';
 return '<details class="card screen" id="share-box"><summary>مشاركة ورقة الطالب</summary><p class="sub">اختر بريد ولي الأمر. يفتح ولي الأمر الورقة بعد تسجيل الدخول بالبريد نفسه. الرابط وحده لا يكفي.</p><p class="sub">تنتقل لهذا البريد ورقة هذا الطالب وخطته فقط، بما فيها الملاحظات الظاهرة له. استخدم بيانات تجريبية في الاختبار.</p><form id="share-form">'+(viaMobile?'<p>المشاركة مرتبطة بحساب ولي الأمر المسجّل برقم الجوال.</p><input type="hidden" name="email" value="'+esc(a.email)+'">':'<label>بريد ولي الأمر<input type="email" name="email" required maxlength="254" value="'+esc(a?.email)+'" autocomplete="off" dir="ltr"></label>')+'<label class="confirm-share"><input type="checkbox" name="consent" required> أوافق على حفظ هذه الورقة في السحابة للمتابعة</label><div class="actions"><button class="primary" '+(busy?'disabled':'')+'>'+ (a?'تحديث المشاركة':'تفعيل المشاركة')+'</button>'+(a?'<button type="button" data-action="revoke-share" '+(busy?'disabled':'')+'>إلغاء الوصول</button><button type="button" data-action="copy-share">نسخ رابط القراءة فقط</button>'+(wa?'<a class="wa-button" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" href="'+esc(wa)+'">إرسال رابط الورقة في واتساب</a>':''):'')+'</div></form><p class="sub">'+esc(msg)+'</p></details>';
}
async function syncShared(s,{explicit=false,to}={}){
 const snapshot={...structuredClone(s),teacherName:state.teacherName||''};
 delete snapshot.guardianMobile;delete snapshot.enrollmentMobile;
 if(!explicit&&!holds[s.id])return;
 pending.set(s.id,snapshot);
 publishQueue=publishQueue.catch(()=>{}).then(async()=>{
  if(!pending.has(snapshot.id))return;
  const reading=pending.get(snapshot.id), a=shares[snapshot.id], rev=a?.revision||0;
  if(!explicit&&holds[snapshot.id]!==rev){status='حُفظ التغيير محليًا. نسخة المشاركة تغيّرت من جهاز آخر، فبقيت كما هي.';render();return;}
  try{
   shares[snapshot.id]=await api('/api/shares/'+snapshot.id,'PUT',{sheet:reading,email:to||a?.email,revision:rev});
   holds[snapshot.id]=shares[snapshot.id].revision;remember();
   if(pending.get(snapshot.id)===reading)pending.delete(snapshot.id);
   status=explicit?'حُفظت الورقة لهذا البريد. يمكن لولي الأمر فتحها بعد الدخول بنفس البريد.':'وصل تحديث الورقة إلى النسخة التي يراها ولي الأمر.';
  }catch(e){status='حُفظت النسخة المحلية فقط: '+(e.message||'تعذرت المزامنة.');if(explicit)pending.delete(snapshot.id);}
  if(!dirty)render();else $('#status').textContent=status;
 });
 return publishQueue;
}
async function loadGuardian(){
 if(refreshBusy)return;refreshBusy=true;
 try{const d=await api('/api/guardian');remoteSheets=d.sheets;selectedRemote=remoteSheets.some(s=>s.id===selectedRemote)?selectedRemote:remoteSheets[0]?.id;status='';}
 catch(e){remoteSheets=[];selectedRemote=null;status=e.message;}
 finally{refreshBusy=false;render();void loadFeedback(true);}
}
async function boot(){
 render();
 try{
  try{const c=await api('/api/email/config');emailEnabled=c.enabled===true;legacyEnabled=c.legacy!==false;}catch{}
  if(location.pathname==='/verify-email'){role='verify-email';render();return;}
  if(readId){
   role='reader';guardian=true;tab='sheet';
   await refreshReader();return;
  }
  identity=await api('/api/me');role=identity.role;
  if(role==='new'&&joinId){try{joinCircle=await api('/api/join/'+joinId);}catch(e){status=e.message;}}
  if(role==='teacher'){
   openTeacherStorage();
   try{shares=Object.fromEntries((await api('/api/shares')).shares.map(v=>[v.id,v]));await loadEnrollment();}catch(e){status=e.message;}
   if(location.pathname==='/guardian'&&student()){guardian=true;tab='sheet';}
  }
  if(role==='guardian'){
   tab=joinId?'enrollment':'sheet';
   try{await loadEnrollment();}catch(e){status=e.message;}
   await loadGuardian();
   window.setInterval(()=>{if(tab==='sheet'&&document.visibilityState==='visible'&&!document.querySelector('#guardian-feedback:focus-within')&&!feedbackDraft)void loadGuardian();},30000);
  }
  if(requestId&&['teacher','guardian'].includes(role))await openRequest(requestId);
 }catch(e){role=e.code===401?'signin':'blocked';status=e.code===401?'':e.message;}
 render();
}
async function refreshReader(){
 try{const {sheet}=await api('/api/read/'+readId);remoteSheets=sheet?[sheet]:[];selectedRemote=sheet?.id;status='';}
 catch(e){remoteSheets=[];selectedRemote=null;status=e.message;if(e.code===401)role='signin';}
 render();void loadFeedback(true);
}
window.addEventListener('online',()=>{if(role==='reader')void refreshReader();if(role==='teacher')for(const s of pending.values())void syncShared(s);if(role==='guardian')void loadGuardian();});

let student=()=>['guardian','reader'].includes(role)?(remoteSheets.find(s=>s.id===selectedRemote)||remoteSheets[0]):state.students.find(s=>s.id===state.selected)||state.students[0];
function commit(m){try{localStorage.setItem(key,JSON.stringify(state));status=m;}catch{status='لم يُحفظ التغيير في المتصفح. تحقق من مساحة التخزين.';}}
const dateAttrs='type="text" dir="ltr" autocomplete="off" placeholder="١٤٤٨-٠٧-٠١"';
const hInput=(id,value,label)=>'<label>'+label+'<input '+dateAttrs+' id="'+id+'" value="'+esc(showHijriDate(value))+'"></label>';
const monthChooser=()=>'<div class="row month-picker"><button type="button" data-month="-1">الشهر السابق</button><label>الشهر الهجري<select id="h-month">'+HIJRI_MONTHS.map((m,i)=>'<option value="'+(i+1)+'" '+(+period.slice(6)===i+1?'selected':'')+'>'+m+'</option>').join('')+'</select></label><label>السنة الهجرية<select id="h-year">'+Array.from({length:151},(_,i)=>1350+i).filter(y=>y>=1350).map(y=>'<option value="'+y+'" '+(+period.slice(1,5)===y?'selected':'')+'>'+num(y).replace(/[^٠-٩0-9]/g,'')+' هـ</option>').join('')+'</select></label><button type="button" data-month="1">الشهر التالي</button></div>';
const field=(label,name,value='',type='text')=>type==='date'?'<label>'+label+' (هجري)<input '+dateAttrs+' name="'+name+'" value="'+esc(showHijriDate(value))+'" required></label>':'<label>'+label+'<input type="'+type+'" name="'+name+'" value="'+esc(value)+'" '+(type==='text'?'maxlength="160"':'required')+'></label>';
const opts=(name,options,value)=>'<select name="'+name+'">'+options.map(o=>'<option '+(o===value?'selected':'')+'>'+esc(o)+'</option>').join('')+'</select>';
const pick=()=>'<label class="screen">الطالب<select id="student">'+state.students.map(s=>'<option value="'+esc(s.id)+'" '+(s.id===student().id?'selected':'')+'>'+esc(s.name)+'</option>').join('')+'</select></label>';
const logSort=s=>[...s.log].sort((a,b)=>b.d.localeCompare(a.d));
const allRows=s=>s.plans.flatMap(p=>p.rows.map((r,i)=>({...r,pid:p.id,i}))).sort((a,b)=>a.date.localeCompare(b.date));
const rowText=r=>r.type+' · '+span(r.spans);
const scheduled=(s,d)=>isWeekend(d)?[]:allRows(s).filter(r=>r.date===d);
const stillDue=(s,r)=>!s.log.some(l=>l.d===r.date&&l.outcome==='اكتمل');
const yearLabel=(y)=>String(y).replace(/[0-9]/g,c=>'٠١٢٣٤٥٦٧٨٩'[+c]);
const fullMonth=(k)=>HIJRI_MONTHS[Number(k.slice(6))-1]+' '+yearLabel(k.slice(1,5))+' هـ';
function dayRange(shape,reference,month){
 if(shape==='month')return hijriDates(month);
 const base=new Date(reference+'T12:00Z');
 if(shape==='week')base.setUTCDate(base.getUTCDate()-base.getUTCDay());
 return Array.from({length:shape==='day'?1:7},(_,i)=>new Date(+base+i*86400000).toISOString().slice(0,10));
}
const wfKey=(s)=>s.id+':'+period;
async function loadFeedback(force=false){
 const s=student();if(!s||(role==='teacher'&&!shares[s.id])||(tab!=='sheet'&&role!=='guardian'))return;
 const k=wfKey(s);if(feedbackLoading.has(k)||!force&&feedbackStore.has(k))return;
 feedbackLoading.add(k);try{feedbackStore.set(k,(await api('/api/feedback/'+s.id+'/'+period)).responses);}catch{feedbackStore.delete(k);}finally{feedbackLoading.delete(k);if(tab==='sheet'&&student()&&wfKey(student())===k&&!document.querySelector('#guardian-feedback:focus-within')&&!feedbackDraft)render();}
}
function feedback(s,entries){
 const list=feedbackStore.get(wfKey(s))||[];
 const signatures=list.filter(r=>r.signer),notes=list.filter(r=>r.note), currentRev=['guardian','reader'].includes(role)?s.revision:shares[s.id]?.revision;
 const last=signatures[0];
 const mb='<div class="ack-paper"><div><h2>إقرار ولي الأمر بالاطلاع</h2><p>'+(last?esc(last.signer)+' · '+esc(date(last.createdAt.slice(0,10)))+(last.revision!==currentRev?' · على نسخة سابقة':''):'الاسم: ........................................  التوقيع: ........................')+'</p></div><div><h2>ملاحظات ولي الأمر</h2>'+(notes.length?notes.slice(0,2).map(r=>'<p>'+esc(r.note)+' <small>('+esc(date(r.createdAt.slice(0,10)))+')</small></p>').join(''):'<p>........................................................................</p>')+'</div></div>';
 const more=notes.length>2?'<details class="screen card"><summary>ملاحظات سابقة لهذا الشهر</summary>'+notes.slice(2).map(r=>'<p>'+esc(r.note)+'</p>').join('')+'</details>':'';
 const form=role==='guardian'&&entries.length?'<form class="card screen" id="guardian-feedback"><h2>التوقيع أو كتابة ملاحظة</h2><p class="sub">يُحفظ الرد باسم الحساب المدعو على ورقة هذا الشهر. لا يغيّر رصد المعلم.</p><label>الاسم للتوقيع (اختياري)<input name="signer" maxlength="110" value="'+esc(feedbackDraft?.signer)+'"></label><label class="confirm-share"><input type="checkbox" name="ack" '+(feedbackDraft?.ack?'checked':'')+'> أُقرّ بأنني اطّلعت على هذه النسخة.</label><label>ملاحظتك (اختياري)<textarea name="note" maxlength="750">'+esc(feedbackDraft?.note)+'</textarea></label><div class="actions"><button class="primary" '+(busy?'disabled':'')+'>حفظ الرد على الورقة</button></div></form>':'';
 return mb+more+form;
}
function register(){
 const dates=dayRange(mode,anchor,period);
 return '<div class="hero hero-register screen"><div class="row"><div><h1>سجل التسميع</h1><p class="sub">جميع الطلاب في جدول واحد. اضغط خلية للرصد أو اسم الطالب لفتح ورقته. الجمعة والسبت إجازة.</p></div><div class="actions register-actions"><button class="primary" data-tab="daily">مشاركة رصد اليوم</button><button data-tab="roster">الطلاب والمعلم</button><button data-tab="enrollment">الحلقات والطلبات</button></div></div></div>'+
 '<div class="row screen controls"><div class="period-select" aria-label="مدة عرض السجل">'+[['day','يومي'],['week','أسبوعي'],['month','شهري']].map(([m,l])=>'<button data-mode="'+m+'" aria-pressed="'+(mode===m)+'">'+l+'</button>').join('')+'</div>'+
 (mode==='month'?monthChooser():hInput('anchor',anchor,'التاريخ الهجري'))+'</div>'+
 '<div class="register-scroll" tabindex="0" aria-label="جدول الطلاب قابل للتمرير"><table class="register"><thead><tr><th scope="col">الطالب</th>'+dates.map(d=>'<th scope="col"'+(isWeekend(d)?' class="day-off"':'')+'>'+esc(date(d))+(isWeekend(d)?'<small>إجازة</small>':'')+'</th>').join('')+'</tr></thead><tbody>'+
 state.students.map(s=>'<tr><th scope="row"><button data-open="'+esc(s.id)+'">'+esc(s.name)+'</button><small>'+esc(s.group)+'</small></th>'+dates.map(d=>{const l=s.log.find(v=>v.d===d),p=scheduled(s,d);if(isWeekend(d))return '<td class="day-off"><span>'+ (l?'رصد سابق للعرض فقط':'إجازة')+'</span>'+(l?'<small>'+esc(l.memo||l.review||l.attendance)+'</small>':'')+'</td>';return '<td><button class="cell '+(l?'filled':'')+'" data-cell="'+esc(s.id)+':'+d+'" aria-label="'+esc(s.name+'، '+date(d)+'، '+(l?'تعديل':'رصد'))+'">'+(l?'<strong>'+esc(l.attendance)+'</strong><span>'+esc(l.memo||l.review||l.rating||'—')+'</span>':p.length?'<span>مجدول</span>':'<span>رصد</span>')+'</button></td>';}).join('')+'</tr>').join('')+'</tbody></table></div>';
}
function sheet(s){
 const log=logSort(s), entries=log.filter(l=>hijriKey(l.d)===period), future=allRows(s).filter(r=>r.date>=today&&!isWeekend(r.date)&&stillDue(s,r)),upcoming=future[0];
 const target=upcoming?rowText(upcoming):log[0]?.next||'لم يُحدد المطلوب بعد';
 const days=dayRange('month',today,period);
 return '<div class="row screen controls">'+monthChooser()+'<button data-action="print">طباعة A4</button></div><article class="paper">'+
 '<div class="paper-head"><div class="paper-mark"><img src="/logo.png" width="1254" height="1254" alt="وِرد الذات"></div><h1>ورقة التسميع الشهرية</h1><div class="paper-meta"><span><b>الطالب:</b> '+esc(s.name)+'</span><span><b>الصف أو الحلقة:</b> '+esc(s.group)+'</span><span><b>الشهر:</b> '+esc(fullMonth(period))+'</span><span><b>المعلم:</b> '+esc((['guardian','reader'].includes(role)?s.teacherName:state.teacherName)||'غير محدد')+'</span></div></div>'+
 '<div class="paper-next"><b>المطلوب للحصة القادمة:</b> '+esc(target)+(upcoming?' · '+esc(date(upcoming.date)):'')+'</div>'+
 '<table class="monthly"><thead><tr><th>اليوم</th><th>الحضور</th><th>الحفظ الجديد</th><th>المراجعة</th><th>التقدير</th><th>ملاحظات المعلم</th></tr></thead><tbody>'+
 days.map(d=>{const e=entries.find(x=>x.d===d),pl=scheduled(s,d),off=isWeekend(d);const cell=(heading,v)=>'<td data-label="'+heading+'">'+esc(v||'—')+'</td>';if(off&&!e)return '<tr class="day-off"><th scope="row">'+esc(date(d))+'</th><td colspan="5">إجازة</td></tr>';return '<tr class="'+(off?'day-off':e?'has-entry':'')+'"><th scope="row">'+(guardian||off?'<span>'+esc(date(d))+(off?' · إجازة، رصد سابق':'')+'</span>':'<button data-edit="'+d+'">'+esc(date(d))+'</button><span class="print-only">'+esc(date(d))+'</span>')+'</th>'+
 cell('الحضور',e?.attendance)+cell('الحفظ',e?.memo||(!e&&pl.length?pl.map(rowText).join('، '):''))+cell('المراجعة',e?.review)+cell('التقدير',e?.rating)+cell('ملاحظات المعلم',e?.note)+'</tr>';}).join('')+'</tbody></table>'+
 feedback(s,entries)+'</article>'+(role==='reader'?'':'<div class="actions screen"><button data-tab="plans">خطة التسميع</button></div>');
}
let recordDay=lastTeachingDay(today);
function record(s){
 if(isWeekend(recordDay))return '<p class="empty">الجمعة والسبت إجازة. اختر يومًا دراسيًا من الجدول للرصد.</p>';
 const l=s.log.find(l=>l.d===recordDay)||{};
 const r=scheduled(s,recordDay);
 return '<h1 class="section-title">الرصد اليومي</h1>'+pick()+'<form id="record" class="card"><div class="grid">'+field('تاريخ الرصد','d',recordDay,'date')+'<label>الحضور'+opts('attendance',['حاضر','غائب','متأخر','غائب بعذر'],l.attendance)+'</label>'+
 '<label>التقدير'+opts('rating',['متقن','جيد','يحتاج مراجعة','لم يُقيَّم'],l.rating)+'</label><label>إنجاز المطلوب'+opts('outcome',['اكتمل','بقي جزء','لم يُسمّع'],l.outcome)+'</label>'+
 (r.length?'<div class="full"><span class="chip">المجدول: '+esc(r.map(rowText).join('، '))+'</span></div>':'')+
 field('الحفظ الذي تم تسميعه','memo',l.memo??r.filter(x=>x.type==='حفظ').map(x=>span(x.spans)).join('، '))+
 field('المراجعة التي تمت','review',l.review??r.filter(x=>x.type==='مراجعة').map(x=>span(x.spans)).join('، '))+
 '<div class="full">'+field('المطلوب للحصة القادمة','next',l.next)+'</div><label class="full">ملاحظة تظهر لولي الأمر<textarea name="note" maxlength="350">'+esc(l.note)+'</textarea></label></div>'+
 '<div class="actions"><button class="primary" name="after" value="next">حفظ والانتقال للطالب التالي</button><button name="after" value="stay">حفظ</button><button class="cancel-button" type="button" data-action="back">إلغاء</button></div></form>';
}
const checks=(name,arr)=>WEEK.map((w,i)=>'<label'+(i>=5?' class="day-off"':'')+'><input type="checkbox" name="'+name+'" value="'+i+'" '+(i>=5?'disabled':arr.map(Number).includes(i)?'checked':'')+'>'+w+(i>=5?' (إجازة)':'')+'</label>').join('');
const rawRange=(r,i)=>'<div class="grid range"><label class="full">السورة<select name="s">'+NAMES.map((n,j)=>'<option value="'+j+'" '+(r.s===j?'selected':'')+'>'+n+'</option>').join('')+'</select></label>'+field('من آية','from',r.from,'number')+field('إلى آية','to',r.to,'number')+(i?'<button type="button" data-remove="'+i+'">إزالة هذا المقطع</button>':'<button type="button" data-action="whole">السورة كاملة</button>')+'</div>';
const fresh=()=>({title:'',start:today,end:today,kind:'week',days:[0,2,4],review:[4],pace:'',range:{s:77,from:1,to:40},more:[]});
function planForm(){
 const p=planDraft??fresh();
 return '<form class="card screen" id="plan"><h2>إنشاء خطة تسميع</h2><div class="grid">'+field('اسم الخطة','title',p.title)+'<label>نوع الخطة<select name="kind">'+[['week','أسبوعية'],['month','شهرية'],['long','فترة مخصصة / خطة سورة أو أكثر']].map(([k,l])=>'<option value="'+k+'" '+(p.kind===k?'selected':'')+'>'+l+'</option>').join('')+'</select></label>'+
 field('تاريخ البداية','start',p.start,'date')+(p.kind==='long'?field('تاريخ النهاية','end',p.end,'date'):'')+
 '<fieldset class="full"><legend>أيام التسميع</legend><div class="checkrow">'+checks('days',p.days)+'</div></fieldset><fieldset class="full"><legend>أيام تُخصص للمراجعة</legend><div class="checkrow">'+checks('review',p.review)+'</div></fieldset>'+
 '<div class="full">'+[p.range,...p.more].map(rawRange).join('')+'<button type="button" data-action="range">إضافة سورة أو مقطع</button></div>'+
 '<label class="full">آيات الحفظ في الحصة (اختياري)<input type="number" name="pace" min="1" max="6236" value="'+esc(p.pace)+'" placeholder="اتركه فارغًا للتوزيع الآلي"></label></div><div class="actions"><button class="primary" type="submit">معاينة التوزيع</button></div></form>';
}
function readPlan(form){
 const d=new FormData(form),r=d.getAll('s').map((s,i)=>({s:+s,from:+d.getAll('from')[i],to:+d.getAll('to')[i]}));
 return {title:String(d.get('title')).trim(),kind:d.get('kind'),start:parseHijriDate(d.get('start')),end:parseHijriDate(d.get('end')||d.get('start')),pace:d.get('pace'),days:d.getAll('days'),review:d.getAll('review'),range:r[0],more:r.slice(1)};
}
function plans(s){
 const marks={'week':'أسبوعية','month':'شهرية','long':'فترة مخصصة'};
 return '<h1>خطة التسميع</h1><p class="sub">'+esc(s.name)+'</p>'+(!guardian?pick()+planForm():'')+
 (!guardian&&preview?'<article class="card"><h2>المعاينة قبل الاعتماد</h2>'+preview.rows.map(r=>'<div class="line"><b>'+esc(date(r.date))+'</b><div>'+esc(rowText(r))+'</div></div>').join('')+'<div class="actions"><button class="primary" data-action="accept-plan">اعتماد الخطة</button><button data-action="cancel-plan">إلغاء المعاينة</button></div></article>':'')+
 (s.plans.length?s.plans.map(p=>'<div class="card"><div class="row"><h2>'+esc(p.title)+'</h2><span class="chip">'+marks[p.kind]+'</span></div>'+
 p.rows.map((r,i)=>{const l=s.log.find(x=>x.d===r.date),late=isWeekend(r.date)||r.date<today&&!l||l&&l.outcome!=='اكتمل',label=isWeekend(r.date)?'إجازة · موعد سابق':l?.outcome==='اكتمل'?'تم':late?'يحتاج متابعة':'مجدول';return '<div class="line"><div class="row"><b>'+esc(date(r.date))+'</b><span class="chip">'+label+'</span></div><p>'+esc(rowText(r))+'</p>'+(!guardian&&late?'<div class="row">'+hInput('move-'+p.id+'-'+i,'','تاريخ النقل (هجري)')+'<button data-move="'+p.id+':'+i+'">ترحيل الموعد</button></div>':'')+(r.moved?'<small>مُرحّل من '+esc(date(r.moved))+'</small>':'')+'</div>';}).join('')+'</div>').join(''):'<p class="empty">ما فيه خطة معتمدة لهذا الطالب.</p>');
}
const DEMO_REPORTS=[
 {student:{id:'demo-a',name:'الطالب الافتراضي ١',sample:'٠٥× ××× ٠٠٠١'},record:{attendance:'حاضر',memo:'سورة النبأ، ١ إلى ١٠',review:'سورة الإخلاص',rating:'متقن',next:'سورة النبأ، ١١ إلى ١٦'}},
 {student:{id:'demo-b',name:'الطالب الافتراضي ٢',sample:'٠٥× ××× ٠٠٠٢'},record:{attendance:'حاضر',memo:'سورة الفلق كاملة',review:'سورة الناس',rating:'يحتاج مراجعة',next:'مراجعة سورة الفلق'}},
 {student:{id:'demo-c',name:'الطالب الافتراضي ٣',sample:'٠٥× ××× ٠٠٠٣'},record:{attendance:'غائب بعذر',next:'إكمال التسميع في الحصة القادمة'}}
];
const dayEntries=()=>{
 const days=reportDays(dailyDay,dailyWeekly);
 if(dailyDemo&&!dailyWeekly&&isWeekend(dailyDay))return [];
 if(dailyDemo)return DEMO_REPORTS.map(x=>{const records=(dailyWeekly?[days[0],days[2],days[4]]:[dailyDay]).map((d,i)=>({...x.record,d,...(dailyWeekly&&i===1?{review:'مراجعة تجريبية في منتصف الأسبوع'}:{})}));return {...x,day:dailyDay,days,records,record:records.at(-1),weekly:dailyWeekly,demo:true,teacherName:'المعلم التجريبي'};});
 return state.students.flatMap(student=>{const records=student.log.filter(r=>days.includes(r.d)).sort((a,b)=>a.d.localeCompare(b.d));return records.length?[{student,record:records.at(-1),records,days,day:dailyDay,weekly:dailyWeekly,teacherName:state.teacherName||''}]:[];});
};
const monthForReport=e=>hijriKey(e.records.at(-1)?.d||e.day);
const linkForReport=e=>e.demo||!shares[e.student.id]||pending.has(e.student.id)?'':readonlyWhatsAppURL(location.origin,e.student.id,monthForReport(e),e.student.guardianMobile);
const dailyEligible=e=>e.demo||Boolean(linkForReport(e));
const relativeDay=n=>new Date(+new Date(today+'T12:00Z')+n*86400000).toISOString().slice(0,10);
const rangeLabel=()=>{const d=reportDays(dailyDay,dailyWeekly);return dailyWeekly?'من '+formatHijriFull(d[0])+' إلى '+formatHijriFull(d.at(-1)):formatHijriFull(dailyDay)};
function dailyList(){
 const entries=dayEntries(),eligible=entries.filter(dailyEligible),count=eligible.filter(e=>dailyChecked.has(e.student.id)).length;
 const rows=entries.map(e=>{
  const suffix=normalizeSaudiMobile(e.student.guardianMobile).slice(-4), name=e.student.name, id=e.student.id;
  return '<tr><td><input type="checkbox" class="pick-recipient" data-recipient="'+esc(id)+'" aria-label="تحديد ولي أمر '+esc(name)+'" '+(!dailyEligible(e)?'disabled':dailyChecked.has(id)?'checked':'')+'></td><td><b>'+esc(name)+'</b></td><td>'+ (e.demo?'رقم وهمي '+esc(e.student.sample):suffix?(shares[id]?'ينتهي بـ '+esc(suffix):'الورقة غير مشاركة'):'رقم غير مسجل')+'</td><td>'+num(e.records.length)+'</td><td><button data-daily-paper="'+esc(id)+'">'+(e.demo?'معاينة الرسالة والورقة':'عرض الورقة')+'</button></td></tr>';
 }).join('');
 const options=[['0','اليوم'],['-1','أمس'],['-2','قبل أمس'],['week','الأسبوع كامل']];
 return '<div class="hero"><h1>قائمة مشاركة التقارير</h1><p class="sub">حدد الفترة وأولياء الأمور. لكل ولي أمر تقرير ابنه فقط.</p></div><div class="row controls"><div class="period-select">'+options.map(([k,label])=>'<button data-report-period="'+k+'" aria-pressed="'+(k==='week'?dailyWeekly:!dailyWeekly&&dailyDay===relativeDay(+k))+'">'+label+'</button>').join('')+'</div>'+hInput('daily-day',dailyDay,'تاريخ هجري آخر')+'<button data-action="demo-daily">'+(dailyDemo?'الرجوع إلى الرصد الفعلي':'تجربة ببيانات افتراضية')+'</button></div>'+
 '<p class="sub">'+esc(rangeLabel())+(dailyWeekly?' · الأحد إلى السبت':'')+'</p>'+
 (dailyDemo?'<p class="notice">التجربة بأرقام وهمية. لا يفتح واتساب ولا يُرسل أي تقرير.</p>':'<p class="sub">يُفتح واتساب برسالة فيها رابط الورقة الشهرية كاملة للقراءة فقط. فعّل مشاركة الورقة لبريد ولي الأمر وسجّل رقمه أولًا.</p>')+
 (entries.length?'<section class="card"><div class="row"><button data-action="daily-all" '+(!eligible.length?'disabled':'')+'>'+ (eligible.length&&count===eligible.length?'إلغاء التحديد':'تحديد الكل')+'</button><span class="chip">'+num(count)+' محدد من '+num(eligible.length)+' قابل للتجهيز</span></div><div class="register-scroll"><table class="monthly dispatch-table"><thead><tr><th>تحديد</th><th>الطالب</th><th>رقم ولي الأمر</th><th>عدد السجلات</th><th>الورقة</th></tr></thead><tbody>'+rows+'</tbody></table></div><div class="actions"><button class="primary" data-action="daily-prepare" '+(!count?'disabled':'')+'>تجهيز التقارير للمحددين</button></div></section>':'<p class="empty">لا يوجد رصد في الفترة المحددة.</p>');
}
function dailyDispatch(){
 return '<h1>دفعة التقارير الجاهزة</h1><p class="sub">'+esc(rangeLabel())+' · '+num(dailyQueue.length)+' تقرير</p><p class="notice">'+(dailyDemo?'معاينة فقط. لم تُرسل رسائل.':'اضغط «فتح واتساب» لكل ولي أمر، ثم راجع الرسالة واضغط إرسال داخل واتساب. فتح المحادثة لا يعني الإرسال.')+'</p><div class="card">'+dailyQueue.map(e=>{const wa=linkForReport(e);return '<div class="line row"><div><b>'+esc(e.student.name)+'</b><p class="sub">'+num(e.records.length)+' سجل</p></div><div class="actions"><button data-daily-paper="'+esc(e.student.id)+'">معاينة التقرير</button>'+(wa?'<a class="wa-button" href="'+esc(wa)+'" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">فتح واتساب</a>':'')+'</div></div>';}).join('')+'</div>';
}
function dailyPaper(){
 const e=dayEntries().find(x=>x.student.id===dailySelected);if(!e)return dailyList();const wa=linkForReport(e), body=periodReportText(e);
 return '<div class="row actions screen"><button data-action="print">طباعة أو حفظ PDF</button>'+(wa?'<a class="wa-button" href="'+esc(wa)+'" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">فتح واتساب</a>':'')+'</div><article class="paper daily-paper"><div class="paper-head"><div class="paper-mark"><img src="/logo.png" width="1254" height="1254" alt="وِرد الذات"></div><h1>'+(e.weekly?'ورقة التسميع الأسبوعية':'ورقة التسميع اليومية')+'</h1><p>'+esc(rangeLabel())+'</p></div><div class="daily-text">'+esc(e.weekly?body.split('\n\n').slice(2).join('\n\n'):body.split('\n').slice(2).join('\n'))+'</div>'+(e.demo?'<p class="notice">بيانات افتراضية للمعاينة فقط</p>':'')+'</article><details class="screen card"><summary>معاينة محتوى التقرير داخل الموقع</summary><p class="daily-text">'+esc(body)+'</p></details>';
}
const mobileEditor=(s)=>'<details class="mobile-editor"><summary>رقم واتساب ولي الأمر</summary><form id="guardian-mobile" data-student="'+esc(s.id)+'"><label>رقم الجوال السعودي<input type="tel" name="mobile" dir="ltr" maxlength="22" value="'+esc(s.guardianMobile||'')+'" placeholder="05XXXXXXXX"></label><p class="sub">اتركه فارغًا لإزالة الرقم. تحقق من أن الرقم لولي الأمر قبل الحفظ.</p><button class="primary">حفظ الرقم على هذا الجهاز</button></form></details>';
function roster(){return '<h1>طلاب الحلقة</h1><form class="card" id="teacher-form"><h2>بيانات المعلم</h2><label>اسم المعلم<input name="teacherName" maxlength="110" value="'+esc(state.teacherName)+'" required></label><p class="sub">يظهر الاسم أعلى ورقة الطالب وعند الطباعة، وفي الورقة التي تُشارك مع ولي الأمر.</p><div class="actions"><button class="primary">حفظ اسم المعلم</button></div></form>'+contactPanel(true)+'<p class="sub">استخدم بيانات افتراضية عند الاختبار.</p><div class="card">'+state.students.map(s=>'<div class="line row"><div><b>'+esc(s.name)+'</b><div class="sub">'+esc(s.group)+'</div></div><button data-open="'+esc(s.id)+'">فتح الورقة</button>'+mobileEditor(s)+'</div>').join('')+'</div>'+(identity?.owner?'<form class="card" id="student-form"><h2>إضافة طالب تجريبي</h2><div class="grid">'+field('اسم افتراضي','name')+field('صف أو حلقة','group')+'</div><div class="actions"><button class="primary">إضافة</button></div></form>':'');}
const statusName=x=>({pending:'بانتظار المعلم',accepted:'مقبول',declined:'مرفوض'}[x]||'غير معروف');
const logoutLink=()=>identity?.loginMethod==='email'?'<button type="button" data-action="email-logout">تسجيل الخروج</button>':identity?.loginMethod==='phone'?'<button type="button" data-action="phone-logout">تسجيل الخروج</button>':'<a class="wa-button" target="_top" href="/signout-with-chatgpt?return_to=%2F">تسجيل الخروج</a>';
function phonePanel(purpose){
 if(!phoneEnabled)return '';
 if(phonePending&&phonePending.purpose===purpose)return '<form class="card" id="phone-check"><h2>أدخل رمز التحقق</h2><p>أرسلنا الرمز عبر واتساب للرقم الذي أدخلته. لا تشارك الرمز مع أحد.</p><label>رمز التحقق<input name="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="10" required dir="ltr"></label><div class="actions"><button class="primary" '+(busy?'disabled':'')+'>تحقق ومتابعة</button><button type="button" data-action="phone-reset">تغيير الرقم أو طلب رمز جديد</button></div></form>';
 return '<form class="card" id="phone-start"><h2>'+(purpose==='link'?'ربط حسابي الحالي برقم الجوال':'التسجيل أو الدخول برقم الجوال')+'</h2><p class="sub">'+(purpose==='link'?'بعد التحقق تقدر تدخل برقمك وتبقى سجلاتك في نفس الحساب.':'أدخل رقم واتساب سعودي لتستلم رمز التحقق. لا يلزم بريد للحساب الجديد.')+'</p><input name="purpose" type="hidden" value="'+purpose+'"><label>رقم الجوال<input name="phone" type="tel" autocomplete="tel" required dir="ltr" maxlength="24" placeholder="05XXXXXXXX" value="'+esc(phoneNumber)+'"></label><div class="actions"><button class="primary" '+(busy?'disabled':'')+'>إرسال رمز على واتساب</button></div></form>';
}
function enrollmentPage(){
 const own=role==='teacher',list=enrollment.requests;
 const cs=own?'<div class="card"><h2>حلقاتي</h2>'+(enrollment.circles.length?enrollment.circles.map(c=>'<div class="line row"><b>'+esc(c.title)+'</b><button data-circle-link="'+esc(c.id)+'">نسخ رابط انضمام ولي الأمر</button></div>').join(''):'<p>أنشئ حلقة لتشارك رابط الانضمام مع أولياء الأمور.</p>')+'<form id="new-circle" class="actions"><label>اسم الحلقة<input name="title" required maxlength="105" placeholder="مثال: حلقة الإتقان"></label><button class="primary" '+(busy?'disabled':'')+'>إنشاء حلقة</button></form></div>':
 (identity?.registered?'<form class="card" id="join-form"><h2>طلب إضافة طالب للحلقة</h2>'+(joinCircle?'<p>الحلقة: <b>'+esc(joinCircle.title)+'</b></p><input type="hidden" name="circle" value="'+esc(joinCircle.id)+'">':'<label>رابط الانضمام أو رمز الحلقة<input name="circle" maxlength="350" required dir="ltr"></label>')+'<label>اسم الطالب<input name="student" maxlength="110" required></label>'+mobileField('guardianMobile','رقم جوال ولي أمر الطالب',identity?.mobile)+'<p class="sub">رقم التواصل يظهر لمعلم الحلقة في ملف الطالب بعد قبول الطلب، ولا يظهر في ورقة التسميع. يصل الطلب إلى معلم الحلقة فقط. لا يظهر الطالب في سجله حتى يقبل الطلب.</p><button class="primary" '+(busy?'disabled':'')+'>إرسال طلب الإضافة</button></form>':'<div class="card"><p>أكمل تسجيلك كولي أمر لتقديم طلب إضافة.</p><form id="register-account"><label>اسم ولي الأمر<input name="name" required maxlength="100"></label>'+mobileField('mobile','رقم جوال ولي الأمر',identity?.mobile)+'<input type="hidden" name="role" value="guardian"><div class="actions"><button class="primary">تفعيل حساب ولي الأمر</button></div></form></div>');
 return '<div class="hero row"><div><h1>'+(own?(identity?.accountType==='center'?'إدارة حلقات التحفيظ':'الحلقات وطلبات الانضمام'):'طلبات انضمام أبنائي')+'</h1><p class="sub">التسجيل والاطلاع محميان بحساب الموقع.</p></div>'+logoutLink()+'</div>'+(phoneEnabled&&identity?.loginMethod==='chatgpt'?'<p><button data-tab="phone-link">ربط جوالي بالحساب الحالي</button></p>':'')+(identity?.registered&&!own?contactPanel(false):'')+cs+'<div class="card"><div class="row"><h2>قائمة الطلبات</h2><button data-action="refresh-enrollment">تحديث</button></div>'+(list.length?list.map(q=>'<div class="line row"><div><b>'+esc(q.student)+'</b><p class="sub">'+esc(q.circle)+'</p></div><span class="chip">'+statusName(q.status)+'</span><button data-enroll-request="'+esc(q.id)+'">فتح الطلب</button></div>').join(''):'<p>ما فيه طلبات حتى الآن.</p>')+'</div>';
}
function requestPage(){
 const q=requestDetail;if(!q)return enrollmentPage();
 const link='/request/'+q.id,wa='https://wa.me/?text='+encodeURIComponent('السلام عليكم، هذا رابط طلب إضافة طالب إلى حلقة التحفيظ في وِرد الذات:\n'+new URL(link,location.origin).href);
 return '<article class="card"><h1>طلب انضمام للحلقة</h1><p><b>الطالب:</b> '+esc(q.student)+'</p><p><b>الحلقة:</b> '+esc(q.circle)+'</p><p><span class="chip">'+statusName(q.status)+'</span></p><div class="actions">'+
 (q.canDecide?'<button class="primary" data-decision="accepted" '+(busy?'disabled':'')+'>قبول وإضافة للسجل</button><button data-decision="declined" '+(busy?'disabled':'')+'>رفض الطلب</button>':
 role==='guardian'?'<button data-request-link="'+esc(q.id)+'">نسخ رابط الطلب للمعلم</button><a class="wa-button" target="_blank" rel="noopener noreferrer" href="'+esc(wa)+'">فتح واتساب لإرسال الرابط</a>':'')+'</div></article>';
}
const mobileField=(name,label,value='')=>'<label>'+label+'<input type="tel" name="'+name+'" maxlength="24" autocomplete="tel" required dir="ltr" placeholder="05XXXXXXXX" value="'+esc(value)+'"></label>';
function contactPanel(isTeacher){return '<details class="card screen"><summary>بيانات التواصل</summary><form id="contact-profile">'+mobileField('mobile',isTeacher?'رقم جوال المعلم أو مسؤول التحفيظ':'رقم جوال ولي الأمر',identity?.mobile)+'<p class="sub">رقم التواصل لا يُعرض في ورقة الطالب، وليس طريقة للدخول.</p><div class="actions"><button class="primary">حفظ رقم التواصل</button></div></form></details>';}
function registerPage(){
 return '<div class="hero"><h1>تسجيل حساب في وِرد الذات</h1><p class="sub">حساب المعلم يدير حلقاته، وولي الأمر يرسل طلب إضافة ابنه ويتابع ورقته بعد القبول.</p></div><form id="register-account" class="card"><label>الاسم<input name="name" maxlength="100" required></label>'+mobileField('mobile','رقم الجوال للتواصل',identity?.mobile)+'<label>نوع الحساب<select name="role"><option value="guardian">ولي أمر</option>'+(joinId?'':'<option value="teacher">معلّم</option><option value="center">مسؤول التحفيظ</option>')+'</select></label><div class="actions"><button class="primary" '+(busy?'disabled':'')+'>إنشاء الحساب</button>'+logoutLink()+'</div></form>';
}
function render(){
 const view=$('#view'),nav=$('#nav'),previous=$('#share-box')?.open;
 if(role==='verify-email'){
  nav.innerHTML='';$('.notice').textContent='رابط الدخول خاص، صالح مرة واحدة لمدة قصيرة.';
  view.innerHTML=emailEnabled&&/^[a-f0-9]{64}$/.test(emailProof)?'<form class="card" id="email-consume"><h1>تأكيد الدخول إلى وِرد الذات</h1><p>اضغط للتأكد أنك أنت من طلب هذا الرابط.</p><button class="primary" '+(busy?'disabled':'')+'>تأكيد الدخول</button></form>':'<div class="card"><h1>رابط دخول غير متاح</h1><a href="/">العودة إلى صفحة البريد</a></div>';
  $('#status').textContent=status;return;
 }
 if(role==='signin'||role==='new'){
  nav.innerHTML='';$('.notice').textContent='سجلات الطلاب وطلبات الانضمام لا تُعرض دون تسجيل الدخول.';
  if(role==='new')view.innerHTML=registerPage();
  else if(location.pathname==='/legacy')view.innerHTML='<div class="hero"><h1>دخول الحسابات الحالية</h1><p>هذه البوابة مخصّصة لمن سبق له إنشاء حساب. الحسابات الجديدة تُسجّل من صفحة البريد فقط.</p><div class="actions"><a class="wa-button" target="_top" href="/legacy/start">متابعة الدخول للحساب الحالي</a><a href="/">العودة</a></div></div>';
  else view.innerHTML='<div class="hero"><h1>'+(joinId?'الانضمام إلى حلقة تحفيظ':'الدخول والتسجيل بالبريد')+'</h1><p>اطلب رابطًا خاصًا على بريدك للدخول وإنشاء حسابك.</p></div>'+
   (emailEnabled?(!emailSent?'<form class="card" id="email-start"><label>البريد الإلكتروني<input name="email" type="email" autocomplete="email" required maxlength="254" dir="ltr"></label><div class="actions"><button class="primary" '+(busy?'disabled':'')+'>إرسال رابط الدخول</button></div></form>':'<div class="card"><p>تحقق من بريدك واضغط رابط الدخول. ينتهي بعد ١٥ دقيقة.</p><button data-action="email-retry">تغيير البريد</button></div>'):'<div class="card"><p>ربط إرسال روابط الدخول بالبريد لم يكتمل بعد، لذلك التسجيل الجديد متوقف مؤقتًا.</p></div>')+ (legacyEnabled?'<p><a href="/legacy">دخول الحسابات الحالية</a></p>':'');
  $('#status').textContent=status;return;
 }
 if(role==='loading'||role==='blocked'){nav.innerHTML='';view.innerHTML='<p class="empty">'+(role==='loading'?'جارٍ التحقق من الوصول…':'يلزم الدخول بالحساب الذي دُعي إلى الموقع.')+'</p>';$('#status').textContent=status;return}
 if(role==='reader'){
  $('.notice').textContent='هذه الورقة للمشاهدة فقط. لا يمكن التعديل أو التوقيع من هذا الرابط.';
  nav.innerHTML='<button data-action="refresh-reader">تحديث الورقة</button>';
  view.innerHTML=student()?sheet(student()):'<p class="empty">هذه الورقة غير متاحة لهذا الحساب. افتحها بالحساب الذي دعاه المعلم.</p>';$('#status').textContent=status;return;
 }
 if(role==='guardian'){
  guardian=true;const s=student();
  $('.notice').textContent='هذه مساحة ولي الأمر. لا تظهر إلا أوراق الطلاب المرتبطة بالبريد المدعو.';
  nav.innerHTML=(s?'<button data-tab="sheet">ورقة الطالب</button><button data-tab="plans">خطة التسميع</button>':'')+'<button data-tab="enrollment">طلبات الانضمام</button>';
  view.innerHTML=tab==='enrollment'||tab==='request'||tab==='phone-link'?backBar()+(tab==='request'?requestPage():tab==='phone-link'?phonePanel('link'):enrollmentPage()):s?backBar()+(remoteSheets.length>1?'<label>الطالب<select id="remote-student">'+remoteSheets.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===selectedRemote?'selected':'')+'>'+esc(x.name)+'</option>').join('')+'</select></label>':'')+(tab==='plans'?plans(s):sheet(s)):'<p class="empty">لم تُربط أي ورقة ببريدك. اطلب من المعلم التحقق من بريد الدعوة.</p>';
  $('#status').textContent=status;return;
 }
 const s=student(),tabs=guardian?[['sheet','ورقة الطالب']]:[['register','سجل الطلاب'],['sheet','ورقة الطالب']];
 $('#nav').innerHTML=tabs.map(([id,n])=>'<button data-tab="'+id+'" '+(tab===id?'aria-current="page"':'')+'>'+n+'</button>').join('');
 $('#view').innerHTML=backBar()+(!guardian&&tab==='sheet'&&s?'<div class="row">'+pick()+'<button data-action="guardian">معاينة ولي الأمر</button></div>':guardian?'<div class="screen"><p class="muted">محاكاة لعرض ولي الأمر لهذا الطالب فقط.</p></div>':'')+
 (tab==='phone-link'?phonePanel('link'):tab==='enrollment'?enrollmentPage():tab==='request'?requestPage():!s&&!['roster','register'].includes(tab)?'<p class="empty">لم يُقبل أي طالب بعد. افتح «الحلقات والطلبات» لإنشاء حلقة ومراجعة الطلبات.</p>':tab==='daily'&&!guardian?dailyList():tab==='daily-dispatch'&&!guardian?dailyDispatch():tab==='daily-paper'&&!guardian?dailyPaper():tab==='register'&&!guardian?register():tab==='record'&&!guardian?record(s):tab==='plans'?plans(s):tab==='roster'&&!guardian?roster():sheet(s)+(!guardian?'<div class="card screen"><h2>تواصل ولي الأمر</h2>'+mobileEditor(s)+'</div>'+shareForm(s):''));
 if(previous&&$('#share-box'))$('#share-box').open=true;
 $('#status').textContent=status;
 if(preview&&tab==='plans'&&!guardian)document.querySelector('[data-action="accept-plan"]')?.closest('article')?.scrollIntoView({block:'nearest'});
}
function error(e){status=e.message;$('#status').textContent=status;}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b||(!b.dataset.tab&&!b.dataset.action&&!b.dataset.edit&&!b.dataset.open&&!b.dataset.move&&!b.dataset.remove&&!b.dataset.cell&&!b.dataset.mode&&!b.dataset.month&&!b.dataset.dailyPaper&&!b.dataset.reportPeriod&&!b.dataset.circleLink&&!b.dataset.enrollRequest&&!b.dataset.requestLink&&!b.dataset.decision))return;
 const {action,edit,open,move,remove}=b.dataset;
 status='';
 if(action==='email-logout'){void api('/api/email/logout','POST',{}).then(()=>location.assign('/')).catch(error);return;}
 if(action==='email-retry'){emailSent=false;render();return;}
 if(action==='phone-reset'){phonePending=null;render();return;}
 if(action==='phone-logout'){void api('/api/phone/logout','POST',{}).then(()=>location.assign('/signout-with-chatgpt?return_to=%2F')).catch(error);return;}
 if(action==='back'){goBack();return;}
 if(b.dataset.tab){if(tab===b.dataset.tab)return;if(!discardAllowed())return;if(b.dataset.tab==='sheet'&&role==='teacher'&&!guardian&&tab==='register')sheetBack='register';tab=b.dataset.tab;render();if(tab==='enrollment')void loadEnrollment().then(render).catch(error);else void loadFeedback(true);return}
 if(action==='print'){window.print();return}
 if(action==='guardian'){if(!discardAllowed())return;guardian=true;tab='sheet';render();return}
 if(action==='refresh-reader'&&role==='reader'){void refreshReader();return;}
 if(action==='refresh-guardian'&&role==='guardian'){void loadGuardian();return;}
 if(action==='teacher'&&role==='teacher'){guardian=false;tab='sheet';render();return}
 if(action==='refresh-enrollment'){void loadEnrollment().then(render).catch(error);return;}
 if(b.dataset.circleLink&&role==='teacher'){void copyTask('/join/'+b.dataset.circleLink,'نُسخ رابط الحلقة. شاركه مع أولياء الأمور.');return;}
 if(b.dataset.requestLink&&role==='guardian'){void copyTask('/request/'+b.dataset.requestLink,'نُسخ رابط الطلب للمعلم.');return;}
 if(b.dataset.enrollRequest){void openRequest(b.dataset.enrollRequest);return;}
 if(b.dataset.decision&&role==='teacher'&&requestDetail?.canDecide&&!busy){
  busy=true;const id=requestDetail.id;render();
  void api('/api/enrollment/'+id,'POST',{decision:b.dataset.decision}).then(async()=>{await loadEnrollment();shares=Object.fromEntries((await api('/api/shares')).shares.map(x=>[x.id,x]));await openRequest(id);status=b.dataset.decision==='accepted'?'قُبل الطلب وأُضيف الطالب إلى سجل الحلقة.':'رُفض الطلب ولم يُضف الطالب.';}).catch(x=>{status=x.message}).finally(()=>{busy=false;render();});return;
 }
 if(guardian||role!=='teacher')return;
 if(action==='copy-share'){const link=readonlySheetURL(location.origin,student().id,period);navigator.clipboard.writeText(link).then(()=>{status='نُسخ رابط ولي الأمر؛ لا يعمل إلا للبريد المدعو.';render();}).catch(()=>{status='رابط ولي الأمر: '+link;render();});return;}
 if(action==='revoke-share'){
  const sid=student().id,a=shares[sid];if(!a||busy||!window.confirm('إلغاء وصول ولي الأمر لهذه الورقة؟ سيبقى سجل المعلم على جهازه.'))return;
  busy=true;render();publishQueue.catch(()=>{}).then(async()=>{try{await api('/api/shares/'+sid,'DELETE',{revision:shares[sid]?.revision});delete shares[sid];delete holds[sid];pending.delete(sid);remember();status='أُلغي وصول ولي الأمر؛ لم تتغير بيانات المعلم المحلية.';}catch(e){status=e.message;}finally{busy=false;render();}});return;
 }
 if(b.dataset.month){if(dirty&&!discardAllowed())return;const k=shiftHijriMonth(period,Number(b.dataset.month));if(!hijriDates(k).length){error(new Error('الشهر خارج النطاق المدعوم.'));return;}period=k;feedbackDraft=null;render();void loadFeedback(true);return;}
 if(b.dataset.dailyPaper){dailyPaperBack=tab==='daily-dispatch'?'daily-dispatch':'daily';dailySelected=b.dataset.dailyPaper;tab='daily-paper';}
 else if(b.dataset.reportPeriod){dailyWeekly=b.dataset.reportPeriod==='week';dailyDay=relativeDay(dailyWeekly?0:Number(b.dataset.reportPeriod));dailyChecked.clear();}
 else if(action==='demo-daily'){dailyDemo=!dailyDemo;if(dailyDemo&&!dailyWeekly&&isWeekend(dailyDay))dailyDay=lastTeachingDay(dailyDay);dailyChecked.clear();}
 else if(action==='daily-all'){const valid=dayEntries().filter(dailyEligible);if(valid.every(e=>dailyChecked.has(e.student.id)))dailyChecked.clear();else dailyChecked=new Set(valid.map(e=>e.student.id));}
 else if(action==='daily-prepare'){dailyQueue=dayEntries().filter(e=>dailyEligible(e)&&dailyChecked.has(e.student.id));if(!dailyQueue.length)return;tab='daily-dispatch';}
 else if(b.dataset.mode){mode=b.dataset.mode;if(hijriKey(anchor)!==period)anchor=hijriDates(period)[0];}else if(b.dataset.cell){const [id,d]=b.dataset.cell.split(':');if(isWeekend(d)){error(new Error('الجمعة والسبت إجازة، لا يمكن الرصد فيهما.'));return;}state.selected=id;recordDay=d;recordBack='register';tab='record';}else if(edit){if(isWeekend(edit)){error(new Error('الجمعة والسبت إجازة، لا يمكن الرصد فيهما.'));return;}recordDay=edit;recordBack='sheet';tab='record';}
 else if(open){if(!discardAllowed())return;sheetBack=tab==='roster'?'roster':'register';state.selected=open;tab='sheet';preview=null;planDraft=null;commit('');void loadFeedback(true);}
 else if(action==='range'||action==='whole'||remove){planDraft=readPlan($('#plan'));preview=null;if(action==='range')planDraft.more.push({s:78,from:1,to:46});else if(action==='whole'){const at=[...$('#plan').querySelectorAll('.range')].indexOf(b.closest('.range'));const r=at===0?planDraft.range:planDraft.more[at-1];r.from=1;r.to=COUNTS[r.s]}else planDraft.more.splice(+remove-1,1);}
 else if(action==='cancel-plan')preview=null;
 else if(action==='accept-plan'&&preview){student().plans.push({id:crypto.randomUUID(),...preview});preview=null;planDraft=null;dirty=false;commit('اعتُمدت الخطة وأصبحت ظاهرة في ورقة الطالب.');void syncShared(student());}
 else if(move){const [id,i]=move.split(':'), p=student().plans.find(x=>x.id===id), r=p?.rows[+i], val=parseHijriDate(document.getElementById('move-'+id+'-'+i)?.value);if(isWeekend(val)){error(new Error('اختر يومًا دراسيًا، الجمعة والسبت إجازة.'));return;}if(!r||!val||val<today||val===r.date){error(new Error('اختر موعدًا جديدًا يبدأ من اليوم أو بعده.'));return;}r.moved=r.moved||r.date;r.date=val;p.rows.sort((a,b)=>a.date.localeCompare(b.date));commit('تم ترحيل الموعد، ولم يُغيّر السجل السابق.');void syncShared(student());}
 render();
});
document.addEventListener('change',e=>{const t=e.target;if(t.dataset?.recipient&&role==='teacher'&&!guardian){if(t.checked)dailyChecked.add(t.dataset.recipient);else dailyChecked.delete(t.dataset.recipient);render();return;}if(t.id==='daily-day'&&role==='teacher'&&!guardian){const iso=parseHijriDate(t.value);if(!iso){error(new Error('أدخل تاريخًا هجريًا صحيحًا.'));return;}dailyDay=iso;dailyChecked.clear();render();return;}if(t.id==='h-month'||t.id==='h-year'){if(dirty&&!discardAllowed()){t.value=t.id==='h-month'?String(Number(period.slice(6))):period.slice(1,5);return;}const k=readHijriMonth($('#h-year').value+'-'+$('#h-month').value);if(!k){error(new Error('اختر شهرًا هجريًا صالحًا.'));return;}period=k;feedbackDraft=null;render();void loadFeedback(true);return;}if(t.id==='anchor'&&t.value){const iso=parseHijriDate(t.value);if(!iso){error(new Error('أدخل تاريخًا هجريًا صحيحًا بصيغة سنة-شهر-يوم.'));return;}anchor=iso;period=hijriKey(anchor);render();return;}if(role==='guardian'&&t.id==='remote-student'){if(!discardAllowed()){t.value=selectedRemote;return;}selectedRemote=t.value;feedbackDraft=null;tab='sheet';render();void loadFeedback(true);return;}if(guardian||role!=='teacher')return;if(t.id==='student'){if(!discardAllowed()){t.value=student().id;return;}state.selected=t.value;preview=null;planDraft=null;commit('');render();void loadFeedback(true);}else if(t.form?.id==='record'&&t.name==='d'&&t.value){if(dirty&&!discardAllowed()){t.value=showHijriDate(recordDay);return;}const iso=parseHijriDate(t.value);if(!iso){error(new Error('تاريخ الرصد الهجري غير صحيح.'));return;}if(isWeekend(iso)){t.value=showHijriDate(recordDay);error(new Error('الجمعة والسبت إجازة، اختر يوم رصد من الأحد إلى الخميس.'));return;}recordDay=iso;render();}else if(t.form?.id==='plan'&&(t.name==='kind'||t.name==='s')){planDraft=readPlan(t.form);if(t.name==='s'){const at=[...t.form.querySelectorAll('select[name="s"]')].indexOf(t),r=at===0?planDraft.range:planDraft.more[at-1];r.from=1;r.to=COUNTS[r.s]}preview=null;render();}});
document.addEventListener('input',e=>{if(tracked.has(e.target.form?.id)&&!(e.target.form?.id==='record'&&e.target.name==='d'))dirty=true;if(e.target.form?.id==='guardian-feedback'){const d=new FormData(e.target.form);feedbackDraft={signer:d.get('signer'),note:d.get('note'),ack:d.has('ack')};}if(e.target.form?.id==='plan'&&preview){preview=null;document.querySelector('[data-action="accept-plan"]')?.closest('article')?.remove();}});
document.addEventListener('submit',e=>{
 e.preventDefault();
 const ef=e.target;
 if(['email-start','email-consume'].includes(ef.id)&&emailEnabled&&!busy){
  const d=new FormData(ef);busy=true;
  const p=ef.id==='email-start'?api('/api/email/start','POST',{email:d.get('email'),returnPath:emailPath()}).then(()=>{emailSent=true;status=''}):api('/api/email/consume','POST',{token:emailProof}).then(r=>{emailProof='';location.assign(r.next||'/');});
  void p.catch(e=>{status=e.message;}).finally(()=>{busy=false;render();});return;
 }
 if(['phone-start','phone-check'].includes(ef.id)&&phoneEnabled&&!busy){
  const d=new FormData(ef);let task;
  if(ef.id==='phone-start'){
   phoneNumber=String(d.get('phone')||'');const purpose=d.get('purpose');
   task=()=>api('/api/phone/start','POST',{phone:phoneNumber,purpose}).then(r=>{phonePending={challenge:r.challenge,purpose};status='تم طلب رمز التحقق عبر واتساب.';});
  }else if(phonePending){task=()=>api('/api/phone/check','POST',{challenge:phonePending.challenge,code:d.get('code')}).then(()=>location.reload());}
  if(ef.id==='contact-profile'&&identity?.registered)task=()=>api('/api/profile/contact','POST',{mobile:d.get('mobile')}).then(r=>{identity.mobile=r.mobile;dirty=false;status='حُفظ رقم التواصل.';});
  if(task){busy=true;Promise.resolve().then(task).catch(x=>{status=x.message}).finally(()=>{busy=false;render();});return;}
 }
 if(['register-account','new-circle','join-form','contact-profile'].includes(ef.id)&&!busy){
  const d=new FormData(ef);let task;
  if(ef.id==='register-account'&&['new','guardian'].includes(role))task=()=>api('/api/register','POST',{name:d.get('name'),role:d.get('role'),mobile:d.get('mobile')}).then(()=>location.reload());
  if(ef.id==='new-circle'&&role==='teacher')task=()=>api('/api/circles','POST',{title:d.get('title')}).then(async()=>{await loadEnrollment();status='أُنشئت الحلقة. انسخ رابط الانضمام من قائمتها.';});
  if(ef.id==='join-form'&&role==='guardian')task=()=>{
   const value=String(d.get('circle')||'').trim(),m=/(?:^|\/join\/)([a-f0-9-]{36})(?:$|[?#])/.exec(value);
   if(!m)throw Error('أدخل رابط انضمام الحلقة أو رمزها كما أرسله المعلم.');
   return api('/api/enrollment','POST',{circle:m[1],student:d.get('student'),guardianMobile:d.get('guardianMobile')}).then(async r=>{await loadEnrollment();await openRequest(r.id);status='وصل الطلب إلى قائمة المعلم. يمكنك مشاركة رابط الطلب معه.';});
  };
  if(ef.id==='contact-profile'&&identity?.registered)task=()=>api('/api/profile/contact','POST',{mobile:d.get('mobile')}).then(r=>{identity.mobile=r.mobile;dirty=false;status='حُفظ رقم التواصل.';});
  if(task){busy=true;Promise.resolve().then(task).catch(x=>{status=x.message}).finally(()=>{busy=false;render();});return;}
 }
 if(role==='guardian'&&e.target.id==='guardian-feedback'&&!busy){
  const s=student(),d=new FormData(e.target),signer=String(d.get('signer')||'').trim(),note=String(d.get('note')||'').trim(),ack=d.has('ack');
  if(!(signer||note)||signer&&!ack){error(new Error('اكتب ملاحظة أو وقّع بالاسم وفعّل إقرار الاطلاع.'));return;}
  busy=true;const k=wfKey(s);void api('/api/feedback/'+s.id+'/'+period,'POST',{signer,note,ack,revision:s.revision,requestId:crypto.randomUUID()}).then(async()=>{feedbackDraft=null;dirty=false;await loadFeedback(true);status='تم حفظ ردك على ورقة الطالب.';}).catch(e=>{status=e.message;}).finally(()=>{busy=false;render();});return;
 }
 if(guardian||role!=='teacher')return;
 const f=e.target,d=new FormData(f),s=student();
 try{
 if(f.id==='share-form'){
  if(busy||!d.has('consent'))return;
  dirty=false;busy=true;render();void syncShared(s,{explicit:true,to:String(d.get('email')).trim()}).finally(()=>{busy=false;render();});return;
 }else if(f.id==='record'){
  const o=Object.fromEntries(d);o.d=parseHijriDate(o.d);if(!o.d)throw Error('أدخل تاريخ الرصد بالهجري.');if(isWeekend(o.d))throw Error('لا يُحفظ رصد جديد يوم الجمعة أو السبت.');for(const k of ['memo','review','next','note'])o[k]=o[k].trim();
  if(o.attendance.startsWith('غائب')){o.rating='لم يُقيَّم';o.outcome='لم يُسمّع';o.memo='';o.review='';}
  else if(!o.memo&&!o.review&&o.outcome==='اكتمل')throw Error('أدخل الحفظ أو المراجعة التي تم تسميعها، أو غيّر حالة الإنجاز.');
  s.log=s.log.filter(l=>l.d!==o.d);s.log.push(o);dirty=false;recordDay=o.d;
  if(e.submitter?.value==='next'){const i=state.students.indexOf(s);if(i+1<state.students.length)state.selected=state.students[i+1].id;else tab=recordBack;}else tab=recordBack;
  commit('حُفظ رصد '+s.name+'.');void syncShared(s);
 }else if(f.id==='plan'){
  planDraft=readPlan(f);const rows=plan(planDraft);preview={...planDraft,title:planDraft.title||'خطة '+NAMES[planDraft.range.s],rows};status='راجع التوزيع ثم اعتمد الخطة.';
 }else if(f.id==='teacher-form'){
  state.teacherName=String(d.get('teacherName')||'').trim().slice(0,110);if(!state.teacherName)throw Error('اكتب اسم المعلم.');
  dirty=false;commit('تم حفظ اسم المعلم.');for(const s of state.students)if(holds[s.id])void syncShared(s);
 }else if(f.id==='guardian-mobile'){
  const target=state.students.find(x=>x.id===f.dataset.student),raw=String(d.get('mobile')||'').trim();
  if(!target)throw Error('لم يتم العثور على الطالب.');
  const mobile=normalizeSaudiMobile(raw);if(raw&&!mobile)throw Error('اكتب رقم جوال سعودي صحيحًا مثل 05XXXXXXXX.');
  if(mobile)target.guardianMobile=mobile;else delete target.guardianMobile;
  dirty=false;commit(mobile?'حُفظ رقم ولي الأمر على هذا الجهاز.':'أُزيل الرقم من هذا الجهاز.');
 }else if(f.id==='student-form'&&identity?.owner){const name=String(d.get('name')).trim(),group=String(d.get('group')).trim();if(!name||!group)throw Error('اكتب الاسم الافتراضي والصف.');if(state.students.some(s=>s.name===name&&s.group===group))throw Error('هذا الطالب موجود بالفعل.');state.students.push({id:crypto.randomUUID(),name,group,log:[],plans:[]});dirty=false;commit('أضيف الطالب.');}
 render();
 }catch(e){error(e);}
});
void boot();
