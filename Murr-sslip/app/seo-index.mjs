// Read-only, fixed destinations. No indexing requests or changes to the list
// of pages monitored by Yandex. All timestamps in storage are UTC.
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';

const providers=['google','yandex'],hour=3600000,day=24*hour;
const site='https://murr.ac/',user='https://api.webmaster.yandex.net/v4/user';
const inspect='https://searchconsole.googleapis.com/v1/urlInspection/index:inspect';
const messages={
 AUTH:'Нет доступа. Проверьте подключение поисковой системы и права на https://murr.ac/.',
 RATE:'Лимит запросов поисковой системы. Следующая попытка через сутки.',
 INVALID:'Поисковая система вернула неполный или неожиданный ответ.',
 NETWORK:'Не удалось получить данные. Повторим проверку позже.',
 SIZE:'В карте больше 2 000 адресов. Это превышает суточную квоту проверки Google.',
 EMPTY:'В карте сайта пока нет страниц для проверки.'
};
const fail=(code,status)=>Object.assign(new Error(messages[code]),{code,status});
const unknown=url=>({url,status:'unknown',reason:'',lastCrawl:null});
function iso(value){
 if(typeof value==='string')value=Date.parse(value.replace(',','.'));
 return Number.isFinite(value)&&Math.abs(value)<8640000000000000?new Date(value).toISOString():null;
}
function address(value){
 if(typeof value!=='string'||value.length>2048||!value.startsWith(site)||/[\\?#\s]/.test(value))return null;
 try{return new URL(value).href}catch{return null}
}
function client(fetchImpl,id,token){
 const deadline=AbortSignal.timeout(6*60000);
 return async(url,body)=>{
  const signal=AbortSignal.any([deadline,AbortSignal.timeout(10000)]);
  const headers={Accept:'application/json',Authorization:(id==='google'?'Bearer ':'OAuth ')+token};
  if(body)headers['Content-Type']='application/json';
  const reply=await fetchImpl(url,{headers,method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,signal,redirect:'error'});
  const checkHost=id==='yandex'&&reply.status===404;
  if(reply.status!==200&&!checkHost){
   await reply.body?.cancel().catch(()=>{});
   throw fail(reply.status===429?'RATE':[401,403].includes(reply.status)?'AUTH':'NETWORK',reply.status);
  }
  const parts=[];
  let size=0;
  for await(const part of reply.body){
   size+=part.byteLength;
   if(size>4*1024*1024)throw fail('INVALID');
   parts.push(part);
  }
  let json;
  try{json=JSON.parse(Buffer.concat(parts).toString('utf8'))}catch{throw fail('INVALID')}
  if(!json||typeof json!=='object'||Array.isArray(json))throw fail('INVALID');
  if(checkHost){
   if(['HOST_NOT_INDEXED','HOST_NOT_LOADED'].includes(json.error_code))throw fail('PENDING',404);
   throw fail(['HOST_NOT_VERIFIED','HOST_NOT_FOUND'].includes(json.error_code)?'AUTH':'NETWORK',404);
  }
  return json;
 };
}

// https://developers.google.com/webmaster-tools/v1/urlInspection.index/UrlInspectionResult
// Inspect the stored index result, not pageFetchState or live accessibility.
async function google(request,urls,token){
 if(urls.length>2000)throw fail('SIZE');
 const rows=[],notes=[];
 let next=0;
 for(const url of urls){
  // Serial calls stop immediately on authorization/quota failures. Keep a
  // margin below 600 QPM even if responses arrive unusually quickly.
  if(next>Date.now())await delay(next-Date.now());
  next=Date.now()+110;
  const data=await request(inspect,{siteUrl:site,inspectionUrl:url,languageCode:'ru'});
  const info=data.inspectionResult?.indexStatusResult;
  if(!data.inspectionResult)throw fail('INVALID');
  const status=info?.verdict==='PASS'?'indexed':['NEUTRAL','FAIL'].includes(info?.verdict)?'excluded':'unknown';
  const text=info?.coverageState;
  const reason=typeof text==='string'&&!text.includes(token)&&!/[<>\x00-\x1f]/.test(text)?text.slice(0,240):'';
  rows.push({url,status,reason,lastCrawl:iso(info?.lastCrawlTime)});
 }
 if(rows.some(r=>r.status==='unknown'))notes.push('Google пока не определил статус части страниц.');
 return {rows,notes};
}

const exclusions=new Map([
 ['NOTHING_FOUND','Робот не нашёл страницу.'],['NOT_CANONICAL','Выбран другой канонический адрес.'],
 ['REDIRECT_NOTSEARCHABLE','Вместо страницы индексируется адрес перенаправления.'],
 ['NOT_MAIN_MIRROR','Другой основной адрес сайта.'],['HOST_ERROR','Сайт был недоступен.'],
 ['HTTP_ERROR','Ошибка HTTP при обходе.'],['DUPLICATE','Дубликат страницы.'],
 ['LOW_QUALITY','Страница не отобрана алгоритмом Яндекса.'],['PARSER_ERROR','Не удалось прочитать содержимое.'],
 ['ROBOTS_HOST_ERROR','Индексация сайта запрещена в robots.txt.'],['ROBOTS_URL_ERROR','Индексация страницы запрещена в robots.txt.'],
 ['CLEAN_PARAMS','В robots.txt применяется Clean-param.'],['NO_INDEX','На странице указан noindex.']
]);
// https://yandex.ru/dev/webmaster/doc/ru/reference/host-id-important-urls
// https://yandex.ru/dev/webmaster/doc/ru/reference/hosts-indexing-insearch-samples
async function yandex(request,urls){
 const {user_id:id}=await request(user);
 if(!(Number.isSafeInteger(id)&&id>0||typeof id==='string'&&/^[1-9]\d{0,18}$/.test(id)))throw fail('INVALID');
 const host=user+'/'+id+'/hosts/https:murr.ac:443';
 const rows=new Map(urls.map(url=>[url,unknown(url)])),notes=[];
 // The search sample and the owner's selected URLs are separate reports.
 // Retain a working source when the other is still being prepared or offline.
 let complete=0,partial=false;
 async function report(label,fn){
  try{await fn();complete++}
  catch(e){
   if(e?.code==='AUTH'||e?.code==='RATE')throw e;
   partial=true;
   const code=Number.isInteger(e?.status)&&e.status>=400&&e.status<=599?' (HTTP '+e.status+')':'';
   const why=e?.code==='PENDING'?'данные ещё готовятся':e?.code==='INVALID'?'ответ неполный':'отчёт временно недоступен'+code;
   notes.push(label+' — '+why+'.');
  }
 }
 await report('Важные страницы',async()=>{
  const tracked=await request(host+'/important-urls');
  if(!Array.isArray(tracked.urls))throw fail('INVALID');
  for(const item of tracked.urls){
   const row=rows.get(address(item?.url));
   if(!row)continue;
   const s=item.search_status;
   row.lastCrawl=iso(item.indexing_status?.access_date)||iso(s?.last_access);
   if(s?.searchable===true)row.status='indexed';
   if(s?.searchable===false){
    row.status='excluded';
    row.reason=exclusions.get(s.excluded_url_status)||'Яндекс сообщает, что страница не участвует в поиске.';
   }
  }
 });
 await report('Страницы в поиске',async()=>{
  let count=50000,offset=0,conflict=false,pages=0;
  const found=new Set();
  while(offset<Math.min(count,50000)){
   if(++pages>500)throw fail('INVALID');
   const page=await request(host+'/search-urls/in-search/samples?limit=100&offset='+offset);
   count=typeof page.count==='string'&&/^\d+$/.test(page.count)?Number(page.count):page.count;
   if(!Number.isSafeInteger(count)||count<0||!Array.isArray(page.samples)||page.samples.length>100)throw fail('INVALID');
   if(!page.samples.length){
    if(offset<count)notes.push('Яндекс вернул неполную выборку страниц в поиске.');
    break;
   }
   for(const sample of page.samples){
    if(typeof sample?.url!=='string')throw fail('INVALID');
    const row=rows.get(address(sample.url));
    if(!row||found.has(row.url))continue;
    found.add(row.url);
    if(row.status==='excluded'){
     conflict=true;row.status='unknown';row.reason='Данные двух отчётов Яндекса расходятся.';
    }else row.status='indexed';
    // This is the date of the searchable version, not the latest crawl.
    const version=iso(sample.last_access);
    if(version&&!row.reason)row.reason='Версия в поиске от '+version.slice(0,10)+' (UTC).';
   }
   offset+=page.samples.length;
   if(found.size===rows.size)break;
  }
  if(conflict)notes.push('При расхождении отчётов Яндекса статус остаётся неизвестным.');
 });
 // An accepted recrawl request does not prove that the page is in search.
 // Store only the newest state for a sitemap URL, never user or task IDs.
 await report('Переобход',async()=>{
  const {tasks}=await request(host+'/recrawl/queue?limit=100&offset=0');
  if(!Array.isArray(tasks))throw fail('INVALID');
  const latest=new Map();
  for(const task of tasks){
   const url=address(task?.url),when=iso(task?.added_time);
   if(!rows.has(url)||!when||!['IN_PROGRESS','DONE','FAILED'].includes(task.state))continue;
   if(!latest.has(url)||latest.get(url).when<when)latest.set(url,{state:task.state,when});
  }
  for(const [url,{state,when}] of latest){
   const row=rows.get(url);
   row.recrawl=state;row.submitted=when;
  }
  if(latest.size){
   const total=state=>[...latest.values()].filter(r=>r.state===state).length;
   notes.push('Заявки на переобход по адресам карты · в очереди '+total('IN_PROGRESS')+', обработано '+total('DONE')+', ошибок '+total('FAILED')+'.');
  }
 });
 if(partial||![...rows.values()].some(r=>r.status!=='unknown')){
  await report('Сводка сайта',async()=>{
   const summary=await request(host+'/summary');
   const count=summary.searchable_pages_count;
   if(!/^\d+$/.test(String(count))||!Number.isSafeInteger(Number(count)))throw fail('INVALID');
   notes.push('В поиске по всему сайту · '+Number(count)+' стр. Отдельные адреса сверяем по отчётам Вебмастера.');
  });
 }
 if(!complete)throw fail('NETWORK');
 if([...rows.values()].some(r=>r.status==='unknown'))notes.push('Если Яндекс не указал статус адреса, он остаётся без данных. Переобход и попадание в поиск считаем отдельно.');
 return {rows:[...rows.values()],notes,partial};
}

function unpack(row){
 try{
  const data=JSON.parse(row?.report||'{}');
  if(Array.isArray(data?.rows)&&Array.isArray(data.notes))return data;
 }catch{}
 return {lastSync:null,error:'',rows:[],notes:[]};
}

export function createIndexMonitor({DB,getToken,getUrls,fetchImpl=fetch,now=Date.now}){
 const query=async(sql,...args)=>(await DB.batch([DB.prepare(sql).bind(...args)]))[0];
 const sitemap=async()=>[...new Set((await getUrls()).map(address).filter(Boolean))];
 async function read(){
  const urls=await sitemap();
  const {results}=await query('SELECT * FROM murr_index_cache');
  return {urls,providers:providers.map(id=>{
   const cached=results.find(r=>r.provider===id),data=unpack(cached);
   const byUrl=new Map(data.rows.map(row=>[row.url,row]));
   return {id,partial:!!data.partial,lastSync:data.lastSync||null,nextRun:cached?.next_run?iso(Number(cached.next_run)):null,
    error:data.error||'',notes:data.notes,rows:urls.map(url=>byUrl.get(url)||unknown(url))};
  })};
 }
 async function update(id,manual,urls){
  const saved=(await query('SELECT * FROM murr_index_cache WHERE provider=?',id)).results[0];
  const time=now(),old=unpack(saved);
  // A lease expires if the process dies. Compare-and-swap also protects
  // disconnects, reconnects and simultaneous workers on a shared database.
  // Upgrade a failed, pre-queue Yandex snapshot once. Do not retry quota,
  // permission or in-flight requests, or any recent successful report.
  const upgrade=id==='yandex'&&!old.lease&&!old.attempted&&!old.lastSync&&old.error===messages.NETWORK;
  if(!upgrade&&Number(saved?.next_run)>time&&(!manual||old.lease||old.error||!old.manualAfter||time<old.manualAfter))return 'RATE';
  const lease=JSON.stringify({...old,lease:randomUUID()}),expires=time+10*60000;
  const claim=saved?
   await query('UPDATE murr_index_cache SET report=?,next_run=? WHERE provider=? AND report=? AND next_run=?',lease,expires,id,saved.report,saved.next_run):
   await query('INSERT INTO murr_index_cache(provider,report,next_run) VALUES (?,?,?) ON CONFLICT(provider) DO NOTHING',id,lease,expires);
  if(!claim.meta.changes)return 'RATE';
  let report,due;
  try{
   const token=await getToken(id);
   if(!token){
    await query('DELETE FROM murr_index_cache WHERE provider=? AND report=?',id,lease);
    return 'AUTH';
   }
   if(typeof token!=='string'||!/^[!-~]{1,8192}$/.test(token))throw fail('AUTH');
   if(!urls.length)throw fail('EMPTY');
   const request=client(fetchImpl,id,token);
   const data=id==='google'?await google(request,urls,token):await yandex(request,urls);
   const finish=now();
   // Stay within 2,000 site inspections/day, including manual refreshes.
   const spacing=id==='google'?Math.max(hour,Math.ceil(day/Math.floor(2000/urls.length))):hour;
   report={...data,lastSync:iso(finish),manualAfter:finish+spacing,error:''};
   due=finish+(data.partial?6*hour:day);
  }catch(err){
   const code=typeof err?.code==='string'&&Object.hasOwn(messages,err.code)?err.code:'NETWORK';
   report={attempted:true,lastSync:old.lastSync,error:messages[code],rows:old.rows,notes:old.notes};
   due=now()+(['AUTH','RATE','SIZE'].includes(code)?day:hour);
  }
  await query('UPDATE murr_index_cache SET report=?,next_run=? WHERE provider=? AND report=?',JSON.stringify(report),due,id,lease);
  return 'OK';
 }
 async function tick(){
  const urls=await sitemap();
  await Promise.all(providers.map(id=>update(id,false,urls)));
 }
 async function sync(id){
  if(!providers.includes(id))throw fail('INVALID');
  const result=await update(id,true,await sitemap());
  if(result==='RATE')throw Object.assign(new Error('Проверка уже идёт или пока недоступна. После успешной проверки подождите минимум час.'),{code:'RATE'});
  if(result==='AUTH')throw fail('AUTH');
  return read();
 }
 return {tick,read,sync};
}
