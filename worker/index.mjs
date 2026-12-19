const baseHeaders={'cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow','content-security-policy':"default-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'; object-src 'none'"};
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{...baseHeaders,'content-type':'application/json; charset=utf-8'}});
const str=(x,n)=>typeof x==='string'?x.trim().slice(0,n):'';
const email=x=>str(x,254).toLowerCase();
const validEmail=x=>/^\S+@[^\s@]+\.[^\s@]+$/.test(x)&&x.split('@').length===2;
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const validId=x=>typeof x==='string'&&/^[a-zA-Z0-9-]{1,50}$/.test(x);
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)?x:'';
const month=x=>typeof x==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(x);
const sameOrigin=(req,u,env)=>{const o=req.headers.get('origin');return Boolean(o&&(o===u.origin||o===env.WIRD_SITE_ORIGIN));};
const list=(x,n)=>Array.isArray(x)?x.slice(0,n):[];
const span=x=>x&&Number.isInteger(x.s)&&x.s>=0&&x.s<=113&&Number.isInteger(x.from)&&Number.isInteger(x.to)&&x.from>=1&&x.to>=x.from&&x.to<=286;
const choices=(x,vs)=>vs.includes(x)?x:'';
function clean(x,id){
 if(!x||typeof x!=='object'||!str(x.name,110))return null;
 const log=list(x.log,400).filter(l=>l&&date(l.d)).map(l=>({d:l.d,attendance:choices(l.attendance,['حاضر','غائب','متأخر','غائب بعذر']),rating:choices(l.rating,['متقن','جيد','يحتاج مراجعة','لم يُقيَّم']),outcome:choices(l.outcome,['اكتمل','بقي جزء','لم يُسمّع']),memo:str(l.memo,160),review:str(l.review,160),next:str(l.next,160),note:str(l.note,350)}));
 const plans=list(x.plans,25).filter(p=>p&&validId(p.id)).map(p=>({id:p.id,title:str(p.title,160),kind:choices(p.kind,['week','month','long']),rows:list(p.rows,367).filter(r=>r&&date(r.date)).map(r=>({date:r.date,type:choices(r.type,['حفظ','مراجعة']),moved:date(r.moved),spans:list(r.spans,114).filter(span).map(({s,from,to})=>({s,from,to}))}))}));
 return {id,name:str(x.name,110),group:str(x.group,110),teacherName:str(x.teacherName,110),log,plans};
}
async function parse(req,max=256000){
 if(!(req.headers.get('content-type')||'').toLowerCase().startsWith('application/json'))return null;
 const r=req.body?.getReader();if(!r)return null;const decoder=new TextDecoder();let n=0,s='';
 try{while(true){const {value,done}=await r.read();if(done)break;n+=value.byteLength;if(n>max){await r.cancel();return null;}s+=decoder.decode(value,{stream:true});}return JSON.parse(s+decoder.decode());}catch{return null;}
}
export default {async fetch(req,env){
 const u=new URL(req.url),path=u.pathname,method=req.method;
 if(!path.startsWith('/api/')){
  if(env.WIRD_NO_LEGACY==='1'&&['/legacy','/legacy/start','/signin-with-chatgpt','/signout-with-chatgpt'].includes(path))return Response.redirect(new URL('/',u),302);
  if(path==='/legacy/start'&&method==='GET')return new Response(null,{status:302,headers:{...baseHeaders,location:'/signin-with-chatgpt?return_to=%2Flegacy','set-cookie':emailCookie(LEGACY_OFF_COOKIE,'',0)}});
  const fallback=['/guardian','/legacy','/verify-email'].includes(path)||/^\/(read|join|request)\/[a-zA-Z0-9-]{1,50}$/.test(path)?'/':path;const mime={'/':'text/html','/app.mjs':'text/javascript','/core.mjs':'text/javascript','/style.css':'text/css','/logo.png':'image/png'};
  if(!Object.hasOwn(assets,fallback)||!['GET','HEAD'].includes(method))return new Response('Not found',{status:404,headers:baseHeaders});
  const img=fallback==='/logo.png',body=method==='HEAD'?null:img?Uint8Array.from(atob(assets[fallback]),c=>c.charCodeAt(0)):assets[fallback];
  return new Response(body,{headers:{...baseHeaders,'content-type':mime[fallback]+(img?'':'; charset=utf-8')}});
 }
 const siteId=req.headers.get('oai-authenticated-user-id');const siteEmail=email(req.headers.get('oai-authenticated-user-email'));
 const siteIdentity=env.WIRD_NO_LEGACY!=='1'&&siteId&&validEmail(siteEmail)?{userId:siteId,email:siteEmail,method:'chatgpt'}:null;
 try{
  if(path.startsWith('/api/phone/'))return await phoneRoutes(req,env,u,siteIdentity);
  if(path.startsWith('/api/email/'))return await emailRoutes(req,env,u);
  const identity=await emailIdentity(req,env)||await phoneIdentity(req,env)||(rawCookie(req,LEGACY_OFF_COOKIE)==='1'?null:await legacyIdentity(env,siteIdentity));
  if(!identity)return json({error:'سجّل الدخول إلى الموقع أولًا.'},401);
  const {userId,email:em,method:loginMethod}=identity;
  const OWNER=email(env.WIRD_OWNER_EMAIL);if(!validEmail(OWNER))return json({error:'إعداد حساب المعلم غير مكتمل.'},503);
  const owner=em===OWNER;
  const account=await env.DB.prepare('SELECT role,name,mobile FROM wird_accounts WHERE user_id=?').bind(userId).first();
  const role=owner?'teacher':account?.role==='center'?'teacher':account?.role||'new';
  const now=()=>new Date().toISOString();
  const allowedTeacher=async (id)=>{
   const a=await env.DB.prepare('SELECT q.guardian_email AS email,q.status,c.teacher_id AS teacher FROM wird_requests q JOIN wird_circles c ON c.id=q.circle_id WHERE q.id=?').bind(id).first();
   if(a)return a.status==='accepted'&&a.teacher===userId?a:null;
   return owner?{legacy:true}:null;
  };
  if(method==='GET'&&path==='/api/me'){
   let resultRole=role;
   if(role==='new'&&await env.DB.prepare('SELECT 1 FROM guardian_sheets WHERE guardian_email=? LIMIT 1').bind(em).first())resultRole='guardian';
   return json({role:resultRole,loginMethod,registered:owner||!!account,owner,accountKey:role==='teacher'&&!owner?userId:null,name:account?.name||'',mobile:account?.mobile||'',accountType:account?.role||'teacher'});
  }
  if(path==='/api/register'&&method==='POST'){
   if(loginMethod!=='email'&&loginMethod!=='phone')return json({error:'تسجيل الحساب الجديد متاح بالبريد المباشر فقط.'},403);
   if(!sameOrigin(req,u,env))return json({error:'الطلب ليس من الموقع.'},403);
   if(role!=='new')return json({error:'الحساب مسجل مسبقًا.'},409);
   const b=await parse(req,4096),name=str(b?.name,100), mobile=normalizeSaudiMobile(b?.mobile),r=choices(b?.role,['teacher','center','guardian']);
   if(name.length<2||!r||!mobile)return json({error:'أدخل الاسم ورقم جوال سعودي صحيحًا وحدد نوع الحساب.'},400);
   if(r!=='guardian'&&await env.DB.prepare('SELECT 1 FROM guardian_sheets WHERE guardian_email=? LIMIT 1').bind(em).first())return json({error:'هذا الحساب مرتبط حاليًا كولي أمر.'},409);
   const out=await env.DB.prepare('INSERT OR IGNORE INTO wird_accounts(user_id,role,name,mobile) VALUES(?,?,?,?)').bind(userId,r,name,mobile).run();
   return out.meta.changes?json({ok:true,role:r}):json({error:'الحساب مسجل مسبقًا.'},409);
  }
  if(path==='/api/profile/contact'&&method==='POST'){
   if(role==='new'||!sameOrigin(req,u,env))return json({error:'أكمل تسجيل الحساب أولًا.'},403);
   const b=await parse(req,4096),mobile=normalizeSaudiMobile(b?.mobile);
   if(!mobile)return json({error:'أدخل رقم جوال سعودي صحيحًا.'},400);
   if(owner)await env.DB.prepare("INSERT INTO wird_accounts(user_id,role,name,mobile) VALUES(?,'teacher','',?) ON CONFLICT(user_id) DO UPDATE SET mobile=excluded.mobile").bind(userId,mobile).run();
   else await env.DB.prepare('UPDATE wird_accounts SET mobile=? WHERE user_id=?').bind(mobile,userId).run();
   return json({mobile});
  }
  if(path==='/api/circles'&&method==='POST'){
   if(role!=='teacher'||!sameOrigin(req,u,env))return json({error:'للمعلّم فقط.'},403);
   const b=await parse(req,4096),title=str(b?.title,105).replace(/\s+/g,' ');
   if(title.length<2)return json({error:'اكتب اسم الحلقة.'},400);
   const id=crypto.randomUUID();
   const out=await env.DB.prepare('INSERT INTO wird_circles(id,teacher_id,title,created_at) SELECT ?,?,?,? WHERE (SELECT count(*) FROM wird_circles WHERE teacher_id=?)<20').bind(id,userId,title,now(),userId).run();
   return out.meta.changes?json({id,title}):json({error:'بلغت حد الحلقات لهذا الحساب.'},409);
  }
  const joining=path.match(/^\/api\/join\/([a-f0-9-]{36})$/);
  if(joining&&uuid(joining[1])&&method==='GET'){
   const c=await env.DB.prepare('SELECT id,title FROM wird_circles WHERE id=?').bind(joining[1]).first();
   return c?json(c):json({error:'رابط الحلقة غير متاح.'},404);
  }
  if(path==='/api/enrollment'&&method==='POST'){
   if(role!=='guardian'||!sameOrigin(req,u,env))return json({error:'سجّل حساب ولي أمر لتقديم الطلب.'},403);
   const b=await parse(req,4096),student=str(b?.student,110).replace(/\s+/g,' '),circle=b?.circle,mobile=normalizeSaudiMobile(b?.guardianMobile);
   if(!uuid(circle)||student.length<2||!mobile)return json({error:'أدخل اسم الطالب ورمز الحلقة ورقم جوال ولي الأمر.'},400);
   const id=crypto.randomUUID(),at=now();
   const r=await env.DB.prepare("INSERT OR IGNORE INTO wird_requests(id,circle_id,guardian_id,guardian_email,student_name,guardian_mobile,status,made_at,updated_at) SELECT ?,id,?,?,?,?,'pending',?,? FROM wird_circles WHERE id=? AND (SELECT count(*) FROM wird_requests WHERE guardian_id=? AND status='pending')<25 AND (SELECT count(*) FROM wird_requests WHERE circle_id=? AND status='pending')<200").bind(id,userId,em,student,mobile,at,at,circle,userId,circle).run();
   if(r.meta.changes)return json({id,status:'pending'},201);
   const old=await env.DB.prepare('SELECT id,status FROM wird_requests WHERE circle_id=? AND guardian_id=? AND student_name=?').bind(circle,userId,student).first();
   return old?json(old):json({error:'الحلقة غير متاحة أو بلغت حد الطلبات المعلّقة.'},409);
  }
  if(path==='/api/enrollment'&&method==='GET'){
   if(role==='teacher'){
    const [cs,qs]=await Promise.all([env.DB.prepare('SELECT id,title FROM wird_circles WHERE teacher_id=? ORDER BY created_at DESC').bind(userId).all(),env.DB.prepare("SELECT q.id,q.student_name AS student,q.status,q.circle_id AS circleId,c.title AS circle,q.made_at AS madeAt,CASE WHEN q.status='accepted' THEN q.guardian_mobile ELSE '' END AS guardianMobile,g.sheet,g.revision FROM wird_requests q JOIN wird_circles c ON c.id=q.circle_id LEFT JOIN guardian_sheets g ON g.student_id=q.id WHERE c.teacher_id=? ORDER BY q.made_at DESC LIMIT 400").bind(userId).all()]);
    return json({circles:cs.results,requests:qs.results.map(q=>({...q,sheet:q.sheet?JSON.parse(q.sheet):null}))});
   }
   const qs=await env.DB.prepare('SELECT q.id,q.student_name AS student,q.status,q.circle_id AS circleId,c.title AS circle,q.made_at AS madeAt FROM wird_requests q JOIN wird_circles c ON c.id=q.circle_id WHERE q.guardian_id=? ORDER BY q.made_at DESC LIMIT 200').bind(userId).all();
   return json({circles:[],requests:qs.results});
  }
  const requestRoute=path.match(/^\/api\/enrollment\/([a-f0-9-]{36})$/);
  if(requestRoute&&uuid(requestRoute[1])){
   const id=requestRoute[1];
   const q=await env.DB.prepare('SELECT q.id,q.student_name AS student,q.status,q.guardian_id,q.guardian_email,c.title AS circle,c.teacher_id FROM wird_requests q JOIN wird_circles c ON c.id=q.circle_id WHERE q.id=? AND (q.guardian_id=? OR c.teacher_id=?)').bind(id,userId,userId).first();
   if(!q)return json({error:'الطلب غير متاح لهذا الحساب.'},404);
   if(method==='GET')return json({id:q.id,student:q.student,status:q.status,circle:q.circle,canDecide:role==='teacher'&&q.teacher_id===userId&&q.status==='pending'});
   if(method!=='POST'||role!=='teacher'||q.teacher_id!==userId||!sameOrigin(req,u,env))return json({error:'قرار الطلب للمعلّم صاحب الحلقة فقط.'},403);
   const b=await parse(req,4096),decision=choices(b?.decision,['accepted','declined']),at=now();
   if(!decision)return json({error:'اختر قبول أو رفض.'},400);
   if(q.status!=='pending')return json({error:'سبق اتخاذ قرار لهذا الطلب.'},409);
   const update=env.DB.prepare("UPDATE wird_requests SET status=?,updated_at=? WHERE id=? AND status='pending' AND circle_id IN (SELECT id FROM wird_circles WHERE teacher_id=?)").bind(decision,at,id,userId);
   const stmts=[update];
   if(decision==='accepted'){
    const first=JSON.stringify({id,name:q.student,group:q.circle,teacherName:account?.name||'',log:[],plans:[]});
    stmts.push(env.DB.prepare("INSERT OR IGNORE INTO guardian_sheets(student_id,guardian_email,sheet,revision,updated_at) SELECT id,guardian_email,?,1,? FROM wird_requests WHERE id=? AND status='accepted' AND updated_at=?").bind(first,at,id,at));
   }
   const [r]=await env.DB.batch(stmts);
   return r.meta.changes?json({id,status:decision}):json({error:'سبق اتخاذ قرار لهذا الطلب.'},409);
  }
  const readOnly=path.match(/^\/api\/read\/([a-zA-Z0-9-]{1,50})$/);
  if(readOnly){
   if(method!=='GET')return json({error:'هذا الرابط للقراءة فقط.'},405);
   const x=await env.DB.prepare('SELECT sheet,revision,updated_at FROM guardian_sheets WHERE student_id=? AND guardian_email=?').bind(readOnly[1],em).first();
   return x?json({sheet:{...JSON.parse(x.sheet),publishedAt:x.updated_at,revision:x.revision}}):json({error:'الرابط غير متاح لهذا الحساب أو أُلغيت مشاركته.'},404);
  }
  if(method==='GET'&&path==='/api/guardian'){
   if(role==='teacher')return json({sheets:[]});
   const r=await env.DB.prepare('SELECT sheet,updated_at,revision FROM guardian_sheets WHERE guardian_email=? ORDER BY updated_at DESC LIMIT 30').bind(em).all();
   return json({sheets:r.results.map(x=>({...JSON.parse(x.sheet),publishedAt:x.updated_at,revision:x.revision}))});
  }
  const feedback=path.match(/^\/api\/feedback\/([a-zA-Z0-9-]{1,50})\/(h?\d{4}-\d{2})$/);
  if(feedback&&(month(feedback[2])||hijriDates(feedback[2]).length)){
   const [,sid,period]=feedback;
   const manage=role==='teacher'&&!!await allowedTeacher(sid);
   const hd=period.startsWith('h')?hijriDates(period):null;
   const lo=hd?hd[0]:period+'-01', hi=hd?hd.at(-1):period+'-31';
   if(method==='GET'){
    const out=await env.DB.prepare('SELECT r.revision, r.signer, r.note, r.created_at AS createdAt FROM guardian_responses r JOIN guardian_sheets s ON r.student_id=s.student_id AND r.guardian_email=s.guardian_email WHERE r.student_id=? AND r.month=? AND (?=1 OR s.guardian_email=?) ORDER BY r.created_at DESC LIMIT 40').bind(sid,period,manage?1:0,em).all();
    return json({responses:out.results});
   }
   if(method==='POST'&&role!=='teacher'){
    if(!sameOrigin(req,u,env))return json({error:'الطلب ليس من داخل الموقع.'},403);
    const b=await parse(req,5000), signer=str(b?.signer,110), note=str(b?.note,750);
    if(!b||!Number.isSafeInteger(b.revision)||b.revision<1||!validId(b.requestId)||!(signer||note)||signer&&!b.ack)return json({error:'اكتب ملاحظة أو اكتب الاسم وأقر بالاطلاع.'},400);
    const sql="INSERT OR IGNORE INTO guardian_responses(student_id,guardian_email,month,response_id,revision,signer,note,created_at) SELECT student_id,guardian_email,?,?,revision,?,?,? FROM guardian_sheets WHERE student_id=? AND guardian_email=? AND revision=? AND EXISTS (SELECT 1 FROM json_each(guardian_sheets.sheet,'$.log') j WHERE json_extract(j.value,'$.d') BETWEEN ? AND ?) AND (SELECT count(*) FROM guardian_responses WHERE student_id=? AND guardian_email=? AND month=?)<40";
    const r=await env.DB.prepare(sql).bind(period,b.requestId,signer,note,new Date().toISOString(),sid,em,b.revision,lo,hi,sid,em,period).run();
    return r.meta.changes?json({ok:true}):json({error:'لم تُحفظ المشاركة. حدّث الورقة؛ قد تكون تغيّرت أو أُلغي وصولك أو بلغ السجل حد الملاحظات.'},409);
   }
   return json({error:'التوقيع والملاحظات لولي الأمر المصرّح له.'},403);
  }
  if(role!=='teacher')return json({error:'هذا الإجراء للمعلم فقط.'},403);
  if(method==='GET'&&path==='/api/shares'){
   const r=await env.DB.prepare('SELECT student_id AS id,guardian_email AS email,revision,updated_at AS updatedAt FROM guardian_sheets g WHERE EXISTS (SELECT 1 FROM wird_requests q JOIN wird_circles c ON c.id=q.circle_id WHERE q.id=g.student_id AND q.status=\'accepted\' AND c.teacher_id=?) OR (?=1 AND NOT EXISTS (SELECT 1 FROM wird_requests q WHERE q.id=g.student_id)) ORDER BY updated_at DESC').bind(userId,owner?1:0).all();return json({shares:r.results});
  }
  const m=path.match(/^\/api\/shares\/([a-zA-Z0-9-]{1,50})$/);
  if(!m||!['PUT','DELETE'].includes(method))return json({error:'غير موجود.'},404);
  if(!sameOrigin(req,u,env))return json({error:'الطلب ليس من داخل الموقع.'},403);
  const id=m[1],grant=await allowedTeacher(id);if(!grant)return json({error:'هذه الورقة ليست ضمن حلقاتك.'},403);const b=await parse(req);
  if(!b||!Number.isSafeInteger(b.revision)||b.revision<0)return json({error:'بيانات الطلب غير صالحة.'},400);
  if(method==='DELETE'){
   const r=await env.DB.prepare('DELETE FROM guardian_sheets WHERE student_id=? AND revision=?').bind(id,b.revision).run();
   return r.meta.changes?json({ok:true}):json({error:'تغيّرت المشاركة. حدّث الصفحة ثم أعد المحاولة.'},409);
  }
  const who=email(b.email),sheet=clean(b.sheet,id);if(!grant.legacy&&who!==grant.email)return json({error:'تُشارك الورقة فقط مع ولي الأمر صاحب الطلب المقبول.'},403);if(!sheet||!validEmail(who)||who===OWNER)return json({error:'أدخل بريد ولي أمر مختلفًا عن حساب المعلم.'},400);
  const content=JSON.stringify(sheet),at=new Date().toISOString();
  if(new TextEncoder().encode(content).byteLength>240000)return json({error:'حجم الورقة كبير جدًا.'},413);
  const r=b.revision===0
    ?await env.DB.prepare('INSERT OR IGNORE INTO guardian_sheets(student_id,guardian_email,sheet,revision,updated_at) VALUES(?,?,?,1,?)').bind(id,who,content,at).run()
    :await env.DB.prepare('UPDATE guardian_sheets SET guardian_email=?,sheet=?,revision=revision+1,updated_at=? WHERE student_id=? AND revision=?').bind(who,content,at,id,b.revision).run();
  return r.meta.changes?json({id,email:who,revision:b.revision+1,updatedAt:at}):json({error:'يوجد تحديث من جهاز آخر. لم تُستبدل النسخة المشتركة.'},409);
 }catch{return json({error:'تعذر الوصول إلى سجل المشاركة. جرّب مرة أخرى.'},503);}
}};
