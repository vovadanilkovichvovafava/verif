// The Murr shop: storefront, buyer accounts and the owner's admin page.
import {createServer} from 'node:http';
import {readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs';
import {randomBytes,timingSafeEqual,scrypt,createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {gzip} from 'node:zlib';
import {join} from 'node:path';
import {publishAccountRates,withdrawDocumentCheck} from './rates.mjs';
import {claudeRoutes,claudePage} from './claude-pages.mjs';
import {storePage,storeRoutes} from './store-pages.mjs';
import {createPublicMetrics} from './public-metrics.mjs';
import {readdirSync} from 'node:fs';
import worker from './worker.mjs';
import {ensureGuideLinks,guideMap,guidePage,guideFeed,costScript,adDemoScript,copyScript,duplicatesCsv,booksDemoScript} from './guides.mjs';
import {createSearch} from './seo-sync.mjs';
import {googleFlow} from './seo-auth.mjs';
import {livePage,liveScript,returnScript} from './seo-live.mjs';
import {positionsPage,positionsScript} from './seo-positions.mjs';
import {createCatalog,fileLimit,pictureLimit} from './catalog.mjs';
import {createReceipts,receiptLimit} from './receipts.mjs';
import {ticketRegistry} from './vibe-tickets.mjs';
import {vibePage,vibeScript} from './vibe-page.mjs';
import {createShop} from './shop.mjs';
import {messageNumber} from './payment-request.mjs';
import {createAssistant} from './assistant.mjs';
import {createNotifier} from './telegram.mjs';
import {createReach} from './reach.mjs';
import {createVisits,readingScript} from './visits.mjs';
import {seoDashboard} from './seo-dashboard.mjs';
import {frame,navScript,toolPaths} from './seo-nav.mjs';
import {createSeoTools,toolsScript} from './seo-tools.mjs';
import {createIndexMonitor} from './seo-index.mjs';
import {createPublisher} from './seo-publish.mjs';
import {createRanks} from './seo-ranks.mjs';
import {createSeoDigest} from './seo-digest.mjs';
import {createReplays} from './replay.mjs';

process.umask(0o077);
// PUBLIC_ORIGIN is the only address the site answers on. Outside the local test address it must be HTTPS.
const origin = new URL(process.env.PUBLIC_ORIGIN || 'https://murr.82-118-16-165.sslip.io');
const local = origin.protocol==='http:' && origin.hostname==='127.0.0.1';
if (!local && (origin.protocol!=='https:' || origin.username || origin.password || origin.pathname!=='/' || origin.search || origin.hash)) {
  console.error('PUBLIC_ORIGIN: укажите адрес сайта в виде https://домен без пути.');process.exit(2)
}
const data=process.env.DATA_DIR||'/data', passwordFile=join(data,'owner.json');
mkdirSync(data,{recursive:true,mode:0o700});
const derive=(pw,salt)=>promisify(scrypt)(pw,salt,32,{N:65536,r:8,p:2,maxmem:96*1024*1024});
const sha=t=>createHash('sha256').update(t).digest('hex');
const cmd=process.argv[2];
const weak=secret=>secret.length<14||Buffer.byteLength(secret)>256||/[\r\n\x00]/.test(secret)||!secret.trim();
async function seal(secret,replace){
  const salt=randomBytes(24).toString('hex');
  const hash=(await derive(secret,salt)).toString('hex');
  const to=replace?passwordFile+'.'+randomBytes(8).toString('hex'):passwordFile;
  writeFileSync(to,JSON.stringify({salt,hash}),{flag:'wx',mode:0o600});
  if(replace)renameSync(to,passwordFile);
}
if(cmd==='init'||cmd==='reset'){
  const secret=readFileSync(0,'utf8').replace(/\r?\n$/,'');
  if(weak(secret)){
    console.error('Укажите пароль длиной от 14 символов до 256 байт.');process.exit(2)
  }
  await seal(secret,cmd==='reset');
  process.exit(0);
}
function readOwner(){
  let saved;
  try{saved=JSON.parse(readFileSync(passwordFile,'utf8'))}catch(err){if(err.code==='ENOENT')return null;throw err}
  if(!/^[a-f0-9]{64}$/.test(saved.hash)||!/^[a-f0-9]{48}$/.test(saved.salt)) throw Error('Owner configuration invalid');
  return saved;
}
let owner=readOwner();
// A hosted deploy has no terminal for init. There MURR_PASSWORD decides the owner password on every start.
const hosted=process.env.MURR_PASSWORD||'';
delete process.env.MURR_PASSWORD;
if(hosted){
  if(weak(hosted)){
    console.error('MURR_PASSWORD: нужен пароль длиной от 14 символов до 256 байт, без переноса строки.');process.exit(2)
  }
  if(!owner||!timingSafeEqual(await derive(hosted,owner.salt),Buffer.from(owner.hash,'hex'))){
    await seal(hosted,true);owner=readOwner();
  }
}
if(!owner){
  console.error('Владелец не создан. Задайте переменную MURR_PASSWORD (от 14 символов) или выполните init.');process.exit(2)
}

// DATABASE_URL selects a separate PostgreSQL database. Without it the data lives in a SQLite file in DATA_DIR.
const databaseUrl=process.env.DATABASE_URL||'';
delete process.env.DATABASE_URL;
let DB,closeStore;
if(databaseUrl){
  try{
    ({DB,close:closeStore}=await (await import('./postgres.mjs')).connect(databaseUrl));
  }catch(err){
    console.error('Не удалось подключиться к PostgreSQL по DATABASE_URL: '+(err.code?err.code+' ':'')+err.message);process.exit(1)
  }
}else{
  const {DatabaseSync}=await import('node:sqlite');
  const db=new DatabaseSync(join(data,'murr.sqlite'));
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;');
  const migrations=['0000_cabinet.sql','0001_management.sql','0002_shop.sql','0003_feedback.sql','0004_balance.sql','0005_catalog.sql','0006_delivery.sql','0007_visits.sql','0008_wording.sql','0009_sources.sql','0010_heard.sql','0011_seo.sql','0012_search.sql','0013_seo_tools.sql','0014_replays.sql','0015_receipts.sql'];
  const version=db.prepare('PRAGMA user_version').get().user_version;
  if(version>migrations.length)throw Error('Schema is newer than this version');
  const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result}catch(err){db.exec('ROLLBACK');throw err}};
  for(let i=version;i<migrations.length;i++){
    const sql=readFileSync(new URL('./migrations/'+migrations[i],import.meta.url),'utf8');
    transaction(()=>db.exec(sql+'\nPRAGMA user_version='+(i+1)));
  }
  DB={
   dialect:'sqlite',
   prepare(sql){return {sql,args:[],bind(...args){return {sql,args}}}},
   async batch(stmts){return transaction(()=>stmts.map(({sql,args})=>{
     const query=db.prepare(sql);
     if(query.columns().length)return {results:query.all(...args),meta:{changes:0}};
     return {results:[],meta:{changes:Number(query.run(...args).changes)}};
   }))}
  };
  closeStore=()=>db.close();
}
const production=origin.origin==='https://murr.ac';
const search=(local||production)?createSearch({DB,
 master:await derive(process.env.MURR_SEARCH_KEY||hosted||owner.hash,'murr-seo-v1:'+origin.origin)}):null;
