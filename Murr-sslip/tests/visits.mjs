// The owner's «Посещения» page: sessions, sources, devices, steps, and what is never recorded.
// SQLite by default. TEST_DATABASE_URL runs the same checks against an empty PostgreSQL database.
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {runInNewContext} from 'node:vm';
import {deviceOf,sourceOf} from '../app/visits.mjs';

const agents={
 iphone:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
 android:'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
 windows:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
 mac:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15'
};
const kind=(ua,extra)=>{const d=deviceOf(ua,extra);return [d.device,d.os,d.browser,d.model]};
assert.deepEqual(kind(agents.iphone),['Телефон','iOS','Safari','']);
assert.deepEqual(kind(agents.android),['Телефон','Android','Chrome','']);
assert.deepEqual(kind(agents.android,{model:'Pixel 9'}),['Телефон','Android','Chrome','Pixel 9']);
assert.deepEqual(kind(agents.windows),['Компьютер','Windows','Edge','']);
assert.deepEqual(kind(agents.mac),['Компьютер','macOS','Safari','']);
assert.deepEqual(kind(agents.mac,{touch:5}),['Планшет','iPadOS','Safari','']);
assert.deepEqual(kind('Mozilla/5.0 (Linux; Android 14; SM-X710 Build/UP1A) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'),['Планшет','Android','Chrome','SM-X710']);
assert.deepEqual(kind('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 YaBrowser/25.12 Safari/537.36').slice(1,3),['Windows','Яндекс Браузер']);
const from=(input,site='murr.ac')=>sourceOf({site,...input}).source;
assert.equal(from({referrer:'https://t.me/'}),'Telegram');
for(const [input,name] of [[{referrer:'https://www.google.com/'},'Google, поиск'],[{referrer:'https://www.google.co.uk/'},'Google, поиск'],[{referrer:'android-app://com.google.android.googlequicksearchbox/'},'Google, поиск'],
 [{referrer:'https://mail.google.com/'},'Почта Gmail'],[{referrer:'https://yandex.ru/search?text=x'},'Яндекс, поиск'],[{referrer:'https://ya.ru/'},'Яндекс, поиск'],[{click:'ysclid'},'Яндекс, поиск'],[{click:'yclid',referrer:'https://yandex.ru/'},'Яндекс Директ'],
 [{click:'ysclid',referrer:'https://t.me/'},'Telegram'],[{click:'ysclid',browser:'Telegram'},'Telegram'],[{referrer:'https://l.instagram.com/',click:'fbclid'},'Instagram'],[{source:'ig'},'Instagram'],[{source:'ig_web_copy_link'},'Instagram'],
 [{browser:'Instagram',click:'fbclid'},'Instagram'],[{referrer:'https://l.threads.com/',click:'fbclid'},'Threads'],[{referrer:'android-app://com.instagram.barcelona/'},'Threads'],[{referrer:'android-app://com.instagram.android/'},'Instagram'],
 [{source:'Threads'},'Threads'],[{browser:'Threads'},'Threads'],[{click:'fbclid'},'Instagram, Threads или Facebook'],[{click:'gbraid'},'Google, реклама']])assert.equal(from(input),name,JSON.stringify(input));
