// Store pages share the public catalogue. No personal orders or account details.
export const storeRoutes=new Map([
 ['/prices','Цены'],['/payment','Как купить'],['/support','Поддержка']
]);
const e=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const json=o=>'<script type="application/ld+json">'+JSON.stringify(o).replaceAll('<','\\u003c')+'</script>';
export async function activePlans(db){
 if(!db?.prepare)return [];
 const [list]=await db.batch([db.prepare("SELECT id,name,note,price_cents,min_qty,max_qty FROM murr_products WHERE available=1 AND period='month' AND brand='claude' ORDER BY position,id").bind()]);
 return list.results.filter(p=>/^[a-zA-Z0-9_-]+$/.test(p.id)&&Number(p.price_cents)>0);
}
const dollars=cents=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(Number(cents)/100)+' $';
const productLink=p=>'/#plan/'+p.id;
export function firstCards(rows){
 return rows.slice(0,6).map(p=>`<article class="card"><h3><a href="${productLink(p)}">${e(p.name)}</a></h3><p>${e(p.note)}</p><div class="foot"><div class="price">${dollars(p.price_cents)}<small>${Number(p.max_qty)>1?'за место в месяц':'в месяц'}</small></div><a class="btn outline" href="${productLink(p)}">Подробнее</a></div></article>`).join('');
}
function priceTable(rows){
 if(!rows.length)return '<p>Подписок в продаже пока нет. Уточните наличие в <a href="/support">поддержке</a>.</p>';
 return '<div class="rate-list">'+rows.map(p=>{
 const unit=Number(p.max_qty)>1, min=Number(p.min_qty);
 return `<div class="rate"><div><h2>${e(p.name)}</h2><p>${e(p.note)}</p></div><div><strong>${dollars(p.price_cents)}</strong> ${unit?'за место в месяц':'в месяц'}${min>1?`<p>Минимум ${min} мест · ${dollars(p.price_cents*min)} в месяц</p>`:''}</div><a class="btn outline" href="${productLink(p)}">Выбрать<span class="rate-sr"> ${e(p.name)}</span> ↗</a></div>`;
 }).join('')+'</div>';
}
const pages={
 '/prices':{
  title:'Тарифы Claude в Murr — цены на месяц и сравнение подписок',
  description:'Актуальные цены Murr на подписки Claude. Сравните стоимость за месяц для себя и минимальную сумму за места в команде. Выберите тариф перед оплатой.',
  h:'Сколько стоит Claude в Murr',lead:'Здесь указаны цены магазина в долларах. В каталоге можно сменить валюту. Итоговую сумму вы увидите при оформлении.',
  content:async db=>priceTable(await activePlans(db))+`
  <h2>Как выбрать тариф</h2>
  <p>Если нужны черновики писем и разбор документов, начните со сравнения возможностей Pro с вашими задачами. Если уже упираетесь в ограничения, сначала выясните, <a href="/guides/claude-usage-limits">что именно закончилось</a>. Иногда достаточно начать новый чат.</p>
  <p>Для команды сравните стоимость всех мест за месяц. Цены Anthropic и магазина могут отличаться. <a href="/guides/claude-plans">В справочнике разбираем условия самих планов</a>.</p>
  <h2>Что вы получите</h2><p>В Murr вы покупаете доступ к готовой учётной записи Claude с выбранной подпиской на оплаченный срок. Существующий аккаунт Claude останется без изменений.</p>`,
  btn:'Как оплатить',to:'/payment'
 },
 '/payment':{
  title:'Как оплатить подписку Claude через СБП в Murr',
  description:'Как выбрать тариф Claude, пополнить баланс Murr через СБП и найти доступ в заказах. Что проверить перед переводом и куда написать, если баланс не изменился.',
  h:'Как купить подписку через СБП',lead:'В Murr оплата проходит в два шага. Сначала вы пополняете баланс магазина, затем оплачиваете с него заказ.',
  content:async()=>`<ol class="buy-steps"><li><h2>Выберите подписку</h2><p><a href="/prices">Сравните цены</a> и откройте нужный тариф. Проверьте срок и число мест. Вы получите доступ к готовому аккаунту Claude. Подписка на вашей личной почте не изменится.</p></li>
  <li><h2>Пополните баланс Murr</h2><p>Войдите в <a href="/#profile">кабинет Murr</a> или зарегистрируйтесь. Откройте <a href="/#support">чат с поддержкой</a> и укажите тариф. До перевода через СБП уточните, сколько рублей нужно внести и сколько USDT зачислят на баланс.</p></li>
  <li><h2>Завершите заказ</h2><p>Проверьте баланс, вернитесь к корзине и подтвердите заказ. Во вкладке <a href="/#orders">«Заказы»</a> появится его статус, а после выдачи — данные для входа.</p></li></ol>
  <h2>Деньги списались, а баланс не изменился</h2><p>Не повторяйте перевод. Сообщите в чат дату, время и сумму. Никому не передавайте пароль, код из СМС или полные данные карты.</p>`,
  btn:'Выбрать подписку',to:'/#catalog'
 },
 '/support':{
  title:'Поддержка Murr — помощь с заказом, оплатой и входом в Claude',
  description:'Где проверить заказ Murr, как узнать статус пополнения баланса, отменить ещё не выданный заказ или обратиться за помощью со входом в Claude.',
  h:'Поддержка Murr',lead:'Откройте заказ в кабинете и посмотрите его статус. Если понадобится помощь, напишите нам из того же аккаунта Murr.',
  content:async()=>`<h2>Где найти доступ к Claude?</h2><p>Откройте <a href="/#orders">«Заказы»</a> и выберите нужную покупку. Данные для входа появятся в сообщении магазина после выдачи. Если заказ ещё обрабатывается, уточните его статус в чате.</p>
  <h2>Как отменить или продлить заказ?</h2><p>До выдачи заказ можно отменить в кабинете. Деньги вернутся на баланс Murr. Чтобы заказать следующий период, откройте выданный заказ и выберите «Продлить». Сверьте цену перед подтверждением.</p>
  <h2>Не получается войти</h2><p>Если не пришло письмо от Claude, проверьте <a href="/guides/claude-login-support">адрес и способ входа</a>. Если не открывается сам кабинет Murr, напишите на <a href="mailto:support@murr.ac">support@murr.ac</a>.</p>
  <h2>Что написать оператору</h2><p>Укажите номер заказа, шаг, на котором возникла проблема, и текст ошибки. Не отправляйте пароли, коды входа и реквизиты карты. По вопросам перевода пригодится <a href="/payment">порядок оплаты через СБП</a>.</p>`,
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
.rate{display:grid;grid-template-columns:1.6fr 1fr auto;align-items:center;gap:20px;padding:24px 0;border-bottom:1px solid var(--line)}
.rate h2{margin:0 0 6px;font-size:1.75rem}.rate p{font-size:.98rem;color:var(--muted);margin:0}.rate strong{display:block;font-size:1.45rem;font-weight:550;letter-spacing:-.04em}
.rate-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@media(max-width:680px){.store-page nav{gap:10px 16px}.store-page nav a{font-size:.88rem}.store-page .trail{margin:22px 0 16px}.rate{grid-template-columns:1fr auto;gap:14px}.rate>div:first-child{grid-column:1/-1}.rate .btn{padding:10px 14px}}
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
