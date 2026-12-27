// A quote is a private support enquiry, never an order or proof of payment.
// Contact fields stay separate from the message text read by the automatic assistant.
import {createHash} from 'node:crypto';
import {productList,productOf} from './catalog.mjs';
import {combineOffers} from './offers.mjs';

const conflict='Цены или баланс изменились. Обновите страницу и проверьте сумму.';
const invalid='Проверьте выбранный тариф и параметры заявки.';
const error=(message=invalid,status=400)=>({status,error:message});
const keyConflict=()=>error('Под этим номером уже отправлена другая заявка. Откройте форму заново.',409);
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const clean=(v,n)=>typeof v==='string'&&v.length<=n&&!/[\x00-\x1f\x7f<>]/.test(v)?v.trim():'';
const usd=cents=>(cents/100).toLocaleString('ru-RU',{maximumFractionDigits:2})+' USDT';
const balanceSql='SELECT CAST(COALESCE(SUM(amount_cents),0) AS BIGINT) AS cents FROM murr_ledger WHERE user_id=?';
const fields=['requestId','id','tier','renew','qty','country','email','telegram','items','amount'];
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

function validate(input){
 if(!record(input)||Object.keys(input).some(k=>!fields.includes(k))||
    typeof input.requestId!=='string'||!uuid.test(input.requestId)||typeof input.id!=='string')return error();
 const email=clean(input.email,254),telegram=clean(input.telegram,33);
 if(!/^[^\s@.]+(?:\.[^\s@.]+)*@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+$/u.test(email))return error('Проверьте адрес электронной почты.');
 if(!/^@[a-zA-Z][a-zA-Z0-9_]{4,31}$/.test(telegram))return error('Укажите ник в Telegram в формате @username.');
 const {amount,id,qty,tier,renew,items}=input;
 if(!Number.isFinite(amount)||amount<=0||Number(amount.toFixed(2))!==amount||!Number.isSafeInteger(Math.round(amount*100)))
  return error('Укажите сумму в USDT с точностью до цента.');
 const country=clean(input.country,80);
 const v={requestId:input.requestId.toLowerCase(),email,telegram,id,cents:Math.round(amount*100)};
 if(id==='cart'){
  if(!Array.isArray(items)||!items.length||items.length>30)return error('Проверьте состав корзины.');
  const seen=new Set();
  v.items=[];
  for(const item of items){
   if(!record(item)||Object.keys(item).length!==2||typeof item.id!=='string'||seen.has(item.id)||!Number.isSafeInteger(item.qty)||item.qty<1)
    return error('Проверьте товары и количество в корзине.');
   seen.add(item.id);v.items.push({id:item.id,qty:item.qty});
  }
 }else{
  if(items!==undefined||typeof tier!=='string'||typeof renew!=='boolean'||!Number.isSafeInteger(qty))return error();
  if(id!=='chatgpt'&&(country.length<2||!/^\p{L}[\p{L}\p{M} .’'(),-]+$/u.test(country)))return error('Укажите страну выставления счёта.');
  Object.assign(v,{tier,renew,qty,country:id==='chatgpt'?'':country});
 }
 return v;
}

function quote(v,plans,balance){
 if(v.id==='cart'){
  let total=0;
  const lines=[];
  for(const {id,qty} of v.items){
   const plan=plans.find(p=>p.id===id&&!p.inquiry&&p.available);
   if(!plan)return error(conflict,409);
   if(qty<plan.min||qty>plan.max)return error('Проверьте количество товаров.');
   total+=Math.round(plan.price*100)*qty;
   lines.push(plan.name+' × '+qty);
  }
  if(total-balance!==v.cents)return error(conflict,409);
  return {kind:'balance',body:'Хочу пополнить баланс Murr через USDT.\n'+lines.join('\n')+
    '\nКорзина — '+usd(total)+'. На балансе — '+usd(balance)+'. К пополнению — '+usd(v.cents)+'.'};
 }
 const plan=plans.find(p=>p.id===v.id&&p.inquiry&&p.available);
 if(!plan)return error(conflict,409);
 const tier=plan.tiers.find(t=>t.name===v.tier);
 if(!tier||(v.renew&&!plan.regular))return error();
 const team=tier.name.startsWith('Team ');
 if(team?v.qty<2||v.qty>150:v.qty!==1)return error('Проверьте количество мест.');
 const price=plan.regular&&!v.renew?tier.first:tier.amount;
 if(Math.round(price*100)*v.qty!==v.cents)return error(conflict,409);
 const mode=!plan.service?'new':!plan.regular?'once':v.renew?'renew':'regular';
 const title={new:'Новый аккаунт',once:'Единоразовая оплата',renew:'Продление',regular:'Регулярная оплата, первый месяц'}[mode];
 const service=plan.service||'ChatGPT';
 return {kind:service.toLowerCase()+':'+mode,body:'Хочу оплатить '+service+' '+tier.name.split(' · ')[0]+' через USDT.\n'+title+
    (team?' · мест '+v.qty:'')+'. Сумма по тарифу — '+usd(v.cents)+'.'};
}

export function cryptoSupport({DB,q,run,notifier}){
 const postgres=DB.dialect==='postgres';
 async function start(){
  // Serialize initial creation on rolling deployments. Older versions can still boot.
  await run(...(postgres?[q('SELECT pg_advisory_xact_lock(77866877)')]:[]),
   q('CREATE TABLE IF NOT EXISTS murr_crypto_requests ('+
     'thread TEXT NOT NULL,request_id TEXT NOT NULL,fingerprint TEXT NOT NULL,message_seq BIGINT UNIQUE REFERENCES murr_messages(seq) ON DELETE CASCADE,'+
     'email TEXT NOT NULL,telegram TEXT NOT NULL,country TEXT NOT NULL,PRIMARY KEY(thread,request_id))'));
 }
 async function request(ctx,input){
  const v=validate(input);
  if(v.error)return v;
  const key=[ctx.user.uid,v.requestId];
  const fingerprint=createHash('sha256').update(JSON.stringify(v)).digest('hex');
  const lookup=()=>q('SELECT message_seq,fingerprint FROM murr_crypto_requests WHERE thread=? AND request_id=?',...key);
  // The storefront briefly caches user sessions. Require a live session at submission.
  const [active,prior,listed,ledger]=await run(
   q('SELECT 1 FROM murr_sessions s JOIN murr_users u ON s.user_id=u.id WHERE s.token=? AND s.user_id=? AND s.expires>?',
     ctx.user.key,ctx.user.id,Date.now()),lookup(),q(productList),q(balanceSql,ctx.user.id));
  if(!active.results.length)return error('Войдите в аккаунт ещё раз, чтобы отправить заявку.',403);
  const existing=prior.results[0];
  if(existing)return existing.fingerprint===fingerprint?{paymentRequest:Number(existing.message_seq),duplicate:true}:keyConflict();
  const plans=combineOffers(listed.results.map(productOf)),balance=Number(ledger.results[0].cents);
  const offer=quote(v,plans,balance);
  if(offer.error)return offer;
  // Do not save an outdated basket if a top-up or catalogue edit occurred
  // between the price calculation and reserving the request number.
  const checks=[],args=[];
  if(v.id==='cart'){
   checks.push('('+balanceSql+')=?');
   args.push(ctx.user.id,balance);
   for(const {id,qty} of v.items){
    checks.push('EXISTS (SELECT 1 FROM murr_products WHERE id=? AND available=1 AND price_cents=? AND ? BETWEEN min_qty AND max_qty)');
    args.push(id,Math.round(plans.find(p=>p.id===id).price*100),qty);
   }
  }
  const guard=checks.length?' WHERE '+checks.join(' AND '):'';
  const seq=postgres?"currval(pg_get_serial_sequence('murr_messages','seq'))":"last_insert_rowid()";
  // A unique reservation and its message commit together. The pending row is
  // invisible to other requests. Replays return the original number, even after a top-up.
  const [reserved,,,saved]=await run(
   q('INSERT INTO murr_crypto_requests (thread,request_id,fingerprint,email,telegram,country) SELECT ?,?,?,?,?,?'+guard+' ON CONFLICT(thread,request_id) DO NOTHING',
     ...key,fingerprint,v.email,v.telegram,v.country||'',...args),
   q("INSERT INTO murr_messages (thread,author,label,body,created) SELECT thread,'user',?,?,? "+
     'FROM murr_crypto_requests WHERE thread=? AND request_id=? AND message_seq IS NULL',
     ctx.user.login,offer.body+'\nЖду подтверждения суммы и сети от оператора. Оплата не подтверждена.',new Date().toISOString(),...key),
   q('UPDATE murr_crypto_requests SET message_seq='+seq+' WHERE thread=? AND request_id=? AND message_seq IS NULL',...key),
   lookup());
  const row=saved.results[0];
  if(!row)return error(conflict,409);
  if(row.fingerprint!==fingerprint)return keyConflict();
  const paymentRequest=Number(row.message_seq),duplicate=!reserved.meta.changes;
  if(!duplicate)notifier?.payment?.(paymentRequest,offer.kind,false);
  return {paymentRequest,duplicate};
 }
 return {start,request};
}
