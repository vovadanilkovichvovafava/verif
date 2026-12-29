// Payment receipts in PDF: the buyer adds them in the profile, the owner adds one that came in person.
// SQLite by default. TEST_DATABASE_URL runs the same checks against an empty PostgreSQL database.
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:http';

const dir=mkdtempSync(tmpdir()+'/murr-receipts-');
const origin='http://127.0.0.1:14802',password=randomUUID();
const sent=[];
const telegram=createServer(async(req,res)=>{
 let text='';for await(const chunk of req)text+=chunk;
 const method=req.url.split('/').pop();if(method==='sendMessage')sent.push(JSON.parse(text));
 if(method==='getUpdates')await new Promise(resolve=>setTimeout(resolve,300));
 res.writeHead(200,{'content-type':'application/json'});
 res.end(JSON.stringify({ok:true,result:method==='getUpdates'?[]:method==='getMe'?{id:1,is_bot:true,username:'murr_test_bot'}:{message_id:sent.length}}));
});
telegram.listen(14803,'127.0.0.1');await once(telegram,'listening');
const env={...process.env,PUBLIC_ORIGIN:origin,PORT:'14802',DATA_DIR:dir,MURR_PASSWORD:password,MURR_STOREFRONT:'public',MURR_FX_FIXED:'EUR=0.9,RUB=90',
 TELEGRAM_BOT_TOKEN:'123456:TEST-'+randomUUID(),TELEGRAM_API_URL:'http://127.0.0.1:14803',TELEGRAM_CHAT_ID:'-100777'};
