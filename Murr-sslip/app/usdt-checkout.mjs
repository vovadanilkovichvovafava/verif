// Serialized into the storefront. Keep the selection in memory only. Contacts
// and passwords live in the active panel, never in the cart or visit events.
export function createUsdtFlow(){
 // One SBP payment is limited by the payment provider. A larger sum is several top-ups of the balance.
 const cap=10000;
 let choice=null,pay=null;
 const button=(action,label,style='accent')=>'<button class="btn full '+style+'" data-a="'+action+'">'+label+'</button>';
 const line=(label,control)=>'<label class="fld"><span>'+label+'</span>'+control+'</label>';
 const service=p=>p.service||'ChatGPT';
 const title=(p,t)=>service(p)+' '+t.name.split(' · ')[0];
 const team=t=>t.name.startsWith('Team ');
 const selected=()=>get(choice.id)?.tiers?.find(t=>t.name===choice.tier);
 const reset=()=>{choice=null;pay=null};
 // Whole roubles at the shop's rate, or 0 while there is no rate. The same rounding as the prices.
 const rub=n=>fx.rates.RUB?Math.round(n*fx.rates.RUB):0;
 const roubles=n=>show(n,'RUB');
 const lacking=()=>choice.items?choice.amount:Math.max(0,cents(amount())-cents(me.balance||0))/100;
 const payLabel=()=>!lacking()?'Оформить с баланса':'Оплатить '+roubles(rub(amount()));
 function open(id,renewing=false){
  const p=get(id);
  if(!p?.inquiry||!p.tiers?.length)return notify('Тариф недоступен. Обновите каталог.');
  const t=p.tiers.find(t=>title(p,t)===chosenTier)||p.tiers[0];
  choice={id,tier:t.name,renew:!!(renewing&&p.regular),qty:team(t)?2:1};
  selectPlan();
 }
 function selectPlan(){
  const p=get(choice.id),t=selected();
  if(!t)return notify('Этот тариф больше недоступен. Обновите каталог.');

  const options=p.tiers.map(v=>'<option '+(v===t?'selected ':'')+'value="'+esc(v.name)+'">'+esc(v.name)+'</option>').join('');
  const period=p.regular?line('Платёж','<select id="payPeriod"><option value="first">Первый месяц</option><option value="renew" '+(choice.renew?'selected':'')+'>Продление через Murr</option></select>'):'';
  const qty=team(t)?line('Места в команде · от 2 до 150','<input required type="number" inputmode="numeric" min="2" max="150" step="1" id="paySeats" value="'+choice.qty+'">'):'';
  panel('payplan',esc(p.name),'<div class="payPlan">'+line('Тариф','<select id="payTier">'+options+'</select>')+period+qty+'</div>'+
   '<div class="funds" id="paySummary" aria-live="polite">'+summary()+'</div>'+
   (p.regular&&choice.renew?'<p class="hint">Для продления через Murr оператор проверит предыдущий заказ.</p>':'')+
   '<p class="hint">Подписка оплачивается с баланса Murr.'+(p.service?' Если в стране выставления счёта есть местный налог, сообщим его сумму до оформления. Без вашего согласия ничего не спишем.':'')+'</p>'+
   (rub(1)?'<button class="btn full accent" id="payGo" data-a="topup">'+payLabel()+'</button>':button('sbpquote','СБП · уточнить в чате'))+(me.admin?'':button('usdt','USDT · '+(me.account?'оформить заявку':'войти или зарегистрироваться'),'outline')),'side');
 }
 function amount(){
  if(choice.items)return choice.amount;
  const p=get(choice.id),t=selected();
  return cents(p.regular&&!choice.renew?t.first:t.amount)*choice.qty/100;
 }
 function summary(){
  const p=get(choice.id),t=selected();
  if(!t||!Number.isSafeInteger(choice.qty)||choice.qty<(team(t)?2:1)||choice.qty>(team(t)?150:1))return 'Проверьте количество мест.';
  return '<div class="pair"><span>По тарифу</span><b>'+fmt(p.regular&&!choice.renew?t.first:t.amount,choice.qty)+'</b></div>'+
   '<div class="pair"><span>В USDT</span><b>'+usdt(amount())+'</b></div>';
 }
 function change(el){
  if(mode!=='payplan'||!choice)return;
  if(el.id==='paySeats'){
   choice.qty=Number(el.value);
   $('#paySummary').innerHTML=summary();
   const go=$('#payGo');
   if(go)go.textContent=/^Проверьте/.test(summary())?'Оплатить':payLabel();
  }else if(el.id==='payTier'||el.id==='payPeriod'){
   if(el.id==='payTier'){choice.tier=el.value;choice.qty=team(selected())?2:1}
   else choice.renew=el.value==='renew';
   chosenTier=title(get(choice.id),selected());
   selectPlan();
   $('#'+el.id)?.focus();
  }
 }
 function prepare(from){
  if(from==='cart'||from==='extend'){
   const items=from==='cart'?cart:extend?.items;
   if(!items?.length||items.some(i=>!get(i.id)))return false;
   const amount=(cents(sum(items))-cents(me.balance))/100;
   if(amount<=0){from==='cart'?checkout():renew(extend.id);return false}
   choice={id:'cart',items:items.map(({id,qty})=>({id,qty})),amount,from};
  }else{
   if(!choice||!selected())return false;
   if(team(selected())){
    const seats=$('#paySeats');
    if(!seats?.reportValidity())return false;
    choice.qty=Number(seats.value);
   }
  }
  return true;
 }
 function describe(){
  if(choice.items)return choice.items.map(i=>get(i.id).name+' × '+i.qty).join(', ');
  const p=get(choice.id);
  return title(p,selected())+(p.regular?choice.renew?' · продление':' · первый месяц':p.service?' · разово':' · новый аккаунт')+(choice.qty>1?' · мест '+choice.qty:'');
 }
 async function sbp(from){
  if(prepare(from))await write();
 }
 // How many top-ups a large purchase takes, in words.
 function parts(sum){
  const n=Math.ceil(sum/cap),last=sum-cap*(n-1);
  if(n<2)return '';
  const times=n%10>1&&n%10<5&&(n%100<10||n%100>20)?'раза':'раз';
  return 'Пополните баланс '+n+' '+times+': '+(last===cap?'по '+roubles(cap):(n>2?(n-1)+' × ':'')+roubles(cap)+' и '+roubles(last))+'. ';
 }
 // The way to pay by SBP: the amount, the buyer's email and the pay button.
 async function topup(from){
  pay=null;
  if(from==='profile')choice=null;
  else if(!prepare(from))return;
  if(me.admin)return notify('Пополнение доступно в аккаунте покупателя.');
  if(!me.account)return auth('topup');
  await payin();
 }
 function payin(){
  if(!me.account||me.admin)return notify('Войдите в аккаунт покупателя Murr.');
  if(choice&&!choice.items&&!selected())return notify('Выбранный тариф изменился. Откройте каталог заново.');
  if(choice&&!lacking())return write(true);
  const need=choice?rub(lacking()):0,contact=me.account.contact||'';
  pay=pay||{sum:need?Math.min(cap,need):0,email:/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)?contact:''};
  panel('topup','Пополнение баланса',
   (choice?'<p class="text">'+esc(describe())+'</p><div class="funds">'+(choice.items?'':'<div class="pair"><span>Цена</span><b>'+roubles(rub(amount()))+'</b></div>')+
    '<div class="pair"><span>На балансе</span><b>'+usdt(me.balance)+'</b></div><div class="pair"><span>Осталось внести</span><b>'+roubles(need)+'</b></div></div>':
    '<div class="funds"><div class="pair"><span>На балансе</span><b>'+usdt(me.balance)+'</b></div></div>')+
   line('Сумма пополнения, ₽','<input id="topSum" required type="number" inputmode="numeric" min="1" max="'+cap+'" step="1" placeholder="До 10 000" value="'+(pay.sum||'')+'">')+
   '<p class="hint" id="topHint">'+credit(pay.sum)+'</p>'+
   '<div class="note">За один раз можно внести до '+roubles(cap)+'. '+(parts(need)?parts(need)+'Деньги накопятся на балансе, и стоимость спишется с него одной суммой.':'Чтобы пополнить кабинет на большую сумму, пополните ещё раз.')+'</div>'+
   '<div data-private>'+line('Почта для платежа','<input id="topEmail" required type="email" autocomplete="email" maxlength="254" placeholder="name@example.com" value="'+esc(pay.email)+'">')+'</div>'+
   '<button class="btn full accent" id="topGo" data-a="paysbp">'+goLabel(pay.sum)+'</button>'+
   (choice?button('backpay',choice.items?'К оформлению':'Изменить тариф','outline'):button('profile','Вернуться в профиль','outline'))+legal.replace('Оформляя заказ','Оплачивая'),'side');
 }
 const fits=n=>Number.isSafeInteger(n)&&n>0&&n<=cap;
 const credit=n=>fits(n)?'На баланс поступит ≈ '+usdt(Math.round(n/fx.rates.RUB*100)/100)+'.':'Укажите сумму от 1 до 10 000 ₽ без копеек.';
 const goLabel=n=>fits(n)?'Оплатить '+roubles(n):'Оплатить';
 function typed(el){
  if(mode!=='topup'||!pay)return;
  if(el.id==='topEmail')pay.email=el.value.trim();
  else{pay.sum=Number(el.value);$('#topHint').textContent=credit(pay.sum);$('#topGo').textContent=goLabel(pay.sum)}
 }
 // Until the payment provider is connected this button only explains that. Nothing is sent or charged.
 function paysbp(){
  if(mode!=='topup'||!pay)return;
  const sum=$('#topSum'),mail=$('#topEmail');
  if(!sum.reportValidity()||!mail.reportValidity())return;
  pay.sum=Number(sum.value);pay.email=mail.value.trim();
  panel('paystub','Оплата '+roubles(pay.sum),'<p class="text">Оплата по СБП временно недоступна. Деньги не списаны.</p><p class="note">Пока пополнить баланс можно через поддержку Murr.</p>'+
   button('paychat','Написать в поддержку')+button('backtopup','Назад','outline'),'side');
 }
 async function write(covered=false){
  const message=!choice?'Здравствуйте! Хочу пополнить баланс через СБП на '+roubles(pay.sum)+'. Подскажите порядок оплаты.':
   covered?'Здравствуйте! Хочу оформить «'+describe()+'». Денег на балансе достаточно, стоимость можно списать с него.':
   choice.items?'Здравствуйте! Хочу пополнить баланс через СБП на '+usdt(amount())+' для заказа «'+describe()+'». Подскажите сумму в рублях и порядок оплаты.':
   'Здравствуйте! Хочу оплатить через СБП «'+describe()+'». Подскажите итоговую сумму и порядок оплаты.'+(get(choice.id).service?' Уточню страну выставления счёта.':'');
  await support();
  if(mode==='support'){
   const field=$('#chatbox');
   field.value=message;field.focus();
  }
 }
 function auth(next,signup=true){
  after=next;track('auth');
  panel('paylogin',signup?'Создать аккаунт Murr':'Войти в Murr',
   '<p class="text">'+(!next?'В аккаунте хранятся заказы, баланс, чеки и переписка с магазином. Он открывается с любого устройства.':next==='vibe'?'После входа вернём вас к талону и сохраним его номер в профиле Murr.':(next==='crypto'?esc(describe())+' · '+usdt(amount())+'. ':next==='topup'?esc(describe())+' · '+roubles(rub(amount()))+'. ':'')+'После входа вернём вас к оформлению. '+(next==='crypto'?'Для заявки в USDT нужен аккаунт Murr.':next==='topup'?'Деньги поступят на баланс вашего аккаунта Murr.':'Корзина сохранится.'))+'</p>'+
   '<div data-private>'+line('Логин Murr','<input id="alogin" autocomplete="username" maxlength="32" autocapitalize="none" spellcheck="false" placeholder="Латиница и цифры, от 3 знаков">')+
   line('Пароль','<input id="apass" type="password" autocomplete="'+(signup?'new':'current')+'-password" maxlength="128" placeholder="От 8 знаков">')+'</div>'+(signup&&!next?heardField:'')+
   button(signup?'signup':'signin',(signup?'Создать аккаунт':'Войти')+(next?' и продолжить':''))+
   button(signup?'paylogin':'payregister',signup?'Уже есть аккаунт · войти':'Создать аккаунт','outline')+
   '<p class="hint"><a class="plainlink" href="/terms" target="_blank" rel="noopener">Условия Murr</a> · <a class="plainlink" href="/privacy" target="_blank" rel="noopener">Конфиденциальность</a></p>','side');
 }
 function back(){
  pay=null;
  if(choice?.from==='extend')return renew(extend.id);
  if(choice?.items)return checkout();
  if(choice)return selectPlan();
 }
 function begin(from){
  if(!prepare(from))return;
  if(!me.account)return auth('crypto');
  form();
 }
 function form(){
  if(!me.account||me.admin||!choice)return notify('Войдите в аккаунт покупателя Murr.');
  if(!choice.items&&!selected())return notify('Выбранный тариф изменился. Откройте каталог заново.');
  choice.requestId=crypto.randomUUID();
  choice.displayed=amount();
  const country=get(choice.id)?.service?line('Страна выставления счёта','<input id="payCountry" required minlength="2" maxlength="80" autocomplete="country-name" placeholder="Страна из счёта подписки">'):'';
  panel('payform','Заявка на оплату в USDT',
   '<p class="text">'+esc(describe())+'</p><div class="funds"><div class="pair"><span>'+(choice.items?'К пополнению':'По тарифу')+'</span><b>'+usdt(choice.displayed)+'</b></div></div>'+
   '<p class="hint">'+(choice.items?'Баланс уже учтён. После пополнения подтвердите заказ отдельно.':'Оператор уточнит итог'+(country?' с учётом страны и налога':'')+'.')+' Дождитесь подтверждения суммы, сети и адреса в чате Murr.</p>'+
   '<div data-private>'+country+line('Почта для связи','<input id="payEmail" required type="email" autocomplete="email" maxlength="254" placeholder="name@example.com">')+
   line('Ник в Telegram','<input id="payTelegram" required maxlength="33" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="@username">')+'</div>'+
   '<p class="hint">Контакты получит поддержка Murr для связи по заявке. <a class="plainlink" href="/privacy" target="_blank" rel="noopener">Обработка данных</a></p>'+
   button('sendusdt','Отправить заявку оператору')+button('backpay',choice.items?'К оформлению':'Изменить тариф','outline'),'side');
  track('payform');
 }
 async function send(){
  if(mode!=='payform'||!choice?.requestId||!me.account)return;
  const mail=$('#payEmail'),tg=$('#payTelegram'),country=$('#payCountry');
  if((country&&!country.reportValidity())||!mail.reportValidity()||!tg.reportValidity())return;
  const {requestId,id,tier,renew,qty,items,displayed}=choice;
  const args=items?{items}:{tier,renew,qty,country:country?.value.trim()||''};
  const telegram=tg.value.trim().replace(/^@?/,'@');
  if(!/^@[a-zA-Z][a-zA-Z0-9_]{4,31}$/.test(telegram)){tg.focus();return notify('Укажите ник в Telegram, например @username.')}
  actionsBusy(true);
  try{
   await Promise.race([reports,new Promise(done=>setTimeout(done,500))]);
   const saved=await ask('support',{crypto:{requestId,id,...args,amount:displayed,email:mail.value.trim(),telegram}});
   if(!Number.isSafeInteger(saved.paymentRequest)||saved.paymentRequest<=0)throw Error('Не удалось подтвердить заявку. Проверьте чат поддержки.');
   panel('paydone','Заявка № '+saved.paymentRequest,'<p class="text">Заявка передана оператору. Оплата ещё не прошла.</p>'+
    '<p class="note">Дождитесь ответа в чате Murr. Перед переводом сверьте сумму, сеть и адрес с оператором.'+(items?' После зачисления вернитесь к оформлению и подтвердите заказ.':'')+'</p>'+
    button('support','Открыть чат с оператором')+(items?button('checkfunds','Проверить баланс и продолжить','outline'):''),'side');
  }catch(err){
   if(err.status===409){await api('me');refresh();back();return notify('Данные изменились. Сверьте сумму и заполните заявку заново.')}
   if(err.status===403&&!me.admin){await api('me');if(!me.account)return auth('crypto',false)}
   throw err;
  }finally{actionsBusy(false)}
 }
 return {open,change,typed,sbp,topup,payin,paysbp,write,rub,roubles,begin,auth,form,send,back,reset,canReturn:()=>!!choice?.items};
}
export const usdtCSS='.payPlan select{width:100%;font:inherit;color:inherit;background:var(--paper,#fff);border:1px solid #dcd9cf;border-radius:12px;padding:12px;min-height:46px}.payPlan .fld{min-width:0}.payPlan+ .funds{margin-top:18px}';
