// Isolated HTTP smoke test, including the code actually sent to readers.
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {runInNewContext} from 'node:vm';
import {entrySignal,organicEngine,sourceOf} from '../app/visits.mjs';
import {seoDashboard} from '../app/seo-dashboard.mjs';

import {createSeoTools} from '../app/seo-tools.mjs';

const ctr=createSeoTools({search:{read:async days=>({days,providers:[
 {id:'google',connected:true,rows:[
  {query:'<low>',impressions:100,clicks:2,position:9},
  {query:'Too few',impressions:99,clicks:1,position:4},
  {query:'Too high',impressions:120,clicks:3,position:3}]},
 {id:'yandex',connected:true,rows:[{query:'More views',impressions:600,clicks:0,position:12}]}
]})}});
const filtered=await ctr.page('ctr');
assert.match(filtered,/&lt;low&gt;/);
assert.ok(filtered.indexOf('More views')<filtered.indexOf('&lt;low&gt;'));
assert.doesNotMatch(filtered,/Too few|Too high|<low>/);
assert.doesNotMatch(await ctr.page('ctr',new URLSearchParams('source=yandex')),/&lt;low&gt;/);
assert.match(await ctr.page('ctr',new URLSearchParams('min=20&max=3&source=google')),/Too few/);

const google='https://www.google.com/search?q=privateSearchString';
const yandex='https://ya.ru/search?text=privateSearchString';
const article='/guides/claude-csv-duplicates';
const signal=(referrer,search='',again=false)=>runInNewContext('('+entrySignal.toString()+')(again)',{
  URL,URLSearchParams,document:{referrer},location:{pathname:article,search},again});
for(const [ref,want] of [[google,'Google'],[yandex,'Яндекс'],['https://www.google.co.uk/','Google'],
 ['https://www.bing.com','Bing'],['https://duckduckgo.com','DuckDuckGo'],['https://search.brave.com','Brave'],
 ['android-app://com.google.android.googlequicksearchbox/','Google'],['https://mail.google.com',''],
 ['https://www.google.com.evil.example',''],['https://t.me',''],['https://murr.ac',''],['','']])
 assert.equal(organicEngine(signal(ref),'murr.ac'),want,ref);
for(const query of ['?utm_medium=cpc','?utm_medium=paid_social','?utm_source=telegram&utm_medium=organic','?utm_campaign=promo',
 '?utm_medium=organic&UTM_MEDIUM=paid','?GCLID=secret','?msclkid=x','?yclid=x','?srsltid=1&gclid=2','?gad_source=1','?fbclid=x','?wbraid=x','?gbraid=x'])
 assert.equal(organicEngine(signal(google,query)), '',query);
assert.equal(organicEngine(signal(google,'?utm_source=google&utm_medium=organic')),'Google');
assert.equal(organicEngine(signal('','?utm_source=google&utm_medium=organic')),'');
const fromX=signal('https://t.co/', '?utm_source=x&utm_medium=organic_social&utm_campaign=murr_20261226_evening');
assert.equal(sourceOf(fromX).source,'X (Twitter)');
assert.equal(fromX.campaign,'murr_20261226_evening');
assert.equal(organicEngine(fromX),'');
assert.equal(organicEngine(signal('','?ysclid=1')),'');
assert.equal(organicEngine(signal(google,'?srsltid=1')),'Google');
assert.equal(organicEngine(signal(google,'',true)),'');
assert.doesNotMatch(JSON.stringify(signal(google,'?gclid=privateAdId')),/privateAdId|privateSearchString/);

const port='14809',origin='http://127.0.0.1:'+port,dir=mkdtempSync(join(tmpdir(),'murr-seo-')),password=randomUUID();
const server=spawn(process.execPath,['container.mjs'],{env:{PATH:process.env.PATH,PUBLIC_ORIGIN:origin,PORT:port,DATA_DIR:dir,
 MURR_PASSWORD:password,MURR_STOREFRONT:'public',MURR_TIMEZONE:'Europe/Minsk',MURR_FX_FIXED:'EUR=0.9,RUB=90'},stdio:['ignore','pipe','inherit']});
