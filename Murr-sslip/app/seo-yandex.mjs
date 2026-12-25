// Yandex Webmaster API v4. POST /query-analytics/list reads the report.
// https://yandex.ru/dev/webmaster/doc/ru/reference/host-query-analytics
// The "popular" endpoint has a different population and no WEB_LOCATION selector.
const USER='https://api.webmaster.yandex.net/v4/user';
const PAGE=500,MAX_PAGES=100,MAX_BYTES=8*1024*1024;
const failure=(code,message)=>Object.assign(new Error(message),{code});
const invalid=()=>failure('INVALID','Яндекс Вебмастер вернул неожиданный формат отчёта.');
const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;

function httpError(status,code){
 if(status===401)return failure('AUTH','Яндекс отклонил токен. Подключите Вебмастер заново.');
 if(status===403)return failure('PERMISSIONS','Нет доступа к статистике Яндекса. Проверьте права приложения и аккаунт Вебмастера.');
 if(status===429)return failure('RATE_LIMITED','Достигнут лимит запросов Яндекса. Повторите попытку позже.');
 if(status===404){
  if(code==='HOST_NOT_VERIFIED')return failure('PERMISSIONS','Подтвердите права на https://murr.ac/ в Яндекс Вебмастере.');
  if(code==='HOST_NOT_INDEXED')return failure('PENDING','Яндекс пока не проиндексировал сайт.');
  if(code==='HOST_NOT_LOADED')return failure('PENDING','Яндекс пока не подготовил статистику сайта.');
 }
 return failure('UPSTREAM','Не удалось получить отчёт Яндекса. HTTP '+status+'.');
}

// Bound decompressed response size. Never forward provider messages, request
// headers or network error details to a browser or to the application log.
async function getJSON(fetchImpl,token,url,body,deadline){
 let status,data;
 const timeout=AbortSignal.any([deadline,AbortSignal.timeout(12000)]);
 try{
  const headers={Authorization:'OAuth '+token,Accept:'application/json'};
  if(body)headers['Content-Type']='application/json; charset=UTF-8';
  const response=await fetchImpl(url,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,redirect:'error',signal:timeout});
  status=response.status;
  const bytes=[];
  let size=0;
  for await(const part of response.body){
   size+=part.byteLength;
   if(size>MAX_BYTES)throw invalid();
   bytes.push(part);
  }
  data=JSON.parse(Buffer.concat(bytes).toString('utf8'));
 }catch{
  if(timeout.aborted)throw failure('TIMEOUT','Яндекс не ответил вовремя. Повторите попытку позже.');
  if(!status)throw failure('UPSTREAM','Не удалось связаться с Яндекс Вебмастером.');
  if(status===200)throw invalid();
 }
 if(status!==200)throw httpError(status,data?.error_code);
 if(!data||typeof data!=='object'||Array.isArray(data))throw invalid();
 return data;
}

function aggregate(item,range){
 if(item?.text_indicator?.type!=='QUERY'||!Array.isArray(item.statistics))throw invalid();
 const query=item.text_indicator.value;
 if(typeof query!=='string'||!query.trim()||query.length>4096)throw invalid();
 if(range.seen.has(query))return null;
 range.seen.add(query);
 const daily=new Map();
 for(const stat of item.statistics){
  if(!stat||!validDay(stat.date))throw invalid();
  const {date,field,value}=stat;
  if(date<range.start||date>range.end)continue;
  if(!['CLICKS','IMPRESSIONS','POSITION'].includes(field)||value===null)continue;
  if(!Number.isFinite(value)||value<0||field!=='POSITION'&&!Number.isSafeInteger(value))throw invalid();
  if(field!=='POSITION'&&!range.days.has(date))range.days.set(date,[]);
  const metrics=daily.get(date)||{};
  if(Object.hasOwn(metrics,field)&&metrics[field]!==value)throw invalid();
  metrics[field]=value;
  daily.set(date,metrics);
 }
 let clicks=0,impressions=0,weighted=0,weight=0;
 for(const [date,{CLICKS=0,IMPRESSIONS=0,POSITION}] of daily){
  if(CLICKS||IMPRESSIONS)range.days.get(date).push({
   query,clicks:CLICKS,impressions:IMPRESSIONS,position:POSITION>0&&IMPRESSIONS?POSITION:null
  });
  clicks+=CLICKS;
  impressions+=IMPRESSIONS;
  if(POSITION>0&&IMPRESSIONS){
   weighted+=POSITION*IMPRESSIONS;
   weight+=IMPRESSIONS;
  }
 }
 if(!Number.isSafeInteger(impressions)||!Number.isSafeInteger(clicks)||!Number.isFinite(weighted))throw invalid();
 if(impressions>weight)range.missing=true;
 return {query,clicks,impressions,position:weight?weighted/weight:null};
}

