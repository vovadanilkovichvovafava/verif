import assert from 'node:assert/strict';
import {guideMap,guidePage,studyLinks} from '../app/guides.mjs';
import {auditPages} from '../app/seo-audit.mjs';

const base='https://murr.ac';
async function snapshot(products){
 const db={
  prepare:()=>({bind:()=>null}),
  batch:async()=>[{results:products.map(({hash})=>({slug:hash.slice(6),id:hash,price_cents:1299}))}]
 };
 const xml=await guideMap(base,db);
 const paths=Array.from(xml.matchAll(/<loc>(.*?)<\/loc>/g),m=>new URL(m[1]).pathname)
   .filter(path=>/^\/(?:en\/)?(?:guides|materials)(?:\/|$)/.test(path));
 return Promise.all(paths.map(async path=>Object.freeze({path,status:200,robots:'',html:await guidePage(path,base,db)})));
}
const full=await snapshot(studyLinks),free=await snapshot([]);
assert.equal(full.length-free.length,studyLinks.length*2);
assert(full.length>=32);
for(const pages of [full,free]){
 const report=auditPages(base+'/',Object.freeze(pages));
 assert.deepEqual(report.map(r=>r.path),pages.map(p=>p.path));
 for(const row of report){
  assert.deepEqual(row.issues,[],row.path);
  assert(row.incoming>0&&row.title,row.path);
 }
}
assert.deepEqual(auditPages(base,[]),[]);
const page=path=>full.find(p=>p.path===path);
const path='/guides/claude-excel-ads';
const change=(key,values)=>full.map(p=>p.path===key?{...p,...values}:p);
const changed=values=>auditPages(base,change(path,values));
const self=report=>report.find(r=>r.path===path);
const original=page(path).html;
const broken=original.replace(/<title>.*?<\/title>/,'<title>  </title>')
 .replace(/<h1>.*?<\/h1>/,'<h1><span> </span></h1>')
 .replace(/<meta name="description"[^>]+>/,'<meta content="noindex,follow" name="Googlebot">')
 .replace(/<link rel="canonical"[^>]+>/,'<link href="https://elsewhere.test/" rel="canonical">')
 .replace('hreflang="en"','hreflang="ru"');
const issues=self(changed({html:broken})).issues.join(' ');
for(const item of ['title','H1','описания','canonical','noindex','hreflang en','hreflang ru'])assert(issues.includes(item),item);
assert.match(self(changed({robots:'googlebot: none'})).issues.join(' '),/noindex/);
assert.deepEqual(self(changed({robots:'index, follow'})).issues,[]);
const failed=changed({status:404,html:'not found'});
assert.deepEqual(self(failed).issues,['Код HTTP 404']);
assert(failed.find(r=>r.path==='/guides').issues.some(m=>m.includes(path)));
assert(failed.find(r=>r.path==='/en'+path).issues.some(m=>m.includes('перевод')));
assert.deepEqual(self(changed({status:0,html:null})).issues,['Страница недоступна']);
const titleClash=changed({html:original.replace(/<title>.*?<\/title>/,page('/guides').html.match(/<title>.*?<\/title>/)[0])});
assert.equal(titleClash.filter(r=>r.issues.some(i=>i.includes('Повтор title'))).length,2);

// Only real source-to-target links count. Distinct fragments and tracking
// parameters on the same page must not inflate incoming or trigger requests.
const extras=`<script>"<a href='/guides/fake'>"</script><!-- <h1>More</h1> -->
<a href="https://other.test/guides/nowhere">External</a>
<a href="mailto:test@example.test">Contact</a>
<a href="/guides?utm_source=x#practice">A</a>
<a href='/guides'>B</a><a href="${path}?source=internal">Self</a>`;
assert.deepEqual(changed({html:original+extras}),auditPages(base,full));
const badLinks=self(changed({html:original+
 '<a href="/en/materials/missing">EN</a><a href="missing?utm_source=x">RU</a><a href="#bad">Fragment</a>'})).issues;
for(const item of ['/en/materials/missing','/guides/missing','#bad'])assert(badLinks.some(i=>i.endsWith(item)),item);

// Incoming links from a translation or an isolated pair do not provide a path
// from the local guide index.
const isolated=full.map(p=>p.path.startsWith('/guides')||p.path.startsWith('/materials')
 ?{...p,html:p.html.replaceAll('href="'+path+'"','href="/guides"')}
 :p);
const orphan=self(auditPages(base,isolated));
assert(orphan.incoming>0);
assert(orphan.issues.includes('Нет пути из справочника /guides'));
console.log('PASS offline SEO audit, bilingual guides, PDF availability, HTTP and robots, titles, canonical, hreflang, link counts and reachability');
