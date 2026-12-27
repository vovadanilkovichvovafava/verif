// Visits to the storefront, for the owner's «Посещения» page: sessions, where they came from, the device and the steps taken.
// One session is one browser without a pause longer than thirty minutes. The IP address and typed text are never stored.
// Screen recordings of the same sessions are in replay.mjs.
import {randomBytes} from 'node:crypto';
import {knownLanding} from './guides.mjs';
import {FILMED} from './replay.mjs';
import {offers} from './offers.mjs';
const offerName=id=>offers.find(p=>p.id===id)?.name||'';

const DAY=86400000,GAP=30*60000,STEP=45000,KEEP=180,LIMIT=300,PAGE=25,LIVE=75000;
// What the site's own script may report. Orders, accounts and messages are recorded by the server when they really happen.
const REPORTED=new Set(['open','ping','product','cart','checkout','compare','auth','support','payform']);
const GROUPS=['source','campaign','country','device','os','browser'];
const LINK_PAGE=8;
const STEPS=['product','cart','checkout','auth','signup','order','signin','compare','support','message','payform','payrequest'];
// Independent steps are not a funnel: a returning customer can skip sign-in,
// and quotes need no cart. For each pair, count only visits where at least
// one completion follows an opening, even if a form was reopened or retried.
const transitions={product:['cart'],cart:['checkout'],auth:['signup','signin'],payform:['payrequest'],checkout:['order']};
const firstSteps=STEPS.map(kind=>`MIN(CASE WHEN e.kind='${kind}' THEN e.seq END) AS first_${kind}`);
const lastSteps=Object.entries(transitions).map(([kind,ends])=>
  `MAX(CASE WHEN e.kind IN ('${ends.join("','")}') THEN e.seq END) AS last_${kind}`);
const stepTotals=STEPS.map(kind=>`COUNT(first_${kind}) AS n_${kind}`);
const transitionTotals=Object.keys(transitions).map(kind=>
  `COUNT(CASE WHEN last_${kind}>first_${kind} THEN 1 END) AS done_${kind}`);
const funnelQuery=`SELECT ${[...stepTotals,...transitionTotals].join(',')} FROM (
  SELECT ${[...firstSteps,...lastSteps].join(',')} FROM murr_visit_events e
  JOIN murr_visits v ON v.id=e.visit WHERE v.day>=?`;
const NONE='Прямой заход';
// Answers to «Откуда вы о нас узнали?» in the registration form: what the buyer reads and the source it stands for.
export const HEARD={instagram:['Instagram','Instagram'],threads:['Threads','Threads'],telegram:['Telegram','Telegram'],tiktok:['TikTok','TikTok'],youtube:['YouTube','YouTube'],vk:['ВКонтакте','ВКонтакте'],
  google:['Поиск Google','Google, поиск'],yandex:['Поиск Яндекса','Яндекс, поиск'],friend:['Посоветовали знакомые','Рекомендация'],other:['Другое','Другое']};
// What the site has seen wins. The client's own answer is used where the site knows nothing or saw a direct visit.
const ORIGIN="CASE WHEN u.source IN ('','"+NONE+"') AND u.heard NOT IN ('','Другое') THEN u.heard ELSE u.source END";

const clean=(value,limit)=>typeof value==='string'?value.normalize('NFC').replace(/[\u0000-\u001f\u007f<>]/g,'').trim().slice(0,limit):'';
const machine=ua=>!ua||/(?<!cu)bot|crawl|spider|slurp|preview|headless|lighthouse|pingdom|uptime|python|curl|wget|axios|okhttp|facebookexternalhit/i.test(ua);

export function deviceOf(ua,{touch=0,model=''}={}){
  const tablet=/iPad/.test(ua)||(/Macintosh/.test(ua)&&touch>1),android=/Android/.test(ua);
  const os=/Windows/.test(ua)?'Windows':/iPhone|iPod/.test(ua)?'iOS':tablet?'iPadOS':android?'Android':/CrOS/.test(ua)?'ChromeOS':/Mac OS X/.test(ua)?'macOS':/Linux/.test(ua)?'Linux':'Другая';
  const device=/SmartTV|SMART-TV|AppleTV|Android TV|\bTV\b/.test(ua)?'Телевизор':os==='iOS'||(android&&/Mobile/.test(ua))||/Windows Phone/.test(ua)?'Телефон':os==='iPadOS'||android?'Планшет':'Компьютер';
  const named=[[/Telegram/i,'Telegram'],[/Barcelona/,'Threads'],[/Instagram/,'Instagram'],[/FBAN|FBAV/,'Facebook'],[/musical_ly|BytedanceWebview|TikTok/i,'TikTok'],[/VKAndroidApp|VKClient|vkShare/i,'ВКонтакте'],
    [/YaBrowser|YaApp_|YaSearch/,'Яндекс Браузер'],[/OPR\/|Opera|OPT\//,'Opera'],[/Edg(e|A|iOS)?\//,'Edge'],[/SamsungBrowser/,'Samsung Internet'],[/MiuiBrowser/,'Mi Browser'],[/HuaweiBrowser/,'Huawei Browser'],
    [/Vivaldi/,'Vivaldi'],[/DuckDuckGo/,'DuckDuckGo'],[/; wv\)/,'Встроенный браузер'],[/FxiOS|Firefox/,'Firefox'],[/CriOS|Chrome\//,'Chrome'],[/Version\/[\d.]+.*Safari/,'Safari'],[/AppleWebKit/,'Встроенный браузер']];
  // Recent Android browsers replace the model with the letter K and tell the real one only to the page's script.
  const written=/Android [\d.]+; ([^;)]+?)(?: Build\/[^;)]*)?[;)]/.exec(ua)?.[1]||'';
  return {device,os,browser:named.find(([sign])=>sign.test(ua))?.[1]||'Другой',model:clean(model,60)||(/^(K|wv|U|Mobile|Tablet)$/.test(written)?'':clean(written,60))};
}

