// Hosted deploy path: any HTTPS address from PUBLIC_ORIGIN, owner password from MURR_PASSWORD,
// health probe on an internal address. Uses a temporary data directory and no network beyond 127.0.0.1.
import {spawn,spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,statSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {request} from 'node:http';
const dir=mkdtempSync(tmpdir()+'/murr-hosted-');
const site=new URL('https://murr.example.test'),port=14769;
const base={...process.env,PUBLIC_ORIGIN:site.origin,PORT:String(port),DATA_DIR:dir};
delete base.MURR_PASSWORD;delete base.DATABASE_URL;
const first=randomUUID(),second=randomUUID();
const refuse=(extra,pattern)=>{
 const run=spawnSync(process.execPath,['container.mjs'],{env:{...base,...extra},timeout:20000});
 assert.equal(run.status,2,'ожидался отказ запуска');assert.match(run.stderr.toString(),pattern);
};
let server;
const start=async extra=>{
 server=spawn(process.execPath,['container.mjs'],{env:{...base,...extra},stdio:['ignore','pipe','pipe']});
 server.stderr.on('data',chunk=>{server.log=(server.log||'')+chunk});
 const line=await once(server.stdout,'data');assert.match(line.toString(),/ready/);
};
const stop=async()=>{if(server&&server.exitCode===null){server.kill('SIGTERM');await once(server,'exit')}};
function call(path,code,{host=site.host,body,headers={}}={}){
 return new Promise((resolve,reject)=>{
  const post=body!==undefined;
  const req=request({host:'127.0.0.1',port,path,method:post?'POST':'GET',headers:{host,...headers,
   ...(post?{origin:site.origin,'content-type':'application/x-www-form-urlencoded','content-length':Buffer.byteLength(body)}:{})}},res=>{
   const chunks=[];res.on('data',chunk=>chunks.push(chunk));
   res.on('end',()=>{
    const txt=Buffer.concat(chunks).toString();
    try{assert.equal(res.statusCode,code,path+' '+res.statusCode+' '+txt.slice(0,110));resolve({headers:res.headers,txt})}catch(err){reject(err)}
   });
  });
  req.on('error',reject);req.end(post?body:undefined);
 });
}
const login=(password,code)=>call('/login?next=admin',code,{body:'password='+encodeURIComponent(password)});
try{
 refuse({},/MURR_PASSWORD/);
 refuse({MURR_PASSWORD:'short'},/MURR_PASSWORD/);
 refuse({MURR_PASSWORD:first,PUBLIC_ORIGIN:'http://murr.example.test'},/PUBLIC_ORIGIN/);
 refuse({MURR_PASSWORD:first,PUBLIC_ORIGIN:'https://murr.example.test/admin'},/PUBLIC_ORIGIN/);
 assert.throws(()=>statSync(dir+'/owner.json'));

 await start({MURR_PASSWORD:first});
 assert.equal(statSync(dir+'/owner.json').mode & 0o777,0o600);
 assert(!readFileSync(dir+'/owner.json','utf8').includes(first));
 assert.equal((await call('/healthz',200,{host:'10.0.0.7:'+port})).txt,'murr-ok');
 await call('/login',400,{host:'other.example.test'});
 await call('/api/me',400,{host:'10.0.0.7:'+port});
 assert.match(server.log,/other\.example\.test.*PUBLIC_ORIGIN/);
 assert((await call('/login?next=admin',200)).txt.includes('action="/login?next=admin"'));
 assert.equal((await call('/admin',303)).headers.location,'/login?next=admin');
 await login(second,401);
 const entry=await login(first,303);
 const cookie=entry.headers['set-cookie'][0];
 assert.match(cookie,/^__Host-murr=[a-f0-9]{64}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=43200; Secure$/);
 assert.match((await call('/admin',200,{headers:{cookie:cookie.split(';')[0]}})).txt,/action="\/logout"/);
 await stop();

 // A changed MURR_PASSWORD replaces the owner password on the next start.
 await start({MURR_PASSWORD:second});
 await login(first,401);await login(second,303);
 const sealed=readFileSync(dir+'/owner.json','utf8');
 await stop();

 // The same value keeps the stored hash, and a start without the variable keeps the stored owner.
 await start({MURR_PASSWORD:second});
 assert.equal(readFileSync(dir+'/owner.json','utf8'),sealed);
 await stop();
 await start({});
 await login(second,303);
 console.log('PASS hosted origin, health probe, host check, password from MURR_PASSWORD, password change and reuse')
}finally{await stop();rmSync(dir,{recursive:true,force:true})}
