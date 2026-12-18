// Customer accounts, the support chat and currency rates for the public storefront.
// Everything here answers JSON under /api/account, /api/support and the owner-only /api/admin/{support,fx,users}.
import {randomBytes,timingSafeEqual,scrypt,createHash} from 'node:crypto';
import {promisify} from 'node:util';

const derive=(password,salt)=>promisify(scrypt)(password,salt,32,{N:16384,r:8,p:1});
const sha=text=>createHash('sha256').update(text).digest('hex');
const CIS=new Set('RU BY KZ KG AM AZ MD TJ UZ TM'.split(' '));
const EUROPE=new Set(('AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE '+
  'IS NO LI CH GB AD MC SM VA AL BA ME MK RS XK UA').split(' '));
const RESERVED=new Set(['admin','administrator','murr','support','root','owner','guest']);
const MONTH=30*24*3600*1000,TEN=600000,HOUR=3600000;
const sane={EUR:[0.3,3],RUB:[20,1000]};
const paths=new Set(['/api/account/register','/api/account/login','/api/account/logout','/api/account/profile',
  '/api/account/password','/api/support','/api/admin/support','/api/admin/fx','/api/admin/users']);

const ok=(body,cookies=[])=>({status:200,body,cookies});
const fail=(status,error)=>({status,body:{error},cookies:[]});
// Plain text only. Line breaks are kept in chat messages and dropped elsewhere.
const text=(value,limit,multiline=false)=>{
  if(typeof value!=='string')return null;
  const clean=value.normalize('NFC').replace(/\r\n?/g,'\n').trim();
  if(clean.length>limit||(multiline?/[\u0000-\u0009\u000b-\u001f\u007f]/:/[\u0000-\u001f\u007f<>]/).test(clean))return null;
  return clean;
};

