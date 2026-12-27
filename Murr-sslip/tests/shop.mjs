// Public storefront features: regional currency, buyer accounts and profile, balance, receipts data, support chat, owner tools.
// SQLite by default. TEST_DATABASE_URL runs the same checks against an empty PostgreSQL database.
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {scryptSync} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {cryptoIntent,paymentIntent,paymentTitle,messageNumber} from '../app/payment-request.mjs';
for(const body of ['Хочу оплатить криптой','Готов платить USDT','Пришлите реквизиты TRC-20',
 'Хочу пополнить баланс на 20USDT','Оплата в ЮСДТ','Оплачу в ＵＳＤＴ'])assert(cryptoIntent(body),body);
for(const body of ['Можно ли платить криптой?', 'Что такое USDT?', 'Сколько стоит Claude в USDT?',
 'Где кнопка поддержки?', 'Хочу оплатить через СБП', 'Уже оплатил в USDT'])assert(!cryptoIntent(body),body);
assert.equal(paymentIntent('Хочу пополнить баланс Murr через USDT.\nВозврат × 1'),'balance');
for(const [body,expected] of [
 ['Здравствуйте! Интересует «Claude · Единоразовая оплата». Подскажите полную сумму и порядок оплаты. Тариф — …, страна выставления счёта — …','claude:once'],
 ['Здравствуйте! Интересует «ChatGPT · Регулярная оплата». Подскажите полную сумму и порядок оплаты. Тариф — …, страна выставления счёта — …','chatgpt:regular'],
 ['Здравствуйте! Хочу оформить «Подписка ChatGPT». Подтвердите стоимость и подскажите, что нужно для оформления.','chatgpt:new'],
 ['Хочу продлить подписку Клода','claude:renew'],['Как оплатить Чат ГПТ?','chatgpt:pay'],
 ['Как пополнить баланс?','balance'],['Хочу пополнить счёт Murr','balance'],
 ['Хочу купить подписку Claude и ChatGPT','both:new'],['Пришлите реквизиты','other:pay'],
 ['Готов купить подписку','other:new'],['Оплата ChatGPT','chatgpt:pay']
])assert.equal(paymentIntent(body),expected,body);
for(const body of ['','Когда выдадут заказ?', 'Какой баланс?', 'Сколько стоит Claude Pro?', 'Я уже оплатил ChatGPT',
 'Я пополнил баланс, проверьте', 'Не хочу оплачивать Claude', 'Оплата ChatGPT не проходит', 'Как отменить регулярную оплату Claude?',
 'Ошибка при попытке пополнить баланс', 'Оплата Claude, нужен возврат', 'Чем отличается регулярная оплата от единоразовой?'])
 assert.equal(paymentIntent(body),'',body);
