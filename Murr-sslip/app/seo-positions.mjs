// Owner-only, in-memory comparison of two single-period Search Console exports.
// The page and the tests use the same functions. No CSV data leaves the tab.
export function readPositions(input){
 const text=input.replace(/^\uFEFF/,'').trim();
 if(!text)throw Error('Файл пуст. Выберите CSV с данными за один период.');
 if(text.length>2*1024*1024)throw Error('Максимальный размер файла — 2 МБ.');
 const header=text.split(/[\r\n]/,1)[0];
 const sep=header.includes('\t')?'\t':header.includes(';')?';':',';
 const lines=[];
 let row=[],cell='',quoted=false,closed=false;
 for(let i=0;i<=text.length;i++){
  const c=text[i]??'\n';
  if(quoted){
   if(c==='"'){
    if(text[i+1]==='"'){cell+='"';i++}
    else{quoted=false;closed=true}
   }else cell+=c;
  }else if(c===sep||c==='\n'||c==='\r'){
   row.push(cell.trim());cell='';closed=false;
   if(row.length>30)throw Error('Слишком много столбцов. Выберите таблицу за один период.');
   if(c!==sep){
    if(row.some(Boolean))lines.push(row);
    if(lines.length>10001)throw Error('Максимум 10 000 строк в одном файле.');
    row=[];
   }
  }else if(c==='"'&&!closed&&!cell.trim()){quoted=true;cell=''}
  else if(closed&&!/\s/.test(c))throw Error('Ошибка после кавычек в CSV.');
  else cell+=c;
 }
 if(quoted)throw Error('В таблице не закрыты кавычки.');
 const labels=(lines.shift()||[]).map(t=>t.toLowerCase().replace(/\s+/g,' '));
 const find=regex=>{
  const indexes=labels.flatMap((s,i)=>regex.test(s)?[i]:[]);
  return indexes.length===1?indexes[0]:-1;
 };
 const queries=find(/^(?:top )?quer(?:y|ies)$|запрос/),pages=find(/^(?:top )?pages?$|страниц/);
 const clicks=find(/^(?:total )?clicks$|клик/),views=find(/^(?:total )?impressions$|показ(?:ы|ов)$/);
 const pos=find(/^(?:average |avg\.? )?position$|позици/);
 if((queries<0)===(pages<0)||[clicks,views,pos].includes(-1))
  throw Error('Выберите таблицу «Запросы» или «Страницы» за один период с кликами, показами и позицией.');
 const kind=pages>=0?'pages':'queries',rows=new Map();
 let skipped=0;
 const fail=n=>{throw Error('Проверьте значения в строке '+n+'. Нужен исходный CSV без правок.')};
 const integer=(s,n)=>{
  if(!/^(?:\d+|\d{1,3}(?:[ ,.\u00a0\u202f]\d{3})+)$/.test(s))fail(n);
  const number=Number(s.replace(/\D/g,''));
  if(!Number.isSafeInteger(number))fail(n);
  return number;
 };
 for(const [index,cells] of lines.entries()){
  const n=index+2;
  if(cells.length!==labels.length)fail(n);
  const key=cells[pages>=0?pages:queries];
  if(!key||key.length>4096)fail(n);
  if(kind==='pages'){
   let url;
   try{url=new URL(key,'https://murr.ac/')}catch{fail(n)}
   if(!/^https?:$/.test(url.protocol)||!['murr.ac','www.murr.ac'].includes(url.hostname)||
      !/^\/(?:(?:prices|payment|support|claude\/(?:pro|max|ultra))|(?:en\/)?(?:guides|materials)(?:\/[a-z0-9-]+)?)?$/.test(url.pathname)){skipped++;continue}
  }
  if(rows.has(key))throw Error('В таблице есть повторяющиеся строки. Проверьте раздел и период выгрузки.');
  const c=integer(cells[clicks],n),v=integer(cells[views],n),p=cells[pos].replace(',','.');
  const position=['','-','—','~','0'].includes(p)?null:Number(p);
  if(position!==null&&(!/^\d+(?:\.\d+)?$/.test(p)||!Number.isFinite(position)||position<=0))fail(n);
  rows.set(key,{name:key,clicks:c,views:v,ctr:v?100*c/v:null,position});
 }
 return {kind,rows,skipped};
}

