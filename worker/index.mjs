const baseHeaders={'cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow','content-security-policy':"default-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'; object-src 'none'"};
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{...baseHeaders,'content-type':'application/json; charset=utf-8'}});
const str=(x,n)=>typeof x==='string'?x.trim().slice(0,n):'';
const email=x=>str(x,254).toLowerCase();
const validEmail=x=>/^\S+@[^\s@]+\.[^\s@]+$/.test(x)&&x.split('@').length===2;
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
  const fallback=path==='/guardian'||/^\/read\/[a-zA-Z0-9-]{1,50}$/.test(path)?'/':path;const mime={'/':'text/html','/app.mjs':'text/javascript','/core.mjs':'text/javascript','/style.css':'text/css','/logo.png':'image/png'};
  if(!Object.hasOwn(assets,fallback)||!['GET','HEAD'].includes(method))return new Response('Not found',{status:404,headers:baseHeaders});
  const img=fallback==='/logo.png',body=method==='HEAD'?null:img?Uint8Array.from(atob(assets[fallback]),c=>c.charCodeAt(0)):assets[fallback];
  return new Response(body,{headers:{...baseHeaders,'content-type':mime[fallback]+(img?'':'; charset=utf-8')}});
 }
 const userId=req.headers.get('oai-authenticated-user-id');const em=email(req.headers.get('oai-authenticated-user-email')); 
 if(!userId||!validEmail(em))return json({error:'سجّل الدخول إلى الموقع أولًا.'},401);
 const OWNER=email(env.WIRD_OWNER_EMAIL);if(!validEmail(OWNER))return json({error:'إعداد حساب المعلم غير مكتمل.'},503);
 const owner=em===OWNER;
 if(method==='GET'&&path==='/api/me')return json({role:owner?'teacher':'guardian'});
 try{
  const readOnly=path.match(/^\/api\/read\/([a-zA-Z0-9-]{1,50})$/);
  if(readOnly){
   if(method!=='GET')return json({error:'هذا الرابط للقراءة فقط.'},405);
   const x=await env.DB.prepare('SELECT sheet,revision,updated_at FROM guardian_sheets WHERE student_id=? AND guardian_email=?').bind(readOnly[1],em).first();
   return x?json({sheet:{...JSON.parse(x.sheet),publishedAt:x.updated_at,revision:x.revision}}):json({error:'الرابط غير متاح لهذا الحساب أو أُلغيت مشاركته.'},404);
  }
  if(method==='GET'&&path==='/api/guardian'){
   if(owner)return json({sheets:[]});
   const r=await env.DB.prepare('SELECT sheet,updated_at,revision FROM guardian_sheets WHERE guardian_email=? ORDER BY updated_at DESC LIMIT 30').bind(em).all();
   return json({sheets:r.results.map(x=>({...JSON.parse(x.sheet),publishedAt:x.updated_at,revision:x.revision}))});
  }
  const feedback=path.match(/^\/api\/feedback\/([a-zA-Z0-9-]{1,50})\/(h?\d{4}-\d{2})$/);
  if(feedback&&(month(feedback[2])||hijriDates(feedback[2]).length)){
   const [,sid,period]=feedback;
   const hd=period.startsWith('h')?hijriDates(period):null;
   const lo=hd?hd[0]:period+'-01', hi=hd?hd.at(-1):period+'-31';
   if(method==='GET'){
    const out=await env.DB.prepare('SELECT r.revision, r.signer, r.note, r.created_at AS createdAt FROM guardian_responses r JOIN guardian_sheets s ON r.student_id=s.student_id AND r.guardian_email=s.guardian_email WHERE r.student_id=? AND r.month=? AND (?=1 OR s.guardian_email=?) ORDER BY r.created_at DESC LIMIT 40').bind(sid,period,owner?1:0,em).all();
    return json({responses:out.results});
   }
   if(method==='POST'&&!owner){
    if(!sameOrigin(req,u,env))return json({error:'الطلب ليس من داخل الموقع.'},403);
    const b=await parse(req,5000), signer=str(b?.signer,110), note=str(b?.note,750);
    if(!b||!Number.isSafeInteger(b.revision)||b.revision<1||!validId(b.requestId)||!(signer||note)||signer&&!b.ack)return json({error:'اكتب ملاحظة أو اكتب الاسم وأقر بالاطلاع.'},400);
    const sql="INSERT OR IGNORE INTO guardian_responses(student_id,guardian_email,month,response_id,revision,signer,note,created_at) SELECT student_id,guardian_email,?,?,revision,?,?,? FROM guardian_sheets WHERE student_id=? AND guardian_email=? AND revision=? AND EXISTS (SELECT 1 FROM json_each(guardian_sheets.sheet,'$.log') j WHERE json_extract(j.value,'$.d') BETWEEN ? AND ?) AND (SELECT count(*) FROM guardian_responses WHERE student_id=? AND guardian_email=? AND month=?)<40";
    const r=await env.DB.prepare(sql).bind(period,b.requestId,signer,note,new Date().toISOString(),sid,em,b.revision,lo,hi,sid,em,period).run();
    return r.meta.changes?json({ok:true}):json({error:'لم تُحفظ المشاركة. حدّث الورقة؛ قد تكون تغيّرت أو أُلغي وصولك أو بلغ السجل حد الملاحظات.'},409);
   }
   return json({error:'التوقيع والملاحظات لولي الأمر المصرّح له.'},403);
  }
  if(!owner)return json({error:'هذا الإجراء للمعلم فقط.'},403);
  if(method==='GET'&&path==='/api/shares'){
   const r=await env.DB.prepare('SELECT student_id AS id,guardian_email AS email,revision,updated_at AS updatedAt FROM guardian_sheets ORDER BY updated_at DESC').all();return json({shares:r.results});
  }
  const m=path.match(/^\/api\/shares\/([a-zA-Z0-9-]{1,50})$/);
  if(!m||!['PUT','DELETE'].includes(method))return json({error:'غير موجود.'},404);
  if(!sameOrigin(req,u,env))return json({error:'الطلب ليس من داخل الموقع.'},403);
  const id=m[1],b=await parse(req);
  if(!b||!Number.isSafeInteger(b.revision)||b.revision<0)return json({error:'بيانات الطلب غير صالحة.'},400);
  if(method==='DELETE'){
   const r=await env.DB.prepare('DELETE FROM guardian_sheets WHERE student_id=? AND revision=?').bind(id,b.revision).run();
   return r.meta.changes?json({ok:true}):json({error:'تغيّرت المشاركة. حدّث الصفحة ثم أعد المحاولة.'},409);
  }
  const who=email(b.email),sheet=clean(b.sheet,id);if(!sheet||!validEmail(who)||who===OWNER)return json({error:'أدخل بريد ولي أمر مختلفًا عن حساب المعلم.'},400);
  const content=JSON.stringify(sheet),at=new Date().toISOString();
  if(new TextEncoder().encode(content).byteLength>240000)return json({error:'حجم الورقة كبير جدًا.'},413);
  const r=b.revision===0
    ?await env.DB.prepare('INSERT OR IGNORE INTO guardian_sheets(student_id,guardian_email,sheet,revision,updated_at) VALUES(?,?,?,1,?)').bind(id,who,content,at).run()
    :await env.DB.prepare('UPDATE guardian_sheets SET guardian_email=?,sheet=?,revision=revision+1,updated_at=? WHERE student_id=? AND revision=?').bind(who,content,at,id,b.revision).run();
  return r.meta.changes?json({id,email:who,revision:b.revision+1,updatedAt:at}):json({error:'يوجد تحديث من جهاز آخر. لم تُستبدل النسخة المشتركة.'},409);
 }catch{return json({error:'تعذر الوصول إلى سجل المشاركة. جرّب مرة أخرى.'},503);}
}};
