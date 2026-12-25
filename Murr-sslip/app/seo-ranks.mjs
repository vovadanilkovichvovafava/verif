// First organic results page only. No navigation to returned links and no
// tracking of individual searchers. The owner must opt in and set a key.
// https://serpapi.com/search-api  https://serpapi.com/yandex-search-api
import {randomUUID} from 'node:crypto';
import {domainToASCII} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const own='murr.ac',engines=['google','yandex'],hour=3600000,day=24*hour,week=7*day;
const defaults=['клод нейросеть','как работать с claude code','тарифы claude','как войти в claude'];
const countries={RU:'yandex.ru',BY:'yandex.by',US:'yandex.com'};
const iso=ms=>new Date(ms).toISOString(),date=ms=>iso(ms).slice(0,10),month=ms=>date(ms).slice(0,7);
const errors={
 AUTH:'Включите сравнение и укажите действующий ключ SerpApi.',
 KEY:'Не удалось открыть ключ SerpApi. Сохраните его ещё раз.',
 RATE:'Проверка уже запущена или пока недоступна. После запуска подождите минимум час.',
 BUDGET:'До конца месяца не хватает запросов на все фразы. Один обход расходует по два запроса на фразу.',
 INVALID:'Проверьте страну, список фраз, домены и месячный лимит.',
 QUOTA:'SerpApi ограничил запросы. Проверьте остаток квоты сервиса.',
 NETWORK:'Не удалось получить результаты SerpApi. Уже полученные данные сохранены.',
 FORMAT:'SerpApi не вернул корректный список органических результатов.',
 STORAGE:'Не удалось сохранить данные мониторинга.'
};
class Issue extends Error{
 constructor(code){super(errors[code]);this.code=code}
}
const reject=code=>{throw new Issue(code)};
const safe=fn=>async(...args)=>{try{return await fn(...args)}catch(e){if(e instanceof Issue)throw e;reject('STORAGE')}};
const validKey=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{16,256}$/.test(value);
function domain(input){
 if(typeof input!=='string')return '';
 const clean=input.trim().replace(/^https?:\/\//i,'').replace(/\/$/,'');
 if(/[\\:/?#%@\s\x00-\x1f]/.test(clean))return '';
 const name=domainToASCII(clean).toLowerCase().replace(/^www\./,'').replace(/\.$/,'');
 if(name.length>253||!name.includes('.')||/^\d+(\.\d+)*$/.test(name))return '';
 return name.split('.').every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))?name:'';
}
function list(values,max,isDomain){
 if(!Array.isArray(values)||values.length>max)reject('INVALID');
 const result=new Set();
 for(const input of values){
  if(typeof input!=='string'||input.length>300||/[\x00-\x1f\x7f]/.test(input))reject('INVALID');
  const value=isDomain?domain(input):input.trim().replace(/\s+/g,' ').toLowerCase();
  if(!value||!isDomain&&value.length>150)reject('INVALID');
  if(!isDomain||value!==own)result.add(value);
 }
 return [...result];
}

async function inspect(fetchImpl,key,provider,market,phrase,deadline){
 const lang=market==='US'?'en':'ru';
 const params=provider==='google'?{q:phrase,gl:market.toLowerCase(),hl:lang,start:'0'}:
  {text:phrase,yandex_domain:countries[market],lang,p:'0'};
 const url=new URL('https://serpapi.com/search.json');
 url.search=new URLSearchParams({engine:provider,api_key:key,device:'desktop',...params});
 const reply=await fetchImpl(url.href,{method:'GET',redirect:'error',headers:{Accept:'application/json'},
  signal:AbortSignal.any([deadline,AbortSignal.timeout(25000)])});
 if(reply.status!==200){
  await reply.body?.cancel().catch(()=>{});
  if([401,403].includes(reply.status))reject('AUTH');
  if(reply.status===429)reject('QUOTA');
  reject('NETWORK');
 }
 let size=0;
 const parts=[];
 for await(const part of reply.body){
  size+=part.byteLength;
  if(size>4*1024*1024)reject('FORMAT');
  parts.push(part);
 }
 let data;
 try{data=JSON.parse(Buffer.concat(parts).toString('utf8'))}catch{reject('FORMAT')}
 if(!data||data.error||data.search_metadata?.status&&data.search_metadata.status!=='Success')reject('FORMAT');
 if(!Array.isArray(data.organic_results)||data.organic_results.length>100)reject('FORMAT');
 const best=new Map();
 for(const entry of data.organic_results){
  if(!Number.isSafeInteger(entry?.position)||entry.position<1||entry.position>100||typeof entry.link!=='string')reject('FORMAT');
  let link;
  try{link=new URL(entry.link)}catch{reject('FORMAT')}
  const host=domain(link.hostname);
  if(!host||!['https:','http:'].includes(link.protocol)||host.includes(key.toLowerCase()))reject('FORMAT');
  best.set(host,Math.min(entry.position,best.get(host)??Infinity));
 }
 return [...best].map(([domain,position])=>({domain,position})).sort((a,b)=>a.position-b.position);
}

function parse(row,time){
 const stored=JSON.parse(row?.config||'{}');
 const c={market:'RU',phrases:defaults,domains:[],budget:50,enabled:false,secret:'',used:0,...stored};
 if(c.month!==month(time)){c.used=0;c.month=month(time)}
 return c;
}
function pick(positions,host,custom){
 return positions.find(p=>p.domain===host||(custom||host===own)&&p.domain.endsWith('.'+host))?.position??null;
}
function timeline(c,results){
 const history=[],groups=new Map();
 for(const r of results){
  if(!c.phrases.includes(r.phrase)||!engines.includes(r.provider))continue;
  const snapshot=JSON.parse(r.snapshot);
  const names=c.domains.length?c.domains:snapshot.map(p=>p.domain)
   .filter(name=>name!==own&&!name.endsWith('.'+own)).slice(0,10);
  const positions=[own,...names].map(domain=>({domain,position:pick(snapshot,domain,c.domains.length)}));
  const item={provider:r.provider,phrase:r.phrase,day:r.day,positions};
  history.push(item);
  const id=r.provider+':'+r.phrase;
  if(!groups.has(id))groups.set(id,[]);
  groups.get(id).push({item,snapshot});
 }
 const rows=[];
 for(const phrase of c.phrases)for(const id of engines){
  const pair=groups.get(id+':'+phrase);
  if(!pair)continue;
  const [{item},before]=pair;
  const positions=item.positions.map(({domain,position})=>({domain,position,previous:pick(before?.snapshot||[],domain,c.domains.length)}));
  rows.push({...item,previousDay:before?.item.day||null,positions});
 }
 return {rows,history};
}

export function createRanks({DB,sealRankKey,openRankKey,fetchImpl=fetch,now=Date.now}){
 const sql=(text,...args)=>DB.prepare(text).bind(...args);
 const query=async(...args)=>(await DB.batch([sql(...args)]))[0];
 const job=async()=>(await query("SELECT * FROM murr_seo_jobs WHERE job='ranks'")).results[0];
 const running=(c,time)=>!!c.lease&&c.until>time;
 async function read(){
  const row=await job(),time=now(),c=parse(row,time);
  const {results}=await query('SELECT * FROM murr_seo_ranks WHERE market=? AND day>=? ORDER BY day DESC,phrase,provider',c.market,date(time-89*day));
  return {enabled:c.enabled,hasKey:!!c.secret,market:c.market,phrases:c.phrases,domains:c.domains,budget:c.budget,
   used:c.used,remaining:Math.max(0,c.budget-c.used),running:running(c,time),lastRun:row?.last_run||null,
   nextRun:c.enabled&&Number(row?.next_run)>0?iso(Number(row.next_run)):null,error:errors[row?.status]||'',...timeline(c,results)};
 }
 async function save(data){
  if(!data||typeof data!=='object'||Array.isArray(data))reject('INVALID');
  const row=await job(),time=now(),c=parse(row,time);
  const {enabled=c.enabled,budget=c.budget,market=c.market,phrases=c.phrases,domains=c.domains,key='',clearKey=false}=data;
  if(typeof enabled!=='boolean'||typeof clearKey!=='boolean'||typeof key!=='string'||clearKey&&key||
   typeof market!=='string'||!Object.hasOwn(countries,market)||!Number.isSafeInteger(budget)||budget<1||budget>10000)reject('INVALID');
  if(running(c,time)&&enabled&&!clearKey)reject('RATE');
  c.market=market;c.enabled=enabled&&!clearKey;c.budget=budget;
  c.phrases=list(phrases,50,false);c.domains=list(domains,10,true);
  if(!c.phrases.length)c.phrases=defaults;
  if(clearKey)c.secret='';
  if(key){
   if(!validKey(key)||[...c.phrases,...c.domains].some(v=>v.includes(key.toLowerCase())))reject('INVALID');
   try{c.secret=sealRankKey(key)}catch{reject('KEY')}
   if(!c.secret||typeof c.secret!=='string'||c.secret===key)reject('KEY');
  }
  if(c.enabled&&!c.secret)reject('AUTH');
  if(c.enabled&&c.budget<c.phrases.length*2)reject('BUDGET');
  delete c.lease;delete c.until;
  c.version=randomUUID();
  const next=c.enabled?Math.max(time,c.notBefore||0,row&&parse(row,time).enabled&&!key?Number(row.next_run):0):0;
  const stored=row?await query("UPDATE murr_seo_jobs SET config=?,next_run=?,status='' WHERE job='ranks' AND config=?",JSON.stringify(c),next,row.config):
   await query("INSERT INTO murr_seo_jobs(job,config,next_run) VALUES('ranks',?,?) ON CONFLICT(job) DO NOTHING",JSON.stringify(c),next);
  if(!stored.meta.changes)reject('RATE');
  return read();
 }

 // Charge one attempted call before dispatch, including timeouts and cache hits.
 // The compare-and-swap is shared by every process. A disable/clear changes
 // the saved version immediately and prevents any further calls by this run.
 async function collect(c,key){
  const deadline=AbortSignal.timeout(10*60000);
  let status='',prior=JSON.stringify(c);
  try{
   for(const phrase of c.phrases)for(const provider of engines){
    const time=now();
    if(deadline.aborted||time>=c.until)reject('NETWORK');
    if(month(time)!==c.month){c.month=month(time);c.used=0}
    if(c.used>=c.budget)reject('BUDGET');
    c.used++;
    const charged=JSON.stringify(c);
    const attempt=await query("UPDATE murr_seo_jobs SET config=? WHERE job='ranks' AND config=?",charged,prior);
    if(!attempt.meta.changes)return;
    prior=charged;
    const positions=await inspect(fetchImpl,key,provider,c.market,phrase,deadline);
    await query("INSERT INTO murr_seo_ranks(provider,market,phrase,day,snapshot) SELECT ?,?,?,?,? "+
     "WHERE EXISTS(SELECT 1 FROM murr_seo_jobs WHERE job='ranks' AND config=?) "+
     'ON CONFLICT(provider,market,phrase,day) DO UPDATE SET snapshot=excluded.snapshot',
     provider,c.market,phrase,date(time),JSON.stringify(positions),prior);
   }
  }catch(e){status=e instanceof Issue?e.code:'NETWORK'}
  const finish=now();
  delete c.lease;delete c.until;
  c.notBefore=finish+(['AUTH','QUOTA'].includes(status)?day:hour);
  await DB.batch([
   sql("UPDATE murr_seo_jobs SET config=?,last_run=?,status=?,next_run=? WHERE job='ranks' AND config=?",
    JSON.stringify(c),iso(finish),status,finish+week,prior),
   sql('DELETE FROM murr_seo_ranks WHERE day<?',date(finish-89*day))
  ]);
 }

 async function launch(manual){
  const row=await job(),time=now(),c=parse(row,time);
  if(!c.enabled||!c.secret){if(manual)reject('AUTH');return}
  if(running(c,time)||time<c.notBefore||!manual&&Number(row.next_run)>time){if(manual)reject('RATE');return}
  if(c.used+c.phrases.length*2>c.budget){
   const next=Date.parse(month(time)+'-01T00:00:00Z');
   const boundary=Date.parse(month(next+32*day)+'-01T00:00:00Z');
   await query("UPDATE murr_seo_jobs SET status='BUDGET',next_run=? WHERE job='ranks' AND config=?",boundary,row.config);
   if(manual)reject('BUDGET');
   return;
  }
  let key;
  try{key=openRankKey(c.secret)}catch{}
  if(!validKey(key)){
   await query("UPDATE murr_seo_jobs SET status='KEY',next_run=? WHERE job='ranks' AND config=?",time+week,row.config);
   if(manual)reject('KEY');
   return;
  }
  c.lease=randomUUID();c.until=time+12*60000;
  const locked=await query("UPDATE murr_seo_jobs SET config=?,status='',next_run=? WHERE job='ranks' AND config=?",JSON.stringify(c),c.until,row.config);
  if(!locked.meta.changes){if(manual)reject('RATE');return}
  const jobPromise=collect(c,key);
  if(!manual)return jobPromise;
  // Finish quick checks synchronously, leave larger jobs on this server.
  await Promise.race([jobPromise,delay(1500,undefined,{ref:false})]);
  return read();
 }
 return {read:safe(read),save:safe(save),tick:safe(()=>launch(false)),sync:safe(()=>launch(true))};
}
