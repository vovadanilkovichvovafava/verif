// Public-page monitoring. Only the canonical production origin is eligible.
// The stored report contains no HTML, visitor cookies or Search Console credentials.
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {claudeRoutes} from './claude-pages.mjs';
import {auditPages} from './seo-audit.mjs';

const origin='https://murr.ac',provider='editorial-audit',minute=60_000,hour=60*minute;
const allowed=/^\/(?:prices|payment|support|(?:en\/)?(?:guides(?:\/[a-z0-9-]+)?|materials\/[a-z0-9-]+))?$/;
const editorial=/^\/(?:prices|payment|support|(?:en\/)?guides(?:\/[a-z0-9-]+)?)$/;
const digest=text=>createHash('sha256').update(text).digest('hex');
const stamp=now=>new Date(now).toISOString();
const reason=status=>({
 400:'Проверьте формат запроса.',403:'IndexNow не подтвердил файл ключа.',
 422:'Проверьте домен и адреса страниц.',429:'Лимит IndexNow. Повтор через сутки.'
})[status]||'Нет подтверждения от IndexNow. Повторим позже.';

async function pageAt(url,fetchImpl,signal){
 const row={path:url.slice(origin.length),status:0,html:'',robots:''};
 try{
  const res=await fetchImpl(url,{headers:{Accept:'text/html','User-Agent':'MurrPageCheck/1.0 (+https://murr.ac/guides)'},
    redirect:'manual',signal:AbortSignal.any([signal,AbortSignal.timeout(10500)])});
  row.status=res.status;row.robots=res.headers.get('x-robots-tag')||'';
  if(res.status!==200||!res.headers.get('content-type')?.includes('text/html')){
   await res.body?.cancel();return row;
  }
  const parts=[];let size=0;
  for await(const part of res.body){
   size+=part.length;
   if(size>1_500_000)return row;
   parts.push(part);
  }
  row.html=Buffer.concat(parts).toString('utf8');
 }catch{row.status=0}
 return row;
}
export async function collectPages(urls,fetchImpl=fetch){
 const list=[...new Set(urls.filter(url=>{
  if(typeof url!=='string'||!url.startsWith(origin))return false;
  const path=url.slice(origin.length);
  return allowed.test(path)||claudeRoutes.has(path);
 }))];
 if(!list.length||list.length>250)throw new Error('Empty or oversized sitemap');
 const signal=AbortSignal.timeout(140000),pages=new Array(list.length);
 let next=0;
 async function runner(){
  while(next<list.length){
   const i=next++;
   pages[i]=await pageAt(list[i],fetchImpl,signal);
  }
 }
 await Promise.all([runner(),runner(),runner()]);
 return pages;
}

// Use public editorial text and its internal links, ignoring per-request edge
// scripts, CSS, counters and other changes that do not alter article content.
function version(html){
 const main=html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]||html;
 const stable=main.replace(/<(script|style|svg)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
   .replace(/<!--[\s\S]*?-->/g,' ').replace(/<[^>]+>/g,t=>t.match(/\shref="([^"]+)"/i)?.[1]||' ')
   .replace(/\s+/g,' ').trim();
 return digest(stable);
}

