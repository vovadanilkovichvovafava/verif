// Offline checks: everything in the feed must point to a matching public article.
import assert from 'node:assert/strict';
import {guideFeed,guideMap,guidePage} from '../app/guides.mjs';

const origin='https://example.test';
const DB={
  prepare:()=>({bind:()=>({})}),
  batch:async()=>[{results:[{slug:'tables',id:'1',price_cents:900}]}]
};
const map=await guideMap(origin,DB);
const urls=new Map([...map.matchAll(/<url><loc>([^<]+)<\/loc>(.*?)<\/url>/g)]
  .map(([,url,block])=>[url,block.match(/<lastmod>(.*?)<\/lastmod>/)?.[1]]));
assert.equal([...urls.keys()].filter(url=>url.startsWith(origin+'/guides')||url.startsWith(origin+'/en/guides')).length,26);
const seen=new Set();
for(const en of [false,true]){
  const lang=en?'en':'ru',prefix=en?'/en':'',root=prefix+'/guides',feed=root+'/feed.xml';
  const xml=guideFeed(origin,en);
  assert.equal(xml,guideFeed(origin+'/',en));
  assert.match(xml,/^<\?xml version="1.0" encoding="UTF-8"\?>\n<rss version="2.0"/);
  assert.match(xml,/<\/channel>\s*<\/rss>\s*$/);
  assert.doesNotMatch(xml,/&(?!amp;|lt;|gt;|quot;|apos;)|\/materials\/|<script|<pubDate>|<lastBuildDate>/);
  assert(xml.includes('<language>'+lang+'</language>'));
  assert(xml.includes('<link>'+origin+root+'</link>'));
  assert(xml.includes('<atom:link href="'+origin+feed+'" rel="self" type="application/rss+xml"/>'));
  assert(!urls.has(origin+feed));
  const checkHead=html=>{
    assert.equal(html.match(/<link rel="alternate" type="application\/rss\+xml"/g)?.length,1);
    assert(html.split('</head>')[0].includes('href="'+origin+feed+'"'));
    assert(html.includes('property="og:locale" content="'+(en?'en_US':'ru_RU')+'"'));
    assert(html.includes('property="og:locale:alternate" content="'+(en?'ru_RU':'en_US')+'"'));
  };
  const hub=await guidePage(root,origin,DB);
  checkHead(hub);
  assert(hub.includes('<a href="'+feed+'" type="application/rss+xml"'));
  assert.equal(urls.get(origin+root),'2026-12-26');
  const material=prefix+'/materials/tables';
  checkHead(await guidePage(material,origin,DB));
  assert(urls.has(origin+material)&&!urls.get(origin+material));
  const items=[...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)];
  assert.equal(items.length,12);
  for (const [,item] of items){
    const link=item.match(/<link>([^<]+)<\/link>/)[1];
    assert(link.startsWith(origin+root+'/claude-')&&urls.has(link)&&!seen.has(link),link);
    seen.add(link);
    assert(item.includes('<guid isPermaLink="true">'+link+'</guid>'));
    const path=new URL(link).pathname;
    const html=await guidePage(path,origin);
    checkHead(html);
    assert(html.includes('<h1>'+item.match(/<title>([^<]+)<\/title>/)[1]+'</h1>'));
    assert(html.includes('name="description" content="'+item.match(/<description>([^<]+)<\/description>/)[1]+'"'));
    const article=JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
    const old=/claude-(csv-duplicates|code-first-project|login-support|plans|team-seats|identity)$/.test(path);
    assert.equal(article.dateModified,!en&&old?'2026-12-25':'2026-12-26');
    assert.equal(article.dateModified,urls.get(link));
    assert.equal(article.url,link);
  }
}
assert.equal(seen.size,24);
console.log('PASS bilingual RSS, public permalinks, discovery, locales and stable editorial dates');
