import {pageNames} from './guides.mjs';

// Owner-only reports. Never put API keys into the HTML, URLs, or responses.
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sources={google:'Google',yandex:'Яндекс'};
const names={audit:'Аудит сайта',index:'Индексация',pages:'Страницы RU / EN',costs:'Себестоимость',ctr:'Низкий CTR',competitors:'Конкуренты',telegram:'Отчёт в Telegram'};
const num=v=>v==null?'—':Number(v).toLocaleString('ru-RU',{maximumFractionDigits:2});
const money=v=>v==null?'—':(Number(v)/100).toFixed(2);
const date=d=>d?esc(d.slice(0,10).split('-').reverse().join('.')):'—';
const choose=(arr,current)=>arr.map(([k,label])=>`<option value="${esc(k)}"${k===current?' selected':''}>${esc(label)}</option>`).join('');
const error=msg=>msg?`<p class="warn">${esc(msg)}</p>`:'';
const text=msg=>`<p class="sub">${esc(msg)}</p>`;
const tag=(label,kind='')=>`<span class="tag ${kind}">${esc(label)}</span>`;
const table=(cols,body,empty)=>body?`<div class="scroll"><table><thead><tr>${cols.map(c=>'<th scope="col">'+esc(c)+'</th>').join('')}</tr></thead><tbody>${body}</tbody></table></div>`:text(empty);
const submit=(label,disabled=false)=>`<button type="submit"${disabled?' disabled':''}>${esc(label)}</button><output role="status"></output>`;
const detail=(label,value)=>`<div><span class="sub">${esc(label)}</span><strong>${esc(value)}</strong></div>`;
function invalid(message){throw Object.assign(new Error('Invalid settings'),{publicError:message})}
const style=`
details{margin-top:16px;overflow-wrap:anywhere}summary{cursor:pointer;color:#954627}details p{margin-block:5px}

*{box-sizing:border-box}
body{margin:0;color:#282620;background:#f8f7f2;font:15px/1.53 -apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif;font-variant-numeric:tabular-nums}
main{padding-block:clamp(34px,6vh,76px) 90px}
h1,h2,p{margin:0}h1{font:400 clamp(38px,4.4vw,70px)/1.07 Georgia,"Times New Roman",serif;letter-spacing:-.043em;margin:10px 0 23px}
h2{font-size:21px;line-height:1.28;letter-spacing:-.035em}header,.row,.actions{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
header{margin-bottom:20px;font-size:13px;color:#777165}header a{color:inherit}a{color:#954627;text-decoration-thickness:1px;text-underline-offset:3px}a:hover{color:#b55026}
.sub,small{color:#726d62;font-size:14px;line-height:1.5}p.sub{max-width:84ch;margin:7px 0 0}.warn,output{display:block;color:#a33f23;font-size:14px;overflow-wrap:anywhere}.warn{margin:10px 0}.warn:empty,output:empty{display:none}
section{padding:clamp(18px,2.1vw,30px);margin-top:20px;background:#fffefa;border:1px solid #e3e0d7;border-radius:20px;box-shadow:0 2px 6px #30251103;min-width:0}
.grid,.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(345px,100%),1fr));gap:0 18px}.stats{grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:15px;margin-top:18px}
strong{display:block;font:400 clamp(28px,2.6vw,44px)/1.2 Georgia,serif;letter-spacing:-.03em}.bar{height:6px;display:flex;overflow:hidden;background:#eeeae0;border-radius:5px;margin:17px 0}.bar i{background:#66816d}.bar b{background:#c66c47}
.tag{display:inline-flex;align-items:center;gap:7px;padding:4px 10px;background:#f0ede5;color:#676354;border-radius:20px;font-size:13px;white-space:nowrap}.tag.ok{background:#e8f0e5;color:#395938}.tag.off{color:#994e2e;background:#faeade}
.scroll{overflow:auto;margin-top:15px}table{border-collapse:collapse;width:100%;text-align:left;font-size:14px}
th,td{font-weight:400;padding:13px 15px 13px 0;border-bottom:1px solid #ece8de;vertical-align:top}
th{font-size:13px;color:#716b5d;white-space:nowrap}td:first-child{min-width:140px;max-width:40ch;overflow-wrap:anywhere}td small{display:block;font-size:13px;margin-top:5px;max-width:46ch}tr:last-child td{border-bottom:0}td:last-child{padding-right:0}
label{display:grid;gap:6px;color:#605a4e;font-size:14px;min-width:0}label.check{display:flex;align-items:center;gap:7px;cursor:pointer;margin-block:14px}
input,select,button,textarea{font:inherit;border:1px solid #dcd7ca;border-radius:11px;padding:9px 12px;color:#26231e;background:#fffefa;min-width:0;max-width:100%}textarea{resize:vertical;min-height:110px}
input[type=checkbox]{accent-color:#b45735;width:17px;height:17px;margin:0}button{background:#282520;border:1px solid #282520;color:white;border-radius:22px;font-weight:550;cursor:pointer;padding:9px 17px;font-size:14px}
button:hover{background:#504940}button:disabled{opacity:.52;cursor:default}:focus-visible{outline:2px solid #c36c43;outline-offset:3px}
.actions{justify-content:flex-start;align-items:end;margin-top:17px}.fields{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));margin-block:19px}
.rate{display:grid;grid-template-columns:minmax(0,1fr) 155px 145px auto;gap:14px;align-items:end;padding-block:18px;border-bottom:1px solid #ebe7de}.rate:last-child{border-bottom:0;padding-bottom:0}.rate output{grid-column:1/-1}.rate div{overflow-wrap:anywhere}
pre{font:inherit;white-space:pre-wrap;overflow-wrap:anywhere;background:#f6f4ec;padding:20px;border-radius:15px;margin:17px 0 0}
details{margin-top:18px}summary{cursor:pointer;color:#884725}small{display:block}.nowrap{white-space:nowrap}
@media(max-width:1110px){.rate{grid-template-columns:1fr 1fr}.rate div{grid-column:1/-1}.rate button{justify-self:start}}
@media(max-width:480px){.rate{grid-template-columns:1fr}.actions label{width:100%}.stats{grid-template-columns:1fr 1fr}.actions button{width:100%}}
`;
function template(name,body){
 return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${names[name]} · Murr</title><link rel="icon" href="/icon.svg"><style>${style}</style><script defer src="/admin/seo/tools.js"></script></head><body><main>
 <header><span>Murr &nbsp; / &nbsp; <a href="/admin/seo">SEO</a></span><a href="/admin">В магазин · Админка</a></header>
 <h1>${names[name]}</h1>${body}</main></body></html>`;
}
function actions(){
 const controls=document.querySelectorAll('form[data-tool]');
 for(const form of controls)form.addEventListener('submit',async e=>{
  e.preventDefault();
  const button=form.querySelector('button'),out=form.querySelector('output');
  if(button.disabled)return;
  const data=Object.fromEntries(new FormData(form));
  for(const name of ['hour','budget'])if(name in data)data[name]=Number(data[name]);
  for(const name of ['domains','phrases'])if(name in data)data[name]=data[name].split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  for(const el of form.querySelectorAll('input[type=checkbox]'))data[el.name]=el.checked;
  button.disabled=true;
  out.textContent=data.action==='sync'||form.dataset.tool==='index'?'Идёт проверка…':'Сохраняем…';
  try{
   const reply=await fetch('/api/admin/seo-tools/'+form.dataset.tool,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),credentials:'same-origin'});
   if(reply.status===401){out.textContent='Войдите в админку ещё раз.';return}
   const result=await reply.json().catch(()=>({}));
   if(!reply.ok||!result.ok){out.textContent=result.error||(reply.status===429?'Слишком частые запросы. Повторите позже.':'Не удалось сохранить. Проверьте поля.');return}
   if(form.dataset.tool==='index'&&result.pending){
    out.textContent='Проверка продолжается на сервере. Отчёт обновится автоматически. Вкладку можно закрыть.';
    // Read only the saved status. A second POST would consume the provider quota.
    for(let i=0;i<42;i++){
     await new Promise(done=>setTimeout(done,10000));
     const status=await fetch('/api/admin/seo-tools/index',{credentials:'same-origin',cache:'no-store'});
     if(status.status===401){out.textContent='Войдите в админку ещё раз.';return}
     if(!status.ok)throw Error();
     const current=(await status.json()).providers.find(p=>p.id===data.provider);
     if(!current)throw Error();
     if(current.failed||Date.parse(current.lastSync)>=result.started){location.reload();return}
    }
    out.textContent='Новых данных пока нет. Обновите страницу позднее, чтобы проверить результат.';
    return;
   }
   if(form.dataset.tool==='costs'){
    const money=Number(data.amount.replace(',','.')).toFixed(2);
    out.textContent='Сохранено · '+money+' USDT с '+data.since.split('-').reverse().join('.')+'.';
    const rate=form.querySelector('small');
    if(data.since<=form.dataset.today&&data.since>=form.dataset.since){
     rate.textContent='Ставка '+money+' USDT с '+data.since.split('-').reverse().join('.');
     form.dataset.since=data.since;
    }
    const note=document.getElementById('history-message');
    note.hidden=false;return;
   }
   location.reload();
  }catch{out.textContent='Связь прервалась. Обновите страницу для проверки результата.'}
  finally{button.disabled=false;if(form.elements.namedItem('key'))form.elements.namedItem('key').value=''}
 });
}
export const toolsScript='('+actions.toString()+')();';

function auditView(state,stamp){
 const {enabled,rows,checked,busy,notice,submitted}=state;
 const bad=rows.filter(r=>r.issues.length);
 const line=r=>`<tr><td><a href="${esc(r.path)}" target="_blank" rel="noopener">${esc(r.path)} ↗</a><small>${esc(r.title)}</small></td>
 <td>${r.status||'—'}</td><td>${r.incoming}</td>
 <td>${r.issues.length?r.issues.map(x=>`<div class="warn">${esc(x)}</div>`).join(''):tag('В порядке','ok')}</td></tr>`;
 const message=!enabled?'Проверка включается только на murr.ac.':busy?'Проверка выполняется. Обновите страницу через пару минут.':
  checked?'Последний обход · '+stamp(checked)+' · Следующий по расписанию с '+stamp(state.next):'Ожидаем первую проверку.';
 const cols=['Страница','HTTP','Ссылаются, стр.','Проверка'];
 const accepted=submitted?.status===202?'Заявка на проверке ключа':'Получено IndexNow';
 return `<div class="row"><a href="/admin/seo/pages">Страницы и RSS ↗</a><a href="/admin/seo/index">Статус в поиске →</a></div>
 <section><div class="row"><h2>Проверка страниц</h2>
 <form data-tool="audit"><input type="hidden" name="action" value="sync">${submit('Проверить сейчас',!enabled||busy)}</form></div>
 ${text(message)}${error(state.error)}
 <div class="stats">${detail('Проверено',rows.length)}${detail('Без ошибок',rows.length-bad.length)}${detail('С ошибками',bad.length)}${detail('В ответе HTTP 200',rows.filter(r=>r.status===200).length)}</div>
 ${text('Раз в 6 часов проверяем доступность страниц карты сайта, заголовки, описания, разрешение на индексацию, основные адреса, языковые версии и ссылки внутри справочника.')}
 ${bad.length?table(cols,bad.map(line).join('')):''}</section>
 <section><div class="row"><h2>IndexNow</h2>${notice?tag(notice.status?'HTTP '+notice.status:'Ошибка сети',notice.ok?'ok':''):tag('Нет отправок')}</div>
 ${text('Автоматически сообщаем об изменениях в открытых статьях и оглавлениях. Получение URL поисковиком ещё не гарантирует показ в выдаче.')}
 ${notice&&!notice.ok?error(stamp(notice.at)+' · '+notice.count+' адресов. '+notice.message):''}
 ${submitted?`<details><summary>${accepted} · ${submitted.paths.length} URL · ${stamp(submitted.at)}</summary>${submitted.paths.map(p=>`<p><a href="${esc(p)}" target="_blank" rel="noopener">${esc(p)}</a></p>`).join('')}</details>`:''}</section>
 <section><h2>Запросы к отсутствующим гайдам</h2>
 ${text('До 20 самых частых адресов с ошибкой 404 на этом сервере с '+stamp(state.started)+'. Считаем запросы к статьям /guides/claude-… на обоих языках. Запросы роботов тоже учитываются.')}
 ${table(['Адрес','Запросы'],(state.lost||[]).map(([path,n])=>`<tr><td>${esc(path)}</td><td>${num(n)}</td></tr>`).join(''),'Таких запросов пока не было.')}</section>
 <section><h2>Страницы без ошибок</h2>${text('В колонке «Ссылаются» указано, сколько разных страниц ведут на этот адрес внутри справочника. Ссылки на саму страницу не учитываем.')}
 ${table(cols,rows.filter(r=>!r.issues.length).map(line).join(''),'Здесь появятся проверенные страницы.')}</section>`;
}
function listing(urls){
 const paths=urls.map(url=>new URL(url).pathname);
 const rows=paths.filter(path=>!path.startsWith('/en/')).map(path=>{
  const en='/en'+path;
  return `<tr><td>${esc(pageNames.get(path)||path)}<small>${path==='/'?'Витрина':path.startsWith('/claude/')?'Подписка':path.startsWith('/materials/')?'Карточка PDF':path==='/guides'?'Оглавление':'Статья'}</small></td>
   <td><a href="${esc(path)}" target="_blank" rel="noopener">${esc(path)} ↗</a></td>
   <td>${paths.includes(en)?`<a href="${esc(en)}" target="_blank" rel="noopener">${esc(en)} ↗</a>`:'—'}</td></tr>`;
 }).join('');
 return `<div class="row"><a href="/sitemap.xml" target="_blank" rel="noopener">Карта сайта ↗</a><a href="/guides/feed.xml">RSS на русском ↗</a><a href="/en/guides/feed.xml">RSS in English ↗</a><a href="/admin/seo/audit">Аудит сайта →</a><a href="/admin/seo/index">Проверить индексацию →</a></div>
 <section><div class="row"><h2>Опубликовано · ${paths.length} URL</h2><a href="/admin#plans">Управлять товарами</a></div>
 ${text('У статей и карточек есть русская и английская версии. Сами PDF на русском. Карточка привязана к номеру товара и сохраняет адрес при переименовании.')}
 ${table(['Материал','Русская версия','English'],rows,'В карте сайта пока нет страниц.')}</section>`;
}
function indexView({urls,providers},stamp,connections){
 const crawl={IN_PROGRESS:'Заявка на переобход в очереди',DONE:'Робот обошёл страницу',FAILED:'Ошибка переобхода'};
 const status={indexed:tag('В индексе','ok'),excluded:tag('Не в индексе','off'),unknown:tag('Нет данных')};
 const cards=providers.map(p=>{
  const account=connections.find(c=>c.id===p.id),connected=account?.connected&&!account.blocked;
  const n=kind=>p.rows.filter(r=>r.status===kind).length;
  const pct=kind=>100*n(kind)/Math.max(urls.length,1);
  return `<section><div class="row"><h2>${sources[p.id]}</h2><a href="/admin/seo/positions?source=${p.id}">${connected?'Подключение':account?.blocked?'Повторить вход':'Подключить'}</a></div>
   <div class="stats">${detail('В индексе',n('unknown')===urls.length?'—':n('indexed')+' / '+urls.length)}${detail('Не в индексе',n('unknown')===urls.length?'—':n('excluded'))}${detail('Нет данных',n('unknown'))}</div>
   <div class="bar" aria-hidden="true"><i style="width:${pct('indexed')}%"></i><b style="width:${pct('excluded')}%"></b></div>
   ${text('Последняя проверка · '+stamp(p.lastSync))}${p.partial||p.error?text('Следующая проверка · '+stamp(p.nextRun)):''}${error(p.error)}${p.notes.map(text).join('')}
   <form class="actions" data-tool="index" method="post"><input type="hidden" name="provider" value="${p.id}">${submit(p.lastSync?'Проверить ещё раз':'Проверить',!connected)}</form></section>`;
 }).join('');
 const rows=urls.map((url,i)=>`<tr><td><a target="_blank" rel="noopener" href="${esc(url)}">${esc(new URL(url).pathname)} ↗</a></td>${providers.map(p=>{
  const r=p.rows[i];
  return `<td>${status[r?.status]||status.unknown}${r?.reason?'<small>'+esc(r.reason)+'</small>':''}${r?.recrawl?'<small>'+esc(crawl[r.recrawl])+' · заявка от '+esc(stamp(r.submitted))+'</small>':''}${r?.lastCrawl?'<small>Обход · '+esc(stamp(r.lastCrawl))+'</small>':''}</td>`;
 }).join('')}</tr>`).join('');
 return `<div class="row"><span class="sub">Ежедневная проверка страниц из sitemap.xml</span><a href="/admin/seo/pages">Открыть страницы →</a></div>
 <div class="grid">${cards}</div><section><h2>Статус по страницам</h2>
 ${text('Статус берём из Google Search Console и Яндекс Вебмастера. Если поисковик не вернул страницу в выборке, показываем «Нет данных». Проверка не отправляет URL на переобход.')}
 ${table(['Адрес','Google','Яндекс'],rows,'Карта сайта пока пуста.')}</section>`;
}
async function ctrView(search,params){
 const clamp=(key,lo,hi,fallback)=>{
  const raw=params.get(key),n=Number(raw);
  return raw&&n>=lo&&n<=hi?n:fallback;
 };
 const period=[7,14,30,90],days=period.includes(Number(params.get('days')))?Number(params.get('days')):30;
 const min=Math.round(clamp('min',1,1e9,100)),max=clamp('max',0,100,2);
 const source=Object.hasOwn(sources,params.get('source'))?params.get('source'):'all';
 const info=await search.read(days),providers=info.providers.filter(p=>source==='all'||p.id===source);
 const candidates=providers.flatMap(p=>p.rows.filter(r=>Number.isFinite(r.impressions)&&Number.isFinite(r.clicks)&&r.impressions>=min&&100*r.clicks/r.impressions<=max).map(r=>({...r,provider:p.id}))).sort((a,b)=>b.impressions-a.impressions||a.clicks-b.clicks);
 const rows=candidates.map(r=>`<tr><td>${esc(r.query)}</td><td>${sources[r.provider]}</td><td>${num(r.impressions)}</td><td>${num(r.clicks)}</td><td>${num(100*r.clicks/r.impressions)}%</td><td>${num(r.position)}</td></tr>`).join('');
 return `<p class="sub">${date(info.start)} — ${date(info.end)} · CTR = клики / показы × 100%</p>
 <section><h2>Запросы с показами и редкими переходами</h2><form method="get" class="actions">
 <label>Период<select name="days">${choose(period.map(n=>[n,n+' дней']),days)}</select></label>
 <label>Поиск<select name="source">${choose([['all','Оба источника'],...Object.entries(sources)],source)}</select></label>
 <label>Показы от<input name="min" type="number" min="1" max="1000000000" value="${min}" required></label>
 <label>CTR до, %<input name="max" type="number" min="0" max="100" step="0.01" value="${max}" required></label>
 <button>Показать</button></form>
 ${providers.map(p=>p.error?error(sources[p.id]+' · '+p.error):text(sources[p.id]+' · '+(!p.connected?'подключите источник':!p.rows.length?'пока нет данных по запросам':'запросов в отчёте — '+p.rows.length))).join('')}
 </section><section><div class="row"><h2>По фильтру · ${candidates.length}</h2><a href="/admin/seo/positions">Все позиции →</a></div>
 ${table(['Запрос','Источник','Показы','Клики','CTR','Ср. позиция'],rows,'Под эти условия запросов пока нет.')}
 ${rows?text('Начните с запросов в первой десятке. Проверьте, совпадает ли заголовок и описание страницы с тем, что искал человек.') :''}</section>`;
}

function costView(products,history,today,zone){
 const ids=new Map(products.map(p=>[p.id,p.name]));
 const forms=products.map(p=>{
  const active=history.find(r=>r.product_id===p.id&&r.since_day<=today);
  return `<form class="rate" method="post" data-tool="costs" data-today="${today}" data-since="${esc(active?.since_day)}">
   <div><b>${esc(p.name)}</b> · ${money(p.price_cents)} USDT ${Number(p.available)?'':tag('Скрыт')}
   <small>${active?'Ставка '+money(active.unit_cents)+' USDT с '+date(active.since_day):'Ставка не задана'}</small></div>
   <input type="hidden" name="productId" value="${esc(p.id)}">
   <label>Действует с<input type="date" name="since" value="${today}" required></label>
   <label>За шт., USDT<input name="amount" inputmode="decimal" maxlength="10" placeholder="${active?money(active.unit_cents):'Сумма'}" required></label>${submit('Сохранить')}</form>`;
 }).join('');
 const rows=history.map(r=>`<tr><td>${esc(ids.get(r.product_id)||r.product_id)}</td><td>${date(r.since_day)}</td><td>${money(r.unit_cents)}</td></tr>`).join('');
 return `<div class="row"><span class="sub">Время магазина · ${esc(zone)}</span><a href="/admin/seo#profit">Валовая прибыль →</a></div>
 <section><h2>Затраты на одну единицу</h2>${text('Дата определяет, с каких продаж применять ставку. Чтобы пересчитать прошлые заказы, выберите дату первой продажи. Сумма за ту же дату заменит предыдущую ставку. Цена для покупателя останется прежней.')}
 ${forms||text('В каталоге пока нет товаров.')}</section>
 <section><div class="row"><h2>История ставок</h2><a href="/admin/seo/costs">Обновить</a></div>
 <p hidden id="history-message" class="sub">Ставка сохранена. Обновите историю после ввода всех сумм.</p>
 ${table(['Товар','Начало действия','USDT за шт.'],rows,'Ставок пока нет. Если затрат нет, укажите 0. Для неизвестных расходов оставьте поле пустым.')}</section>`;
}
function digestView(d,stamp){
 const options=Array.from({length:24},(_,n)=>[n,String(n).padStart(2,'0')+':00']);
 return `<div class="grid"><section><div class="row"><h2>Ежедневная отправка</h2>${d.enabled?tag('Включена','ok'):tag('Выключена')}</div>
 ${text(d.available?'Чат · '+d.chat:'Командный чат Murr пока не подключён.')}${error(d.error)}
 <form data-tool="telegram" method="post"><div class="fields"><label>Час отправки · ${esc(d.zone)}<select name="hour">${choose(options,d.hour)}</select></label></div>
 <label class="check"><input type="checkbox" name="enabled"${d.enabled?' checked':''}${!d.available?' disabled':''}> Отправлять сводку за вчера</label>
 <div class="actions">${submit('Сохранить',!d.available)}</div></form>
 ${text(d.lastRun?'Последняя доставка · '+stamp(d.lastRun):'Подтверждённых отправок пока нет.')}
 ${text('В отчёте только общие показатели. При смене чата отправка приостановится.')}</section>
 <section><h2>Как выглядит отчёт</h2><pre>${esc(d.preview||'Отчёт ещё не готов.')}</pre></section></div>`;
}
function rankView(r,stamp){
 const rows=r.rows.map(row=>row.positions.map((p,i)=>{
  const change=p.position!=null&&p.previous!=null?p.previous-p.position:null;
  return `<tr><td>${esc(row.phrase)}<small>${sources[row.provider]} · ${date(row.day)}</small></td>
   <td>${i===0?'<b>murr.ac</b>':esc(p.domain)}</td><td>${num(p.position)}</td><td>${num(p.previous)}<small>${date(row.previousDay)}</small></td><td>${change?tag((change>0?'↑ ':'↓ ')+Math.abs(change),change>0?'ok':'off'):num(change)}</td></tr>`;
 }).join('')).join('');
 const history=r.history.map(h=>`<tr><td>${date(h.day)}</td><td>${esc(h.phrase)}<small>${sources[h.provider]}</small></td><td>${h.positions.map(p=>esc(p.domain)+' · '+num(p.position)).join('<br>')}</td></tr>`).join('');
 return `<section><div class="row"><h2>Google и Яндекс</h2>${tag(r.running?'Идёт проверка':r.enabled?'Включено':'Выключено',r.enabled?'ok':'')}</div>
 <div class="stats">${detail('Запросов за месяц',r.used)}${detail('Осталось запросов',r.remaining)}${detail('На одну проверку',r.phrases.length*2)}</div>
 ${text('Последняя проверка · '+stamp(r.lastRun)+(!r.running&&r.nextRun?' · Следующая · '+stamp(r.nextRun):''))}${error(r.error)}
 <form method="post" data-tool="competitors" class="actions"><input type="hidden" name="action" value="sync">${submit('Проверить сейчас',!r.enabled||r.running)}<a href="/admin/seo/competitors">Обновить данные</a></form></section>
 <section><h2>Сравнение позиций</h2>${text('Обновляем раз в неделю. Прочерк означает, что домена нет на первой странице выдачи или ещё нет замера.')}
 ${table(['Запрос','Домен','Место','Раньше','Динамика'],rows,r.enabled?'Данных ещё нет.':'Чтобы начать наблюдение, укажите ключ SerpApi и включите проверку.')}
 ${history?`<details><summary>История за 90 дней</summary>${table(['Дата','Запрос','Позиции'],history)}</details>`:''}</section>
 <section><h2>Настройки отслеживания</h2>${text('Одна фраза расходует два запроса за проверку. После включения первая проверка начнётся автоматически. Лимит Murr обновляется первого числа месяца по UTC. У SerpApi может быть свой платный тариф.')}
 <form method="post" data-tool="competitors" autocomplete="off">
 <input type="hidden" name="action" value="save">
 <div class="fields">
 <label>Рынок<select name="market">${choose([['RU','Россия'],['BY','Беларусь'],['US','США']],r.market)}</select></label>
 <label>Лимит запросов в месяц<input type="number" min="1" max="10000" name="budget" value="${r.budget}" required></label></div>
 <div class="fields"><label>Фразы · до 50, по одной в строке<textarea name="phrases" rows="5">${esc(r.phrases.join('\n'))}</textarea></label>
 <label>Домены · до 10, по одному в строке<textarea name="domains" rows="5" placeholder="Пусто — подберём конкурентов по выдаче">${esc(r.domains.join('\n'))}</textarea></label></div>
 <label>Ключ SerpApi<input type="password" name="key" autocomplete="new-password" maxlength="256" placeholder="${r.hasKey?'Сохранён. Оставьте пустым, чтобы не менять.':'Не задан'}"></label>
 ${r.hasKey?'<label class="check"><input type="checkbox" name="clearKey"> Удалить ключ и остановить проверки</label>':''}
 <label class="check"><input type="checkbox" name="enabled"${r.enabled?' checked':''}> Включить проверки через SerpApi</label>
 <div class="actions">${submit('Сохранить настройки')}</div></form></section>`;
}
export function createSeoTools({DB,monitor,search,ranks,digest,publisher,zone}){
 const stamp=d=>d&&Number.isFinite(Date.parse(d))?new Date(d).toLocaleString('ru-RU',{timeZone:zone,dateStyle:'short',timeStyle:'short'}):'—';
 const q=(sql,...args)=>DB.prepare(sql).bind(...args);
 async function page(name,params=new URLSearchParams()){
  switch(name){
   case 'audit':return template(name,auditView(await publisher.read(),stamp));
   case 'pages':return template(name,listing((await monitor.read()).urls));
   case 'index':return template(name,indexView(await monitor.read(),stamp,(await search.read(7)).providers));
   case 'ctr':return template(name,await ctrView(search,params));
   case 'telegram':return template(name,digestView(await digest.read(),stamp));
   case 'competitors':return template(name,rankView(await ranks.read(),stamp));
   case 'costs':{
    const today=new Date().toLocaleDateString('sv-SE',{timeZone:zone});
    const [products,history]=await DB.batch([
     q('SELECT id,name,price_cents,available FROM murr_products ORDER BY position,id'),
     q('SELECT product_id,since_day,unit_cents FROM murr_seo_costs ORDER BY since_day DESC,product_id')]);
    return template(name,costView(products.results,history.results,today,zone));
   }
   default:invalid('Нет такого отчёта.');
  }
 }
 async function action(name,data){
  if(!data||typeof data!=='object'||Array.isArray(data))invalid('Проверьте поля.');
  switch(name){
   case 'audit':
    if(data.action!=='sync')invalid('Неизвестное действие.');
    if(!await publisher.sync(true))invalid('Проверка уже идёт или недоступна. Запускайте не чаще раза в 10 минут.');
    break;
   case 'index':{
    // Do not hold the HTTP connection for the entire URL inspection queue.
    // monitor.sync owns the database lease and writes its result independently.
    const started=Date.now();
    let timer;
    try{
     return await Promise.race([
      monitor.sync(data.provider).then(()=>({ok:true})),
      new Promise(resolve=>{timer=setTimeout(()=>resolve({ok:true,pending:true,started}),5000)})
     ]);
    }finally{clearTimeout(timer)}
   }
   case 'costs':{
    const {amount,since,productId}=data;
    if(typeof productId!=='string'||!productId||productId.length>128)invalid('Выберите товар.');
    if(typeof since!=='string'||!/^[1-9]\d{3}-\d\d-\d\d$/.test(since)||!Number.isFinite(Date.parse(since))||new Date(since).toISOString().slice(0,10)!==since)invalid('Проверьте дату.');
    const match=typeof amount==='string'&&/^(\d{1,7})(?:[,.](\d{1,2}))?$/.exec(amount.trim());
    if(!match)invalid('Введите сумму от 0 до 9 999 999,99 USDT, не больше двух знаков после запятой.');
    const cents=Number(match[1])*100+Number((match[2]||'').padEnd(2,'0'));
    const [result]=await DB.batch([q(`INSERT INTO murr_seo_costs(product_id,since_day,unit_cents)
     SELECT id,?,? FROM murr_products WHERE id=?
     ON CONFLICT(product_id,since_day) DO UPDATE SET unit_cents=excluded.unit_cents`,since,cents,productId)]);
    if(!result.meta.changes)invalid('Такого товара уже нет в каталоге.');
    break;
   }
   case 'telegram':{
    if(!Number.isInteger(data.hour)||data.hour<0||data.hour>23||typeof data.enabled!=='boolean')invalid('Проверьте время отправки.');
    if(data.enabled&&!(await digest.read()).available)invalid('Командный чат Murr не подключён.');
    await digest.save({enabled:data.enabled,hour:data.hour});break;
   }
   case 'competitors':
    if(data.action==='sync')await ranks.sync();
    else if(data.action==='save')await ranks.save(data);
    else invalid('Неизвестное действие.');
    break;
   default:invalid('Этот отчёт доступен только для чтения.');
  }
  return {ok:true};
 }
 return {page,action};
}
