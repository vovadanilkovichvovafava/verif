// Service enquiries have no chargeable price. A priced catalogue entry takes
// precedence even when disabled, so hiding a plan cannot revive its enquiry.
export const offers=[
 {id:'chatgpt',brand:'chatgpt',section:'murr-gpt',period:'month',name:'Подписка ChatGPT',
  note:'Подберите тариф ChatGPT для своих задач.',
  body:'Расскажите, для чего нужен ChatGPT. Оператор Murr поможет выбрать тариф и уточнит стоимость до оплаты.',
  features:['Выбор тарифа с оператором','Согласование цены до оплаты']},
 {id:'pay-claude',brand:'pay-claude',section:'murr-pay',period:'once',name:'Оплата Claude',
  note:'Оплатите подписку на своём аккаунте Claude.',
  body:'Укажите в чате нужный тариф Claude. Оператор уточнит стоимость и порядок оплаты для вашего аккаунта. Не отправляйте пароль, коды подтверждения или данные карты.',
  features:['Ваш текущий аккаунт Claude','Стоимость зависит от тарифа']},
 {id:'pay-chatgpt',brand:'pay-chatgpt',section:'murr-pay',period:'once',name:'Оплата ChatGPT',
  note:'Оплатите подписку на своём аккаунте ChatGPT.',
  body:'Напишите, какой тариф ChatGPT хотите оплатить. Оператор уточнит стоимость и порядок оплаты для вашего аккаунта. Не отправляйте пароль, коды подтверждения или данные карты.',
  features:['Ваш текущий аккаунт ChatGPT','Стоимость зависит от тарифа']}
].map(p=>({...p,available:true,inquiry:true,price:null,auto:false,image:'',min:1,max:1}));
export const offerSections=[{id:'murr-gpt',name:'ChatGPT'},{id:'murr-pay',name:'Оплата подписки'}];
export function combineOffers(plans){
 const extra=offers.filter(o=>!plans.some(p=>p.id===o.id||p.name.trim().toLowerCase()===o.name.toLowerCase()));
 const list=plans.map(p=>{
   const linked=offers.find(o=>o.id===p.id||o.name.toLowerCase()===p.name.trim().toLowerCase());
   if(!linked||p.brand===linked.brand)return p;
   return {...p,brand:linked.brand};
 }),start=list.findIndex(p=>p.brand==='claude'&&p.period==='month');
 list.splice(start<0?0:start+1,0,...extra);
 return list;
}
export function protection(p,full=false){
 if(!p||!(p.period==='month'&&['claude','chatgpt'].includes(p.brand)||['pay-claude','pay-chatgpt'].includes(p.brand)))return '';
 return '<div class="replacement"><svg aria-hidden="true" focusable="false" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 3.8 5v6c0 5 4.2 9 8.2 11 4-2 8.2-6 8.2-11V5L12 2Z"/><path d="m8 12 2.7 2.7L16.5 9"/></svg><div><strong>Бесплатная замена при блокировке</strong><span>Если пополняли аккаунт через Murr, заменим его бесплатно.</span>'+(full?'<span>Напишите в поддержку Murr и укажите номер заказа. Пароль и коды входа не нужны.</span>':'')+'</div></div>';
}
