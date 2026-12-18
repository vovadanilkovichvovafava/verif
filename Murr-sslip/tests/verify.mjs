import {spawn,spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,statSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {Script} from 'node:vm';
const dir=mkdtempSync(tmpdir()+'/murr-spec-');
const origin='http://127.0.0.1:14768';
const env={...process.env,PUBLIC_ORIGIN:origin,PORT:'14768',DATA_DIR:dir};
const pw=randomUUID();
const setup=(mode,pass)=>spawnSync(process.execPath,['app/server.mjs',mode],{env,input:pass+'\n'});
let server;
const start=async()=>{
 server=spawn(process.execPath,['app/server.mjs'],{env,stdio:['ignore','pipe','inherit']});
 const line=await once(server.stdout,'data');assert.match(line.toString(),/ready/);
};
const stop=async()=>{if(server&&server.exitCode===null){server.kill('SIGTERM');await once(server,'exit')}};
let cookie='';
async function req(path,code=200,body=null,options={}){
 const post=body!==null;
 const res=await fetch(origin+path,{method:post?'POST':'GET',body:post?(typeof body==='string'?body:JSON.stringify(body)):undefined,redirect:'manual',headers:{cookie,...(post?{origin,'content-type':typeof body==='string'?'application/x-www-form-urlencoded':'application/json'}:{}),...options}});
 const txt=await res.text();
 assert.equal(res.status,code,path+' '+res.status+' '+txt.slice(0,110));return {headers:res.headers,txt,json:()=>JSON.parse(txt)}
}
const login=async()=>{let r=await req('/login?next=admin',303,'password='+encodeURIComponent(pw));cookie=r.headers.get('set-cookie').split(';')[0];assert.match(r.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/);assert.equal(r.headers.get('location'),'/admin')};
try{
 assert.equal(setup('init',pw).status,0);
 assert.equal(statSync(dir+'/owner.json').mode & 0o777,0o600);
 assert(!readFileSync(dir+'/owner.json','utf8').includes(pw));
 assert.notEqual(setup('init',randomUUID()).status,0);
 await start();
 assert.equal((await req('/healthz')).txt,'murr-ok');
 assert.equal((await req('/admin',303)).headers.get('location'),'/login?next=admin');
 assert.equal((await req('/',303)).headers.get('location'),'/login?next=shop');
 for(const path of ['/admin.js','/api/me','/api/admin','/app.js','/owner.json'])await req(path,401,null,{'oai-authenticated-user-id':'murr-owner','oai-authenticated-user-email':'admin@murr.invalid'});
 assert((await req('/login')).txt.includes('action="/login?next=admin"'));
 await req('/login',403,'password=test',{origin:'https://other.invalid'});
 await req('/login',401,'password=test');
 await login();
 assert.match((await req('/admin')).txt,/action="\/logout"/);
 assert.match((await req('/')).txt,/Подписки Claude/);
 for(const path of ['/app.js','/admin.js'])new Script((await req(path)).txt);
 for(const path of ['/style.css','/admin.css','/icon.svg'])assert((await req(path)).txt.length>200);
 assert.equal((await req('/api/me')).json().admin,true);
 const initial=(await req('/api/admin')).json();
 assert.equal(initial.plans.length,5);assert.equal(initial.orders.length,0);
 const order={requestId:randomUUID(),items:[{id:'cp',qty:1}],method:'sbp',total:20};
 const orig=(await req('/api/orders',200,order)).json().orders[0];
 assert.equal((await req('/api/orders',200,order)).json().orders.length,1);
 let work=(await req('/api/admin/order',200,{id:orig.id,status:'working',updated:orig.updated,note:'Заметка',message:''})).json().orders[0];
 await req('/api/admin/order',409,{id:orig.id,status:'cancelled',updated:orig.updated,note:'',message:''});
 await req('/api/admin/order',200,{id:work.id,status:'issued',updated:work.updated,note:'Заметка',message:'Готово'});
 const desk=(await req('/api/me')).json().orders[0];assert.equal(desk.message,'Готово');assert(!('note' in desk));
 await req('/api/admin/plan',403,{id:'cp',price:44.95,available:true},{origin:'https://other.invalid'});
 await req('/api/admin/plan',200,{id:'cp',price:44.95,available:true});
 await req('/api/orders',409,{...order,requestId:randomUUID()});
 await req('/logout',303,'');await req('/api/admin',401);
 await login();await stop();await start();await req('/api/me',401);
 await login();const fresh=(await req('/api/admin')).json();
 assert.equal(fresh.plans[0].price,44.95);assert.equal(fresh.orders[0].total,20);assert.equal(fresh.orders[0].status,'issued');assert.equal(fresh.orders[0].note,'Заметка');
 await req('/logout',303,'');cookie='';
 for(let i=0;i<8;i++)await req('/login',401,'password=');
 await req('/login',429,'password=');
 console.log('PASS login, private routes, origin, price, order, issue, logout, limits and persistent SQLite after restart')
}finally{await stop();rmSync(dir,{recursive:true,force:true})}
