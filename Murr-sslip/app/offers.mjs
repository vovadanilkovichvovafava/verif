import {publishedTiers} from './rates.mjs';
// Prices for a payment service are published per tier. Support arranges the order after the balance is topped up.
const renewals=(service,regular)=>{
 const brand='pay-'+service.toLowerCase();
 return {
  id:brand+(regular?'-regular':''),brand,section:'murr-pay',period:regular?'month':'once',
  name:service+' · '+(regular?'Регулярная оплата':'Единоразовая оплата'),
  service,regular,quoteOnly:true,
  note:(regular?'Продлевайте дешевле. Без автосписаний.':'Один платёж на выбранный срок.')+' Поддержка даст все инструкции.',
  body:'Выберите тариф и пополните баланс Murr. Дальше поддержка напишет, что нужно для оформления, и уточнит страну выставления счёта. Если в ней есть местный налог, сообщим сумму до оформления.',
  features:regular?['Каждое продление подтверждаете отдельно','Murr не списывает деньги автоматически']:['Стоимость выше, чем у продления','Только на выбранный срок']
 };
};
export const offers=[
 {id:'chatgpt',brand:'chatgpt',section:'murr-gpt',period:'month',name:'Подписка ChatGPT',
  note:'Поможем выбрать тариф для нового аккаунта. Поддержка даст все инструкции.',
  body:'Расскажите, для каких задач нужен ChatGPT. Поддержка подскажет подходящий тариф. Цены указаны в карточке.',
  features:['Выбор тарифа с оператором','Можно продлевать через Murr']},
 renewals('Claude',false),renewals('Claude',true),renewals('ChatGPT',false),renewals('ChatGPT',true)
].map(p=>({...p,tiers:publishedTiers(p),available:true,inquiry:true,price:null,auto:false,image:'',min:1,max:1}));
export const offerSections=[{id:'murr-gpt',name:'ChatGPT'},{id:'murr-pay',name:'Оплата подписки'}];
const normalize=value=>String(value??'').trim().toLowerCase().replace(/\s+/gu,' ');
export function offerFor(p){
 const name=normalize(p.name);
 return offers.find(o=>o.id===p.id)||offers.find(o=>normalize(o.name)===name)||
  offers.find(o=>o.service&&!o.regular&&['оплата '+o.service.toLowerCase(),'оплата подписки '+o.service.toLowerCase(),o.brand].includes(name))||
  offers.find(o=>o.brand===p.brand&&o.service&&o.regular===(p.period==='month'));
}
export function quoteOnly(p){
 // An earlier manually priced payment product used the ID of the ChatGPT subscription.
 return !!offerFor(p)?.quoteOnly || (p.id==='chatgpt'&&normalize(p.name).includes('оплат'));
}
export function combineOffers(plans){
 const list=plans.filter(p=>!quoteOnly(p)).map(p=>{
   const linked=offerFor(p);
   return !linked||p.brand===linked.brand?p:{...p,brand:linked.brand};
 });
 const extra=[];
 for(const o of offers){
  const stored=plans.filter(p=>offerFor(p)===o);
  if(stored.some(p=>Number(p.available)===0)||stored.some(p=>!quoteOnly(p)))continue;
  const legacy=stored[0];
  extra.push(legacy?{...o,image:legacy.image||'',quoteOnly:true}:o);
 }
 const start=list.findIndex(p=>p.brand==='claude'&&p.period==='month'&&Number(p.available)!==0);
 list.splice(start<0?0:start+1,0,...extra);
 return list;
}
// This function is also embedded into the browser scripts. Uploaded product photos take priority.
export function productArt(p,kind='cover'){
 const tiles={cp:1,cm:2,cu:3,ts:4,tp:5,chatgpt:6,'pay-claude':7,'pay-claude-regular':8,'pay-chatgpt':9,'pay-chatgpt-regular':10};
 const n=Object.hasOwn(tiles,p.id)?tiles[p.id]:p.brand==='chatgpt'?6:p.auto?11:12;
 return '<span class="'+kind+' murr-art art-'+n+'" aria-hidden="true"></span>';
}
export const artCSS=`
.murr-art{display:block;flex:none;aspect-ratio:16/9;border-radius:14px;background-color:#f7ecdb;background-image:url('/visual/murr-catalog-1.webp');background-repeat:no-repeat;background-size:304% 405.333%}
${Array.from({length:12},(_,i)=>'.murr-art.art-'+(i+1)+'{background-position:'+[.33,50,99.67][i%3]+'% '+[.22,33.41,66.59,99.78][Math.floor(i/3)]+'%}').join('\n')}
`;
export function protection(p,full=false){
 if(!p||!(p.period==='month'&&['claude','chatgpt'].includes(p.brand)||['pay-claude','pay-chatgpt'].includes(p.brand)))return '';
 const service=['pay-claude','pay-chatgpt'].includes(p.brand);
 const regular=service&&p.period==='month'&&p.regular!==false;
 const badge=regular?'':service?' no-replacement':' purchase-only';
 const icon=regular?'<path d="M12 2 3.8 5v6c0 5 4.2 9 8.2 11 4-2 8.2-6 8.2-11V5L12 2Z"/><path d="m8 12 2.7 2.7L16.5 9"/>':'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9h.01"/>';
 const title=regular?'Замена при регулярных продлениях':service?'Без замены аккаунта':'Покупка без замены';
 const body=regular?'Если регулярно продлеваете этот аккаунт через Murr, при блокировке заменим его бесплатно. Одного платежа недостаточно.':service?'При единоразовой оплате аккаунт не заменяем, даже если его заблокируют.':'Покупка аккаунта не даёт права на замену. Она доступна только при регулярных продлениях через Murr.';
 const more=full&&regular?'<span>Для проверки укажите номер заказа в чате. История чатов на новый аккаунт не переносится.</span>':'';
 return '<div class="replacement'+badge+'"><svg aria-hidden="true" focusable="false" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+icon+'</svg><div><strong>'+title+'</strong><span>'+body+'</span>'+more+'</div></div>';
}

// Shared by server-rendered prices and the storefront's detail and comparison panels.
export function tierTable(p,format,escape){
 if(!p.tiers?.length)return '';
 const columns=p.regular?'<th scope="col">Первый платёж</th><th scope="col">Продление</th>':'<th scope="col">За месяц</th>';
 return '<table class="murr-tiers"><thead><tr><th scope="col">Тариф</th>'+columns+'</tr></thead><tbody>'+
 p.tiers.map(t=>'<tr><th scope="row">'+escape(t.name)+'</th>'+(p.regular?'<td>'+format(t.first)+'</td>':'')+'<td>'+format(t.amount)+'</td></tr>').join('')+'</tbody></table>';
}