const browser=(ua='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15')=>{
 let cookie='';
 return async (path,body,status=200)=>{
  const post=body!==undefined,form=typeof body==='string';
  const response=await fetch(origin+path,{method:post?'POST':'GET',redirect:'manual',
   headers:{cookie,'user-agent':ua,...(post?{origin,'content-type':form?'application/x-www-form-urlencoded':'application/json'}:{})},
   body:post?(form?body:JSON.stringify(body)):undefined});
  const set=response.headers.getSetCookie()[0];if(set)cookie=set.split(';')[0];
  assert.equal(response.status,status,path+' '+response.status);
  if(path.startsWith('/admin')||path.startsWith('/api/admin')){
   assert.match(response.headers.get('x-robots-tag')||'',/noindex/);
   assert.match(response.headers.get('cache-control')||'',/no-store/);
  }
  if(status===303)return response.headers.get('location');
  if(response.headers.get('content-type')?.includes('application/json'))return response.json();
  return response.text();
 };
};
// Exercise the actual protected HTML, scripts and cost mutation against an
// isolated shop. The browser helper also requires noindex and no-store.
async function checkTools(guest,db){
 // The tools and Search Console share a per-session POST quota.
 const owner=browser();
 assert.equal(await owner('/login?next=costs','password='+password,303),'/admin/seo/costs');
 const pages=['index','audit','competitors','costs','pages','telegram','ctr'];
 for(const page of pages){
  const path='/admin/seo/'+page;
  const redirect=await guest(path,undefined,303);
  assert.equal(redirect,'/login?next='+page);
  await guest('/api/admin/seo-tools/'+page,{},401);
  const html=await owner(path);
  const sidebar=html.match(/<aside\b[^>]*class="mr-aside"[^>]*>[\s\S]*?<\/aside>/)?.[0];
  assert.ok(sidebar,path+' needs the admin sidebar');
  for(const name of pages)assert.ok(sidebar.includes('href="/admin/seo/'+name+'"'),path+' misses '+name);
  assert.ok(sidebar.includes('href="/admin#orders"'));
  assert.ok(html.includes('src="/admin/seo/navigation.js"'),path);
  assert.ok(html.includes('src="/admin/seo/tools.js"'),path);
  await owner(path,{},405);
 }
 for(const file of ['navigation.js','tools.js']){
  const path='/admin/seo/'+file;
  await guest(path,undefined,401);
  const code=await owner(path);
  assert.ok(code.trim().length>0,path);
  new Function(code);
 }
 const route='/api/admin/seo-tools/costs',page='/admin/seo/costs';
 const cost={productId:'cp',amount:'1.23',since:'2026-02-01'};
 const saved=db.prepare('SELECT product_id,since_day,unit_cents FROM murr_seo_costs ORDER BY product_id,since_day');
 await guest(route,cost,401);
 assert.deepEqual(saved.all(),[]);
 assert.deepEqual(await owner(route,cost),{ok:true});
 const dbRow={product_id:cost.productId,since_day:cost.since,unit_cents:123};
 assert.deepEqual(saved.all().map(row=>({...row})),[dbRow]);
 const html=await owner(page);
 assert.match(html,/1[,.]23/);
 assert.match(html,/2026-02-01|01\.02\.2026/);
 for(const invalid of [{amount:'-1'},{amount:'1.234'},{amount:'1e2'},{amount:'10000000'},
  {amount:'abc'},{since:'2026-02-30'},{since:'yesterday'},{productId:'unknown-product'}]){
  await owner(route,{...cost,...invalid},400);
 }
 await guest(route,{...cost,amount:'4.56'},401);
 assert.deepEqual(saved.all().map(row=>({...row})),[dbRow],'invalid and guest writes preserve the previous cost');
 assert.equal(db.prepare('DELETE FROM murr_seo_costs WHERE product_id=? AND since_day=?').run(cost.productId,cost.since).changes,1);
 assert.deepEqual(saved.all(),[]);
}

