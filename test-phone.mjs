import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import worker from './dist/server/index.js';
const db=new DatabaseSync(':memory:');
for(const n of readdirSync('drizzle').filter(n=>n.endsWith('.sql')).sort()) db.exec(readFileSync('drizzle/'+n,'utf8'));
const DB={prepare(sql){return {bind(...a){const q=db.prepare(sql);return {first:async()=>q.get(...a),all:async()=>({results:q.all(...a)}),run:async()=>({meta:q.run(...a)})}}};},async batch(x){db.exec('BEGIN');try{const result=[];for(const q of x)result.push(await q.run());db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}};
const site='https://wird.example.test', owner='owner@example.test';
const env={DB,WIRD_OWNER_EMAIL:owner,WIRD_SITE_ORIGIN:site,WIRD_LOGIN_METHOD:'mobile',WIRD_VERIFY_WHATSAPP_READY:'true',WIRD_VERIFY_ACCOUNT_SID:'AC'+'a'.repeat(32),WIRD_VERIFY_SERVICE_SID:'VA'+'b'.repeat(32),WIRD_VERIFY_AUTH_TOKEN:'Z'.repeat(32)};
const verified=new Map();let sent=0;
globalThis.fetch=async(url,opt)=>{
 assert.match(url,/^https:\/\/verify\.twilio\.com\/v2\/Services\//);assert.equal(opt.redirect,'error');
 const f=opt.body;
 if(url.endsWith('/Verifications')){
  const to=f.get('To'),sid='VE'+(++sent).toString(16).padStart(32,'0');
  assert.equal(f.get('Channel'),'whatsapp');verified.set(sid,to);return Response.json({sid,to,status:'pending'});
 }
 const sid=f.get('VerificationSid'),to=verified.get(sid);if(!to||f.get('Code')!=='123456')return Response.json({status:'pending',sid,to}, {status:400});
 verified.delete(sid);return Response.json({status:'approved',sid,to});
};
const req=(p,{body,cookie,siteId,siteEmail,requestOrigin=site,inactive=false,ip='192.0.2.40'}={})=>{
 const headers={'cf-connecting-ip':ip};if(body){Object.assign(headers,{'content-type':'application/json',origin:requestOrigin});}
 if(cookie)headers.cookie=cookie;if(siteId){headers['oai-authenticated-user-id']=siteId;headers['oai-authenticated-user-email']=siteEmail;}
 return worker.fetch(new Request(site+p,{headers,method:body?'POST':'GET',body:body?JSON.stringify(body):undefined}),inactive?{DB,WIRD_OWNER_EMAIL:owner,WIRD_SITE_ORIGIN:site}:env);
};
const data=async(p,status)=>{const r=await p;const j=await r.json();assert.equal(r.status,status,JSON.stringify(j));return j;};
const begin=(phone,purpose='login',opts={})=>req('/api/phone/start',{body:{phone,purpose},...opts});
const check=(challenge,code='123456',opts={})=>req('/api/phone/check',{body:{challenge,code},...opts});
const cookie=r=>r.headers.get('set-cookie').split(';')[0];
assert.equal((await data(req('/api/phone/config',{inactive:true}),200)).enabled,false);
assert.deepEqual(await data(req('/api/phone/config'),200),{enabled:true,channel:'whatsapp'});
const safe=await worker.fetch(new Request(site+'/api/phone/config'),{...env,WIRD_VERIFY_WHATSAPP_READY:''});assert.equal((await safe.json()).enabled,false);
await data(begin('0500000001','login',{inactive:true}),503);
await data(begin('05x','login'),400);
await data(begin('0500000001','login',{requestOrigin:'https://other.example.test'}),403);
await data(begin('0500000001','link'),401);
assert.equal(sent,0);
const ch=(await data(begin('٠٥٠٠٠٠٠٠٠١'),200)).challenge;
await data(begin('0500000001'),429);
await data(check(ch,'000000'),400);
const verified1=await check(ch,'١٢٣٤٥٦');assert.equal(verified1.status,200);
assert.match(verified1.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Lax/);
const c=cookie(verified1);assert.ok(c.startsWith('__Host-wird_session='));
const sess=db.prepare('SELECT digest FROM wird_phone_sessions').get();
assert.notEqual(sess.digest,c.split('=')[1]);
await data(check(ch),403);
let profile=await data(req('/api/me',{cookie:c}),200);assert.equal(profile.role,'new');assert.equal(profile.loginMethod,'phone');
await data(req('/api/register',{cookie:c,body:{name:'معلّم اختبار',role:'teacher',mobile:'0500000001'}}),200);
profile=await data(req('/api/me',{cookie:c}),200);assert.equal(profile.role,'teacher');
const ownerCtx={siteId:'owner-fixture',siteEmail:owner};
const ch2=(await data(begin('0500000002','link',ownerCtx),200)).challenge;
await data(check(ch2,'123456'),403);
const linked=await check(ch2,'123456',ownerCtx);assert.equal(linked.status,200);
const p2=await data(req('/api/me',{cookie:cookie(linked)}),200);assert.equal(p2.owner,true);assert.equal(p2.loginMethod,'phone');
const h3=(await data(begin('0500000003'),200)).challenge;
for(let i=0;i<5;i++)await data(check(h3,'000000'),400);
await data(check(h3),403);
await data(req('/api/phone/logout',{body:{},cookie:c}),200);
await data(req('/api/me',{cookie:c}),401);
console.log('Phone verification tests passed: provider disabled, consent-free mock, OTP, rate limits, session, linking and revocation.');

const emailMode=await worker.fetch(new Request(site+'/api/phone/config'),{...env,WIRD_LOGIN_METHOD:'email'});assert.equal((await emailMode.json()).enabled,false);
