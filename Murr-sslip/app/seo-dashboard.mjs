// Owner-only report. All dates in the input are already in the shop's time zone.
import {claudeRoutes} from './claude-pages.mjs';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const count=value=>Number.isSafeInteger(Number(value))&&Number(value)>=0?Number(value):0;
const number=n=>n.toLocaleString('ru-RU');
const share=(n,base)=>!base?'—':n>0&&n/base<0.001?'&lt;0,1%':
 n<base&&n/base>0.999?'&gt;99,9%':(100*n/base).toLocaleString('ru-RU',{maximumFractionDigits:1})+'%';
const labels=new Map([
 ['/','Главная'],['/guides','Справочник'],
 ['/guides/claude-csv-duplicates','Поиск дублей в CSV'],
 ['/guides/claude-code-first-project','Первый проект в Claude Code'],
 ['/guides/claude-login-support','Проблемы со входом'],
 ['/guides/claude-plans','Личные тарифы'],
 ['/guides/claude-team-seats','Тарифы для команды'],
 ['/guides/claude-identity','Проверка личности'],
 ['/materials/tables','PDF · Таблицы'],['/materials/code','PDF · Первый проект'],
 ['/materials/support','PDF · Письма в поддержку']
]);
for(const [path,name] of [...labels])if(path!=='/')labels.set('/en'+path,'EN · '+name);
for(const [url,name] of [['/prices','Цены Murr'],['/payment','Оплата'],['/support','Поддержка'],...claudeRoutes])labels.set(url,name);
function date(day,short=false){
 const pieces=/^(\d{4})-(\d\d)-(\d\d)$/.exec(String(day));
 if(!pieces)return esc(day);
 return pieces[3]+'.'+pieces[2]+(short?'':'.'+pieces[1]);
}

function breakdown(title,records,sessions,pages){
 const rows=(records||[]).map(r=>({name:String(r.name??''),n:count(r.n)})).sort((a,b)=>b.n-a.n);
 const name=pages?'Первая страница':'Система';
 const body=rows.map(({name,n})=>{
  const label=pages?labels.get(name):null;
  const width=sessions?Math.min(100,100*n/sessions).toFixed(3):0;
  return `<tr><th scope="row">${esc(label||name||'Нет данных')}${label?'<code>'+esc(name)+'</code>':''}
    <span class="meter" aria-hidden="true"><i style="width:${width}%"></i></span></th>
    <td>${number(n)}</td><td>${share(n,sessions)}</td></tr>`;
 }).join('');
 return `<section class="panel"><h2>${title}</h2>${body?`
 <table aria-label="${title}"><thead><tr><th scope="col">${name}</th><th scope="col">Сессии</th><th scope="col">Доля</th></tr></thead>
 <tbody>${body}</tbody></table>`:'<p class="empty">За этот период данных нет.</p>'}</section>`;
}

// Amounts arrive as integer hundredths. Keep the fractional digits exact.
function usdt(value){
 const cents=count(value);
 return number(Math.floor(cents/100))+','+String(cents%100).padStart(2,'0');
}

function buyerRows(records,pages){
 const heading=pages?'Страница входа':'Поисковик';
 const title=pages?'Покупатели по страницам входа':'Покупатели по поисковым системам';
 const rows=(Array.isArray(records)?records:[]).filter(Boolean).map(r=>({
  name:String(r.name??''),buyers:count(r.buyers),orders:count(r.orders),paidCents:count(r.paidCents)
 })).sort((a,b)=>b.buyers-a.buyers||b.paidCents-a.paidCents||a.name.localeCompare(b.name,'ru'));
 if(!rows.length)return `<p class="hint">${title} · Нет данных</p>`;
 return `<table aria-label="${title}">
 <thead><tr><th scope="col">${heading}</th><th scope="col">Покупатели</th><th scope="col">Заказы</th><th scope="col">Сумма, USDT</th></tr></thead>
 <tbody>${rows.map(r=>{
  const label=pages?labels.get(r.name):null;
  return `<tr><th scope="row">${esc(label||r.name||'Нет данных')}${label?'<code>'+esc(r.name)+'</code>':''}</th>
   <td data-label="Покупатели">${number(r.buyers)}</td><td data-label="Заказы">${number(r.orders)}</td>
   <td data-label="Сумма, USDT">${usdt(r.paidCents)}</td></tr>`;
 }).join('')}</tbody></table>`;
}

