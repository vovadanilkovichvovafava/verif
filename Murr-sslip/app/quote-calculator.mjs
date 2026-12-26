// Admin only. All money in cents. Percentages are represented as basis points.
// The card is an expense on the first regular payment, never a surcharge to the customer.
export function calculateQuote({bill,vat=27,issue,transaction,funding=4.5,accept=2.8,withdraw=0,reserve=5,other=0,once=27,regular=27,floor=27}={}){
 function parse(v){
  if(typeof v!=='string'&&typeof v!=='number')return null;
  const m=/^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(String(v).trim());
  return m?Number(m[1])*100+Number((m[2]||'').padEnd(2,'0')):null;
 }
 const money=['bill','issue','transaction','other'],x={};
 for(const [k,v] of Object.entries({bill,vat,issue,transaction,funding,accept,withdraw,reserve,other,once,regular,floor})){
  const n=parse(v);
  if(n===null||(k==='bill'&&!n)||(!money.includes(k)&&n>=10000))return {invalid:k};
  x[k]=n;
 }
 if(x.funding>9000)return {invalid:'funding',reason:'Проверьте комиссию за пополнение. Максимум для расчёта — 90%.'};
 const fees=x.accept+x.withdraw;
 if(x.floor>x.regular)return {invalid:'floor',reason:'Минимум на старте не может превышать целевую маржу продления.'};
 const reason='При этих расходах целевая маржа недостижима. Проверьте доли от выручки.';
 if(fees+x.once>=10000)return {invalid:'once',reason};
 if(fees+x.reserve+x.regular>=10000)return {invalid:'regular',reason};
 const ceil=(n,d)=>Math.ceil(n/d);
 const percent=(n,bp)=>Math.round(n*bp/10000);
 const tax=percent(x.bill,x.vat);
 const gross=x.bill+tax;
 const load=amount=>ceil(amount*10000,10000-x.funding);
 const base=load(gross+x.transaction)+x.other;
 const initial=load(gross+x.transaction+x.issue)+x.other;
 // Each fee is rounded separately. Compare the retained cents to the target
 // before rounding the displayed percentage, including at the first-payment limit.
 const option=(total,cost,target,reserveRate)=>{
  const accept=percent(total,x.accept),withdraw=percent(total,x.withdraw),reserve=percent(total,reserveRate);
  const retained=total-cost-accept-withdraw-reserve;
  return {total,cost,retained,margin:retained/total*100,ok:retained*10000>=target*total,accept,withdraw,reserve};
 };
 const price=(cost,target,reserveRate,min=0)=>{
  const minimum=ceil(cost*10000,10000-fees-reserveRate-target);
  for(let total=Math.max(min,ceil(minimum,100)*100);total<=999999999;total+=100){
   const quoted=option(total,cost,target,reserveRate);
   if(quoted.ok)return quoted;
  }
  return null;
 };
 const repeat=price(base,x.regular,x.reserve);
 // One-off purchases do not include replacement coverage. Maintain a $1 spread
 // even if the renewal's reserve makes the two quotes converge after rounding.
 const single=repeat&&price(initial,x.once,0,repeat.total+100);
 if(!single)return {invalid:'bill',reason:'Слишком большая сумма расчёта. Проверьте стоимость и проценты.'};
 const estimate=option(repeat.total,initial,x.floor,x.reserve);
 const start=estimate.ok?estimate:price(initial,x.floor,x.reserve,repeat.total);
 if(!start)return {invalid:'bill',reason:'Слишком большая сумма расчёта. Проверьте стоимость и проценты.'};
 const before=option(gross+percent(gross,1700),initial,x.floor,x.reserve);
 const available=repeat.total-repeat.accept-repeat.withdraw-repeat.reserve-ceil(repeat.total*x.floor,10000)-x.other;
 const maxIssue=Math.floor(available*(10000-x.funding)/10000)-gross-x.transaction;
 return {gross,tax,base,initial,before,maxIssue,start,once:single,regular:estimate,repeat};
}
const field=(key,label,value='',attrs='')=>`<label>${label}<input type="text" inputmode="decimal" autocomplete="off" data-amount="${key}" value="${value}" ${attrs} required></label>`;
const output=(key,label)=>`<div data-option="${key}"><strong>${label}</strong>
 <div>Цена <b data-total></b></div><div>Прямые затраты <span data-cost></span></div>
 <div>Приём и вывод <span data-acquire></span></div><div>Резерв <span data-reserved></span></div>
 <div>Остаётся Murr <b data-retained></b></div><div>Маржа <b data-margin></b></div></div>`;