// Threads comes before Instagram: its Android application is called com.instagram.barcelona.
const brands=[[/^threads$|(^|\.)threads\.(net|com)$|^com\.instagram\.barcelona$/,'Threads'],[/^(tg|telegram)$|^t\.me$|(^|\.)telegram\.(org|me)$|^org\.telegram\./,'Telegram'],[/^(ig|instagram|ig_(web|embed)[a-z_]*)$|(^|\.)instagram\.com$|^com\.instagram\./,'Instagram'],[/^(fb|facebook)$|(^|\.)(facebook|fb)\.com$|^com\.facebook\./,'Facebook'],
  [/^(vk|vkontakte)$|(^|\.)vk\.(com|ru|cc)$|^com\.vkontakte\./,'ВКонтакте'],[/^(yt|youtube)$|(^|\.)youtube\.com$|^youtu\.be$/,'YouTube'],[/^(tt|tiktok)$|(^|\.)tiktok\.com$/,'TikTok'],
  [/^(x|twitter)$|^t\.co$|(^|\.)(twitter|x)\.com$/,'X (Twitter)'],[/^reddit$|(^|\.)reddit\.com$/,'Reddit'],[/^discord$|(^|\.)discord\.com$/,'Discord'],
  [/^whatsapp$|(^|\.)whatsapp\.com$|^wa\.me$/,'WhatsApp'],[/^dzen$|(^|\.)dzen\.ru$/,'Дзен'],[/^(yandex\.[a-z.]{2,6}|ya\.ru|ru\.yandex\.searchplugin)$/,'Яндекс, поиск'],[/^(ya|yandex)$|(^|\.)(yandex\.[a-z.]{2,6}|ya\.ru)$|^(com|ru)\.yandex\./,'Яндекс'],
  [/^(google\.[a-z.]{2,6}|com\.google\.android\.googlequicksearchbox)$/,'Google, поиск'],[/^mail\.google\.com$|^com\.google\.android\.gm$/,'Почта Gmail'],[/^google$|(^|\.)google\.[a-z.]{2,6}$|^com\.google\./,'Google'],
  [/^bing$|(^|\.)bing\.com$/,'Bing'],[/^duckduckgo$|(^|\.)duckduckgo\.com$/,'DuckDuckGo'],[/^mail\.?ru$|(^|\.)mail\.ru$/,'Mail.ru'],[/^chatgpt$|(^|\.)(chatgpt|openai)\.com$/,'ChatGPT'],[/^claude$|(^|\.)claude\.ai$/,'Claude'],[/(^|\.)perplexity\.ai$/,'Perplexity']];
const named=value=>brands.find(([sign])=>sign.test(value.toLowerCase()))?.[1]||value;
// Store only the public landing and short campaign labels. Never keep a URL,
// query string, click ID, email address or credential in an opening's detail.
function utmLabel(value,limit){
  if(typeof value!=='string')return '';
  const s=value.normalize('NFC').trim();
  return s.length<=limit&&/^[\p{L}\p{N}][\p{L}\p{N} _.-]*$/u.test(s)&&
    !/(?:^|[ ._-])(?:token|secret|password|api[_-]?key|bearer|private[_-]?key)(?:$|[ ._-])|^eyJ|[a-z0-9]{32,}/i.test(s)?s:'';
}
function openDetail(body){
  const landing=knownLanding(body.landing),source=utmLabel(body.source,60),campaign=utmLabel(body.campaign,80);
  if(!landing||body.tagged||(!source&&!campaign))return '';
  return JSON.stringify({source, campaign, landing});
}
function readOpening(detail){
  if(!detail)return null;
  try{
    const data=JSON.parse(detail);
    if(openDetail(data)!==detail)return null;
    return {...data,source:named(data.source)||'Без источника'};
  }catch{return null}
}
const ads={msclkid:'Bing, реклама',dclid:'Google, реклама',gad_source:'Google, реклама',gad_campaignid:'Google, реклама',gclid:'Google, реклама',gbraid:'Google, реклама',wbraid:'Google, реклама',yclid:'Яндекс Директ',ttclid:'TikTok, реклама'};
// These marks are added to ordinary links too, and stay in a link that is copied and passed on. They decide last.
const marks={ysclid:'Яндекс, поиск',srsltid:'Google, поиск',fbclid:'Instagram, Threads или Facebook'};
const apps=['Telegram','Instagram','Threads','Facebook','TikTok','ВКонтакте'];
// A label in the link wins, then an advertising click, the page the visitor came from and the application the site is open in.
export function sourceOf({source='',click='',referrer='',site='',browser=''}){
  let host='';
  try{const from=new URL(referrer);host=from.host.toLowerCase().replace(/^www\./,'').slice(0,100)}catch{}
  if(host===site.toLowerCase().replace(/^www\./,''))host='';
  const label=clean(source,60);
  return {referrer:clean(host,100),source:label?named(label):Object.hasOwn(ads,click)?ads[click]:host?named(host):apps.includes(browser)?browser:Object.hasOwn(marks,click)?marks[click]:NONE};
}

// Shared by the storefront and the independent reading pages. Send only the
// referring origin and the name of a click marker, never the ID or search query.
export function entrySignal(restart=false){
  const tags=new URLSearchParams();
  if(!restart)for(const [k,v] of new URLSearchParams(location.search))tags.append(k.toLowerCase(),v.trim());
  let referrer='';
  if(!restart)try{
    const url=new URL(document.referrer);
    if(['https:','http:','android-app:'].includes(url.protocol))referrer=url.protocol+'//'+url.host;
  }catch{}
  const click=['gclid','gbraid','wbraid','dclid','gad_source','gad_campaignid','msclkid','yclid','ttclid','fbclid','twclid','ysclid','srsltid'].find(k=>tags.has(k))||'';
  const tagged=['utm_source','utm_medium','utm_campaign'].some(k=>tags.getAll(k).length>1);
  return {kind:'open',landing:location.pathname,referrer,click,tagged,source:(tags.get('utm_source')||'').slice(0,60),
    medium:(tags.get('utm_medium')||'').slice(0,40),campaign:(tags.get('utm_campaign')||'').slice(0,80)};
}

