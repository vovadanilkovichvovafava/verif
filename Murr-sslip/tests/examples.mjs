import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {booksDemoScript,costScript,duplicatesCsv,guidePage} from '../app/guides.mjs';

const db={prepare:()=>({bind:()=>({})}),batch:async()=>[{results:[]}]};
const page=(slug,lang='ru')=>guidePage((lang==='en'?'/en':'')+'/guides/'+slug,'https://example.test',db);
const csv=await page('claude-csv-duplicates');
assert.match(csv,/href="\/examples\/duplicates.csv" download/);
const [headers,...rows]=duplicatesCsv.trim().split('\r\n');
assert.equal(headers,'id,quantity,unit_price,total');
assert.equal(rows.length,5);
const sum=list=>list.reduce((total,row)=>{
  const [id,count,price,amount]=row.split(',');
  assert.match(id,/^[A-Z]\d\d$/);assert.equal(Number(amount),Number(count)*Number(price));
  return total+Number(amount);
},0);
const unique=[...new Set(rows)],confirmed=sum(unique.filter(row=>!row.startsWith('B02,')));
assert.deepEqual([sum(rows),sum(unique),confirmed],[102,78,48]);
assert.deepEqual(unique.filter(row=>row.startsWith('B02,')).map(row=>confirmed+sum([row])),[58,68]);
const support=await page('claude-login-support');
for(const id of ['13189465','9015913'])assert(support.includes('https://support.claude.com/ru/articles/'+id+'-'));
assert(support.includes('https://status.claude.com/'));

for(const lang of ['ru','en']){
 const en=lang==='en';
 const code=await page('claude-code-first-project',lang);
 if(en){
  assert.match(await page('claude-csv-duplicates',lang),/href="\/examples\/duplicates.csv" download/);
  assert.match(await page('claude-login-support',lang),/https:\/\/support.claude.com\/en\/articles\/9015913/);
 }
 assert.match(code,/<script defer src="\/books-demo.js"><\/script>/);
 const nodes=Object.fromEntries([...code.matchAll(/ id="(book[^"]+)"/g)].map(([,id])=>[id,{
   value:'',addEventListener(type,fn){this[type]=fn},focus(){this.focused=true}
 }]));
 const list=code.match(/<ul id="book-list">([\s\S]*?)<\/ul>/)[1];
 const books=nodes['book-list'].children=[...list.matchAll(/<li>(.*?)<\/li>/g)].map(([,html])=>{
   const parts=Object.fromEntries([...html.matchAll(/<(\w+)>([^<]+)<\/\1>/g)].map(([,tag,textContent])=>[tag,{textContent}]));
   return {querySelector:tag=>parts[tag]};
 });
 const document={documentElement:{lang},getElementById:id=>nodes[id]};
 runInNewContext(booksDemoScript,{document});
 const check=expected=>{
   assert.deepEqual(books.flatMap((book,i)=>book.hidden?[]:[i]),expected);
   assert.equal(nodes['book-count'].textContent,en?'Showing '+expected.length+' of 3':'Показано '+expected.length+' из 3');
   assert.equal(nodes['book-empty'].hidden,expected.length>0);
 };
 const search=value=>{nodes['book-query'].value=value;nodes['book-query'].input()};
 const filter=value=>{nodes['book-status'].value=value;nodes['book-status'].change()};
 assert.equal(nodes.bookshelf.hidden,false);
 const reading=en?'Reading':'Читаю',author=en?' GRO ':'  РОЩ ';
 check([0,1,2]);filter(reading);check([0,2]);search(author);check([0]);filter('');check([0,1]);
 filter(reading);check([0]);filter(en?'To read':'В планах');search(en?'garden':'сад');check([1]);search(en?'sea':'море');check([]);
 nodes['book-clear'].click();check([0,1,2]);assert.equal(nodes['book-query'].focused,true);

 const team=await page('claude-team-seats',lang);
 assert.match(team,/src="\/team-cost.js"/);
 for(const id of ['estimate','totals','standard','premium'])assert(team.includes('id="'+id+'"'));
 nodes.estimate={addEventListener(type,fn){this[type]=fn}};
 nodes.totals={};nodes.standard={valueAsNumber:4};nodes.premium={valueAsNumber:1};
 runInNewContext(costScript,{document});
 assert.equal(nodes.estimate.hidden,false);
 assert.match(nodes.totals.textContent,en?/Monthly payment — \$225/:/Ежемесячный платёж — \$225/);
 assert.match(nodes.totals.textContent,en?/Annual savings — \$540/:/Экономия за год — \$540/);
 nodes.standard.valueAsNumber=0;nodes.estimate.input();
 assert.match(nodes.totals.textContent,en?/2 to 150 seats/:/от 2 до 150 мест/);
}
console.log('PASS educational CSV, support links, book filters and Team calculator in both languages');