export const quoteCalculatorHTML=`<details class="murr-quote">
 <summary>Калькулятор оплаты подписки</summary>
 <form method="dialog" autocomplete="off" aria-label="Расчёт суммы для клиента">
  <p>Укажите сумму в долларах по курсу фактического списания. Если налог уже в счёте, обнулите НДС. Проверьте комиссию за платёж и выпуск именно для этой карты. Для уже выпущенной карты укажите 0.</p>
  <div class="quote-fields">
   ${field('bill','Счёт сервиса, USD') }${field('vat','Добавить НДС, %','27','list="vat-rates"')}
   ${field('issue','Выпуск карты, USD') }${field('transaction','Платёж Brocard, USD')}
   ${field('funding','Пополнение, %','4,5')}
  </div>
  <label class="quote-paid"><input type="checkbox" data-vat-included> НДС уже включён в счёт</label>
  <datalist id="vat-rates">
   <option value="0">НДС уже включён или отсутствует</option>
   <option value="17">Люксембург</option><option value="18">Мальта</option>
   <option value="19">Германия, Кипр</option><option value="20">Австрия, Болгария, Франция</option>
   <option value="21">Бельгия, Испания, Латвия, Литва, Нидерланды, Румыния, Чехия</option>
   <option value="22">Италия, Словения</option><option value="23">Ирландия, Польша, Португалия, Словакия</option>
   <option value="24">Греция, Эстония</option><option value="25">Дания, Хорватия, Швеция</option>
   <option value="25.5">Финляндия</option><option value="27">Венгрия</option>
  </datalist>
  <p>Подсказки по НДС — <a href="https://europa.eu/youreurope/business/finance-and-tax/vat/vat-rules-rates/index_en.htm" target="_blank" rel="noopener noreferrer">стандартные ставки ЕС</a>. Берите фактический налог из счёта. Вывод и курсовые потери указывайте как долю от суммы клиента. Суммы, которые уже учтены в курсе, второй раз добавлять не нужно.</p>
  <div class="quote-fields">
   ${field('accept','Приём платежа, %','2,8') }${field('withdraw','Вывод и курс, %','0')}
   ${field('reserve','Резерв на замены, %','5') }${field('other','Прочие расходы, USD','0')}
  </div>
  <div class="quote-fields">
   ${field('once','Целевая маржа разово, %','27') }${field('regular','Цель на продлении, %','27') }${field('floor','Минимум на старте, %','27')}
  </div>
  <p>Расчёт предварительный. Сверьте ставки по договору, включая приём и вывод. Резерв на бесплатную замену относится только к регулярной оплате. В прочие расходы включите работу оператора, неудачные попытки и другие прямые затраты.</p>
  <p role="status" data-error hidden></p>
  <section class="quote-out" aria-live="polite" hidden>
   <p data-summary></p>
   <p data-decision></p>
   <div class="quote-results">
    ${output('once','Единоразовая оплата') }${output('start','Регулярная · первый платёж') }${output('repeat','Регулярная · продление')}
   </div>
   <p data-compare></p>
  </section>
  <p>Затраты на выпуск учитываются один раз, в себестоимости первого платежа. Для покупателя все суммы окончательные, без отдельной доплаты за выпуск. Цена округляется вверх до целого доллара. Разовая оплата всегда дороже продления минимум на 1 USD. Маржа считается от цены покупателя после указанных расходов. Налоги самого магазина и неуказанные расходы в расчёт не входят.</p>
  <p>Перед оплатой согласуйте с покупателем полную сумму. Калькулятор не меняет цены на витрине и не создаёт платёж.</p>
 </form>
</details>`;