// Standalone pages need just one open event. The shop already records further
// steps against the same HttpOnly guest cookie when the reader moves on.
export const readingScript='(()=>{'+entrySignal.toString()+`
  const send=()=>{
    const data={...entrySignal(),language:navigator.language,touch:navigator.maxTouchPoints};
    fetch('/api/visit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),keepalive:true,referrerPolicy:'origin'}).catch(()=>{});
  };
  if(document.prerendering)document.addEventListener('prerenderingchange',send,{once:true});else send();
})();`;

const engines=new Map();
for(const [engine,list] of [
  ['Google','google.com google.ru google.by google.kz google.com.ua google.am google.az google.ge google.kg google.uz google.md google.co.uk google.de google.fr google.pl google.lt google.lv google.ee google.it google.es google.ca google.com.br google.com.tr google.com.au google.co.in google.co.jp google.com.hk google.nl google.ch google.at google.fi google.se google.co.il google.ae google.co.id google.com.mx google.ro google.cz google.rs google.sk google.pt google.co.nz google.co.za'],
  ['Яндекс','ya.ru yandex.ru yandex.by yandex.com yandex.kz yandex.uz yandex.com.tr'],
  ['Bing','bing.com'],['DuckDuckGo','duckduckgo.com html.duckduckgo.com lite.duckduckgo.com'],
  ['Yahoo','search.yahoo.com search.yahoo.co.jp'],['Brave','search.brave.com'],
  ['Ecosia','ecosia.org'],['Mail.ru','go.mail.ru'],['Baidu','baidu.com m.baidu.com']
])for(const host of list.split(' '))engines.set(host,engine);

export function organicEngine(body,site=''){
  // Keep the first impression immutable, even when the general traffic report
  // later attributes a direct session to an ad or a questionnaire answer.
  if(body.tagged||body.click&&!['ysclid','srsltid'].includes(body.click))return '';
  const medium=clean(body.medium,40).toLowerCase(),source=clean(body.source,60).toLowerCase();
  if(medium&&!['organic','seo'].includes(medium))return '';
  if(!medium&&(source||clean(body.campaign,80)))return '';
  let u;
  try{u=new URL(clean(body.referrer,500))}catch{return ''}
  const host=u.hostname.toLowerCase().replace(/^www\./,'');
  if(!host||host===site.toLowerCase().split(':')[0].replace(/^www\./,'')||u.username||u.password||u.port)return '';
  let engine='';
  if(u.protocol==='android-app:'){
    if(host==='com.google.android.googlequicksearchbox')engine='Google';
    if(host==='ru.yandex.searchplugin')engine='Яндекс';
  }else if(['http:','https:'].includes(u.protocol))engine=engines.get(host)||'';
  if(!engine)return '';
  if(source&&source!==engine.toLowerCase()&&engines.get(source)!==engine&&!(engine==='Яндекс'&&['ya','yandex'].includes(source)))return '';
  if(body.click==='ysclid'&&engine!=='Яндекс'||body.click==='srsltid'&&engine!=='Google')return '';
  return engine;
}

// Paid orders, not balance deposits, checkout attempts or client-reported goals.
// Use the original charge date. A cancellation or a refund also removes the
// order from the original day's report. Balances are denominated in USDT.
const charges=" FROM murr_ledger l JOIN cabinet_orders o ON o.id=l.order_id AND o.user_id='user-'||l.user_id "+
 "WHERE l.kind='order' AND l.amount_cents=-o.paid_cents AND o.paid_cents>0 AND o.status<>'cancelled' AND o.progress<>'cancelled' "+
 "AND NOT EXISTS (SELECT 1 FROM murr_ledger r WHERE r.order_id<>'' AND r.order_id=o.id AND r.kind='refund')";
const lookback=30*DAY;

// Only completely priced order snapshots contribute to the covered subtotal.
// Histories are newest first. An explicit zero is a price, an absent row isn't.
function orderCost(snapshot,day,prices){
 let items;
 try{items=JSON.parse(snapshot)}catch{return null}
 if(!Array.isArray(items)||!items.length)return null;
 let sum=0;
 for(const item of items){
  if(!Number.isSafeInteger(item?.qty)||item.qty<1)return null;
  const price=prices.get(item.id)?.find(row=>row.since_day<=day);
  if(!price||price.unit_cents==null)return null;
  const unit=Number(price.unit_cents);
  if(!Number.isSafeInteger(unit)||unit<0)return null;
  sum+=unit*item.qty;
  if(!Number.isSafeInteger(sum))return null;
 }
 return sum;
}

