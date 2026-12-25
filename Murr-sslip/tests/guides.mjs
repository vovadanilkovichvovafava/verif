// Verify the HTML a crawler receives without running the storefront's scripts.
import {DatabaseSync} from 'node:sqlite';
import worker from '../app/worker.mjs';
import {studyLinks,teamCost} from '../app/guides.mjs';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';

assert.deepEqual(teamCost(4,1),{monthly:225,annual:2160,saved:540});
assert.deepEqual(teamCost(0,2),{monthly:250,annual:2400,saved:600});
assert.deepEqual(teamCost(150,0),{monthly:3750,annual:36000,saved:9000});
for(const pair of [[0,0],[1,0],[150,1],[1.5,2],[-1,4],[NaN,2]])assert.equal(teamCost(...pair),null);
const dir=mkdtempSync(tmpdir()+'/murr-guides-');
const origin='http://127.0.0.1:14801';
const env={PATH:process.env.PATH,PUBLIC_ORIGIN:origin,PORT:'14801',DATA_DIR:dir,
 MURR_PASSWORD:randomUUID(),MURR_FX_FIXED:'EUR=0.9,RUB=90'};
const examples=new Map([
 ['/guides/claude-csv-duplicates','tables'],
 ['/guides/claude-code-first-project','code'],
 ['/guides/claude-login-support','support']
]);
const paths=[...examples.keys(),'/guides/claude-plans','/guides/claude-team-seats','/guides/claude-identity'];
const keys=[...examples.values()],material=key=>'/materials/'+key;
const free=['/guides',...paths];
const agents=['Mozilla/5.0','Googlebot/2.1 (+http://www.google.com/bot.html)','YandexBot/3.0'];
let server;
async function start(mode){
 server=spawn(process.execPath,['container.mjs'],{env:{...env,MURR_STOREFRONT:mode},stdio:['ignore','pipe','inherit']});
 const ready=await Promise.race([
  once(server.stdout,'data',{signal:AbortSignal.timeout(20000)}),
  once(server,'exit').then(([code])=>{throw Error('Murr stopped before ready, exit '+code)})
 ]);
 assert.match(String(ready),/ready/);
}
async function stop(){
 if(server&&server.exitCode===null&&server.signalCode===null){
  const done=once(server,'exit');server.kill('SIGTERM');await done;
 }
 server=null;
}
async function call(path,status=200,method='GET',agent=agents[0]){
 const response=await fetch(origin+path,{method,headers:{'user-agent':agent},redirect:'manual',signal:AbortSignal.timeout(10000)});
 const text=await response.text();
 assert([status].flat().includes(response.status),method+' '+path+' returned '+response.status);
 if(method==='HEAD')assert.equal(text,'',path+' HEAD body');
 assert.doesNotMatch(text,/SECRET_CONTENT|SECRET_BYTES|SECRET_FILE_ID/,path+' leaked protected delivery data');
 return {text,headers:response.headers};
}
const attr=(tag,name)=>new RegExp('\\s'+name+'\\s*=\\s*(["\'])(.*?)\\1','i').exec(tag)?.[2];
const tags=(html,name)=>html.match(new RegExp('<'+name+'\\b[^>]*>','gi'))||[];
const staticHtml=html=>html.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
// Look only at real links included in the initial document.
function links(html,path){
 return tags(staticHtml(html),'a').map(tag=>attr(tag,'href')).filter(Boolean).map(href=>{
  const u=new URL(href,origin+path);
  return u.origin===origin?u.pathname+u.search+u.hash:u.href;
 });
}
function checkArticle(html,path,active){
 const targets=links(html,path);
 assert(targets.includes('/guides'),path+' missing guide index');
 assert(paths.some(other=>other!==path&&targets.includes(other)),path+' missing related guide');
 const key=examples.get(path);
 const sales=targets.filter(t=>t.startsWith('/materials/'));
 assert.deepEqual([...new Set(sales)],active.includes(key)?[material(key)]:[],path+' material links');
 assert(!targets.some(t=>t.includes('#study-')),path+' bypassed material page');
 if(!key){
  for(const href of targets){
   const u=new URL(href,origin);
   if(u.origin===origin)assert(free.includes(u.pathname),path+' unexpected local link '+href);
   else assert(u.protocol==='https:'&&/(^|\.)(claude\.com|anthropic\.com|claude\.ai)$/i.test(u.hostname),path+' unexpected external link '+href);
  }
  assert.doesNotMatch(staticHtml(html),/<form\b|#study-|data-a=["'](?:add|buy|checkout|cart)["']/i,path+' contains a purchase control');
 }
 const json=[];
 for(const [,tag,body] of html.matchAll(/(<script\b[^>]*>)([\s\S]*?)<\/script>/gi)){
  if(attr(tag,'type')!=='application/ld+json')continue;
  const data=JSON.parse(body);
  json.push(...[data['@graph']??data].flat());
 }
 const article=json.find(node=>node['@type']==='Article');
 assert(typeof article?.headline==='string'&&article.headline.trim(),path+' needs an Article headline');
}
function checkIndex(html,path,active){
 const targets=links(html,path);
 for(const article of paths)assert(targets.includes(article),path+' missing '+article);
 if(path==='/guides'){
  const sales=targets.filter(href=>href.startsWith('/materials/'));
  assert.deepEqual([...new Set(sales)].sort(),active.map(material).sort(),path+' material links');
 }
}
function checkHead(html,path){
 const clean=staticHtml(html),head=/<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(clean)?.[1];
 assert(head,path+' missing head');
 const titles=Array.from(head.matchAll(/<title\b[^>]*>([^<]*)<\/title>/gi),m=>m[1].trim());
 assert.equal(titles.length,1,path+' title count');assert(titles[0],path+' empty title');
 const meta=tags(head,'meta');
 const descriptions=meta.filter(tag=>attr(tag,'name')==='description');
 assert.equal(descriptions.length,1,path+' description count');
 assert(attr(descriptions[0],'content')?.trim(),path+' empty description');
 const canonical=tags(head,'link').filter(tag=>attr(tag,'rel')==='canonical');
 assert.deepEqual(canonical.map(tag=>attr(tag,'href')),[origin+path],path+' canonical');
 assert.equal(tags(clean,'h1').length,1,path+' h1 count');
 assert(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(clean)?.[1].replace(/<[^>]+>/g,'').trim(),path+' empty h1');
 for(const tag of meta)if(/^(robots|googlebot|yandex)$/i.test(attr(tag,'name')))assert.doesNotMatch(attr(tag,'content')||'',/\b(noindex|none)\b/i);
 return titles[0];
}
async function samePage(path){
 const first=await call(path);
 for(const agent of agents.slice(1)){
  const bot=await call(path,200,'GET',agent);
  assert(bot.text===first.text,path+' shows different content for '+agent);
  assert.equal(bot.headers.get('x-robots-tag'),first.headers.get('x-robots-tag'),path+' indexing directives vary');
 }
 return first;
}
async function checkPages(active,full=false){
 checkIndex((await samePage('/')).text,'/',active);
 const titles=new Set(),available=[...free,...active.map(material)];
 for(const path of available){
  const page=await samePage(path);
  const responses=[page];
  if(full)responses.push(await call(path,200,'HEAD'));
  for(const response of responses){
   assert.match(response.headers.get('content-type')||'',/^text\/html\b/i);
   assert.doesNotMatch(response.headers.get('x-robots-tag')||'',/\b(noindex|none)\b/i);
  }
  const title=checkHead(page.text,path);
  titles.add(title);
  if(full){
   const tracked=await call(path+'?utm_source=example&ref=example');
   assert.equal(checkHead(tracked.text,path),title);
  }
  if(path==='/guides')checkIndex(page.text,path,active);
  else if(paths.includes(path))checkArticle(page.text,path,active);
  else{
   const expected='/#study-'+path.split('/').pop();
   const purchases=links(page.text,path).filter(href=>href.includes('#study-'));
   assert.deepEqual([...new Set(purchases)],[expected],path+' must open just its own product');
  }
 }
 assert.equal(titles.size,available.length,'each page has its own title');
 for(const key of keys.filter(key=>!active.includes(key))){
  for(const agent of agents)await call(material(key),404,'GET',agent);
  await call(material(key),404,'HEAD');
 }
 const sitemap=await samePage('/sitemap.xml');
 assert.match(sitemap.headers.get('content-type')||'',/^(application|text)\/xml\b/i);
 const urls=Array.from(sitemap.text.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi),m=>m[1]);
 assert.deepEqual(urls.sort(),available.map(path=>origin+path).sort());
}
try{
 const publicHome=await (await worker.fetch(new Request('https://murr.ac/'),{})).text();
 const head=publicHome.split('</head>')[0];
 for(const tag of ['google-site-verification','yandex-verification']){
  assert.equal(head.split('name="'+tag+'"').length,2);
  assert(!(await (await worker.fetch(new Request('https://example.test/'),{})).text()).includes(tag));
 }
 await start('public');
 assert.match((await call('/team-cost.js')).text,/function teamCost/);
 await checkPages([]);
 for(const path of ['/guides/no-such-guide','/materials/cp','/materials/unknown']){
  for(const method of ['GET','HEAD'])await call(path,404,method);
 }
 const robots=(await samePage('/robots.txt')).text;
 assert.equal(/^Sitemap:\s*(\S+)/im.exec(robots)?.[1],origin+'/sitemap.xml');
 assert.doesNotMatch(robots,/^Disallow:\s*\/\s*$/im);
 for(const path of ['/login','/api/me'])assert.match((await call(path)).headers.get('x-robots-tag')||'',/\bnoindex\b/i,path);
 const demo=await call('/books-demo.js');
 assert.match(demo.headers.get('content-type'),/javascript/);
 new Function(demo.text);
 const sampleFile=await call('/examples/duplicates.csv');
 assert.match(sampleFile.headers.get('content-type'),/^text\/csv/);
 assert.match(sampleFile.headers.get('content-disposition'),/attachment/);
 assert.equal(sampleFile.text.trim().split('\n').length,6);
 const db=new DatabaseSync(dir+'/murr.sqlite');
 try{
  // Exercise changes in the real SQLite catalog without real customer files.
  const insert=db.prepare("INSERT INTO murr_products (id,name,note,price_cents,available,period,delivery,gift) VALUES (?,?,?,500,1,'once',?,'SECRET_CONTENT')");
  const file=db.prepare("INSERT INTO murr_files (id,product,name,size,created,data) VALUES (?,?,?,?,?,?)");
  const sample=Buffer.from('%PDF-1.0 SECRET_BYTES');
  for(const key of keys){
   const entry=studyLinks.find(s=>s.hash==='study-'+key);
   assert(entry,'missing product signature for '+key);
   insert.run(key,entry.name,entry.note,key==='support'?'manual':'auto');
   if(key!=='support')file.run('SECRET_FILE_ID_'+key,key,key+'.pdf',sample.length,new Date().toISOString(),sample);
  }
  await checkPages(keys,true);
  db.exec("UPDATE murr_products SET available=0 WHERE id='tables'; UPDATE murr_products SET note='Different product' WHERE id='code'");
  await checkPages(['support']);
  db.exec("UPDATE murr_products SET period='month' WHERE id='support'");
  await checkPages([]);
  db.exec("UPDATE murr_products SET available=1 WHERE id='tables'; UPDATE murr_products SET period='once',max_qty=2 WHERE id='support'");
  await checkPages(['tables']);
  // Restart with all eligible products still present to test private mode.
  db.prepare("UPDATE murr_products SET note=? WHERE id='code'").run(studyLinks.find(s=>s.hash==='study-code').note);
  db.exec("UPDATE murr_products SET max_qty=1 WHERE id='support'");
 }finally{db.close()}
 await stop();
 await start('private');
 const closed=(await samePage('/robots.txt')).text;
 assert.match(closed,/^Disallow:\s*\/\s*$/im);
 assert.doesNotMatch(closed,/^Sitemap:/im);
 for(const path of ['/sitemap.xml','/team-cost.js','/examples/duplicates.csv','/books-demo.js',...free,...keys.map(material)]){
  for(const agent of agents)await call(path,[401,404],'GET',agent);
  await call(path,[401,404],'HEAD');
 }
 console.log('PASS six articles, JSON-LD, cross-links, canonical URLs, dynamic material visibility, crawler parity, sitemap, robots and private mode');
}finally{await stop();rmSync(dir,{recursive:true,force:true})}