let db;
try{
 const ready=await Promise.race([once(server.stdout,'data'),once(server,'exit').then(([code])=>{
  throw Error('Shop terminated before startup, exit '+code);
 })]);
 assert.match(ready.toString(),/ready/);
 db=new DatabaseSync(join(dir,'murr.sqlite'));
 const owner=browser(),first=browser(),read=(days=7)=>owner('/api/admin/seo?days='+days);
 assert.equal(await first('/admin/seo',undefined,303),'/login?next=seo');
 await first('/api/admin/seo',undefined,401);
 assert.equal(await first('/admin/seo/positions',undefined,303),'/login?next=positions');
 await first('/admin/seo/positions.js',undefined,401);
 await first('/api/admin/search',undefined,401);
 await first('/api/admin/search/connect',{provider:'yandex'},401);
 await first('/api/admin/search/finish',{state:'fake'},401);
 assert.equal(await first('/admin/seo/import',undefined,303),'/login?next=import');
 for(const id of ['google','yandex'])assert.equal(await first('/admin/seo/positions?source='+id,undefined,303),'/login?next='+id);
 assert.doesNotMatch(await first('/admin/seo/google/callback?code=privateTestCode'),/privateTestCode/);
 new Function(await first('/admin/seo/google/return.js'));
 assert.equal(await owner('/login?next=seo','password='+password,303),'/admin/seo');
 assert.match(await owner('/admin'),/href="\/admin\/seo"/);
 assert.match(await owner('/admin/seo'),/Поисковый трафик/);
 assert.match(await owner('/admin/seo'),/href="\/admin\/seo\/positions"/);
 assert.match(await owner('/admin/seo/positions'),/src="\/admin\/seo\/positions\.js"/);
 new Function(await owner('/admin/seo/positions.js'));
 assert.match(await owner('/admin/seo/import'),/import\.js/);
 await checkTools(first,db);
 const offline=await owner('/api/admin/search?days=14');
 assert.equal(offline.keywords.length,169);
 assert.equal(offline.topics.length,19);
 assert.equal(new Set(offline.keywords.map(k=>k.toLowerCase().trim())).size,169);
 assert.deepEqual(offline.keywords,offline.topics.flatMap(t=>t.phrases));
 for(const t of offline.topics){
  if(['/','/prices','/payment','/claude/pro','/claude/max','/claude/ultra'].includes(t.path)){
   assert.match(await first(t.path),/<h1(?:\s|>)/);continue
  }
  assert.match(t.path,/^\/guides(?:\/[a-z-]+)?$/);
  for(const path of [t.path,'/en'+t.path])assert.match(await first(path),/<h1>/);
 }
 for(const query of ['купить клод','клод подписка'])assert.ok(offline.topics.find(t=>t.path==='/').phrases.includes(query));
 for(const tier of ['pro','max','ultra'])assert.ok(offline.topics.find(t=>t.path==='/claude/'+tier).phrases.includes('купить claude '+tier));
 assert.equal(offline.sales.buyers,0);
 const sameDates=await owner('/api/admin/seo?days=14&through=yesterday');
 assert.deepEqual([sameDates.since,sameDates.today,sameDates.days,sameDates.throughYesterday],[offline.start,offline.end,14,true]);
 assert.deepEqual(offline.sales,sameDates.sales);
 const pastHTML=await owner('/admin/seo?days=14&through=yesterday');
 assert.match(pastHTML,/Включить сегодня/);
 assert.match(pastHTML,/id="buyers"/);
 assert.doesNotMatch(pastHTML,/Сегодняшний день ещё идёт/);
 assert.match(await owner('/admin/seo/positions'),/id="sales-panel"/);
 assert.equal(offline.providers.length,2);
 assert(offline.providers.every(p=>!p.connected&&!p.rows.length));
 await owner('/api/admin/search?days=999',undefined,400);
 await owner('/api/admin/search/authorize',{value:'{}'},400);
 await owner('/api/admin/search/finish',{code:'privateTestCode',state:'invalid'},400);
 await owner('/api/admin/search/connect',{provider:'google',value:'{}'},400);
 await owner('/api/admin/search/connect',{provider:'other',value:'privateTestCode'},400);
 await owner('/api/admin/search/sync',{provider:'all'},429);
 await owner('/api/admin/search/disconnect',{provider:'yandex'});
 await owner('/api/admin/search/authorize',{reconnect:true},400);
 await owner('/admin/seo/positions',{},405);
 await owner('/api/admin/seo',{},405);
 assert.equal((await read()).total,0);
 const js=await first('/reading.js');
 assert.match(await first(article),/src="\/reading.js"/);
 const app=await first('/app.js');
 new Function(app);
 assert(app.includes(entrySignal.toString()));
 assert.match(app,/arrival\(true\)/);
 let pending;
 runInNewContext(js,{URL,URLSearchParams,document:{referrer:google},location:{pathname:article,search:'?srsltid=privateMark'},
  navigator:{language:'ru'},fetch:(path,o)=>pending=first(path,JSON.parse(o.body))});
 assert(pending);await pending;
 await first('/');
 await first('/api/visit',{...signal('https://murr.ac'+article),landing:'/'});
 await first('/api/visit',{...signal(yandex),landing:'/guides'});
 const parallel=browser();await parallel('/guides');
 await Promise.all([0,1,2].map(()=>parallel('/api/visit',{...signal(yandex),landing:'/guides'})));
 const paid=browser();await paid('/');await paid('/api/visit',{...signal(google,'?gclid=privateGclid'),landing:'/'});
 const direct=browser();await direct('/');await direct('/api/visit',{...signal(''),landing:'/'});
 await direct('/api/visit',signal(google));
 const unknown=browser();await unknown('/');await unknown('/api/visit',{kind:'open',landing:'/private?key=privateSecret',referrer:google});
 const bot=browser('Googlebot/2.1');await bot(article);await bot('/api/visit',signal(google));
 await owner('/api/visit',signal(google));
 const a=await read();
 assert.deepEqual([a.days,a.total,a.unknown,a.sessions,a.visitors,a.zone],[7,4,1,2,2,'Europe/Minsk']);
 assert.deepEqual(a.engines.map(e=>e.name).sort(),['Google','Яндекс']);
 assert.deepEqual(a.pages.map(e=>e.name).sort(),['/guides',article]);
 assert.equal(a.line.reduce((n,r)=>n+r.n,0),2);
 assert.doesNotMatch(JSON.stringify(a),/guest-|user_id|login|referrer|campaign|private/);
 assert.doesNotMatch(JSON.stringify(db.prepare('SELECT * FROM murr_visits').all()),/privateSecret|privateGclid|privateSearchString|privateMark/);
 const html=await owner('/admin/seo?days=1');
 assert.match(html,/50%/);assert(html.includes(article));assert.match(html,/Яндекс/);
 assert(!seoDashboard({...a,pages:[{name:'<script>test</script>',n:2}]}).includes('<script>'));
 for(const [d,n] of [[1,24],[7,7],[30,30],[90,90],[999,7]])assert.equal((await read(d)).line.length,n);
 db.exec("UPDATE murr_visits SET last=last-1860000,started=started-1860000 WHERE search_engine='Google'");
 await first('/api/visit',{...signal(google),landing:'/'});
 const b=await read();
 assert.deepEqual([b.sessions,b.visitors,b.total],[3,2,5]);
 db.exec("UPDATE murr_visits SET day='2020-01-01' WHERE search_engine='Google'");
 assert.equal((await read(90)).sessions,1);
 for(const [tier,referrer] of [['pro',google],['max',yandex],['ultra',google]]){
  const landing='/claude/'+tier,visitor=browser();
  const page=await visitor(landing);
  assert.match(page,/src="\/reading\.js"/);
  let opened;
  runInNewContext(js,{URL,URLSearchParams,document:{referrer},location:{pathname:landing,search:''},
    navigator:{language:'ru'},fetch:(route,opts)=>opened=visitor(route,JSON.parse(opts.body))});
  await opened;
  assert.ok((await read()).pages.some(p=>p.name===landing&&p.n===1),landing);
  assert.ok((await owner('/admin/seo')).includes('Claude '+tier[0].toUpperCase()+tier.slice(1)),landing);
 }
 console.log('PASS SEO attribution, first landing, cookie reuse, admin tools, cost validation, owner permissions, pre-upgrade data, charts and filters');
}finally{
 db?.close();
 if(server.exitCode===null&&server.signalCode===null){server.kill('SIGTERM');await once(server,'exit')}
 rmSync(dir,{recursive:true,force:true});
}