export async function fetchYandex({token,start,end,fetchImpl=fetch}){
 if(typeof token!=='string'||!/^\S{1,8192}$/.test(token))throw failure('AUTH','Подключите Яндекс Вебмастер.');
 if(!validDay(start)||!validDay(end)||start>end)throw failure('INVALID','Проверьте даты отчёта Яндекса.');
 const deadline=AbortSignal.timeout(45000);
 const {user_id:id}=await getJSON(fetchImpl,token,USER,null,deadline);
 if(!(Number.isSafeInteger(id)&&id>0||typeof id==='string'&&/^[1-9]\d{0,18}$/.test(id)))throw invalid();
 const url=USER+'/'+id+'/hosts/https:murr.ac:443/query-analytics/list';
 const range={start,end,days:new Map(),seen:new Set(),missing:false};
 const notes=['Яндекс отдаёт до двух последних недель. Только обычный поиск, все регионы и устройства.'];
 const rows=[],seen=range.seen;
 let offset=0,total=0,pages=0;
 do{
  const page=await getJSON(fetchImpl,token,url,{
   text_indicator:'QUERY',device_type_indicator:'ALL',search_location:'WEB_LOCATION',offset,limit:PAGE
  },deadline);
  const items=page.text_indicator_to_statistics;
  const count=typeof page.count==='string'&&/^\d+$/.test(page.count)?Number(page.count):page.count;
  if(!Array.isArray(items)||items.length>PAGE||!Number.isSafeInteger(count)||count<0)throw invalid();
  pages++;
  if(pages>1&&total!==count)throw failure('UPSTREAM','Список запросов изменился во время выгрузки. Повторите попытку позже.');
  total=count;
  if(!items.length)break;
  if(offset+items.length>total)throw invalid();
  const before=seen.size;
  for(const item of items){
   const row=aggregate(item,range);
   if(!row)continue;
   // No activity in the requested slice does not mean a measured zero position.
   if(row.clicks||row.impressions)rows.push(row);
  }
  offset+=items.length;
  if(seen.size===before||pages>=MAX_PAGES)break;
 }while(offset<total);
 if(seen.size<total)notes.push('Частичный отчёт. Получено уникальных запросов до отбора по датам — '+seen.size+' из '+total+'.');
 if(range.missing)notes.push('Средняя позиция взвешена по показам за дни с известной позицией. Для части показов она отсутствует.');
 const dates=[...range.days.keys()].sort();
 const days=dates.map(day=>({day,rows:range.days.get(day)}));
 if(!dates.length)notes.push('За выбранный период Яндекс не вернул данных.');
 else if(dates[0]!==start||dates.at(-1)!==end)notes.push('Период ограничен доступными датами Яндекса.');
 if(dates.length>1&&Date.parse(dates.at(-1))-Date.parse(dates[0])>(dates.length-1)*86400000)
  notes.push('В данных Яндекса есть пропуски по дням.');
 rows.sort((a,b)=>b.impressions-a.impressions||b.clicks-a.clicks||a.query.localeCompare(b.query,'ru'));
 return {rows,notes,days,partial:seen.size<total,start:dates[0]||start,end:dates.at(-1)||end};
}