export function createShop({DB,secure,fixed=''}){
  const q=(sql,...args)=>args.length?DB.prepare(sql).bind(...args):DB.prepare(sql);
  const run=(...statements)=>DB.batch(statements);
  const cookieName=(secure?'__Host-':'')+'murr-user';
  const cookie=(value,ttl)=>cookieName+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+ttl+(secure?'; Secure':'');
  const readCookie=req=>(req.headers.cookie||'').split(';').map(part=>part.trim()).find(part=>part.startsWith(cookieName+'='))?.slice(cookieName.length+1)||'';

  // Attempt counters live in memory. A restart forgets them, which only shortens a lockout.
  const marks=new Map();
  const over=(key,limit)=>{const mark=marks.get(key);return !!mark&&mark.until>Date.now()&&mark.count>=limit};
  const hit=(key,span)=>{
    const now=Date.now();let mark=marks.get(key);
    if(!mark||mark.until<=now){if(marks.size>20000)marks.clear();mark={count:0,until:now+span};marks.set(key,mark)}
    mark.count++;
  };
  const seen=new Map();
  setInterval(()=>{
    const now=Date.now();
    for(const [key,mark] of marks)if(mark.until<=now)marks.delete(key);
    for(const [key,entry] of seen)if(entry.until<=now)seen.delete(key);
  },60000).unref();

  let hashing=0;
  async function seal(password,salt){
    if(hashing>=3)throw Object.assign(Error('busy'),{busy:true});
    hashing++;
    try{return (await derive(password,salt)).toString('hex')}finally{hashing--}
  }
  const loginOf=value=>{
    const login=typeof value==='string'?value.trim().toLowerCase():'';
    return /^[a-z0-9][a-z0-9._-]{2,31}$/.test(login)?login:'';
  };
  const passwordOf=value=>typeof value==='string'&&value.length>=8&&value.length<=128&&!value.includes('\u0000')?value:'';

  // A signed-in buyer. The cookie holds a random token, the database only its hash.
  async function identify(req){
    const token=readCookie(req);
    if(!/^[a-f0-9]{64}$/.test(token))return null;
    const key=sha(token),now=Date.now(),cached=seen.get(key);
    if(cached&&cached.until>now)return cached.user;
    const [found]=await run(q('SELECT s.user_id,s.expires,u.login FROM murr_sessions s JOIN murr_users u ON u.id=s.user_id WHERE s.token=?',key));
    const row=found.results[0];
    const user=row&&Number(row.expires)>now?{id:row.user_id,uid:'user-'+row.user_id,login:row.login,key}:null;
    if(seen.size>20000)seen.clear();
    seen.set(key,{user,until:now+30000});
    return user;
  }
  const forget=id=>{for(const [key,entry] of seen)if(entry.user?.id===id)seen.delete(key)};

  // Open a session and move what the visitor did as a guest into the account.
  async function enter(id,login,guest){
    const token=randomBytes(32).toString('hex'),uid='user-'+id,now=Date.now();
    const statements=[
      q('DELETE FROM murr_sessions WHERE expires<?',now),
      q('INSERT INTO murr_sessions (token,user_id,expires) VALUES (?,?,?)',sha(token),id,now+MONTH)
    ];
    if(guest)statements.push(
      q('UPDATE cabinet_orders SET user_id=?, customer=? WHERE user_id=?',uid,login,guest),
      q('UPDATE murr_messages SET thread=? WHERE thread=?',uid,guest),
      q("UPDATE murr_messages SET label=? WHERE thread=? AND author='user'",login,uid),
      q('INSERT INTO cabinet_favorites (user_id,favorites) SELECT ?,favorites FROM cabinet_favorites WHERE user_id=? ON CONFLICT(user_id) DO NOTHING',uid,guest),
      q('DELETE FROM cabinet_favorites WHERE user_id=?',guest)
    );
    await run(...statements);
    return ok({login},[cookie(token,MONTH/1000)]);
  }

  async function register(ctx,body){
    if(ctx.owner)return fail(400,'Вы вошли как администратор. Выйдите, чтобы создать аккаунт покупателя.');
    if(ctx.user)return fail(400,'Вы уже вошли в аккаунт.');
    if(over('reg:'+ctx.ip,5))return fail(429,'Слишком много регистраций. Попробуйте позже.');
    const login=loginOf(body.login),password=passwordOf(body.password);
    if(!login)return fail(400,'Логин: от 3 до 32 знаков, латинские буквы, цифры, точка, дефис или подчёркивание.');
    if(!password)return fail(400,'Пароль: от 8 до 128 знаков.');
    if(RESERVED.has(login))return fail(409,'Этот логин уже занят.');
    const id=randomBytes(16).toString('hex'),salt=randomBytes(16).toString('hex');
    const hash=await seal(password,salt);
    const [made]=await run(q('INSERT INTO murr_users (id,login,salt,hash,created) VALUES (?,?,?,?,?) ON CONFLICT(login) DO NOTHING',
      id,login,salt,hash,new Date().toISOString()));
    if(made.meta.changes!==1)return fail(409,'Этот логин уже занят.');
    hit('reg:'+ctx.ip,HOUR);
    return enter(id,login,ctx.guest);
  }

  async function signIn(ctx,body){
    if(ctx.owner)return fail(400,'Вы вошли как администратор.');
    if(ctx.user)return fail(400,'Вы уже вошли в аккаунт.');
    const login=loginOf(body.login),password=passwordOf(body.password);
    const wrong=()=>fail(401,'Неверный логин или пароль.');
    if(!login||!password)return wrong();
    if(over('try:'+ctx.ip,10)||over('try@'+login,10))return fail(429,'Слишком много попыток. Попробуйте позже.');
    const [found]=await run(q('SELECT id,salt,hash FROM murr_users WHERE login=?',login));
    const user=found.results[0];
    // An unknown login costs the same work as a wrong password.
    const hash=await seal(password,user?user.salt:'0'.repeat(32));
    if(!user||!timingSafeEqual(Buffer.from(hash,'hex'),Buffer.from(user.hash,'hex'))){
      hit('try:'+ctx.ip,TEN);hit('try@'+login,TEN);return wrong();
    }
    return enter(user.id,login,ctx.guest);
  }

  async function signOut(ctx){
    if(ctx.user){await run(q('DELETE FROM murr_sessions WHERE token=?',ctx.user.key));seen.delete(ctx.user.key)}
    return ok({},[cookie('',0)]);
  }

  async function profile(ctx,body){
    if(!ctx.user)return fail(401,'Войдите в аккаунт.');
    const name=text(body.name,60),contact=text(body.contact,80);
    if(name===null||contact===null)return fail(400,'Имя до 60 знаков, контакт до 80 знаков, без переносов строк.');
    await run(q('UPDATE murr_users SET name=?, contact=? WHERE id=?',name,contact,ctx.user.id));
    return ok({name,contact});
  }

  async function changePassword(ctx,body){
    if(!ctx.user)return fail(401,'Войдите в аккаунт.');
    const next=passwordOf(body.next),key='try@'+ctx.user.login;
    if(!next)return fail(400,'Новый пароль: от 8 до 128 знаков.');
    if(over(key,10))return fail(429,'Слишком много попыток. Попробуйте позже.');
    const [found]=await run(q('SELECT salt,hash FROM murr_users WHERE id=?',ctx.user.id));
    const user=found.results[0],current=passwordOf(body.current);
    if(!user||!current||!timingSafeEqual(Buffer.from(await seal(current,user.salt),'hex'),Buffer.from(user.hash,'hex'))){
      hit(key,TEN);return fail(401,'Текущий пароль не подошёл.');
    }
    const salt=randomBytes(16).toString('hex');
    await run(q('UPDATE murr_users SET salt=?, hash=? WHERE id=?',salt,await seal(next,salt),ctx.user.id),
      q('DELETE FROM murr_sessions WHERE user_id=? AND token<>?',ctx.user.id,ctx.user.key));
    forget(ctx.user.id);
    return ok({});
  }

  // The owner sees buyers and can hand out a one-time password when one is forgotten.
  async function users(ctx,body){
    if(!ctx.owner)return fail(401,'Войдите в Murr ещё раз.');
    if(ctx.read){
      const [list]=await run(q('SELECT u.login,u.name,u.contact,u.created,'+
        "(SELECT COUNT(*) FROM cabinet_orders o WHERE o.user_id='user-'||u.id) AS orders FROM murr_users u ORDER BY u.created DESC LIMIT 500"));
      return ok({users:list.results.map(row=>({login:row.login,name:row.name,contact:row.contact,created:row.created,orders:Number(row.orders)}))});
    }
    const login=loginOf(body.login);
    const [found]=await run(q('SELECT id FROM murr_users WHERE login=?',login));
    const user=found.results[0];
    if(!user)return fail(404,'Покупатель не найден.');
    const password=randomBytes(9).toString('base64url'),salt=randomBytes(16).toString('hex');
    await run(q('UPDATE murr_users SET salt=?, hash=? WHERE id=?',salt,await seal(password,salt),user.id),
      q('DELETE FROM murr_sessions WHERE user_id=?',user.id));
    forget(user.id);
    return ok({login,password});
  }

  const thread=async(id,read)=>{
    const statements=[];
    if(read)statements.push(q('UPDATE murr_messages SET seen=1 WHERE thread=? AND author=? AND seen=0',id,read));
    statements.push(q('SELECT seq,author,body,created,seen FROM murr_messages WHERE thread=? ORDER BY seq DESC LIMIT 200',id));
    const rows=(await run(...statements)).at(-1).results.reverse();
    return rows.map(row=>({id:Number(row.seq),author:row.author,body:row.body,created:row.created,seen:Number(row.seen)===1}));
  };

  async function support(ctx,body){
    const id=ctx.uid;
    if(!ctx.read){
      const message=text(body.body,1000,true);
      if(!message)return fail(400,'Напишите сообщение до 1000 знаков.');
      const [size]=await run(q('SELECT COUNT(*) AS n FROM murr_messages WHERE thread=?',id));
      if(Number(size.results[0].n)>=500)return fail(429,'В этой переписке слишком много сообщений. Напишите нам позже.');
      const label=ctx.owner?'Администратор':ctx.user?ctx.user.login:'Гость '+id.slice(-6);
      await run(q("INSERT INTO murr_messages (thread,author,label,body,created) VALUES (?,'user',?,?,?)",id,label,message,new Date().toISOString()));
    }
    const opened=!ctx.read||ctx.url.searchParams.get('open')==='1';
    const messages=await thread(id,opened?'staff':'');
    return ok({messages,unread:messages.filter(item=>item.author==='staff'&&!item.seen).length});
  }

  async function desk(ctx,body){
    if(!ctx.owner)return fail(401,'Войдите в Murr ещё раз.');
    const id=ctx.read?ctx.url.searchParams.get('thread'):body.thread;
    if(id===null||id===undefined){
      const [list]=await run(q('SELECT m.thread,m.body,m.created,m.author,'+
        "(SELECT COUNT(*) FROM murr_messages u WHERE u.thread=m.thread AND u.author='user' AND u.seen=0) AS unread,"+
        "(SELECT l.label FROM murr_messages l WHERE l.thread=m.thread AND l.author='user' ORDER BY l.seq DESC LIMIT 1) AS label "+
        'FROM murr_messages m WHERE m.seq IN (SELECT MAX(seq) FROM murr_messages GROUP BY thread) ORDER BY m.seq DESC LIMIT 200'));
      return ok({threads:list.results.map(row=>({thread:row.thread,last:row.body,created:row.created,author:row.author,
        unread:Number(row.unread),label:row.label||'Покупатель'}))});
    }
    if(typeof id!=='string'||!/^(guest|user)-[a-f0-9]{32}$|^murr-owner$/.test(id))return fail(400,'Переписка не найдена.');
    if(!ctx.read){
      const message=text(body.body,1000,true);
      if(!message)return fail(400,'Напишите ответ до 1000 знаков.');
      const [made]=await run(q("INSERT INTO murr_messages (thread,author,body,created) SELECT ?,'staff',?,? WHERE EXISTS (SELECT 1 FROM murr_messages WHERE thread=?)",
        id,message,new Date().toISOString(),id));
      if(made.meta.changes!==1)return fail(404,'Переписка не найдена.');
    }
    const messages=await thread(id,'user');
    let buyer=null;
    if(id.startsWith('user-')){
      const [found]=await run(q('SELECT login,name,contact FROM murr_users WHERE id=?',id.slice(5)));
      buyer=found.results[0]||null;
    }
    return ok({thread:id,messages,buyer:buyer?{login:buyer.login,name:buyer.name,contact:buyer.contact}:null});
  }

  // Rates: how many euros and rubles one USDT buys. Dollars are shown one to one.
  let raw=null,markup=0,refreshing=null;
  const pinned=(()=>{
    const pairs=Object.fromEntries(fixed.split(',').map(part=>part.trim().split('=')).filter(pair=>pair.length===2).map(([key,value])=>[key.trim().toUpperCase(),Number(value)]));
    return valid(pairs)?{EUR:pairs.EUR,RUB:pairs.RUB,at:null,source:'MURR_FX_FIXED'}:null;
  })();
  function valid(pair){return !!pair&&['EUR','RUB'].every(code=>Number.isFinite(pair[code])&&pair[code]>sane[code][0]&&pair[code]<sane[code][1])}
  const sources=[
    ['CoinGecko','https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=eur,rub',data=>({EUR:data?.tether?.eur,RUB:data?.tether?.rub})],
    ['open.er-api.com','https://open.er-api.com/v6/latest/USD',data=>({EUR:data?.rates?.EUR,RUB:data?.rates?.RUB})]
  ];
  async function refresh(){
    if(pinned)return true;
    if(refreshing)return refreshing;
    refreshing=(async()=>{
      for(const [source,address,pick] of sources){
        try{
          const res=await fetch(address,{headers:{accept:'application/json'},signal:AbortSignal.timeout(8000)});
          if(!res.ok)continue;
          const pair=pick(await res.json());
          if(!valid(pair))continue;
          raw={EUR:pair.EUR,RUB:pair.RUB,at:new Date().toISOString(),source};
          await run(q('INSERT INTO murr_settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value','fx',JSON.stringify(raw)));
          return true;
        }catch{}
      }
      console.error('Курс валют обновить не удалось. '+(raw?'Действует прежний курс.':'Цены показываются только в долларах.'));
      return false;
    })().finally(()=>{refreshing=null});
    return refreshing;
  }
  async function start(){
    const [saved]=await run(q('SELECT key,value FROM murr_settings'));
    for(const row of saved.results){
      try{
        if(row.key==='markup'){const value=Number(row.value);if(value>=0&&value<=100)markup=value}
        if(row.key==='fx'){const value=JSON.parse(row.value);if(valid(value))raw=value}
      }catch{}
    }
    if(pinned)return;
    if(!raw||Date.now()-Date.parse(raw.at)>HOUR)refresh();
    setInterval(refresh,HOUR).unref();
  }
  const base=()=>pinned||raw;
  const priced=value=>Math.round(value*(1+markup/100)*1e6)/1e6;
  function fx(){
    const now=base();
    return now?{rates:{USD:1,EUR:priced(now.EUR),RUB:priced(now.RUB)},updated:now.at}:{rates:{USD:1},updated:null};
  }
  function currencyFor(country){
    const code=String(country||'').toUpperCase();
    if(!base())return 'USD';
    return CIS.has(code)?'RUB':EUROPE.has(code)?'EUR':'USD';
  }
  async function rates(ctx,body){
    if(!ctx.owner)return fail(401,'Войдите в Murr ещё раз.');
    if(!ctx.read){
      if(body.refresh===true){if(!await refresh())return fail(502,'Источник курса не ответил. Действует прежний курс.')}
      else{
        const value=Number(body.markup);
        if(typeof body.markup!=='number'||!(value>=0&&value<=100)||Math.round(value*10)!==value*10)return fail(400,'Наценка: от 0 до 100 процентов, с шагом 0,1.');
        await run(q('INSERT INTO murr_settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value','markup',String(value)));
        markup=value;
      }
    }
    const now=base();
    return ok({markup,source:now?.source||'',updated:now?.at||null,pinned:!!pinned,market:now?{EUR:now.EUR,RUB:now.RUB}:null,rates:fx().rates});
  }

  async function handle(ctx){
    const {path,method}=ctx;
    let body={};
    if(!ctx.read){
      if(method!=='POST')return fail(405,'Метод не поддерживается.');
      if((ctx.req.headers['content-type']||'').split(';')[0].trim().toLowerCase()!=='application/json')return fail(415,'Отправьте данные в формате JSON.');
      try{body=JSON.parse(ctx.body.toString('utf8'))}catch{return fail(400,'Не удалось прочитать данные запроса.')}
      if(!body||typeof body!=='object'||Array.isArray(body))return fail(400,'Не удалось прочитать данные запроса.');
    }
    try{
      if(path==='/api/support')return await support(ctx,body);
      if(path==='/api/admin/support')return await desk(ctx,body);
      if(path==='/api/admin/fx')return await rates(ctx,body);
      if(path==='/api/admin/users')return await users(ctx,body);
      if(ctx.read)return fail(405,'Метод не поддерживается.');
      if(path==='/api/account/register')return await register(ctx,body);
      if(path==='/api/account/login')return await signIn(ctx,body);
      if(path==='/api/account/logout')return await signOut(ctx);
      if(path==='/api/account/profile')return await profile(ctx,body);
      return await changePassword(ctx,body);
    }catch(err){
      if(err.busy)return fail(503,'Сервис занят. Повторите через несколько секунд.');
      throw err;
    }
  }
  return {owns:path=>paths.has(path),identify,handle,fx,currencyFor,start};
}
