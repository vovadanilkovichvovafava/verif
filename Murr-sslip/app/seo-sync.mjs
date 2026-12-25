// Private search reports. Only two fixed providers, both scoped to murr.ac.
import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {fetchGoogle,listGoogleDays} from './seo-google.mjs';
import {fetchYandex} from './seo-yandex.mjs';
import {googleAccess,parseService} from './seo-auth.mjs';

const keywords=[
 "клод нейросеть",
 "клауд нейросеть",
 "клод нейросеть скачать",
 "клауд нейросеть скачать",
 "клод нейросеть бесплатно",
 "клауд нейросеть бесплатно",
 "нейросеть клод официальный сайт",
 "антропик клауд",
 "клод антропик",
 "антропик ии",
 "антропик нейросеть",
 "прохождение проверки клауд",
 "прохождение проверки клод",
 "прохождение проверки claude",
 "как пройти проверку клод",
 "как пройти проверку клауд",
 "как пройти проверку claude",
 "тарифы claude",
 "клод тарифы",
 "claude бесплатный тариф",
 "тарифы claude pro",
 "claude code тарифы",
 "бесплатный тариф клод",
 "claude сравнение тарифов",
 "тарифы claude max",
 "клод про тарифы",
 "клод код тарифы",
 "клод нейросеть тарифы",
 "тарифы клауд код",
 "клод код",
 "клауд код",
 "клод код скачать",
 "скачать клауд код",
 "клод код нейросеть",
 "клауд код нейросеть",
 "как работать с claude code",
 "claude code для начинающих",
 "как начать работать с claude code",
 "claude таблицы",
 "анализ данных claude",
 "claude для анализа данных",
 "claude работа с таблицами",
 "claude team",
 "claude code team",
 "claude ai team",
 "тарифы claude team",
 "как войти в claude",
 "как войти в claude ai"
];
const providers=['google','yandex'],hour=3600000,dayMs=24*hour;
const iso=t=>new Date(t).toISOString().slice(0,10);
const shift=(day,delta)=>iso(Date.parse(day)+delta*dayMs);
const yesterday=t=>shift(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(t),-1);
const reject=(message,status=400)=>Object.assign(Error(message),{publicError:true,status});
const messages={
 AUTH:'Доступ отклонён или истёк. Подключите аккаунт заново.',
 PERMISSIONS:'Нет доступа к отчётам https://murr.ac/. Проверьте права пользователя и разрешения приложения.',
 RATE_LIMITED:'Достигнут лимит запросов. Следующая попытка через сутки.',
 PARTIAL:'Получен неполный отчёт. Предыдущие данные сохранены.',
 INVALID:'Поисковик вернул данные в неожиданном формате.',
 KEY:'Ключ сервера изменился. Подключите аккаунт заново.'
};
const message=code=>Object.hasOwn(messages,code)?messages[code]:'Не удалось получить отчёт. Предыдущие данные сохранены.';

function group(days){
 const rows=new Map();
 for(const {report} of days)for(const {query,clicks,impressions,position} of JSON.parse(report)){
  const r=rows.get(query)||{query,clicks:0,impressions:0,sum:0,weight:0};
  r.clicks+=clicks;r.impressions+=impressions;
  if(position>0){r.sum+=position*impressions;r.weight+=impressions}
  rows.set(query,r);
 }
 for(const r of rows.values()){
  r.position=r.weight?r.sum/r.weight:null;
  delete r.weight;delete r.sum;
 }
 return rows;
}

