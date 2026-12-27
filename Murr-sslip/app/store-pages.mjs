import {storeHeader,storeDialogs} from './store-shell.mjs';
import {paymentCompare} from './comparison.mjs';
// Store pages share the public catalogue. No personal orders or account details.
import {offers,offerFor,combineOffers,protection,productArt,tierTable} from './offers.mjs';
export const storeRoutes=new Map([
 ['/prices','Цены'],['/payment','Как купить'],['/support','Поддержка']
]);
const e=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const json=o=>'<script type="application/ld+json">'+JSON.stringify(o).replaceAll('<','\\u003c')+'</script>';
export async function activePlans(db){
 if(!db?.prepare)return [];
 // Read only display fields. Disabled rows still shadow an enquiry with the
 // same ID or name. Never use a disabled row as the first visible card.
 const [list]=await db.batch([db.prepare("SELECT id,name,note,price_cents,min_qty,max_qty,available,brand,period FROM murr_products ORDER BY position,id").bind()]);
 const visible=[],excluded=[];
 for(const p of list.results){
  const offer=offerFor(p);
  const subscription=p.period==='month'&&['claude','chatgpt'].includes(p.brand);
  if(Number(p.available)!==1||!Number.isSafeInteger(Number(p.price_cents))||Number(p.price_cents)<=0||
     !/^[a-zA-Z0-9_-]+$/.test(p.id)||(!subscription&&!offer)){
   excluded.push(p);
   continue;
  }
  visible.push(offer?{...p,brand:offer.brand}:p);
 }
 if(!visible.length)return [];
 // Exclusions go last so a hidden Claude tier cannot shift the insertion point.
 const active=new Set(visible.map(p=>p.id));
 return combineOffers([...visible,...excluded]).filter(p=>p.inquiry||active.has(p.id));
}
const usdLabel=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
const dollars=(cents,qty=1)=>`<span data-usd="${Number(cents)/100}"${qty>1?' data-qty="'+qty+'"':''}>${usdLabel.format(Number(cents)*qty/100)} $</span>`;
const productLink=p=>'/#plan/'+p.id;
const claudePages=new Map([['cp','pro'],['cm','max'],['cu','ultra']]);
const planSlug=p=>p.brand==='claude'&&p.period==='month'&&Number(p.available)===1&&Number(p.min_qty)===1&&!p.inquiry?claudePages.get(p.id):null;
function detailLink(p){
 const slug=planSlug(p);
 return slug?'/claude/'+slug:productLink(p);
}
const priceLabel=p=>p.inquiry?(p.regular?'Продление от ':'от ')+dollars(p.tiers[0].amount*100):dollars(p.price_cents);
const initialPrice=p=>p.regular?'<small class="first-payment">Первый платёж от '+dollars(p.tiers[0].first*100)+'</small>':'';
const periodLabel=p=>p.inquiry?'':p.period==='once'?'разово':Number(p.max_qty)>1?'за место в месяц':'в месяц';
const action=p=>p.inquiry?'Тариф и оплата':'Выбрать';
export function firstCards(rows){
 return rows.slice(0,9).map(p=>`<article class="card">${productArt(p)}<h3><a href="${detailLink(p)}">${e(p.name)}</a></h3><p>${e(p.note)}</p>${protection(p)}<div class="foot"><div class="price${p.inquiry?' by-request':''}">${priceLabel(p)}${initialPrice(p)}${p.inquiry?'':'<small>'+periodLabel(p)+'</small>'}</div><a class="btn outline" href="${productLink(p)}">${p.inquiry?action(p):'Подробнее'}</a></div></article>`).join('');
}
function priceTable(rows){
 if(!rows.length)return '<p>Подписок в продаже пока нет. Уточните наличие в <a href="/support">поддержке</a>.</p>';
 return '<div class="rate-list">'+rows.map(p=>{
 const min=Number(p.min_qty);
 const minimum=!p.inquiry&&p.period==='month'&&min>1?`<p>Минимум ${min} ${min%100>=11&&min%100<=14?'мест':min%10===1?'место':[2,3,4].includes(min%10)?'места':'мест'} · ${dollars(p.price_cents,min)} в месяц</p>`:'';
 const slug=planSlug(p);
 const art=slug?`<img class="rate-art" src="/visual/claude-${slug}.webp" width="480" height="270" alt="${e(p.name)}" loading="lazy">`:productArt(p,'rate-art');
 const title=slug?`<a href="${detailLink(p)}">${e(p.name)}</a>`:e(p.name);
 return `<div class="rate">${art}
 <div class="rate-info"><h2>${title}</h2><p>${e(p.note)}</p>${protection(p)}${tierTable(p,n=>dollars(n*100),e)}</div>
 <div class="rate-action"><div class="rate-price"><strong>${priceLabel(p)}</strong>${initialPrice(p)}${periodLabel(p)}${minimum}</div>
 <a class="btn outline" href="${productLink(p)}">${action(p)}<span class="rate-sr"> ${e(p.name)}</span> ↗</a></div></div>`;
 }).join('')+'</div>';
}
function serviceLinks(rows){
 const links=rows.filter(p=>offers.some(o=>o.brand===p.brand)).map(p=>'<a href="'+productLink(p)+'">'+e(p.name)+'</a>');
 return links.length?'<div class="service-links">'+links.join('')+'</div>':'';
}
const replacementTerms='При блокировке мы бесплатно заменим аккаунт, только если вы регулярно продлеваете подписку на этом же аккаунте через Murr. Покупка аккаунта, первый платёж и единоразовая оплата сами по себе права на замену не дают. Для ранее оплаченных заказов действуют <a href="/terms">условия на момент оплаты</a>.';
const pages={
 '/prices':{
  title:'Тарифы Claude (Клод) и ChatGPT — цены и оплата в Murr',
  description:'Сравните цены на подписки Claude в Murr и стоимость мест для команды. Узнайте, как заказать ChatGPT или оплатить Claude и ChatGPT на своём аккаунте.',
  h:'Сколько стоят Claude и ChatGPT в Murr',lead:'Сравните цены за месяц. Перед оплатой поддержка подтвердит итог с учётом налога по стране выставления счёта.',
  content:async db=>{
   const rows=await activePlans(db);
   const comparison=rows.length?paymentCompare(rows,n=>dollars(n*100),e):'';
   return (comparison?'<div id="compare">'+comparison+'</div>':'')+priceTable(rows)+`
  <h2>Как выбрать тариф</h2>
  <p>Если хотите продолжить работу со своими чатами, выберите оплату на текущем аккаунте. Для команды сравнивайте стоимость всех мест за месяц.</p>
  <p>Упёрлись в лимит Claude? Проверьте, <a href="/guides/claude-usage-limits">что именно закончилось</a>. Если выбираете подписку впервые, <a href="/guides/claude-plans">сравните возможности тарифов</a>.</p>`;
  },
  btn:'Как оплатить',to:'/payment'
 },
 '/payment':{
  title:'Как оплатить подписку Claude или ChatGPT через СБП или в USDT в Murr',
  description:'Как купить подписку Claude или ChatGPT в Murr, уточнить цену и пополнить баланс через СБП или в USDT. Что проверить, если вы оплачиваете свой аккаунт.',
  h:'Как купить подписку Claude или ChatGPT через СБП или в USDT',lead:'Пополнение проходит через оператора. До перевода уточните, какой аккаунт будете использовать и сколько нужно внести.',
  content:async db=>`<ol class="buy-steps"><li><h2>Выберите способ оплаты</h2>
  <p><a href="/prices#compare">Сравните цены на первый месяц и продление</a> для нужного тарифа. Уже пользуетесь Claude или ChatGPT? Выберите оплату на текущем аккаунте. В свой аккаунт вы входите сами.</p>
  <p>При регулярной оплате продление дешевле первого платежа. Каждое продление вы подтверждаете отдельно. Автоматических списаний нет.</p></li>
  <li><h2>Выберите способ оплаты</h2><p>В карточке нажмите «Тариф и оплата». Для готового аккаунта перейдите к оформлению из корзины. Войдите в Murr или создайте аккаунт.</p><p><strong>USDT.</strong> В заявке укажите почту, ник Telegram и для оплаты своей подписки — страну выставления счёта. В корзине уже учтён остаток на балансе. Заявка не списывает деньги. Не переводите средства, пока оператор в чате Murr не подтвердит итог, сеть и адрес кошелька.</p><p><strong>СБП.</strong> Напишите в <a href="/#support">чат Murr</a>. Укажите сервис, тариф, способ оплаты и страну выставления счёта. Поддержка рассчитает итог с налогом и сообщит, сколько рублей перевести и сколько USDT поступит на баланс.</p></li>
  <li><h2>Пополните баланс и подтвердите заказ</h2><p>Войдите в <a href="/#profile">кабинет Murr</a>. После пополнения через СБП или в USDT проверьте баланс. Если добавили товар в корзину, подтвердите заказ в ней. Если оформляете через поддержку, следуйте инструкциям в чате. Статус заказа появится во вкладке <a href="/#orders">«Заказы»</a>.</p></li></ol>
  <h2>Когда действует бесплатная замена?</h2><p>${replacementTerms}</p>
  <h2>Деньги списались, а баланс не изменился</h2><p>Не повторяйте перевод. Для проверки укажите в чате только дату, время и сумму платежа. Банковские данные и коды подтверждения вводите только в приложении или на сайте банка.</p>`+serviceLinks(await activePlans(db)),
  btn:'Выбрать подписку',to:'/#catalog'
 },
 '/support':{
  title:'Поддержка Murr — помощь с оплатой Claude и ChatGPT',
  description:'Как уточнить цену подписки ChatGPT, проверить заказ Claude, узнать статус оплаты и обратиться за помощью в поддержку Murr.',
  h:'Поддержка Murr',lead:'По уже оформленному заказу напишите нам из того же аккаунта Murr. Так оператор быстрее найдёт покупку.',
  content:async db=>`<h2>Заблокировали аккаунт?</h2><p>${replacementTerms}</p>
  <p>Найдите номер заказа во вкладке <a href="/#orders">«Заказы»</a> и отправьте его в <a href="/#support">чат Murr</a>. Замена не снимает блокировку и не гарантирует перенос переписки.</p>
  <h2>Как узнать итоговую цену?</h2><p><a href="/prices#compare">Сравните способы оплаты</a> и напишите в чат, какой сервис и тариф выбрали. Укажите страну выставления счёта. Поддержка подтвердит сумму с учётом налога до оплаты.</p>
  <h2>Где найти доступ к Claude?</h2><p>Откройте нужную покупку в «Заказах». Данные готового аккаунта появятся в сообщении магазина после выдачи.</p>
  <h2>Как отменить или продлить заказ?</h2><p>До выдачи заказ можно отменить в кабинете. Деньги вернутся на баланс Murr. Для продления через поддержку напишите в чат. Если покупали через корзину, откройте выданный заказ и выберите «Продлить». Сверьте цену перед подтверждением.</p>
  <h2>Не получается войти</h2><p>Если не пришло письмо от Claude, проверьте <a href="/guides/claude-login-support">адрес и способ входа</a>. Если не открывается сам кабинет Murr, напишите на <a href="mailto:support@murr.ac">support@murr.ac</a>.</p>
  <h2>Что написать оператору</h2><p>Укажите номер заказа и опишите, на каком шаге возникла проблема. Если видите ошибку, приведите её текст без личных и платёжных данных. По вопросам перевода пригодится <a href="/payment">порядок оплаты через СБП</a>.</p>`+serviceLinks(await activePlans(db)),
  btn:'Открыть чат Murr',to:'/#support'
 }
};
export const storeCSS=`
.wrap.store-page{max-width:1000px;padding-bottom:72px;overflow-wrap:anywhere}
.store-page .trail{margin:38px 0 20px;font-size:.92rem;color:var(--muted)}
.store-page h1{max-width:820px;line-height:1.04;font-size:clamp(2.2rem,6.4vw,4.35rem);text-wrap:balance}
.store-page main>p,.store-page .buy-steps p{max-width:740px;font-size:1.05rem;line-height:1.6;margin:0 0 12px}
.store-page main>.lede{font-size:clamp(1.1rem,2vw,1.3rem);color:var(--muted);margin:14px 0 28px}
.store-page main>h2,.buy-steps h2{font-size:clamp(1.5rem,3vw,2rem);line-height:1.14;margin:32px 0 12px;letter-spacing:-.03em}
.store-page main>p a,.store-page .buy-steps a,.store-page .trail a{color:#953d27;text-decoration:underline;text-underline-offset:.2em}
.store-page main>.btn{display:inline-flex;margin-top:24px}
.buy-steps{padding-left:1.65rem}.buy-steps li::marker{font-size:1.2rem;color:#953d27}
.store-page .service-links{display:flex;flex-wrap:wrap;gap:8px;margin-top:26px;padding-top:20px;border-top:1px solid var(--line)}
.store-page .service-links a{display:inline-flex;align-items:center;min-height:44px;padding:8px 14px;border:1px solid #d6cec2;border-radius:22px;font-size:.92rem;color:#883e22}
.store-page .service-links a:hover{background:#eeebe2}
.store-page #compare{scroll-margin-block-start:18px;margin-block-end:26px}
.rate-list{border-top:1px solid var(--line)}
.rate{display:grid;grid-template-columns:clamp(138px,17vw,187px) minmax(0,1fr) minmax(178px,21%);align-items:start;gap:clamp(18px,2.4vw,32px);padding:28px 0;border-bottom:1px solid var(--line)}
.rate .rate-art{width:100%;height:auto;aspect-ratio:16/9;object-fit:cover;border-radius:14px}
.rate h2 a{text-decoration:underline;text-decoration-thickness:1px;text-decoration-color:#c3a99b;text-underline-offset:.16em}
.rate h2 a:hover{color:#953d27;text-decoration-color:currentColor}
.rate-info,.rate-action{min-width:0}
.rate .replacement{margin:14px 0 0}
.rate h2{margin:0 0 6px;font-size:clamp(1.45rem,2.6vw,1.8rem);line-height:1.14;letter-spacing:-.025em;text-wrap:balance}
.rate p{font-size:.98rem;color:var(--muted);margin:0}
.rate .murr-tiers{margin:14px 0 0}
.rate .murr-tiers tbody tr:last-child>*{border-bottom:0;padding-bottom:0}
.rate-action{display:grid;align-content:start;gap:14px}
.rate .btn{font-size:.96rem;padding:11px 16px;justify-content:center;min-height:44px;white-space:normal;text-align:center}
.rate-price{font-size:.93rem;line-height:1.4;color:var(--muted);font-variant-numeric:tabular-nums}
.rate-price [data-usd]{white-space:nowrap}
.rate-price>strong{display:block;color:var(--ink);font-size:1.22rem;font-weight:600;letter-spacing:-.025em}
.rate-price .first-payment,.rate-price p{display:block;margin-top:5px;font-size:.9rem}
.rate-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@media(max-width:850px){
 .rate{grid-template-columns:minmax(0,1fr) minmax(175px,28%);grid-template-rows:auto 1fr;column-gap:22px;row-gap:12px}
 .rate .rate-art{width:min(100%,180px);grid-column:2;grid-row:1}
 .rate-info{grid-row:1/3;grid-column:1}
 .rate-action{grid-row:2;grid-column:2}
}
@media(max-width:650px){
 .store-page .trail{margin:22px 0 16px}
 .rate{display:block;padding:22px 0}
 .rate .rate-art{width:min(100%,240px);margin-bottom:16px}
 .rate-action{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;margin-top:18px}
 .rate .btn{padding-inline:13px;flex:auto;max-width:100%}
 .rate-price{flex:1 0 min(100%,150px)}
 .rate-price>strong{font-size:1.1rem}
 .rate .murr-tiers th{overflow-wrap:normal}
}
@media(max-width:360px){.rate-action{display:grid;grid-template-columns:minmax(0,1fr)}.rate .murr-tiers{font-size:.8rem}}`;
export async function storePage(path,base,db){
 if(!storeRoutes.has(path))return null;
 const page=pages[path],name=storeRoutes.get(path),url=base+path;
 return `<!doctype html><html lang="ru"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>${page.title}</title>
 <meta name="theme-color" content="#f8f6f0"><meta name="description" content="${page.description}"><link rel="canonical" href="${url}"><link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png"><link rel="apple-touch-icon" href="/icon-192.png">
 <meta property="og:url" content="${url}"><meta property="og:title" content="${page.title}"><meta property="og:site_name" content="Murr"><meta property="og:type" content="website"><meta property="og:description" content="${page.description}">
 <meta property="og:image" content="${base}/visual/store.png"><meta name="twitter:card" content="summary_large_image"><meta name="robots" content="max-image-preview:large">
 ${json({'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'Murr',item:base+'/'},{'@type':'ListItem',position:2,name,item:url}]})}
 <link rel="stylesheet" href="/style.css"><script defer src="/reading.js"></script></head><body>${storeHeader(path)}<div class="wrap store-page">
 <main><div class="trail"><a href="/">Главная</a> / ${name}</div><h1>${page.h}</h1><p class="lede">${page.lead}</p>${await page.content(db)}<a class="btn accent" href="${page.to}">${page.btn} →</a></main>
 </div>${storeDialogs}</body></html>`;
}
