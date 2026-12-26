import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {claudeRoutes,claudePage,claudeCSS,liveClaudePaths} from '../app/claude-pages.mjs';

import {guideMap,knownLanding,pageNames} from '../app/guides.mjs';
const origin='https://store.example.test';
const sql=new DatabaseSync(':memory:');
const db={
 prepare(query){
  const stmt=sql.prepare(query);
  return {bind:(...args)=>()=>({results:stmt.all(...args)})};
 },
 batch(queries){return queries.map(run=>run())}
};
const entries=[
 ['/claude/pro','Claude Pro','cp',2999,'claude-pro.webp','как минимум в пять раз'],
 ['/claude/max','Claude Max','cm',11000,'claude-max.webp','в пять раз'],
 ['/claude/ultra','Claude Ultra','cu',21900,'claude-ultra.webp','только для подтверждённых аккаунтов']
];
const paths=entries.map(([path])=>path);
const structured=html=>[...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1]));
try{
 const publicPaths=async()=>[...(await guideMap(origin,db)).matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>new URL(m[1]).pathname);
 const empty=await publicPaths();
 assert.ok(empty.includes('/guides')&&empty.includes('/prices'));
 assert.equal(empty.filter(path=>path.startsWith('/claude/')).length,0);
 await assert.rejects(guideMap(origin,{prepare(){throw Error('Database offline')}}),/Database offline/);
 sql.exec(`CREATE TABLE murr_products (
  id TEXT PRIMARY KEY, name TEXT, note TEXT, price_cents INTEGER,
  min_qty INTEGER, max_qty INTEGER, available INTEGER, period TEXT,
  brand TEXT, position INTEGER, internal TEXT
 )`);
 const add=sql.prepare("INSERT INTO murr_products VALUES (?,?, 'Product note', ?,1,1,1,'month','claude',1,'private-test-marker')");
 assert.deepEqual([...claudeRoutes],entries.map(([path,name])=>[path,name]));
 assert.deepEqual(await liveClaudePaths(null),[]);
 assert.equal(await claudePage('/claude/pro',origin,db),null);
 for(const path of ['/claude/other','/claude/pro/','/claude/Pro','/claude/__proto__','/prices','/admin']){
  assert.equal(await claudePage(path,origin,{prepare(){throw Error('Unknown routes must not query the database')}}),null);
 }
 add.run('ts','Claude Team Standard',3400);
 assert.deepEqual(await liveClaudePaths(db),[]);
 for(const [,name,id,price] of entries)add.run(id,'Аккаунт с '+name,price);
 assert.deepEqual(await liveClaudePaths(db),paths);
 const mapped=await publicPaths();
 assert.deepEqual(mapped.filter(path=>path.includes('/claude/')),paths);
 assert.ok(mapped.includes('/guides')&&mapped.includes('/en/guides'));
 for(const [path,name] of entries){
  assert.equal(knownLanding(path),path);assert.equal(pageNames.get(path),name);
  assert.equal(knownLanding('/en'+path),null);assert.equal(knownLanding(path+'/admin'),null);
 }
 const titles=new Set(),descriptions=new Set();
 for(const [path,name,id,cents,image,limit] of entries){
  const html=await claudePage(path,origin+'/',db);
  const url=origin+path;
  assert.equal(html.match(/<h1(?:\s|>)/g)?.length,1);
  assert.ok(html.includes('Купить подписку <em>'+name+'</em>'));
  const title=html.match(/<title>(.*?)<\/title>/)?.[1];
  const description=html.match(/<meta name="description" content="([^"]+)"/)?.[1];
  assert.ok(title?.includes(name)&&title.includes('Murr'));
  assert.ok(description?.includes(name)&&description.includes('СБП'));
  titles.add(title);descriptions.add(description);
  assert.equal(html.match(/rel="canonical"/g)?.length,1);
  assert.ok(html.includes('rel="canonical" href="'+url+'"'));
  assert.ok(html.includes('property="og:url" content="'+url+'"'));
  assert.ok(html.includes('property="og:image" content="'+origin+'/visual/'+image+'"'));
  assert.ok(html.includes('src="/visual/'+image+'" width="480" height="270"'));
  assert.ok(html.includes('max-image-preview:large'));
  assert.ok(html.includes('href="/prices" aria-current="page"'));
  assert.ok(html.includes('id="compare" data-plan-name="'+name+'"'));
  assert.ok(html.includes('<option value="'+name+'" selected>'));
  assert.equal(html.match(/ selected>/g)?.length,1);
  for(const href of ['#compare','/#plan/'+id,'/support','/terms','/payment','/style.css','https://claude.com/pricing',...paths.filter(other=>other!==path)]){
   assert.ok(html.includes('href="'+href+'"'),path+' links '+href);
  }
  for(const asset of ['src="/reading.js"','src="/app.js"','id="modal"','id="currency"'])assert.ok(html.includes(asset),asset);
  assert.ok(html.includes('data-usd="'+(cents/100)+'">'+(cents/100).toLocaleString('ru-RU')+' $'));
  assert.ok(html.includes(limit));
  assert.match(html,/регулярно продлеваете подписку на этом же аккаунте через Murr/);
  assert.match(html,/Покупка аккаунта, первый платёж и единоразовая оплата.*права на замену не дают/);
  assert.doesNotMatch(html,/noindex|aggregateRating|reviewCount|private-test-marker|NaN|undefined|<script>alert/);
  const [trail,product]=structured(html);
  assert.equal(trail['@type'],'BreadcrumbList');
  assert.deepEqual(trail.itemListElement.map(item=>item.item),[origin+'/',origin+'/prices',url]);
  assert.equal(product['@type'],'Product');
  assert.equal(product.name,'Аккаунт с '+name);
  assert.equal(product.image,origin+'/visual/'+image);
  assert.equal(product.offers.priceCurrency,'USD');
  assert.equal(product.offers.price,(cents/100).toFixed(2));
  assert.equal(product.offers.url,url);
  assert.equal(product.offers.seller.name,'Murr');
 }
 assert.equal(titles.size,3);
 assert.equal(descriptions.size,3);
 assert.match(claudeCSS,/@media\(max-width:760px\)/);
 const hostile='Claude Pro <&"</script><script>alert(1)</script>';
 sql.prepare("UPDATE murr_products SET price_cents=4250, name=? WHERE id='cp'").run(hostile);
 const updated=await claudePage('/claude/pro',origin,db);
 assert.match(updated,/data-usd="42.5">42,5 \$/);
 assert.doesNotMatch(updated,/<script>alert|29,99/);
 assert.ok(updated.includes('&lt;&amp;&quot;&lt;/script&gt;'));
 assert.equal(structured(updated)[1].name,hostile);
 assert.equal(structured(updated)[1].offers.price,'42.50');
 sql.exec("UPDATE murr_products SET available=0 WHERE id='cm'");
 assert.deepEqual(await liveClaudePaths(db),['/claude/pro','/claude/ultra']);
 assert.equal(await claudePage('/claude/max',origin,db),null);
 assert.deepEqual((await publicPaths()).filter(path=>path.startsWith('/claude/')),['/claude/pro','/claude/ultra']);
 assert.doesNotMatch(await claudePage('/claude/pro',origin,db),/href="\/claude\/max"/);
 for(const change of ["price_cents=0","price_cents=-5","brand='other'","period='once'","min_qty=2, max_qty=2"]){
  sql.exec("UPDATE murr_products SET price_cents=5000,brand='claude',period='month',min_qty=1,max_qty=1 WHERE id='cp'");
  sql.exec("UPDATE murr_products SET "+change+" WHERE id='cp'");
  assert.equal(await claudePage('/claude/pro',origin,db),null,change);
  assert.deepEqual(await liveClaudePaths(db),['/claude/ultra']);
 }
 console.log('PASS Claude landing pages, live catalogue visibility, USD price parity, product and breadcrumb markup, escaping and terms');
}finally{sql.close()}
