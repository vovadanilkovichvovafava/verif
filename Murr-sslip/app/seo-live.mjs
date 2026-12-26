/** Owner page. The API only returns aggregate rows and connection status. */
function liveClient(){
  'use strict';
  const $=id=>document.getElementById(id);
  const names={google:'Google',yandex:'Яндекс'},ids=Object.keys(names);
  const date=d=>/^\d{4}-\d\d-\d\d$/.test(d)?d.split('-').reverse().join('.'):'';
  const range=(a,b)=>date(a)&&date(b)?date(a)+' – '+date(b):'';
  const when=d=>d&&Number.isFinite(Date.parse(d))?new Date(d).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'}):'';
  const format=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
  const number=v=>Number.isFinite(v)?format.format(v):'—';
  const percent=v=>v==null?'—':v>0&&v<.01?'<0,01%':number(v)+'%';
  const words=new Intl.Collator('ru',{numeric:true,sensitivity:'base'});
  const norm=q=>q.trim().toLowerCase().replace(/\s+/g,' ');
  const tabs=[...document.querySelectorAll('[data-days]')];
  const headings=[...document.querySelectorAll('[data-sort]')];
  const pageSize=40;
  const sourceParam=new URLSearchParams(location.search).get('source');
  if(ids.includes(sourceParam))$('source').value=sourceParam;
  let days=14,sort='impressions',dir=-1,page=0,busy=false,report=null,pool=[];
  function prepare(body){
    const keywords=new Map();
    for(const q of body.keywords||[])if(typeof q==='string'&&q.trim())keywords.set(norm(q),q.trim());
    const topics=new Map();
    for(const group of body.topics||[]){
      if(!/^\/(?:(?:prices|payment|claude\/(?:pro|max|ultra))|guides(?:\/[a-z-]+)?)?$/.test(group.path))continue;
      for(const query of group.phrases)topics.set(norm(query),group);
    }
    const rows=[];
    for(const provider of body.providers){
      if(!ids.includes(provider.id))continue;
      const seen=new Set();
      for(const row of provider.rows||[]){
        if(typeof row.query!=='string')continue;
        const key=norm(row.query);
        if(!key)continue;
        seen.add(key);
        const {impressions:i,clicks:c,position:p,previous:prev}=row;
        const known=Number.isFinite(i)&&Number.isFinite(c);
        const position=Number.isFinite(p)&&p>0?p:null;
        const delta=position!=null&&Number.isFinite(prev)&&prev>0?Math.round((prev-position)*100)/100:null;
        rows.push({query:row.query,key,provider:provider.id,impressions:known?i:null,clicks:known?c:null,
          ctr:known&&i>0?100*c/i:null,position,prev,delta,tracked:keywords.has(key),known});
      }
      for(const [key,query] of keywords)if(!seen.has(key))rows.push({
        query,key,provider:provider.id,tracked:true,known:false,clicks:null,impressions:null,ctr:null,position:null,delta:null
      });
    }
    return rows.map(row=>({...row,topic:topics.get(row.key)}));
  }
  function compare(a,b){
    const u=a[sort],v=b[sort];
    if((u==null)!==(v==null))return u==null?1:-1;
    const c=u==null?0:typeof u==='string'?words.compare(u,v):u-v;
    return c*dir||words.compare(a.query,b.query)||words.compare(a.provider,b.provider);
  }
  function cell(parent,value,style=''){
    const el=document.createElement('td');
    el.textContent=value;el.className=style;
    parent.append(el);return el;
  }
  function render(){
    if(!report)return;
    const source=$('source').value,subset=$('subset').value,q=norm($('filter').value);
    for(const id of ids)$(id+'-box').hidden=source!=='all'&&source!==id;
    $('sources').classList.toggle('single',source!=='all');
    $('refresh').hidden=source!=='all'||!report.providers.some(p=>p.connected&&!p.blocked);
    $('live-title').textContent=(names[source]?names[source]+' · ':'')+'Позиции и клики';
    const topic=$('topic').value;
    const matches=pool.filter(row=>(source==='all'||row.provider===source)&&row.key.includes(q)&&
      (!topic||row.topic?.path===topic)&&
      (subset==='known'?row.known:subset==='tracked'?row.tracked:subset==='missing'?row.tracked&&!row.known:true));
    let clicks=0,impressions=0,weighted=0,weight=0,n=0;
    for(const r of matches){
      if(!r.known)continue;
      n++;clicks+=r.clicks;impressions+=r.impressions;
      if(r.position!=null&&r.impressions>0){weighted+=r.position*r.impressions;weight+=r.impressions}
    }
    $('clicks').textContent=number(n?clicks:null);
    $('impressions').textContent=number(n?impressions:null);
    $('ctr').textContent=percent(impressions?100*clicks/impressions:null);
    $('position').textContent=number(weight?weighted/weight:null);
    // Query filters cannot be attributed to individual buyers. The engine is known.
    // These are unique customer accounts, not a sum of per-engine counts.
    $('sales-link').href='/admin/seo?days='+days+'&through=yesterday#buyers';
    const sales=source==='all'||!report.sales?report.sales:
      report.sales.engines.find(r=>r.name===names[source])||{buyers:0,orders:0,paidCents:0};
    $('sales-scope').textContent=source==='all'?'По всем поисковикам':'Из поиска '+names[source];
    $('sales-count').textContent=number(sales?.buyers);
    $('sales-note').textContent=sales
      ?'Заказов — '+number(sales.orders)+' · Сумма — '+(sales.paidCents/100).toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2})+' USDT'
      :'Данные об оплатах временно недоступны.';
    $('sales-panel').hidden=false;
    $('counts').textContent='Строк с данными — '+number(n)+' из '+number(matches.length)+
      ' · Фраз в списке — '+number(report.keywords.length);
    const selected=report.providers.filter(p=>source==='all'||p.id===source);
    const connected=selected.some(p=>p.connected);
    $('empty').hidden=matches.length>0;
    $('empty').textContent=!connected?'Подключите источник, чтобы получать статистику автоматически.':
      q?'По этой фразе ничего не найдено. Измените запрос или фильтр.':
      subset==='missing'?'В списке нет фраз без данных.':subset==='tracked'?'В списке отслеживания пока нет фраз.':
      'За выбранный период источник пока не вернул запросы. Проверьте статус подключения или выберите другой период.';
    $('grid').hidden=$('pager').hidden=!matches.length;
    for(const b of headings)b.parentElement.setAttribute('aria-sort',sort!==b.dataset.sort?'none':dir>0?'ascending':'descending');
    page=Math.max(0,Math.min(page,Math.ceil(matches.length/pageSize)-1));
    const offset=page*pageSize,end=Math.min(offset+pageSize,matches.length);
    $('range').textContent=number(offset+1)+'–'+number(end)+' из '+number(matches.length);
    $('back').disabled=page===0;$('next').disabled=end>=matches.length;
    const list=document.createDocumentFragment();
    for(const r of matches.sort(compare).slice(offset,end)){
      const tr=document.createElement('tr');
      const name=cell(tr,r.query);
      if(r.topic){
        const target=document.createElement('a');
        target.href=(!r.topic.path.startsWith('/guides')||/[а-яё]/i.test(r.query)?'':'/en')+r.topic.path;
        target.className='topic-link';target.target='_blank';target.rel='noopener';
        target.textContent=r.topic.label+' ↗';target.title='Целевая страница Murr';
        name.append(target);
      }
      if(!r.known){
        const note=document.createElement('small');note.textContent='Нет данных';name.append(note);
      }
      cell(tr,names[r.provider],'source '+r.provider);
      cell(tr,number(r.clicks));cell(tr,number(r.impressions));cell(tr,percent(r.ctr));
      cell(tr,number(r.position));
      const d=r.delta;
      const change=cell(tr,d==null?'—':d===0?'0':(d>0?'↑ ':'↓ ')+number(Math.abs(d)),d>0?'up':d<0?'down':'');
      if(d!=null)change.title='В предыдущем периоде — '+number(r.prev);
      list.append(tr);
    }
    $('rows').replaceChildren(list);
  }
  function populate(data){
    pool=prepare(data);report=data;days=data.days;page=0;
    const menu=$('topic'),last=menu.value;
    menu.replaceChildren(new Option('Все темы',''));
    for(const group of data.topics||[]){
      menu.add(new Option(group.label+' · '+number(group.phrases.length),group.path));
    }
    if(last&&data.topics?.some(g=>g.path===last))menu.value=last;
    $('period').textContent=range(data.start,data.end);
    for(const tab of tabs)tab.setAttribute('aria-pressed',String(Number(tab.dataset.days)===days));
    for(const id of ids){
      const p=data.providers.find(x=>x.id===id)||{};
      const status=$(id+'-status'),stamp=when(p.lastSync),period=range(p.start,p.end);
      status.textContent=p.blocked?'Требуется повторный вход':p.error?'Ошибка':!p.connected?'Не подключён':!stamp?'Ожидает данных':'Подключён';
      status.className='status '+(p.blocked||p.error?'down':p.connected&&stamp?'up':'');
      $(id+'-date').textContent=!p.connected?'Нет доступа к статистике':stamp?'Обновлено '+stamp:'Пока нет успешных обновлений';
      $(id+'-period').textContent=period&&p.connected?'Данные за '+period:'';
      $(id+'-error').textContent=[p.error,p.blocked?'Для возобновления обновлений подключите источник заново.':''].filter(Boolean).join(' ');
      $(id+'-note').textContent=Array.isArray(p.notes)?p.notes.join(' '):'';
      $(id+'-remove').hidden=!p.connected;
      $(id+'-sync').hidden=!p.connected||!!p.blocked;
      $(id+'-settings').textContent=p.blocked?'Подключить заново':p.connected?'Настройки подключения':'Как подключить';
      $(id+'-submit').textContent=p.connected?'Заменить доступ':'Подключить';
      $(id+'-panel').open=false;
    }
    $('yandex-oauth').hidden=!data.yandexAuth;
    $('google-renew').hidden=!data.providers.find(p=>p.id==='google')?.oauth;
    $('refresh').hidden=!data.providers.some(p=>p.connected&&!p.blocked);
    $('results').hidden=$('sources').hidden=false;
    render();
  }
  function say(message,error=false){
    $('message').textContent=message;
    $('message').className=error?'down':'muted';
  }
  async function request(url,body){
    const response=await fetch('/api/admin/search'+url,{
      method:body?'POST':'GET',cache:'no-store',credentials:'same-origin',redirect:'error',
      headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,
      signal:AbortSignal.timeout(120000)
    });
    if(response.status===401){location.replace('/login?next=positions');throw Error('Войдите в Murr ещё раз.')}
    const data=await response.json().catch(()=>null);
    if(!response.ok||!data||body&&(url==='/authorize'?typeof data.url!=='string':data.ok!==true)){
      const msg=data?.error;
      // Do not display an unexpected upstream response containing credential fragments.
      if(typeof msg==='string'&&msg.length<280&&!/(?:PRIVATE KEY|access_token|client_secret|refresh_token|[a-z0-9_-]{28,})/i.test(msg))
        throw Error(msg);
      throw Error('Сервис не смог выполнить запрос. Проверьте доступ и повторите попытку.');
    }
    return data;
  }
  async function perform(task,period=days){
    if(busy)return;
    busy=true;
    $('board').inert=true;
    $('retry').hidden=true;
    say(task?'Обновляем подключение и статистику…':'Загружаем статистику…');
    try{
      if(task&&await task()==='redirect')return;
      const data=await request('?days='+period);
      populate(data);
      say('');
    }catch(error){
      $('retry').hidden=false;
      say(error.name==='TimeoutError'?'Сервис долго не отвечает. Обновите отчёт чуть позже.':
        error instanceof TypeError?'Не удалось загрузить отчёт. Проверьте соединение.':error.message,true);
    }finally{
      $('board').inert=false;busy=false;
    }
  }
  async function authorize(payload){
    const {url}=await request('/authorize',payload);
    let target;
    try{target=new URL(url)}catch{}
    if(target?.origin!=='https://accounts.google.com'||target.protocol!=='https:'||target.username||target.password)
      throw Error('Некорректный адрес входа Google. Переход отменён.');
    say('Переходим к подтверждению доступа в Google…');
    location.assign(target.href);
    return 'redirect';
  }
  $('google-renew').onclick=()=>perform(()=>authorize({reconnect:true}));
  const sync=provider=>perform(()=>request('/sync',{provider}));
  for(const id of ids){
    $(id+'-sync').onclick=()=>sync(id);
    $(id+'-remove').onclick=()=>{
      if(confirm('Отключить '+names[id]+' от Murr? Ключ и история отчётов этого источника будут удалены из Murr. Чтобы отозвать разрешение, отключите приложение также в настройках поисковика.'))
        perform(()=>request('/disconnect',{provider:id}));
    };
    $(id+'-form').onsubmit=event=>{
      event.preventDefault();
      const input=$(id+'-key');
      const file=id==='google'?input.files[0]:null;
      let secret=id==='yandex'?input.value.trim():'';
      input.value='';
      perform(async()=>{
        try{
          if(id==='google'){
            if(!file||file.size>32768)throw Error('Выберите JSON-файл Google Cloud до 32 КБ.');
            secret=await file.text();
            let key;
            try{key=JSON.parse(secret)}catch{throw Error('Не удалось прочитать JSON-файл Google Cloud.')}
            if(typeof key?.web?.client_id==='string'&&key.web.client_id.trim()&&
               typeof key.web.client_secret==='string'&&key.web.client_secret.trim()){
              return await authorize({value:secret});
            }
            if(key?.type!=='service_account'||!key.private_key||!key.client_email)
              throw Error('Выберите JSON веб-клиента OAuth или сервисного аккаунта Google.');
          }else if(!secret)throw Error('Укажите токен Вебмастера.');
          await request('/connect',{provider:id,value:secret});
        }finally{secret=''}
      });
    };
    $(id+'-panel').ontoggle=()=>{if(!$(id+'-panel').open)$(id+'-key').value=''};
  }
  window.addEventListener('pagehide',()=>{for(const id of ids)$(id+'-key').value=''});
  for(const b of tabs)b.onclick=()=>perform(null,Number(b.dataset.days));
  for(const b of headings)b.onclick=()=>{
    const k=b.dataset.sort;
    dir=k===sort?-dir:['query','provider','position'].includes(k)?1:-1;
    sort=k;page=0;render();
  };
  $('retry').onclick=()=>perform();
  $('refresh').onclick=()=>sync('all');
  $('back').onclick=()=>{page--;render();$('grid').scrollTop=0};
  $('next').onclick=()=>{page++;render();$('grid').scrollTop=0};
  $('source').addEventListener('change',()=>{
    const u=new URL(location.href),id=$('source').value;
    if(ids.includes(id))u.searchParams.set('source',id);else u.searchParams.delete('source');
    history.replaceState(null,'',u.href);window.dispatchEvent(new Event('murr-nav'));
    render();
  });
  for(const id of ['source','filter','subset','topic'])$(id).oninput=()=>{page=0;render();$('grid').scrollTop=0};
  perform();
}

