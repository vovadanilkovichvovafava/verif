import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createPublisher} from '../app/seo-publish.mjs';
import {guidePage} from '../app/guides.mjs';
import {createSeoTools} from '../app/seo-tools.mjs';

const db=new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../app/migrations/0013_seo_tools.sql',import.meta.url),'utf8'));
const DB={prepare(sql){return {bind(...args){return {sql,args}}}},
 async batch(stmts){return stmts.map(({sql,args})=>{
  const q=db.prepare(sql);return q.columns().length?{results:q.all(...args)}:{meta:{changes:q.run(...args).changes}};
 })}};
const host='https://murr.ac',days=86400000;
let clock=Date.parse('2026-12-26T05:30:00Z'),status=202,change='',bad=false;
const productPaths=['/claude/pro','/claude/max','/claude/ultra'];
const valid=[host+'/guides/claude-login-support',host+'/en/guides/claude-login-support',...productPaths.map(path=>host+path)];
const list=[...valid,valid[1],host+'/admin',host+'/en/claude/pro',host+'/claude/other',host+'/claude/pro#private',host+'/claude/max?campaign=test',host+'/claude/pro/../admin',host+'/guides//admin',host+'/guides/foo?x=3',host+'/guides/..',host+'@example.com/guides','https://other.invalid/guides'];
const sent=[],seen=[];
async function fake(url,options){
 if(options.method==='POST'){
  assert.equal(url,'https://api.indexnow.org/indexnow');
  assert.equal(options.redirect,'error');
  const body=JSON.parse(options.body);sent.push(body);return new Response('',{status});
 }
 seen.push(url);
 assert(valid.includes(url));
 assert.equal(options.redirect,'manual');
 const p=url.slice(host.length),en=p.startsWith('/en/');
 if(productPaths.includes(p)){
  const related=productPaths.filter(path=>path!==p).map(path=>'<a href="'+path+'">Похожие подписки</a>').join('');
  return new Response('<html lang="ru"><head><title>'+p+'</title><link rel="canonical" href="'+url+'"><meta name="description" content="Тариф"></head><body><main><h1>'+p+'</h1>'+related+'</main></body></html>',{headers:{'Content-Type':'text/html'}});
 }
 let body=await guidePage(p,host);
 // Make this an independent, closed pair of fixtures.
 body=body.replace(/<a\b[^>]*>[\s\S]*?<\/a>/g,'').replace('</main>',(en?'':change)+'</main>');
 return new Response(body,{status:bad&&!en?503:200,headers:{'Content-Type':'text/html'}});
}
const args={DB,now:()=>clock,fetchImpl:fake,getUrls:async()=>list};
const local=createPublisher(args);await local.init();assert.equal(await local.sync(true),false);
assert.equal(seen.length,0);assert.equal(local.keyFor('/test.txt'),null);
const make=()=>createPublisher({...args,enabled:true});
const a=make(),b=make();
await Promise.all([a.init(),b.init()]);
assert.equal((await Promise.all([a.sync(),b.sync()])).filter(Boolean).length,1);
assert.deepEqual(seen,valid);
for(const path of ['/admin','/guides/claude-no-link?data=skip','/en/guides/claude-missing','/en/guides/claude-missing'])a.missing(path);
const first=await a.read();
assert.deepEqual(first.lost,[['/en/guides/claude-missing',2]]);
assert.equal(sent.length,1,JSON.stringify(first.rows));
assert.equal(first.notice.status,202);
for(const path of productPaths)assert.equal(first.rows.find(row=>row.path===path).incoming,2);
assert.deepEqual(sent[0].urlList,valid);
assert.equal(sent[0].host,'murr.ac');
assert.equal(sent[0].keyLocation,host+'/'+sent[0].key+'.txt');
assert.equal(b.keyFor('/'+sent[0].key+'.txt'),sent[0].key);
assert.equal(a.keyFor('/bad.txt'),null);
assert(!JSON.stringify(first).includes(sent[0].key));
assert.equal(await a.sync(true),false);
clock+=days;await b.sync();assert.equal(sent.length,1);
change='Новое упражнение';status=429;
clock+=days;await a.sync();
assert.deepEqual(sent.at(-1).urlList,[valid[0]]);
assert.equal((await a.read()).notice.ok,false);
clock+=days/2;await b.sync();assert.equal(sent.length,2);
clock+=days/2;status=200;await a.sync();assert.equal(sent.length,3);
assert.deepEqual(sent.at(-1).urlList,[valid[0]]);
clock+=days;bad=true;change='Не отправлять';await a.sync();assert.equal(sent.length,3);
const fail=await a.read();
assert.equal(fail.rows[0].status,503);assert(fail.rows[0].issues.length);
const html=await createSeoTools({publisher:a,zone:'Europe/Minsk'}).page('audit');
assert.match(html,/HTTP 503/);assert(!html.includes(sent[0].key));
db.close();
console.log('PASS page audit, single worker, IndexNow key and deduplication, changed URLs, retry, HTTP errors, local isolation');