delete process.env.MURR_SEARCH_KEY;
const flow=googleFlow();
const account='admin@murr.invalid';
const env={MURR_OWNER_EMAIL:account,DB};
const catalog=createCatalog({DB});
await ensureGuideLinks(DB);
const loginTemplate=readFileSync(new URL('./login.html',import.meta.url),'utf8');
// The tab icon is the only site file shown before sign-in.
const drawn=Object.fromEntries(['/icon-192.png','/icon-512.png'].map(name=>[name,readFileSync(new URL('.'+name,import.meta.url))]));
const icon=await (await worker.fetch(new Request(new URL('/icon.svg',origin)),env)).text();
const maxAge=43200, sessions=new Map(), failures=new Map();
const cookieName=(local?'':'__Host-')+'murr';
const cookie=(value,ttl)=>cookieName+'='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+ttl+(local?'':'; Secure');
const readCookie=(req,name)=>(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1)||'';
const sessionKey=req=>sha(readCookie(req,cookieName));
// MURR_STOREFRONT=public opens the shop to visitors. Each browser gets its own guest cabinet, the admin stays behind the password.
const open=process.env.MURR_STOREFRONT==='public';
env.publicStore=open;
const handleTicket=open?await ticketRegistry(DB):null;
if(production&&open){await publishAccountRates(DB);await withdrawDocumentCheck(DB)}
const metrika=createPublicMetrics(open&&production?(process.env.MURR_METRIKA_ID??'115854008'):'');
const favicon=readFileSync(new URL('./favicon.ico',import.meta.url));
const visuals=new Map(readdirSync(new URL('./visual/',import.meta.url)).filter(s=>/^[a-z0-9-]+[.](?:png|webp)$/.test(s))
  .map(s=>['/visual/'+s,readFileSync(new URL('./visual/'+s,import.meta.url))]));
const guestName=(local?'':'__Host-')+'murr-guest';
// Lax, so a visitor who follows a link from another site keeps the same cabinet. Writes still require the site's own Origin.
const guestCookie=value=>guestName+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000'+(local?'':'; Secure');
// Accounts, the support chat and currency rates exist only on the public storefront.
// The support assistant answers through OpenRouter. Its key is read once and never kept in the environment.
const helperKey=process.env.OPENROUTER_API_KEY||'';
delete process.env.OPENROUTER_API_KEY;
// The team chat in Telegram. What the team may do from it is filled in below, once the shop exists.
const botToken=process.env.TELEGRAM_BOT_TOKEN||'';
delete process.env.TELEGRAM_BOT_TOKEN;
const teamActions={};
const notifier=open?createNotifier({DB,token:botToken,chat:process.env.TELEGRAM_CHAT_ID||'',base:process.env.TELEGRAM_API_URL||'https://api.telegram.org',
 site:origin.origin,zone:process.env.MURR_TIMEZONE||'Europe/Moscow',hour:/^([01]?\d|2[0-3])$/.test(process.env.TELEGRAM_DIGEST_HOUR||'')?Number(process.env.TELEGRAM_DIGEST_HOUR):22,actions:teamActions,
 log:line=>console.log('[telegram] '+line)}):null;
const assistant=open?createAssistant({DB,key:helperKey,notifier,
 model:process.env.OPENROUTER_MODEL||'qwen/qwen3-235b-a22b-2507',base:process.env.OPENROUTER_URL||'https://openrouter.ai/api/v1',
 dailyLimit:Number(process.env.SUPPORT_AI_DAILY_LIMIT)||1000,log:line=>console.log('[assistant] '+line)}):null;