export function createSearch({DB,master,googleAccessFn=googleAccess,fetchGoogleFn=fetchGoogle,
 fetchYandexFn=fetchYandex,now=Date.now,listDaysFn=fetchGoogleFn===fetchGoogle?listGoogleDays:null}){
 const q=(sql,...args)=>DB.prepare(sql).bind(...args);
 const query=async(...args)=>(await DB.batch([q(...args)]))[0].results;
 const busy=new Set();
 const connection=async id=>(await query('SELECT * FROM murr_search_connections WHERE provider=?',id))[0];
 function seal(id,object){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',master,iv);
  cipher.setAAD(Buffer.from('murr:search:v1:'+id));
  const body=Buffer.concat([cipher.update(JSON.stringify(object),'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),body]).toString('base64');
 }
 function open(id,secret){
  try{
   const b=Buffer.from(secret,'base64'),cipher=createDecipheriv('aes-256-gcm',master,b.subarray(0,12));
   cipher.setAAD(Buffer.from('murr:search:v1:'+id));cipher.setAuthTag(b.subarray(12,28));
   return JSON.parse(Buffer.concat([cipher.update(b.subarray(28)),cipher.final()]).toString('utf8'));
  }catch{throw Object.assign(Error(),{code:'KEY'})}
 }
 async function locked(id,work){
  if(!providers.includes(id))throw reject('Неизвестный источник.');
  if(busy.has(id))throw reject('Загрузка уже идёт. Подождите минуту.',409);
  busy.add(id);
  try{return await work()}finally{busy.delete(id)}
 }
 async function load(id,credentials,time){
  const end=yesterday(time);
  if(id==='yandex'){
   try{
    const r=await fetchYandexFn({token:credentials,start:shift(end,-13),end});
    if(r.partial)throw Object.assign(Error(),{code:'PARTIAL'});
    return r;
   }catch(e){
    if(e.code==='PENDING')return {days:[],pending:true,notes:['Яндекс пока готовит статистику сайта. Проверим автоматически.']};
    throw e;
   }
  }
  const token=await googleAccessFn(credentials);
  const known=new Set((await query('SELECT day FROM murr_search_days WHERE provider=?',id)).map(r=>r.day));
  const dates=listDaysFn?await listDaysFn({token,start:shift(end,-179),end}):
   Array.from({length:14},(_,i)=>shift(end,-i));
  const notes=new Set(),days=[];
  const request=dates.filter((date,i)=>!known.has(date)||i<2);
  for(const date of request.slice(0,14)){
   const r=await fetchGoogleFn({token,start:date,end:date});
   if(!r.rows.length&&known.has(date))continue;
   days.push({day:date,rows:r.rows});
   for(const note of r.notes)if(!note.includes('пока не отдал'))notes.add(note);
  }
  if(request.length>14)notes.add('История загружается частями. Старые даты появятся при следующих обновлениях.');
  if(!dates.length)notes.add('В Search Console пока нет окончательных данных о показах.');
  return {days,notes:[...notes]};
 }
 async function save(id,secret,r,time,replace){
  const statements=[];
  if(replace)statements.push(q('INSERT INTO murr_search_connections (provider,secret) VALUES (?,?) ON CONFLICT(provider) DO UPDATE SET secret=excluded.secret',id,secret));
  statements.push(q("UPDATE murr_search_connections SET last_ok=CASE WHEN ?=1 THEN last_ok ELSE ? END,next_run=?,blocked=0,failure='',notes=? WHERE provider=? AND secret=?",
   r.pending?1:0,time,time+12*hour,JSON.stringify(r.notes),id,secret));
  for(const {day,rows} of r.days){
   if(!rows.length&&id==='yandex')continue;
   statements.push(q('INSERT INTO murr_search_days (provider,day,report) SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM murr_search_connections WHERE provider=? AND secret=?) ON CONFLICT(provider,day) DO UPDATE SET report=excluded.report',
    id,day,JSON.stringify(rows),id,secret));
  }
  statements.push(q('DELETE FROM murr_search_days WHERE provider=? AND day<?',id,shift(yesterday(time),-184)));
  await DB.batch(statements);
 }
 async function connect(id,value){
  return locked(id,async()=>{
   let credentials=value;
   if(id==='google'&&typeof value==='string'){
    try{credentials=parseService(value)}catch{throw reject('Нужен JSON ключа Google Cloud.')}
   }else if(id==='yandex'&&(typeof value!=='string'||!/^[!-~]{1,8192}$/.test(value)))throw reject('Проверьте токен Яндекса.');
   const time=now();
   let data;
   try{data=await load(id,credentials,time)}catch(e){throw reject(message(e.code))}
   await save(id,seal(id,credentials),data,time,true);
  });
 }
 async function disconnect(id){
  return locked(id,()=>DB.batch([q('DELETE FROM murr_search_connections WHERE provider=?',id),
   q('DELETE FROM murr_search_days WHERE provider=?',id)]));
 }
 async function update(id,manual){
  return locked(id,async()=>{
   const saved=await connection(id),time=now();
   if(!saved||saved.blocked)return false;
   if(saved.next_run>time&&(!manual||saved.failure||saved.last_ok>time-hour||saved.next_run>time+11*hour))return false;
   const [claim]=await DB.batch([q('UPDATE murr_search_connections SET next_run=? WHERE provider=? AND next_run=? AND blocked=0 AND secret=?',time+12*hour,id,saved.next_run,saved.secret)]);
   if(!claim.meta.changes)return false;
   try{
    const data=await load(id,open(id,saved.secret),time);
    await save(id,saved.secret,data,time,false);
   }catch(e){
    const blocked=['AUTH','PERMISSIONS','KEY'].includes(e.code);
    await DB.batch([q('UPDATE murr_search_connections SET blocked=?,failure=?,next_run=? WHERE provider=? AND secret=?',
     blocked?1:0,message(e.code),time+(e.code==='RATE_LIMITED'?dayMs:12*hour),id,saved.secret)]);
   }
   return true;
  });
 }
 async function sync(id){
  const results=await Promise.all((id==='all'?providers:[id]).map(p=>update(p,true)));
  if(!results.some(Boolean))throw reject('Обновление пока недоступно. После успешной загрузки подождите час. При ошибке проверьте статус подключения.',429);
 }
 async function tick(){
  const due=await query('SELECT provider FROM murr_search_connections WHERE next_run<=? AND blocked=0',now());
  await Promise.allSettled(due.map(r=>update(r.provider,false)));
 }
 function start(){
  const run=()=>tick().catch(()=>console.error('[search] Не удалось проверить расписание.'));
  run();setInterval(run,30*60*1000).unref();
 }
 async function read(days=14){
  if(![7,14,30,90].includes(days))throw reject('Допустимые периоды в днях — 7, 14, 30 и 90.');
  const end=yesterday(now()),start=shift(end,1-days);
  const [accounts,history]=await DB.batch([q('SELECT * FROM murr_search_connections'),
   q('SELECT provider,day,report FROM murr_search_days WHERE day>=? AND day<=? ORDER BY day',shift(start,-days),end)]);
  return {days,start,end,keywords,yandexAuth:false,providers:providers.map(id=>{
   const saved=accounts.results.find(a=>a.provider===id);
   if(!saved)return {id,connected:false,blocked:false,lastSync:null,notes:[],error:'',start:null,end:null,rows:[]};
   const all=history.results.filter(r=>r.provider===id);
   const current=all.filter(r=>r.day>=start);
   const rows=group(current),prior=group(all.filter(r=>r.day<start));
   const notes=JSON.parse(saved.notes);
   if(current.length&&current.length<days)notes.push('Дней с отчётом за выбранный период — '+current.length+' из '+days+'.');
   if(current.length&&all.length-current.length<days)notes.push('Предыдущий период покрыт не полностью.');
   let oauth=false;
   if(id==='google')try{oauth=Boolean(open(id,saved.secret)?.refresh_token)}catch{}
   return {id,connected:true,oauth,blocked:!!saved.blocked,lastSync:saved.last_ok?new Date(saved.last_ok).toISOString():null,
    error:saved.failure,notes,start:current[0]?.day||null,end:current.at(-1)?.day||null,
    rows:[...rows.values()].map(r=>({...r,previous:prior.get(r.query)?.position??null}))};
  })};
 }
 async function reauthorize(flow,session){
  const saved=await connection('google');
  if(!saved)throw reject('Выберите файл Google Cloud.');
  try{
   const {client_id,client_secret}=open('google',saved.secret);
   return flow.begin(JSON.stringify({web:{client_id,client_secret}}),session);
  }catch{throw reject('Выберите файл веб-клиента Google Cloud заново.')}
 }
 // Private server callbacks only. Never return credentials in an admin response.
 async function getToken(id){
  if(!providers.includes(id))return null;
  const saved=await connection(id);
  if(!saved||saved.blocked)return null;
  const value=open(id,saved.secret);
  return id==='google'?googleAccessFn(value):value;
 }
 return {read,connect,disconnect,tick,start,sync,reauthorize,getToken,
  sealRankKey:value=>seal('rank-api',value),openRankKey:value=>open('rank-api',value)};
}