function buyersPanel(sales){
 const heading='<h2 id="buyers-title">Покупатели из поиска</h2>';
 if(!sales)return `<section class="panel buyers" id="buyers" aria-labelledby="buyers-title">${heading}
  <p class="hint">Данные об оплатах пока недоступны.</p></section>`;
 const buyers=count(sales.buyers),same=count(sales.sameSessionBuyers);
 return `<section class="panel buyers" id="buyers" aria-labelledby="buyers-title">
 <div class="heading">${heading}<span class="hint">По дате оплаты</span></div>
 <dl class="stats">
  <div><dt>Уникальные покупатели</dt><dd>${number(buyers)}</dd></div>
  <div><dt>Купили впервые</dt><dd>${number(count(sales.firstBuyers))}</dd></div>
  <div><dt>Оплаченные заказы</dt><dd>${number(count(sales.orders))}</dd></div>
  <div><dt>Сумма заказов</dt><dd>${usdt(sales.paidCents)} <small>USDT</small></dd></div>
 </dl>
 ${buyers?`<p class="hint same">Оплатили в той же сессии, в которой пришли из поиска, — <strong>${number(same)} из ${number(buyers)}</strong>.</p>
 <p class="hint">Уже покупали раньше — <strong>${number(count(sales.returningBuyers))}</strong>. Заказы после первой покупки — <strong>${number(count(sales.repeatOrders))}</strong>.</p>
 <div class="buyer-rows">${buyerRows(sales.engines,false)}${buyerRows(sales.pages,true)}</div>`:
 '<p class="hint">За этот период нет оплаченных заказов, связанных с переходами из поиска.</p>'}
 <details><summary>Как учитываем покупки</summary>
 <p class="hint">Смотрим на последний известный непрямой переход за 30 дней до оплаты. Если покупатель вернулся напрямую, источник сохраняется. Пополнения баланса, отменённые заказы и возвраты исключены.</p>
 <p class="hint">Один аккаунт — один покупатель. Если первая покупка попала в отчёт, покупатель считается новым, а последующие заказы — повторными. Заказы из одной корзины считаем одной покупкой. В каждой строке считаем уникальных покупателей. Если человек покупал после переходов из разных систем или с разных страниц, он попадёт в несколько строк, а в общий итог — один раз.</p>
 </details></section>`;
}

function funnelPanel(f,range){
 if(!f)return '';
 const visitors=count(f.visitors),registered=count(f.signups),funded=count(f.funded),paid=count(f.paid);
 const steps=[['Пришли из поиска',visitors],['Зарегистрировались',registered],['Пополнили баланс',funded],['Оплатили заказ',paid]];
 return `<section class="panel buyers" id="funnel" aria-labelledby="funnel-title">
 <div class="heading"><h2 id="funnel-title">От поиска до оплаты</h2><span class="hint">${range} · по браузерам</span></div>
 <dl class="stats">${steps.map(([label,n],i)=>`<div><dt>${label}</dt><dd>${number(n)}</dd>
 <small>${!i?'Уникальные браузеры':share(n,steps[i-1][1])+' от предыдущего шага'}</small>
 <span class="meter" aria-hidden="true"><i style="width:${visitors?Math.min(100,n*100/visitors).toFixed(3):0}%"></i></span></div>`).join('')}</dl>
 <p class="hint">Новые браузеры — <strong>${number(count(f.newVisitors))}</strong>, вернувшиеся — <strong>${number(count(f.returningVisitors))}</strong>. Прошли все шаги — <strong>${share(paid,visitors)}</strong>.</p>
 <details><summary>Как считаем шаги</summary>
 <p class="hint">Все шаги должны идти по порядку в выбранном периоде. Один браузер учитываем один раз на каждом шаге. Новым считаем браузер, если его первый известный визит начался с поиска в этом периоде.</p>
 <p class="hint">Регистрацию связываем с поиском в том же браузере. Дальше проверяем зачисление на баланс и оплату без возврата с этого же аккаунта. На каждом шаге последний непрямой переход за 30 дней должен быть из поиска. Возврат напрямую сохраняет источник.</p>
 <p class="hint">Если человек зарегистрировался или пополнил баланс раньше выбранного периода, его заказ может попасть только в отчёт по оплатам ниже.</p></details></section>`;
}