// Notifications to buyers: the browser's push service and the bot's private chats.
const reachActions={};
const receipts=open?createReceipts({DB,notifier}):null;
const reach=open?createReach({DB,site:origin.origin,local,notifier,actions:reachActions,log:line=>console.log('[reach] '+line)}):null;
const shop=open?createShop({DB,secure:!local,fixed:process.env.MURR_FX_FIXED||'',log:line=>console.log('[security] '+line),assistant,notifier,reach}):null;
// How the storefront is used. The owner's own visits are not counted.
const visits=open?createVisits({DB,recordings:id=>replays.recordings(id),site:origin.host,zone:process.env.MURR_TIMEZONE||'Europe/Moscow',log:line=>console.error('[visits] '+line)}):null;
const getUrls=async()=>[...(await guideMap('https://murr.ac',DB)).matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
const monitor=search&&visits?createIndexMonitor({DB,getToken:search.getToken,getUrls}):null;
const ranks=search&&visits?createRanks({DB,sealRankKey:search.sealRankKey,openRankKey:search.openRankKey}):null;
const digest=search&&visits?createSeoDigest({DB,notifier,visits,monitor,site:origin.origin,approved:production}):null;
const publisher=createPublisher({DB,getUrls,enabled:production&&open});
if(production&&open)await publisher.init().catch(()=>console.error('[seo] Не удалось включить аудит страниц.'));
const seoTools=search&&visits?createSeoTools({DB,monitor,search,ranks,digest,publisher,zone:process.env.MURR_TIMEZONE||'Europe/Moscow'}):null;
const toolPages=new Map(toolPaths.map(name=>['/admin/seo/'+name,name]));
const refreshIndex=()=>{
 if(production&&monitor)monitor.tick().catch(()=>console.error('[seo] Не удалось проверить индексацию.'));
};
// Screen recordings of those visits. MURR_REPLAY_MB is the room they may take in the database, 0 turns recording off.
const room=/^\d{1,6}$/.test(process.env.MURR_REPLAY_MB||'')?Number(process.env.MURR_REPLAY_MB):300;
const replays=open?createReplays({DB,current:visits.current,limit:room*1048576,log:line=>console.error('[replay] '+line)}):null;
if(shop){
 await visits.start();await replays.start();await assistant.start();await shop.start();await reach.start();env.FX=shop.fx;env.REACH=reach.state;
 reachActions.write=async(user,text)=>(await shop.write(user,text))?.body.error||'';
 // The team chat acts with the owner's rights, through the same order rules as the admin page.
 const asOwner=async(path,body)=>{
  const headers=new Headers({'oai-authenticated-user-id':'murr-owner','oai-authenticated-user-email':account});
  if(body){headers.set('origin',origin.origin);headers.set('content-type','application/json')}
  const response=await worker.fetch(new Request(new URL(path,origin),{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined}),env);
  return {status:response.status,data:await response.json().catch(()=>({}))};
 };
 teamActions.rate=shop.rate;teamActions.edit=shop.edit;
 teamActions.orders=async()=>(await asOwner('/api/admin')).data.orders||[];
 teamActions.move=async(id,status)=>{
  const found=(await teamActions.orders()).find(item=>item.id===id);
  if(!found)return {ok:false,error:'Заявка не найдена.'};
  if(found.status===status)return {ok:true};
  const out=await asOwner('/api/admin/order',{id,status,note:found.note,message:found.message||(status==='issued'?'Заказ готов.':''),updated:found.updated});
  return out.status===200?{ok:true}:{ok:false,error:out.data.error||'Не удалось изменить статус.'};
 };
 Object.assign(teamActions,{talk:reach.talk,pressed:reach.pressed,gone:reach.gone,buyer:reach.buyer});
 env.onOrder=order=>{notifier.order(order);reach.placed(order)};
 env.onChange=reach.changed;
 await notifier.start();
 await digest?.start().catch(()=>console.error('[seo] Не удалось включить расписание отчёта.'));
 if(production&&seoTools){
  // Each job checks its own schedule and credentials before any external request.
  const tick=()=>{
   refreshIndex();
   ranks.tick().catch(()=>console.error('[seo] Не удалось проверить позиции.'));
  };
  // Let the public router switch to this version before the first live crawl.
  const checkPublicPages=()=>publisher.sync().catch(()=>console.error('[seo] Не удалось проверить страницы.'));
  setTimeout(checkPublicPages,45_000).unref();
  setInterval(checkPublicPages,15*60_000).unref();
  setImmediate(tick).unref();
  setInterval(tick,30*60_000).unref();
 }
}
// One visitor is the address Cloudflare reports, or else the last proxy hop. An IPv6 visitor is their whole /64,
// because a single host can use any address inside it.
function bucket(address){
 const ip=address.replace(/[^0-9a-fA-F:.]/g,'').toLowerCase();
 const mapped=/^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
 if(mapped)return mapped[1];
 if(!ip.includes(':'))return ip;
 const [head,tail]=ip.split('::'),left=head?head.split(':'):[],right=tail?tail.split(':'):[];
 const groups=tail===undefined?left:[...left,...Array(Math.max(0,8-left.length-right.length)).fill('0'),...right];
 return groups.slice(0,4).map(group=>group.replace(/^0+(?=.)/,'')).join(':')+'::/64';
}
const clientOf=req=>bucket(String(req.headers['cf-connecting-ip']||(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',').at(-1)).trim().slice(0,64));
// Counters per ten-minute window. spend() takes one unit and says whether the budget still had room.
const budgets=new Map();
function spend(key,limit,span=600000,cost=1){
 const now=Date.now();let budget=budgets.get(key);
 if(!budget||budget.until<=now){
  if(!budget&&budgets.size>=60000)return false;
  budget={count:0,until:now+span};budgets.set(key,budget);
 }
 if(budget.count>=limit)return false;
 budget.count+=cost;return true;
}
// Security events go to the container log. An address may add three lines per window, so a flood cannot fill it.
const note=(event,req,detail='')=>{
 const who=clientOf(req);
 if(spend('log:'+event+':'+who,3))console.log('[security] '+event+' ip='+who+(detail?' '+detail:''));
};
// Requests that add rows: an order, a chat message, an account.
const creating=new Set(['/api/orders','/api/support','/api/messages','/api/account/register']);
// A signed-in buyer has a budget of their own. Guests share one per address, and guest rows also have a site-wide cap,
// so a flood from many addresses cannot fill the database and cannot stop buyers with accounts.
function mayWrite(req,path,user){
 if(path==='/api/account/logout')return true;
 const adds=creating.has(path);
 if(user)return spend('buyer:'+user.id,120)&&(!adds||spend('buyer-new:'+user.id,30));
 const who=clientOf(req);
 return spend('guest:'+who,120)&&(!adds||(spend('guest-new:'+who,30)&&spend('guest-new:*',600)));
}
const send=(res,code,body='',type='text/plain; charset=utf-8',extra={})=>{
 res.writeHead(code,{'Content-Type':type,...extra});res.end(body)
};
const redirect=(res,url,ck)=>send(res,303,'','text/plain',{Location:url,...(ck?{'Set-Cookie':ck}:{})});
const page=(res,path,error='',code=200)=>send(res,code,loginTemplate.replace('%%NEXT%%',path).replace('%%ERROR%%',error),'text/html; charset=utf-8');
const sweep=()=>{const t=Date.now();for(const [k,v] of sessions)if(v<=t)sessions.delete(k);for(const [k,v] of failures)if(v.until<=t)failures.delete(k);for(const [k,v] of budgets)if(v.until<=t)budgets.delete(k)};
setInterval(sweep,60_000).unref();
// Owner password checks run two at a time. A few more wait their turn instead of being refused.
let signing=0;
const waiting=[];
async function turn(){
 if(signing<2){signing++;return true}
 if(waiting.length>=8)return false;
 await new Promise(resolve=>waiting.push(resolve));return true;
}
const done=()=>{const next=waiting.shift();if(next)next();else signing--};
const strangers=new Set();
// A body has fifteen seconds to arrive. Only file uploads get longer.
async function getBytes(req,limit,wait=15000){
 const chunks=[];let size=0;
 const timer=setTimeout(()=>req.destroy(),wait);
 try{
  for await(const b of req){size+=b.length;if(size>limit)throw Error('limit');chunks.push(b)}
  return Buffer.concat(chunks)
 }finally{clearTimeout(timer)}
}
// A stored file is always saved, never opened as a page of this site.
const attach=(res,{name,bytes})=>send(res,200,bytes,name.toLowerCase().endsWith('.pdf')?'application/pdf':'application/octet-stream',
 {'Content-Length':bytes.length,'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase())});
async function handle(req,res){
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('Referrer-Policy','same-origin');
 res.setHeader('X-Frame-Options','DENY');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
 // A platform health probe reaches the container by its internal address, so it is answered before the host check.
 if((req.method==='GET'||req.method==='HEAD')&&req.url==='/healthz')return send(res,200,'murr-ok');
 if(req.headers.host!==origin.host){
   const host=String(req.headers.host||'').slice(0,120);
   if(strangers.size<8&&!strangers.has(host)){
     strangers.add(host);
     console.error('Отклонён запрос на адрес '+JSON.stringify(host)+'. Сайт отвечает только на '+origin.origin+' (переменная PUBLIC_ORIGIN).');
   }
   return send(res,400,'Адрес сайта не совпадает с PUBLIC_ORIGIN.');
 }
 if(!req.url.startsWith('/')||req.url.startsWith('//'))return send(res,400);
 if(!local){
  res.setHeader('Strict-Transport-Security','max-age=31536000');
  // Cloudflare reports how the visitor arrived. Plain HTTP is sent to HTTPS before anything else is served.
  if(/"scheme"\s*:\s*"http"/.test(String(req.headers['cf-visitor']||'')))return send(res,308,'','text/plain; charset=utf-8',{Location:origin.origin+req.url});
 }
 const url=new URL(req.url,origin),path=url.pathname,method=req.method;
 if(url.origin!==origin.origin)return send(res,400);
 const read=method==='GET'||method==='HEAD';
 if(!read&&method!=='POST'&&method!=='PUT')return send(res,405);
 if(!read&&(req.headers.origin!==origin.origin||(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')))return send(res,403);
 if(read&&path==='/healthz')return send(res,200,'murr-ok');
 if(!open||path==='/login'||path==='/logout'||path==='/admin'||path.startsWith('/admin/')||path.startsWith('/api/'))
   res.setHeader('X-Robots-Tag','noindex, nofollow');
 // The edge may prepend its own rules. Do not override them with a blanket Allow.
 if(open&&read&&path.endsWith('.txt')){
  const key=publisher.keyFor(path);
  if(key)return send(res,200,method==='HEAD'?'':key,'text/plain; charset=utf-8',{'X-Robots-Tag':'noindex'});
 }
 if(open&&read&&['/vibe','/vibe.js','/vibe-cover.png'].includes(path)){
   res.setHeader('X-Robots-Tag','noindex, nofollow');
   res.setHeader('Referrer-Policy','no-referrer');
   if(path==='/vibe-cover.png')return send(res,200,method==='HEAD'?'':readFileSync(new URL('./vibe-cover.png',import.meta.url)),'image/png',{'Cache-Control':'public, max-age=3600'});
   if(path==='/vibe.js')return send(res,200,method==='HEAD'?'':vibeScript,'text/javascript; charset=utf-8');
   return send(res,200,method==='HEAD'?'':vibePage(),'text/html; charset=utf-8');
 }
 if(read&&path==='/robots.txt'){
   const rules=open?'Sitemap: '+origin.origin+'/sitemap.xml\n':'User-agent: *\nDisallow: /\n';
   return send(res,200,method==='HEAD'?'':rules);
 }
 if(open&&read){
   if(visuals.has(path))return send(res,200,method==='HEAD'?'':visuals.get(path),path.endsWith('.webp')?'image/webp':'image/png',{'Cache-Control':'public, max-age=86400'});
   const asset=metrika.asset(path);
   if(asset)return send(res,200,method==='HEAD'?'':asset.body,asset.type,asset.headers);
 }
 if(open&&read&&path==='/examples/duplicates.csv')return send(res,200,method==='HEAD'?'':duplicatesCsv,'text/csv; charset=utf-8',
  {'Content-Disposition':'attachment; filename="duplicates.csv"','X-Robots-Tag':'noindex'});
 if(open&&read&&(path==='/campaign-math.js'||path==='/copy-example.js'))return send(res,200,method==='HEAD'?'':path==='/campaign-math.js'?adDemoScript:copyScript,'text/javascript; charset=utf-8');
 if(open&&read&&path==='/books-demo.js')return send(res,200,method==='HEAD'?'':booksDemoScript,'text/javascript; charset=utf-8');
 if(open&&read&&path==='/reading.js')return send(res,200,method==='HEAD'?'':readingScript,'text/javascript; charset=utf-8');
 if(read&&(claudeRoutes.has(path.replace(/\/+$/,''))||storeRoutes.has(path.replace(/\/+$/,''))||path==='/sitemap.xml'||path==='/en/guides'||path.startsWith('/en/guides/')||path.startsWith('/en/materials/')||path==='/guides'||path==='/team-cost.js'||path.startsWith('/guides/')||path.startsWith('/materials/'))){
   if(!open)return send(res,404,'Не найдено');
   if(path==='/team-cost.js')return send(res,200,method==='HEAD'?'':costScript,'text/javascript; charset=utf-8');
   if(path==='/sitemap.xml')return send(res,200,method==='HEAD'?'':await guideMap(origin.origin,DB),'application/xml; charset=utf-8');
   if(path==='/guides/feed.xml'||path==='/en/guides/feed.xml'){
    return send(res,200,method==='HEAD'?'':guideFeed(origin.origin,path.startsWith('/en/')),'application/rss+xml; charset=utf-8');
   }
   const canonical=path.replace(/\/+$/,'');
   const renderer=claudeRoutes.has(canonical)?claudePage:storeRoutes.has(canonical)?storePage:guidePage;
   const html=await renderer(canonical,origin.origin,DB);
   if(html===null){
    if(method==='GET')publisher.missing(canonical);
    const en=path.startsWith('/en/'),title=en?'Page not found':'Страница не найдена';
    const page404=`<!doctype html><html lang="${en?'en':'ru'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} · Murr</title><link rel="icon" href="/icon.svg"><link rel="stylesheet" href="/style.css"></head>
<body><main class="wrap" style="padding-block:12vh"><a href="/" class="brand"><img src="/icon.svg" width="38" alt="">Murr</a><p style="margin-top:5em">404</p><h1>${title}</h1>
<p style="margin:1em 0 2em">${en?'This link may be out of date. Browse the current Claude exercises.':'Возможно, ссылка устарела. Все актуальные примеры и упражнения по Claude собраны в гайдах.'}</p>
<a class="btn dark" href="${en?'/en':''}/guides">${en?'Browse guides':'Открыть гайды'} →</a></main></body></html>`;
    return send(res,404,method==='HEAD'?'':page404,'text/html; charset=utf-8',{'X-Robots-Tag':'noindex'});
   }
   if(path!==canonical)return send(res,308,'','text/plain; charset=utf-8',{Location:canonical+url.search});
   // The page runs independently of the storefront. Reuse its visitor cookie.
   if(method==='GET'&&!/^[a-f0-9]{64}$/.test(readCookie(req,guestName))&&!((sessions.get(sessionKey(req))||0)>Date.now()))
     res.setHeader('Set-Cookie',guestCookie(randomBytes(32).toString('hex')));
   const owner=(sessions.get(sessionKey(req))||0)>Date.now();
   return send(res,200,method==='HEAD'?'':owner?html:metrika.decorate(html,res),'text/html; charset=utf-8');
 }
 if(read&&path==='/favicon.ico')return send(res,200,method==='HEAD'?'':favicon,'image/x-icon',{'Cache-Control':'public, max-age=86400'});
 if(read&&path==='/icon.svg')return send(res,200,icon,'image/svg+xml',{'Cache-Control':'public, max-age=3600'});
 if(read&&drawn[path])return send(res,200,drawn[path],'image/png',{'Cache-Control':'public, max-age=86400'});
 // A cross-site OAuth redirect does not carry the Strict session cookie. The
 // static bridge consumes the code on a session-authenticated, same-origin POST.
 if(read&&(path==='/admin/seo/google/callback'||path==='/admin/seo/google/return.js')){
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  if(path.endsWith('.js'))return send(res,200,method==='HEAD'?'':returnScript,'text/javascript; charset=utf-8');
  return send(res,200,method==='HEAD'?'':'<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Murr · Google</title><p id="status">Подключаем Search Console…</p><a href="/admin/seo/positions">Вернуться в отчёт Murr</a><script src="/admin/seo/google/return.js"></script></html>','text/html; charset=utf-8');
 }
 const key=sessionKey(req),auth=(sessions.get(key)||0)>Date.now();
 // Product pictures: public with the storefront, otherwise for the owner only. A name never changes its content.
 if(read&&path.startsWith('/img/')){
  if(!open&&!auth)return send(res,401);
  const found=await catalog.picture(path.slice(5),()=>auth||spend('read:'+clientOf(req),900));
  if(!found)return send(res,404,'Не найдено');
  return send(res,200,found.bytes,found.type,{'Cache-Control':(open?'public':'private')+', max-age=31536000, immutable'});
 }
 if(path==='/logout'&&method==='POST'){
   sessions.delete(key);res.setHeader('Clear-Site-Data','"storage"');
   return redirect(res,'/login',cookie('',0))
 }
 const requested=url.searchParams.get('next');
 // Login accepts a numeric support reference, never a user-provided redirect URL.
 const reference=open&&requested?.startsWith('message-')?messageNumber(requested.slice(8)):null;
 const next=reference?'message-'+reference:['shop','seo','positions','google','yandex','import',...toolPaths].includes(requested)?requested:'admin';
 const destination=reference?'/admin?message='+reference+'#support':
   toolPaths.includes(next)||next==='import'?'/admin/seo/'+next:['google','yandex'].includes(next)?'/admin/seo/positions?source='+next:{shop:'/',seo:'/admin/seo',positions:'/admin/seo/positions',admin:'/admin'}[next];
 if(path==='/login'){
   if(read)return auth?redirect(res,destination):page(res,next);
   if(method!=='POST'||req.headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded')return send(res,415);
   const fields=new URLSearchParams((await getBytes(req,2048)).toString('utf8'));
   const password=fields.get('password')||'';
   const client=clientOf(req);
   sweep();
   // An empty or oversized password costs nothing to send, so it is refused without touching the counters.
   if(!password||Buffer.byteLength(password)>256)return page(res,next,'Пароль не подошёл. Попробуйте ещё раз.',401);
   // Eight wrong passwords close the form for five minutes, for that address only.
   const record=failures.get(client)||{count:0,until:Date.now()+5*60000};
   if(record.count>=8){note('owner-login-blocked',req);return page(res,next,'Слишком много попыток. Попробуйте позже.',429)}
   if(!failures.has(client)&&failures.size>=4096)failures.delete(failures.keys().next().value);
   record.count++;failures.set(client,record);
   if(!await turn())return page(res,next,'Сервис занят. Повторите через несколько секунд.',503);
   try{
    if(!timingSafeEqual(await derive(password,owner.salt),Buffer.from(owner.hash,'hex'))){
     note('owner-login-failed',req);return page(res,next,'Пароль не подошёл. Попробуйте ещё раз.',401)
    }
    sessions.delete(key);failures.delete(client);
    if(sessions.size>=12)sessions.delete(sessions.keys().next().value);
    const token=randomBytes(32).toString('hex');sessions.set(sha(token),Date.now()+maxAge*1000);
    note('owner-login',req);
    return redirect(res,destination,cookie(token,maxAge))
   }finally{done()}
 }
 const json='application/json; charset=utf-8',cookies=[];
 const limited=()=>send(res,429,JSON.stringify({error:'Слишком много запросов. Попробуйте позже.'}),json);
 // No identity until one is proven below. A request that reaches the end without one is refused.
 let uid='',email='',login='',user=null,guest='',seat='';
 if(auth){uid='murr-owner';email=account}
 else{
  if(read&&toolPages.has(path))return redirect(res,'/login?next='+toolPages.get(path));
  if(read&&path==='/admin/seo/import')return redirect(res,'/login?next=import');
  if(read&&path==='/admin/seo/positions'){
   const source=url.searchParams.get('source');
   return redirect(res,'/login?next='+(['google','yandex'].includes(source)?source:'positions'));
  }
  if(read&&path==='/admin/seo')return redirect(res,'/login?next=seo');
  if(read&&['/admin','/admin/'].includes(path)){
   const seq=open&&url.searchParams.getAll('message').length===1&&messageNumber(url.searchParams.get('message'));
   return redirect(res,'/login?next='+(seq?'message-'+seq:'admin'));
  }
  if(read&&path==='/'&&!open)return redirect(res,'/login?next=shop');
  if(!open||path.startsWith('/admin')||path.startsWith('/api/admin'))return send(res,401,JSON.stringify({error:'Войдите в Murr ещё раз.'}),json);
  const api=path.startsWith('/api/');
  if(read&&api&&!spend('read:'+clientOf(req),900))return limited();
  // Pages and scripts are the same for everyone, so only API calls look the session up in the database.
  user=api?await shop.identify(req):null;
  if(!read&&path!=='/api/visit'&&path!=='/api/replay'&&!mayWrite(req,path,user)){note('write-limit',req,path);return limited()}
  let token=readCookie(req,guestName);
  const known=/^[a-f0-9]{64}$/.test(token);
  if(known)guest='guest-'+sha(token).slice(0,32);
  seat=guest||(user?user.uid:'');
  if(user){uid=user.uid;login=user.login;email='buyer@murr.invalid'}
  else{
   if(!known){token=randomBytes(32).toString('hex');cookies.push(guestCookie(token));guest='guest-'+sha(token).slice(0,32)}
   uid=guest;email='guest@murr.invalid';
  }
 }
 if(!uid)return send(res,401,JSON.stringify({error:'Войдите в Murr ещё раз.'}),json);
 if(!read&&!path.startsWith('/api/'))return send(res,405);
 // Bought files, for the buyer whose order holds them. They are always saved, never opened as a page of this site.
 if(read&&path.startsWith('/api/file/')){
  if(!auth&&!spend('file:'+uid,60))return limited();
  const found=await catalog.download(path.slice(10),uid,auth);
  if(!found)return send(res,404,'Файл не найден. Войдите в аккаунт, с которого он куплен.');
  return attach(res,found);
 }
 // Payment receipts: the buyer's own, or any buyer's for the owner.
 if(receipts&&/^\/api\/(receipts(\/[a-f0-9]{32})?|admin\/receipts(\/delete)?)$/.test(path)){
  const reply=out=>send(res,out.status,JSON.stringify(out.body),json),manage=path.startsWith('/api/admin/'),type=(req.headers['content-type']||'').split(';')[0].trim().toLowerCase();
  if(path.startsWith('/api/receipts/')){
   if(!read)return send(res,405);
   if(!auth&&!spend('file:'+uid,60))return limited();
   const found=await receipts.download(path.slice(14),user?.id||'',auth);
   return found?attach(res,found):send(res,404,'Чек не найден. Войдите в аккаунт, в который он загружен.');
  }
  if(path.endsWith('/delete')){
   if(read)return send(res,405);
   if(type!=='application/json')return send(res,415);
   let told;try{told=JSON.parse((await getBytes(req,1024)).toString('utf8'))}catch{return send(res,400)}
   return reply(await receipts.remove(told?.id));
  }
  const target=manage?await receipts.buyer(url.searchParams.get('login')):user;
  if(!target)return reply(manage?{status:404,body:{error:'Покупатель не найден.'}}:{status:403,body:{error:'Войдите в аккаунт, чтобы загрузить чек.'}});
  if(read)return reply(await receipts.list(target.id,manage));
  if(type!=='application/pdf')return reply({status:415,body:{error:'Загрузите чек в формате PDF.'}});
  if(Number(req.headers['content-length'])>receiptLimit)return reply({status:413,body:{error:'Чек должен быть не больше 5 МБ.'}});
  // Counted before the file is read, so refused uploads cost nothing.
  if(!manage&&!(spend('receipt:'+user.id,20,86400000)&&spend('receipt:*',300,86400000)))return reply({status:429,body:{error:'Сегодня загружено слишком много чеков. Попробуйте завтра или напишите в поддержку.'}});
  return reply(await receipts.add(target,manage?'shop':'user',url.searchParams.get('name'),await getBytes(req,receiptLimit,120000)));
 }
 // One browser is one visitor. Without its cookie a visit cannot be told from the next one, so it is not counted.
 if(path==='/api/visit'){
  if(read)return send(res,405);
  if((req.headers['content-type']||'').split(';')[0].trim().toLowerCase()!=='application/json')return send(res,415);
  let told;try{told=JSON.parse((await getBytes(req,4096)).toString('utf8'))}catch(err){if(err.message==='limit')throw err;return send(res,400)}
  const who=clientOf(req);let out={again:false};
  if(visits&&!auth&&seat&&spend('visit:'+who,1200))out=await visits.report({key:seat,user:user?.id||'',ua:String(req.headers['user-agent']||'').slice(0,400),
   country:String(req.headers['cf-ipcountry']||'').toUpperCase(),city:Buffer.from(String(req.headers['cf-ipcity']||''),'latin1').toString('utf8'),
   may:()=>spend('visit-new:'+who,60)&&spend('visit-new:*',20000,86400000)},told);
  return send(res,200,JSON.stringify(out),json);
 }
 if(path==='/admin/seo/yandex/start'){
  if(!auth||!read||origin.origin!=='https://murr.ac')return send(res,403);
  res.setHeader('Referrer-Policy','no-referrer');
  // Public app ID, never a client secret. Yandex displays its token on its own domain.
  return redirect(res,'https://oauth.yandex.ru/authorize?response_type=token&client_id=336f0c4dc06442778836068bc3fb1587');
 }
 if(toolPages.has(path)||path==='/admin/seo/navigation.js'||path==='/admin/seo/tools.js'){
  if(!auth)return send(res,401);
  if(!read)return send(res,405);
  res.setHeader('Referrer-Policy','no-referrer');
  if(path.endsWith('.js')){
   const script=path==='/admin/seo/navigation.js'?navScript:toolsScript;
   return send(res,200,method==='HEAD'?'':script,'text/javascript; charset=utf-8');
  }
  if(!seoTools)return send(res,404,'Инструменты SEO недоступны на этом сайте.');
  const html=method==='HEAD'?'':frame(await seoTools.page(toolPages.get(path),url.searchParams));
  return send(res,200,html,'text/html; charset=utf-8');
 }
 const toolsApi=path.startsWith('/api/admin/seo-tools/');
 if(toolsApi||path==='/api/admin/search'||path.startsWith('/api/admin/search/')){
  const result=(status,payload)=>send(res,status,method==='HEAD'?'':JSON.stringify(payload),json);
  if(!auth)return result(401,{error:'Нужен вход в Murr.'});
  if(!search||toolsApi&&!seoTools)return result(403,{error:'Подключение доступно на https://murr.ac/.'});
  const tool=toolsApi?path.slice('/api/admin/seo-tools/'.length):'';
  if(toolsApi&&!toolPaths.includes(tool))return result(404,{error:'Неизвестный инструмент.'});
  try{
   if(read&&toolsApi&&tool==='index'){
    const {providers}=await monitor.read();
    return result(200,{providers:providers.map(p=>({id:p.id,lastSync:p.lastSync,failed:!!p.error}))});
   }
   if(read&&path==='/api/admin/search'){
    const report=await search.read(Number(url.searchParams.get('days')||14));
    // A search console cannot identify buyers. Keep first-party sales
    // separate and match the report dates, including its end yesterday.
    const until=new Date(Date.parse(report.end)+86400000).toISOString().slice(0,10);
    const sales=visits?await visits.salesFor(report.start,until).catch(()=>null):null;
    return result(200,{...report,yandexAuth:!local,sales});
   }
   if(method!=='POST')return result(405,{error:'Недопустимый метод.'});
   if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return result(415,{error:'Требуется JSON.'});
   if(!spend('search:'+key,15))return limited();
   let data;
   try{data=JSON.parse((await getBytes(req,toolsApi?32768:98304)).toString('utf8'))}catch{return result(400,{error:'Проверьте размер и формат данных.'})}
   if(!data||typeof data!=='object'||Array.isArray(data))return result(400,{error:'Пустой запрос.'});
   if(toolsApi)return result(200,await seoTools.action(tool,data));
   const {provider,value}=data;
   switch(path){
    case '/api/admin/search/authorize':
     if(data.reconnect===true)return result(200,await search.reauthorize(flow,key));
     try{return result(200,flow.begin(value,key))}
     catch{return result(400,{error:'Проверьте JSON веб-клиента Google и адрес возврата для Murr.'})}
    case '/api/admin/search/finish':{
     let account;
     try{account=await flow.finish(data,key)}
     catch{return result(400,{error:'Не удалось подтвердить доступ Google. Повторите вход с правом чтения Search Console.'})}
     await search.connect('google',account);refreshIndex();
     break;
    }
    case '/api/admin/search/connect':
     if(typeof value!=='string')return result(400,{error:'Нужен ключ подключения.'});
     await search.connect(provider,value.trim());refreshIndex();break;
    case '/api/admin/search/disconnect':
     await search.disconnect(provider);
     await DB.batch([DB.prepare('DELETE FROM murr_index_cache WHERE provider=?').bind(provider)]);
     break;
    case '/api/admin/search/sync':await search.sync(provider);break;
    default:return result(404,{error:'Неизвестный запрос.'});
   }
   return result(200,{ok:true});
  }catch(e){
   if(toolsApi){
    const errors={
     INVALID:[400,'Проверьте введённые данные.'],
     RATE:[429,'Проверка уже идёт или пока недоступна. Повторите позже.'],
     AUTH:[403,'Проверьте подключение и права доступа к сервису.'],
     BUDGET:[429,'Лимита проверок недостаточно. Проверьте бюджет и число запросов.']
    };
    const custom=typeof e?.publicError==='string'&&e.publicError;
    const [status,message]=Object.hasOwn(errors,e?.code)?errors[e.code]:[custom?400:503,'Инструмент SEO временно недоступен. Повторите позже.'];
    return result(status,{error:custom||message});
   }
   return e.publicError?result(e.status,{error:e.message}):result(503,{error:'Сбой при обновлении поисковой статистики. Попробуйте позже.'});
  }
 }
 if(['/admin/seo/positions','/admin/seo/positions.js','/admin/seo/import','/admin/seo/import.js'].includes(path)){
  if(!auth)return send(res,401);
  if(!read)return send(res,405);
  const script=path.endsWith('.js'),legacy=path.startsWith('/admin/seo/import');
  res.setHeader('Referrer-Policy','no-referrer');
  if(!script)res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  const payload=script?(legacy?positionsScript:liveScript):frame(legacy?positionsPage():livePage());
  return send(res,200,method==='HEAD'?'':payload,script?'text/javascript; charset=utf-8':'text/html; charset=utf-8');
 }
 if(path==='/admin/seo'||path==='/api/admin/seo'){
  if(!auth)return send(res,401);
  if(!read)return send(res,405);
  if(!visits)return send(res,404,'Отчёт доступен только на открытой витрине.');
  const html=path==='/admin/seo',type=html?'text/html; charset=utf-8':json;
  if(method==='HEAD')return send(res,200,'',type);
  const report=await visits.seo(url.searchParams);
  return send(res,200,html?frame(seoDashboard(report)):JSON.stringify(report),type);
 }
 // Pieces of a screen recording. They belong to the visit this browser is in.
 if(path==='/api/replay'){
  if(read)return send(res,405);
  if((req.headers['content-type']||'').split(';')[0].trim().toLowerCase()!=='application/json')return send(res,415);
  const who=clientOf(req);
  if(!replays||auth||!seat)return send(res,200,'{"stop":true}',json);
  if(!spend('replay:'+who,900)||!spend('replay-size:'+who,24*1048576,600000,Number(req.headers['content-length'])||1048576))return send(res,429,'{}',json);
  const bytes=await getBytes(req,1048576);
  let told;try{told=JSON.parse(bytes.toString('utf8'))}catch{return send(res,400)}
  const out=await replays.accept({key:seat,may:()=>spend('replay-new:'+who,60)},told);
  return out?send(res,200,JSON.stringify(out),json):send(res,400);
 }
 if(path==='/api/admin/replay'){
  if(!read)return send(res,405);
  const out=replays?await replays.view(url.searchParams):{status:404,body:{error:'Записи ведутся только на открытой витрине.'}};
  const text=JSON.stringify(out.body);
  if(!/\bgzip\b/.test(String(req.headers['accept-encoding']||'')))return send(res,out.status,text,json);
  return send(res,out.status,await promisify(gzip)(text),json,{'Content-Encoding':'gzip'});
 }
 if(path==='/api/admin/visits'){
  if(!read)return send(res,405);
  if(!visits)return send(res,404,JSON.stringify({error:'Посещения считаются только на открытой витрине.'}),json);
  const out=await visits.view(url.searchParams);return send(res,out.status,JSON.stringify(out.body),json);
 }
 const filing=auth&&path==='/api/admin/file';
 const body=read?undefined:await getBytes(req,filing?fileLimit:auth&&path==='/api/admin/image'?pictureLimit:auth&&path==='/api/admin/product'?32768:16384,filing?120000:15000);
 if(path==='/api/vibe'&&handleTicket){
   const out=await handleTicket({user,method,body,type:req.headers['content-type']});
   return send(res,out.status,JSON.stringify(out.body),json);
 }
 if(catalog.owns(path)){
  const productChange=auth&&method==='POST'&&path==='/api/admin/product';
  if(productChange)await ensureGuideLinks(DB);
  const out=await catalog.handle({path,method,owner:auth,type:req.headers['content-type'],bytes:body,name:url.searchParams.get('name')});
  if(productChange&&out.status===200)await ensureGuideLinks(DB);
  return send(res,out.status,JSON.stringify(out.body),json);
 }
 if(shop?.owns(path)){
  const out=await shop.handle({req,url,path,method,read,body,owner:auth,user,uid,guest,ip:clientOf(req)});
  const all=[...cookies,...out.cookies];
  const act={'/api/account/register':'signup','/api/account/login':'signin','/api/support':'message','/api/messages':'message'}[path];
  if(act&&!read&&!auth&&out.status===200&&!out.body.duplicate){
   const marked=visits.mark(seat,act,{user:user?.id||'',login:out.body.login||''});
   // The first order may follow at once, and its announcement names the client's source.
   if(act==='signup')await marked;
   // Only a new, saved request in the buyer's support thread counts. Never record the receipt or contacts.
   if(path==='/api/support'&&user?.id&&out.body.paymentRequest){
    await marked;
    await visits.mark(seat,'payrequest',{user:user.id});
   }
  }
  return send(res,out.status,JSON.stringify(out.body),json,all.length?{'Set-Cookie':all}:{});
 }
 // Only a valid owner session, a buyer session or a guest cookie issued here can generate the worker identity. No user headers are forwarded.
 const headers=new Headers({'oai-authenticated-user-id':uid,'oai-authenticated-user-email':email});
 if(login)headers.set('x-murr-login',login);
 if(shop)headers.set('x-murr-currency',shop.currencyFor(req.headers['cf-ipcountry']));
 for(const name of ['origin','content-type','sec-fetch-site'])if(req.headers[name])headers.set(name,req.headers[name]);
 const response=await worker.fetch(new Request(url,{method,headers,body}),env);
 if(auth&&path==='/api/admin/delete'&&response.status===200){let count=0;try{count=JSON.parse(body.toString('utf8')).ids.length}catch{}note('owner-deleted-orders',req,'requested='+count)}
 const type=response.headers.get('content-type')||'text/plain; charset=utf-8',answer=Buffer.from(await response.arrayBuffer());
 if(visits&&!auth&&path==='/api/orders'&&response.ok)visits.mark(seat,'order',{user:user?.id||'',detail:JSON.parse(answer.toString('utf8')).orders?.[0]?.id||''});
 const rendered=open&&!auth&&method==='GET'&&path==='/'&&response.ok?metrika.decorate(answer.toString('utf8'),res):answer;
 send(res,response.status,rendered,type,cookies.length?{'Set-Cookie':cookies}:{});
}
const server=createServer({requestTimeout:130000,headersTimeout:12000},(req,res)=>handle(req,res).catch(e=>{
 if(req.url.startsWith('/admin/seo')||req.url.startsWith('/api/admin/seo')||req.url.startsWith('/api/admin/search'))console.error('[search] Ошибка обработки запроса.');
 else if(e.message!=='limit')console.error('[error] '+req.method+' '+JSON.stringify(String(req.url).slice(0,120))+' '+e.message);
 if(!res.headersSent)send(res,e.message==='limit'?413:500,'Ошибка запроса.');else res.end();
}));
search?.start();
server.listen(Number(process.env.PORT||3000),local?'127.0.0.1':'0.0.0.0',()=>console.log('Murr ready'));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(async()=>{try{await closeStore()}finally{process.exit(0)}}));
