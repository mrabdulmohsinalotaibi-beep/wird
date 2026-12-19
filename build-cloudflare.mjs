import {readFile,writeFile,readdir} from 'node:fs/promises';
await import('./build.mjs');
const schema=(await Promise.all((await readdir('drizzle')).sort().map(f=>readFile('drizzle/'+f,'utf8')))).join('\n').replace(/^--> statement-breakpoint$/gm,'');
const src=await readFile('dist/server/index.js','utf8');
if (!src.includes('export default {async fetch(req,env)')) throw new Error('Unexpected Worker wrapper');
const adapter=await readFile('worker/cloudflare-adapter.mjs','utf8');
await writeFile('dist/server/cloudflare.mjs',src.replace('export default {async fetch(req,env)','const wirdApplication = {async fetch(req,env)')+'\nconst migrationSql='+JSON.stringify(schema)+';\n'+adapter);
