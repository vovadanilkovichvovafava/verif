// In-memory SQLite and fake network only. No account or environment access.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {runInNewContext} from 'node:vm';
import {createSeoTools,toolsScript} from '../app/seo-tools.mjs';
import {createIndexMonitor} from '../app/seo-index.mjs';

const db=new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../app/migrations/0013_seo_tools.sql',import.meta.url),'utf8'));
const DB={
 prepare(sql){return {bind(...args){return {sql,args}}}},
 async batch(statements){
  return statements.map(({sql,args})=>{
   const q=db.prepare(sql);
   if(q.columns().length)return {results:q.all(...args),meta:{changes:0}};
   return {results:[],meta:{changes:q.run(...args).changes}};
  });
 }
};
const day=86400000,site='https://murr.ac/',paths=['','guides','en/guides','guides/test','en/test'];
const urls=paths.map(path=>site+path);
let clock=Date.parse('2026-12-25T05:30:00Z'),googleStatus=200,yandexStatus=200,enabled=false;
let current=[...urls,urls[1],'http://murr.ac/','https://murr.ac.attacker.test/','https://murr.ac@attacker.test/',site+'?secret=hidden'];
const tokens={google:'secret-google-token',yandex:'secret-yandex-token'};
const requests=[],issued=[];
const user='https://api.webmaster.yandex.net/v4/user',host=user+'/1234/hosts/https:murr.ac:443';
async function fake(url,options){
 const {method,headers,body,redirect,signal}=options;
 const id=method==='POST'?'google':'yandex';
 requests.push({url,method,body,id});
 assert.equal(redirect,'error');
 assert.ok(signal instanceof AbortSignal);
 assert.equal(headers.Authorization,(id==='google'?'Bearer ':'OAuth ')+tokens[id]);
 if(id==='google'){
  assert.equal(url,'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect');
  if(googleStatus!==200)return new Response(tokens.google,{status:googleStatus});
  const data=JSON.parse(body);
  assert.equal(data.siteUrl,site);
  const position=urls.indexOf(data.inspectionUrl);
  const verdict=['PASS','NEUTRAL','FAIL','VERDICT_UNSPECIFIED',undefined][position];
  return Response.json({inspectionResult:{indexStatusResult:{
   pageFetchState:'SUCCESSFUL',indexingState:'INDEXING_ALLOWED',verdict,
   coverageState:position===0?'Страница в индексе':tokens.google,lastCrawlTime:'2026-10-10T12:00:00Z'
  }}});
 }
 assert.equal(method,'GET');assert.equal(body,undefined);
 if(url===user)return Response.json({user_id:1234});
 if(yandexStatus!==200)return new Response(tokens.yandex,{status:yandexStatus});
 if(url===host+'/recrawl/queue?limit=100&offset=0')return Response.json({tasks:[
  {url:urls[3],task_id:tokens.yandex,state:'DONE',added_time:'2026-12-01T04:05:06,000+0300'},
  {url:urls[3],task_id:tokens.yandex,state:'IN_PROGRESS',added_time:'2026-12-03T03:04:05,000+0300'},
  {url:urls[2],task_id:tokens.yandex,state:'DONE',added_time:'2026-12-02T03:04:05,000+0300'},
  {url:site+'other',state:'DONE',added_time:'2026-12-02T03:04:05,000+0300'}
 ]});
 if(url===host+'/important-urls')return Response.json({urls:[
  {url:urls[0],search_status:{searchable:true}},
  {url:urls[1],search_status:{searchable:false,excluded_url_status:'NOT_CANONICAL'}},
  {url:urls[3],indexing_status:{http_code:200,status:'HTTP_2XX',access_date:'2026-12-01T04:05:06.000+03:00'}},
  {url:urls[4],search_status:{searchable:false}}
 ]});
 const endpoint=new URL(url);
 assert.equal(endpoint.origin+endpoint.pathname,host+'/search-urls/in-search/samples');
 assert.equal(endpoint.searchParams.get('limit'),'100');
 const offset=Number(endpoint.searchParams.get('offset'));
 if(!offset)return Response.json({count:102,samples:Array.from({length:100},(_,i)=>({url:site+'old/'+i}))});
 assert.equal(offset,100);
 return Response.json({count:102,samples:[
  {url:urls[2],last_access:'2026-12-02T03:04:05,000+0300'},{url:urls[4]}
 ]});
}
const options={DB,getUrls:async()=>current,fetchImpl:fake,now:()=>clock,
 getToken:async id=>{issued.push(id);return enabled?tokens[id]:null}};