function profitPanel(sales){
 const profit=sales?.profit;
 if(!profit)return '';
 const orders=count(sales.orders),known=count(profit.coveredOrders);
 const money=c=>Number.isSafeInteger(c)?(c<0?'−':'')+usdt(Math.abs(c)):'—';
 return `<section class="panel buyers" id="profit" aria-labelledby="profit-title">
 <div class="heading"><h2 id="profit-title">Валовая прибыль · USDT</h2>
 <a class="include-today" href="/admin/seo/costs">Ввести себестоимость</a></div>
 <dl class="stats">
 <div><dt>Валовая прибыль</dt><dd>${money(profit.grossCents)}</dd></div>
 <div><dt>Сумма заказов</dt><dd>${usdt(sales.paidCents)}</dd></div>
 <div><dt>Себестоимость</dt><dd>${money(profit.costCents)}</dd></div>
 <div><dt>Заказы с себестоимостью</dt><dd>${number(known)} <small>из ${number(orders)} · ${share(known,orders)}</small></dd></div>
 </dl>
 ${!orders?'<p class="hint">За этот период нет оплаченных заказов из поиска.</p>':known<orders?`<p class="omitted">Общая прибыль пока неизвестна. Заказов без полной себестоимости — ${number(orders-known)}.${known?' Прибыль только по заказам с полной себестоимостью — '+money(profit.coveredProfitCents)+' USDT.':''}</p>`:''}
 <details><summary>Как считаем прибыль</summary>
 <p class="hint">Из суммы оплаченных заказов из поиска вычитаем себестоимость каждой позиции, умноженную на количество. Берём последнюю ставку, действовавшую в день оплаты по времени магазина. Если хотя бы одна ставка неизвестна, весь заказ исключаем из частичного расчёта.</p>
 <p class="hint">Комиссии, реклама и прочие расходы отдельно не вычитаются.</p></details></section>`;
}

function timeline(line,hours){
 const points=(line||[]).map(({slot,n})=>({
  value:count(n),label:hours?esc(String(slot).padStart(2,'0'))+':00':date(slot,true)
 }));
 const peak=Math.max(0,...points.map(p=>p.value));
 if(!peak)return '';
 const indexes=new Set(Array.from({length:Math.min(4,points.length)},(_,i)=>Math.round(i*(points.length-1)/3)));
 const bars=points.map(({label,value},i)=>{
  const side=i<points.length/4?'start':i>=points.length*0.75?'end':'';
  return `<div class="bar ${side}"><span class="tip">${label} · ${number(value)}</span>
    <i style="height:${(value/peak*100).toFixed(4)}%${value?';min-height:2px':''}"></i>
    ${indexes.has(i)?'<span class="tick">'+label+'</span>':''}</div>`;
 }).join('');
 const rows=points.map(p=>`<tr><th scope="row">${p.label}</th><td>${number(p.value)}</td></tr>`).join('');
 return `<div class="plot" aria-hidden="true"><div class="scale"><span>${number(peak)}</span><span>0</span></div>
 <div class="bars">${bars}</div></div>
 <details><summary>Посмотреть значения в таблице</summary><div class="series" tabindex="0" role="region" aria-label="Сессии из поиска">
 <table><thead><tr><th scope="col">${hours?'Час':'Дата'}</th><th scope="col">Сессии из поиска</th></tr></thead>
 <tbody>${rows}</tbody></table></div></details>`;
}

