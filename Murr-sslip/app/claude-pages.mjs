import {paymentCompare} from './comparison.mjs';
import {activePlans} from './store-pages.mjs';
import {storeHeader,storeDialogs} from './store-shell.mjs';

// Each page describes one monthly account offer in the live Murr catalogue.
// Limits are published by Anthropic, prices come exclusively from the store.
const plans=new Map([
 ['/claude/pro',{
  id:'cp',name:'Claude Pro',image:'claude-pro.webp',
  lead:'Для писем, разбора документов и первых задач в Claude Code.',
  heading:'Когда стоит переходить с Free на Pro?',
  limits:'У Pro лимит на пять часов как минимум в пять раз выше, чем у Free. В подписку входят проекты и Claude Code.',
  example:'Например, для еженедельного отчёта создайте проект, добавьте шаблон и инструкции. В следующий раз останется приложить свежие данные и проверить цифры в отчёте.',
  check:'Если на бесплатном тарифе вы успеваете закончить работу до появления предупреждения о лимите, переход можно отложить.',
  guide:'/guides/claude-projects',guideName:'Как настроить проект в Claude'
 }],
 ['/claude/max',{
  id:'cm',name:'Claude Max',image:'claude-max.webp',
  lead:'Для тех, кому регулярно не хватает лимита Pro в течение рабочего дня.',
  heading:'Чем лимиты Max отличаются от Pro?',
  limits:'Лимиты Max на пять часов и на неделю в пять раз выше, чем у Pro. Чаты и Claude Code расходуют общий лимит.',
  example:'Допустим, утром вы правите код, а после обеда разбираете отчёты. Если к этому моменту Claude часто просит подождать, проверьте, когда обновится лимит.',
  check:'Если работу прерывает лимит на пять часов, Max даст больше запаса. Если один файл целиком не помещается в чат, увеличение недельного лимита эту проблему не решит.',
  guide:'/guides/claude-usage-limits',guideName:'Как понять, какой лимит закончился'
 }],
 ['/claude/ultra',{
  id:'cu',name:'Claude Ultra',image:'claude-ultra.webp',
  lead:'Для долгих задач, когда важно работать без перерыва на сброс пятичасового лимита.',
  heading:'Когда Ultra удобнее Max?',
  limits:'Недельный лимит Ultra в десять раз выше, чем у Pro, и вдвое выше, чем у Max. Anthropic снимает пятичасовой лимит Ultra только для подтверждённых аккаунтов.',
  example:'Например, при переносе проекта на новую версию библиотеки вы хотите за один день проверить зависимости, обновить код и разобрать ошибки тестов. Если на Max работу прерывает именно пятичасовой лимит, уточните у поддержки статус аккаунта до покупки.',
  check:'Недельный лимит сохраняется и после подтверждения. Если его хватает и на Max, оцените, как часто вы прерываете работу из-за лимита на пять часов.',
  guide:'/guides/claude-plans',guideName:'Чем отличаются Pro, Max и Ultra'
 }]
]);
export const claudeRoutes=new Map([...plans].map(([path,plan])=>[path,plan.name]));
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const schema=entry=>'<script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org',...entry}).replaceAll('<','\\u003c')+'</script>';
const money=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});

// Only direct monthly offers for one account have a product URL.
function catalogue(publicRows){
 const live=new Map();
 for(const [path,plan] of plans){
  const row=publicRows.find(p=>p.id===plan.id&&p.brand==='claude'&&p.period==='month'&&!p.inquiry&&Number(p.min_qty)===1);
  if(row)live.set(path,row);
 }
 return live;
}
export async function liveClaudePaths(db){
 return [...catalogue(await activePlans(db)).keys()];
}