export function comparePositions(current,previous){
 if(previous&&current.kind!==previous.kind)throw Error('Сравнивайте два файла одного типа. Оба должны содержать запросы или оба — страницы.');
 const keys=new Set([...current.rows.keys(),...(previous?.rows.keys()||[])]);
 const rows=[];
 for(const name of keys){
  const next=current.rows.get(name),old=previous?.rows.get(name);
  const delta=old?.position!=null&&next?.position!=null?Math.round((old.position-next.position)*100)/100:null;
  rows.push({name,next,old,delta});
 }
 return rows;
}

export function sortPositions(rows,key,dir){
 const value=row=>key==='delta'?row.delta:row.next?.[key];
 return [...rows].sort((a,b)=>{
  const tie=a.name.localeCompare(b.name,'ru');
  if(key==='name')return dir*tie;
  const x=value(a),y=value(b);
  if(x==null||y==null)return x==null&&y==null?tie:x==null?1:-1;
  return dir*(x-y)||tie;
 });
}

function positionsClient(){
 const $=id=>document.getElementById(id);
 const formatter=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
 const fmt=(n,end='')=>n==null?'—':formatter.format(n)+end;
 const step=40;
 let rows=[],page=0,key='views',dir=-1,revision=0;
 const cols=[...document.querySelectorAll('th button')];
 const cell=(tr,tag,value,style='')=>{
  const el=document.createElement(tag);el.className=style;el.textContent=value;tr.append(el);return el;
 };
 function render(){
  const term=$('filter').value.trim().toLowerCase();
  const data=sortPositions(term?rows.filter(r=>r.name.toLowerCase().includes(term)):rows,key,dir);
  const start=page*step;
  for(const btn of cols){
   const selected=btn.dataset.key===key;
   btn.parentElement.setAttribute('aria-sort',selected?(dir===1?'ascending':'descending'):'none');
   btn.querySelector('span').textContent=selected?(dir===1?' ↑':' ↓'):'';
  }
  $('body').replaceChildren();
  $('range').textContent=data.length?(start+1)+'–'+Math.min(start+step,data.length)+' из '+data.length:'Совпадений нет';
  $('prev').disabled=!page;$('more').disabled=start+step>=data.length;
  for(const {name,next,old,delta} of data.slice(start,start+step)){
   const tr=document.createElement('tr');
   const title=cell(tr,'th',name);title.scope='row';
   if($('earlier').files.length&&(!next||!old))cell(title,'small',next?'Только в текущей выгрузке':'Только в прошлой выгрузке');
   for(const prop of ['clicks','views','ctr','position']){
    const unit=prop==='ctr'?'%':'';
    const td=cell(tr,'td',fmt(next?.[prop],unit));
    if(old)cell(td,'small','было '+fmt(old[prop],unit));
   }
   cell(tr,'td',delta==null?'—':delta>0?'↑ '+fmt(delta):delta<0?'↓ '+fmt(-delta):'0',delta>0?'up':delta<0?'down':'');
   $('body').append(tr);
  }
 }
 const load=async file=>{
  if(file.size>2*1024*1024)throw Error('Максимальный размер файла — 2 МБ.');
  return readPositions(await file.text());
 };
 async function refresh(){
  const id=++revision,now=$('current').files[0],then=$('earlier').files[0];
  $('results').hidden=true;$('body').replaceChildren();$('filter').value='';page=0;rows=[];
  $('notice').className='';
  $('notice').textContent=now?'Читаю данные…':'Выберите CSV за текущий период. Для сравнения добавьте предыдущий.';
  if(!now)return;
  try{
   const [current,previous]=await Promise.all([load(now),then?load(then):null]);
   if(id!==revision)return;
   rows=comparePositions(current,previous);
   const paired=rows.filter(r=>r.next&&r.old).length;
   const pages=current.kind==='pages';
   $('dimension').textContent=pages?'Страница':'Запрос';
   const summary=['Строк в текущем файле — '+current.rows.size+'.'];
   if(previous)summary.push('В предыдущем — '+previous.rows.size+'. Совпало — '+paired+'.');
   if(pages)summary.push('Пропущено строк вне справочника и PDF — '+(current.skipped+(previous?.skipped||0))+'.');
   if(!rows.length)summary.push('Нет данных для показа. Проверьте фильтр и период.');
   $('notice').textContent=summary.join(' ');
   $('results').hidden=!rows.length;
   render();
  }catch(err){
   if(id!==revision)return;
   $('notice').className='down';$('notice').textContent=err.message;
  }
 }
 for(const id of ['current','earlier'])$(id).addEventListener('change',refresh);
 $('clear').onclick=()=>{$('current').value='';$('earlier').value='';refresh()};
 $('filter').oninput=()=>{page=0;render()};
 $('prev').onclick=()=>{if(page>0)page--;render()};
 $('more').onclick=()=>{page++;render()};
 for(const btn of cols)btn.onclick=()=>{
  const col=btn.dataset.key;
  dir=key===col?-dir:['position','name'].includes(col)?1:-1;
  key=col;page=0;render();
 };
 refresh();
}

