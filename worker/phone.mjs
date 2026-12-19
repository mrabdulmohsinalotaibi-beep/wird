const AUTH_COOKIE='__Host-wird_session';
const SESSION_SECONDS=7*24*3600;
const clockSeconds=()=>Math.floor(Date.now()/1000);
const cfgOn=e=>e.WIRD_LOGIN_METHOD==='mobile'&&e.WIRD_VERIFY_WHATSAPP_READY==='true'&&/^AC[0-9a-f]{32}$/i.test(e.WIRD_VERIFY_ACCOUNT_SID||'')&&/^VA[0-9a-f]{32}$/i.test(e.WIRD_VERIFY_SERVICE_SID||'')&&/^[A-Za-z0-9]{24,128}$/.test(e.WIRD_VERIFY_AUTH_TOKEN||'');
const hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
const hash=v=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)).then(hex);
const secret=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const tokenIn=req=>{const matches=[...(req.headers.get('cookie')||'').matchAll(/(?:^|;\s*)__Host-wird_session=([a-f0-9]{64})(?:;|$)/g)];return matches.length===1?matches[0][1]:'';};
const sessionCookie=(token,age)=>AUTH_COOKIE+'='+token+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite=Lax';
const phoneReply=(value,cookie)=>{
 const r=json(value);r.headers.set('set-cookie',cookie);return r;
};
async function phoneIdentity(req,env){
 if(!cfgOn(env)||!tokenIn(req))return null;
 const row=await env.DB.prepare('SELECT i.user_id,i.identity_email FROM wird_phone_sessions s JOIN wird_phone_identities i ON i.phone=s.phone WHERE s.digest=? AND s.expires_at>?').bind(await hash(tokenIn(req)),clockSeconds()).first();
 return row?{userId:row.user_id,email:row.identity_email,method:'phone'}:null;
}
async function phoneRate(db,bucket,limit,end){
 const r=await db.prepare('INSERT INTO wird_phone_limits(bucket,used,expires_at) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET used=used+1 WHERE used<?').bind(bucket,end,limit).run();
 return Boolean(r.meta.changes);
}
async function callVerify(env,path,values){
 const u='https://verify.twilio.com/v2/Services/'+env.WIRD_VERIFY_SERVICE_SID+'/'+path;
 const res=await fetch(u,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),headers:{authorization:'Basic '+btoa(env.WIRD_VERIFY_ACCOUNT_SID+':'+env.WIRD_VERIFY_AUTH_TOKEN),'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams(values)});
 if(!res.ok)return null;
 return res.json();
}
async function phoneRoutes(req,env,u,siteIdentity){
 const p=u.pathname,method=req.method;
 if(p==='/api/phone/config'&&method==='GET')return json({enabled:cfgOn(env),channel:'whatsapp'});
 if(method!=='POST'||!sameOrigin(req,u,env))return json({error:'هذا الإجراء متاح من داخل الموقع فقط.'},403);
 if(p==='/api/phone/logout'){
  const t=tokenIn(req);if(t)await env.DB.prepare('DELETE FROM wird_phone_sessions WHERE digest=?').bind(await hash(t)).run();
  return phoneReply({ok:true},sessionCookie('',0));
 }
 if(!cfgOn(env))return json({error:'خدمة إرسال رموز واتساب لم تُفعّل بعد.'},503);
 const b=await parse(req,4096),at=clockSeconds();if(!b)return json({error:'أدخل البيانات المطلوبة.'},400);
 if(p==='/api/phone/start'){
  const phone=normalizeSaudiMobile(b.phone),purpose=choices(b.purpose,['login','link']);
  if(!phone||!purpose)return json({error:'أدخل رقم جوال سعودي صحيحًا.'},400);
  if(purpose==='link'&&!siteIdentity)return json({error:'سجّل الدخول للحساب الحالي قبل ربط رقم الجوال.'},401);
  const hourly=Math.floor(at/3600),exp=(hourly+1)*3600,ip=str(req.headers.get('cf-connecting-ip'),80)||'shared';
  const allowed=await phoneRate(env.DB,'global:'+hourly,80,exp)
    &&await phoneRate(env.DB,'ip:'+hourly+':'+await hash(ip),15,exp)
    &&await phoneRate(env.DB,'phone:'+hourly+':'+await hash(phone),4,exp);
  if(!allowed)return json({error:'بلغت محاولات إرسال الرمز حدها. جرّب لاحقًا.'},429);
  const id=secret(),who=purpose==='link'?siteIdentity.userId:'',em=purpose==='link'?siteIdentity.email:'';
  const active=await env.DB.prepare('INSERT INTO wird_phone_challenges(phone,challenge,purpose,target_user_id,target_email,created_at,expires_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(phone) DO UPDATE SET challenge=excluded.challenge,verification_sid=\'\',purpose=excluded.purpose,target_user_id=excluded.target_user_id,target_email=excluded.target_email,attempts=0,used=0,created_at=excluded.created_at,expires_at=excluded.expires_at WHERE wird_phone_challenges.created_at<=?').bind(phone,id,purpose,who,em,at,at+600,at-60).run();
  if(!active.meta.changes)return json({error:'انتظر دقيقة قبل طلب رمز جديد.'},429);
  const v=await callVerify(env,'Verifications',{To:'+'+phone,Channel:'whatsapp'});
  if(!v||!/^VE[0-9a-f]{32}$/i.test(v.sid||'')||v.status!=='pending'||v.to!=='+'+phone)return json({error:'لم نتمكن من إرسال رمز واتساب الآن.'},502);
  const saved=await env.DB.prepare('UPDATE wird_phone_challenges SET verification_sid=? WHERE phone=? AND challenge=?').bind(v.sid,phone,id).run();
  return saved.meta.changes?json({challenge:id}):json({error:'طلب الرمز تغيّر. حاول من جديد.'},409);
 }
 if(p==='/api/phone/check'){
  const id=str(b.challenge,64), code=str(b.code,12).replace(/[٠-٩۰-۹]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.includes(c)?c.charCodeAt(0)-1632:c.charCodeAt(0)-1776));
  if(!/^[a-f0-9]{64}$/.test(id)||!/^\d{4,10}$/.test(code))return json({error:'أدخل رمز التحقق الصحيح.'},400);
  const c=await env.DB.prepare("SELECT * FROM wird_phone_challenges WHERE challenge=? AND used=0 AND expires_at>? AND attempts<5 AND verification_sid<>''").bind(id,at).first();
  if(!c||c.purpose==='link'&&(!siteIdentity||siteIdentity.userId!==c.target_user_id||siteIdentity.email!==c.target_email))return json({error:'انتهى الرمز أو تغيّر الحساب. اطلب رمزًا جديدًا.'},403);
  const slot=await env.DB.prepare('UPDATE wird_phone_challenges SET attempts=attempts+1 WHERE challenge=? AND used=0 AND attempts<5 AND expires_at>?').bind(id,at).run();
  if(!slot.meta.changes)return json({error:'اطلب رمزًا جديدًا.'},429);
  const v=await callVerify(env,'VerificationCheck',{VerificationSid:c.verification_sid,Code:code});
  if(!v||v.status!=='approved'||v.to!=='+'+c.phone||v.sid!==c.verification_sid)return json({error:'الرمز غير صحيح أو انتهت صلاحيته.'},400);
  const gate=await env.DB.prepare('UPDATE wird_phone_challenges SET used=1 WHERE challenge=? AND used=0 AND expires_at>?').bind(id,clockSeconds()).run();
  if(!gate.meta.changes)return json({error:'انتهت صلاحية الطلب. اطلب رمزًا جديدًا.'},409);
  const uid=c.purpose==='link'?siteIdentity.userId:crypto.randomUUID();
  const em=c.purpose==='link'?siteIdentity.email:'mobile-'+uid+'@wird.invalid';
  await env.DB.prepare('INSERT OR IGNORE INTO wird_phone_identities(phone,user_id,identity_email,created_at) VALUES(?,?,?,?)').bind(c.phone,uid,em,at).run();
  const row=await env.DB.prepare('SELECT user_id,identity_email FROM wird_phone_identities WHERE phone=?').bind(c.phone).first();
  if(!row||c.purpose==='link'&&(row.user_id!==uid||row.identity_email!==em))return json({error:'هذا الرقم أو الحساب مرتبط مسبقًا ولا يمكن دمجه تلقائيًا.'},409);
  const t=secret(),digest=await hash(t);
  await env.DB.batch([
   env.DB.prepare('DELETE FROM wird_phone_sessions WHERE expires_at<=? OR digest=?').bind(at,tokenIn(req)?await hash(tokenIn(req)):''),
   env.DB.prepare('INSERT INTO wird_phone_sessions(digest,phone,expires_at) VALUES(?,?,?)').bind(digest,c.phone,at+SESSION_SECONDS),
   env.DB.prepare('DELETE FROM wird_phone_limits WHERE expires_at<=?').bind(at),
   env.DB.prepare('DELETE FROM wird_phone_challenges WHERE expires_at<=?').bind(at),
  ]);
  return phoneReply({ok:true},sessionCookie(t,SESSION_SECONDS));
 }
 return json({error:'غير موجود.'},404);
}