const monitor=createIndexMonitor(options),another=createIndexMonitor(options);
const cached=()=>db.prepare('SELECT * FROM murr_index_cache').all();
try{
 const before=await monitor.read();
 assert.deepEqual(before.urls,urls);
 assert.deepEqual(issued,[]);
 assert(before.providers.every(p=>!p.lastSync&&p.rows.every(r=>r.status==='unknown')));
 await assert.rejects(monitor.sync('other'),{code:'INVALID'});
 await assert.rejects(monitor.sync('google'),{code:'AUTH'});
 await monitor.tick();
 assert.deepEqual(cached(),[]);assert.equal(requests.length,0);
 enabled=true;
 await Promise.all([monitor.tick(),another.tick()]);
 const [g,y]=(await monitor.read()).providers;
 assert.equal(g.error,'');assert.equal(y.error,'');
 assert.deepEqual(requests.filter(r=>r.id==='google').map(r=>JSON.parse(r.body).inspectionUrl),urls);
 assert.equal(requests.filter(r=>r.id==='yandex').length,5);
 assert.deepEqual(g.rows.map(r=>r.status),['indexed','excluded','excluded','unknown','unknown']);
 assert.deepEqual(y.rows.map(r=>r.status),['indexed','excluded','indexed','unknown','unknown']);
 assert.equal(y.rows[3].recrawl,'IN_PROGRESS');
 assert.equal(y.rows[2].recrawl,'DONE');
 assert.match(y.rows[1].reason,/канонический/);
 assert.equal(y.rows[2].lastCrawl,null);
 assert.match(y.rows[2].reason,/2026-12-02/);
 assert.equal(y.rows[3].lastCrawl,'2026-12-01T01:05:06.000Z');
 assert.match(y.rows[4].reason,/расходятся/);
 assert.equal(g.lastSync,new Date(clock).toISOString());
 assert.equal(g.nextRun,new Date(clock+day).toISOString());
 await assert.rejects(monitor.sync('google'),{code:'RATE'});
 clock+=day-1;
 await another.tick();
 assert.equal(requests.length,10);
 googleStatus=403;yandexStatus=429;
 clock++;
 await monitor.tick();
 const [forbidden,limited]=(await monitor.read()).providers;
 assert.equal(requests.length,13,'stop on first permission/quota error');
 assert.match(forbidden.error,/доступ/);assert.match(limited.error,/Лимит/);
 assert.equal(forbidden.lastSync,g.lastSync);assert.deepEqual(forbidden.rows,g.rows);
 assert.deepEqual(limited.rows,y.rows);
 clock+=2*3600000;
 await assert.rejects(another.sync('yandex'),{code:'RATE'});
 await monitor.tick();assert.equal(requests.length,13);
 assert.doesNotMatch(JSON.stringify([cached(),await monitor.read()]),/secret-|hidden/);
 current=[urls[2],site+'new'];
 const changed=await monitor.read();
 assert.deepEqual(changed.urls,current);assert.equal(changed.providers[0].rows[1].status,'unknown');
 clock+=day;googleStatus=200;yandexStatus=200;
 const unverified=createIndexMonitor({...options,fetchImpl:async(url,options)=>url===user?fake(url,options):
  Response.json({error_code:'HOST_NOT_VERIFIED',error_message:tokens.yandex},{status:404})});
 assert.match((await unverified.sync('yandex')).providers[1].error,/доступ/);
 const refreshed=await another.sync('google');
 assert.equal(refreshed.providers[0].error,'');
 clock+=3600001;
 const failed=createIndexMonitor({...options,fetchImpl:async()=>{throw Error(tokens.google)}});
 const stale=(await failed.sync('google')).providers[0];
 assert.ok(stale.error);assert.deepEqual(stale.rows,refreshed.providers[0].rows);
 assert.doesNotMatch(JSON.stringify(cached()),/secret-/);
 // Disconnect while the provider is still processing the inspection.
 clock+=day;
 const disconnected=createIndexMonitor({...options,fetchImpl:async(...args)=>{
  db.exec("DELETE FROM murr_index_cache WHERE provider='google'");
  return fake(...args);
 }});
 const result=await disconnected.sync('google');
 assert.equal(result.providers[0].lastSync,null);
 assert(!cached().some(row=>row.provider==='google'));
 // Temporary outage on one endpoint must not hide a successful inspection.
 current=urls;
 const partial=createIndexMonitor({...options,fetchImpl:async(url,params)=>{
  if(url===host+'/important-urls')return new Response(tokens.yandex,{status:503});
  if(url===host+'/summary')return Response.json({searchable_pages_count:3});
  return fake(url,params);
 }});
 const report=(await partial.sync('yandex')).providers[1];
 assert.equal(report.partial,true);
 assert.equal(report.rows[2].status,'indexed');
 assert.equal(report.rows[3].status,'unknown');
 assert.equal(report.rows[3].recrawl,'IN_PROGRESS');
 assert.match(report.notes.join(' '),/HTTP 503/);
 assert.match(report.notes.join(' '),/3 стр/);
 assert.equal(report.nextRun,new Date(clock+6*3600000).toISOString());
 clock+=day;
 const waiting=createIndexMonitor({...options,fetchImpl:async(url,params)=>{
  if(url===user||url.includes('recrawl/queue'))return fake(url,params);
  return Response.json({error_code:'HOST_NOT_LOADED',error_message:tokens.yandex},{status:404});
 }});
 const queued=(await waiting.sync('yandex')).providers[1];
 assert.ok(queued.rows.every(row=>row.status==='unknown'));
 assert.equal(queued.rows[2].recrawl,'DONE');
 assert.match(queued.notes.join(' '),/готовятся/);
 assert.doesNotMatch(JSON.stringify(cached()),/secret-/);
 // A long inspection is acknowledged before the proxy times out. Poll
 // only cached state, without sending another sync request to the provider.
 const instant=createSeoTools({monitor:{sync:async()=>({})}});
 assert.deepEqual(await instant.action('index',{provider:'google'}),{ok:true});
 const reject=createSeoTools({monitor:{sync:async()=>{throw Object.assign(Error(),{code:'RATE'})}}});
 await assert.rejects(reject.action('index',{provider:'google'}),{code:'RATE'});
 const job=Promise.withResolvers();
 const slow=createSeoTools({monitor:{sync:()=>job.promise}});
 const pending=await slow.action('index',{provider:'google'});
 assert.equal(pending.pending,true);
 assert.equal(pending.ok,true);
 job.resolve({});
 const sent=[],button={},out={};
 let submit,reloaded=false;
 const form={dataset:{tool:'index'},elements:{namedItem:()=>null},querySelector:k=>k==='button'?button:out,
  querySelectorAll:()=>[],addEventListener:(event,fn)=>{submit=fn}};
 runInNewContext(toolsScript,{
  document:{querySelectorAll:()=>[form]},location:{reload(){reloaded=true}},
  FormData:class{* [Symbol.iterator](){yield ['provider','google']}},
  setTimeout:done=>done(),
  fetch:async(path,options)=>{
   assert.equal(path,'/api/admin/seo-tools/index');
   sent.push(options.method||'GET');
   if(sent.length===1)return Response.json(pending);
   assert.equal(button.disabled,true);
   assert.match(out.textContent,/на сервере/);
   return Response.json({providers:[{id:'google',lastSync:new Date(pending.started+(sent.length===2?-1000:1000)).toISOString()}]});
  }
 });
 await submit({preventDefault(){}});
 assert.deepEqual(sent,['POST','GET','GET']);
 assert.ok(reloaded);
 assert.equal(button.disabled,false);
 console.log('PASS index monitor: fixed read-only APIs, provider statuses, pagination, cache, limits, concurrent jobs and disconnect');
}finally{db.close()}
