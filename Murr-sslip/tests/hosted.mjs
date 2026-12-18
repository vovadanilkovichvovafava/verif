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
const base={...process.env,PUBLIC_ORIGIN:site.origin,PORT:String(port),DATA_DIR:dir,MURR_STOREFRONT:'public',MURR_FX_FIXED:'EUR=0.9,RUB=90'};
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
function call(path,code,{host=site.host,body,json,headers={}}={}){
 return new Promise((resolve,reject)=>{
  if(json!==undefined)body=JSON.stringify(json);
  const post=body!==undefined;
  const req=request({host:'127.0.0.1',port,path,method:post?'POST':'GET',headers:{host,
   ...(post?{origin:site.origin,'content-type':json!==undefined?'application/json':'application/x-www-form-urlencoded','content-length':Buffer.byteLength(body)}:{}),...headers}},res=>{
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
 const owner={cookie:cookie.split(';')[0]};
 assert.match((await call('/admin',200,{headers:owner})).txt,/action="\/logout"/);

 // The storefront is public: a visitor gets a guest cabinet, the admin stays closed.
 const landing=await call('/',200);
 assert.match(landing.txt,/Подписки Claude/);
 const pass=landing.headers['set-cookie'][0];
 assert.match(pass,/^__Host-murr-guest=[a-f0-9]{64}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=31536000; Secure$/);
 const guest={cookie:pass.split(';')[0]};
 assert.equal((await call('/',200,{headers:guest})).headers['set-cookie'],undefined);
 for(const path of ['/app.js','/style.css','/icon.svg'])assert((await call(path,200,{headers:guest})).txt.length>200);
 for(const path of ['/admin.js','/admin.css','/api/admin'])await call(path,401,{headers:guest});
 await call('/api/admin/plan',401,{headers:guest,json:{id:'cp',price:1,available:true}});
 const mine=JSON.parse((await call('/api/me',200,{headers:guest})).txt);
 assert.equal(mine.admin,false);assert.equal(mine.email,'Гость');assert.equal(mine.plans.length,5);assert.equal(mine.orders.length,0);
 await call('/api/orders',403,{headers:{...guest,origin:'https://other.example.test'},json:{requestId:randomUUID(),items:[{id:'cp',qty:1}],method:'sbp',total:20}});
 const placed=JSON.parse((await call('/api/orders',200,{headers:guest,json:{requestId:randomUUID(),items:[{id:'cp',qty:1}],method:'sbp',total:20}})).txt).orders;
 assert.equal(placed.length,1);assert.equal(placed[0].status,'new');
 const other=(await call('/api/me',200)).headers['set-cookie'][0].split(';')[0];
 assert.notEqual(other,guest.cookie);
 assert.equal(JSON.parse((await call('/api/me',200,{headers:{cookie:other}})).txt).orders.length,0);
 await call('/api/cancel',404,{headers:{cookie:other},json:{id:placed[0].id}});
 const desk=JSON.parse((await call('/api/admin',200,{headers:owner})).txt).orders;
 assert.equal(desk.length,1);assert.match(desk[0].customer,/^Гость [a-f0-9]{6}$/);
 // Guest writes are limited per address.
 let limited=0;
 for(let i=0;i<32;i++){
  const res=await new Promise(resolve=>call('/api/cancel',200,{headers:guest,json:{id:placed[0].id}}).then(()=>resolve(200),err=>resolve(/ 429 /.test(err.message)?429:0)));
  if(res===429)limited++;else assert.equal(res,200);
 }
 assert(limited>=3&&limited<=6,'ожидалось ограничение гостевых записей, получено '+limited);
 await call('/api/me',200,{headers:guest});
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
 console.log('PASS hosted origin, health probe, host check, public storefront, guest cabinet, guest limits, password from MURR_PASSWORD, password change and reuse')
}finally{await stop();rmSync(dir,{recursive:true,force:true})}
