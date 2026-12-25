// One aggregate report to the shop's existing team. No raw search phrases,
// customer data, provider responses or user-controlled strings are sent.
const DEFAULT_HOUR=10;
const changed='Чат изменился. Для нового чата включите отчёты вручную.';
const deliveryFailure='Telegram не подтвердил доставку. Повторной отправки сегодня не будет.';
const reportFailure='Не удалось подготовить отчёт за вчера.';
const validHour=n=>Number.isInteger(n)&&n>=0&&n<=23;
const parse=value=>{try{return JSON.parse(value)||{}}catch{return {}}};
const amount=n=>new Intl.NumberFormat('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n/100);
const dateTitle=d=>d.split('-').reverse().join('.');
function clock(zone,time){
 const f=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
 const {year,month,day,hour}=Object.fromEntries(f.formatToParts(time).map(x=>[x.type,x.value]));
 const today=year+'-'+month+'-'+day;
 return {day:today,hour:Number(hour),yesterday:new Date(Date.parse(today)-86400000).toISOString().slice(0,10)};
}
function indexLine(snapshot,id,label){
 const source=snapshot?.providers?.find(p=>p.id===id);
 const count=snapshot?.urls?.length;
 if(!source?.lastSync||!count||!Array.isArray(source.rows))return label+' — нет данных';
 const indexed=source.rows.filter(r=>r.status==='indexed').length;
 const excluded=source.rows.filter(r=>r.status==='excluded').length;
 const unknown=count-indexed-excluded;
 if(unknown<0)return label+' — нет данных';
 if(unknown===count)return label+' — нет данных по '+count+' стр.';
 return label+' — в поиске '+indexed+' из '+count+', исключено '+excluded+', без данных '+unknown+
   (source.error?' (есть ошибка обновления)':'');
}
function summary(report,index,yesterday){
 const {sales,funnel,visitors,sessions}=report;
 if(report.since!==yesterday||![visitors,sessions,sales.buyers,sales.orders,sales.paidCents,funnel.signups,funnel.funded,funnel.paid]
  .every(n=>Number.isSafeInteger(n)&&n>=0))throw Error(reportFailure);
 return [
  'Murr · Поиск за '+dateTitle(yesterday),
  'Посетители — '+visitors+' · Сессии — '+sessions,
  '',
  'Среди зарегистрировавшихся за день',
  'Регистрации — '+funnel.signups+' · Пополнили баланс — '+funnel.funded+' · Купили — '+funnel.paid,
  '',
  'Все продажи из поиска за день',
  'Покупатели — '+sales.buyers+' · Оплаченные заказы — '+sales.orders,
  'Выручка — '+amount(sales.paidCents)+' USDT',
  '',
  'Индексация при последней проверке',
  indexLine(index,'google','Google'),
  indexLine(index,'yandex','Яндекс')
 ].join('\n');
}

export function createSeoDigest({DB,notifier,visits,monitor,site,now=Date.now,approved=false}){
 const permitted=approved===true&&site==='https://murr.ac';
 const query=async(sql,...args)=>(await DB.batch([DB.prepare(sql).bind(...args)]))[0];
 const row=async()=>(await query("SELECT config,last_run,status FROM murr_seo_jobs WHERE job='digest'")).results[0];
 function team(){
  const state=notifier?.state?.()||{};
  const id=String(state.chat?.id??'');
  const ok=permitted&&state.configured&&/^-?[1-9]\d{0,19}$/.test(id)&&typeof notifier?.sendSeoDigest==='function';
  return {id:ok?id:'',zone:state.zone||'Europe/Moscow',title:ok?String(state.chat.title||'Командный чат'):''};
 }
 const config=(enabled,hour,id,paused=false)=>JSON.stringify({enabled,hour,chat:enabled?id:'',paused});
 async function settings(){
  let stored=await row();
  const target=team();
  let prefs=parse(stored?.config);
  // A new chat must never inherit an old approval, even after a restart.
  if(permitted&&prefs.enabled===true&&(!target.id||target.id!==prefs.chat)){
   const off=config(false,prefs.hour,'',true);
   await query("UPDATE murr_seo_jobs SET config=? WHERE job='digest' AND config=?",off,stored.config);
   stored=await row();prefs=parse(stored?.config);
  }
  return {target,stored,hour:validHour(prefs.hour)?prefs.hour:DEFAULT_HOUR,paused:prefs.paused===true,
   enabled:!!target.id&&prefs.enabled===true&&prefs.chat===target.id&&validHour(prefs.hour)};
 }
 async function compose(yesterday){
  const stats=await visits.seo(new URLSearchParams('days=1&through=yesterday'));
  let index;
  try{index=await monitor?.read()}catch{} // Missing index data does not turn a real sale into zero.
  return summary(stats,index,yesterday);
 }
 async function read(){
  const {target,stored,enabled,hour,paused}=await settings();
  const status=parse(stored?.status);
  let preview='',error=paused?changed:['failed','sending'].includes(status.result)?deliveryFailure:'';
  try{preview=await compose(clock(target.zone,now()).yesterday)}catch{error=error||reportFailure}
  return {enabled,available:!!target.id,hour,zone:target.zone,chat:target.title,lastRun:stored?.last_run||null,error,preview};
 }
 async function save({enabled,hour}={}){
  if(typeof enabled!=='boolean'||!validHour(hour))throw Error('Укажите час от 0 до 23 и состояние отправки.');
  const target=team();
  if(!permitted||enabled&&!target.id)throw Error('Нет подтверждённого командного чата Murr.');
  await query("INSERT INTO murr_seo_jobs (job,config) VALUES ('digest',?) ON CONFLICT(job) DO UPDATE SET config=excluded.config",config(enabled,hour,target.id));
  return read();
 }
 async function tick(){
  if(!permitted)return false;
  const {target,stored,enabled,hour}=await settings();
  if(!enabled)return false;
  const time=clock(target.zone,now());
  if(time.hour!==hour||parse(stored.status).day>=time.day)return false;
  const inWindow=()=>{
   const current=team();
   if(current.id!==target.id||current.zone!==target.zone)return false;
   const check=clock(target.zone,now());
   return check.day===time.day&&check.hour===hour;
  };
  const text=await compose(time.yesterday);
  if(!inWindow())return false;
  // Atomically consume this local day BEFORE contacting Telegram. An unknown
  // delivery outcome must never create a duplicate in another process.
  const claim=JSON.stringify({day:time.day,result:'sending'});
  const lock=await query("UPDATE murr_seo_jobs SET status=? WHERE job='digest' AND config=? AND status=?",claim,stored.config,stored.status);
  if(lock.meta.changes!==1)return false;
  let sent=false;
  try{
   const fresh=await row();
   if(fresh?.config===stored.config&&inWindow())sent=await notifier.sendSeoDigest(target.id,text,inWindow)===true;
  }catch{}
  const final=JSON.stringify({day:time.day,result:sent?'sent':'failed'});
  await query("UPDATE murr_seo_jobs SET status=?,last_run=? WHERE job='digest' AND status=?",final,
   sent?new Date(now()).toISOString():stored.last_run,claim);
  return sent;
 }
 let timer;
 async function start(){
  if(!permitted||timer)return;
  const target=team();
  await query("INSERT INTO murr_seo_jobs (job,config) VALUES ('digest',?) ON CONFLICT(job) DO NOTHING",
   config(!!target.id,DEFAULT_HOUR,target.id));
  if(timer)return;
  const run=()=>tick().catch(()=>console.error('[seo] Не удалось проверить расписание отчёта.'));
  timer=setInterval(run,60000);timer.unref();
  setImmediate(run).unref();
 }
 return {start,read,save,tick};
}
