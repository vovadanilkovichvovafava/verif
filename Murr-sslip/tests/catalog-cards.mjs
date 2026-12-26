// Exercise the shop's real card renderer and guest actions without a network or a live database.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {runInNewContext,Script} from 'node:vm';
import worker from '../app/worker.mjs';
import {offers,offerSections,combineOffers,protection} from '../app/offers.mjs';

const origin='https://store.invalid';
const file=async path=>{
 const r=await worker.fetch(new Request(origin+path),{});
 assert.equal(r.status,200,path);
 return r.text();
};
const js=await file('/app.js'),css=await file('/style.css');
new Script(js);
const fixture=(id,brand,period)=>({
 id,brand,period,name:'Товар '+id+' <A&B>',note:'Кратко <script>',body:'Описание <script>',
 features:['Проверка <script>'],section:'test',price:21.75,min:1,max:1,available:true,image:'',auto:false
});
assert.deepEqual(offers.map(p=>p.brand).sort(),['chatgpt','pay-chatgpt','pay-claude']);
assert.ok(offers.every(p=>p.inquiry&&p.price===null&&p.available));
for(const p of offers){
 const priced={...p,id:'alternative',name:p.name.toUpperCase(),inquiry:false,price:8,available:false};
 const result=combineOffers([priced]);
 assert.ok(!result.some(item=>item.id===p.id),'keep disabled products hidden');
 assert.ok(result.includes(priced));
}
assert.equal(protection(fixture('file','claude','once')),'');
assert.equal(protection(fixture('file','chatgpt','once')),'');
assert.match(protection(fixture('gpt','chatgpt','month')),/replacement/);
const plans=combineOffers([
 fixture('cp','claude','month'),
 {...fixture('pdf','','once'),auto:true,name:'PDF о Claude и ChatGPT'},
 fixture('other','','month')
]);
const guest={account:false,admin:false,email:'guest@murr.invalid',plans,orders:[],favorites:[],sections:offerSections};
const nodes=new Map();
function querySelector(key){
 if(!nodes.has(key))nodes.set(key,{value:'',open:false,hidden:false,innerHTML:'',parentElement:{},
  addEventListener(){},setAttribute(){},contains(){return false},focus(){},animate(){},scrollIntoView(){},
  classList:{toggle(){},add(){},remove(){}},showModal(){this.open=true},close(){this.open=false}});
 return nodes.get(key);
}
const calls=[];
async function fakeFetch(path,{method='GET'}={}){
 calls.push([path,method]);
 if(path==='/api/me'&&method==='GET')return Response.json(guest);
 if(path==='/api/support?open=1'&&method==='GET')return Response.json({messages:[],unread:0});
 if(path==='/api/visit')return Response.json({again:false});
 assert.fail('Unexpected storefront call '+method+' '+path);
}
const start=js.indexOf('const initial=loadMe()');
assert.ok(start>0,'Run the production script up to shop startup');
const ui=runInNewContext(js.slice(0,start)+`
 const initial=loadMe().then(catalog);
 ({initial,catalog,detail,ad,price,checkout,run,cartState:()=>cart.slice()});
`,{
 document:{querySelector,querySelectorAll:()=>[],addEventListener(){}},
 sessionStorage:{getItem:()=>JSON.stringify(offers.map(p=>({id:p.id,qty:1}))),setItem(){}},
 navigator:{},window:{addEventListener(){}},location:{hash:''},fetch:fakeFetch,
 matchMedia:()=>({matches:false}),setTimeout(){},clearTimeout(){},setInterval(){},addEventListener(){}
});
await ui.initial;
assert.equal(ui.cartState().length,0,'inquiries cannot be restored from an old cart');
const cards=querySelector('#cards').innerHTML.match(/<article\b[\s\S]*?<\/article>/g)||[];
assert.equal(cards.length,plans.length);
assert.equal(new Set(plans.map(p=>p.id)).size,plans.length);
querySelector('#query').value='PDF';
ui.catalog();
assert.ok(querySelector('#cards').innerHTML.includes('data-id="pdf"'));
assert.doesNotMatch(querySelector('#cards').innerHTML,/class="[^"]*\breplacement\b/);
querySelector('#query').value='';
ui.catalog();
const panel=()=>querySelector('#panel').innerHTML;
const action=(a,id)=>ui.run({dataset:{a,id}});
await action('add','cp');
assert.equal(ui.cartState().length,1);
ui.checkout();
assert.match(panel(),/data-a="join"/);
assert.doesNotMatch(panel(),/data-a="submit"/);
await action('remove','cp');
assert.equal(ui.cartState().length,0);