function searchPurchases(payments,visits,costs,local,registrations,from){
 const prices=new Map();
 for(const row of costs){
  if(!prices.has(row.product_id))prices.set(row.product_id,[]);
  prices.get(row.product_id).push(row);
 }
 let coveredOrders=0,coveredPaidCents=0,coveredCostCents=0,repeatOrders=0;
 const buyers=new Set(),first=new Set(),immediate=new Set(),engines=new Map(),pages=new Map();
 let orders=0,paidCents=0;
 const record=(map,name,id,cents)=>{
  const row=map.get(name)||{name,users:new Set(),orders:0,paidCents:0};
  row.users.add(id);row.orders++;row.paidCents+=cents;map.set(name,row);
 };
 const rows=map=>[...map.values()].map(({name,users,orders,paidCents})=>({name,buyers:users.size,orders,paidCents}))
  .sort((a,b)=>b.buyers-a.buyers||b.paidCents-a.paidCents||a.name.localeCompare(b.name,'ru'));
 // Visits arrive newest first for each browser. An anonymous entry can
 // follow only the next identified session on this device. A different
 // account always breaks the link. Never rely on questionnaire answers.
 const byUser=new Map();
 let browser=null,next=null;
 for(const v of visits){
  if(v.visitor!==browser){browser=v.visitor;next=null}
  if(v.user_id)next=v;
  if(!next)continue;
  const id=next.user_id;
  if(!byUser.has(id))byUser.set(id,[]);
  const list=byUser.get(id);
  const organic=!!v.search_engine&&!!knownLanding(v.landing);
  const linked=Number(next.started);
  if(organic||(!v.was_direct&&((v.source&&v.source!==NONE)||v.campaign||v.referrer))){
   list.push({at:Number(v.started),linked,organic,browser,visit:v.id,engine:v.search_engine,page:v.landing});
  }
  // An ad or another known non-search source can interrupt an open session.
  // Never apply it retroactively to a purchase made before the new entrance.
  if(v.interrupted!=null)list.push({at:Number(v.interrupted),linked,organic:false});
 }
 for(const list of byUser.values())list.sort((a,b)=>b.at-a.at||Number(a.organic)-Number(b.organic));
 const source=(id,at)=>byUser.get(id)?.find(t=>t.linked<=at&&t.at<=at&&at-t.at<=lookback);
 // This cohort uses browsers, not a division of unrelated account totals.
 // Tie a server-confirmed signup to the same browser and actual account creation.
 // Only then follow the account ledger, even when it pays on another device.
 const signups=new Set(),funded=new Set(),paid=new Set(),deposits=new Map();
 for(const row of registrations){
  const at=Number(row.signup),created=Date.parse(row.created),id=row.user_id;
  if(!(Number(row.started)<=created&&created<=at))continue;
  const touch=source(id,at);
  if(!touch?.organic||touch.browser!==row.visitor||touch.at<from||touch.at>created)continue;
  signups.add(row.visitor);
  if(!row.deposit||deposits.has(id))continue;
  const deposit=Date.parse(row.deposit);
  if(deposit<at||!source(id,deposit)?.organic)continue;
  funded.add(row.visitor);
  deposits.set(id,{browser:row.visitor,at:deposit,seq:Number(row.seq)});
 }
 for(const p of payments){
  const id=p.user_id,at=Date.parse(p.paid_at);
  const touch=source(id,at);
  if(!touch?.organic)continue;
  const cents=Number(p.cents);
  const deposit=deposits.get(id);
  if(deposit&&deposit.at<=at&&deposit.seq<Number(p.seq))paid.add(deposit.browser);
  const cost=orderCost(p.items,local(at).day,prices);
  if(cost!==null&&Number.isSafeInteger(coveredCostCents+cost)){
   coveredOrders++;coveredPaidCents+=cents;coveredCostCents+=cost;
  }
  buyers.add(id);
  if(Number(p.purchase_no)===1)first.add(id);else repeatOrders++;
  if(touch.visit===p.order_visit)immediate.add(id);
  orders++;paidCents+=cents;
  record(engines,touch.engine,id,cents);
  record(pages,touch.page,id,cents);
 }
 const missingOrders=orders-coveredOrders,coveredProfitCents=coveredPaidCents-coveredCostCents;
 const profit={coveredOrders,missingOrders,coveredPaidCents,coveredCostCents,coveredProfitCents,
  costCents:missingOrders?null:coveredCostCents,grossCents:missingOrders?null:coveredProfitCents};
 return {sales:{buyers:buyers.size,firstBuyers:first.size,returningBuyers:buyers.size-first.size,
   orders,repeatOrders,paidCents,sameSessionBuyers:immediate.size,profit,engines:rows(engines),pages:rows(pages)},
  funnel:{signups:signups.size,funded:funded.size,paid:paid.size}};
}