export const positionsScript='(()=>{\n'+[readPositions,comparePositions,sortPositions,positionsClient].map(fn=>fn.toString()).join('\n')+'\npositionsClient();})();';

export function positionsPage(){
 return `<!doctype html>
<html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Позиции в Google · SEO · Murr</title><link rel="icon" href="/icon.svg">
<style>
:root{--ink:#252421;--muted:#656157;--accent:#9e4225;--stroke:#e5e1d8;--sheet:#fffefa;--serif:'Iowan Old Style','Palatino Linotype','Times New Roman',serif}
*{box-sizing:border-box}
body{margin:0;background:#f8f6f1;color:var(--ink);font:16px/1.45 -apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif;font-variant-numeric:tabular-nums}
main{max-width:1160px;margin:auto;padding:0 clamp(16px,4vw,48px) 48px}
a{color:inherit;text-decoration:none}
a:hover,summary:hover{text-decoration:underline;text-underline-offset:4px}
:focus-visible{outline:3px solid var(--accent);outline-offset:3px}
.top,.brand,header,.toolbar,nav{display:flex;align-items:center;gap:12px}
.top,header,.toolbar,nav{justify-content:space-between;flex-wrap:wrap}
.top{min-height:73px;border-bottom:1px solid var(--stroke)}
.top a{font-size:.92rem;color:var(--muted);padding-block:12px}
.brand{gap:9px;font:600 1.65rem var(--serif);letter-spacing:-.04em}
header{margin:30px 0 23px}h1,p,ol{margin:0}
h1{font:400 clamp(2.1rem,4.6vw,3.35rem)/1.08 var(--serif);letter-spacing:-.045em}
h2{font-size:1.13rem;line-height:1.3;font-weight:600;letter-spacing:-.02em;margin:0}
header p,#notice,footer,small{font-size:.91rem;color:var(--muted);overflow-wrap:anywhere}
header p,#notice{margin-top:8px}
section{min-width:0;background:var(--sheet);border:1px solid var(--stroke);border-radius:20px;padding:clamp(16px,2.4vw,25px);margin-bottom:16px}
summary{cursor:pointer;color:var(--accent);width:fit-content}
ol{font-size:.93rem;max-width:84ch;padding:12px 0 4px 20px}
li+li,footer p+p{margin-top:7px}
.files{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin:17px 0}
label{font-weight:550;font-size:.95rem;display:block;min-width:0}
button,input{color:inherit;border:1px solid var(--stroke);background:#f8f6f1;border-radius:12px;font-weight:400;line-height:1.35;padding:11px 14px;max-width:100%;font-family:inherit;font-size:.9rem}
button,input[type=file],input::file-selector-button{cursor:pointer}
input[type=file]{margin-top:8px;display:block;width:100%;font-weight:400;padding:9px}
input::file-selector-button{padding:10px 12px;border:0;border-radius:8px;background:var(--ink);color:#fffefa;margin-right:10px}
button:disabled{opacity:.5;cursor:default}
button:not(:disabled):hover{background:#ede9e0}
.up{color:#216247}.down,#notice.down{color:#a03928}
.wrap{overflow:auto;max-height:62vh;margin:16px 0}
table{width:100%;font-size:.9rem;line-height:1.35;border-collapse:collapse}
th,td{text-align:right;font-weight:500;vertical-align:top;padding:13px 10px;border-bottom:1px solid var(--stroke);white-space:nowrap}
th:first-child{text-align:left;overflow-wrap:anywhere;white-space:normal;min-width:170px;padding-left:0}
td,th:not(:first-child){width:1%}
small{display:block;font-weight:400;font-size:.8rem;margin-top:4px}
thead{position:sticky;top:0;background:var(--sheet)}
thead th{padding:0 6px}
th button{padding:10px 4px;border:0;background:transparent;color:var(--muted);white-space:nowrap;font-size:.84rem}
th[aria-sort=ascending] button,th[aria-sort=descending] button{color:var(--accent)}
footer{max-width:88ch;padding-top:5px}
@media(max-width:640px){.top{min-height:60px}.files{grid-template-columns:1fr}header{margin:23px 0 16px}.brand{font-size:1.45rem}.toolbar input{width:100%}nav{gap:5px;font-size:.84rem}nav button{padding:10px}}
</style>
<script defer src="/admin/seo/import.js"></script>
</head><body><main>
<div class="top"><span class="brand"><img src="/icon.svg" width="36" height="35" alt="">Murr</span><a href="/admin/seo/positions">← К поисковым запросам</a></div>
<header><div><h1>Позиции в Google</h1><p>Сравнение выгрузок из Search Console. Файлы обрабатываются только в этой вкладке.</p></div>
<button type="button" id="clear">Очистить</button></header>
<section aria-label="Загрузка CSV">
<details open><summary>Как подготовить выгрузки</summary>
<ol><li>В отчёте об эффективности поиска Google выберите murr.ac. Для сравнения всех страниц выгрузите весь сайт без фильтра по адресу. Для запросов фильтр обязателен, поскольку в таком CSV нет адресов страниц.</li>
<li>Выберите период и выгрузите CSV. Если скачался архив, распакуйте его и выберите таблицу «Запросы» либо «Страницы».</li>
<li>Для сравнения выгрузите ту же таблицу за предыдущий период той же длины с теми же фильтрами. Загружайте два отдельных файла, каждый до 2 МБ.</li></ol></details>
<div class="files">
<label>Текущий период<input type="file" id="current" accept=".csv,text/csv"></label>
<label>Предыдущий период · по желанию<input type="file" id="earlier" accept=".csv,text/csv"></label>
</div>
<p role="status" id="notice"></p>
<noscript>Включите JavaScript для локального сравнения файлов.</noscript>
</section>
<section id="results" hidden aria-label="Результаты">
<div class="toolbar"><h2>Показатели по строкам</h2><input id="filter" type="search" aria-label="Поиск по таблице" placeholder="Поиск по таблице" autocomplete="off"></div>
<div class="wrap" tabindex="0" role="region" aria-label="Таблица Google Search Console">
<table><thead><tr>
<th scope="col"><button data-key="name"><b id="dimension">Запрос</b><span></span></button></th>
<th scope="col"><button data-key="clicks">Клики<span></span></button></th>
<th scope="col"><button data-key="views">Показы<span></span></button></th>
<th scope="col"><button data-key="ctr">CTR<span></span></button></th>
<th scope="col"><button data-key="position">Ср. позиция<span></span></button></th>
<th scope="col"><button data-key="delta">Сдвиг позиции<span></span></button></th>
</tr></thead><tbody id="body"></tbody></table></div>
<nav aria-label="Страницы таблицы"><button id="prev">Назад</button><span id="range" role="status"></span><button id="more">Дальше</button></nav>
</section>
<footer>
<p>Сравнение идёт по точному совпадению запроса или адреса. Прочерк означает отсутствие данных. CTR равен доле кликов от показов.</p>
<p>Чем меньше средняя позиция, тем выше результат. Переход с 12-го места на 8-е даёт ↑ 4. Если строка есть только в одной выгрузке, сдвиг не рассчитывается.</p>
<p>Обновление страницы очищает отчёт. Для нового сравнения сохраните исходные файлы у себя.</p>
</footer></main></body></html>`;
}