export const quoteCalculatorCSS=`
.murr-quote{border:1px solid var(--line);border-radius:18px;background:var(--sheet,#fffefa);margin:18px 0;overflow-wrap:anywhere}
.murr-quote summary{padding:18px clamp(15px,3vw,24px);cursor:pointer;font-size:1.04rem;font-weight:580}
.murr-quote form{padding:0 clamp(15px,3vw,24px) 18px}
.murr-quote p{color:var(--muted);font-size:.91rem;line-height:1.45;margin:0 0 12px}
.murr-quote p:last-child{margin:0}
.murr-quote [hidden]{display:none!important}
.murr-quote .quote-fields,.murr-quote .quote-results{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:12px;margin:14px 0}
.murr-quote label{display:grid;align-content:end;gap:6px;min-width:0;font-size:.89rem;font-weight:530}
.murr-quote input{min-width:0;box-sizing:border-box;width:100%;font-size:1rem;font-variant-numeric:tabular-nums;padding:11px;background:var(--paper);border:1px solid #c7c2b9;border-radius:10px;color:inherit}
.murr-quote .quote-paid{display:flex;align-items:center;gap:8px;margin-bottom:12px;cursor:pointer}
.murr-quote .quote-paid input{width:18px;height:18px;padding:0;accent-color:#a04327}
.murr-quote input:disabled{opacity:.6}
.murr-quote :focus-visible{outline:2px solid #a04327;outline-offset:2px}
.murr-quote input[aria-invalid=true]{border-color:#a3341c}
.murr-quote .quote-results{grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))}
.murr-quote [data-option]{padding:14px;border-radius:12px;background:var(--paper)}
.murr-quote [data-option]>div{display:flex;justify-content:space-between;align-items:baseline;gap:5px 12px;flex-wrap:wrap;margin-top:8px;font-size:.92rem;font-variant-numeric:tabular-nums}
.murr-quote [data-total]{font-size:1.18rem}
.murr-quote [data-error],.murr-quote [data-negative=true]{color:#a3341c;font-weight:600}
.murr-quote a{color:#943e25;text-decoration:underline}
.murr-quote [data-decision]{padding:12px;border-radius:12px;background:#e6f4ea;color:#154635}
.murr-quote [data-decision][data-negative=true]{background:#fbe9e2}
.murr-quote [data-option][data-negative=true]{box-shadow:inset 0 0 0 2px #c75938}
`;

function mountQuotes(calculate){
 const key=Symbol.for('murr.quoteCalculator');
 if(document[key])return;
 document[key]=true;
 const currency=new Intl.NumberFormat('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2});
 const usd=cents=>currency.format(cents/100)+' USD';
 const pct=value=>currency.format(value)+'%';
 document.addEventListener('submit',event=>{
  if(event.target.matches('.murr-quote form'))event.preventDefault();
 });
 const update=event=>{
  const form=event.target.closest('.murr-quote form');
  if(!form)return;
  const fields=[...form.querySelectorAll('[data-amount]')];
  const vat=fields.find(field=>field.dataset.amount==='vat');
  const included=form.querySelector('[data-vat-included]');
  if(included.checked&&!vat.disabled){
   vat.dataset.before=vat.value;vat.value='0';vat.disabled=true;
  }else if(!included.checked&&vat.disabled){
   vat.value=vat.dataset.before;vat.disabled=false;
  }
  const quote=calculate(Object.fromEntries(fields.map(input=>[input.dataset.amount,input.value])));
  const out=form.querySelector('.quote-out'),error=form.querySelector('[data-error]');
  for(const field of fields)field.setAttribute('aria-invalid',String(quote.invalid===field.dataset.amount));
  out.hidden=!!quote.invalid;
  error.hidden=!quote.invalid;
  error.textContent=quote.invalid?quote.reason||'Укажите счёт, выпуск и комиссию за платёж. Вводите суммы от нуля и проценты меньше 100 с точностью до сотых.':'';
  if(quote.invalid)return;
  out.querySelector('[data-summary]').textContent='Счёт с налогом '+usd(quote.gross)+'. Добавленный НДС '+usd(quote.tax)+'.';
  const notice=out.querySelector('[data-decision]');
  const enough=quote.regular.ok;
  notice.dataset.negative=String(!enough);
  notice.textContent=(enough?'Первый платёж можно провести по цене продления. ':'Не подтверждайте первый платёж по цене продления. Минимум на старте — '+usd(quote.start.total)+'. ')+
   'Максимальный расход на выпуск по цене продления — '+usd(Math.max(0,quote.maxIssue))+'.';
  out.querySelector('[data-compare]').textContent='В прежней схеме регулярной оплаты наценка 17% на счёт с налогом даёт цену '+usd(quote.before.total)+'. После расходов и резерва на первом платеже остаётся '+usd(quote.before.retained)+' ('+pct(quote.before.margin)+').';
  for(const row of out.querySelectorAll('[data-option]')){
   const o=quote[row.dataset.option];
   row.dataset.negative=String(!o.ok);
   const amounts={total:o.total,cost:o.cost,acquire:o.accept+o.withdraw,reserved:o.reserve,retained:o.retained};
   for(const [name,value] of Object.entries(amounts))row.querySelector('[data-'+name+']').textContent=usd(value);
   row.querySelector('[data-margin]').textContent=pct(o.margin);
  }
 };
 document.addEventListener('input',update);
 document.addEventListener('change',update);
}
export const quoteCalculatorJS=';('+mountQuotes.toString()+')('+calculateQuote.toString()+');';
