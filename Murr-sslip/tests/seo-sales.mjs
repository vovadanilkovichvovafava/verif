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
import {seoDashboard} from '../app/seo-dashboard.mjs';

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
async function funnel(...expected){
 const {funnel:f,visitors}=await owner(report);
 assert.equal(f.visitors,visitors);
 assert.equal(f.newVisitors+f.returningVisitors,visitors);
 assert.ok(f.visitors>=f.signups&&f.signups>=f.funded&&f.funded>=f.paid);
 assert.deepEqual([f.newVisitors,f.returningVisitors,f.signups,f.funded,f.paid],expected);
}
try{
 assert.match((await once(server.stdout,'data')).toString(),/ready/);
 db=new DatabaseSync(join(dir,'murr.sqlite'));
 db.exec('PRAGMA busy_timeout=5000');
 await browser()(report,undefined,401);
 await owner('/login?next=seo','password='+password,303);
 await funnel(0,0,0,0,0);
 const a=await buyer('sample_one',google);
 await funnel(1,0,1,1,0);
 // A manual adjustment and a negative entry are never deposits.
 db.exec("UPDATE murr_ledger SET kind='adjust'");
 await funnel(1,0,1,0,0);
 db.exec("UPDATE murr_ledger SET kind='topup',amount_cents=-20000");
 await funnel(1,0,1,0,0);
 db.exec("UPDATE murr_ledger SET amount_cents=20000");
 await a(report,undefined,401);
 await totals(0,0,0,0,0); // A balance top-up is not a purchase.
 const cancelled=await purchase(a,'cp',true);
 await totals(1,1,1,2000,1);
 await funnel(1,0,1,1,1);
 await a('/api/cancel',{id:cancelled});
 await a('/api/cancel',{id:cancelled});
 await totals(0,0,0,0,0);

 await funnel(1,0,1,1,0);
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
 const two=await totals(1,1,2,12000,1);
 assert.equal(two.repeatOrders,1);
 assert.equal(two.returningBuyers,0);
 await funnel(1,0,1,1,1);
 const profit=async()=> (await owner(report)).sales.profit;
 const rate=db.prepare('INSERT INTO murr_seo_costs (product_id,since_day,unit_cents) VALUES (?,?,?)');
 const {today}=await owner(report);
 assert.deepEqual(two.profit,{coveredOrders:0,missingOrders:2,coveredPaidCents:0,coveredCostCents:0,
  coveredProfitCents:0,costCents:null,grossCents:null});
 rate.run('cp','2001-01-01',500);
 rate.run('cp',today,810);
 rate.run('cp','2099-12-31',1000);
 assert.deepEqual(await profit(),{coveredOrders:1,missingOrders:1,coveredPaidCents:2000,coveredCostCents:810,
  coveredProfitCents:1190,costCents:null,grossCents:null});
 const html=seoDashboard(await owner(report));
 assert.match(html,/id="funnel"/);assert.match(html,/id="profit"/);
 assert.ok(html.includes('href="/admin/seo/costs"')&&html.includes('11,90 USDT'));
 rate.run('cm',today,0);
 assert.equal((await profit()).grossCents,11190);
 // A mixed historical snapshot is uncovered if even one item has no rate.
 const snapshot=db.prepare('SELECT items FROM cabinet_orders WHERE id=?').get(paid).items;
 const update=db.prepare('UPDATE cabinet_orders SET items=? WHERE id=?');
 update.run(JSON.stringify([{id:'cp',qty:2},{id:'old',qty:1}]),paid);
 assert.equal((await profit()).grossCents,null);
 rate.run('old',today,11000);
 assert.deepEqual(await profit(),{coveredOrders:2,missingOrders:0,coveredPaidCents:12000,coveredCostCents:12620,
  coveredProfitCents:-620,costCents:12620,grossCents:-620});
 assert.ok(seoDashboard(await owner(report)).includes('−6,20'));
 update.run(JSON.stringify([{id:'cp',qty:0}]),paid);
 assert.equal((await profit()).grossCents,null);
 update.run(snapshot,paid);
 // A later deposit cannot retroactively count as a step before payment.
 const before=db.prepare("SELECT created FROM murr_ledger WHERE kind='topup'").get().created;
 const stamp=db.prepare("UPDATE murr_ledger SET created=? WHERE kind='topup'");
 stamp.run(today+'T20:59:59.999Z');
 await funnel(1,0,1,1,0);
 stamp.run(before);
 await owner('/api/admin/balance',{login:'sample_one',amount:3});
 await funnel(1,0,1,1,1);

 // Payment is today, even when both the search and the order predate this report.
 const b=await buyer('sample_two',yandex);
 ageVisit(b,29);
 await visit(b,{});
 const returned=await purchase(b);
 const past=new Date(Date.now()-10*86400000).toISOString();
 db.prepare('UPDATE cabinet_orders SET created=? WHERE id=?').run(past,returned);
 await totals(2,2,3,14000,1);
 await funnel(1,0,1,1,1);
 assert.equal((await profit()).costCents,1620);

 // A purchase before this period makes the next purchase a repeat. The
 // subsequent search must never claim a charge from before that visit.
 const c=await buyer('sample_three',{},'google');
 const old=await purchase(c);
 await totals(2,2,3,14000,1);
 ageVisit(c,10);
 db.prepare('UPDATE murr_ledger SET created=? WHERE order_id=?').run(past,old);
 await visit(c,google);
 await purchase(c);
 const repeat=await totals(3,2,4,16000,2);
 assert.equal(repeat.returningBuyers,1);assert.equal(repeat.repeatOrders,2);
 await funnel(1,1,1,1,1);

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
 const beforeAnon=(await owner(report)).funnel;
 await anon('/api/account/register',{login:'sample_anon',password:randomUUID()});
 await owner('/api/admin/balance',{login:'sample_anon',amount:40});
 await purchase(anon);
 await totals(4,3,6,20000,2);
 const afterAnon=(await owner(report)).funnel;
 for(const key of ['signups','funded','paid'])assert.equal(afterAnon[key],beforeAnon[key]+1);
 // Paid 00:01 in Minsk, the preceding day in UTC. Transaction date selects
 // the cost, even for an order that was created on a different day.
 const dayOffset=n=>new Date(Date.parse(today+'T00:00:00Z')-n*86400000).toISOString().slice(0,10);
 rate.run('cp',dayOffset(1),333);
 db.prepare("UPDATE murr_ledger SET created=? WHERE order_id=?").run(dayOffset(2)+'T21:01:00.000Z',returned);
 assert.equal((await profit()).costCents,4*810+333);
 assert.equal((await owner('/api/admin/seo?days=1&through=yesterday')).sales.profit.costCents,333);
 const sales14=(await owner('/api/admin/seo?days=14&through=yesterday')).sales;
 assert.deepEqual((await owner('/api/admin/search?days=14')).sales,sales14);
 assert.doesNotMatch(JSON.stringify(sales14),/sample_|user_id|login|referrer|order_id/);
 // A deposit on account X and an order on account Y never form a sequence.
 const opened=await buyer('sample_interrupted',google);
 const missing=await buyer('sample_without_deposit',google);
 db.exec("UPDATE murr_ledger SET kind='adjust' WHERE user_id=(SELECT id FROM murr_users WHERE login='sample_without_deposit')");
 await purchase(missing);
 await visit(opened,{...google,click:'gclid'});
 await purchase(opened);
 const interrupted=(await owner(report)).funnel;
 assert.equal(interrupted.signups,afterAnon.signups+2);
 assert.equal(interrupted.funded,afterAnon.funded+1);
 assert.equal(interrupted.paid,afterAnon.paid);
 // Same timestamp, but the only deposit was posted after the only charge.
 await owner('/api/admin/balance',{login:'sample_without_deposit',amount:3});
 db.exec("UPDATE murr_ledger SET created=(SELECT created FROM murr_ledger t WHERE t.user_id=murr_ledger.user_id AND kind='order') WHERE kind='topup' AND user_id=(SELECT id FROM murr_users WHERE login='sample_without_deposit')");
 assert.equal((await owner(report)).funnel.paid,afterAnon.paid);
 await purchase(missing);
 assert.equal((await owner(report)).funnel.paid,afterAnon.paid+1);
 console.log('PASS SEO sales, funnel chronology, account linkage, attribution, repeat orders, refunds, historical costs, coverage and local payment dates');
}finally{
 db?.close();
 if(server.exitCode===null){server.kill('SIGTERM');await once(server,'exit')}
 rmSync(dir,{recursive:true,force:true});
}
