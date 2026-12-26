import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {calculateQuote,quoteCalculatorHTML as html,quoteCalculatorJS as js,quoteCalculatorCSS as css} from '../app/quote-calculator.mjs';

const example={bill:'20,00',vat:20,issue:2,transaction:'0.50'};
const result=calculateQuote(example);
assert.equal(result.gross,2400);
assert.equal(result.tax,400);
assert.equal(result.base,2566);
assert.equal(result.initial,2775);
assert.equal(result.once.total,4100);
assert.equal(result.once.retained,1210);
assert.equal(result.once.reserve,0);
assert.equal(result.start.total,4300);
assert.equal(result.start.retained,1190);
assert.equal(result.start.reserve,215);
assert.equal(result.start.ok,true);
assert.equal(result.regular.ok,false);
assert.equal(result.regular.total,4000);
assert.equal(result.repeat.total,4000);
assert.equal(result.regular.retained,913);
assert.equal(result.repeat.retained,1122);
assert.equal(result.regular.reserve,200);
assert.equal(result.repeat.reserve,200);
assert.equal(result.before.retained,-186);
assert.equal(result.before.reserve,140);
assert.equal(result.maxIssue,40);
const atLimit=calculateQuote({...example,issue:0.40});
assert.equal(atLimit.regular.ok,true);
assert.deepEqual(atLimit.start,atLimit.regular);
assert.equal(atLimit.start.margin,27);
assert.equal(calculateQuote({...example,issue:0.41}).start.total,4100);
assert.equal(calculateQuote({...example,issue:0.41}).regular.ok,false);
assert.equal(calculateQuote({...example,issue:15}).regular.retained,-449);
assert.equal(calculateQuote({...example,vat:undefined}).gross,2540);
assert.equal(calculateQuote({...example,vat:0,issue:15,reserve:0}).once.reserve,0);
assert.equal(calculateQuote({...example,vat:0,issue:15,reserve:3}).once.total,
 calculateQuote({...example,vat:0,issue:15,reserve:0}).once.total);
