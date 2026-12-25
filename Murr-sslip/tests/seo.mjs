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
import {entrySignal,organicEngine} from '../app/visits.mjs';
import {seoDashboard} from '../app/seo-dashboard.mjs';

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
let db;
try{
 assert.match((await once(server.stdout,'data')).toString(),/ready/);
 db=new DatabaseSync(join(dir,'murr.sqlite'));
 const owner=browser(),first=browser(),read=(days=7)=>owner('/api/admin/seo?days='+days);
 assert.equal(await first('/admin/seo',undefined,303),'/login?next=seo');
 await first('/api/admin/seo',undefined,401);
 assert.equal(await first('/admin/seo/positions',undefined,303),'/login?next=positions');
 await first('/admin/seo/positions.js',undefined,401);
 await first('/api/admin/search',undefined,401);
 await first('/api/admin/search/connect',{provider:'yandex'},401);
 await first('/api/admin/search/finish',{state:'fake'},401);
 assert.equal(await first('/admin/seo/import',undefined,303),'/login?next=positions');
 assert.doesNotMatch(await first('/admin/seo/google/callback?code=privateTestCode'),/privateTestCode/);
 new Function(await first('/admin/seo/google/return.js'));
 assert.equal(await owner('/login?next=seo','password='+password,303),'/admin/seo');
 assert.match(await owner('/admin'),/href="\/admin\/seo"/);
 assert.match(await owner('/admin/seo'),/Поисковый трафик/);
 assert.match(await owner('/admin/seo'),/href="\/admin\/seo\/positions"/);
 assert.match(await owner('/admin/seo/positions'),/src="\/admin\/seo\/positions\.js"/);
 new Function(await owner('/admin/seo/positions.js'));
 assert.match(await owner('/admin/seo/import'),/import\.js/);
 const offline=await owner('/api/admin/search?days=14');
 assert.equal(offline.keywords.length,48);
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
 console.log('PASS SEO attribution, first landing, cookie reuse, owner permissions, pre-upgrade data, charts and filters');
}finally{
 db?.close();
 if(server.exitCode===null){server.kill('SIGTERM');await once(server,'exit')}
 rmSync(dir,{recursive:true,force:true});
}
