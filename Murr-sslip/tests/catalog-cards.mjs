// Exercise the shop's real card renderer and guest actions without a network or a live database.
import assert from 'node:assert/strict';
import {paymentCompare} from '../app/comparison.mjs';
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
assert.deepEqual(offers.map(p=>p.id),['chatgpt','pay-claude','pay-claude-regular','pay-chatgpt','pay-chatgpt-regular']);
assert.ok(offers.every(p=>p.inquiry&&p.price===null&&p.available));
const monthly=(rows,choice,convert)=>paymentCompare(rows,n=>'$'+n,String,choice,convert);
assert.equal(monthly([],'Claude Pro'),'');
assert.equal(monthly(offers.map(p=>p.regular?{...p,available:false}:p),''),'');
assert.match(monthly(offers,'ChatGPT Pro 500'),/разовые платежи дешевле на \$21\..*\$3072.*\$3093/);
const claudeFees=offers.find(p=>p.id==='pay-claude').tiers;
const claudeRegular=offers.find(p=>p.id==='pay-claude-regular').tiers;
assert.deepEqual(claudeFees.map(t=>[t.name.split(' · ')[0],t.amount]),[
 ['Pro',52],['Max',179],['Ultra',339],['Team Standard',59],['Team Premium',257]
]);
assert.deepEqual(claudeRegular.map(t=>[t.name.split(' · ')[0],t.first,t.amount]),[
 ['Pro',55,35],['Max',189,169],['Ultra',355,335],['Team Standard',64,52],['Team Premium',268,256]
]);
assert.match(monthly(offers,'Claude Max'),/экономия \$10\..*\$537.*\$527/);
assert.match(monthly(offers,'Claude Ultra'),/разовые платежи дешевле на \$8\..*\$1017.*\$1025/);
assert.match(monthly(offers,'Claude Team Standard'),/Минимум 2 места/);
assert.match(monthly(offers,'Claude Pro',n=>Math.round(n*1.042)),/экономия \$33\..*\$162.*\$129/);
const plus={
 chatgpt:{name:'Plus',amount:68},
 'pay-chatgpt':{name:'Plus',amount:63},
 'pay-chatgpt-regular':{name:'Plus',first:68,amount:44}
};
for(const p of offers){
 if(plus[p.id]){
  assert.deepEqual(p.tiers.map(t=>t.name),['Plus','Pro 100','Pro 200','Pro 500']);
  assert.deepEqual(p.tiers[0],plus[p.id]);
 }
 const priced={...p,id:'alternative',name:p.name.toUpperCase(),inquiry:false,price:8,available:false};
 const result=combineOffers([priced]);
 assert.ok(!result.some(item=>item.id===p.id),'keep disabled products hidden');
 if(!p.quoteOnly)assert.ok(result.includes(priced));
 else assert.ok(!result.includes(priced));
}
assert.equal(protection(fixture('file','claude','once')),'');
assert.equal(protection(fixture('file','chatgpt','once')),'');
assert.match(protection(fixture('gpt','chatgpt','month')),/replacement/);
const plans=combineOffers([
 fixture('cp','claude','month'),
 {...fixture('pdf','','once'),auto:true,name:'PDF о Claude и ChatGPT'},
 fixture('other','','month')
]);
const guest={account:false,admin:false,email:'guest@murr.invalid',plans,orders:[],favorites:[],sections:offerSections,fx:{currency:'USD',rates:{USD:1,EUR:.9,RUB:90}}};
const nodes=new Map();
function querySelector(key){
 if(key==='.tglink')return null;
 if(!nodes.has(key))nodes.set(key,{value:'',open:false,hidden:false,innerHTML:'',parentElement:{},
  reportValidity(){return true},addEventListener(){},setAttribute(){},contains(){return false},focus(){},animate(){},scrollIntoView(){},
  classList:{toggle(){},add(){},remove(){}},showModal(){this.open=true},close(){this.open=false}});
 return nodes.get(key);
}
const calls=[],paymentRequests=[];
async function fakeFetch(path,{method='GET',body}={}){
 calls.push([path,method]);
 if(path==='/api/me'&&method==='GET')return Response.json(guest);
 if(path==='/api/support?open=1'&&method==='GET')return Response.json({messages:[],unread:0});
 if(path==='/api/account/register'&&method==='POST'){guest.account={login:'customer'};return Response.json({ok:true})}
 if(path==='/api/support'&&method==='POST'){paymentRequests.push(JSON.parse(body));return Response.json({paymentRequest:123})}
 if(path==='/api/visit')return Response.json({again:false});
 assert.fail('Unexpected storefront call '+method+' '+path);
}
const start=js.indexOf('const initial=loadMe()');
assert.ok(start>0,'Run the production script up to shop startup');
const ui=runInNewContext(js.slice(0,start)+`
 const initial=loadMe().then(catalog);
 ({initial,catalog,detail,ad,price,checkout,run,change:usdtFlow.change,typed:usdtFlow.typed,cartState:()=>cart.slice()});
`,{
 document:{querySelector,querySelectorAll:()=>[],addEventListener(){}},
 sessionStorage:{getItem:()=>JSON.stringify(offers.map(p=>({id:p.id,qty:1}))),setItem(){}},
 crypto:{randomUUID},navigator:{},window:{addEventListener(){}},location:{hash:''},fetch:fakeFetch,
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
for(const [query,service] of [
 ['Оплата Claude','claude'],['оплата клод','claude'],['оплата   клауд','claude'],
 ['Оплата ChatGPT','chatgpt'],['оплата гпт','chatgpt'],['Оплата подписки ChatGPT','chatgpt']
]){
 querySelector('#query').value=query;
 ui.catalog();
 const called=[...querySelector('#cards').innerHTML.matchAll(/data-a="payplan" data-id="([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(called,['pay-'+service,'pay-'+service+'-regular'],query);
}
querySelector('#query').value='';
ui.catalog();
const panel=()=>querySelector('#panel').innerHTML;
const action=(a,id)=>ui.run({dataset:{a,id}});
// A guest can create an account or sign in right from the cabinet.
await action('user');
assert.match(panel(),/data-a="newaccount">Создать аккаунт<.*data-a="oldaccount">Войти</);
await action('newaccount');
assert.match(panel(),/id="alogin".*id="apass".*id="aheard".*data-a="signup">Создать аккаунт</);
assert.doesNotMatch(panel(),/к оформлению|и продолжить/);
await action('paylogin');
assert.match(panel(),/data-a="signin">Войти</);
assert.doesNotMatch(panel(),/id="aheard"/);
await action('profile');
assert.match(panel(),/id="aheard"/);
assert.doesNotMatch(panel(),/data-a="newaccount"/);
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
  assert.match(markup,/murr-art art-\d+/);
  if(p.service&&!p.regular){
   assert.match(markup,/Без замены аккаунта/);
   assert.doesNotMatch(markup,/бесплатн|номер заказа/i);
  }else if(p.regular){
   assert.match(markup,/class="[^"]*\breplacement\b/);
   for(const re of [/бесплатно/i,/замен/i,/Murr/,/блокиров/i])assert.match(markup,re,p.id+' '+re);
   assert.match(markup,/Одного платежа недостаточно/);
  }else if(p.id==='cp'||p.id==='chatgpt'){
   assert.match(markup,/Покупка без замены/);
   assert.doesNotMatch(markup,/бесплатн|номер заказа/i);
  }else assert.doesNotMatch(markup,/class="[^"]*\breplacement\b/);
 }
 for(const markup of [card,detail,ui.ad(p),ui.ad(p,true)]){
  assert.ok(markup.includes('data-a="'+(p.inquiry?'payplan':'add')+'"'));
  assert.ok(!markup.includes('data-a="'+(p.inquiry?'add':'payplan')+'"'));
 }
 if(p.inquiry){
  for(const html of [card,detail,ui.price(p)])assert.doesNotMatch(html,/21[.,]75|\$0\b|>null<|>undefined<|NaN/);
  assert.match(ui.price(p),/(?:Plus|Pro) · (?:продление )?\$\d/);
  assert.doesNotMatch(ui.price(p),/(?:^|>|\s)от \$/,'the provider asks for an exact price');
  assert.match(detail,/murr-tiers/);
  if(plus[p.id]){
   for(const markup of [card,detail]){
    assert.doesNotMatch(markup,/\bGo\b/i);
    assert.ok(markup.includes('Plus · '+(p.regular?'продление ':'')+'$'+plus[p.id].amount),p.id+' starting price');
   }
   assert.match(detail,/<th scope="row">Plus<\/th>/);
   if(p.regular)assert.match(card,/Первый платёж \$68\b/);
  }
  if(p.regular)assert.match(detail,/Первый платёж/);
  assert.match(card,/>Купить<\/button>/);
  if(p.regular)assert.match(detail,/номер заказа/i);
  assert.doesNotMatch(detail,/парол|логин|коды (входа|подтверждения)/i);
  assert.match(card,/Поддержка даст все инструкции/);
  if(p.service){
   assert.ok(p.quoteOnly);
   assert.match(detail,/страну выставления счёта/);
   assert.match(detail,/Цена окончательная/);
   assert.doesNotMatch(detail,/налог/i);
   assert.match(detail,p.regular?/Каждое продление подтверждаете отдельно/:/Стоимость выше/);
   assert.ok(detail.includes('data-id="'+p.brand+(p.regular?'':'-regular')+'"'));
   assert.doesNotMatch(detail,/наценка|выпуск карты|17%|25%|минимальн.{0,6}риск/i);
  }
  await action('add',p.id);
  assert.equal(ui.cartState().length,0,'inquiries cannot enter the cart');
  querySelector('#chatbox').value='';
  await action('payplan',p.id);
  assert.match(panel(),/id="payTier"/);
  assert.match(panel(),/USDT · войти или зарегистрироваться/);
  assert.match(panel(),/id="payGo" data-a="topup">Оплатить \d[\d\s]* ₽</);
  assert.doesNotMatch(panel(),/уточнить|подтвердит итог/);
  await action('usdt');
  assert.match(panel(),/Создать аккаунт и продолжить/);
  assert.doesNotMatch(panel(),/id="payEmail"/);
  await action('quote',p.id);
  assert.match(panel(),/id="chatbox"/);
  assert.ok(querySelector('#chatbox').value.includes(p.name));
  if(p.service)assert.match(querySelector('#chatbox').value,/Страну выставления счёта уточню/);
  assert.equal(ui.cartState().length,0);
 }else assert.match(ui.price(p),/21[.,]75/);
}
await action('compare');
assert.match(panel(),/Как выгоднее платить/);
assert.match(panel(),/за три месяца экономия \$31/i);
assert.match(panel(),/Одного платежа недостаточно/);
await action('howcompare','pay-chatgpt-regular');
assert.match(panel(),/value="ChatGPT Plus" selected/);
assert.match(panel(),/экономия \$33/);
await action('products');
assert.match(panel(),/class="compare-grid"/);
// Both the regular cards and the comparison panel use a product's own image first.
await action('vs','pay-claude-regular');
assert.match(panel(),/mark murr-art art-8/);
assert.match(panel(),/mark murr-art art-7/);
assert.match(panel(),/Замена при регулярных продлениях/);
assert.match(panel(),/Без замены аккаунта/);
assert.match(css,/\.hero-cover \.like\{position:absolute/);
guest.plans.push({...fixture('custom','claude','month'),image:'/img/own.webp'});
guest.account={login:'customer'};
guest.balance=100;
guest.reach={};
const legacy={id:'chatgpt',name:'Оплата подписки ChatGPT',qty:1,price:30};
const old={id:'older',name:'Нет в продаже',qty:1,price:12};
const order={id:randomUUID(),history:[],created:'2026-01-30T12:00:00Z',status:'issued',total:30,items:[legacy]};
guest.orders=[order];
await action('user');
assert.doesNotMatch(panel(),/data-a="newaccount"/);
assert.match(panel(),/Оплата подписки ChatGPT/);
assert.match(panel(),/\$30/);
assert.match(panel(),/data-a="quote" data-id="pay-chatgpt">Уточнить цену/);
assert.doesNotMatch(panel(),/data-a="(?:renew|repeat)"|\$0\b/);
await action('repeat',order.id);
assert.equal(ui.cartState().length,0);
await action('renew',order.id);
assert.doesNotMatch(panel(),/data-a="renewgo"/);
await action('vs','custom');
assert.match(panel(),/src="\/img\/own.webp" alt="Товар custom &lt;A&amp;B&gt;"/);
order.items=[old];
order.total=12;
await action('user');
assert.match(panel(),/Нет в продаже/);
assert.doesNotMatch(panel(),/data-a="(?:renew|repeat|quote)"|undefined/);
order.items=[legacy,old,{id:'cp',name:'Claude Pro',qty:1,price:20}];
order.total=62;
await action('user');
assert.match(panel(),/data-a="quote" data-id="pay-chatgpt"/);
assert.match(panel(),/data-a="renew"/);
await action('renew',order.id);
assert.match(panel(),/data-a="renewgo"/);
assert.match(panel(),/data-a="renewchat"/);
assert.match(panel(),/Регулярное продление через поддержку/);
assert.match(panel(),/Один платёж не даёт права на замену/);
assert.match(panel(),/21[.,]75/);
assert.doesNotMatch(panel(),/ChatGPT|Нет в продаже/);
await action('repeat',order.id);
assert.equal(ui.cartState().length,1);
assert.equal(ui.cartState()[0].id,'cp');
assert.ok(!calls.some(([url,method])=>url==='/api/orders'||url==='/api/support'&&method==='POST'));
// Exercise the actual storefront handlers, including the round trip through registration.
guest.account=false;guest.balance=5.5;
await action('checkout');
await action('quickpro','pay-claude');
assert.match(panel(),/52 USDT/);
await action('payplan','pay-claude-regular');
assert.match(panel(),/55 USDT/);
ui.change({id:'payTier',value:'Max'});
ui.change({id:'payPeriod',value:'renew'});
assert.match(panel(),/169 USDT/);
await action('usdt');
assert.match(panel(),/Создать аккаунт Murr/);
querySelector('#alogin').value='customer';
querySelector('#apass').value='example-only';
await action('signup');
assert.match(panel(),/Claude Max · продление/);
assert.match(panel(),/169 USDT/);
assert.match(panel(),/data-private.*payCountry.*payEmail.*payTelegram/);
querySelector('#payCountry').value='Польша';
querySelector('#payEmail').value='client@example.com';
querySelector('#payTelegram').value='client_test';
await action('sendusdt');
assert.equal(paymentRequests.length,1);
const request=paymentRequests[0].crypto;
assert.match(request.requestId,/^[a-f0-9-]{36}$/);
assert.deepEqual(request,{requestId:request.requestId,id:'pay-claude-regular',tier:'Max',renew:true,qty:1,country:'Польша',amount:169,email:'client@example.com',telegram:'@client_test'});
assert.match(panel(),/Заявка № 123/);
assert.doesNotMatch(panel(),/client_test|client@example/);
await action('checkout');
// 16.25 USDT at 90 roubles. The amount, the email and the pay button come first, then the notice that payment is not open yet.
const field=(id,value)=>{querySelector(id).value=value;ui.typed({id:id.slice(1),value})};
assert.match(panel(),/data-a="topup" data-id="cart">Оплатить 1\s463 ₽/);
await action('topup','cart');
assert.match(panel(),/Осталось внести<\/span><b>1\s463 ₽/);
assert.match(panel(),/id="topSum"[^>]*max="10000"[^>]*value="1463"/);
assert.match(panel(),/id="topEmail" required type="email"/);
assert.match(panel(),/data-private.*topEmail/);
assert.match(panel(),/За один раз можно внести до 10\s000 ₽\. Чтобы пополнить кабинет на большую сумму, пополните ещё раз/);
field('#topSum','1463');field('#topEmail','client@example.com');
const before=calls.length;
await action('paysbp');
assert.match(panel(),/Оплата по СБП временно недоступна\. Деньги не списаны/);
assert.equal(calls.length,before,'the placeholder sends nothing');
await action('paychat');
assert.match(querySelector('#chatbox').value,/16,25 USDT/);
// A plan above the limit takes several top-ups. The balance collects them and pays at once.
await action('payplan','pay-claude');
ui.change({id:'payTier',value:'Ultra'});
assert.match(panel(),/Оплатить 30\s510 ₽/);
await action('topup');
assert.match(panel(),/Цена<\/span><b>30\s510 ₽/);
assert.match(panel(),/Осталось внести<\/span><b>30\s015 ₽/);
assert.match(panel(),/Пополните баланс 4 раза: 3 × 10\s000 ₽ и 15 ₽\./);
assert.match(panel(),/value="10000"/);
assert.match(panel(),/спишется с него одной суммой/);
await action('backpay');
ui.change({id:'payTier',value:'Max'});
await action('topup');
assert.match(panel(),/Пополните баланс 2 раза: 10\s000 ₽ и 5\s615 ₽\./);
// With enough on the balance nothing has to be paid in.
guest.balance=1000;await action('checkfunds');
assert.match(panel(),/Оформить с баланса/);
await action('topup');
assert.match(querySelector('#chatbox').value,/Хочу оформить «Claude Max · разово»\. Денег на балансе достаточно/);
guest.balance=5.5;guest.ledger=[];
await action('profile');
assert.match(panel(),/data-a="topup" data-id="profile">Пополнить по СБП/);
await action('topup','profile');
assert.match(panel(),/id="topSum"[^>]*value=""/);
field('#topSum','10001');
assert.equal(querySelector('#topGo').textContent,'Оплатить');
field('#topSum','10000');
assert.match(querySelector('#topGo').textContent,/^Оплатить 10\s000 ₽$/);
assert.match(querySelector('#topHint').textContent,/111,11 USDT/);
await action('checkout');
await action('sbpquote','cart');
assert.match(querySelector('#chatbox').value,/16,25 USDT/);
assert.equal(paymentRequests.length,1);
await action('checkout');
await action('usdt','cart');
assert.doesNotMatch(panel(),/payCountry/);
assert.match(panel(),/16,25 USDT/);
await action('sendusdt');
assert.deepEqual(paymentRequests[1].crypto.items,[{id:'cp',qty:1}]);
assert.equal(paymentRequests[1].crypto.amount,16.25);
assert.equal(paymentRequests[1].crypto.id,'cart');
assert.ok(!calls.some(([url])=>url==='/api/orders'));

// Start the real app without any home-only elements. The price list and articles
// share the buyer's state and must not send a second page-view event.
{
 const data=[{dataset:{usd:'20'}},{dataset:{usd:'29.99',qty:'5'}}];
 const listeners={},pricesCalls=[];
 const me={account:false,admin:false,email:guest.email,plans,favorites:['cp'],orders:[],sections:offerSections,fx:{currency:'USD',rates:{USD:1,EUR:.9,RUB:90}}};
 const saved=new Map([['murr-currency','RUB'],['murr-bag-'+me.email,JSON.stringify([{id:'cp',qty:1}])]]);
 const memory={getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v)};
 const doc={
  querySelector:k=>['#cards','#catalog','#query','#sortmenu','#find','#ownerout','.etch'].includes(k)?null:querySelector(k),
  querySelectorAll:k=>k==='.store-page [data-usd]'?data:[],
  addEventListener:(event,handler)=>listeners[event]=handler
 };
 const shared=runInNewContext(js+`
  ;({initial,run,cartState:()=>cart.slice()});
 `,{
  document:doc,window:{addEventListener(){}},navigator:{},location:{hash:'',pathname:'/prices'},
  fetch:async path=>{pricesCalls.push(path);return Response.json(me)},
  localStorage:memory,sessionStorage:memory,matchMedia:q=>({matches:q.includes('reduce')}),
  setTimeout(){},clearTimeout(){},setInterval(){},addEventListener(){}
 });
 await shared.initial;
 assert.deepEqual(pricesCalls,['/api/me']);
 assert.equal(querySelector('#nbag').textContent,1);
 assert.equal(querySelector('#nfav').textContent,1);
 assert.equal(shared.cartState()[0].id,'cp');
 assert.equal(data[0].textContent.replace(/\s/g,''),'1800₽');
 assert.equal(data[1].textContent.replace(/\s/g,''),'13495₽');
 listeners.change({target:{id:'currency',value:'EUR'}});
 assert.equal(saved.get('murr-currency'),'EUR');
 assert.equal(data[0].textContent,'€18');
 listeners.click({target:{closest:()=>null}});
 await shared.run({dataset:{a:'cart'}});
 assert.match(panel(),/Товар cp/);
 assert.equal(pricesCalls.length,1);
}
console.log('PASS guest cards, details, replacement terms, price inquiries and disabled guest orders');
