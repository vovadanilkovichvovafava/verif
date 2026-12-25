// Shared navigation for the native shop console and the independent reports.
export const toolPaths=['index','audit','costs','competitors','ctr','telegram','pages'];
const shop=[
 ['Заявки','orders','M3 13 6 4h12l3 9v7H3z M3 13h5l2 3h4l2-3h5'],
 ['Каталог','plans','M3 3h10l9 9-10 10-9-9ZM8 7v2h2V7Z'],
 ['Сводка','analytics','M4 21V10h3v11zm7 0V3h3v18zm7 0v-7h3v7Z'],
 ['Посещения','visits','M2 12Q12 -3 22 12Q12 27 2 12ZM9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0'],
 ['История','journal','M3 5v5h5m-5 0a9 9 0 1 1 1 7m8-10v6l3 2'],
 ['Поддержка','support','M4 5h16v11H9l-5 4ZM8 10h8'],
 ['Покупатели','users','M5 21a7 6 0 0 1 14 0M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z']
];
const seo=[
 ['Обзор SEO','','M3 18V4M3 18h18M6 14l5-6 4 3 6-7'],
 ['Покупатели из поиска','#buyers','M4 8h16l-1 13H5z M8 9V6a4 4 0 1 1 8 0v3 M9 15l2 2 4-4'],
 ['Воронка','#funnel','M3 4h18l-7 9v6l-4 2v-8z'],
 ['Прибыль','#profit','M12 2v20M17 7c0-4-10-4-10 1s10 2 10 8c0 5-10 5-10 1'],
 ['Себестоимость','/costs','M5 3h14v18H5zM8 7h8M9 12h1m4 0h1m-6 4h1m4 0h1'],
 ['Индексация','/index','M15 4H4v16h16V11M8 11l4 4 9-10'],
 ['Аудит сайта','/audit','M3 4h18v16H3z M3 9h18 M7 14l3 3 6-5'],
 ['Позиции и клики','/positions','M10 3a7 7 0 1 1-.01 0M15 15l6 6M7 11l3-3 3 2'],
 ['Google','/positions?source=google','M20 7A9 9 0 1 0 21 12h-9'],
 ['Яндекс','/positions?source=yandex','M17 21V3h-5a5 5 0 0 0 0 10h3M12 13l-6 8'],
 ['Низкий CTR','/ctr','M5 19 19 5M6 4a3 3 0 1 0 .01 0M18 14a3 3 0 1 0 .01 0'],
 ['Конкуренты','/competitors','M5 3v18M5 4h13l-3 5 3 5H5'],
 ['Страницы RU / EN','/pages','M3 5h7l2 2 2-2h7v14h-7l-2 2-2-2H3zM12 7v14'],
 ['Telegram','/telegram','M2 11 22 3l-4 18-7-6 6-7-9 5-6-2Z'],
 ['Импорт CSV','/import','M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5']
];
const link=(prefix,[label,url,d])=>`<a href="${prefix+url}"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>${label}</a>`;
export const seoLinks=()=>`<div class="mr-group" aria-label="SEO"><div class="mr-label">SEO</div>${seo.map(row=>link('/admin/seo',row)).join('')}</div>`;
export const railStyle=`
.mr-group{display:grid;align-content:start;margin:0 0 12px;gap:2px;flex-shrink:0}
.mr-group a,.mr-label{font:500 14px/1.26 -apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif;letter-spacing:normal}
.mr-group a{color:#35332d;text-decoration:none;display:flex;align-items:center;gap:11px;min-height:36px;border-radius:10px;padding:8px 11px;transition:background .16s}
.mr-group a svg{flex:none}.mr-group a:hover{background:#e8e4da}.mr-group a[aria-current]{background:#fffefa;box-shadow:0 1px 5px #3428150a;font-weight:600}.mr-group a[aria-current] svg{color:#c75d36}
.mr-label{margin:14px 11px 6px;font-size:12px;color:#726d61;font-weight:500;letter-spacing:.03em}
.mr-aside,.desk>aside{overflow-y:auto;scrollbar-width:thin;scrollbar-color:#d6d1c5 transparent;overscroll-behavior:contain}
@media(min-width:941px){
 .desk>aside{padding:21px 13px 15px}.desk .side-label{margin:19px 11px 6px;font-size:12px}
 .desk #menu{gap:2px}.desk #menu a,.desk .shop-link{min-height:36px;font-size:14px;padding:8px 11px;gap:11px;border-radius:10px}
 .desk #menu a svg.ico{width:19px;height:19px}
}
@media(max-width:940px){
 .desk>aside{overflow:visible}
 .desk>aside>.mr-group{display:flex;overflow-x:auto;gap:4px;padding-block:6px;border-top:1px solid #e0ddd3;align-items:center;scrollbar-width:thin;margin-bottom:0}
 .desk>aside>.mr-group a,.desk>aside>.mr-group .mr-label{white-space:nowrap;flex:none}
 .desk>aside>.mr-group .mr-label{margin:0 6px;color:#9e4225}
}`;
const reportStyle=railStyle+`
body.mr-layout{display:grid;grid-template-columns:clamp(215px,18vw,276px) minmax(0,1fr);margin:0}
.mr-layout>main{width:100%;min-width:0;margin-inline:auto;max-width:1450px;padding-inline:clamp(20px,3vw,60px)}
.mr-layout .top>.brand{display:none}.mr-layout .top{justify-content:flex-end;min-height:56px}
.mr-aside{height:100dvh;position:sticky;top:0;background:#f0eee7;border-right:1px solid #e0ddd3;color:#252421;padding:21px 13px;box-sizing:border-box}
.mr-aside .mr-brand{display:flex;align-items:center;gap:10px;font:600 30px/1.15 -apple-system,sans-serif;letter-spacing:-.05em;color:inherit;text-decoration:none;margin:0 10px 22px}
.mr-aside .mr-brand img{display:block;width:40px;height:38px}.mr-aside .mr-store{border-top:1px solid #e0ddd3;padding-top:12px}
.mr-mobile,.mr-toggle{display:none}
@media(max-width:940px){
 body.mr-layout{display:block}.mr-layout>main{padding-inline:4vw}.mr-mobile{display:flex;align-items:center;gap:8px;font:550 18px/1.2 -apple-system,sans-serif;padding:12px 4vw;background:#f0eee7;border-bottom:1px solid #e0ddd3;cursor:pointer}
 .mr-mobile span{margin-left:auto;font-size:14px}.mr-mobile img{width:30px}
 .mr-toggle{position:absolute;display:block;width:1px;height:1px;opacity:0}.mr-toggle:focus-visible+.mr-mobile{outline:2px solid #9e4225;outline-offset:-3px}
 .mr-aside{position:static;height:auto;max-height:70dvh;border-bottom:1px solid #ddd7ca;display:none;padding-block:4px}
 .mr-toggle:checked~.mr-aside{display:block}.mr-aside .mr-brand{display:none}
 .mr-group{grid-template-columns:repeat(auto-fit,minmax(170px,1fr))}.mr-group .mr-label{grid-column:1/-1}
}`;
export function frame(html){
 const aside=`<input type="checkbox" class="mr-toggle" id="mr-toggle" aria-label="Меню администратора"><label for="mr-toggle" class="mr-mobile"><img src="/icon.svg" alt="">Murr<span>☰ Меню</span></label>
 <aside class="mr-aside" aria-label="Управление"><a class="mr-brand" href="/admin"><img src="/icon.svg" alt="">Murr</a>
 <div class="mr-group"><div class="mr-label">Магазин</div>${shop.map(row=>link('/admin#',row)).join('')}</div>
 ${seoLinks()}<div class="mr-group mr-store"><a href="/">На витрину ↗</a></div></aside>`;
 return html.replace('</head>','<style>'+reportStyle+'</style><script defer src="/admin/seo/navigation.js"></script></head>')
  .replace('<body>','<body class="mr-layout">'+aside);
}
function highlight(){
 const links=[...document.querySelectorAll('.mr-aside .mr-group a')];
 function update(){
  const url=new URL(location.href);
  const target=url.pathname+(url.pathname==='/admin/seo'?url.hash:
   url.pathname==='/admin/seo/positions'&&['google','yandex'].includes(url.searchParams.get('source'))?'?source='+url.searchParams.get('source'):'');
  // Keep the selected reporting period during navigation among funnel, profit and customers.
  if(url.pathname==='/admin/seo'){
   for(const a of links)if(a.pathname===url.pathname)a.search=url.search;
   for(const a of document.querySelectorAll('main .period a'))a.hash=url.hash;
  }
  let chosen=links.find(a=>(a.pathname==='/admin/seo'?a.pathname+a.hash:a.getAttribute('href'))===target);
  if(!chosen)chosen=links.find(a=>a.pathname===url.pathname&&!a.hash);
  for(const a of links)if(a===chosen)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  if(chosen){
   const el=chosen.closest('aside');
   if(chosen.offsetTop+chosen.offsetHeight>el.clientHeight||chosen.offsetTop<el.scrollTop)el.scrollTop=chosen.offsetTop-el.clientHeight*.65;
  }
 }
 for(const a of links)a.addEventListener('click',()=>{document.getElementById('mr-toggle').checked=false});
 window.addEventListener('hashchange',update);window.addEventListener('murr-nav',update);update();
}
export const navScript='('+highlight.toString()+')();';
