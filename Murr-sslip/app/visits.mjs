// Visits to the storefront, for the owner's «Посещения» page: sessions, where they came from, the device and the steps taken.
// One session is one browser without a pause longer than thirty minutes. The IP address and typed text are never stored.
import {randomBytes} from 'node:crypto';
import {knownLanding} from './guides.mjs';

const DAY=86400000,GAP=30*60000,STEP=45000,KEEP=180,LIMIT=300,PAGE=25,LIVE=75000;
// What the site's own script may report. Orders, accounts and messages are recorded by the server when they really happen.
const REPORTED=new Set(['open','ping','product','cart','checkout','compare','auth','support']);
const GROUPS=['source','campaign','country','device','os','browser'];
const STEPS=['product','cart','checkout','auth','signup','order'];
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

export function createVisits({DB,site,zone='Europe/Moscow',log=()=>{}}){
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
    const [open]=await run(q('SELECT id FROM murr_visits WHERE id='+CURRENT,key,now-GAP));
    const what=deviceOf(ua,{touch:Number(body.touch)||0,model:body.model});
    const from=sourceOf({source:body.source,click:body.click,referrer:clean(body.referrer,500),site,browser:what.browser});
    // Someone who came directly and then followed a link from an advertisement is counted for that link.
    if(open.results.length&&from.source!==NONE)await run(q('UPDATE murr_visits SET source=?,campaign=?,referrer=? WHERE id=? AND source=?',from.source,clean(body.campaign,80),from.referrer,open.results[0].id,NONE));
    if(!open.results.length&&may()){
      const {day,hour}=local(now);
      const land=/^[A-Z][A-Z0-9]$/.test(country)&&country!=='XX'?country:'';
      const zoneName=clean(body.zone,60),language=clean(body.language,20),screen=/^\d{2,5}×\d{2,5}$/.test(body.screen||'')?body.screen:'';
      const landing=knownLanding(body.landing),search_engine=landing?organicEngine(body,site):null;
      const row={landing,search_engine,id:randomBytes(12).toString('hex'),visitor:key,user_id:user,day,hour,started:now,last:now,source:from.source,campaign:clean(body.campaign,80),referrer:from.referrer,
        country:land,city:clean(city,80),zone:/^[A-Za-z0-9_+/-]*$/.test(zoneName)?zoneName:'',language:/^[A-Za-z0-9-]*$/.test(language)?language:'',...what,screen};
      const names=Object.keys(row);
      // Serialize concurrent first opens of the same visitor inside the batch.
      // SQLite already has BEGIN IMMEDIATE. Postgres needs a per-visitor lock.
      const lock=DB.dialect==='postgres'?[q('SELECT pg_advisory_xact_lock(39117,hashtext(?))',key)]:[];
      await run(...lock,q('INSERT INTO murr_visits ('+names.join(',')+',fresh) SELECT '+names.map(()=>'?').join(',')+
        ',CASE WHEN EXISTS (SELECT 1 FROM murr_visits WHERE visitor=?) THEN 0 ELSE 1 END WHERE NOT EXISTS (SELECT 1 FROM murr_visits WHERE visitor=? AND last>?)',
        ...Object.values(row),key,key,now-GAP));
    }
    await run(...step(key,user,'open','',now));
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
      await run(...step(key,user,kind,detail,Date.now()),...(kind==='signup'&&user?[remember(key,user)]:[]));
    }catch(err){log('mark '+kind+': '+err.message)}
  }

  const plainRow=row=>({id:row.id,visitor:row.visitor.slice(-6).toUpperCase(),login:row.login||'',started:Number(row.started),last:Number(row.last),active:Number(row.active),fresh:Number(row.fresh)===1,events:Number(row.events),
    source:row.source,campaign:row.campaign,referrer:row.referrer,country:row.country,city:row.city,zone:row.zone,language:row.language,device:row.device,model:row.model,os:row.os,browser:row.browser,screen:row.screen});

  async function one(id){
    const [found,steps]=await run(
      q('SELECT v.*,u.login FROM murr_visits v LEFT JOIN murr_users u ON u.id=v.user_id WHERE v.id=?',id),
      q("SELECT e.kind,e.detail,e.at,(SELECT p.name FROM murr_products p WHERE p.id=e.detail AND e.kind IN ('product','cart')) AS name FROM murr_visit_events e WHERE e.visit=? ORDER BY e.seq LIMIT 400",id));
    const row=found.results[0];if(!row)return null;
    // Earlier visits of the same browser, or of the same account on another device.
    const [others]=await run(q("SELECT v.*,u.login FROM murr_visits v LEFT JOIN murr_users u ON u.id=v.user_id WHERE v.id<>? AND (v.visitor=? OR (v.user_id<>'' AND v.user_id=?)) ORDER BY v.started DESC LIMIT 20",id,row.visitor,row.user_id));
    return {...plainRow(row),live:Number(row.last)>Date.now()-LIVE,steps:steps.results.map(item=>({kind:item.kind,detail:item.detail,name:item.name||'',at:Number(item.at)})),others:others.results.map(plainRow)};
  }

  async function overview(search){
    const days=[1,7,30,90].includes(Number(search.get('days')))?Number(search.get('days')):7;
    const today=local(Date.now()).day,since=shift(today,1-days);
    const where=['v.day>=?'],args=[since];
    for(const name of GROUPS)if(search.has(name)){where.push('v.'+name+'=?');args.push(search.get(name).slice(0,100))}
    if(STEPS.includes(search.get('step'))){where.push('EXISTS (SELECT 1 FROM murr_visit_events e WHERE e.visit=v.id AND e.kind=?)');args.push(search.get('step'))}
    if(/^[a-z0-9-]{1,64}$/i.test(search.get('product')||'')){where.push("EXISTS (SELECT 1 FROM murr_visit_events e WHERE e.visit=v.id AND e.kind='product' AND e.detail=?)");args.push(search.get('product'))}
    const page=Math.min(10000,Math.max(1,Math.trunc(Number(search.get('page')))||1)),fits=' FROM murr_visits v WHERE '+where.join(' AND ');
    const unit=days===1?'hour':'day',from=new Date(begins(since)).toISOString();
    const [live,sum,line,steps,products,clients,sales,count,list,...groups]=await run(
      q('SELECT COUNT(DISTINCT visitor) AS n FROM murr_visits WHERE last>?',Date.now()-LIVE),
      q('SELECT COUNT(*) AS sessions,COUNT(DISTINCT visitor) AS visitors,CAST(COALESCE(SUM(fresh),0) AS BIGINT) AS fresh,CAST(COALESCE(SUM(active),0) AS BIGINT) AS active FROM murr_visits WHERE day>=?',since),
      q('SELECT '+unit+' AS slot,COUNT(*) AS sessions,COUNT(DISTINCT visitor) AS visitors FROM murr_visits WHERE day>=? GROUP BY '+unit,since),
      q('SELECT e.kind,COUNT(DISTINCT e.visit) AS n FROM murr_visit_events e JOIN murr_visits v ON v.id=e.visit WHERE v.day>=? GROUP BY e.kind',since),
      q("SELECT e.detail,COUNT(DISTINCT e.visit) AS n,(SELECT p.name FROM murr_products p WHERE p.id=e.detail) AS name FROM murr_visit_events e JOIN murr_visits v ON v.id=e.visit WHERE v.day>=? AND e.kind='product' AND e.detail<>'' GROUP BY e.detail ORDER BY n DESC,e.detail LIMIT 50",since),
      q('SELECT '+ORIGIN+' AS name,COUNT(*) AS n FROM murr_users u WHERE u.created>=? GROUP BY '+ORIGIN,from),
      // Orders and money by the source of the client who paid, not of the visit in which the order was made.
      q("SELECT "+ORIGIN+" AS name,COUNT(*) AS n,CAST(COALESCE(SUM(o.paid_cents),0) AS BIGINT) AS cents FROM cabinet_orders o JOIN murr_users u ON o.user_id='user-'||u.id WHERE o.created>=? AND o.paid_cents>0 AND o.status<>'cancelled' GROUP BY "+ORIGIN,from),
      q('SELECT COUNT(*) AS n'+fits,...args),
      q('SELECT v.*,(SELECT u.login FROM murr_users u WHERE u.id=v.user_id) AS login'+fits+' ORDER BY v.started DESC,v.id LIMIT ? OFFSET ?',...args,PAGE,(page-1)*PAGE),
      ...GROUPS.map(name=>q('SELECT '+name+' AS name,COUNT(*) AS n FROM murr_visits WHERE day>=? GROUP BY '+name+' ORDER BY n DESC,name LIMIT 50',since)));
    const ids=list.results.map(row=>row.id),reached=new Map();
    if(ids.length){
      const [kinds]=await run(q('SELECT DISTINCT visit,kind FROM murr_visit_events WHERE visit IN ('+ids.map(()=>'?').join(',')+')',...ids));
      for(const row of kinds.results)reached.set(row.visit,[...(reached.get(row.visit)||[]),row.kind]);
    }
    const slots=new Map(line.results.map(row=>[String(row.slot),{sessions:Number(row.sessions),visitors:Number(row.visitors)}]));
    const names=days===1?Array.from({length:24},(_,hour)=>String(hour)):Array.from({length:days},(_,index)=>shift(since,index));
    const total=sum.results[0],sessions=Number(total.sessions),tally=new Map(steps.results.map(row=>[row.kind,Number(row.n)]));
    const origins=new Map(),origin=name=>{if(!origins.has(name))origins.set(name,{name,sessions:0,clients:0,orders:0,paid:0});return origins.get(name)};
    for(const row of groups[0].results)origin(row.name).sessions=Number(row.n);
    for(const row of clients.results)origin(row.name).clients=Number(row.n);
    for(const row of sales.results)Object.assign(origin(row.name),{orders:Number(row.n),paid:Number(row.cents)/100});
    return {origins:[...origins.values()].sort((a,b)=>b.paid-a.paid||b.clients-a.clients||b.sessions-a.sessions),days,zone,keep:KEEP,live:Number(live.results[0].n),sessions,visitors:Number(total.visitors),fresh:Number(total.fresh),average:sessions?Math.round(Number(total.active)/sessions):0,
      line:names.map(slot=>({slot,...(slots.get(slot)||{sessions:0,visitors:0})})),steps:STEPS.map(kind=>({kind,n:tally.get(kind)||0})),
      products:products.results.map(row=>({id:row.detail,name:row.name||'',n:Number(row.n)})),
      groups:Object.fromEntries(GROUPS.map((name,index)=>[name,groups[index].results.map(row=>({name:row.name,n:Number(row.n)}))])),
      found:Number(count.results[0].n),page,pages:Math.max(1,Math.ceil(Number(count.results[0].n)/PAGE)),
      list:list.results.map(row=>({...plainRow(row),live:Number(row.last)>Date.now()-LIVE,reached:reached.get(row.id)||[]}))};
  }

  async function seo(search){
    const value=Number(search.get('days')),days=[1,7,30,90].includes(value)?value:7;
    const today=local(Date.now()).day,since=shift(today,1-days),unit=days===1?'hour':'day';
    const window=' FROM murr_visits WHERE day BETWEEN ? AND ?';
    const organic=window+" AND search_engine<>''";
    const [sum,counts,chart,engines,pages]=await run(
      q('SELECT COUNT(*) AS all_visits,COUNT(search_engine) AS measured'+window,since,today),
      q('SELECT COUNT(*) AS sessions,COUNT(DISTINCT visitor) AS visitors'+organic,since,today),
      q('SELECT '+unit+' AS slot,COUNT(*) AS n'+organic+' GROUP BY '+unit,since,today),
      ...['search_engine','landing'].map(field=>q('SELECT '+field+' AS name,COUNT(*) AS n'+organic+' GROUP BY '+field+' ORDER BY n DESC,name',since,today)));
    const totals=sum.results[0],total=Number(totals.measured),unknown=Number(totals.all_visits)-total;
    const slots=new Map(chart.results.map(row=>[String(row.slot),Number(row.n)]));
    const line=Array.from({length:days===1?24:days},(_,i)=>{
      const slot=days===1?String(i):shift(since,i);
      return {slot,n:slots.get(slot)||0};
    });
    const breakdown=res=>res.results.map(row=>({name:row.name,n:Number(row.n)}));
    return {days,zone,since,today,total,unknown,line,sessions:Number(counts.results[0].sessions),
      visitors:Number(counts.results[0].visitors),engines:breakdown(engines),pages:breakdown(pages)};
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
  return {start,report,mark,view,seo};
}