export function createPublisher({DB,getUrls,enabled=false,fetchImpl=fetch,now=Date.now}){
 const query=async(sql,...args)=>(await DB.batch([DB.prepare(sql).bind(...args)]))[0];
 const load=async()=> (await query('SELECT report,next_run FROM murr_index_cache WHERE provider=?',provider)).results[0];
 let publicKey='';
 // Bound memory for missing articles and unavailable subscription pages. No query string, client data
 // or arbitrary URL can enter this report. Never create redirects from it.
 const misses=new Map(),started=stamp(now());
 function missing(path){
  if(!enabled||(!claudeRoutes.has(path)&&!/^\/(?:en\/)?guides\/claude-[a-z-]{1,60}$/.test(path)))return;
  if(!misses.has(path)&&misses.size>=100)return;
  misses.set(path,(misses.get(path)||0)+1);
 }
 async function init(){
  if(!enabled)return;
  // IndexNow verification files are deliberately public static text. Keep the
  // same file across restarts and replicas and out of the source tree.
  const key=randomBytes(20).toString('hex');
  await query('INSERT INTO murr_index_cache(provider,report,next_run) VALUES (?,?,?) ON CONFLICT(provider) DO NOTHING',provider,JSON.stringify({key}),0);
  const old=JSON.parse((await load()).report);
  if(!/^[a-f0-9]{40}$/.test(old.key))throw new Error('Missing IndexNow verification file');
  publicKey=old.key;
 }
 async function read(){
  if(!enabled)return {enabled:false,rows:[]};
  const item=await load();
  const {rows=[],checked,submitted,notice,lease,error}=JSON.parse(item?.report||'{}');
  const lost=[...misses].sort((a,b)=>b[1]-a[1]).slice(0,20);
  return {enabled:true,rows,checked,submitted,notice,error,started,lost,busy:!!lease&&Number(item.next_run)>now(),next:item?.next_run?stamp(Number(item.next_run)):null};
 }
 async function notify(data,changes){
  const paths=Object.keys(changes);
  if(!paths.length||Number(data.retryAt)>now())return;
  let status=0;
  try{
   const result=await fetchImpl('https://api.indexnow.org/indexnow',{method:'POST',redirect:'error',
    headers:{'Content-Type':'application/json; charset=utf-8'},signal:AbortSignal.timeout(15000),
    body:JSON.stringify({host:'murr.ac',key:publicKey,keyLocation:origin+'/'+publicKey+'.txt',urlList:paths.map(p=>origin+p)})});
   status=result.status;
   await result.body?.cancel();
  }catch{}
  const ok=status===200||status===202;
  data.notice={at:stamp(now()),count:paths.length,status,ok,message:ok?'':reason(status)};
  if(ok){
   data.versions={...data.versions,...changes};
   data.submitted={at:data.notice.at,paths,status};
   data.retryAt=0;
  }else data.retryAt=now()+(status===429?24:6)*hour;
 }
 async function sync(manual=false){
  if(!enabled||!publicKey)return false;
  const item=await load(),data=JSON.parse(item.report),start=now();
  if(Number(item.next_run)>start&&(!manual||data.lease||Number(data.manualAfter)>start))return false;
  const lease=JSON.stringify({...data,lease:randomUUID()});
  const claim=await query('UPDATE murr_index_cache SET report=?,next_run=? WHERE provider=? AND report=? AND next_run=?',
     lease,start+5*minute,provider,item.report,item.next_run);
  if(!claim.meta.changes)return false;
  delete data.lease;
  data.manualAfter=start+10*minute;
  let retry=false;
  try{
   const pages=await collectPages(await getUrls(),fetchImpl);
   const report=auditPages(origin,pages);
   const changes={};
   data.rows=report.map((row,i)=>{
    const {path,issues,incoming,title}=row;
    const {html,status}=pages[i];
    if(status===200&&!issues.length&&(editorial.test(path)||claudeRoutes.has(path))){
     const hash=version(html);
     if(hash!==data.versions?.[path])changes[path]=hash;
    }
    if(!status||status>=500)retry=true;
    return {path,status,issues:issues.slice(0,12).map(x=>x.slice(0,300)),incoming,title:title.slice(0,180)};
   });
   data.checked=stamp(now());data.error='';
   await notify(data,changes);
  }catch{
   data.error='Не удалось завершить проверку. Сохранили предыдущие результаты.';retry=true;
  }
  await query('UPDATE murr_index_cache SET report=?,next_run=? WHERE provider=? AND report=?',
    JSON.stringify(data),now()+(retry?hour:6*hour),provider,lease);
  return true;
 }
 return {init,read,sync,missing,keyFor:path=>publicKey&&path==='/'+publicKey+'.txt'?publicKey:null};
}
