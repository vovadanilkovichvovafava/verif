// Verify the HTML a crawler receives without running the storefront's scripts.
import {DatabaseSync} from 'node:sqlite';
import worker from '../app/worker.mjs';
import {knownLanding,studyLinks,teamCost} from '../app/guides.mjs';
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
const paths=[...examples.keys(),'/guides/claude-plans','/guides/claude-team-seats','/guides/claude-identity',
 '/guides/claude-compare-pdf','/guides/claude-meeting-notes','/guides/claude-excel-ads',
 '/guides/claude-md','/guides/claude-usage-limits','/guides/claude-projects'];
const keys=[...examples.values()],material=key=>'/materials/'+key;
const free=['/guides',...paths];
const localized=urls=>urls.flatMap(p=>[p,'/en'+p]);
const languages=['','/en'];
const productId=key=>'sku-'+key;
const prefixOf=path=>path.startsWith('/en/')?'/en':'';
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
 assert.doesNotMatch(text,/SECRET_CONTENT|SECRET_BYTES|SECRET_FILE_ID|SECRET_NOTE/,path+' leaked protected delivery data');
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
 const targets=links(html,path),prefix=prefixOf(path);
 assert.match(html,/src="\/copy-example\.js"/);
 assert.equal(html.includes('src="/campaign-math.js"'),path.endsWith('/claude-excel-ads'));
 assert(html.includes('name="twitter:card"'));
 assert(targets.includes(prefix+'/guides'),path+' missing guide index');
 assert(paths.some(other=>prefix+other!==path&&targets.includes(prefix+other)),path+' missing related guide');
 const key=examples.get(path.slice(prefix.length));
 const sales=targets.filter(t=>t.includes('/materials/'));
 assert.deepEqual([...new Set(sales)],active.includes(key)?[prefix+material(key)]:[],path+' material links');
 assert(!targets.some(t=>t.includes('#study-')),path+' bypassed material page');
 if(!key){
  for(const href of targets){
   const u=new URL(href,origin);
   if(u.origin===origin)assert(localized(free).includes(u.pathname)||(['/guides/claude-plans','/guides/claude-usage-limits','/guides/claude-team-seats'].includes(path)&&['/','/prices','/payment'].includes(u.pathname)),path+' unexpected local link '+href);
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
 const targets=links(html,path),prefix=prefixOf(path);
 for(const article of paths)assert(targets.includes(prefix+article),path+' missing '+article);
 if(path==='/'){
  assert(targets.includes('/en/guides'));
  const nav=staticHtml(html).match(/<header>.*?<nav\b[^>]*>(.*?)<\/nav>.*?<\/header>/s)?.[1];
  assert(nav,'missing storefront header navigation');
  assert.deepEqual(links(nav,'/'),['/prices','/guides','/payment','/support']);
  assert.match(nav,/<a href="\/guides"[^>]*>.*?Гайды<\/a>/);
 }
 if(path===prefix+'/guides'){
  const sales=targets.filter(href=>href.includes('/materials/'));
  assert.deepEqual([...new Set(sales)].sort(),active.map(key=>prefix+material(key)).sort(),path+' material links');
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
 const prefix=prefixOf(path),plain=path.slice(prefix.length);
 assert.equal(knownLanding(path),path);
 assert.equal(attr(tags(clean,'html')[0],'lang'),prefix?'en':'ru');
 const alternates=tags(head,'link').filter(tag=>attr(tag,'rel')==='alternate'&&attr(tag,'hreflang'));
 assert.deepEqual(tags(head,'link').filter(tag=>attr(tag,'type')==='application/rss+xml').map(tag=>attr(tag,'href')),[origin+prefix+'/guides/feed.xml']);
 assert.deepEqual(alternates.map(tag=>[attr(tag,'hreflang'),attr(tag,'href')]),[['ru',origin+plain],['en',origin+'/en'+plain]]);
 assert(links(html,path).includes(prefix?plain:'/en'+plain),path+' missing language switch');
 const nodes=Array.from(html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g),m=>JSON.parse(m[1]));
 assert.equal(nodes[0].inLanguage,prefix?'en':'ru');
 if(plain!=='/guides'){
  const crumbs=nodes.find(o=>o['@type']==='BreadcrumbList')?.itemListElement;
  assert.equal(crumbs?.[0].item,origin+prefix+'/guides');
  assert.equal(crumbs?.at(-1).item,origin+path);
 }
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
 const titles=new Set(),available=localized([...free,...active.map(material)]);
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
  const prefix=prefixOf(path),plain=path.slice(prefix.length);
  if(plain==='/guides')checkIndex(page.text,path,active);
  else if(paths.includes(plain))checkArticle(page.text,path,active);
  else{
   const key=path.split('/').pop();
   const expected='/#study-'+key+'/'+productId(key);
   if(prefix)assert.match(page.text,/The PDF and checkout are in Russian/);
   assert(links(page.text,path).includes(prefix+'/guides#pdf'));
   assert(links(page.text,path).includes(prefix+[...examples.keys()].find(p=>examples.get(p)===key)));
   const purchases=links(page.text,path).filter(href=>href.includes('#study-'));
   assert.deepEqual([...new Set(purchases)],[expected],path+' must open just its own product');
  }
 }
 assert.equal(titles.size,available.length,'each page has its own title');
 for(const key of keys.filter(key=>!active.includes(key))){
  for(const prefix of languages){
   for(const agent of agents)await call(prefix+material(key),404,'GET',agent);
   await call(prefix+material(key),404,'HEAD');
  }
 }
 const sitemap=await samePage('/sitemap.xml');
 assert.match(sitemap.headers.get('content-type')||'',/^(application|text)\/xml\b/i);
 const urls=Array.from(sitemap.text.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi),m=>m[1]);
 assert.deepEqual(urls.sort(),['/','/prices','/payment','/support',...available].map(path=>origin+path).sort());
 for(const [,block] of sitemap.text.matchAll(/<url>(.*?)<\/url>/g)){
  const page=block.match(/<loc>(.*?)<\/loc>/)[1].slice(origin.length).replace(/^\/en\//,'/');
  if(['/','/prices','/payment','/support'].includes(page)){assert.equal(tags(block,'xhtml:link').length,0);continue}
  assert.deepEqual(tags(block,'xhtml:link').map(t=>[attr(t,'hreflang'),attr(t,'href')]),[['ru',origin+page],['en',origin+'/en'+page]]);
 }
}
try{
 const publicHome=await (await worker.fetch(new Request('https://murr.ac/'),{})).text();
 const head=publicHome.split('</head>')[0];
 assert(head.includes('<link rel="canonical" href="https://murr.ac/">'));
 assert(head.includes('<meta name="description"'));
 assert.deepEqual(JSON.parse(head.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1]),{
  '@context':'https://schema.org','@type':'WebSite',name:'Murr',url:'https://murr.ac/'
 });
 for(const tag of ['google-site-verification','yandex-verification']){
  assert.equal(head.split('name="'+tag+'"').length,2);
  assert(!(await (await worker.fetch(new Request('https://example.test/'),{})).text()).includes(tag));
 }
 await start('public');
 assert.match((await call('/team-cost.js')).text,/function teamCost/);
 await checkPages([]);
 for(const prefix of ['', '/en']){
  const path=prefix+'/guides/feed.xml';
  const feed=await samePage(path);
  assert.match(feed.headers.get('content-type'),/^application\/rss\+xml/);
  assert.equal(tags(feed.text,'item').length,paths.length);
  await call(path,200,'HEAD');
  for(const p of [prefix+'/guides',prefix+'/guides/claude-projects']){
   const redir=await call(p+'/?utm_source=x',308);
   assert.equal(redir.headers.get('location'),p+'?utm_source=x');
  }
  const missing=await call(prefix+'/guides/missing/',404);
  assert.equal(missing.headers.get('x-robots-tag'),'noindex');
  assert(links(missing.text,prefix+'/guides/missing/').includes(prefix+'/guides'));
 }
 for(const path of localized(['/guides/no-such-guide','/materials/cp','/materials/unknown'])){
  for(const method of ['GET','HEAD'])await call(path,404,method);
 }
 const robots=(await samePage('/robots.txt')).text;
 assert.equal(/^Sitemap:\s*(\S+)/im.exec(robots)?.[1],origin+'/sitemap.xml');
 assert.doesNotMatch(robots,/^Disallow:\s*\/\s*$/im);
 for(const path of ['/login','/api/me'])assert.match((await call(path)).headers.get('x-robots-tag')||'',/\bnoindex\b/i,path);
 for(const path of ['/copy-example.js','/campaign-math.js'])new Function((await call(path)).text);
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
   insert.run(productId(key),entry.name,entry.note,key==='support'?'manual':'auto');
   if(key!=='support')file.run('SECRET_FILE_ID_'+key,productId(key),key+'.pdf',sample.length,new Date().toISOString(),sample);
  }
  // The import only binds a unique signature. A duplicate cannot be guessed.
  const original=studyLinks.find(s=>s.hash==='study-support');
  insert.run('sku-duplicate',original.name,original.note,'manual');
  await stop();await start('public');
  await checkPages(['tables','code']);
  db.exec("DELETE FROM murr_products WHERE id='sku-duplicate'");
  await stop();await start('public');
  await checkPages(keys,true);
  db.exec("UPDATE murr_products SET available=0 WHERE id='sku-tables'; UPDATE murr_products SET name='Renamed',note='SECRET_NOTE',price_cents=735 WHERE id='sku-code'");
  await stop();await start('public');
  await checkPages(['code','support']);
  assert.match((await call('/en/materials/code')).text,/7\.35 USDT/);
  assert.match((await call('/materials/code')).text,/7,35 USDT/);
  db.exec("UPDATE murr_products SET period='month' WHERE id='sku-support'");
  await checkPages(['code']);
  db.exec("UPDATE murr_products SET available=1 WHERE id='sku-tables'; UPDATE murr_products SET period='once',max_qty=2 WHERE id='sku-support'");
  await checkPages(['tables','code']);
  db.exec("UPDATE murr_products SET max_qty=1 WHERE id='sku-support'");
  await checkPages(keys);
  db.exec("DELETE FROM murr_products WHERE id='sku-support'");
  insert.run('sku-namesake',original.name,original.note,'manual');
  await stop();await start('public');
  await checkPages(['tables','code']);
  assert.equal(db.prepare("SELECT product_id FROM murr_guide_products WHERE slug='support'").get().product_id,'sku-support');
 }finally{db.close()}
 await stop();
 await start('private');
 const closed=(await samePage('/robots.txt')).text;
 assert.match(closed,/^Disallow:\s*\/\s*$/im);
 assert.doesNotMatch(closed,/^Sitemap:/im);
 for(const path of ['/prices','/payment','/support','/visual/store.png','/sitemap.xml','/guides/feed.xml','/en/guides/feed.xml','/team-cost.js','/examples/duplicates.csv','/books-demo.js',...localized([...free,...keys.map(material)])]){
  for(const agent of agents)await call(path,[401,404],'GET',agent);
  await call(path,[401,404],'HEAD');
 }
 console.log('PASS bilingual guides, stable product links after rename, removed and ambiguous items, crawl parity, canonicals, language alternates, breadcrumbs, sitemap and private mode');
}finally{await stop();rmSync(dir,{recursive:true,force:true})}
