import {mkdir,readFile,writeFile,cp,rm} from 'node:fs/promises';
const paths={'/':'index.html','/app.mjs':'app.mjs','/style.css':'style.css','/core.mjs':'core.mjs'};
const assets=Object.fromEntries(await Promise.all(Object.entries(paths).map(async ([a,b])=>[a,await readFile('web/'+b,'utf8')])));
assets['/logo.png']=(await readFile('web/logo.png')).toString('base64');
await rm('dist',{recursive:true,force:true});await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});
try{await cp('.openai/hosting.json','dist/.openai/hosting.json');}catch(e){if(e.code!=='ENOENT')throw e;await cp('.openai/hosting.example.json','dist/.openai/hosting.json');}
await cp('drizzle','dist/drizzle',{recursive:true});
await writeFile('dist/server/index.js','const assets = '+JSON.stringify(assets)+';\n'+assets['/core.mjs']+'\n'+await readFile('worker/phone.mjs','utf8')+'\n'+await readFile('worker/email.mjs','utf8')+'\n'+await readFile('worker/index.mjs','utf8'));
