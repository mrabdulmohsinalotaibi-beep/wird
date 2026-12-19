const EMAIL_COOKIE='__Host-wird_email';
const LEGACY_OFF_COOKIE='__Host-wird_legacy_off';
const emailOn=e=>/^re_[a-zA-Z0-9_-]{15,}$/.test(e.WIRD_RESEND_KEY||'')&&validEmail(email(e.WIRD_EMAIL_FROM))&&/^https:\/\/[a-zA-Z0-9.-]+$/.test(e.WIRD_SITE_ORIGIN||'');
const rawCookie=(q,n)=>{const a=(q.headers.get('cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(n+'='));return a.length===1?a[0].slice(n.length+1):'';};
const emailCookie=(n,v,age)=>n+'='+v+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite=Lax';
const emailToken=q=>{const t=rawCookie(q,EMAIL_COOKIE);return /^[a-f0-9]{64}$/.test(t)?t:'';};
function mailReturn(v){
 const p=str(v,175);
 if(/^\/(?:legacy|guardian)$/.test(p))return '/';
 return /^\/(?:join|request|read)\/[a-zA-Z0-9-]{1,50}(?:\?month=h\d{4}-(0[1-9]|1[0-2]))?$/.test(p)?p:'/';
}
const setEmailCookies=(response,token,age)=>{
 response.headers.append('set-cookie',emailCookie(EMAIL_COOKIE,token,age));
 response.headers.append('set-cookie',emailCookie(LEGACY_OFF_COOKIE,'1',SESSION_SECONDS));
 return response;
};
async function emailIdentity(req,env){
 const raw=emailToken(req);if(!raw)return null;
 const row=await env.DB.prepare('SELECT i.user_id,i.email FROM wird_email_sessions s JOIN wird_email_identities i ON i.email=s.email WHERE s.digest=? AND s.expires_at>?').bind(await hash(raw),clockSeconds()).first();
 return row?{userId:row.user_id,email:row.email,method:'email'}:null;
}
async function legacyIdentity(env,siteIdentity){
 if(!siteIdentity)return null;
 const {userId,email:em}=siteIdentity;
 const isOwner=em===email(env.WIRD_OWNER_EMAIL);
 const account=await env.DB.prepare('SELECT role FROM wird_accounts WHERE user_id=?').bind(userId).first();
 const guardian=isOwner||account?null:await env.DB.prepare('SELECT 1 FROM guardian_sheets WHERE guardian_email=? LIMIT 1').bind(em).first();
 if(!isOwner&&!account&&!guardian)return null;
 await env.DB.prepare('INSERT OR IGNORE INTO wird_email_identities(email,user_id,created_at) VALUES(?,?,?)').bind(em,userId,clockSeconds()).run();
 return siteIdentity;
}
async function emailRoutes(req,env,u){
 const p=u.pathname;
 if(req.method==='GET'&&p==='/api/email/config')return json({enabled:emailOn(env),...(env.WIRD_NO_LEGACY==='1'?{legacy:false}:{})});
 if(req.method!=='POST'||!sameOrigin(req,u,env))return json({error:'هذا الإجراء متاح من داخل الموقع فقط.'},403);
 if(p==='/api/email/logout'){
  if(emailToken(req))await env.DB.prepare('DELETE FROM wird_email_sessions WHERE digest=?').bind(await hash(emailToken(req))).run();
  return setEmailCookies(json({ok:true}),'',0);
 }
 if(!emailOn(env))return json({error:'إرسال روابط الدخول بالبريد غير مفعّل بعد.'},503);
 const b=await parse(req,4096),at=clockSeconds();if(!b)return json({error:'الطلب غير مكتمل.'},400);
 if(p==='/api/email/start'){
  const em=email(b.email),ret=mailReturn(b.returnPath);if(!validEmail(em)||em.endsWith('@wird.invalid'))return json({error:'أدخل بريدًا إلكترونيًا صحيحًا.'},400);
  const hr=Math.floor(at/3600),end=(hr+1)*3600,ip=str(req.headers.get('cf-connecting-ip'),80)||'shared';
  if(!await phoneRate(env.DB,'mail-global:'+hr,80,end)||!await phoneRate(env.DB,'mail-ip:'+hr+':'+await hash(ip),15,end)||!await phoneRate(env.DB,'mail-address:'+hr+':'+await hash(em),4,end))return json({error:'أُرسلت طلبات كثيرة. حاول لاحقًا.'},429);
  const token=secret(),digest=await hash(token);
  const result=await env.DB.prepare('INSERT INTO wird_email_challenges(email,token_digest,return_path,created_at,expires_at) VALUES(?,?,?,?,?) ON CONFLICT(email) DO UPDATE SET token_digest=excluded.token_digest,return_path=excluded.return_path,created_at=excluded.created_at,expires_at=excluded.expires_at,used=0 WHERE wird_email_challenges.created_at<=?').bind(em,digest,ret,at,at+900,at-60).run();
  if(!result.meta.changes)return json({error:'انتظر دقيقة قبل طلب رابط جديد.'},429);
  const l=new URL('/verify-email',env.WIRD_SITE_ORIGIN);l.hash='token='+token;
  const plain='وِرد الذات\n\nطلبت الدخول إلى الموقع. افتح الرابط التالي ثم اضغط «تأكيد الدخول».\n'+l.href+'\n\nينتهي الرابط بعد ١٥ دقيقة ويُستخدم مرة واحدة. تجاهل هذه الرسالة إذا لم تطلبها.';
  const r=await fetch('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(9000),headers:{authorization:'Bearer '+env.WIRD_RESEND_KEY,'content-type':'application/json','idempotency-key':'wird-login-'+digest},body:JSON.stringify({from:'Wird Althat <'+email(env.WIRD_EMAIL_FROM)+'>',to:[em],subject:'رابط الدخول إلى وِرد الذات',text:plain})});
  if(!r.ok)return json({error:'لم نتمكن من إرسال رابط البريد الآن.'},502);
  const sent=await r.json();if(!sent?.id)return json({error:'لم يؤكد مزوّد البريد إرسال الرابط.'},502);
  await env.DB.batch([
   env.DB.prepare('DELETE FROM wird_email_challenges WHERE expires_at<=?').bind(at),
   env.DB.prepare('DELETE FROM wird_email_sessions WHERE expires_at<=?').bind(at),
   env.DB.prepare('DELETE FROM wird_phone_limits WHERE expires_at<=?').bind(at),
  ]);
  return json({ok:true});
 }
 if(p==='/api/email/consume'){
  const token=str(b.token,66);if(!/^[a-f0-9]{64}$/.test(token))return json({error:'رابط الدخول غير صحيح.'},400);
  const digest=await hash(token),row=await env.DB.prepare('SELECT email,return_path FROM wird_email_challenges WHERE token_digest=? AND used=0 AND expires_at>?').bind(digest,at).first();
  if(!row)return json({error:'انتهى رابط الدخول أو استُخدم سابقًا. اطلب رابطًا جديدًا.'},403);
  let map=await env.DB.prepare('SELECT user_id FROM wird_email_identities WHERE email=?').bind(row.email).first();
  if(!map&&row.email===email(env.WIRD_OWNER_EMAIL))return json({error:env.WIRD_NO_LEGACY==='1'?'لم يكتمل نقل حساب المالك. تواصل مع الدعم.':'لحماية سجل المالك، ادخل مرة واحدة من بوابة الحسابات الحالية ثم اطلب رابطًا جديدًا.'},409);
  const consume=await env.DB.prepare('UPDATE wird_email_challenges SET used=1 WHERE token_digest=? AND used=0 AND expires_at>?').bind(digest,at).run();
  if(!consume.meta.changes)return json({error:'انتهى رابط الدخول أو استُخدم سابقًا.'},403);
  if(!map){
   const previous=await env.DB.prepare('SELECT DISTINCT guardian_id FROM wird_requests WHERE guardian_email=? LIMIT 2').bind(row.email).all();
   const uid=previous.results.length===1?previous.results[0].guardian_id:crypto.randomUUID();
   await env.DB.prepare('INSERT OR IGNORE INTO wird_email_identities(email,user_id,created_at) VALUES(?,?,?)').bind(row.email,uid,at).run();
   map=await env.DB.prepare('SELECT user_id FROM wird_email_identities WHERE email=?').bind(row.email).first();
   if(!map)return json({error:'تعذر استعادة الحساب تلقائيًا. استخدم بوابة الحسابات الحالية.'},409);
  }
  const session=secret();
  await env.DB.batch([
   env.DB.prepare('DELETE FROM wird_email_sessions WHERE expires_at<=? OR digest=?').bind(at,emailToken(req)?await hash(emailToken(req)):''),
   env.DB.prepare('INSERT INTO wird_email_sessions(digest,email,expires_at) VALUES(?,?,?)').bind(await hash(session),row.email,at+SESSION_SECONDS),
  ]);
  return setEmailCookies(json({ok:true,next:mailReturn(row.return_path)}),session,SESSION_SECONDS);
 }
 return json({error:'غير موجود.'},404);
}