assert.equal(calculateQuote({...example,vat:0,bill:24}).initial,result.initial);
assert.equal(calculateQuote({...example,vat:'25,5'}).gross,2510);
for(const vat of [0,17,18,19,20,21,22,23,24,25,25.5,27]){
 for(const bill of [10,20,100,200])for(const issue of [0,2,15]){
  const q=calculateQuote({...example,bill,vat,issue,withdraw:1.55,other:1.3});
  assert.ok(q.once.ok&&q.start.ok&&q.repeat.ok);
  assert.equal(q.start.cost,q.initial);
  assert.equal(q.repeat.cost,q.base);
  assert.equal(q.start.reserve,Math.round(q.start.total*.05));
  assert.equal(q.start.total%100,0);
  assert.ok(q.start.total>=q.repeat.total);
  assert.ok(q.start.margin>=27);
  if(!q.regular.ok)assert.ok(q.start.total>q.repeat.total);
  if(!issue)assert.deepEqual(q.start,q.repeat);
  assert.ok(q.once.margin>=27&&q.repeat.margin>=27);
  assert.equal(q.once.reserve,0);
  assert.equal(q.regular.reserve,Math.round(q.regular.total*.05));
  assert.equal(q.repeat.reserve,q.regular.reserve);
  assert.equal(q.once.total%100,0);
  assert.equal(q.repeat.total%100,0);
  assert.ok(q.once.total>=q.repeat.total+100);
  assert.equal(q.regular.ok,issue*100<=q.maxIssue);
  assert.equal(q.regular.total,q.repeat.total);
  assert.equal(q.regular.ok,q.regular.margin>=27);
  for (const o of [q.once,q.start,q.regular,q.repeat]){
   assert.equal(o.retained,o.total-o.cost-o.reserve-o.accept-o.withdraw);
  }
  assert.ok(q.base>=((q.gross+50)/.955)+130-1e-8);
 }
}
// Whole-dollar amounts, including three- and four-digit totals. Regular
// renewals exclude issue costs; a new card can push the first payment below target.
for(const [transaction,prices] of [
 [.5,[[20,62,66,42],[100,213,229,205],[200,410,433,409],[25,71,76,52],[125,260,280,256]]],
 [1.71,[[20,63,68,44],[100,215,231,207],[200,412,435,411],[500,1024,1047,1023]]]
]){
 for(const [bill,single,start,renewal] of prices){
  const q=calculateQuote({bill,issue:15,transaction});
  assert.equal(q.once.total,single*100);
  assert.equal(q.start.total,start*100);
  assert.ok(q.start.margin>=27&&q.start.ok);
  assert.equal(q.repeat.total,renewal*100);
  assert.equal(q.once.reserve,0);
  assert.equal(q.start.reserve,start*5);
  assert.equal(q.repeat.reserve,renewal*5);
  assert.equal(q.regular.total,q.repeat.total);
  assert.equal(q.regular.ok,false);
  assert.ok(q.once.margin>=27&&q.repeat.margin>=27);
  assert.equal(calculateQuote({bill,issue:q.maxIssue/100,transaction}).regular.ok,true);
  assert.equal(calculateQuote({bill,issue:(q.maxIssue+1)/100,transaction}).regular.ok,false);
  assert.equal(calculateQuote({bill,issue:0,transaction}).repeat.total,q.repeat.total);
 }
}
// At $10, three independently rounded 1.55% charges take 48 cents.
// Only $2.69 remains, so the renewal must move up to $11.
const rounded=calculateQuote({bill:6.83,vat:0,issue:0,transaction:0,funding:0,accept:1.55,withdraw:1.55,reserve:1.55});
assert.equal(rounded.repeat.total,1100);
assert.deepEqual(rounded.start,rounded.repeat);
assert.ok(rounded.once.ok&&rounded.repeat.ok);
assert.equal(calculateQuote({...example,regular:26,floor:27}).invalid,'floor');
assert.equal(calculateQuote({...example,bill:0}).invalid,'bill');
assert.equal(calculateQuote({...example,once:98}).invalid,'once');
assert.equal(calculateQuote({...example,regular:99}).invalid,'regular');
assert.equal(calculateQuote({...example,funding:100}).invalid,'funding');
assert.equal(calculateQuote({bill:25}).invalid,'issue');
for(const field of ['bill','issue','transaction','other','vat','once','regular','accept','reserve','withdraw','funding','floor']){
 for(const value of ['',' ','1,','1.009','1e2','12345678','-2','2 3','1,2.3',NaN,Infinity,null,false,[]]){
  assert.equal(calculateQuote({...example,[field]:value}).invalid,field);
 }
}
assert.match(html,/<details class="murr-quote">/);
assert.match(html,/<form method="dialog"/);
assert.doesNotMatch(html,/<script|\bon\w+=|\bname=|\baction=/i);
assert.doesNotMatch(js,/fetch\(|XMLHttpRequest|sendBeacon|Storage|innerHTML|\.submit\(/);
assert.match(css,/\.murr-quote \[data-negative=true\]/);
assert.match(css,/\.murr-quote \[hidden\]\{display:none!important\}/);

// The admin replaces its root when data changes. Exercise two separate renders
// with the production script and no browser storage or network APIs.
const listeners={};
const document={addEventListener(key,handler){assert.ok(!listeners[key]);listeners[key]=handler}};
runInNewContext(js,{document});
runInNewContext(js,{document});
listeners.input({target:{closest:()=>null}});
listeners.submit({target:{matches:()=>false}});
function render(){
 const widget=()=>{const parts={};return {dataset:{},querySelector:k=>parts[k]??={dataset:{}}}};
 const error={hidden:true},rows={},results={...widget(),hidden:true,querySelectorAll:()=>Object.values(rows)};
 for(const [,option] of html.matchAll(/data-option="([^"]+)"/g)){
  rows[option]={...widget(),dataset:{option}};
 }
 const included={checked:false},fields={},form={
  matches:key=>key==='.murr-quote form',
  querySelectorAll:key=>key==='[data-amount]'?Object.values(fields):[],
  querySelector:key=>({'.quote-out':results,'[data-error]':error,'[data-vat-included]':included})[key]
 };
 for(const [,amount,value] of html.matchAll(/data-amount="([^"]+)" value="([^"]*)"/g)){
  fields[amount]={dataset:{amount},value,closest:key=>form.matches(key)?form:null,setAttribute(k,v){this[k]=v}};
 }
 function type(id,value){
  fields[id].value=value;listeners.input({target:fields[id]});
 }
 function toggle(checked){
  included.checked=checked;
  listeners.change({target:{closest:key=>form.matches(key)?form:null}});
 }
 return {fields,form,rows,error,results,type,toggle};
}
for(let i=0;i<2;i++){
 const {fields,form,rows,error,results,type,toggle}=render();
 for(const field of ['vat','once','regular','floor'])assert.equal(fields[field].value,'27');
 assert.equal(fields.issue.value,'');assert.equal(fields.transaction.value,'');
 let prevented=false;
 listeners.submit({target:form,preventDefault:()=>{prevented=true}});
 assert.ok(prevented);
 type('bill','20,00');
 assert.ok(results.hidden);
 type('vat','20');type('issue','2');type('transaction','0,50');
 assert.equal(results.hidden,false);
 assert.equal(rows.once.querySelector('[data-total]').textContent,'41,00 USD');
 assert.deepEqual(Object.keys(rows),['once','start','repeat']);
 assert.equal(rows.start.querySelector('[data-total]').textContent,'43,00 USD');
 assert.equal(rows.start.querySelector('[data-retained]').textContent,'11,90 USD');
 assert.equal(rows.repeat.querySelector('[data-total]').textContent,'40,00 USD');
 assert.equal(rows.repeat.querySelector('[data-retained]').textContent,'11,22 USD');
 assert.equal(rows.once.querySelector('[data-reserved]').textContent,'0,00 USD');
 assert.equal(rows.start.querySelector('[data-reserved]').textContent,'2,15 USD');
 assert.equal(rows.repeat.querySelector('[data-reserved]').textContent,'2,00 USD');
 assert.equal(rows.start.dataset.negative,'false');
 const notice=results.querySelector('[data-decision]');
 assert.equal(notice.dataset.negative,'true');
 assert.match(notice.textContent,/Не подтверждайте.*43,00 USD.*0,40 USD/);
 for(const row of Object.values(rows))assert.match(row.querySelector('[data-margin]').textContent,/%$/);
 toggle(true);
 assert.equal(fields.vat.disabled,true);
 assert.equal(fields.vat.value,'0');
 assert.match(results.querySelector('[data-summary]').textContent,/Добавленный НДС 0,00 USD/);
 toggle(false);
 assert.equal(fields.vat.disabled,false);
 assert.equal(fields.vat.value,'20');
 type('issue','0,4');
 assert.equal(rows.start.querySelector('[data-total]').textContent,'40,00 USD');
 assert.equal(rows.start.querySelector('[data-margin]').textContent,'27,00%');
 assert.equal(notice.dataset.negative,'false');
 assert.match(notice.textContent,/можно провести по цене продления/);
 type('issue','15');
 assert.equal(rows.start.dataset.negative,'false');
 assert.equal(rows.start.querySelector('[data-total]').textContent,'64,00 USD');
 assert.equal(rows.start.querySelector('[data-retained]').textContent,'17,64 USD');
 assert.equal(rows.repeat.querySelector('[data-total]').textContent,'40,00 USD');
 assert.equal(notice.dataset.negative,'true');
 assert.match(notice.textContent,/Не подтверждайте.*64,00 USD/);
 type('other','7.788');
 assert.equal(fields.other['aria-invalid'],'true');
 assert.ok(results.hidden&&!error.hidden&&error.textContent);
 type('other','0');
 assert.ok(!results.hidden&&error.hidden);
 assert.equal(fields.other['aria-invalid'],'false');
}
console.log('PASS private payment estimates, cents, issue costs, editable rates, invalid fields, delegated rendering and no submissions');

assert.equal(calculateQuote({bill:20,issue:0.28,transaction:1.71}).start.total,4400);
