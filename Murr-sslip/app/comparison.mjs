// Shared between the server-rendered price list and the browser. Amounts in
// each displayed currency are rounded per payment, exactly as at checkout.
export function paymentCompare(plans,format,escape,chosen='',convert=n=>n,display=format){
 const live=plans.filter(p=>p.available!==false&&p.available!==0);
 const rows=[];
 for(const start of live.filter(p=>p.inquiry&&p.service&&p.regular)){
  const single=live.find(p=>p.inquiry&&p.service===start.service&&!p.regular);
  if(!single)continue;
  for(const t of start.tiers){
   const once=single.tiers.find(v=>v.name===t.name);
   if(!once)continue;
   const name=t.name.split(' · ')[0],label=start.service+' '+name;
   const account=live.find(p=>p.brand==='claude'&&p.period==='month'&&[label,'Аккаунт с '+label].includes(p.name))||
    (start.service==='ChatGPT'?live.find(p=>p.id==='chatgpt'&&p.inquiry&&p.tiers.some(v=>v.name===name)):null);
   const cost=account?.inquiry?account.tiers.find(v=>v.name===name).amount:account?.price??account?.price_cents/100;
   rows.push({label,account,cost,start,single,t,once,team:t.name!==name});
  }
 }
 if(!rows.length)return '';
 const row=rows.find(r=>r.label===chosen)||rows.find(r=>[r.start.id,r.single.id,r.account?.id].includes(chosen))||rows[0];
 const {label,account,cost,start,single,t,once,team}=row;
 const options=rows.map(r=>'<option value="'+escape(r.label)+'"'+(r===row?' selected':'')+'>'+escape(r.label)+'</option>').join('');
 const cents=n=>Math.round(convert(n)*100);
 const triple=3*cents(once.amount),renew=cents(t.first)+2*cents(t.amount),delta=triple-renew;
 const price=n=>'<strong>'+format(n)+'</strong>';
 const offer=(p,text)=>'<a href="/#plan/'+escape(p.id)+'" data-compare-id="'+escape(p.id)+'">'+text+'</a>';
 const saving=delta>0?'За три месяца экономия '+display(delta/100)+'.':delta<0?'За три месяца разовые платежи дешевле на '+display(-delta/100)+'.':'За три месяца итог одинаковый.';
 return `<section class="pay-compare" aria-label="Сравнить способы оплаты">
 <div class="pc-head"><h2>Как выгоднее платить</h2><label><span>Тариф</span><select data-pay-tier aria-label="Тариф для сравнения">${options}</select></label></div>
 <div aria-live="polite">
 ${team?'<div class="pc-unit">Все цены за одно место. Минимум 2 места.</div>':''}
 <div class="pc-grid">
 <div class="pc-side"><h3>Разовая оплата</h3><div class="pc-money">${price(once.amount)}<span>за один месяц</span></div>
 <div class="pc-next">Каждый раз по полной цене</div>
 <div class="pc-policy"><b>Без замены</b><span>Даже если оплачиваете через Murr.</span></div>
 ${offer(single,'Разовая оплата')}</div>
 <div class="pc-side pc-renew"><h3>Регулярная оплата</h3><div class="pc-money">${price(t.first)}<span>за первый месяц</span></div>
 <div class="pc-next">Затем ${price(t.amount)} в месяц</div>
 <div class="pc-policy"><b>Бесплатная замена при блокировке</b><span>Только если регулярно продлеваете этот аккаунт через Murr. Одного платежа недостаточно.</span></div>
 ${offer(start,'Выбрать продление')}</div>
 </div>
 <div class="pc-total"><b>${saving}</b> Три разовых платежа — ${display(triple/100)}. Первый месяц и два продления — ${display(renew/100)}.</div>
 <div class="pc-small">Каждый платёж подтверждаете отдельно. Автосписаний нет. Если в стране счёта есть местный налог, сообщим сумму до оформления.</div>
 ${account&&Number.isFinite(cost)?'<div class="pc-buy">'+offer(account,'Новый аккаунт '+escape(label))+' · '+price(cost)+' за первый месяц. Покупка сама по себе не даёт права на замену.</div>':''}
 </div></section>`;
}
export const comparisonCSS=`
#compare{scroll-margin:20px;margin:0 0 34px}
.pay-compare{color:var(--ink);font-size:1rem;line-height:1.45;letter-spacing:normal;overflow-wrap:break-word}
.pay-compare .pc-head{display:flex;flex-flow:row wrap;align-items:center;justify-content:space-between;gap:12px;margin:0 0 16px}
.pay-compare .pc-head h2{margin:0;font:400 clamp(1.55rem,3.8vw,2.2rem)/1.12 var(--serif);letter-spacing:-.035em}
.pc-head label{display:flex;flex-wrap:wrap;gap:8px;align-items:center;color:var(--muted);font-size:.87rem;max-width:100%}
.pc-head select{min-width:0;max-width:100%;padding:10px 24px 10px 12px;border:1px solid #ccc6b9;border-radius:12px;background:#fffefa;color:var(--ink);font-size:1rem;cursor:pointer}
.pc-unit{margin:0 0 12px;color:var(--muted);font-size:.92rem}
.pc-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 14px}
.pc-side{display:grid;grid-template-rows:subgrid;grid-row:span 5;gap:10px;align-items:start;min-width:0;background:#fffdf9;border:1px solid var(--line);border-radius:18px;padding:20px}
.pc-side>*{min-width:0}
.pc-side.pc-renew{border-color:#b6d2c0;color:#194834;background:#edf6ef}
.pc-side h3{margin:0;letter-spacing:-.025em;font:600 1.07rem/1.26 -apple-system,BlinkMacSystemFont,Arial,sans-serif}
.pc-money strong{display:block;font:600 clamp(1.65rem,3.6vw,2.25rem)/1.14 -apple-system,BlinkMacSystemFont,Arial,sans-serif;letter-spacing:-.04em}
.pc-money span,.pc-policy span{display:block;font-size:.92rem;line-height:1.42;margin-top:3px}
.pc-next{border-bottom:1px solid #dcd7ce;padding:0 0 14px;align-self:stretch}
.pc-renew .pc-next{border-color:#c1d9cb}
.pc-renew .pc-next strong{white-space:nowrap}
.pc-policy{padding-bottom:6px}.pay-compare .pc-side a,.pc-buy a{text-decoration:underline;text-underline-offset:3px;color:#8e381e;font-weight:560}
.pay-compare .pc-renew a{color:#185639}
.pc-total{margin:16px 0 6px;line-height:1.5}.pc-total b{display:block}
.pc-small,.pc-buy{font-size:.9rem;color:var(--muted)}.pc-buy{margin-top:14px;border-top:1px solid var(--line);padding-top:12px}
.pay-compare strong,.pay-compare b,.pay-compare [data-usd]{font-variant-numeric:tabular-nums}
.compare-nav{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:0 0 18px}
.compare-nav button{background:var(--soft);border-radius:999px;font-weight:520;font-size:.92rem;padding:10px 16px}
.compare-nav [aria-pressed=true]{color:white;background:var(--ink)}
dialog .compare-grid section{grid-row:span 8;grid-template-columns:minmax(0,1fr);row-gap:14px;min-width:0;overflow-wrap:anywhere}
dialog .compare-grid section>*{min-width:0;max-width:100%;margin:0}
dialog .compare-grid section h3{font-size:1.38rem;line-height:1.14}
dialog .compare-grid .hint{font-size:.93rem;line-height:1.42}
dialog .compare-grid .mark.murr-art,dialog .compare-grid .mark.pic{margin-bottom:0}
dialog .compare-grid .selectBox,dialog .compare-grid .btn{width:100%}
dialog .compare-grid .btn{align-self:end}
dialog .compare-grid .price{overflow-wrap:break-word}
dialog .compare-grid section .replacement{margin:0;padding:12px}
.compare-grid .compare-facts:empty{display:none}
@supports not (grid-template-rows:subgrid){.pc-side,dialog .compare-grid section{display:flex;flex-direction:column}.pc-side a,dialog .compare-grid .btn{margin-top:auto}}
@media(max-width:680px){
 dialog .compare-grid{grid-template-columns:minmax(0,1fr)}
 dialog .compare-grid section{display:flex;flex-direction:column;gap:12px;padding:14px}
 dialog .compare-grid .mark.murr-art,dialog .compare-grid .mark.pic{max-width:144px}
 .pc-side{padding:14px}.pay-compare .pc-head{gap:10px}
 .pc-head label,.pc-head select{width:100%}.pc-head label span{display:none}
}
@media(max-width:550px){
 .pc-side{padding:13px 10px;gap:8px;border-radius:12px}.pc-grid{column-gap:8px}
 .pc-side h3{font-size:.95rem}.pc-money strong{font-size:clamp(1.12rem,5vw,1.55rem)}
 .pc-money span,.pc-side .pc-policy span,.pc-small,.pc-buy{font-size:.84rem}
 .pc-total{font-size:.92rem}.pc-side,.pc-next{font-size:.88rem}
 .compare-nav button{padding:9px 12px;font-size:.84rem}
}
@media(max-width:385px){
 .pc-side{padding:12px 8px}.pc-side h3{font-size:.875rem}
 .pc-money span,.pc-side .pc-policy span{font-size:.8rem}
 .pc-grid{column-gap:6px}.pc-side{font-size:.84rem}
}
@media(max-width:345px){
 .pc-grid{grid-template-columns:1fr;gap:10px}.pc-side{display:flex;flex-direction:column;padding:13px}
}
`;