assert.equal(deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22C152 Barcelona 361.0.0.30.109 (iPhone14,5; iOS 18_2)').browser,'Threads');
assert.equal(from({referrer:'https://evil-google.example/'}),'evil-google.example');
assert.equal(from({referrer:'https://murr.ac/terms'}),'Прямой заход');
assert.equal(from({referrer:'https://t.me/',source:'blogger_anna'}),'blogger_anna');
assert.equal(from({referrer:'https://www.google.com/',click:'gclid'}),'Google, реклама');
assert.equal(from({browser:'Instagram'}),'Instagram');
assert.equal(from({click:'constructor'}),'Прямой заход');

const dir=mkdtempSync(tmpdir()+'/murr-visits-'),origin='http://127.0.0.1:14788',password=randomUUID();
const env={...process.env,PUBLIC_ORIGIN:origin,PORT:'14788',DATA_DIR:dir,MURR_PASSWORD:password,MURR_STOREFRONT:'public',MURR_FX_FIXED:'EUR=0.9,RUB=90'};
delete env.DATABASE_URL;delete env.TELEGRAM_BOT_TOKEN;delete env.OPENROUTER_API_KEY;
if(process.env.TEST_DATABASE_URL)env.DATABASE_URL=process.env.TEST_DATABASE_URL;
let server,seat=10;
const start=async()=>{server=spawn(process.execPath,['container.mjs'],{env,stdio:['ignore','pipe','inherit']});assert.match((await once(server.stdout,'data')).toString(),/ready/)};
const stop=async()=>{if(server&&server.exitCode===null){server.kill('SIGTERM');await once(server,'exit')}};
function browser(ua=agents.windows,extra={}){
 const jar=new Map(),address='192.0.2.'+(seat++);
 const call=async(path,code=200,body,type='application/json')=>{
  const post=body!==undefined;
  const res=await fetch(origin+path,{method:post?'POST':'GET',redirect:'manual',body:post?(type==='application/json'?JSON.stringify(body):body):undefined,
   headers:{cookie:[...jar].map(([k,v])=>k+'='+v).join('; '),'cf-connecting-ip':address,'user-agent':ua,...extra,...(post?{origin,'content-type':type}:{})}});
  for(const line of res.headers.getSetCookie()){const [pair]=line.split(';'),at=pair.indexOf('=');if(pair.slice(at+1))jar.set(pair.slice(0,at),pair.slice(at+1));else jar.delete(pair.slice(0,at))}
  const said=await res.text();assert.equal(res.status,code,path+' '+res.status+' '+said.slice(0,160));
  try{return JSON.parse(said)}catch{return said}
 };
 call.address=address;return call;
}
// Direct access to the stored rows, to move time and to see everything that was written.
async function sql(text){
 if(env.DATABASE_URL){const {default:pg}=await import('pg');const client=new pg.Client(env.DATABASE_URL);await client.connect();try{return (await client.query(text)).rows}finally{await client.end()}}
 const {DatabaseSync}=await import('node:sqlite');const db=new DatabaseSync(join(dir,'murr.sqlite'));
 try{db.exec('PRAGMA busy_timeout=5000');const query=db.prepare(text);if(query.columns().length)return query.all();query.run();return []}finally{db.close()}
}
try{
 await start();
 const owner=browser();
 await owner('/login?next=admin',303,'password='+encodeURIComponent(password),'application/x-www-form-urlencoded');
 const look=(search='')=>owner('/api/admin/visits'+search);
 const empty=await look();
 assert.deepEqual([empty.sessions,empty.visitors,empty.average,empty.list.length,empty.line.length],[0,0,0,0,7]);

 // A phone from Telegram, with a label, a product and a cart.
 const phone=browser(agents.iphone,{'cf-ipcountry':'RU','cf-ipcity':Buffer.from('Казань','utf8').toString('latin1')});
 await phone('/');
 assert.deepEqual(await phone('/api/visit',200,{kind:'product',detail:'cp'}),{again:true},'a step without a session asks for an introduction');
 await phone('/api/visit',200,{kind:'open',referrer:'https://t.me/channel?secret=1',campaign:'winter',zone:'Europe/Moscow',language:'ru-RU',screen:'390×844',touch:5});
 assert.deepEqual(await phone('/api/visit',200,{kind:'product',detail:'cp'}),{again:false});
 await phone('/api/visit',200,{kind:'cart',detail:'cp'});
 await phone('/api/visit',200,{kind:'checkout'});
 // Only the server may say that an order was made.
 for(const forged of ['order','signup','message','nonsense',7,null])await phone('/api/visit',200,{kind:forged,detail:'x'});
 await phone('/api/account/register',200,{login:'visitor_one',password:'long enough password'});
 await owner('/api/admin/balance',200,{login:'visitor_one',amount:50});
 const bill={requestId:randomUUID(),items:[{id:'cp',qty:1}],method:'sbp',total:20};
 const placed=await phone('/api/orders',200,bill);
 await phone('/api/orders',200,bill);
 await phone('/api/messages',200,{body:'Секретный текст сообщения'});
 await phone('/api/visit',200,{kind:'ping'});

 // A computer without a source, a crawler, a visitor without cookies, and the owner.
 const desk=browser(agents.windows,{'cf-ipcountry':'DE'});
 await desk('/');await desk('/api/visit',200,{kind:'open',referrer:'',screen:'<b>'});
 // A link with a label names the source of a session that began without one, and only then.
 const late=browser(agents.mac);await late('/');await late('/api/visit',200,{kind:'open'});
 for(const source of ['tg','google'])await late('/api/visit',200,{kind:'open',source});
 const named=(await look()).list.find(v=>v.os==='macOS');assert.equal(named.source,'Telegram');
 await sql("DELETE FROM murr_visits WHERE id='"+named.id+"'");await sql("DELETE FROM murr_visit_events WHERE visit='"+named.id+"'");
 await late('/api/visit',200,{kind:'open',landing:'/',source:'x',campaign:'secret_never-retain'});
 const safe=(await look()).list.find(v=>v.os==='macOS');
 assert.equal(safe.source,'X (Twitter)');assert.equal(safe.campaign,'');
 assert.equal((await look()).tracked.rows[0].landing,'/');
 await sql("DELETE FROM murr_visit_events WHERE visit='"+safe.id+"'");await sql("DELETE FROM murr_visits WHERE id='"+safe.id+"'");
 const crawler=browser('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)');
 await crawler('/');await crawler('/api/visit',200,{kind:'open'});
 await browser()('/api/visit',200,{kind:'open'});
 await owner('/api/visit',200,{kind:'open'});

 const all=await look();
 assert.deepEqual([all.sessions,all.visitors,all.fresh,all.live],[2,2,2,2]);
 assert.equal(all.line.reduce((sum,slot)=>sum+slot.sessions,0),2);
 assert.deepEqual(Object.fromEntries(all.steps.map(s=>[s.kind,s.n])),{product:1,cart:1,checkout:1,auth:0,signup:1,order:1});
 assert.deepEqual(all.products.map(p=>[p.id,p.name,p.n]),[['cp','Claude Pro',1]]);
 assert.deepEqual(all.groups.source.map(g=>g.name).sort(),['Telegram','Прямой заход']);
 assert.deepEqual(all.groups.country.map(g=>g.name).sort(),['DE','RU']);
 assert.deepEqual(all.groups.device.map(g=>g.name).sort(),['Компьютер','Телефон']);
 const row=all.list.find(v=>v.login==='visitor_one');
 assert.deepEqual([row.source,row.referrer,row.campaign,row.country,row.city,row.os,row.browser,row.zone,row.screen,row.live],['Telegram','t.me','winter','RU','Казань','iOS','Safari','Europe/Moscow','390×844',true]);
 assert.equal(all.list.find(v=>!v.login).screen,'');
 assert.equal((await look('?days=1')).line.length,24);
 assert.equal((await look('?days=1')).sessions,2);
 assert.equal((await look('?days=30')).line.length,30);
 assert.equal((await look('?days=999')).days,7);

 // Filters narrow the list, not the totals.
 for(const [search,count] of [['source=Telegram',1],['country=DE',1],['country=DE&source=Telegram',0],['step=order',1],['product=cp',1],['product=cm',0],["source=%27%20OR%201%3D1%20--",0]]){
  const part=await look('?'+search);assert.deepEqual([part.found,part.list.length,part.sessions],[count,count,2],search);
 }
 const story=await look('?id='+row.id);
 assert.deepEqual(story.steps.map(s=>s.kind),['open','product','cart','checkout','signup','order','message'],'one purchase is recorded once');
 assert.equal(story.steps.find(s=>s.kind==='order').detail,placed.orders[0].id);
 assert.equal(story.steps[1].name,'Claude Pro');
 await owner('/api/admin/visits?id='+'0'.repeat(24),404);await owner('/api/admin/visits?id=1',404);
 await phone('/api/admin/visits',401);

 // The client keeps the source of the first visit, and orders are counted for it.
 const client=async login=>(await owner('/api/admin/users')).users.find(u=>u.login===login);
 assert.deepEqual([(await client('visitor_one')).source,(await client('visitor_one')).campaign],['Telegram','winter']);
 const billed=(await owner('/api/admin')).orders.find(o=>o.id===placed.orders[0].id);assert.deepEqual([billed.source,billed.campaign],['Telegram','winter']);
 assert.ok(!('source' in placed.orders[0]),'the buyer is not shown the source');
 const table=async()=>(await look()).origins;
 assert.deepEqual(await table(),[{name:'Telegram',sessions:1,clients:1,orders:1,paid:20},{name:'Прямой заход',sessions:1,clients:0,orders:0,paid:0}]);
 // An iPhone opens multiple links in Telegram in the same visit. Use the actual guide script.
 const guide='/guides/claude-excel-ads';
 const reader=await phone('/reading.js');
 assert.match(await phone(guide+'?utm_source=x'),/src="\/reading.js"/);
 const openLink=async search=>{
  let pending;
  runInNewContext(reader,{URL,URLSearchParams,document:{referrer:'https://t.me/never-retain'},location:{pathname:guide,search},
   navigator:{language:'ru',maxTouchPoints:5},fetch:(path,o)=>pending=phone(path,200,JSON.parse(o.body))});
  assert(pending);await pending;
 };
 assert.deepEqual((await look()).tracked.rows,[]);
 await openLink('?utm_source=x&utm_medium=organic_social&utm_campaign=murr_20261226_evening&token=never-retain');
 await openLink('?utm_source=x&utm_campaign=murr_20261226_evening');
 await openLink('?utm_source=telegram&utm_campaign=тест-1');
 await openLink('?utm_source=x&utm_campaign=person@example.org');
 await openLink('?utm_source=x&utm_campaign=token_never-retain');
 await openLink('?utm_source=x&utm_campaign=%3Cimg%20src%3Dnever-retain%3E');
 await openLink('?utm_source=x&utm_source=telegram');
 await openLink('');
 await phone('/api/visit',200,{kind:'open',source:'x',landing:'/admin?never-retain',detail:'never-retain'});
 await crawler('/api/visit',200,{kind:'open',source:'x',landing:guide});
 await owner('/api/visit',200,{kind:'open',source:'x',landing:guide});
 const clicks=await look('?days=1');
 assert.deepEqual([clicks.sessions,clicks.tracked.total,clicks.tracked.rows.length],[2,6,3]);
 const x=clicks.tracked.rows.find(r=>r.campaign==='murr_20261226_evening');
 assert.deepEqual([x.source,x.landing,x.opens,x.sessions],['X (Twitter)',guide,2,1]);
 const subset=await look('?link='+encodeURIComponent(x.key)+'&country=RU');
 assert.deepEqual([subset.found,subset.list[0].id,subset.tracked.total],[1,row.id,6]);
 assert.equal((await look('?link='+encodeURIComponent(x.key)+'&country=DE')).found,0);
 assert.equal((await look('?link=invalid')).found,0);
 const detail=await look('?id='+row.id),opens=detail.steps.filter(s=>s.link);
 assert.deepEqual(opens.map(s=>s.link.source),['X (Twitter)','X (Twitter)','Telegram','X (Twitter)','X (Twitter)','X (Twitter)']);
 assert.equal(opens[2].link.campaign,'тест-1');
 assert.equal(opens[1].at,x.latest);
 assert.equal(detail.steps[0].link,null);
 assert.doesNotMatch(JSON.stringify([clicks.tracked,detail.steps]),/never-retain|person@|<img/);
 assert.deepEqual([detail.source,detail.campaign,clicks.origins[0].paid],['Telegram','winter',20]);
 assert.deepEqual([(await client('visitor_one')).source,(await client('visitor_one')).campaign],['Telegram','winter']);
 for(let n=0;n<6;n++)await openLink('?utm_source=x&utm_campaign=variant_'+n);
 const page1=(await look()).tracked,page2=(await look('?linkPage=2')).tracked;
 assert.deepEqual([page1.total,page1.pages,page2.total,page2.page,page2.rows.length],[12,2,12,2,1]);
 assert.equal(new Set([...page1.rows,...page2.rows].map(r=>r.key)).size,9);
 const script=await owner('/admin.js');new Function(script);
 assert.match(script,/Открытия трек-ссылок/);
 // A direct visit first, a search later: the search is what is known about the client. An account without any visit has no source.
 const seeker=browser(agents.mac);await seeker('/');await seeker('/api/visit',200,{kind:'open'});
 await sql("UPDATE murr_visits SET last=last-3600000,started=started-3600000 WHERE os='macOS'");
 await seeker('/api/visit',200,{kind:'open',referrer:'https://www.google.com/'});
 await sql("UPDATE murr_visits SET last=last-3600000,started=started-1800000 WHERE os='macOS'");
 await seeker('/api/visit',200,{kind:'open',referrer:'https://l.instagram.com/'});
 await seeker('/api/account/register',200,{login:'visitor_two',password:'long enough password'});
 assert.equal((await client('visitor_two')).source,'Google, поиск');
 const blind=browser();await blind('/');await blind('/api/account/register',200,{login:'visitor_three',password:'long enough password'});
 assert.equal((await client('visitor_three')).source,'');
 // The answer in the registration form counts only where the site knows nothing better.
 const told=async(login,heard,visit)=>{const c=browser();await c('/');if(visit)await c('/api/visit',200,{kind:'open',...visit});await c('/api/account/register',200,{login,password:'long enough password',heard});const u=await client(login);return [u.source,u.heard]};
 assert.deepEqual(await told('told_one','friend'),['','Рекомендация']);
 assert.deepEqual(await told('told_two','threads',{}),['Прямой заход','Threads']);
 assert.deepEqual(await told('told_three','google',{source:'tiktok'}),['TikTok','Google, поиск']);
 assert.deepEqual(await told('told_four','constructor'),['','']);
 assert.deepEqual(await told('told_five',{a:1}),['','']);
 assert.deepEqual(await told('told_six','other',{}),['Прямой заход','Другое']);
 const heard=Object.fromEntries((await table()).map(r=>[r.name,r.clients]));
 assert.deepEqual([heard['Рекомендация'],heard.Threads,heard.TikTok,heard['Google, поиск'],heard['Прямой заход'],heard['Другое'],heard['']],[1,1,1,1,1,undefined,3]);
 await sql("DELETE FROM murr_users WHERE login LIKE 'told_%'");
 for(const id of (await look()).list.filter(v=>!v.login&&v.os==='Windows'&&v.country==='').map(v=>v.id)){await sql("DELETE FROM murr_visit_events WHERE visit='"+id+"'");await sql("DELETE FROM murr_visits WHERE id='"+id+"'")}

 // A cancelled order brings no money.
 await owner('/api/admin/balance',200,{login:'visitor_two',amount:20});
 const undone=await seeker('/api/orders',200,{...bill,requestId:randomUUID()});
 assert.equal((await table()).find(r=>r.name==='Google, поиск').paid,20);
 await seeker('/api/cancel',200,{id:undone.orders[0].id});
 assert.deepEqual((await table()).find(r=>r.name==='Google, поиск'),{name:'Google, поиск',sessions:1,clients:1,orders:0,paid:0});
 assert.deepEqual((await table()).find(r=>r.name===''),{name:'',sessions:0,clients:1,orders:0,paid:0});
 await sql("DELETE FROM murr_visit_events WHERE visit IN (SELECT id FROM murr_visits WHERE os='macOS')");await sql("DELETE FROM murr_visits WHERE os='macOS'");

 // Neither the address, nor the full link, nor what was typed is stored.
 const stored=JSON.stringify([await sql('SELECT * FROM murr_visits'),await sql('SELECT * FROM murr_visit_events')]);
 for(const secret of [phone.address,desk.address,'secret=1','Секретный','long enough','Mozilla'])assert.ok(!stored.includes(secret),secret);

 // Time counts between close signals only. Half an hour of silence ends the session.
 const at=Date.now();
 await sql('UPDATE murr_visits SET active=0,last='+(at-20000));
 await phone('/api/visit',200,{kind:'ping'});
 const close=(await look()).list.find(v=>v.login).active;assert.ok(close>=20000&&close<30000,'active '+close);
 await sql('UPDATE murr_visits SET last='+(Date.now()-600000));
 assert.deepEqual(await phone('/api/visit',200,{kind:'ping'}),{again:false});
 assert.equal((await look()).list.find(v=>v.login).active,close,'a pause is not time on the site');
 await sql('UPDATE murr_visits SET last='+(Date.now()-31*60000));
 assert.equal((await look()).live,0);
 assert.deepEqual(await phone('/api/visit',200,{kind:'ping'}),{again:true});
 await Promise.all([1,2,3].map(()=>phone('/api/visit',200,{kind:'open',source:'tg'})));
 const later=await look();
 assert.deepEqual([later.sessions,later.visitors,later.fresh],[3,2,2],'tabs opened together are one session');
 const second=await look('?id='+later.list[0].id);
 assert.deepEqual([second.fresh,second.login,second.others.length,second.others[0].id],[false,'visitor_one',1,row.id]);

 // Requests that do not come from the site, and bodies that are not JSON.
 await phone('/api/visit',405);
 await phone('/api/visit',415,'kind=open','text/plain');
 await phone('/api/visit',413,{kind:'open',referrer:'x'.repeat(5000)});
 const foreign=await fetch(origin+'/api/visit',{method:'POST',headers:{origin:'https://other.test','content-type':'application/json'},body:'{"kind":"open"}'});
 assert.equal(foreign.status,403);

 // The quality switch is reversible, excludes only narrow patterns, and keeps paid accounts.
 assert.match(script,/Качество трафика/);
 assert.match(script,/vquality/);
 const initial=await look();
 const openAndroid=async(country,extra={})=>{
   const user=browser(agents.android,{'cf-ipcountry':country});
   await user('/');
   await user('/api/visit',200,{kind:'open',landing:'/',model:'Nexus 5X',...extra});
   return user;
 };
 const anomaly=await openAndroid('US');
 const qa=await openAndroid('US',{source:'x',campaign:'qa_murr_test'});
 await qa('/api/visit',200,{kind:'product',detail:'cm'});
 await qa('/api/visit',200,{kind:'cart',detail:'cm'});
 await openAndroid('BY');
 await openAndroid('US',{referrer:'https://www.google.com/'});
 await openAndroid('US',{source:'x',campaign:'qaxmurr_test'});
 await phone('/api/visit',200,{kind:'open',source:'x',landing:'/',campaign:'qa_murr_phone'});
 const raw=await look('?quality=all');
 assert.deepEqual(raw.quality,{mode:'all',total:initial.sessions+5,tests:1,suspicious:1});
 assert.equal(raw.list.find(v=>v.quality==='test').campaign,'qa_murr_test');
 assert.equal(raw.list.filter(v=>v.quality==='suspect').length,1);
 const filtered=await look('?quality=clean');
 assert.equal(filtered.quality.mode,'clean');
 assert.equal(filtered.sessions,raw.sessions-2);
 assert.equal(filtered.visitors,raw.visitors-2);
 assert.equal(filtered.live,raw.live-2);
 assert.equal(filtered.found,filtered.sessions);
 assert.equal(filtered.list.length,filtered.sessions);
 assert.equal(filtered.line.reduce((n,r)=>n+r.sessions,0),filtered.sessions);
 assert.equal(filtered.steps.find(s=>s.kind==='cart').n,raw.steps.find(s=>s.kind==='cart').n-1);
 assert.ok(!filtered.products.some(p=>p.id==='cm'));
 assert.equal(filtered.origins.find(o=>o.name==='Telegram').paid,20);
 assert.equal(filtered.origins.find(o=>o.name==='X (Twitter)').sessions,1);
 assert.equal(filtered.groups.country.find(r=>r.name==='US').n,2);
 assert.equal(filtered.tracked.total,raw.tracked.total-2);
 assert.ok(filtered.tracked.rows.some(r=>r.campaign==='qaxmurr_test'));
 const tagged=raw.tracked.rows.find(r=>r.campaign==='qa_murr_phone');
 assert.equal((await look('?quality=clean&link='+encodeURIComponent(tagged.key))).found,0);
 assert.equal((await look('?quality=clean&product=cm')).found,0);
 assert.equal((await look('?quality=other')).sessions,raw.sessions);
 await anomaly('/api/visit',200,{kind:'product',detail:'cp'});
 assert.equal((await look('?quality=clean')).sessions,filtered.sessions+1);
 // A campaign label must never make an actual order disappear.
 await sql("UPDATE murr_visits SET campaign='qa_murr_sale' WHERE id='"+row.id+"'");
 const revenue=await look('?quality=clean&step=order');
 assert.equal(revenue.found,1);
 assert.equal(revenue.origins.find(o=>o.name==='Telegram').paid,20);
 assert.equal(revenue.steps.find(s=>s.kind==='order').n,1);
 await sql("DELETE FROM murr_visit_events WHERE visit IN (SELECT id FROM murr_visits WHERE model='Nexus 5X')");
 await sql("DELETE FROM murr_visits WHERE model='Nexus 5X'");

 // Old visits disappear on the next start, newer ones stay.
 await stop();
 await sql("UPDATE murr_visits SET day='2020-01-01' WHERE id='"+row.id+"'");
 await start();
 assert.equal((await sql("SELECT * FROM murr_visits WHERE id='"+row.id+"'")).length,0);
 assert.equal((await sql("SELECT * FROM murr_visit_events WHERE visit='"+row.id+"'")).length,0);
 assert.equal((await sql('SELECT * FROM murr_visits')).length,2);
 assert.equal((await sql("SELECT source FROM murr_users WHERE login='visitor_one'"))[0].source,'Telegram','the client keeps the source when the visit is gone');
 console.log('PASS visits');
}finally{await stop();rmSync(dir,{recursive:true,force:true})}