export function seoDashboard(data){
 const yesterday=data.throughYesterday===true;
 const periods=[[1,yesterday?'Вчера':'Сегодня'],[7,'7 дней'],[14,'14 дней'],[30,'30 дней'],[90,'90 дней']];
 const days=periods.some(([n])=>n===Number(data.days))?Number(data.days):7,hours=days===1;
 const sessions=count(data.sessions),visitors=count(data.visitors),total=count(data.total),unknown=count(data.unknown);
 const period=periods.map(([n,label])=>`<a href="/admin/seo?days=${n}${yesterday?'&amp;through=yesterday':''}"${n===days?' aria-current="page"':''}>${label}</a>`).join('');
 const range=hours?date(data.today):date(data.since)+' – '+date(data.today);
 const chart=timeline(data.line,hours);
 const empty=total?'За этот период поисковые переходы не зафиксированы.':'За этот период пока нет сессий с данными об источнике.';
 return `<!doctype html>
<html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Поисковый трафик · SEO · Murr</title><link rel="icon" href="/icon.svg">
<style>
:root{--ink:#252421;--muted:#656157;--accent:#9e4225;--stroke:#e5e1d8;--fill:#c76543;--sheet:#fffefa;--serif:'Iowan Old Style','Palatino Linotype','Times New Roman',serif}
*{box-sizing:border-box}
body{margin:0;background:#f8f6f1;color:var(--ink);font:16px/1.45 -apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif;font-variant-numeric:tabular-nums}
main{max-width:1160px;margin:auto;padding:0 clamp(16px,4vw,48px) 48px}
a{color:inherit;text-decoration:none}
a:focus-visible,summary:focus-visible,.series:focus-visible{outline:3px solid var(--accent);outline-offset:3px}
.top,.brand,header,.period,.heading{display:flex;align-items:center}
.top{min-height:73px;justify-content:space-between;border-bottom:1px solid var(--stroke);gap:10px}
.top a{font-size:.92rem;color:var(--muted);padding-block:12px}
.tabs{display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:4px 16px}.tabs a:first-child{color:var(--accent);font-weight:600}
@media(max-width:480px){.top{flex-wrap:wrap;padding:9px 0}.tabs{gap:4px 12px}.tabs a{padding:5px 0;font-size:.81rem}}
.top a:hover,summary:hover{text-decoration:underline;text-underline-offset:4px}
.brand{gap:9px;font:600 1.65rem var(--serif);letter-spacing:-.04em}
header,.heading{justify-content:space-between;flex-wrap:wrap;gap:14px}
header{margin:30px 0 23px}h1,h2,p,dl,dd{margin:0}
h1{font:400 clamp(2.1rem,4.6vw,3.35rem)/1.08 var(--serif);letter-spacing:-.045em;text-wrap:balance}
h2{font-size:1.13rem;line-height:1.3;font-weight:600;letter-spacing:-.02em}
header p,.hint,.empty,footer{font-size:.9rem;color:var(--muted);overflow-wrap:anywhere}
header p{margin-top:8px}
.include-today{color:var(--accent);text-decoration:underline;text-underline-offset:3px}
.period{border:1px solid var(--stroke);padding:4px;background:#f0ede6;border-radius:14px;gap:3px}
.period a{padding:10px 13px;border-radius:10px;font-size:.9rem;white-space:nowrap;line-height:1.4;text-align:center}
.period a:hover{background:#e5e1d8}
.period [aria-current],.period [aria-current]:hover{background:var(--ink);color:#fffefa}
.panel{min-width:0;background:var(--sheet);border:1px solid var(--stroke);border-radius:20px;padding:clamp(16px,2.4vw,25px)}
.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border-bottom:1px solid var(--stroke);padding-bottom:22px;margin-bottom:22px}
.stats div{padding:0 18px;border-left:1px solid var(--stroke);display:flex;flex-direction:column;justify-content:space-between;gap:5px}
.stats div:first-child{padding-left:0;border-left:0}.stats div:last-child{padding-right:0}
dt{font-size:.89rem;color:var(--muted)}
dd{font:400 clamp(1.95rem,3.6vw,2.85rem)/1.12 var(--serif);letter-spacing:-.045em;overflow-wrap:anywhere}
.stats div:first-child dd{color:var(--accent)}
.plot{display:flex;gap:12px;margin:26px 0 39px;font-size:.8rem;color:var(--muted)}
.scale{display:flex;flex-direction:column;justify-content:space-between;text-align:right;line-height:1}
.bars{height:170px;display:flex;flex:1;min-width:0;gap:clamp(1px,.23vw,4px);border-block:1px solid var(--stroke);background:repeating-linear-gradient(0deg,transparent 0 calc(25% - 1px),#eeeae1 calc(25% - 1px) 25%)}
.bar{flex:1;position:relative;display:flex;align-items:end;justify-content:center;min-width:0}
.bar i{display:block;width:100%;max-width:65px;border-radius:5px 5px 0 0;background:var(--fill)}
.bar:hover i{background:var(--accent)}
.tick,.tip{position:absolute;white-space:nowrap}.tick{top:calc(100% + 7px)}
.tip{display:none;top:-23px;z-index:1;padding:5px 9px;border-radius:8px;color:white;background:var(--ink)}
.bar:hover .tip{display:block}.start .tip,.bar:first-child .tick{left:0}.end .tip,.bar:last-child .tick{right:0}
summary{color:var(--accent);font-size:.9rem;cursor:pointer;padding:7px 0}
.series{overflow:auto;max-height:300px}
.series thead{position:sticky;top:0;background:var(--sheet)}
.series td,.series th{padding-block:8px}
.columns{display:grid;grid-template-columns:minmax(0,.88fr) minmax(0,1.12fr);gap:18px;margin:18px 0 9px;align-items:start}
table{width:100%;border-collapse:collapse;line-height:1.35;margin-top:12px;font-size:.92rem}
th,td{font-weight:500;vertical-align:top;text-align:right;border-bottom:1px solid var(--stroke);padding:13px 0 13px 14px}
th:first-child{text-align:left;padding-left:0;overflow-wrap:anywhere}
thead th,td:last-child{font-size:.84rem;font-weight:400;color:var(--muted)}
thead th{padding-block:7px}
td,th:not(:first-child){width:1%;white-space:nowrap}
tbody tr:last-child>*{border-bottom:0;padding-bottom:0}
code{display:block;font:normal .78rem/1.35 ui-monospace,Menlo,monospace;color:var(--muted);margin-top:3px}
.meter{display:block;height:5px;background:#f0ede6;margin-top:8px;border-radius:10px;overflow:hidden}
.meter i{height:100%;display:block;background:var(--fill);border-radius:10px}
.empty{margin-top:18px;padding:23px 0;border-top:1px solid var(--stroke)}
footer{padding:13px 2px 0;max-width:88ch}footer p+p{margin-top:8px}
.omitted{margin:15px 0 0;padding:12px 15px;border-radius:12px;background:#f4eadb;color:#6b4828;font-size:.9rem}
@media(max-width:820px){.columns{grid-template-columns:1fr;gap:14px}.stats div{padding-inline:12px}.stats{row-gap:17px}}
@media(max-width:620px){
 .top{min-height:60px}.brand{font-size:1.45rem}header{margin:24px 0 16px}
 .period{width:100%}.period a{flex:auto;font-size:.84rem;padding:11px 3px}
 .stats{grid-template-columns:repeat(2,minmax(0,1fr));padding-bottom:17px;margin-bottom:18px}
 .stats div:nth-child(odd){padding-left:0;border:0}.stats div:nth-child(even){padding-right:0}
 dt{font-size:.83rem}th,td{padding-left:8px}table{font-size:.88rem}
 .bars{height:125px;gap:1px}.plot{gap:6px;font-size:.74rem}.bar i{border-radius:3px 3px 0 0}
 .heading{gap:5px}.columns{margin-top:14px}
}
@media(max-width:410px){.period{flex-wrap:wrap}.period a{padding:9px 5px}}
@media(max-width:350px){.top a{font-size:.8rem}.panel{padding:13px}.plot{font-size:.7rem}}
.buyers{scroll-margin-top:16px;margin-bottom:18px;border-top:3px solid var(--fill)}
.buyers .stats{grid-template-columns:1.04fr .86fr .95fr 1.15fr;padding-block:17px;margin-bottom:12px}
.buyers dd{font-size:clamp(1.7rem,3vw,2.4rem)}
.buyers .stats div:first-child dd{font-size:clamp(2.15rem,4vw,3rem)}
.buyers small{font:500 .84rem -apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif;letter-spacing:0;color:var(--muted)}
.buyers .hint strong{color:var(--ink);white-space:nowrap}
.buyers details{margin-top:7px}.buyers summary{padding-bottom:0}.buyers details p{margin-top:7px}
.buyer-rows{display:grid;grid-template-columns:minmax(0,.96fr) minmax(0,1.04fr);gap:24px;margin:12px 0;align-items:start}
.buyer-rows table{margin:0}.buyer-rows th,.buyer-rows td{padding-block:9px}
.buyer-rows td:last-child{font-size:inherit;color:var(--ink)}
.buyer-rows tbody td:first-of-type{color:var(--accent);font-weight:600}
@media(max-width:980px){.buyer-rows{grid-template-columns:1fr;gap:14px}}
@media(max-width:720px){
 .buyers .stats{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:15px}
 .buyers .stats div:nth-child(odd){padding-left:0;border:0}.buyers .stats div:nth-child(even){padding-right:0}
}
@media(max-width:500px){
 .buyer-rows table,.buyer-rows tbody{display:block}
 .buyer-rows thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
 .buyer-rows tbody tr{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,.7fr) minmax(0,1.3fr);border-top:1px solid var(--stroke);padding-block:10px;gap:6px}
 .buyer-rows tbody th,.buyer-rows tbody td{padding:0;border:none;width:auto;white-space:normal;overflow-wrap:anywhere}
 .buyer-rows tbody th{grid-column:1/-1;font-weight:600}.buyer-rows td:first-of-type{text-align:left}
 .buyer-rows td:before{content:attr(data-label);display:block;font-size:.73rem;font-weight:400;color:var(--muted);margin-bottom:3px}
}
</style></head>
<body><main>
 <div class="top"><span class="brand"><img src="/icon.svg" width="36" height="35" alt="">Murr</span><nav class="tabs"><a href="/admin/seo/positions">Google и Яндекс</a><a href="#funnel">Воронка</a><a href="#buyers">Покупатели</a><a href="#profit">Прибыль</a><a href="/admin#visits">К посещениям</a></nav></div>
 <header><div><h1>Поисковый трафик</h1><p>${range} · ${esc(data.zone)}${yesterday?' · <a class="include-today" href="/admin/seo?days='+days+'">Включить сегодня</a>':''}</p></div>
 <nav class="period" aria-label="Период отчёта">${period}</nav></header>
 ${funnelPanel(data.funnel,range)}
 ${buyersPanel(data.sales)}
 ${profitPanel(data.sales)}
 <section class="panel" aria-label="Сводка по поиску">
  <dl class="stats">
   <div><dt>Сессии из поиска</dt><dd>${number(sessions)}</dd></div>
   <div><dt>Посетители из поиска</dt><dd>${number(visitors)}</dd></div>
   <div><dt>Доля поиска</dt><dd>${share(sessions,total)}</dd></div>
   <div><dt>Все учтённые сессии</dt><dd>${number(total)}</dd></div>
  </dl>
  <div class="heading"><h2>Сессии из поиска ${hours?'по часам':'по дням'}</h2>${yesterday?'':'<p class="hint">Сегодняшний день ещё идёт</p>'}</div>
  ${chart||'<p class="empty">'+empty+'</p>'}
 </section>
 ${unknown?'<p class="omitted">Сессий без данных о странице входа — '+number(unknown)+'. Они исключены из всех показателей.</p>':''}
 <div class="columns">${breakdown('Поисковые системы',data.engines,sessions,false)}${breakdown('Страницы входа',data.pages,sessions,true)}</div>
 <footer>
  <p>Доля поиска показывает, сколько сессий началось с перехода с известного поискового сайта без признаков рекламы. В таблицах доли рассчитаны от числа поисковых сессий.</p>
  <p>Посетителей считаем по браузерам. Если браузер скрыл источник, поисковый переход можно пропустить. Чтобы посмотреть показы и средние позиции, <a href="/admin/seo/positions">откройте отчёт Google и Яндекса</a>.</p>
 </footer>
</main></body></html>`;
}