export const liveScript='('+liveClient.toString()+')();';

function providerBox(id,name){
  const google=id==='google';
  return `<section id="${id}-box" class="panel sourcebox">
   <div class="row"><h2>${name}</h2><span class="status" id="${id}-status"></span></div>
   <p id="${id}-date"></p><p id="${id}-period"></p>
   <p class="down" id="${id}-error"></p><p id="${id}-note"></p>
   <div class="row">
    <button id="${id}-sync" hidden>Обновить</button>
    ${google?'<button id="google-renew" hidden>Повторить вход в Google</button>':'<a class="action" id="yandex-oauth"  href="/admin/seo/yandex/start" target="_blank" rel="noopener noreferrer" hidden>Получить токен Яндекса</a>'}
   </div>
   <details id="${id}-panel"><summary id="${id}-settings">Как подключить</summary>
   <form id="${id}-form" method="post" autocomplete="off">
    ${google?`<p>Включите Search Console API в Google Cloud и выберите один из двух способов.</p>
    <p><strong>Вход через Google.</strong> Создайте клиент OAuth типа «Веб-приложение». Добавьте разрешённый URI перенаправления <code>https://murr.ac/admin/seo/google/callback</code>. Скачайте JSON, выберите его ниже и подтвердите доступ в Google. В тестовом режиме повторяйте вход раз в 7 дней.</p>
    <p><strong>Сервисный аккаунт.</strong> Добавьте его адрес в Search Console с ограниченными правами на https://murr.ac/. Создайте для этого аккаунта ключ JSON и выберите его ниже.</p>
    <label>JSON из Google Cloud<input type="file" id="google-key" accept=".json,application/json" required></label>`:
    `<p>Получите токен в Яндексе и вставьте его сюда. Нужны права webmaster:hostinfo и webmaster:verify. Murr запрашивает только отчёты murr.ac.</p>
    <label>Токен Яндекс Вебмастера<input type="password" id="yandex-key" autocomplete="off" spellcheck="false" autocapitalize="off" required></label>`}
    <p>Доступ будет передан серверу Murr для автоматического обновления статистики.</p>
    <div class="row"><button id="${id}-submit" class="primary" type="submit">Подключить</button><button type="button" class="down" id="${id}-remove" hidden>Отключить</button></div>
   </form></details>
  </section>`;
}
export function livePage(){
  const columns=[['query','Запрос'],['provider','Поиск'],['clicks','Клики'],['impressions','Показы'],['ctr','CTR'],['position','Ср. позиция'],['delta','Сдвиг']];
  return `<!doctype html>
<html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Позиции и клики · SEO · Murr</title><link rel="icon" href="/icon.svg">
<style>
:root{--ink:#252421;--muted:#656157;--accent:#9e4225;--stroke:#e5e1d8;--sheet:#fffefa;--serif:'Iowan Old Style','Palatino Linotype','Times New Roman',serif}
*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0;background:#f8f6f1;color:var(--ink);font:16px/1.45 -apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif;font-variant-numeric:tabular-nums}
main{max-width:1160px;margin:auto;padding:0 clamp(16px,4vw,48px) 48px}
h1,h2,p,dl,dd{margin:0}a{color:inherit;text-decoration:none}
.row,nav,.brand,.filters,.period{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.row{justify-content:space-between}.top{min-height:73px;border-bottom:1px solid var(--stroke);padding-block:10px}
.brand{font:600 1.65rem var(--serif);letter-spacing:-.04em}
.top nav{font-size:.92rem;gap:16px;color:var(--muted)}
.top a:hover,summary:hover{text-decoration:underline;text-underline-offset:4px}
header{margin:30px 0 20px}
h1{font:400 clamp(2.1rem,4.6vw,3.35rem)/1.08 var(--serif);letter-spacing:-.045em;text-wrap:balance}
h2{font-size:1.13rem;line-height:1.3;font-weight:600;letter-spacing:-.02em}
p,small,footer,dt,#counts,#range,.muted{color:var(--muted);font-size:.89rem;overflow-wrap:anywhere}
p:not(:empty),small{display:block;margin-top:7px}
button,input,select,.action{font:inherit;font-size:.9rem;color:inherit;background:var(--sheet);border:1px solid var(--stroke);border-radius:11px;padding:10px 13px;line-height:1.4;min-height:42px}
button,select,.action,summary{cursor:pointer}
button:disabled{opacity:.42;cursor:default}
button:not(:disabled):hover,.action:hover{background:#f0ede6}
:focus-visible{outline:3px solid var(--accent);outline-offset:3px}
.period{gap:3px;border:1px solid var(--stroke);padding:4px;background:#f0ede6;border-radius:14px}
.period button{background:transparent;white-space:nowrap;border:none}
.period button[aria-pressed=true],.period button[aria-pressed=true]:hover,.primary{background:var(--ink);color:var(--sheet)}
.primary:not(:disabled):hover{background:#48453d}
#sales-panel{border-left:4px solid var(--accent);margin-bottom:16px;gap:14px}
#sales-panel strong{font:400 2.4rem/1 var(--serif);color:var(--accent);margin-right:12px}
#sales-panel h2{display:flex;align-items:center}
#sales-panel .action{margin-left:auto}
#sources{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:start;margin-bottom:16px}
#sources.single{grid-template-columns:1fr}.panel{min-width:0;background:var(--sheet);border:1px solid var(--stroke);border-radius:20px;padding:clamp(16px,2.4vw,25px)}
.status{font-size:.8rem;border-radius:30px;background:#f2efe9;padding:5px 11px;color:var(--muted)}
.up{color:#246448}.down{color:#9e3725}.status.up{background:#e2efe6}.status.down{background:#f9e3dc}
.sourcebox button,.action{padding:7px 12px;min-height:36px;margin-top:12px}
summary{font-size:.93rem;color:var(--accent);padding-top:10px}
form{padding-top:4px}form label{display:block;font-size:.9rem;margin-top:12px}
form input{display:block;width:100%;margin-top:5px}
#message:not(:empty){padding:12px 0}#retry{margin-bottom:12px}
.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));padding:20px 0;border-bottom:1px solid var(--stroke);margin-bottom:16px}
.stats div{border-left:1px solid var(--stroke);padding:0 16px}
.stats div:first-child{padding-left:0;border-left:0;color:var(--accent)}
dd{font:400 clamp(1.95rem,3.6vw,2.85rem)/1.1 var(--serif);letter-spacing:-.04em;overflow-wrap:anywhere;margin-top:5px}
.topic-link{display:block;width:fit-content;margin-top:3px;color:var(--accent);font-size:.8rem;text-decoration:underline;text-underline-offset:3px}
.filters input{flex:1;min-width:150px}.filters select{max-width:100%}
#grid{max-height:68vh;overflow:auto;margin-top:10px}table{width:100%;border-spacing:0;font-size:.91rem}
th{background:var(--sheet);position:sticky;top:0;z-index:1}
th,td{text-align:right;border-bottom:1px solid var(--stroke);padding:12px 9px;white-space:nowrap}
th:first-child,td:first-child{padding-left:0;text-align:left;white-space:normal;overflow-wrap:anywhere;min-width:175px}
th:nth-child(2),td:nth-child(2){text-align:left}
th{padding-block:0}th button{border:0;padding:8px 0;font-size:.83rem;color:var(--muted)}
th button:after{content:' ↕';color:#857e71}
th[aria-sort=ascending] button:after{content:' ↑';color:var(--accent)}
th[aria-sort=descending] button:after{content:' ↓';color:var(--accent)}
tbody tr:hover{background:#f9f6ef}
.source{font-size:.82rem;color:var(--muted)}
.source:before{content:'';display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:6px;background:#40668f}
.source.yandex:before{background:#c76543}
#pager{margin-top:16px}#empty{padding:20px 0 5px}
footer{padding:14px 0;max-width:92ch}
@media(max-width:720px){#sources{grid-template-columns:1fr}.stats{grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 0}.stats div:nth-child(odd){padding-left:0;border-left:0}.filters input{flex-basis:100%}.filters select{flex:auto}.period{width:100%}.period button{flex:1;padding:8px 4px;font-size:.84rem}.top nav{font-size:.84rem}#range{font-size:.8rem}#pager button{padding-inline:10px}header{margin:20px 0 14px}}
@media(max-width:360px){.period{display:grid;grid-template-columns:repeat(2,1fr)}#range{order:3;flex-basis:100%;text-align:center}}
</style>
<script defer src="/admin/seo/positions.js"></script>
</head><body><main>
<div class="top row"><span class="brand"><img src="/icon.svg" width="36" height="35" alt="">Murr</span><nav><a href="/admin/seo">← Трафик</a><a href="/admin/seo/import">Импорт CSV</a></nav></div>
<div class="row"><p role="status" id="message" aria-live="polite"></p><button id="retry" hidden>Повторить загрузку</button></div>
<div id="board">
<header class="row">
<div><h1 id="live-title">Позиции и клики</h1><p id="period"></p><p>Обновляем каждые 12 часов после подключения.</p></div>
<div class="period" role="group" aria-label="Период">${[7,14,30,90].map(n=>'<button data-days="'+n+'" aria-pressed="'+(n===14)+'">'+n+' дней</button>').join('')}</div>
</header>
<noscript>Включите JavaScript для просмотра поисковой статистики.</noscript>
<section class="panel row" id="sales-panel" hidden>
<div><h2><strong id="sales-count">—</strong>Покупатели из поиска</h2><p id="sales-note"></p>
<p><span id="sales-scope">По всем поисковикам</span> за выбранные даты. Фильтры запросов на покупки не влияют.</p></div>
<a class="action" id="sales-link" href="/admin/seo#buyers">Покупатели по источникам и страницам →</a></section>
<div id="sources" hidden>${providerBox('google','Google Search Console')}${providerBox('yandex','Яндекс Вебмастер')}</div>
<section class="panel" id="results" hidden>
<div class="row"><div><h2>Запросы</h2><p id="counts" aria-live="polite"></p></div><button id="refresh" class="primary" hidden>Обновить всё</button></div>
<dl class="stats">
<div><dt>Клики</dt><dd id="clicks">—</dd></div>
<div><dt>Показы</dt><dd id="impressions">—</dd></div>
<div><dt>CTR</dt><dd id="ctr">—</dd></div>
<div><dt>Средняя позиция</dt><dd id="position">—</dd></div>
</dl>
<div class="filters">
<input id="filter" type="search" aria-label="Поиск по фразе" placeholder="Найти запрос" autocomplete="off">
<select id="source" aria-label="Поисковая система"><option value="all">Обе системы</option><option value="google">Google</option><option value="yandex">Яндекс</option></select>
<select id="topic" aria-label="Тема запроса"><option value="">Все темы</option></select>
<select id="subset" aria-label="Показать запросы">
<option value="known">С данными</option><option value="tracked">Отслеживаемые</option><option value="missing">Без данных</option><option value="all" selected>Все запросы</option>
</select>
</div>
<p id="empty" hidden></p>
<div id="grid" tabindex="0" role="region" aria-label="Поисковые запросы">
<table><thead><tr>${columns.map(([key,label])=>'<th scope="col"><button data-sort="'+key+'">'+label+'</button></th>').join('')}</tr></thead>
<tbody id="rows"></tbody></table>
</div>
<nav id="pager" class="row" aria-label="Страницы запросов" hidden><button id="back">Назад</button><span id="range"></span><button id="next">Дальше</button></nav>
</section>
</div>
<footer><p>Ссылка под фразой ведёт на выбранную для неё статью. Фактические клики, показы и позиции появятся, когда поисковик вернёт их в отчёте. Запросы вне списка тоже попадают в таблицу.</p>
<p>Каждая фраза показана отдельно для Google и Яндекса. Показатели рассчитаны по выбранным строкам за весь период. CTR равен числу кликов, делённому на показы. Средняя позиция взвешена по показам с известной позицией.</p>
<p>Стрелка вверх означает, что позиция улучшилась по сравнению с предыдущим периодом. Прочерк означает отсутствие данных. Поисковые системы могут скрывать редкие запросы или отдавать статистику с задержкой.</p></footer>
</main></body></html>`;
}

async function oauthReturn(){
 const query=new URLSearchParams(location.search);
 history.replaceState(null,'','/admin/seo/positions');
 const status=document.getElementById('status');
 try{
  const result=await fetch('/api/admin/search/finish',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
   headers:{'Content-Type':'application/json'},body:JSON.stringify({code:query.get('code')||'',state:query.get('state')||''})});
  if(result.status===401){location.replace('/login?next=positions');return}
  const data=await result.json();
  if(result.ok&&data.ok){location.replace('/admin/seo/positions');return}
  status.textContent=data.error||'Подключение не завершилось.';
 }catch{status.textContent='Не удалось проверить подключение. Откройте отчёт заново.'}
}
export const returnScript='('+oauthReturn.toString()+')();';