export async function claudePage(path,base,db){
 const plan=plans.get(path);
 if(!plan)return null;
 const rows=await activePlans(db),live=catalogue(rows),row=live.get(path);
 if(!row)return null;
 const origin=new URL(base).origin,url=origin+path,src='/visual/'+plan.image,image=origin+src;
 const usd=Number(row.price_cents)/100,price=money.format(usd)+' $';
 const title='Купить подписку '+plan.name+' на месяц — цена и оплата | Murr';
 const description='Новый аккаунт с подпиской '+plan.name+' на месяц за '+price+'. '+plan.lead+' Оплата через СБП и условия продления в Murr.';
 const comparison=paymentCompare(rows,n=>money.format(n)+' $',escape,plan.name);
 const crumbs=[['Главная','/'],['Цены','/prices'],[plan.name,path]];
 const related=[...live.keys()].filter(key=>key!==path).map(key=>'<a href="'+key+'">'+plans.get(key).name+'</a>');
 return `<!doctype html><html lang="ru"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${escape(title)}</title><meta name="description" content="${escape(description)}">
<link rel="canonical" href="${escape(url)}"><meta name="robots" content="max-image-preview:large">
<meta name="theme-color" content="#f8f6f0"><link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png"><link rel="apple-touch-icon" href="/icon-192.png">
<meta property="og:url" content="${escape(url)}"><meta property="og:type" content="website"><meta property="og:site_name" content="Murr">
<meta property="og:title" content="${escape(title)}"><meta property="og:description" content="${escape(description)}">
<meta property="og:image" content="${escape(image)}"><meta property="og:image:alt" content="Подписка ${plan.name} в Murr">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${escape(image)}">
${schema({'@type':'BreadcrumbList',itemListElement:crumbs.map(([name,href],i)=>({'@type':'ListItem',position:i+1,name,item:origin+href}))})}
${schema({'@type':'Product',name:row.name,sku:row.id,url,image,description:plan.lead,offers:{
 '@type':'Offer',url,price:usd.toFixed(2),priceCurrency:'USD',availability:'https://schema.org/InStock',seller:{'@type':'OnlineStore',name:'Murr',url:origin+'/'}
}})}
<link rel="stylesheet" href="/style.css"><script defer src="/reading.js"></script>
</head><body>${storeHeader('/prices')}
<main class="wrap store-page claude-page">
 <div class="trail"><a href="/">Главная</a> / <a href="/prices">Цены</a> / ${plan.name}</div>
 <section class="claude-intro">
  <div>
   <h1>Купить подписку <em>${plan.name}</em></h1>
   <p class="claude-lead">${plan.lead}</p>
   <p class="claude-cost"><strong><span data-usd="${usd}">${price}</span></strong> за месяц на новом аккаунте</p>
   <div class="claude-actions"><a class="btn accent" href="/#plan/${plan.id}">Выбрать ${plan.name}</a><a href="${comparison?'#compare':'/prices'}">Сравнить цены</a></div>
  </div>
  <img class="claude-illustration" src="${src}" width="480" height="270" fetchpriority="high" alt="Подписка ${plan.name} в Murr">
 </section>
 ${comparison?'<div id="compare" data-plan-name="'+plan.name+'">'+comparison+'</div>':''}
 <section class="claude-choice">
  <h2>${plan.heading}</h2>
  <p>${plan.limits}</p>
  <p>${plan.example}</p>
  <p>${plan.check}</p>
  <p class="claude-source">Условия тарифов опубликованы на <a href="https://claude.com/pricing">сайте Anthropic</a>. Число сообщений зависит от модели, длины чата и размера файлов.</p>
  <p><a href="${plan.guide}">${plan.guideName} →</a></p>
 </section>
 <section class="claude-order">
  <h2>Как оформить подписку</h2>
  <div class="claude-options">
   <div><h3>Новый аккаунт</h3>
    <p>Выберите «<a href="/#plan/${plan.id}">${escape(row.name)}</a>» и добавьте товар в корзину. Пополните баланс Murr <a href="/payment">через СБП</a> и подтвердите заказ в кабинете.</p>
   </div>
   <div><h3>Свой аккаунт</h3>
    <p>Чтобы сохранить чаты, оформите оплату на своём аккаунте. Сообщите <a href="/support">поддержке</a> тариф и страну выставления счёта. Поддержка даст все инструкции и уточнит итоговую сумму до оплаты.</p>
   </div>
  </div>
  <h2>Когда доступна бесплатная замена?</h2>
  <p>При блокировке мы бесплатно заменим аккаунт, только если вы регулярно продлеваете подписку на этом же аккаунте через Murr. Покупка аккаунта, первый платёж и единоразовая оплата сами по себе права на замену не дают.</p>
  <p>Для ранее оплаченных заказов действуют условия на момент оплаты. <a href="/terms">Условия замены в пункте 4.3.1 оферты</a>.</p>
 </section>
 ${related.length?'<p class="claude-related">Другие подписки в Murr &nbsp; '+related.join(' &nbsp;·&nbsp; ')+'</p>':''}
</main>${storeDialogs}</body></html>`;
}

export const claudeCSS=`
.claude-page p{max-width:740px;font-size:1.05rem;line-height:1.6;margin:0 0 12px}
.claude-page p a{color:#953d27;text-decoration:underline;text-underline-offset:.2em}
.claude-page h2{font-size:clamp(1.55rem,3vw,2.1rem);line-height:1.14;margin:30px 0 14px;letter-spacing:-.03em}
.claude-page .claude-intro{display:grid;grid-template-columns:1fr 1fr;gap:clamp(20px,4vw,48px);align-items:center;padding:12px 0 38px;border-bottom:1px solid var(--line)}
.claude-intro>div{min-width:0}
.claude-page h1{font-size:clamp(2.2rem,4.7vw,3.8rem);letter-spacing:-.05em;margin-bottom:16px}
.claude-page h1 em{display:block}
.claude-page #compare{padding-top:28px;margin-bottom:24px}
.claude-page .claude-lead{font-size:clamp(1.06rem,1.8vw,1.25rem);color:var(--muted);line-height:1.45}
.claude-illustration{width:100%;height:auto;aspect-ratio:16/9;object-fit:contain;border-radius:20px;display:block;min-width:0}
.claude-page .claude-cost{display:flex;flex-wrap:wrap;gap:0 10px;align-items:baseline;margin:18px 0;color:var(--muted);font-size:1rem}
.claude-cost strong{font-size:2rem;color:var(--ink);font-weight:550;letter-spacing:-.04em}
.claude-actions{display:flex;align-items:center;gap:16px 22px;flex-wrap:wrap}
.claude-actions .btn.accent{margin:0;text-align:center;background:#b4492a}
.claude-actions .btn.accent:hover{background:#963a20}
.claude-actions a:not(.btn){color:#953d27;text-decoration:underline;text-underline-offset:.2em}
.claude-page .claude-source{font-size:.95rem;color:var(--muted)}
.claude-order{margin-top:30px;border-top:1px solid var(--line)}
.claude-options{display:grid;grid-template-columns:1fr 1fr;gap:30px}
.claude-options h3{font-size:1.48rem;margin-bottom:5px;letter-spacing:-.025em}
.claude-page .claude-related{border-top:1px solid var(--line);margin:30px 0 0;padding-top:24px;max-width:none}
.claude-related a{display:inline-block}
@media(max-width:760px){
 .claude-page .claude-intro{grid-template-columns:1fr;gap:24px;padding-bottom:24px}
 .claude-page h1{font-size:clamp(2.1rem,10vw,3.15rem)}
 .claude-illustration{max-width:500px;justify-self:center}
 .claude-options{grid-template-columns:1fr;gap:8px}
}
@media(max-width:420px){.claude-actions{justify-content:center}.claude-actions .btn{width:100%}}`;
