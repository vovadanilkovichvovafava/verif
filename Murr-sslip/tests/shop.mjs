// Public storefront features: regional currency, buyer accounts and profile, receipts data, support chat, owner tools.
// SQLite by default. TEST_DATABASE_URL runs the same checks against an empty PostgreSQL database.
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
const dir=mkdtempSync(tmpdir()+'/murr-shop-');
const origin='http://127.0.0.1:14770',password=randomUUID();
const env={...process.env,PUBLIC_ORIGIN:origin,PORT:'14770',DATA_DIR:dir,MURR_PASSWORD:password,MURR_STOREFRONT:'public',MURR_FX_FIXED:'EUR=0.9,RUB=90.5'};
delete env.DATABASE_URL;
if(process.env.TEST_DATABASE_URL)env.DATABASE_URL=process.env.TEST_DATABASE_URL;
let server;
const start=async()=>{
 server=spawn(process.execPath,['container.mjs'],{env,stdio:['ignore','pipe','inherit']});
 const line=await once(server.stdout,'data');assert.match(line.toString(),/ready/);
};
const stop=async()=>{if(server&&server.exitCode===null){server.kill('SIGTERM');await once(server,'exit')}};
// One browser: keeps its cookies between requests.
function browser(country){
 const jar=new Map();
 return async function call(path,code=200,body,form){
  const post=body!==undefined;
  const res=await fetch(origin+path,{method:post?'POST':'GET',redirect:'manual',body:post?(form?body:JSON.stringify(body)):undefined,
   headers:{cookie:[...jar].map(([k,v])=>k+'='+v).join('; '),...(country?{'cf-ipcountry':country}:{}),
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
 assert.equal((await de('/api/me')).fx.currency,'EUR');
 assert.equal((await us('/api/me')).fx.currency,'USD');
 assert.equal((await browser()('/api/me')).fx.currency,'USD');

 await ru('/api/orders',409,order([{id:'cp',qty:1}],20,{currency:'RUB',shown:1800}));
 await ru('/api/orders',409,order([{id:'cp',qty:1}],20,{currency:'GBP',shown:20}));
 const rub=(await ru('/api/orders',200,order([{id:'cp',qty:1}],20,{currency:'RUB',shown:1810}))).orders[0];
 assert.equal(rub.currency,'RUB');assert.equal(rub.shown,1810);assert.equal(rub.total,20);assert.equal(rub.items[0].shown,1810);
 assert.deepEqual(rub.history.map(step=>step.status),['new']);
 const eur=(await de('/api/orders',200,order([{id:'ts',qty:3}],75,{currency:'EUR',shown:67.5}))).orders[0];
 assert.equal(eur.currency,'EUR');assert.equal(eur.shown,67.5);assert.equal(eur.items[0].shown,22.5);
 const usd=(await us('/api/orders',200,order([{id:'cm',qty:1}],100))).orders[0];
 assert.equal(usd.currency,'USD');assert.equal(usd.shown,100);

 // Support chat: a guest writes, the owner answers, the guest sees an unread reply.
 await ru('/api/support',400,{body:'   '});
 assert.equal((await ru('/api/support',200,{body:'Здравствуйте!\nКогда выдадут заказ?'})).messages.length,1);
 await ru('/api/admin/support',401);
 const threads=(await owner('/api/admin/support')).threads;
 assert.equal(threads.length,1);assert.match(threads[0].label,/^Гость [a-f0-9]{6}$/);assert.equal(threads[0].unread,1);
 const guestThread=threads[0].thread;
 const opened=await owner('/api/admin/support?thread='+guestThread);
 assert.equal(opened.messages[0].body,'Здравствуйте!\nКогда выдадут заказ?');assert.equal(opened.buyer,null);
 assert.equal((await owner('/api/admin/support')).threads[0].unread,0);
 await owner('/api/admin/support',404,{thread:'guest-'+'0'.repeat(32),body:'Нет такой переписки'});
 assert.equal((await owner('/api/admin/support',200,{thread:guestThread,body:'Сегодня до вечера.'})).messages.length,2);
 assert.equal((await ru('/api/me')).unread,1);
 assert.equal((await ru('/api/support')).unread,1);
 const read=await ru('/api/support?open=1');
 assert.equal(read.unread,0);assert.deepEqual(read.messages.map(item=>item.author),['user','staff']);
 assert.equal((await ru('/api/me')).unread,0);
 assert.equal((await de('/api/support')).messages.length,0);

 // An account: the guest's orders and chat move into it, and it opens from another browser.
 await ru('/api/account/register',400,{login:'ab',password:'long-enough-1'});
 await ru('/api/account/register',400,{login:'tester_1',password:'short'});
 await ru('/api/account/register',409,{login:'Admin',password:'long-enough-1'});
 assert.equal((await ru('/api/account/register',200,{login:'Tester_1',password:'long-enough-1'})).login,'tester_1');
 await de('/api/account/register',409,{login:'tester_1',password:'another-pass-1'});
 let mine=await ru('/api/me');
 assert.deepEqual(mine.account,{login:'tester_1',name:'',contact:''});assert.equal(mine.email,'tester_1');
 assert.deepEqual(mine.orders.map(item=>item.id),[rub.id]);
 assert.equal((await ru('/api/support')).messages.length,2);
 const desk=await owner('/api/admin');
 assert.equal(desk.orders.find(item=>item.id===rub.id).customer,'tester_1');
 assert.equal(desk.orders.find(item=>item.id===rub.id).currency,'RUB');assert.equal(desk.orders.find(item=>item.id===rub.id).shown,1810);
 assert.match(desk.orders.find(item=>item.id===eur.id).customer,/^Гость /);
 const moved=(await owner('/api/admin/support')).threads[0];
 assert.equal(moved.label,'tester_1');assert.match(moved.thread,/^user-[a-f0-9]{32}$/);

 await ru('/api/account/profile',400,{name:'<b>Иван</b>',contact:''});
 assert.deepEqual(await ru('/api/account/profile',200,{name:' Иван ',contact:'@ivan_tg'}),{name:'Иван',contact:'@ivan_tg'});
 assert.equal((await ru('/api/me')).account.contact,'@ivan_tg');
 assert.equal((await owner('/api/admin')).orders.find(item=>item.id===rub.id).contact,'@ivan_tg');
 assert.equal((await owner('/api/admin/support?thread='+moved.thread)).buyer.contact,'@ivan_tg');
 await de('/api/account/profile',401,{name:'',contact:''});

 // The owner moves the order along. The buyer sees every step for the receipt.
 const work=(await owner('/api/admin/order',200,{id:rub.id,status:'working',updated:rub.updated,note:'',message:''})).orders.find(item=>item.id===rub.id);
 await owner('/api/admin/order',200,{id:rub.id,status:'issued',updated:work.updated,note:'',message:'Готово'});
 const done=(await ru('/api/me')).orders[0];
 assert.deepEqual(done.history.map(step=>step.status),['new','working','issued']);assert.equal(done.message,'Готово');assert(!('note' in done));

 const phone=browser('RU');
 await phone('/api/account/login',401,{login:'tester_1',password:'wrong-password'});
 await phone('/api/account/login',401,{login:'nobody_here',password:'long-enough-1'});
 await phone('/api/account/login',200,{login:'TESTER_1',password:'long-enough-1'});
 assert.deepEqual((await phone('/api/me')).orders.map(item=>item.id),[rub.id]);
 await ru('/api/account/password',401,{current:'wrong-password',next:'changed-pass-2'});
 await ru('/api/account/password',400,{current:'long-enough-1',next:'short'});
 await ru('/api/account/password',200,{current:'long-enough-1',next:'changed-pass-2'});
 assert.equal((await phone('/api/me')).account,null);
 assert.equal((await ru('/api/me')).account.login,'tester_1');
 await ru('/api/account/logout',200,{});
 mine=await ru('/api/me');
 assert.equal(mine.account,null);assert.equal(mine.orders.length,0);assert.equal(mine.email,'Гость');

 // A forgotten password: the owner issues a new one, old sessions end.
 const list=(await owner('/api/admin/users')).users;
 assert.equal(list.length,1);assert.equal(list[0].login,'tester_1');assert.equal(list[0].orders,1);assert.equal(list[0].contact,'@ivan_tg');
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
 assert.equal((await de('/api/orders',200,order([{id:'cp',qty:1}],20,{currency:'EUR',shown:19.8}))).orders[0].shown,19.8);
 await ru('/api/admin/fx',401);

 // Accounts, chat, settings and the markup survive a restart.
 await stop();await start();
 assert.equal((await ru('/api/me')).account.login,'tester_1');
 assert.equal((await ru('/api/support')).messages.length,2);
 assert.equal((await de('/api/me')).fx.rates.RUB,99.55);
 console.log('PASS regional currency, priced orders, support chat, accounts, profile, receipts history, password reset, markup on '+(env.DATABASE_URL?'PostgreSQL':'SQLite'));
}finally{await stop();rmSync(dir,{recursive:true,force:true})}
