import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {calculateQuote,quoteCalculatorHTML as html,quoteCalculatorJS as js,quoteCalculatorCSS as css} from '../app/quote-calculator.mjs';

const example={bill:'20,00',vat:20,issue:2,transaction:'0.50'};
const result=calculateQuote(example);
assert.equal(result.gross,2400);
assert.equal(result.tax,400);
assert.equal(result.base,2566);
assert.equal(result.initial,2775);
assert.equal(result.once.total,4500);
assert.equal(result.once.retained,1374);
assert.equal(result.regular.total,3900);
assert.equal(result.repeat.total,3900);
assert.equal(result.regular.retained,821);
assert.equal(result.repeat.retained,1030);
assert.equal(result.before.retained,-186);
assert.equal(result.maxIssue,351);
assert.equal(calculateQuote({...example,issue:3.51}).regular.ok,true);
assert.equal(calculateQuote({...example,issue:3.52}).regular.ok,false);
assert.equal(calculateQuote({...example,issue:15}).regular.retained,-541);
assert.equal(calculateQuote({...example,vat:0,bill:24}).initial,result.initial);
assert.equal(calculateQuote({...example,vat:'25,5'}).gross,2510);
for(const vat of [0,17,18,19,20,21,22,23,24,25,25.5,27]){
 for(const bill of [10,20,100,200])for(const issue of [0,2,15]){
  const q=calculateQuote({...example,bill,vat,issue,withdraw:1.55,other:1.3});
  assert.ok(q.once.margin>=30&&q.repeat.margin>=25);
  assert.equal(q.regular.total,q.repeat.total);
  assert.ok(q.once.total>q.regular.total);
  assert.equal(q.regular.ok,q.regular.margin>=17);
  for (const o of [q.once,q.regular,q.repeat]){
   assert.equal(o.retained,o.total-o.cost-o.reserve-o.accept-o.withdraw);
  }
  assert.ok(q.base>=((q.gross+50)/.955)+130-1e-8);
 }
}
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
 const fields={},form={
  matches:key=>key==='.murr-quote form',
  querySelectorAll:key=>key==='[data-amount]'?Object.values(fields):[],
  querySelector:key=>({'.quote-out':results,'[data-error]':error})[key]
 };
 for(const [,amount,value] of html.matchAll(/data-amount="([^"]+)" value="([^"]*)"/g)){
  fields[amount]={dataset:{amount},value,closest:key=>form.matches(key)?form:null,setAttribute(k,v){this[k]=v}};
 }
 function type(id,value){
  fields[id].value=value;listeners.input({target:fields[id]});
 }
 return {fields,form,rows,error,results,type};
}
for(let i=0;i<2;i++){
 const {fields,form,rows,error,results,type}=render();
 assert.equal(fields.vat.value,'0');assert.equal(fields.issue.value,'');assert.equal(fields.transaction.value,'');
 let prevented=false;
 listeners.submit({target:form,preventDefault:()=>{prevented=true}});
 assert.ok(prevented);
 type('bill','20,00');
 assert.ok(results.hidden);
 type('vat','20');type('issue','2');type('transaction','0,50');
 assert.equal(results.hidden,false);
 assert.equal(rows.once.querySelector('[data-total]').textContent,'45,00 USD');
 assert.equal(rows.regular.querySelector('[data-total]').textContent,'39,00 USD');
 assert.equal(rows.regular.querySelector('[data-retained]').textContent,'8,21 USD');
 assert.equal(rows.regular.dataset.negative,'false');
 type('issue','15');
 assert.equal(rows.regular.dataset.negative,'true');
 assert.equal(rows.regular.querySelector('[data-retained]').textContent,'-5,41 USD');
 assert.match(results.querySelector('[data-decision]').textContent,/Не подтверждайте/);
 type('other','7.788');
 assert.equal(fields.other['aria-invalid'],'true');
 assert.ok(results.hidden&&!error.hidden&&error.textContent);
 type('other','0');
 assert.ok(!results.hidden&&error.hidden);
 assert.equal(fields.other['aria-invalid'],'false');
}
console.log('PASS private payment estimates, cents, issue costs, editable rates, invalid fields, delegated rendering and no submissions');
