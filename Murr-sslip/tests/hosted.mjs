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
delete base.MURR_PASSWORD;delete base.DATABASE_URL;delete base.OPENROUTER_API_KEY;delete base.TELEGRAM_BOT_TOKEN;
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
const login=(password,code,headers)=>call('/login?next=admin',code,{body:'password='+encodeURIComponent(password),headers});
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
 const form=await call('/login?next=admin',200);
 assert(form.txt.includes('action="/login?next=admin"'));
 // HTTPS only: browsers are told to stay on it, and a visitor who arrived over plain HTTP is sent there.
 assert.equal(form.headers['strict-transport-security'],'max-age=31536000');
 assert.equal((await call('/login?next=admin',308,{headers:{'cf-visitor':'{"scheme":"http"}'}})).headers.location,site.origin+'/login?next=admin');
 await call('/login?next=admin',200,{headers:{'cf-visitor':'{"scheme":"https"}'}});
 assert.equal((await call('/admin',303)).headers.location,'/login?next=admin');
 await login(second,401);
 const entry=await login(first,303);
 const cookie=entry.headers['set-cookie'][0];
 assert.match(cookie,/^__Host-murr=[a-f0-9]{64}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=43200; Secure$/);
 const owner={cookie:cookie.split(';')[0]};
 assert.match((await call('/admin',200,{headers:owner})).txt,/action="\/logout"/);

 // The storefront is public: a visitor gets a guest cabinet, the admin stays closed.
 const landing=await call('/',200);
 assert.match(landing.txt,/Купить подписку/);
 assert.match(landing.txt,/href="mailto:support@murr\.ac"/);
 // The user agreement and the privacy policy open for anyone and are linked from the landing page.
 assert.match(landing.txt,/<footer>[\s\S]*OPLAT[\s\S]*<\/footer>/,'the code word the payment provider looks for');
 assert.match(landing.txt,/href="\/terms"/);assert.match(landing.txt,/href="\/privacy"/);
 const offer=(await call('/terms',200)).txt;
 // The provider's template must stay as given, with the shop's name, contacts and goods filled in.
 for(const part of ['<h1>Пользовательское соглашение</h1>','онлайн-сервиса Murr, сайт https://murr.ac','После оплаты Пользователь получает то, что выбрал в каталоге','3.1. Сервис предоставляется на условиях «AS IS» («как есть»).','7.4. Для рассмотрения вопроса о возврате Пользователь обязан обратиться в службу поддержки в течение 24 часов с момента оплаты.','11.3. Пользователь — любое физическое лицо, акцептовавшее (принявшее) настоящую Оферту.','не может превышать 10 000 рублей','Platega (platega.io)','19. Контакты поддержки','в течение 1 (одного) часа','support@murr.ac'])assert(offer.includes(part),'нет в соглашении: '+part);
 assert.doesNotMatch(offer,/ваш сайт|тг бот/);
 const policy=(await call('/privacy',200)).txt;
 for(const part of ['Политика конфиденциальности','сервиса Murr, сайт https://murr.ac','7.1. Администрация вправе изменять условия Политики без предварительного уведомления.','адрес электронной почты и данные платежа','Оператор — владелец сервиса Murr','152-ФЗ','Platega (platega.io)','support@murr.ac'])assert(policy.includes(part),'нет в политике: '+part);
 const pass=landing.headers['set-cookie'][0];
 assert.match(pass,/^__Host-murr-guest=[a-f0-9]{64}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=31536000; Secure$/);
 const guest={cookie:pass.split(';')[0]};
 assert.equal((await call('/',200,{headers:guest})).headers['set-cookie'],undefined);
 for(const path of ['/app.js','/style.css','/icon.svg'])assert((await call(path,200,{headers:guest})).txt.length>200);
 for(const path of ['/admin.js','/admin.css','/api/admin'])await call(path,401,{headers:guest});
 await call('/api/admin/plan',401,{headers:guest,json:{id:'cp',price:1,available:true}});
 const art=await call('/visual/murr-catalog-1.webp',200);
 assert.equal(art.headers['content-type'],'image/webp');
 assert.ok(art.txt.startsWith('RIFF'));
 assert.doesNotMatch(landing.txt+(await call('/app.js',200)).txt,/Выпуск карты|Разовая наценка|Регулярная наценка|quoteCalculator/);
 const adminJs=(await call('/admin.js',200,{headers:owner})).txt;
 assert.match(adminJs,/Калькулятор оплаты подписки/);
 new Function(adminJs);
 const mine=JSON.parse((await call('/api/me',200,{headers:guest})).txt);
 assert.equal(mine.admin,false);assert.equal(mine.email,'Гость');assert.equal(mine.plans.length,10);
 assert.deepEqual(mine.plans.filter(p=>p.inquiry).map(p=>[p.id,p.price]),['chatgpt','pay-claude','pay-claude-regular','pay-chatgpt','pay-chatgpt-regular'].map(id=>[id,null]));
 assert.equal(mine.orders.length,0);
 await call('/api/orders',403,{headers:{...guest,origin:'https://other.example.test'},json:{requestId:randomUUID(),items:[{id:'cp',qty:1}],method:'sbp',total:20}});
 // A guest cannot order. With an account and money on the balance the order goes through and is paid.
 await call('/api/orders',403,{headers:guest,json:{requestId:randomUUID(),items:[{id:'cp',qty:1}],method:'sbp',total:20}});
 const joined=await call('/api/account/register',200,{headers:guest,json:{login:'hosted_buyer',password:'long-enough-1'}});
 const session=joined.headers['set-cookie'][0];
 assert.match(session,/^__Host-murr-user=[a-f0-9]{64}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=2592000; Secure$/);
 const buyer={cookie:guest.cookie+'; '+session.split(';')[0]};
 await call('/api/orders',402,{headers:buyer,json:{requestId:randomUUID(),items:[{id:'cp',qty:1}],method:'sbp',total:20}});
 await call('/api/admin/balance',200,{headers:owner,json:{login:'hosted_buyer',amount:50}});
 for(const id of ['chatgpt','pay-claude','pay-claude-regular','pay-chatgpt','pay-chatgpt-regular'])await call('/api/orders',400,{headers:buyer,json:{requestId:randomUUID(),items:[{id,qty:1}],method:'sbp',total:1}});
 assert.equal(JSON.parse((await call('/api/me',200,{headers:buyer})).txt).balance,50);
 const bought=JSON.parse((await call('/api/orders',200,{headers:buyer,json:{requestId:randomUUID(),items:[{id:'cp',qty:1}],method:'sbp',total:20}})).txt);
 const placed=bought.orders;
 assert.equal(placed.length,1);assert.equal(placed[0].status,'new');assert.equal(placed[0].paid,20);assert.equal(bought.balance,30);
 const other=(await call('/api/me',200)).headers['set-cookie'][0].split(';')[0];
 assert.notEqual(other,guest.cookie);
 assert.equal(JSON.parse((await call('/api/me',200,{headers:{cookie:other}})).txt).orders.length,0);
 await call('/api/cancel',404,{headers:{cookie:other},json:{id:placed[0].id}});
 const desk=JSON.parse((await call('/api/admin',200,{headers:owner})).txt).orders;
 assert.equal(desk.length,1);assert.equal(desk[0].customer,'hosted_buyer');
 // New guest rows are limited per address: thirty per ten minutes. The refused order and the registration above count too.
 let limited=0;
 for(let i=0;i<32;i++){
  const res=await new Promise(resolve=>call('/api/support',200,{headers:guest,json:{body:'Сообщение '+i}}).then(()=>resolve(200),err=>resolve(/ 429 /.test(err.message)?429:0)));
  if(res===429)limited++;else assert.equal(res,200);
 }
 assert.equal(limited,4,'ожидалось ограничение гостевых записей, получено '+limited);
 assert.equal(JSON.parse((await call('/api/cancel',200,{headers:buyer,json:{id:placed[0].id}})).txt).balance,50);
 await call('/api/me',200,{headers:guest});

 // Wrong owner passwords close the form for the address that sent them. The owner elsewhere still gets in.
 const from=ip=>({'cf-connecting-ip':ip});
 for(let i=0;i<8;i++)await login('wrong-guess-'+i,401,from('198.51.100.7'));
 await login('wrong-guess-8',429,from('198.51.100.7'));
 await login(first,429,from('198.51.100.7'));
 await login(first,303,from('203.0.113.9'));
 // An empty password is refused without being counted, and one IPv6 host is its whole /64.
 for(let i=0;i<12;i++)await login('',401,from('192.0.2.50'));
 await login(first,303,from('192.0.2.50'));
 for(let i=0;i<8;i++)await login('wrong-guess-'+i,401,from('2001:db8:1:2::'+(i+1)));
 await login(first,429,from('2001:db8:1:2:aaaa:bbbb:cccc:dddd'));
 await login(first,303,from('2001:db8:1:3::1'));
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
 console.log('PASS hosted origin, HTTPS redirect, health probe, host check, public storefront, guest cabinet, guest limits, owner login lockout per address, password from MURR_PASSWORD, password change and reuse')
}finally{await stop();rmSync(dir,{recursive:true,force:true})}
