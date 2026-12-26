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
const dollars=cents=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(Number(cents)/100)+' $';
const productLink=p=>'/#plan/'+p.id;
const priceLabel=p=>p.inquiry?(p.regular?'Продление от ':'от ')+dollars(p.tiers[0].amount*100):dollars(p.price_cents);
const periodLabel=p=>p.inquiry?'':p.period==='once'?'разово':Number(p.max_qty)>1?'за место в месяц':'в месяц';
const action=p=>p.inquiry?'Уточнить цену':'Выбрать';
export function firstCards(rows){
 return rows.slice(0,9).map(p=>`<article class="card">${productArt(p)}<h3><a href="${productLink(p)}">${e(p.name)}</a></h3><p>${e(p.note)}</p>${protection(p)}<div class="foot"><div class="price${p.inquiry?' by-request':''}">${priceLabel(p)}${p.inquiry?'':'<small>'+periodLabel(p)+'</small>'}</div><a class="btn outline" href="${productLink(p)}">${p.inquiry?action(p):'Подробнее'}</a></div></article>`).join('');
}
function priceTable(rows){
 if(!rows.length)return '<p>Подписок в продаже пока нет. Уточните наличие в <a href="/support">поддержке</a>.</p>';
 return '<div class="rate-list">'+rows.map(p=>{
 const min=Number(p.min_qty);
 const minimum=!p.inquiry&&p.period==='month'&&min>1?`<p>Минимум ${min} мест · ${dollars(p.price_cents*min)} в месяц</p>`:'';
 return `<div class="rate"><div>${productArt(p,'rate-art')}<h2>${e(p.name)}</h2><p>${e(p.note)}</p>${protection(p)}${tierTable(p,n=>dollars(n*100),e)}</div><div class="rate-price"><strong>${priceLabel(p)}</strong> ${periodLabel(p)}${minimum}</div><a class="btn outline" href="${productLink(p)}">${action(p)}<span class="rate-sr"> ${e(p.name)}</span> ↗</a></div>`;
 }).join('')+'</div>';
}
function serviceLinks(rows){
 const links=rows.filter(p=>offers.some(o=>o.brand===p.brand)).map(p=>'<a href="'+productLink(p)+'">'+e(p.name)+'</a>');
 return links.length?'<p class="service-links">'+links.join(' · ')+'</p>':'';
}
const pages={
 '/prices':{
  title:'Тарифы Claude (Клод) и ChatGPT — цены и оплата в Murr',
  description:'Сравните цены на подписки Claude в Murr и стоимость мест для команды. Узнайте, как заказать ChatGPT или оплатить Claude и ChatGPT на своём аккаунте.',
  h:'Сколько стоят Claude и ChatGPT в Murr',lead:'Сравните стоимость за месяц. Для регулярной оплаты отдельно указаны первый платёж и продления. Сумму с учётом страны выставления счёта поддержка подтвердит до оплаты.',
  content:async db=>priceTable(await activePlans(db))+`
  <h2>Как выбрать тариф</h2>
  <p>Если нужны черновики писем и разбор документов, начните со сравнения возможностей Pro с вашими задачами. Если уже упираетесь в ограничения, сначала выясните, <a href="/guides/claude-usage-limits">что именно закончилось</a>. Иногда достаточно начать новый чат.</p>
  <p>Для команды сравните стоимость всех мест за месяц. Цены Anthropic и магазина могут отличаться. <a href="/guides/claude-plans">В справочнике разбираем условия самих планов</a>.</p>
  <h2>Подписка или оплата на своём аккаунте?</h2>
  <p>Если не нужна старая переписка, рекомендуем выбрать новый аккаунт и продлевать подписку через Murr. При регулярной оплате через Murr мы бесплатно заменим заблокированный аккаунт. При единоразовой оплате замены нет.</p>
  <p>Хотите сохранить свои чаты? Выберите оплату на своём аккаунте. Для одного платежа подойдёт единоразовая оплата. Если планируете продлевать подписку, выберите регулярную. Сумму каждого платежа поддержка согласует с вами заранее.</p>`,
  btn:'Как оплатить',to:'/payment'
 },
 '/payment':{
  title:'Как оплатить подписку Claude или ChatGPT через СБП в Murr',
  description:'Как купить подписку Claude или ChatGPT в Murr, уточнить цену и пополнить баланс через СБП. Что проверить, если вы оплачиваете свой аккаунт.',
  h:'Как купить подписку Claude или ChatGPT через СБП',lead:'Через СБП вы пополняете баланс Murr. До перевода уточните, какой аккаунт будете использовать и сколько нужно внести.',
  content:async db=>serviceLinks(await activePlans(db))+`<ol class="buy-steps"><li><h2>Выберите, что хотите оплатить</h2><p><a href="/prices">Сравните цены</a> на готовые подписки Claude. Проверьте срок и число мест. Если нужен ChatGPT, уточните тариф у оператора.</p>
  <p>Уже есть аккаунт Claude или ChatGPT? При единоразовой оплате аккаунт не заменяем. При регулярной оплате через Murr продление дешевле, а если аккаунт заблокируют, мы заменим его бесплатно. В свой аккаунт вы входите сами.</p></li>
  <li><h2>Уточните полную сумму</h2><p>Напишите в чат, какой у вас тариф и в какой стране выставляется счёт. От этого зависит налог. Поддержка даст все инструкции и назовёт итог с учётом налога и комиссии Murr. При регулярной оплате каждое продление подтверждаете отдельно. Murr не списывает деньги автоматически.</p></li>
  <li><h2>Пополните баланс Murr</h2><p>Войдите в <a href="/#profile">кабинет Murr</a> или зарегистрируйтесь. Откройте <a href="/#support">чат с поддержкой</a> и укажите тариф. До перевода через СБП уточните, сколько рублей нужно внести и сколько USDT зачислят на баланс.</p></li>
  <li><h2>Завершите заказ</h2><p>Для тарифа с указанной ценой проверьте баланс, вернитесь к корзине и подтвердите заказ. Во вкладке <a href="/#orders">«Заказы»</a> появится его статус. Если цену назвал оператор, уточните у него дальнейшие шаги.</p></li></ol>
  <h2>Деньги списались, а баланс не изменился</h2><p>Не повторяйте перевод. Для проверки укажите в чате только дату, время и сумму платежа. Банковские данные и коды подтверждения вводите только в приложении или на сайте банка.</p>`,
  btn:'Выбрать подписку',to:'/#catalog'
 },
 '/support':{
  title:'Поддержка Murr — помощь с оплатой Claude и ChatGPT',
  description:'Как уточнить цену подписки ChatGPT, проверить заказ Claude, узнать статус оплаты и обратиться за помощью в поддержку Murr.',
  h:'Поддержка Murr',lead:'Откройте заказ в кабинете и посмотрите его статус. Если понадобится помощь, напишите нам из того же аккаунта Murr.',
  content:async db=>serviceLinks(await activePlans(db))+`<h2>Где найти доступ к Claude?</h2><p>Откройте <a href="/#orders">«Заказы»</a> и выберите нужную покупку. При покупке готовой подписки данные для входа появятся в сообщении магазина после выдачи. Если заказ ещё обрабатывается, уточните его статус в чате.</p>
  <h2>Заблокировали аккаунт?</h2><p>При единоразовой оплате аккаунт не заменяем. При регулярной оплате Claude или ChatGPT через Murr замена бесплатная. Найдите номер заказа во вкладке <a href="/#orders">«Заказы»</a> и отправьте его в <a href="/#support">чат Murr</a>.</p>
  <h2>Как уточнить стоимость до оплаты?</h2><p>Откройте <a href="/prices">список предложений</a> и выберите нужную услугу. Если нужна новая подписка ChatGPT, расскажите, какие задачи хотите решать. Для оплаты на своём аккаунте укажите сервис, тариф, страну выставления счёта и вариант оплаты. Поддержка даст все инструкции и назовёт полную сумму с учётом налогов и комиссии.</p>
  <h2>Как отменить или продлить заказ?</h2><p>До выдачи заказ можно отменить в кабинете. Деньги вернутся на баланс Murr. Для продления на своём аккаунте напишите в чат. Для тарифа с фиксированной ценой откройте выданный заказ и выберите «Продлить». Сверьте цену перед подтверждением.</p>
  <h2>Не получается войти</h2><p>Если не пришло письмо от Claude, проверьте <a href="/guides/claude-login-support">адрес и способ входа</a>. Если не открывается сам кабинет Murr, напишите на <a href="mailto:support@murr.ac">support@murr.ac</a>.</p>
  <h2>Что написать оператору</h2><p>Укажите номер заказа и опишите, на каком шаге возникла проблема. Если видите ошибку, приведите её текст без личных и платёжных данных. По вопросам перевода пригодится <a href="/payment">порядок оплаты через СБП</a>.</p>`,
  btn:'Открыть чат Murr',to:'/#support'
 }
};
export const storeCSS=`
.store-page{max-width:970px;padding-bottom:72px;overflow-wrap:anywhere}
.store-page header{display:flex;align-items:center;justify-content:space-between;padding:18px 0;gap:14px;flex-wrap:wrap}
.store-page nav{display:flex;margin:0;gap:18px;flex-wrap:wrap}
.store-page nav a[aria-current]{color:#983f26}
.store-page .trail{margin:38px 0 20px;font-size:.92rem;color:var(--muted)}
.store-page h1{max-width:820px;line-height:1.04;font-size:clamp(2.5rem,6.4vw,4.65rem);text-wrap:balance}
.store-page p{max-width:740px;font-size:1.05rem;line-height:1.6;margin:0 0 12px}
.store-page .lede{font-size:clamp(1.12rem,2vw,1.34rem);color:var(--muted);margin:14px 0 32px}
.store-page h2{font-size:clamp(1.55rem,3vw,2.1rem);line-height:1.14;margin:36px 0 12px;letter-spacing:-.03em}
.store-page p a,.store-page .trail a{color:#953d27;text-decoration:underline;text-underline-offset:.2em}
.store-page .btn{display:inline-flex;justify-self:start}
.store-page .accent{margin:24px 0 0}
.buy-steps{padding-left:1.7rem}.buy-steps li::marker{font-size:1.2rem;color:#953d27}
.rate-list{border-top:1px solid var(--line)}
.rate{display:grid;grid-template-columns:minmax(0,2fr) minmax(110px,.72fr) auto;align-items:center;gap:20px;padding:24px 0;border-bottom:1px solid var(--line)}
.rate .rate-art{width:clamp(128px,16vw,180px);margin-bottom:14px}
.rate .replacement{margin:12px 0 0}.rate h2{margin:0 0 6px;font-size:1.75rem}.rate p{font-size:.98rem;color:var(--muted);margin:0}.rate-price>strong{display:block;font-size:1.3rem;font-weight:550;letter-spacing:-.04em}
.rate-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@media(max-width:680px){.store-page nav{gap:10px 16px}.store-page nav a{font-size:.88rem}.store-page .trail{margin:22px 0 16px}.rate{grid-template-columns:1fr auto;gap:14px}.rate .rate-art{width:min(100%,290px)}.rate>div:first-child{grid-column:1/-1}.rate .btn{padding:10px 14px}}
@media(max-width:359px){.rate{display:block}.rate>div{margin-bottom:12px}}`;
export async function storePage(path,base,db){
 if(!storeRoutes.has(path))return null;
 const page=pages[path],name=storeRoutes.get(path),url=base+path;
 const nav=[...storeRoutes,['/guides','Гайды']].map(([p,label])=>`<a href="${p}"${p===path?' aria-current="page"':''}>${label}</a>`).join('');
 return `<!doctype html><html lang="ru"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${page.title}</title>
 <meta name="description" content="${page.description}"><link rel="canonical" href="${url}"><link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png"><link rel="apple-touch-icon" href="/icon-192.png">
 <meta property="og:url" content="${url}"><meta property="og:title" content="${page.title}"><meta property="og:site_name" content="Murr"><meta property="og:type" content="website"><meta property="og:description" content="${page.description}">
 <meta property="og:image" content="${base}/visual/store.png"><meta name="twitter:card" content="summary_large_image"><meta name="robots" content="max-image-preview:large">
 ${json({'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'Murr',item:base+'/'},{'@type':'ListItem',position:2,name,item:url}]})}
 <link rel="stylesheet" href="/style.css"><script defer src="/reading.js"></script></head><body><div class="wrap store-page">
 <header><a class="brand" href="/"><img src="/icon-192.png" width="36" height="36" alt="">Murr</a><nav aria-label="Меню">${nav}</nav></header>
 <main><div class="trail"><a href="/">Главная</a> / ${name}</div><h1>${page.h}</h1><p class="lede">${page.lead}</p>${await page.content(db)}<a class="btn accent" href="${page.to}">${page.btn} →</a></main>
 </div></body></html>`;
}