// The API must reject a direct guest order even if someone bypasses the disabled checkout path.
const reads=[];
const DB={prepare(sql){reads.push(sql);return {bind(){return this}}},async batch(statements){return statements.map(()=>({results:[]}))}};
const guestOrder=await worker.fetch(new Request(origin+'/api/orders',{
 method:'POST',headers:{origin,'content-type':'application/json','oai-authenticated-user-id':'guest-fixture','oai-authenticated-user-email':guest.email},
 body:JSON.stringify({requestId:randomUUID(),items:[{id:'cp',qty:1}],total:21.75,method:'sbp'})
}),{DB});
assert.equal(guestOrder.status,403);
assert.match((await guestOrder.json()).error,/войдите в аккаунт/i);
assert.ok(reads.every(sql=>!/(?:INSERT|UPDATE|DELETE)\b/i.test(sql)));

assert.ok(/\.replacement\b/.test(css),'missing .replacement styles');
assert.ok(/case ['"]quote['"]/.test(js),'missing inquiry action');
for(const p of plans){
 const card=cards.find(html=>html.includes('data-id="'+p.id+'"'));
 assert.ok(card,'card missing for '+p.id);
 ui.detail(p.id);
 const detail=panel();
 for(const markup of [card,detail]){
  assert.doesNotMatch(markup,/<script>|<A&B>/);
  if(['cp','chatgpt','pay-claude','pay-chatgpt'].includes(p.id)){
   assert.match(markup,/class="[^"]*\breplacement\b/);
   for(const re of [/бесплатно/i,/замен/i,/Murr/,/блокиров/i])assert.match(markup,re,p.id+' '+re);
  }else assert.doesNotMatch(markup,/class="[^"]*\breplacement\b/);
 }
 for(const markup of [card,detail,ui.ad(p),ui.ad(p,true)]){
  assert.ok(markup.includes('data-a="'+(p.inquiry?'quote':'add')+'"'));
  assert.ok(!markup.includes('data-a="'+(p.inquiry?'add':'quote')+'"'));
 }
 if(p.inquiry){
  for(const html of [card,detail,ui.price(p)])assert.doesNotMatch(html,/21[.,]75|\$0\b|>null<|>undefined<|NaN/);
  assert.match(ui.price(p),/По запросу/);
  assert.match(card,/Уточнить цену/);
  assert.match(detail,/номер заказа/i);
  assert.doesNotMatch(detail,/парол|логин|коды (входа|подтверждения)/i);
  if(p.brand.startsWith('pay-')){
   assert.ok(detail.includes('В '+p.name.slice('Оплата '.length)+' вы входите сами.'));
   assert.match(detail,/подключить или продлить/);
  }
  await action('add',p.id);
  assert.equal(ui.cartState().length,0,'inquiries cannot enter the cart');
  querySelector('#chatbox').value='';
  await action('quote',p.id);
  assert.match(panel(),/id="chatbox"/);
  assert.ok(querySelector('#chatbox').value.includes(p.name));
  assert.equal(ui.cartState().length,0);
 }else assert.match(ui.price(p),/21[.,]75/);
}
assert.ok(!calls.some(([url,method])=>url==='/api/orders'||url==='/api/support'&&method==='POST'));
console.log('PASS guest cards, details, replacement terms, price inquiries and disabled guest orders');
