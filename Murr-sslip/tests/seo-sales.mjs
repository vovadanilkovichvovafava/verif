// HTTP + disposable SQLite. Only the test clock and explicitly inconsistent
// historical records are simulated. All charges, refunds and visits use the app.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';

const port='16437',origin='http://127.0.0.1:'+port,password=randomUUID();
const dir=mkdtempSync(join(tmpdir(),'murr-seo-sales-'));
const server=spawn(process.execPath,['container.mjs'],{env:{PATH:process.env.PATH,PORT:port,DATA_DIR:dir,
 PUBLIC_ORIGIN:origin,MURR_PASSWORD:password,MURR_STOREFRONT:'public',MURR_TIMEZONE:'Europe/Minsk',
 MURR_FX_FIXED:'EUR=0.9,RUB=90'},stdio:['ignore','pipe','inherit']});
let db,seat=10;
function browser(){
 const jar=new Map(),ip='192.0.2.'+seat++;
 return async(path,body,status=200)=>{
  const post=body!==undefined,form=typeof body==='string';
  const res=await fetch(origin+path,{method:post?'POST':'GET',redirect:'manual',
   headers:{cookie:[...jar].map(([key,value])=>key+'='+value).join('; '),'cf-connecting-ip':ip,
    'user-agent':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15',
    ...(post?{origin,'content-type':form?'application/x-www-form-urlencoded':'application/json'}:{})},
   body:post?(form?body:JSON.stringify(body)):undefined});
  for(const entry of res.headers.getSetCookie()){
   const pair=entry.split(';')[0],at=pair.indexOf('=');
   jar.set(pair.slice(0,at),pair.slice(at+1));
  }
  const text=await res.text();
  assert.equal(res.status,status,path+' '+text.slice(0,120));
  if(res.headers.get('content-type')?.includes('application/json'))return JSON.parse(text);
 };
}
const owner=browser(),report='/api/admin/seo?days=7';
const google={referrer:'https://www.google.com/',landing:'/guides/claude-csv-duplicates'};
const yandex={referrer:'https://ya.ru/',landing:'/guides'};
const visit=(client,source)=>client('/api/visit',{kind:'open',landing:'/',...source});
async function buyer(login,source,heard=''){
 const client=browser();
 await client(source.landing||'/');
 await visit(client,source);
 client.credentials={login,password:randomUUID()};
 await client('/api/account/register',{...client.credentials,heard});
 await owner('/api/admin/balance',{login,amount:200});
 return client;
}
async function purchase(client,id='cp',retry=false){
 const bill={requestId:randomUUID(),method:'sbp',items:[{id,qty:1}],total:id==='cp'?20:100};
 const result=await client('/api/orders',bill);
 const order=result.orders[0];
 assert.equal(order.paid,bill.total);
 if(retry)assert.equal((await client('/api/orders',bill)).balance,result.balance);
 assert.equal(db.prepare("SELECT amount_cents FROM murr_ledger WHERE kind='order' AND order_id=?").get(order.id).amount_cents,-100*bill.total);
 return order.id;
}
// Move the first visit before opening a new session with the same cookies.
function ageVisit(client,days){
 const ms=days*86400000;
 const row=db.prepare('SELECT id FROM murr_visits WHERE user_id=(SELECT id FROM murr_users WHERE login=?)').get(client.credentials.login);
 assert.ok(row,client.credentials.login);
 db.prepare("UPDATE murr_visits SET day=date((started-?)/1000,'unixepoch','+3 hours'),started=started-?,last=last-? WHERE id=?").run(ms,ms,ms,row.id);
 db.prepare('UPDATE murr_visit_events SET at=at-? WHERE visit=?').run(ms,row.id);
}
async function totals(buyers,firstBuyers,orders,paidCents,sameSessionBuyers){
 const {sales}=await owner(report);
 assert.ok(sales,'missing sales in '+report);
 assert.deepEqual([sales.buyers,sales.firstBuyers,sales.orders,sales.paidCents,sales.sameSessionBuyers],
  [buyers,firstBuyers,orders,paidCents,sameSessionBuyers]);
 return sales;
}
try{
 assert.match((await once(server.stdout,'data')).toString(),/ready/);
 db=new DatabaseSync(join(dir,'murr.sqlite'));
 db.exec('PRAGMA busy_timeout=5000');
 await browser()(report,undefined,401);
 await owner('/login?next=seo','password='+password,303);
 const a=await buyer('sample_one',google);
 await a(report,undefined,401);
 await totals(0,0,0,0,0); // A balance top-up is not a purchase.
 const cancelled=await purchase(a,'cp',true);
 await totals(1,1,1,2000,1);
 await a('/api/cancel',{id:cancelled});
 await a('/api/cancel',{id:cancelled});
 await totals(0,0,0,0,0);

 // A refund remains an exclusion even when an old order still says "new".
 db.prepare("UPDATE cabinet_orders SET status='demo',progress='new' WHERE id=?").run(cancelled);
 await totals(0,0,0,0,0);
 db.prepare("UPDATE cabinet_orders SET status='cancelled',progress='cancelled' WHERE id=?").run(cancelled);
 const paid=await purchase(a,'cp',true);
 db.prepare("UPDATE murr_ledger SET kind='adjust' WHERE order_id=?").run(paid);
 await totals(0,0,0,0,0);
 db.prepare("UPDATE murr_ledger SET kind='order' WHERE order_id=?").run(paid);
 db.prepare('UPDATE cabinet_orders SET paid_cents=0 WHERE id=?').run(paid);
 await totals(0,0,0,0,0);
 db.prepare('UPDATE cabinet_orders SET paid_cents=2000 WHERE id=?').run(paid);
 await purchase(a,'cm');
 await totals(1,1,2,12000,1);

 // Payment is today, even when both the search and the order predate this report.
 const b=await buyer('sample_two',yandex);
 ageVisit(b,29);
 await visit(b,{});
 const returned=await purchase(b);
 const past=new Date(Date.now()-10*86400000).toISOString();
 db.prepare('UPDATE cabinet_orders SET created=? WHERE id=?').run(past,returned);
 await totals(2,2,3,14000,1);

 // A purchase before this period makes the next purchase a repeat. The
 // subsequent search must never claim a charge from before that visit.
 const c=await buyer('sample_three',{},'google');
 const old=await purchase(c);
 await totals(2,2,3,14000,1);
 ageVisit(c,10);
 db.prepare('UPDATE murr_ledger SET created=? WHERE order_id=?').run(past,old);
 await visit(c,google);
 await purchase(c);
 await totals(3,2,4,16000,2);

 for(const [login,days,source] of [
  ['sample_expired',31,{}],['sample_ad',1,{...google,click:'gclid'}],['sample_social',1,{referrer:'https://t.me/'}]
 ]){
  const user=await buyer(login,google);
  ageVisit(user,days);
  await visit(user,source);
  await purchase(user);
 }
 await totals(3,2,4,16000,2);

 // Same account on another device. Its next order belongs to Yandex, while
 // earlier ones stay with Google. A later ad interrupts only future purchases.
 const other=browser();
 await other(yandex.landing);
 await visit(other,yandex);
 await other('/api/account/login',a.credentials);
 await purchase(other);
 await totals(3,2,5,18000,2);
 await visit(other,{...yandex,click:'yclid'});
 await purchase(other);
 const sales=await totals(3,2,5,18000,2);
 const groups=rows=>rows.map(r=>[r.name,r.buyers,r.orders,r.paidCents]).sort();
 assert.deepEqual(groups(sales.engines),[['Google',2,3,14000],['Яндекс',2,2,4000]].sort());
 assert.deepEqual(groups(sales.pages),[[google.landing,2,3,14000],[yandex.landing,2,2,4000]].sort());
 assert.doesNotMatch(JSON.stringify(sales),/sample_|user_id|login|referrer|order_id/);
 // Changing the source of a direct return after payment cannot erase its earlier sale.
 await visit(b,{referrer:'https://t.me/'});
 await purchase(b);
 await totals(3,2,5,18000,2);
 const anon=browser();
 await anon(google.landing);
 await visit(anon,google);
 db.exec("UPDATE murr_visits SET started=started-3600000,last=last-3600000 WHERE user_id=''");
 await visit(anon,{});
 await anon('/api/account/register',{login:'sample_anon',password:randomUUID()});
 await owner('/api/admin/balance',{login:'sample_anon',amount:40});
 await purchase(anon);
 await totals(4,3,6,20000,2);
 const sales14=(await owner('/api/admin/seo?days=14&through=yesterday')).sales;
 assert.deepEqual((await owner('/api/admin/search?days=14')).sales,sales14);
 assert.doesNotMatch(JSON.stringify(sales14),/sample_|user_id|login|referrer|order_id/);
 console.log('PASS SEO sales: admin access, charges, refunds, deduplication, first and repeat buyers, payment dates, last non-direct attribution and groups');
}finally{
 db?.close();
 if(server.exitCode===null){server.kill('SIGTERM');await once(server,'exit')}
 rmSync(dir,{recursive:true,force:true});
}
