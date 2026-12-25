// Server-side Search Console client. The property is fixed: callers cannot
// supply a destination for the bearer token. No account data is logged.
// https://developers.google.com/webmaster-tools/v1/searchanalytics/query
const endpoint='https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent('https://murr.ac/')+'/searchAnalytics/query';
const pageSize=25000,maxPages=4,deadlineMs=20000;
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&
 Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const invalid=()=>new Error('Google вернул неожиданный формат отчёта. Повторите синхронизацию позже.');

async function googlePage(token,body,fetchImpl,signal){
 let res;
 try{
  res=await fetchImpl(endpoint,{
   method:'POST',redirect:'error',signal,
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify(body)
  });
 }catch{
  throw Error(signal.aborted?'Google не ответил вовремя. Повторите попытку позже.':'Не удалось подключиться к Google Search Console.');
 }
 if(!res?.ok){
  // Never surface remote error text, statusText, or the underlying exception.
  if(res?.status===401)throw Object.assign(Error('Google отклонил токен. Обновите доступ к Search Console.'),{code:'AUTH'});
  if(res?.status===403)throw Object.assign(Error('Google запретил запрос. Проверьте права на https://murr.ac/, подключение API и квоты.'),{code:'PERMISSIONS'});
  if(res?.status===429)throw Object.assign(Error('Исчерпана квота Google Search Console. Повторите попытку позже.'),{code:'RATE_LIMITED'});
  if(res?.status===400)throw Error('Google не принял параметры отчёта. Проверьте период.');
  throw Error('Не удалось получить данные Google Search Console. Повторите попытку позже.');
 }
 let data;
 try{data=await res.json()}catch{throw invalid()}
 if(!data||typeof data!=='object'||Array.isArray(data)||data.error)throw invalid();
 // No report rows may be represented by an omitted repeated field.
 if(data.rows===undefined)return [];
 if(!Array.isArray(data.rows)||data.rows.length>pageSize)throw invalid();
 return data.rows;
}

// Period averages come directly from Google, never averaged across days.
// https://developers.google.com/webmaster-tools/v1/how-tos/all-your-data
export async function fetchGoogle({token,start,end,fetchImpl=fetch}={}){
 if(typeof token!=='string'||!token||/\s/.test(token))throw Error('Нужен токен доступа Google Search Console.');
 if(!validDate(start)||!validDate(end)||start>end)throw Error('Google Search Console требует корректный период в формате ГГГГ-ММ-ДД.');
 const notes=['Google показывает основные запросы. Часть фраз скрыта. Итоги по строкам могут быть ниже итогов сайта.',
  'Веб-поиск по всему сайту. Даты по тихоокеанскому времени США. Окончательные данные обычно отстают на 2–3 дня.'];
 const signal=AbortSignal.timeout(deadlineMs);
 const rows=[],seen=new Set();
 let repeated=false;
 for(let page=0;page<maxPages;page++){
  const result=await googlePage(token,{
   startDate:start,endDate:end,type:'web',dimensions:['query'],aggregationType:'byProperty',
   dataState:'final',rowLimit:pageSize,startRow:page*pageSize
  },fetchImpl,signal);
  for(const item of result){
   if(!Array.isArray(item?.keys)||item.keys.length!==1)throw invalid();
   const query=item.keys[0],{clicks,impressions,position}=item;
   if(typeof query!=='string'||!query.trim()||!Number.isSafeInteger(clicks)||clicks<0||
      !Number.isSafeInteger(impressions)||impressions<0||
      (position!=null&&(!Number.isFinite(position)||position<0)))throw invalid();
   // Ties in the click ranking can move across page boundaries.
   if(seen.has(query)){repeated=true;continue}
   seen.add(query);
   rows.push({query,clicks,impressions,position:position>0?position:null});
  }
  if(result.length<pageSize)break;
  if(page===maxPages-1)notes.push('Достигнут лимит выгрузки Murr в 100 000 строк. Сократите период для более полного отчёта.');
 }
 if(repeated)notes.push('Повторяющиеся при загрузке страниц запросы учтены один раз.');
 if(!rows.length)notes.push('За выбранный период Google пока не отдал данные по запросам.');
 return {rows,notes,start,end};
}

// A date-only report avoids probing individual days without any activity.
export async function listGoogleDays({token,start,end,fetchImpl=fetch}){
 const rows=await googlePage(token,{startDate:start,endDate:end,type:'web',dimensions:['date'],
  aggregationType:'byProperty',dataState:'final',rowLimit:250},fetchImpl,AbortSignal.timeout(deadlineMs));
 return [...new Set(rows.map(item=>{
  const date=item?.keys?.[0];
  if(!validDate(date)||date<start||date>end)throw invalid();
  return date;
 }))].sort().reverse();
}
