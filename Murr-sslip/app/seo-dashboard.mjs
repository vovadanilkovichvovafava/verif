// Owner-only report. All dates in the input are already in the shop's time zone.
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
 const periods=[[1,'Сегодня'],[7,'7 дней'],[30,'30 дней'],[90,'90 дней']];
 const days=Number(data.days),hours=days===1;
 const sessions=count(data.sessions),visitors=count(data.visitors),total=count(data.total),unknown=count(data.unknown);
 const period=periods.map(([n,label])=>`<a href="/admin/seo?days=${n}"${n===days?' aria-current="page"':''}>${label}</a>`).join('');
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
@media(max-width:350px){.period{display:grid;grid-template-columns:1fr 1fr}.top a{font-size:.8rem}.panel{padding:13px}.plot{font-size:.7rem}}
</style></head>
<body><main>
 <div class="top"><span class="brand"><img src="/icon.svg" width="36" height="35" alt="">Murr</span><nav class="tabs"><a href="/admin/seo/positions">Позиции Google</a><a href="/admin#visits">К посещениям</a></nav></div>
 <header><div><h1>Поисковый трафик</h1><p>${range} · ${esc(data.zone)}</p></div>
 <nav class="period" aria-label="Период отчёта">${period}</nav></header>
 <section class="panel" aria-label="Сводка по поиску">
  <dl class="stats">
   <div><dt>Сессии из поиска</dt><dd>${number(sessions)}</dd></div>
   <div><dt>Посетители из поиска</dt><dd>${number(visitors)}</dd></div>
   <div><dt>Доля поиска</dt><dd>${share(sessions,total)}</dd></div>
   <div><dt>Все учтённые сессии</dt><dd>${number(total)}</dd></div>
  </dl>
  <div class="heading"><h2>Сессии из поиска ${hours?'по часам':'по дням'}</h2><p class="hint">Сегодняшний день ещё идёт</p></div>
  ${chart||'<p class="empty">'+empty+'</p>'}
 </section>
 ${unknown?'<p class="omitted">Сессий без данных о странице входа — '+number(unknown)+'. Они исключены из всех показателей.</p>':''}
 <div class="columns">${breakdown('Поисковые системы',data.engines,sessions,false)}${breakdown('Страницы входа',data.pages,sessions,true)}</div>
 <footer>
  <p>Доля поиска показывает, сколько сессий началось с перехода с известного поискового сайта без признаков рекламы. В таблицах доли рассчитаны от числа поисковых сессий.</p>
  <p>Посетителей считаем по браузерам. Если браузер скрыл источник, поисковый переход можно пропустить. Чтобы посмотреть показы и средние позиции, <a href="/admin/seo/positions">откройте выгрузку Search Console</a>.</p>
 </footer>
</main></body></html>`;
}