assert.equal(paymentTitle('untrusted:regular'),'');
for(const seq of ['0','00','1e2','-1','1.2','9223372036854775807'])assert.equal(messageNumber(seq),null);
const dir=mkdtempSync(tmpdir()+'/murr-shop-');
const origin='http://127.0.0.1:14770',password=randomUUID();
const env={...process.env,PUBLIC_ORIGIN:origin,PORT:'14770',DATA_DIR:dir,MURR_PASSWORD:password,MURR_STOREFRONT:'public',MURR_FX_FIXED:'EUR=0.9,RUB=90.5'};
delete env.DATABASE_URL;delete env.TELEGRAM_BOT_TOKEN;delete env.OPENROUTER_API_KEY;
if(process.env.TEST_DATABASE_URL)env.DATABASE_URL=process.env.TEST_DATABASE_URL;
let server;
const start=async()=>{
 server=spawn(process.execPath,['container.mjs'],{env,stdio:['ignore','pipe','inherit']});
 const line=await once(server.stdout,'data');assert.match(line.toString(),/ready/);
};
const stop=async()=>{if(server&&server.exitCode===null){server.kill('SIGTERM');await once(server,'exit')}};
// One browser: keeps its cookies between requests.
let seat=10;
function browser(country){
 const jar=new Map(),address='192.0.2.'+(seat++);
 return async function call(path,code=200,body,form,extra={}){
  const post=body!==undefined;
  const res=await fetch(origin+path,{method:post?'POST':'GET',redirect:'manual',body:post?(form?body:JSON.stringify(body)):undefined,
   headers:{cookie:[...jar].map(([k,v])=>k+'='+v).join('; '),'cf-connecting-ip':address,...(country?{'cf-ipcountry':country}:{}),...extra,
    ...(post?{origin,'content-type':form?'application/x-www-form-urlencoded':'application/json'}:{})}});
  for(const line of res.headers.getSetCookie()){const [pair]=line.split(';'),at=pair.indexOf('=');if(pair.slice(at+1))jar.set(pair.slice(0,at),pair.slice(at+1));else jar.delete(pair.slice(0,at))}
  const txt=await res.text();
  assert.equal(res.status,code,path+' '+res.status+' '+txt.slice(0,160));
  try{return JSON.parse(txt)}catch{return txt}
 };
}
const order=(items,total,extra={})=>({requestId:randomUUID(),items,method:'sbp',total,...extra});
try{
 await start();
 const owner=browser(),ru=browser('RU'),de=browser('DE'),us=browser('US');
 await owner('/login?next=admin',303,'password='+encodeURIComponent(password),true);

 // Region decides the currency a buyer sees. Prices stay in USDT underneath.
 const first=await ru('/api/me');
 assert.equal(first.fx.currency,'RUB');assert.deepEqual(first.fx.rates,{USD:1,EUR:0.9,RUB:90.5});assert.equal(first.account,null);
 for(const [country,currency] of [['BY','USD'],['by','USD'],['KZ','RUB'],['PL','EUR']])assert.equal((await browser(country)('/api/me')).fx.currency,currency,country);
 assert.equal(first.balance,0);assert.deepEqual(first.ledger,[]);
 assert.equal((await de('/api/me')).fx.currency,'EUR');
 assert.equal((await us('/api/me')).fx.currency,'USD');
 assert.equal((await browser()('/api/me')).fx.currency,'USD');
 // An order needs an account: a guest is asked to sign in.
 assert.match((await ru('/api/orders',403,order([{id:'cp',qty:1}],20))).error,/войдите в аккаунт/);

 // Support chat: a guest writes, the owner answers, the guest sees an unread reply.
 await ru('/api/support',400,{body:'   '});
 const hello=await ru('/api/support',200,{body:'Здравствуйте!\nКогда выдадут заказ?'});
 assert.equal(hello.messages.length,1);assert.equal(hello.assistant,false);
 assert.equal((await owner('/api/admin/assistant')).configured,false);
 await ru('/api/admin/support',401);
 const threads=(await owner('/api/admin/support')).threads;
 assert.equal(threads.length,1);assert.match(threads[0].label,/^Гость [a-f0-9]{6}$/);assert.equal(threads[0].unread,1);
 const guestThread=threads[0].thread;
 const ref=hello.messages[0].id;
 await ru('/api/admin/support?message='+ref,401);
 for(const bad of ['','0','-1','2.3','1e2','2&message=1','2&thread='+guestThread,'2&login=abc'])
   await owner('/api/admin/support?message='+bad,400);
 await owner('/api/admin/support?message=99999999',404);
 const location=async(path,post=false)=>{
   const r=await fetch(origin+path,{redirect:'manual',...(post?{method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({password})}:{})});
   assert.equal(r.status,303);return r.headers.get('location');
 };
 const login=await location('/admin?message='+ref);
 assert.equal(login,'/login?next=message-'+ref);
 assert((await ru(login)).includes('action="'+login+'"'));
 assert((await ru(login,401,'password=',true)).includes('action="'+login+'"'));
 assert.equal(await location(login,true),'/admin?message='+ref+'#support');
 assert.equal(await location('/admin?message=12%0aevil'),'/login?next=admin');
 assert.equal(await location('/login?next=message-1%2F%2Fexternal.invalid',true),'/admin');
 const opened=await owner('/api/admin/support?thread='+guestThread);
 assert.equal(opened.messages[0].body,'Здравствуйте!\nКогда выдадут заказ?');assert.equal(opened.buyer,null);
 assert.equal((await owner('/api/admin/support')).threads[0].unread,0);
 await owner('/api/admin/support',404,{thread:'guest-'+'0'.repeat(32),body:'Нет такой переписки'});
 assert.equal((await owner('/api/admin/support',200,{thread:guestThread,body:'Сегодня до вечера.'})).messages.length,2);
 assert.equal((await ru('/api/me')).unread,1);
 assert.equal((await ru('/api/support')).unread,1);
 assert.equal((await ru('/api/support?open=1',200,undefined,false,{'sec-fetch-site':'cross-site'})).unread,1);
 const read=await ru('/api/support?open=1');
 assert.equal(read.unread,0);assert.deepEqual(read.messages.map(item=>item.author),['user','staff']);
 await owner('/api/admin/support?message='+read.messages[1].id,404);
 assert.equal((await ru('/api/me')).unread,0);
 assert.equal((await de('/api/support')).messages.length,0);

 // An account: the guest's chat moves into it, and it opens from another browser.
 await ru('/api/account/register',400,{login:'ab',password:'long-enough-1'});
 await ru('/api/account/register',400,{login:'tester_1',password:'short'});
 await ru('/api/account/register',409,{login:'Admin',password:'long-enough-1'});
 assert.equal((await ru('/api/account/register',200,{login:'Tester_1',password:'long-enough-1'})).login,'tester_1');
 await de('/api/account/register',409,{login:'tester_1',password:'another-pass-1'});
 let mine=await ru('/api/me');
 assert.deepEqual(mine.account,{login:'tester_1',name:'',contact:''});assert.equal(mine.email,'tester_1');
 assert.equal(mine.balance,0);assert.equal(mine.orders.length,0);
 assert.equal((await ru('/api/support')).messages.length,2);
 const moved=(await owner('/api/admin/support')).threads[0];
 assert.equal(moved.label,'tester_1');assert.match(moved.thread,/^user-[a-f0-9]{32}$/);
 assert.equal((await owner('/api/admin/support?message='+ref)).thread,moved.thread);

 // Balance: only the owner credits it, in USDT. A deduction cannot take it below zero.
 assert.match((await ru('/api/orders',402,order([{id:'cp',qty:1}],20))).error,/не хватает средств/);
 await ru('/api/admin/balance',401,{login:'tester_1',amount:100});
 assert.equal((await owner('/api/admin/balance?login=tester_1')).balance,0);
 await owner('/api/admin/balance',404,{login:'nobody_here',amount:10});
 for(const amount of [0,'10',0.001,1e9])await owner('/api/admin/balance',400,{login:'tester_1',amount});
 let wallet=await owner('/api/admin/balance',200,{login:'tester_1',amount:150,note:'СБП, 13 575 ₽'});
 assert.equal(wallet.balance,150);assert.deepEqual(wallet.history.map(item=>[item.amount,item.kind,item.note]),[[150,'topup','СБП, 13 575 ₽']]);
 await owner('/api/admin/balance',422,{login:'tester_1',amount:-500});
 wallet=await owner('/api/admin/balance',200,{login:'tester_1',amount:-10,note:'Ошибка при начислении'});
 assert.equal(wallet.balance,140);assert.equal(wallet.history[0].kind,'adjust');
 mine=await ru('/api/me');
 assert.equal(mine.balance,140);assert.deepEqual(mine.ledger.map(item=>item.amount),[-10,150]);

 // An order is paid from the balance at once. The buyer still sees the amount in their own currency.
 await ru('/api/orders',409,order([{id:'cp',qty:1}],20,{currency:'RUB',shown:1800}));
 await ru('/api/orders',409,order([{id:'cp',qty:1}],20,{currency:'GBP',shown:20}));
 const request=order([{id:'cp',qty:1}],20,{currency:'RUB',shown:1810});
 mine=await ru('/api/orders',200,request);
 const rub=mine.orders[0];
 assert.equal(rub.currency,'RUB');assert.equal(rub.shown,1810);assert.equal(rub.total,20);assert.equal(rub.items[0].shown,1810);
 assert.equal(rub.paid,20);assert.equal(rub.renews,'');assert.deepEqual(rub.history.map(step=>step.status),['new']);
 assert.equal(mine.balance,120);assert.deepEqual(mine.ledger[0],{amount:-20,kind:'order',order:rub.id,note:'',created:rub.created});
 // The same request sent twice is one order and one charge.
 mine=await ru('/api/orders',200,request);
 assert.equal(mine.orders.length,1);assert.equal(mine.balance,120);

 await de('/api/account/register',200,{login:'buyer_de',password:'long-enough-2'});
 await us('/api/account/register',200,{login:'buyer_us',password:'long-enough-3'});
 await owner('/api/admin/balance',200,{login:'buyer_de',amount:100});
 await owner('/api/admin/balance',200,{login:'buyer_us',amount:100});
 mine=await de('/api/orders',200,order([{id:'ts',qty:3}],75,{currency:'EUR',shown:67.5}));
 const eur=mine.orders[0];
 assert.equal(eur.currency,'EUR');assert.equal(eur.shown,67.5);assert.equal(eur.items[0].shown,22.5);assert.equal(mine.balance,25);
 mine=await us('/api/orders',200,order([{id:'cm',qty:1}],100));
 const usd=mine.orders[0];
 assert.equal(usd.currency,'USD');assert.equal(usd.shown,100);assert.equal(mine.balance,0);
 await us('/api/orders',402,order([{id:'cp',qty:1}],20));
 const desk=await owner('/api/admin');
 assert.equal(desk.orders.find(item=>item.id===rub.id).customer,'tester_1');
 assert.equal(desk.orders.find(item=>item.id===rub.id).currency,'RUB');assert.equal(desk.orders.find(item=>item.id===rub.id).shown,1810);
 assert.equal(desk.orders.find(item=>item.id===rub.id).paid,20);
 assert.equal(desk.orders.find(item=>item.id===eur.id).customer,'buyer_de');

 await ru('/api/account/profile',400,{name:'<b>Иван</b>',contact:''});
 assert.deepEqual(await ru('/api/account/profile',200,{name:' Иван ',contact:'@ivan_tg'}),{name:'Иван',contact:'@ivan_tg'});
 assert.equal((await ru('/api/me')).account.contact,'@ivan_tg');
 assert.equal((await owner('/api/admin')).orders.find(item=>item.id===rub.id).contact,'@ivan_tg');
 assert.equal((await owner('/api/admin/support?thread='+moved.thread)).buyer.contact,'@ivan_tg');
 await browser()('/api/account/profile',401,{name:'',contact:''});

 // Messages: the shop writes first, by login. The conversation is separate from support and closed to guests and to other buyers.
 await browser()('/api/messages',403);
 await browser()('/api/messages',403,{body:'Я гость'});
 await ru('/api/admin/support?login=buyer_de',401);
 await owner('/api/admin/support?login=nobody_here',404);
 await owner('/api/admin/support',404,{thread:'direct-'+'0'.repeat(32),body:'Нет такого покупателя'});
 let letters=await owner('/api/admin/support?login=TESTER_1');
 assert.match(letters.thread,/^direct-[a-f0-9]{32}$/);assert.deepEqual(letters.messages,[]);assert.equal(letters.buyer.login,'tester_1');
 letters=await owner('/api/admin/support',200,{thread:letters.thread,body:'Для выдачи нужна верификация.\nНапишите, когда удобно.'});
 assert.equal(letters.messages.length,1);
 assert.deepEqual((await owner('/api/admin/support')).threads.filter(item=>item.thread===letters.thread).map(item=>[item.label,item.author,item.unread]),[['tester_1','staff',0]]);
 mine=await ru('/api/me');
 assert.equal(mine.inbox,1);assert.equal(mine.unread,0);
 let support=await ru('/api/support');
 assert.equal(support.inbox,1);assert.equal(support.messages.length,2);
 assert.equal((await ru('/api/messages')).unread,1);
 assert.equal((await ru('/api/messages?open=1',200,undefined,false,{'sec-fetch-site':'cross-site'})).unread,1);
 assert.equal((await ru('/api/messages?open=1')).unread,0);
 assert.equal((await ru('/api/me')).inbox,0);
 await ru('/api/messages',400,{body:' '});
 assert.deepEqual((await ru('/api/messages',200,{body:'Готов сегодня вечером'})).messages.map(item=>item.author),['staff','user']);
 assert.equal((await owner('/api/admin/support')).threads.find(item=>item.thread===letters.thread).unread,1);
 assert.equal((await owner('/api/admin/support?thread='+letters.thread)).messages[1].body,'Готов сегодня вечером');
 assert.equal((await de('/api/messages')).messages.length,0);assert.equal((await de('/api/me')).inbox,0);

 // The owner removes an order for good. It leaves the buyer's cabinet, and a paid order that was never issued gives the money back.
 await de('/api/admin/delete',401,{ids:[eur.id]});
 await owner('/api/admin/delete',400,{ids:[]});
 await owner('/api/admin/delete',400,{ids:['not-an-id']});
 const cleared=await owner('/api/admin/delete',200,{ids:[eur.id,randomUUID()]});
 assert.equal(cleared.removed,1);assert(!cleared.orders.some(item=>item.id===eur.id));assert.equal(cleared.orders.length,2);
 mine=await de('/api/me');
 assert.equal(mine.orders.length,0);assert.equal(mine.balance,100);assert.deepEqual(mine.ledger[0].kind,'refund');assert.equal(mine.ledger[0].note,'Заявка удалена');
 assert.equal((await owner('/api/admin/delete',200,{ids:[eur.id]})).removed,0);

 // A cancelled order returns its money once, whether the buyer cancels or the owner does.
 mine=await us('/api/cancel',200,{id:usd.id});
 assert.equal(mine.orders[0].status,'cancelled');assert.equal(mine.balance,100);
 assert.equal((await us('/api/cancel',200,{id:usd.id})).balance,100);
 const refused=(await de('/api/orders',200,order([{id:'cp',qty:1}],20,{currency:'EUR',shown:18}))).orders[0];
 assert.equal((await de('/api/me')).balance,80);
 await owner('/api/admin/order',200,{id:refused.id,status:'cancelled',updated:refused.updated,note:'',message:''});
 mine=await de('/api/me');
 assert.equal(mine.balance,100);assert.deepEqual(mine.ledger.slice(0,2).map(item=>[item.amount,item.kind]),[[20,'refund'],[-20,'order']]);

 // The owner moves the order along. The buyer sees every step for the receipt. An issued order keeps its payment.
 const work=(await owner('/api/admin/order',200,{id:rub.id,status:'working',updated:rub.updated,note:'',message:''})).orders.find(item=>item.id===rub.id);
 await owner('/api/admin/order',200,{id:rub.id,status:'issued',updated:work.updated,note:'',message:'Готово'});
 mine=await ru('/api/me');
 const done=mine.orders[0];
 assert.deepEqual(done.history.map(step=>step.status),['new','working','issued']);assert.equal(done.message,'Готово');assert(!('note' in done));
 assert.equal(mine.balance,120);

 // Renewal: a new order for the same plan, paid from the balance and linked to the one it renews.
 mine=await ru('/api/orders',200,order([{id:'cp',qty:1}],20,{currency:'RUB',shown:1810,renews:rub.id}));
 const renewal=mine.orders[0];
 assert.equal(renewal.renews,rub.id);assert.equal(renewal.paid,20);assert.equal(mine.balance,100);assert.equal(mine.ledger[0].note,'Продление');
 assert.equal((await owner('/api/admin')).orders.find(item=>item.id===renewal.id).renews,rub.id);
 // Somebody else's order cannot be renewed.
 await de('/api/orders',409,order([{id:'cp',qty:1}],20,{currency:'EUR',shown:18,renews:rub.id}));
 await ru('/api/orders',400,order([{id:'cp',qty:1}],20,{renews:'not-an-id'}));

 const phone=browser('RU');
 await phone('/api/account/login',401,{login:'tester_1',password:'wrong-password'});
 await phone('/api/account/login',401,{login:'nobody_here',password:'long-enough-1'});
 await phone('/api/account/login',200,{login:'TESTER_1',password:'long-enough-1'});
 mine=await phone('/api/me');
 assert.deepEqual(mine.orders.map(item=>item.id),[renewal.id,rub.id]);assert.equal(mine.balance,100);
 await ru('/api/account/password',401,{current:'wrong-password',next:'changed-pass-2'});
 await ru('/api/account/password',400,{current:'long-enough-1',next:'short'});
 await ru('/api/account/password',200,{current:'long-enough-1',next:'changed-pass-2'});
 assert.equal((await phone('/api/me')).account,null);
 assert.equal((await ru('/api/me')).account.login,'tester_1');
 await ru('/api/account/logout',200,{});
 mine=await ru('/api/me');
 assert.equal(mine.account,null);assert.equal(mine.orders.length,0);assert.equal(mine.email,'Гость');assert.equal(mine.balance,0);

 // Ten wrong passwords close the login for the address that guessed. Its owner signs in from elsewhere.
 const thief=browser('US');
 for(let i=0;i<10;i++)await thief('/api/account/login',401,{login:'tester_1',password:'bad-guess-'+i+'x'});
 await thief('/api/account/login',429,{login:'tester_1',password:'changed-pass-2'});
 await ru('/api/account/login',200,{login:'tester_1',password:'changed-pass-2'});
 await ru('/api/account/logout',200,{});

 // A buyer may hold ten open orders. Cancelling one makes room again and returns its money.
 const hoarder=browser('US');
 await hoarder('/api/account/register',200,{login:'hoarder_1',password:'long-enough-4'});
 await owner('/api/admin/balance',200,{login:'hoarder_1',amount:300});
 let held;
 for(let i=0;i<10;i++)held=(await hoarder('/api/orders',200,order([{id:'cp',qty:1}],20))).orders[0];
 assert.match((await hoarder('/api/orders',429,order([{id:'cp',qty:1}],20))).error,/10 открытых заявок/);
 assert.equal((await hoarder('/api/cancel',200,{id:held.id})).balance,120);
 mine=await hoarder('/api/orders',200,order([{id:'cp',qty:1}],20));
 assert.equal(mine.orders.length,11);assert.equal(mine.balance,100);

 // A forgotten password: the owner issues a new one, old sessions end.
 const list=(await owner('/api/admin/users')).users;
 const listed=list.find(item=>item.login==='tester_1');
 assert.equal(list.length,4);assert.equal(listed.orders,2);assert.equal(listed.contact,'@ivan_tg');assert.equal(listed.balance,100);
 await ru('/api/admin/users',401);
 await owner('/api/admin/users',404,{login:'nobody_here'});
 const issued=await owner('/api/admin/users',200,{login:'tester_1'});
 assert.equal(issued.password.length,12);
 await ru('/api/account/login',401,{login:'tester_1',password:'changed-pass-2'});
 await ru('/api/account/login',200,{login:'tester_1',password:issued.password});

 // Rates: the owner sets a markup on the automatic rate.
 let fx=await owner('/api/admin/fx');
 assert.equal(fx.pinned,true);assert.equal(fx.markup,0);assert.deepEqual(fx.market,{EUR:0.9,RUB:90.5});
 await owner('/api/admin/fx',400,{markup:101});
 await owner('/api/admin/fx',400,{markup:'5'});
 fx=await owner('/api/admin/fx',200,{markup:10});
 assert.deepEqual(fx.rates,{USD:1,EUR:0.99,RUB:99.55});
 assert.deepEqual((await de('/api/me')).fx.rates,{USD:1,EUR:0.99,RUB:99.55});
 await de('/api/orders',409,order([{id:'cp',qty:1}],20,{currency:'EUR',shown:18}));
 mine=await de('/api/orders',200,order([{id:'cp',qty:1}],20,{currency:'EUR',shown:19.8}));
 // The markup changes what the buyer sees, not what the balance is charged.
 assert.equal(mine.orders[0].shown,19.8);assert.equal(mine.orders[0].paid,20);assert.equal(mine.balance,80);
 await ru('/api/admin/fx',401);

 // Accounts, balances, chat, settings and the markup survive a restart.
 await stop();
 // A password hash from the first release still signs in and is then stored with the current cost.
 if(!env.DATABASE_URL){
  const db=new DatabaseSync(dir+'/murr.sqlite'),salt='ab'.repeat(16);
  db.prepare('INSERT INTO murr_users (id,login,salt,hash,created) VALUES (?,?,?,?,?)').run('f'.repeat(32),'old_timer',salt,
   scryptSync('first-release-1',salt,32,{N:16384,r:8,p:1}).toString('hex'),new Date().toISOString());
  db.close();
 }
 await start();
 if(!env.DATABASE_URL){
  const veteran=browser('US');
  await veteran('/api/account/login',401,{login:'old_timer',password:'first-release-2'});
  await veteran('/api/account/login',200,{login:'old_timer',password:'first-release-1'});
  const db=new DatabaseSync(dir+'/murr.sqlite',{readOnly:true});
  assert.match(db.prepare('SELECT hash FROM murr_users WHERE login=?').get('old_timer').hash,/^s1\$15\$8\$3\$[a-f0-9]{64}$/);
  db.close();
  await veteran('/api/account/logout',200,{});
  await browser('US')('/api/account/login',200,{login:'old_timer',password:'first-release-1'});
 }
 mine=await ru('/api/me');
 assert.equal(mine.account.login,'tester_1');assert.equal(mine.balance,100);assert.equal(mine.ledger.length,4);
 assert.equal((await ru('/api/support')).messages.length,2);assert.equal((await ru('/api/messages')).messages.length,2);
 assert.equal((await de('/api/me')).fx.rates.RUB,99.55);
 console.log('PASS regional currency, accounts, profile, balance, paid orders, refunds, renewal, support chat, private messages, login lockout per address, open order cap, password reset, markup on '+(env.DATABASE_URL?'PostgreSQL':'SQLite, with hash upgrade'));
}finally{await stop();rmSync(dir,{recursive:true,force:true})}