delete env.DATABASE_URL;delete env.OPENROUTER_API_KEY;delete env.TELEGRAM_DIGEST_HOUR;
if(process.env.TEST_DATABASE_URL)env.DATABASE_URL=process.env.TEST_DATABASE_URL;
let server;
const start=async()=>{
 server=spawn(process.execPath,['container.mjs'],{env,stdio:['ignore','pipe','inherit']});
 assert.match((await once(server.stdout,'data')).toString(),/ready/);server.stdout.resume();
};
const stop=async()=>{if(server&&server.exitCode===null){server.kill('SIGTERM');await once(server,'exit')}};
let seat=10;
function browser(){
 const jar=new Map(),address='192.0.2.'+(seat++);
 return async function call(path,code=200,body,type='application/json',from=origin){
  const post=body!==undefined;
  const res=await fetch(origin+path,{method:post?'POST':'GET',redirect:'manual',body:post?(Buffer.isBuffer(body)||typeof body==='string'?body:JSON.stringify(body)):undefined,
   headers:{cookie:[...jar].map(([k,v])=>k+'='+v).join('; '),'cf-connecting-ip':address,...(post?{origin:from,'content-type':type}:{})}});
  for(const line of res.headers.getSetCookie()){const [pair]=line.split(';'),at=pair.indexOf('=');if(pair.slice(at+1))jar.set(pair.slice(0,at),pair.slice(at+1));else jar.delete(pair.slice(0,at))}
  const bytes=Buffer.from(await res.arrayBuffer());
  assert.equal(res.status,code,path+' '+res.status+' '+bytes.toString('utf8',0,160));
  let data=bytes;try{data=JSON.parse(bytes.toString('utf8'))}catch{}
  return Object.assign(Object(data),{headers:res.headers,bytes});
 };
}
const PDF='application/pdf',pdf=(size=600)=>Buffer.concat([Buffer.from('%PDF-1.7\n'),randomBytes(size)]);
const put=name=>'/api/receipts?name='+encodeURIComponent(name);
const give=(login,name)=>'/api/admin/receipts?'+new URLSearchParams({login,name});
try{
 await start();
 const owner=browser(),anna=browser(),boris=browser(),guest=browser();
 await owner('/login',303,'password='+encodeURIComponent(password),'application/x-www-form-urlencoded');
 await anna('/api/account/register',200,{login:'anna',password:'long-enough-1'});
 await boris('/api/account/register',200,{login:'boris',password:'long-enough-1'});

 // Only an account can add a receipt, and only from the site itself.
 await guest('/api/receipts',403);await guest(put('a.pdf'),403,pdf(),PDF);
 await anna(put('a.pdf'),403,pdf(),PDF,'https://other.test');
 assert.deepEqual((await anna('/api/receipts')).receipts,[]);
 // What is not a PDF is refused, whatever its name or declared type says.
 await anna(put('a.pdf'),415,Buffer.from('<script>alert(1)</script>'),PDF);
 await anna(put('a.pdf'),415,pdf(),'image/png');
 await anna(put('a.pdf'),413,pdf(5*1024*1024),PDF);

 // The buyer's own receipt: stored, listed, returned byte for byte and always as a download.
 const first=pdf();
 let mine=(await anna(put('Чек <Сбер>/1.pdf'),200,first,PDF)).receipts;
 assert.equal(mine.length,1);assert.deepEqual([mine[0].name,mine[0].author,mine[0].size],['Чек Сбер 1.pdf','user',first.length]);
 assert(!('fresh' in mine[0]));
 const file=await anna('/api/receipts/'+mine[0].id);
 assert(file.bytes.equals(first));assert.equal(file.headers.get('content-type'),PDF);
 assert.match(file.headers.get('content-disposition'),/^attachment; filename\*=UTF-8''/);assert.equal(file.headers.get('x-content-type-options'),'nosniff');
 // Another buyer and a guest cannot reach it, nor the owner's side.
 await boris('/api/receipts/'+mine[0].id,404);await guest('/api/receipts/'+mine[0].id,404);
 assert.deepEqual((await boris('/api/receipts')).receipts,[]);
 for(const call of [anna,guest]){await call('/api/admin/receipts?login=anna',401);await call(give('anna','x.pdf'),401,pdf(),PDF);await call('/api/admin/receipts/delete',401,{id:mine[0].id})}

 // The team hears who sent it, without the file name.
 for(let i=0;i<60&&!sent.length;i++)await new Promise(resolve=>setTimeout(resolve,50));
 assert.equal(sent.length,1);assert.match(sent[0].text,/Новый чек от покупателя · anna/);assert(!sent[0].text.includes('Сбер'));

 // The owner sees a new one until the list is opened.
 const person=async login=>(await owner('/api/admin/users')).users.find(u=>u.login===login);
 assert.deepEqual([(await person('anna')).receipts,(await person('anna')).fresh,(await person('boris')).receipts],[1,1,0]);
 let list=(await owner('/api/admin/receipts?login=anna')).receipts;
 assert.equal(list[0].fresh,true);assert.equal((await person('anna')).fresh,0);
 assert.equal((await owner('/api/admin/receipts?login=anna')).receipts[0].fresh,false);
 assert((await owner('/api/receipts/'+mine[0].id)).bytes.equals(first));

 // The owner adds one that came in person. The buyer sees who added it, and nobody is notified.
 const second=pdf(4*1024*1024);
 list=(await owner(give(' Anna ','Перевод'),200,second,PDF)).receipts;
 assert.deepEqual(list.map(r=>[r.name,r.author,r.fresh]).sort(),[['Перевод.pdf','shop',false],['Чек Сбер 1.pdf','user',false]].sort());
 mine=(await anna('/api/receipts')).receipts;assert.equal(mine[0].author,'shop');
 assert((await anna('/api/receipts/'+mine[0].id)).bytes.equals(second));
 await owner(give('nobody','x.pdf'),404,pdf(),PDF);await owner(give('anna','x.pdf'),415,Buffer.from('nope'),PDF);
 assert.equal(sent.length,1);

 // Receipts survive a restart. Only the owner removes them.
 await stop();await start();await owner('/login',303,'password='+encodeURIComponent(password),'application/x-www-form-urlencoded');
 assert.equal((await anna('/api/receipts')).receipts.length,2);
 list=(await owner('/api/admin/receipts/delete',200,{id:mine[0].id})).receipts;assert.equal(list.length,1);
 await owner('/api/admin/receipts/delete',404,{id:mine[0].id});await owner('/api/admin/receipts/delete',400,{id:"' OR 1=1"});
 await anna('/api/receipts/'+mine[0].id,404);

 // A buyer adds twenty a day. An account holds fifty.
 for(let i=0;i<20;i++)await boris(put(i+'.pdf'),200,pdf(),PDF);
 assert.match((await boris(put('x.pdf'),429,pdf(),PDF)).error,/слишком много чеков/);
 for(let i=0;i<30;i++)await owner(give('boris',i+'.pdf'),200,pdf(),PDF);
 assert.match((await owner(give('boris','x.pdf'),409,pdf(),PDF)).error,/уже 50 чеков/);
 console.log('PASS buyer and owner uploads, PDF check, limits, privacy, team notice, removal on '+(env.DATABASE_URL?'PostgreSQL':'SQLite'));
}finally{await stop();telegram.closeAllConnections();telegram.close();rmSync(dir,{recursive:true,force:true})}
