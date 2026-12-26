import assert from 'node:assert/strict';
import {readPositions,comparePositions,sortPositions,positionsPage,positionsScript} from '../app/seo-positions.mjs';
import {runInNewContext} from 'node:vm';
const en='Top queries,Clicks,Impressions,CTR,Position\r\n';
const ru='Популярные запросы;Клики;Показы;CTR;Позиция\n';
const current=readPositions('\uFEFF'+en+'"claude, ""csv""",2,20,10%,4.3\r\n"код\nпример",8,"2,000",0.4%,8.6\r\nthird,0,1,0%,11');
const earlier=readPositions(ru+'"claude, ""csv""";1;10;10%;7,5\n"код\nпример";2;1 000;0,2%;6,5\nold;0;1;0%;9');
const out=comparePositions(current,earlier);
assert.equal(current.kind,'queries');
assert.equal(out.length,4);
assert.deepEqual(out.map(r=>r.delta),[3.2,-2.1,null,null]);
assert.equal(out[1].next.ctr,0.4);
assert.equal(out[1].old.views,1000);
assert.equal(out[3].next,undefined);
assert.equal(sortPositions(out,'delta',1)[0].delta,-2.1);
assert.equal(sortPositions(out,'views',-1)[0].next.views,2000);
assert.equal(sortPositions(out,'position',1)[0].name,'claude, "csv"');
assert.equal(sortPositions(out,'position',1).at(-1).next,undefined);
assert.equal(comparePositions(current).every(r=>r.delta===null),true);
assert.equal(readPositions(en).rows.size,0);
assert.equal(readPositions('Страницы с лучшими показателями,Клики,Показы,CTR,Позиция\nhttps://murr.ac/guides,1,3,"33,33%","2,9"').rows.get('https://murr.ac/guides').position,2.9);
const pages=readPositions('Top pages\tImpressions\tAverage position\tClicks\nhttps://murr.ac/materials/code\t12\t3\t0\nhttps://murr.ac/admin\t3\t2\t1\nhttps://elsewhere.test/guides\t20\t6\t5');
assert.equal(pages.kind,'pages');assert.equal(pages.rows.size,1);assert.equal(pages.skipped,2);
const subscriptions=readPositions('Top pages\tImpressions\tAverage position\tClicks\n'+['/claude/pro','/claude/max','/claude/ultra','/en/claude/pro','/claude/admin'].map(path=>'https://murr.ac'+path+'\t12\t3\t0').join('\n'));
assert.deepEqual([...subscriptions.rows.keys()],['https://murr.ac/claude/pro','https://murr.ac/claude/max','https://murr.ac/claude/ultra']);
assert.equal(subscriptions.skipped,2);
assert.throws(()=>comparePositions(current,pages),/одного типа/);
for(const invalid of ['','not a csv',en+'"unclosed',en+'q,1,3,6%,abc',en+'q,1,3,4%,4\nq,2,7,10%,3',en+'q,1,2',en+'q,1,2,50%,1,2'])assert.throws(()=>readPositions(invalid));
assert.match(positionsPage(),/src="\/admin\/seo\/import.js"/);
assert.doesNotMatch(positionsScript,/innerHTML|outerHTML|eval\(|document\.write|localStorage|sessionStorage|fetch\(|XMLHttpRequest|sendBeacon/);

// Exercise the actual browser script on a small in-memory DOM, including reset and error states.
class Node {
 constructor(){this.children=[];this.files=[];this.value='';this.textContent=''}
 append(child){this.children.push(child)}
 replaceChildren(){this.children=[]}
 addEventListener(event,cb){this['on'+event]=cb}
}
const nodes=new Map();
const get=id=>{if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id)};
const document={getElementById:get,querySelectorAll:()=>[],createElement:()=>new Node()};
runInNewContext(positionsScript,{document,URL,Intl});
assert(get('results').hidden);
const file=txt=>[{text:async()=>txt,size:txt.length}];
get('current').files=file(en+'<img src=x onerror=alert()>,8,20,40%,7');
get('earlier').files=file(ru+'<img src=x onerror=alert()>;2;10;20%;8,5');
await get('current').onchange();
assert(!get('results').hidden);
assert.equal(get('body').children[0].children[0].textContent,'<img src=x onerror=alert()>');
assert.match(get('body').children[0].children.at(-1).textContent,/↑ 1,5/);
get('filter').value='missing';get('filter').oninput();assert.equal(get('body').children.length,0);
get('current').files=file('invalid');await get('current').onchange();assert(get('results').hidden);assert.match(get('notice').textContent,/таблицу/);
get('current').files=[];get('earlier').files=[];get('clear').onclick();assert(get('results').hidden);
console.log('PASS SEO positions, local CSV comparison, EN/RU imports, safe rendering and missing periods');