export function createVisits({DB,site,zone='Europe/Moscow',recordings=async()=>[],log=()=>{}}){
  const q=(sql,...args)=>args.length?DB.prepare(sql).bind(...args):DB.prepare(sql);
  const run=(...statements)=>DB.batch(statements);
  // Days and hours are the shop's own, in the same time zone as the evening digest.
  let clock;
  const form=timeZone=>new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
  try{clock=form(zone)}catch{zone='Europe/Moscow';clock=form(zone)}
  const local=at=>{const part=Object.fromEntries(clock.formatToParts(at).map(item=>[item.type,item.value]));return {day:part.year+'-'+part.month+'-'+part.day,hour:Number(part.hour)}};
  const shift=(day,days)=>new Date(Date.parse(day+'T00:00:00Z')+days*DAY).toISOString().slice(0,10);
  // The moment the shop's day begins, whatever its time zone.
  const begins=day=>{let low=Date.parse(day+'T00:00:00Z')-16*3600000,high=low+32*3600000;while(high-low>1){const middle=Math.floor((low+high)/2);if(local(middle).day>=day)high=middle;else low=middle}return high};
  const CURRENT='(SELECT id FROM murr_visits WHERE visitor=? AND last>? ORDER BY last DESC LIMIT 1)';

  // The session this browser is in now, or nothing after a long pause.
  const current=async key=>(await run(q('SELECT id FROM murr_visits WHERE id='+CURRENT,key,Date.now()-GAP)))[0].results[0]?.id||'';

  // Continues the session of this browser: its clock, its account and one more step.
  // Time counts only between two signals close to each other, so a forgotten tab adds nothing.
  const step=(key,user,kind,detail,now)=>{
    const own=[key,now-GAP],statements=[
      q('UPDATE murr_visits SET active=active+CASE WHEN ?-last<=? THEN ?-last ELSE 0 END,last=?,events=events+?,user_id=CASE WHEN ?<>\'\' THEN ? ELSE user_id END WHERE id='+CURRENT,
        now,STEP,now,now,kind==='ping'?0:1,user,user,...own)];
    if(kind!=='ping')statements.push(q('INSERT INTO murr_visit_events (visit,kind,detail,at) SELECT id,?,?,? FROM murr_visits WHERE id='+CURRENT+' AND events<=?'+
      // A repeated request returns the same order. It is one purchase.
      (kind==='order'?" AND NOT EXISTS (SELECT 1 FROM murr_visit_events e WHERE e.kind='order' AND e.detail=? AND e.visit=murr_visits.id)":''),
      kind,detail,now,...own,LIMIT,...(kind==='order'?[detail]:[])));
    return statements;
  };

  // The storefront's own script reports here. "again" asks it to introduce itself, because the last session has ended.
  async function report({key,user='',ua='',country='',city='',may=()=>true},body){
    const kind=body?.kind;
    if(typeof kind!=='string'||!REPORTED.has(kind))return {again:false};
    if(!key||machine(ua))return {again:false};
    const now=Date.now();
    const detail=['product','cart'].includes(kind)&&/^[a-z0-9-]{1,64}$/i.test(body.detail||'')?body.detail:'';
    if(kind!=='open'){
      const [moved]=await run(...step(key,user,kind,detail,now));
      return {again:moved.meta.changes!==1};
    }
    const [open]=await run(q('SELECT id,source FROM murr_visits WHERE id='+CURRENT,key,now-GAP));
    const what=deviceOf(ua,{touch:Number(body.touch)||0,model:body.model});
    const campaign=utmLabel(body.campaign,80);
    const from=sourceOf({source:utmLabel(body.source,60),click:body.click,referrer:clean(body.referrer,500),site,browser:what.browser});
    const tagged=!!(body.tagged||clean(body.medium,40)||clean(body.campaign,80)||clean(body.source,60)||clean(body.click,40));
    // Keep an intervening non-search entry separate from the immutable landing.
    // Keep only time and a direct-entry flag. A later source update must
    // not retroactively erase the attribution of an earlier paid order.
    if(!open.results.length&&from.source===NONE&&tagged)from.source='Переход с меткой';
    if(open.results.length&&(from.source!==NONE||tagged)&&!organicEngine(body,site)){
      const current=open.results[0];
      await run(q("INSERT INTO murr_visit_events (visit,kind,detail,at) SELECT id,'external',?,? FROM murr_visits WHERE id=? AND events<? "+
       "AND NOT EXISTS (SELECT 1 FROM murr_visit_events WHERE visit=? AND kind='external')",
       current.source===NONE?'direct':'',now,current.id,LIMIT,current.id));
    }
    // Someone who came directly and then followed a link from an advertisement is counted for that link.
    if(open.results.length&&from.source!==NONE)await run(q('UPDATE murr_visits SET source=?,campaign=?,referrer=? WHERE id=? AND source=?',from.source,campaign,from.referrer,open.results[0].id,NONE));
    if(!open.results.length&&may()){
      const {day,hour}=local(now);
      const land=/^[A-Z][A-Z0-9]$/.test(country)&&country!=='XX'?country:'';
      const zoneName=clean(body.zone,60),language=clean(body.language,20),screen=/^\d{2,5}×\d{2,5}$/.test(body.screen||'')?body.screen:'';
      const landing=knownLanding(body.landing),search_engine=landing?organicEngine(body,site):null;
      const row={landing,search_engine,id:randomBytes(12).toString('hex'),visitor:key,user_id:user,day,hour,started:now,last:now,source:from.source,campaign,referrer:from.referrer,
        country:land,city:clean(city,80),zone:/^[A-Za-z0-9_+/-]*$/.test(zoneName)?zoneName:'',language:/^[A-Za-z0-9-]*$/.test(language)?language:'',...what,screen};
      const names=Object.keys(row);
      // Serialize concurrent first opens of the same visitor inside the batch.
      // SQLite already has BEGIN IMMEDIATE. Postgres needs a per-visitor lock.
      const lock=DB.dialect==='postgres'?[q('SELECT pg_advisory_xact_lock(39117,hashtext(?))',key)]:[];
      await run(...lock,q('INSERT INTO murr_visits ('+names.join(',')+',fresh) SELECT '+names.map(()=>'?').join(',')+
        ',CASE WHEN EXISTS (SELECT 1 FROM murr_visits WHERE visitor=?) THEN 0 ELSE 1 END WHERE NOT EXISTS (SELECT 1 FROM murr_visits WHERE visitor=? AND last>?)',
        ...Object.values(row),key,key,now-GAP));
    }
    // Every tagged page load gets its own event. Keep the session, first-order
    // attribution and the SEO interruption marker independent of these opens.
    await run(...step(key,user,'open',openDetail(body),now));
    return {again:false};
  }

  // How the client found the shop: the first known source of this browser. It stays with the account when old visits are removed.
  const remember=(key,user)=>{
    const first=name=>'(SELECT '+name+' FROM murr_visits WHERE visitor=? ORDER BY CASE WHEN source=? THEN 1 ELSE 0 END,started LIMIT 1)';
    return q("UPDATE murr_users SET source=COALESCE("+first('source')+",''),campaign=COALESCE("+first('campaign')+",'') WHERE id=? AND source=''",key,NONE,key,NONE,user);
  };

  // Something the server itself has seen: an account, a sign-in, an order, a message.
  async function mark(key,kind,{user='',login='',detail=''}={}){
    if(!key)return;
    try{
      if(!user&&login)user=(await run(q('SELECT id FROM murr_users WHERE login=?',login)))[0].results[0]?.id||'';
      // Only an order needs a reference. Never persist support or form payloads.
      await run(...step(key,user,kind,kind==='order'?detail:'',Date.now()),...(kind==='signup'&&user?[remember(key,user)]:[]));
    }catch(err){log('mark '+kind+': '+err.message)}
  }

  const plainRow=row=>({id:row.id,visitor:row.visitor.slice(-6).toUpperCase(),login:row.login||'',started:Number(row.started),last:Number(row.last),active:Number(row.active),fresh:Number(row.fresh)===1,events:Number(row.events),filmed:Number(row.filmed||0),
    landing:knownLanding(row.landing),source:row.source,campaign:row.campaign,referrer:row.referrer,country:row.country,city:row.city,zone:row.zone,language:row.language,device:row.device,model:row.model,os:row.os,browser:row.browser,screen:row.screen});

  async function one(id){
    const [found,steps]=await run(
      q('SELECT v.*,u.login FROM murr_visits v LEFT JOIN murr_users u ON u.id=v.user_id WHERE v.id=?',id),
      q("SELECT e.kind,e.detail,e.at,(SELECT p.name FROM murr_products p WHERE p.id=e.detail AND e.kind IN ('product','cart')) AS name FROM murr_visit_events e WHERE e.visit=? ORDER BY e.seq LIMIT 400",id));
    const row=found.results[0];if(!row)return null;
    // Earlier visits of the same browser, or of the same account on another device.
    const [others]=await run(q("SELECT v.*,"+FILMED+" AS filmed,u.login FROM murr_visits v LEFT JOIN murr_users u ON u.id=v.user_id WHERE v.id<>? AND (v.visitor=? OR (v.user_id<>'' AND v.user_id=?)) ORDER BY v.started DESC LIMIT 20",id,row.visitor,row.user_id));
    return {...plainRow(row),live:Number(row.last)>Date.now()-LIVE,steps:steps.results.map(item=>({kind:item.kind,at:Number(item.at),name:item.name||(['product','cart'].includes(item.kind)?offerName(item.detail):''),
      ...(item.kind==='open'?{detail:'',link:readOpening(item.detail)}:{detail:item.detail})})),recordings:await recordings(id),others:others.results.map(plainRow)};
  }

  // Classify for the owner's report only. Never change stored events, SEO
  // attribution or billing. Re-evaluate the heuristic after each new action.
  // SUBSTR matches literal underscores in campaign names on both databases.
  const testSession="(v.user_id='' AND LOWER(SUBSTR(v.campaign,1,8))='qa_murr_' "+
    "AND NOT EXISTS (SELECT 1 FROM murr_visit_events z WHERE z.visit=v.id AND z.kind IN ('signup','signin','order')))";
  const suspectSession="(v.user_id='' AND v.source='Прямой заход' AND v.campaign='' AND v.referrer='' AND v.country='US' "+
    "AND v.model='Nexus 5X' AND v.os='Android' AND v.browser='Chrome' AND v.active<500 AND v.events=1 "+
    "AND EXISTS (SELECT 1 FROM murr_visit_events z WHERE z.visit=v.id AND z.kind='open'))";
  // A real session may also contain a QA link, such as a late test on the
  // same phone. Exclude only the test opening from the clean link report.
  const testOpening=`LOWER(e.detail) LIKE '%"campaign":"qa!_murr!_%' ESCAPE '!'`;
  const classification="CASE WHEN "+testSession+" THEN 'test' WHEN "+suspectSession+" THEN 'suspect' ELSE '' END";

  async function overview(search){
    const days=[1,7,30,90].includes(Number(search.get('days')))?Number(search.get('days')):7;
    const today=local(Date.now()).day,since=shift(today,1-days);
    const start=begins(since),link=search.get('link'),linkPage=Math.min(10000,Math.max(1,Math.trunc(Number(search.get('linkPage')))||1));
    const cleanView=search.get('quality')==='clean';
    const segment=cleanView?' AND NOT '+testSession+' AND NOT '+suspectSession:'';
    const openings=cleanView?' AND NOT ('+testOpening+')':'';
    const period=' FROM murr_visits v WHERE v.day>=?'+segment;
    // An opening just after midnight can belong to a session that began yesterday.
    const where=link?["v.last>=? AND EXISTS (SELECT 1 FROM murr_visit_events e WHERE e.visit=v.id AND e.kind='open' AND e.at>=? AND e.detail=?"+openings+")"]:['v.day>=?'];
    const args=link?[start,start,readOpening(link)?link:'invalid']:[since];
    for(const name of GROUPS)if(search.has(name)){where.push('v.'+name+'=?');args.push(search.get(name).slice(0,100))}
    if(STEPS.includes(search.get('step'))){where.push('EXISTS (SELECT 1 FROM murr_visit_events e WHERE e.visit=v.id AND e.kind=?)');args.push(search.get('step'))}
    if(/^[a-z0-9-]{1,64}$/i.test(search.get('product')||'')){where.push("EXISTS (SELECT 1 FROM murr_visit_events e WHERE e.visit=v.id AND e.kind='product' AND e.detail=?)");args.push(search.get('product'))}
    const page=Math.min(10000,Math.max(1,Math.trunc(Number(search.get('page')))||1)),fits=' FROM murr_visits v WHERE '+where.join(' AND ')+segment;
    const unit=days===1?'hour':'day',from=new Date(start).toISOString();
    const [counts,live,sum,line,steps,products,clients,sales,count,list,links,...groups]=await run(
      q("SELECT COUNT(*) AS total,COUNT(CASE WHEN "+testSession+" THEN 1 END) AS tests,COUNT(CASE WHEN "+suspectSession+" THEN 1 END) AS suspicious FROM murr_visits v WHERE v.day>=?",since),
      q('SELECT COUNT(DISTINCT visitor) AS n FROM murr_visits v WHERE v.last>?'+segment,Date.now()-LIVE),
      q('SELECT COUNT(*) AS sessions,COUNT(DISTINCT visitor) AS visitors,CAST(COALESCE(SUM(fresh),0) AS BIGINT) AS fresh,CAST(COALESCE(SUM(active),0) AS BIGINT) AS active'+period,since),
      q('SELECT '+unit+' AS slot,COUNT(*) AS sessions,COUNT(DISTINCT visitor) AS visitors'+period+' GROUP BY '+unit,since),
      q(funnelQuery+segment+' GROUP BY e.visit) AS visits_with_steps',since),
      q("SELECT e.detail,COUNT(DISTINCT e.visit) AS n,(SELECT p.name FROM murr_products p WHERE p.id=e.detail) AS name FROM murr_visit_events e JOIN murr_visits v ON v.id=e.visit WHERE v.day>=? AND e.kind='product' AND e.detail<>''"+segment+" GROUP BY e.detail ORDER BY n DESC,e.detail LIMIT 50",since),
      q('SELECT '+ORIGIN+' AS name,COUNT(*) AS n FROM murr_users u WHERE u.created>=? GROUP BY '+ORIGIN,from),
      // Orders and money by the source of the client who paid, not of the visit in which the order was made.
      q("SELECT "+ORIGIN+" AS name,COUNT(*) AS n,CAST(COALESCE(SUM(o.paid_cents),0) AS BIGINT) AS cents FROM cabinet_orders o JOIN murr_users u ON o.user_id='user-'||u.id WHERE o.created>=? AND o.paid_cents>0 AND o.status<>'cancelled' GROUP BY "+ORIGIN,from),
      q('SELECT COUNT(*) AS n'+fits,...args),
      q('SELECT v.*,'+classification+' AS quality,'+FILMED+' AS filmed,(SELECT u.login FROM murr_users u WHERE u.id=v.user_id) AS login'+fits+' ORDER BY v.started DESC,v.id LIMIT ? OFFSET ?',...args,PAGE,(page-1)*PAGE),
      q("SELECT e.detail,COUNT(*) AS opens,COUNT(DISTINCT e.visit) AS sessions,MAX(e.at) AS latest,COUNT(*) OVER() AS groups_n,SUM(COUNT(*)) OVER() AS total "+
        "FROM murr_visits v JOIN murr_visit_events e ON e.visit=v.id WHERE v.last>=? AND e.at>=? AND e.kind='open' AND e.detail<>''"+segment+openings+" "+
        "GROUP BY e.detail ORDER BY latest DESC,e.detail LIMIT ? OFFSET ?",start,start,LINK_PAGE,(linkPage-1)*LINK_PAGE),
      ...GROUPS.map(name=>q('SELECT '+name+' AS name,COUNT(*) AS n'+period+' GROUP BY '+name+' ORDER BY n DESC,name LIMIT 50',since)));
    const ids=list.results.map(row=>row.id),reached=new Map();
    if(ids.length){
      const [kinds]=await run(q('SELECT DISTINCT visit,kind FROM murr_visit_events WHERE visit IN ('+ids.map(()=>'?').join(',')+')',...ids));
      for(const row of kinds.results)reached.set(row.visit,[...(reached.get(row.visit)||[]),row.kind]);
    }
    const slots=new Map(line.results.map(row=>[String(row.slot),{sessions:Number(row.sessions),visitors:Number(row.visitors)}]));
    const names=days===1?Array.from({length:24},(_,hour)=>String(hour)):Array.from({length:days},(_,index)=>shift(since,index));
    const total=sum.results[0],sessions=Number(total.sessions),tally=steps.results[0];
    const origins=new Map(),origin=name=>{if(!origins.has(name))origins.set(name,{name,sessions:0,clients:0,orders:0,paid:0});return origins.get(name)};
    for(const row of groups[0].results)origin(row.name).sessions=Number(row.n);
    for(const row of clients.results)origin(row.name).clients=Number(row.n);
    for(const row of sales.results)Object.assign(origin(row.name),{orders:Number(row.n),paid:Number(row.cents)/100});
    const tracked={total:Number(links.results[0]?.total||0),page:linkPage,pages:Math.max(1,Math.ceil(Number(links.results[0]?.groups_n||0)/LINK_PAGE)),
      rows:links.results.flatMap(r=>{const data=readOpening(r.detail);return data?[{...data,key:r.detail,opens:Number(r.opens),sessions:Number(r.sessions),latest:Number(r.latest)}]:[]})};
    const totals=counts.results[0];
    const quality={mode:cleanView?'clean':'all',total:Number(totals.total),tests:Number(totals.tests),suspicious:Number(totals.suspicious)};
    return {quality,tracked,origins:[...origins.values()].sort((a,b)=>b.paid-a.paid||b.clients-a.clients||b.sessions-a.sessions),days,zone,keep:KEEP,live:Number(live.results[0].n),sessions,visitors:Number(total.visitors),fresh:Number(total.fresh),average:sessions?Math.round(Number(total.active)/sessions):0,
      line:names.map(slot=>({slot,...(slots.get(slot)||{sessions:0,visitors:0})})),steps:STEPS.map(kind=>({kind,n:Number(tally['n_'+kind])})),
      transitions:Object.fromEntries(Object.keys(transitions).map(kind=>[kind,Number(tally['done_'+kind])])),
      products:products.results.map(row=>({id:row.detail,name:row.name||offerName(row.detail),n:Number(row.n)})),
      groups:Object.fromEntries(GROUPS.map((name,index)=>[name,groups[index].results.map(row=>({name:row.name,n:Number(row.n)}))])),
      found:Number(count.results[0].n),page,pages:Math.max(1,Math.ceil(Number(count.results[0].n)/PAGE)),
      list:list.results.map(row=>({...plainRow(row),quality:row.quality,live:Number(row.last)>Date.now()-LIVE,reached:reached.get(row.id)||[]}))};
  }

  // One row per charged order. Rank the buyer's full valid order
  // history, before filtering by the report interval. No identity leaves here.
  async function searchReport(since,until,cohort=false){
    const from=begins(since),to=begins(until);
    const start=new Date(from).toISOString(),end=new Date(to).toISOString();
    const [paid,visits,costs,registrations]=await run(
      q("WITH valid AS (SELECT l.user_id,l.created AS paid_at,l.seq,l.order_id,o.items,o.request_id,o.paid_cents AS cents,"+
        // A cart split into automatic and manual fulfilment is still one purchase.
        "DENSE_RANK() OVER (PARTITION BY l.user_id ORDER BY l.created,REPLACE(o.request_id,'+','')) AS purchase_no"+charges+" AND l.created<?) "+
        "SELECT valid.*,link.visit AS order_visit FROM valid LEFT JOIN "+
        "(SELECT o.user_id,REPLACE(o.request_id,'+','') AS cart,e.visit,ROW_NUMBER() OVER "+
        "(PARTITION BY o.user_id,REPLACE(o.request_id,'+','') ORDER BY e.seq) AS rownum "+
        "FROM murr_visit_events e JOIN cabinet_orders o ON o.id=e.detail WHERE e.kind='order' AND e.at>=? AND e.at<?) link "+
        "ON link.user_id='user-'||valid.user_id AND link.cart=REPLACE(valid.request_id,'+','') AND link.rownum=1 "+
        "WHERE paid_at>=?",end,from,to+GAP,start),
      q("WITH payers AS (SELECT DISTINCT l.user_id"+charges+" AND l.created>=? AND l.created<?"+
        (cohort?" UNION SELECT id FROM murr_users WHERE created>=? AND created<?":"")+"), "+
        "devices AS (SELECT DISTINCT v.visitor FROM murr_visits v JOIN payers p ON v.user_id=p.user_id WHERE v.started>=? AND v.started<?) "+
        "SELECT v.id,v.user_id,v.visitor,v.started,v.landing,v.search_engine,v.source,v.campaign,v.referrer,"+
        "(SELECT MIN(e.at) FROM murr_visit_events e WHERE e.visit=v.id AND e.kind='external') AS interrupted,"+
        "EXISTS (SELECT 1 FROM murr_visit_events e WHERE e.visit=v.id AND e.kind='external' AND e.detail='direct') AS was_direct "+
        "FROM murr_visits v JOIN devices d ON d.visitor=v.visitor WHERE v.started>=? AND v.started<? ORDER BY v.visitor,v.started DESC,v.id DESC",
        start,end,...(cohort?[start,end]:[]),from-lookback,to,from-lookback,to),
      q("SELECT product_id,since_day,unit_cents FROM murr_seo_costs WHERE since_day<? ORDER BY since_day DESC",until),
      ...(cohort?[q("SELECT v.visitor,v.user_id,v.started,e.at AS signup,u.created,l.created AS deposit,l.seq "+
        "FROM murr_visit_events e JOIN murr_visits v ON v.id=e.visit JOIN murr_users u ON u.id=v.user_id "+
        "LEFT JOIN murr_ledger l ON l.user_id=u.id AND l.kind='topup' AND l.amount_cents>0 AND l.created>=u.created AND l.created<? "+
        "WHERE e.kind='signup' AND e.at>=? AND e.at<? AND u.created>=? AND u.created<? ORDER BY l.seq",
        end,from,to,start,end)]:[]));
    return searchPurchases(paid.results,visits.results,costs.results,local,registrations?.results||[],from);
  }
  const salesFor=async(since,until)=>(await searchReport(since,until)).sales;

  async function seo(search){
    const value=Number(search.get('days')),days=[1,7,14,30,90].includes(value)?value:7;
    const throughYesterday=search.get('through')==='yesterday';
    const today=shift(local(Date.now()).day,throughYesterday?-1:0),since=shift(today,1-days),unit=days===1?'hour':'day';
    const window=' FROM murr_visits WHERE day BETWEEN ? AND ?';
    const organic=window+" AND search_engine<>''";
    const [sum,counts,chart,engines,pages]=await run(
      q('SELECT COUNT(*) AS all_visits,COUNT(search_engine) AS measured'+window,since,today),
      q('SELECT COUNT(*) AS sessions,COUNT(DISTINCT visitor) AS visitors,COUNT(DISTINCT CASE WHEN fresh=1 THEN visitor END) AS fresh'+organic,since,today),
      q('SELECT '+unit+' AS slot,COUNT(*) AS n'+organic+' GROUP BY '+unit,since,today),
      ...['search_engine','landing'].map(field=>q('SELECT '+field+' AS name,COUNT(*) AS n'+organic+' GROUP BY '+field+' ORDER BY n DESC,name',since,today)));
    const totals=sum.results[0],total=Number(totals.measured),unknown=Number(totals.all_visits)-total;
    const slots=new Map(chart.results.map(row=>[String(row.slot),Number(row.n)]));
    const line=Array.from({length:days===1?24:days},(_,i)=>{
      const slot=days===1?String(i):shift(since,i);
      return {slot,n:slots.get(slot)||0};
    });
    const breakdown=res=>res.results.map(row=>({name:row.name,n:Number(row.n)}));
    const {sales,funnel}=await searchReport(since,shift(today,1),true);
    const visitors=Number(counts.results[0].visitors),newVisitors=Number(counts.results[0].fresh);
    return {days,zone,since,today,throughYesterday,sales,funnel:{visitors,newVisitors,returningVisitors:visitors-newVisitors,...funnel},
      total,unknown,line,sessions:Number(counts.results[0].sessions),visitors,engines:breakdown(engines),pages:breakdown(pages)};
  }

  async function view(search){
    const id=search.get('id');
    if(id===null)return {status:200,body:await overview(search)};
    const found=/^[a-f0-9]{24}$/.test(id)?await one(id):null;
    return found?{status:200,body:found}:{status:404,body:{error:'Посещение не найдено.'}};
  }

  // Visits older than half a year are removed for good.
  async function tidy(){
    const oldest=shift(local(Date.now()).day,-KEEP);
    try{await run(q('DELETE FROM murr_visit_events WHERE visit IN (SELECT id FROM murr_visits WHERE day<?)',oldest),q('DELETE FROM murr_visits WHERE day<?',oldest))}
    catch(err){log('tidy: '+err.message)}
  }
  async function start(){await tidy();setInterval(tidy,DAY).unref()}
  return {start,report,mark,view,seo,salesFor,current};
}
