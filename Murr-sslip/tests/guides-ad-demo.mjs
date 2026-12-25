// Run the actual client script against the controls emitted by both templates.
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {adDemo,adDemoScript,adDemoCSS} from '../app/guides-ad-demo.mjs';

assert.match(adDemoCSS,/@media/);
assert.doesNotMatch(adDemoScript,/fetch\(|localStorage|innerHTML|sendBeacon|XMLHttpRequest/);
for(const lang of ['ru','en']){
 const html=adDemo(lang==='en');
 assert.match(html,/<script defer src="\/campaign-math.js"><\/script>/);
 assert.doesNotMatch(html,/(?:id|class)="ad-/);
 assert.match(html,/<div id="metrics-results" aria-live="polite"/);
 assert.doesNotMatch(html,/<form|https?:|onclick=/);
 assert(html.includes(lang==='en'?'Check your numbers':'Проверьте свои цифры'));
 const nodes={};
 for(const [,id,attrs] of html.matchAll(/ id="(metrics-[^"]+)"([^>]*)>/g)){
  assert(!nodes[id]);
  const value=attrs.match(/ value="(.*?)"/)?.[1]||'';
  nodes[id]={value,defaultValue:value,hidden:attrs.includes('hidden'),
   setAttribute(key,v){this[key]=v},addEventListener(key,fn){this[key]=fn},focus(){this.focused=true}};
 }
 const get=id=>nodes[id],root=get('metrics-demo'),download=get('metrics-download');
 let blob,saved=0,revoked=0;
 const document={documentElement:{lang},getElementById:get,body:{append(link){assert.equal(link.href,'blob:sample')}},
  createElement(tag){
   assert.equal(tag,'a');
   return {click(){assert.equal(this.download,'murr-campaigns.csv');saved++},remove(){}};
  }};
 const URL={createObjectURL(data){blob=data;return 'blob:sample'},revokeObjectURL(url){assert.equal(url,'blob:sample');revoked++}};
 const rates=i=>[0,1,2,3].map(j=>get('metrics-rate-'+i+'-'+j).textContent.replace(/\s+/g,'').replace(',','.'));
 const edit=(key,value)=>{get('metrics-'+key).value=value;root.input()};
 assert.equal(root.hidden,true);
 runInNewContext(adDemoScript,{document,URL,Blob,setTimeout:fn=>fn()});
 assert.equal(root.hidden,false);
 assert.deepEqual(rates(0),['2%','0.500','5%','10.00']);
 assert.deepEqual(rates(1),['6%','1.000','10%','10.00']);
 assert.deepEqual(rates(2),['2.4%','0.625','6.25%','10.00']);
 edit('1-3','0');
 assert.equal(rates(1)[3],'—');
 assert.equal(rates(2)[3],'16.67');
 edit('1-1','0');edit('1-0','0');
 assert.deepEqual(rates(1),['—','—','—','—']);
 assert.equal(rates(2)[1],'0.833');
 edit('1-2','0,10');edit('0-2','0.20');
 assert.match(get('metrics-totals').textContent,/0[.,]30/);
 download.click();
 assert.equal(saved,1);assert.equal(revoked,1);
 assert.equal(await blob.text(),'campaign,impressions,clicks,spend,purchase\r\nA,9000,180,0.20,9\r\nB,0,0,0.10,0\r\n');
 for(const bad of ['','-1','1e4','1.111','NaN','=1+2','5,3,7','1000000000000','4\n+4']){
  edit('0-2',bad);
  assert.equal(get('metrics-0-2')['aria-invalid'],'true');
  assert.equal(get('metrics-results').hidden,true);
  assert.equal(download.disabled,true);download.click();
  assert.equal(saved,1);assert(get('metrics-error').textContent);
 }
 edit('0-2','12');edit('0-1','12.5');
 assert.equal(download.disabled,true);
 get('metrics-reset').click();
 assert(get('metrics-0-0').focused);
 assert.equal(get('metrics-results').hidden,false);assert.equal(download.disabled,false);
 assert.equal(get('metrics-error').textContent,'');
 assert.deepEqual(rates(2),['2.4%','0.625','6.25%','10.00']);
}
console.log('PASS RU/EN local campaign calculator, weighted totals, validation, zero denominators, CSV export and reset');
