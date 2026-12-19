import { DurableObject } from 'cloudflare:workers';
const persisted = {
 wird_accounts:['user_id','role','name','mobile'], wird_circles:['id','teacher_id','title','created_at'],
 guardian_sheets:['student_id','guardian_email','sheet','revision','updated_at'],
 wird_requests:['id','circle_id','guardian_id','guardian_email','student_name','status','made_at','updated_at','guardian_mobile'],
 guardian_responses:['student_id','guardian_email','month','response_id','revision','signer','note','created_at'],
 wird_email_identities:['email','user_id','created_at'],
 wird_phone_identities:['phone','user_id','identity_email','created_at'],
};
export class WirdStore extends DurableObject {
 constructor(ctx,env){
  super(ctx,env);
  this.sql=ctx.storage.sql;
  ctx.storage.transactionSync(()=>{
   this.sql.exec('CREATE TABLE IF NOT EXISTS _wird_migration(version INTEGER PRIMARY KEY)');
   if(this.sql.exec('SELECT version FROM _wird_migration WHERE version=1').toArray().length)return;
   for(const statement of migrationSql.split(';').map(s=>s.trim()).filter(Boolean)) this.sql.exec(statement);
   const seed=JSON.parse(env.WIRD_MIGRATION_SEED||'{}');
   for(const [table,cols] of Object.entries(persisted)){
    for(const row of seed[table]||[]){
     if(cols.some(k=>!Object.hasOwn(row,k))) throw new Error('Incomplete import row');
     this.sql.exec('INSERT INTO '+table+' ('+cols.join(',')+') VALUES ('+cols.map(()=>'?').join(',')+')',...cols.map(k=>row[k]));
    }
   }
   this.sql.exec('INSERT INTO _wird_migration VALUES (1)');
  });
 }
 one([query,args]){
  const result=this.sql.exec(query,...args).toArray();
  const changes=/^\s*(?:INSERT|UPDATE|DELETE)\b/i.test(query)?this.sql.exec('SELECT changes() AS n').one().n:0;
  return {results:result,meta:{changes}};
 }
 execute(statements){
  return this.ctx.storage.transactionSync(()=>statements.map(x=>this.one(x)));
 }
 ready(){return this.sql.exec('SELECT version FROM _wird_migration WHERE version=1').one().version===1;}
}
function dbAdapter(stub){
 return {
  prepare(query){const item=(args)=>({
   value:[query,args],
   bind:(...next)=>item(next),
   all:async()=> (await stub.execute([[query,args]]))[0],
   first:async()=> (await stub.execute([[query,args]]))[0].results[0]??null,
   run:async()=> (await stub.execute([[query,args]]))[0],
  });return item([]);},
  batch:(stmts)=>stub.execute(stmts.map(s=>s.value)),
 };
}
export default {async fetch(req,env){
 const u=new URL(req.url);
 if(u.origin!==env.WIRD_SITE_ORIGIN)return new Response('Not found',{status:404,headers:baseHeaders});
 if(!u.pathname.startsWith('/api/'))return wirdApplication.fetch(req,{...env,WIRD_NO_LEGACY:'1'});
 const stub=env.WIRD_STORE.getByName('wird-production');
 if(req.method==='GET'&&u.pathname==='/api/status'){
  try{return json({ready:await stub.ready()});}catch{return json({ready:false},503);}
 }
 return wirdApplication.fetch(req,{...env,WIRD_NO_LEGACY:'1',DB:dbAdapter(stub)});
}};
