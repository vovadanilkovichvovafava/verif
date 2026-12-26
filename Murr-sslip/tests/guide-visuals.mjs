// Test the actual editorial art and its rendered, language-specific metadata.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {guideMap,guidePage} from '../app/guides.mjs';
const origin='https://murr.test';
const DB={
  prepare:()=>({bind:()=>({})}),
  batch:async()=>[{results:['tables','code','support'].map(slug=>({slug,id:slug,price_cents:900}))}]
};
const map=await guideMap(origin,DB);
const seen=new Map();
const checkPng=path=>{
  const data=readFileSync(new URL('../app'+path,import.meta.url));
  assert.equal(data.subarray(0,8).toString('hex'),'89504e470d0a1a0a',path);
  assert.equal(data.readUInt32BE(16),1200,path);
  assert.equal(data.readUInt32BE(20),630,path);
};
for(const [,url] of map.matchAll(/<loc>(.*?)<\/loc>/g)){
  const path=new URL(url).pathname;
  if(!/^\/(en\/)?(guides|materials)(\/|$)/.test(path))continue;
  const html=await guidePage(path,origin,DB);
  const diagram=html.match(/<img class="lesson-graphic" src="(\/visual\/[a-z-]+\.png)" width="1200" height="630" alt="([^"]+)">/);
  assert(diagram,path);
  const [,img,alt]=diagram;
  assert(html.includes('property="og:image" content="'+origin+img+'"'),path);
  assert(html.includes('name="twitter:image" content="'+origin+img+'"'),path);
  assert(html.includes('name="twitter:card" content="summary_large_image"'),path);
  assert(html.includes('rel="icon" href="/icon-192.png"'),path);
  assert(html.includes('property="og:image:alt" content="'+alt+'"'),path);
  const schema=JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
  assert.equal(schema.image,origin+img,path);
  if(!seen.has(img))seen.set(img,new Set());
  seen.get(img).add(alt);
  checkPng(img);
}
for(const [img,labels] of seen)assert.equal(labels.size,2,img);
assert(seen.size>=16);
checkPng('/visual/store.png');
console.log('PASS '+seen.size+' diagrams, localized alt, visible images, PNG dimensions, JSON-LD and social previews');
