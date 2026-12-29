// Customer accounts, the support chat and currency rates for the public storefront.
// Everything here answers JSON under /api/account, /api/support, /api/messages, /api/reach and the owner-only /api/admin/{support,fx,users}.
import {HEARD} from './visits.mjs';
import {messageNumber,paymentIntent,cryptoIntent} from './payment-request.mjs';
import {cryptoSupport} from './crypto-request.mjs';
import {randomBytes,timingSafeEqual,scrypt,createHash} from 'node:crypto';
import {promisify} from 'node:util';

// Buyer passwords: scrypt with the cost stored next to each hash, so it can be raised later without locking anyone out.
// A hash without a prefix comes from the first release and is replaced at that buyer's next sign-in.
const KDF={N:32768,r:8,p:3},LEGACY={N:16384,r:8,p:1};
const stretch=promisify(scrypt);
const derive=(password,salt,cost=KDF)=>stretch(password,salt,32,{N:cost.N,r:cost.r,p:cost.p,maxmem:256*cost.N*cost.r});
const pack=hex=>'s1$'+Math.log2(KDF.N)+'$'+KDF.r+'$'+KDF.p+'$'+hex;
const unpack=stored=>{
  const parts=/^s1\$(\d{2})\$(\d{1,2})\$(\d{1,2})\$([a-f0-9]{64})$/.exec(stored);
  if(!parts)return {cost:LEGACY,hex:/^[a-f0-9]{64}$/.test(stored)?stored:'',current:false};
  const cost={N:2**Number(parts[1]),r:Number(parts[2]),p:Number(parts[3])};
  return {cost,hex:parts[4],current:cost.N===KDF.N&&cost.r===KDF.r&&cost.p===KDF.p};
};
const sha=text=>createHash('sha256').update(text).digest('hex');
// Belarus is left out on purpose: its visitors see dollars, like the rest of the world.
const CIS=new Set('RU KZ KG AM AZ MD TJ UZ TM'.split(' '));
const EUROPE=new Set(('AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE '+
  'IS NO LI CH GB AD MC SM VA AL BA ME MK RS XK UA').split(' '));
const RESERVED=new Set(['admin','administrator','murr','support','root','owner','guest']);
const MONTH=30*24*3600*1000,TEN=600000,HOUR=3600000,DAY=24*HOUR;
const sane={EUR:[0.3,3],RUB:[20,1000]};
const paths=new Set(['/api/account/register','/api/account/login','/api/account/logout','/api/account/profile',
  '/api/account/password','/api/support','/api/messages','/api/reach','/api/admin/support','/api/admin/fx','/api/admin/users','/api/admin/assistant','/api/admin/telegram','/api/admin/balance']);

const ok=(body,cookies=[])=>({status:200,body,cookies});
const fail=(status,error)=>({status,body:{error},cookies:[]});
// Plain text only. Line breaks are kept in chat messages and dropped elsewhere.
const text=(value,limit,multiline=false)=>{
  if(typeof value!=='string')return null;
  const clean=value.normalize('NFC').replace(/\r\n?/g,'\n').trim();
  if(clean.length>limit||(multiline?/[\u0000-\u0009\u000b-\u001f\u007f]/:/[\u0000-\u001f\u007f<>]/).test(clean))return null;
  return clean;
};

export function createShop({DB,secure,fixed='',log=()=>{},assistant=null,notifier=null,reach=null}){
  const q=(sql,...args)=>args.length?DB.prepare(sql).bind(...args):DB.prepare(sql);
  const run=(...statements)=>DB.batch(statements);
  const crypto=cryptoSupport({DB,q,run,notifier});
  const cookieName=(secure?'__Host-':'')+'murr-user';
  const cookie=(value,ttl)=>cookieName+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+ttl+(secure?'; Secure':'');
  const readCookie=req=>(req.headers.cookie||'').split(';').map(part=>part.trim()).find(part=>part.startsWith(cookieName+'='))?.slice(cookieName.length+1)||'';

  // Attempt counters live in memory. A restart forgets them, which only shortens a lockout.
  const marks=new Map();
  const over=(key,limit)=>{const mark=marks.get(key);return !!mark&&mark.until>Date.now()&&mark.count>=limit};
  const hit=(key,span)=>{
    const now=Date.now();let mark=marks.get(key);
    if(!mark||mark.until<=now){
      // A full table drops its oldest entry. It is never emptied, which would reset every lockout at once.
      if(!mark&&marks.size>=40000)marks.delete(marks.keys().next().value);
      mark={count:0,until:now+span};marks.set(key,mark);
    }
    mark.count++;
  };
  const seen=new Map();
  setInterval(()=>{
    const now=Date.now();
    for(const [key,mark] of marks)if(mark.until<=now)marks.delete(key);
    for(const [key,entry] of seen)if(entry.until<=now)seen.delete(key);
  },60000).unref();

  let hashing=0;
  async function seal(password,salt,cost=KDF){
    if(hashing>=3)throw Object.assign(Error('busy'),{busy:true});
    hashing++;
    try{return (await derive(password,salt,cost)).toString('hex')}finally{hashing--}
  }
  // Compare a password with a stored hash, using the cost that hash was made with.
  async function matches(password,salt,stored){
    const {cost,hex,current}=unpack(stored);
    const got=await seal(password,salt,cost);
    return {ok:!!hex&&timingSafeEqual(Buffer.from(got,'hex'),Buffer.from(hex,'hex')),current};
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
      q('UPDATE cabinet_orders SET user_id=?, customer=? WHERE user_id=? AND NOT EXISTS '+
        '(SELECT 1 FROM cabinet_orders held WHERE held.user_id=? AND held.request_id=cabinet_orders.request_id)',uid,login,guest,uid),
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
    // The answer is optional, so an unknown one never stops a registration.
    const heard=typeof body.heard==='string'&&Object.hasOwn(HEARD,body.heard)?HEARD[body.heard][1]:'';
    const id=randomBytes(16).toString('hex'),salt=randomBytes(16).toString('hex');
    const hash=pack(await seal(password,salt));
    const [made]=await run(q('INSERT INTO murr_users (id,login,salt,hash,created,heard) VALUES (?,?,?,?,?,?) ON CONFLICT(login) DO NOTHING',
      id,login,salt,hash,new Date().toISOString(),heard));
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
    // Ten wrong passwords close this login for the address that sent them, not for its owner elsewhere.
    // The per-login ceiling is higher and only slows a guess spread over many addresses.
    const here='try@'+login+'|'+ctx.ip;
    if(over('try:'+ctx.ip,20)||over(here,10)||over('try@'+login,50)){
      log('buyer-login-blocked ip='+ctx.ip+' login='+login);
      return fail(429,'Слишком много попыток. Попробуйте позже.');
    }
    const [found]=await run(q('SELECT id,salt,hash FROM murr_users WHERE login=?',login));
    const user=found.results[0];
    // An unknown login costs the same work as a wrong password.
    const check=user?await matches(password,user.salt,user.hash):(await seal(password,'0'.repeat(32)),{ok:false});
    if(!check.ok){hit('try:'+ctx.ip,TEN);hit(here,TEN);hit('try@'+login,TEN);return wrong()}
    if(!check.current){
      const salt=randomBytes(16).toString('hex');
      await run(q('UPDATE murr_users SET salt=?, hash=? WHERE id=?',salt,pack(await seal(password,salt)),user.id));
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
    const next=passwordOf(body.next),key='pw:'+ctx.user.key;
    if(!next)return fail(400,'Новый пароль: от 8 до 128 знаков.');
    if(over(key,10))return fail(429,'Слишком много попыток. Попробуйте позже.');
    const [found]=await run(q('SELECT salt,hash FROM murr_users WHERE id=?',ctx.user.id));
    const user=found.results[0],current=passwordOf(body.current);
    if(!user||!current||!(await matches(current,user.salt,user.hash)).ok){
      hit(key,TEN);return fail(401,'Текущий пароль не подошёл.');
    }
    const salt=randomBytes(16).toString('hex');
    await run(q('UPDATE murr_users SET salt=?, hash=? WHERE id=?',salt,pack(await seal(next,salt)),ctx.user.id),
      q('DELETE FROM murr_sessions WHERE user_id=? AND token<>?',ctx.user.id,ctx.user.key),
      // Signed-out browsers stop getting notifications. The buyer's own browser signs up again by itself.
      q('DELETE FROM murr_push WHERE user_id=?',ctx.user.id));
    forget(ctx.user.id);
    return ok({});
  }

  // The owner sees buyers and can hand out a one-time password when one is forgotten.
  async function users(ctx,body){
    if(!ctx.owner)return fail(401,'Войдите в Murr ещё раз.');
    if(ctx.read){
      const [list]=await run(q('SELECT u.login,u.name,u.contact,u.created,u.source,u.campaign,u.heard,'+
        '(SELECT CAST(COALESCE(SUM(l.amount_cents),0) AS BIGINT) FROM murr_ledger l WHERE l.user_id=u.id) AS balance,'+
        "(SELECT COUNT(*) FROM cabinet_orders o WHERE o.user_id='user-'||u.id) AS orders,"+
        '(SELECT COUNT(*) FROM murr_receipts r WHERE r.user_id=u.id) AS receipts,'+
        "(SELECT COUNT(*) FROM murr_receipts r WHERE r.user_id=u.id AND r.seen=0) AS fresh FROM murr_users u ORDER BY u.created DESC LIMIT 500"));
      return ok({users:list.results.map(row=>({login:row.login,name:row.name,contact:row.contact,created:row.created,source:row.source,campaign:row.campaign,heard:row.heard,orders:Number(row.orders),receipts:Number(row.receipts),fresh:Number(row.fresh),
        balance:Number(row.balance)/100}))});
    }
    const login=loginOf(body.login);
    const [found]=await run(q('SELECT id FROM murr_users WHERE login=?',login));
    const user=found.results[0];
    if(!user)return fail(404,'Покупатель не найден.');
    const password=randomBytes(9).toString('base64url'),salt=randomBytes(16).toString('hex');
    await run(q("UPDATE murr_users SET salt=?, hash=?, telegram='' WHERE id=?",salt,pack(await seal(password,salt)),user.id),
      q('DELETE FROM murr_sessions WHERE user_id=?',user.id),q('DELETE FROM murr_push WHERE user_id=?',user.id));
    forget(user.id);
    log('owner-reset-buyer-password login='+login);
    return ok({login,password});
  }

  // The team rates an assistant reply or replaces its text from the Telegram chat.
  async function rate(seq,value){
    const [done]=await run(q("UPDATE murr_messages SET rating=? WHERE seq=? AND author='staff' AND label LIKE 'bot%'",value>0?1:-1,seq));
    return done.meta.changes===1;
  }
  // The buyer has already read the assistant's answer, so a correction is a new message from the shop.
  // The old answer stays as it was and is marked as corrected.
  async function edit(seq,body){
    const message=text(body,1000,true);
    if(!message)return {ok:false,error:'Нужен текст до 1000 знаков.'};
    const [added,,source]=await run(
      q("INSERT INTO murr_messages (thread,author,label,body,created) SELECT thread,'staff','',?,? FROM murr_messages WHERE seq=? AND author='staff' AND label LIKE 'bot%'",
        message,new Date().toISOString(),seq),
      q("UPDATE murr_messages SET label='bot-fixed' WHERE seq=? AND author='staff' AND label LIKE 'bot%'",seq),
      q('SELECT thread FROM murr_messages WHERE seq=?',seq));
    const told=source.results[0]?.thread||'';
    if(added.meta.changes===1&&told.startsWith('user-'))reach?.reply(told.slice(5),message);
    return added.meta.changes===1?{ok:true}:{ok:false,error:'Ответ не найден.'};
  }

  const thread=async(id,read,team=false)=>{
    const statements=[];
    if(read)statements.push(q('UPDATE murr_messages SET seen=1 WHERE thread=? AND author=? AND seen=0',id,read));
    // Only the private conversation joins payment contacts. No contact data
    // enters the team bot, chat previews, generic message storage or assistant.
    statements.push(q('SELECT m.seq,m.author,m.label,m.body,m.created,m.seen,m.rating,c.email,c.telegram,c.country '+
      'FROM murr_messages m LEFT JOIN murr_crypto_requests c ON c.message_seq=m.seq AND c.thread=m.thread '+
      'WHERE m.thread=? ORDER BY m.seq DESC LIMIT 200',id));
    const rows=(await run(...statements)).at(-1).results.reverse();
    // bot marks a reply written by the automatic assistant rather than by a person from the shop.
    // The rating is the team's own mark. Buyers never receive it.
    return rows.map(row=>({id:Number(row.seq),author:row.author,bot:row.author==='staff'&&row.label.startsWith('bot'),
      corrected:row.author==='staff'&&row.label==='bot-fixed',created:row.created,
      body:row.email?'Заявка на оплату №'+row.seq+'\n'+row.body+(row.country?'\nСтрана счёта — '+row.country:'')+
        '\nПочта — '+row.email+'\nTelegram — '+row.telegram:row.body,
      seen:Number(row.seen)===1,...(team?{rating:Number(row.rating)}:{})}));
  };

  // Reading marks the shop's messages as seen only for the site's own page, never for a link followed from elsewhere.
  const opens=ctx=>{
    const from=ctx.req.headers['sec-fetch-site'];
    return !ctx.read||(ctx.url.searchParams.get('open')==='1'&&(!from||from==='same-origin'));
  };
  const waiting=list=>list.filter(item=>item.author==='staff'&&!item.seen).length;
  // Both SQL adapters keep a batch on one connection. Read this INSERT's own
  // message ID before commit, never MAX(seq) from a possibly concurrent post.
  async function saveBuyerMessage(id,label,message,direct=false){
    const intent=paymentIntent(message);
    const insert=q("INSERT INTO murr_messages (thread,author,label,body,created) VALUES (?,'user',?,?,?)",id,label,message,new Date().toISOString());
    if(intent){
      const seq=DB.dialect==='postgres'?"SELECT currval(pg_get_serial_sequence('murr_messages','seq')) AS seq":"SELECT last_insert_rowid() AS seq";
      const [,saved]=await run(insert,q(seq));
      notifier?.payment?.(Number(saved.results[0].seq),intent,/^(?:тест|test)\s+murr(?:\s|$)/i.test(message));
      return true;
    }
    // Keep details sent immediately after a payment request in the owner's
    // inbox. An ordinary follow-up must not echo them to the chat or the model.
    const [context]=await run(q('SELECT body,author,label FROM murr_messages WHERE thread=? ORDER BY seq DESC LIMIT 200',id),insert);
    for(const entry of context.results){
      if(entry.author==='staff'&&!entry.label.startsWith('bot'))break;
      if(entry.author==='user'&&paymentIntent(entry.body))return true;
    }
    notifier?.asked(label,message,direct);
    return false;
  }
  // A buyer's second conversation: the shop's own messages about orders and verification. It needs an account.
  // It is a thread of its own, so the automatic assistant neither reads nor answers it.
  // write() also takes what a buyer sends to the Telegram bot. It returns the refusal, or null when the text was stored.
  async function write(user,body){
    const id='direct-'+user.id,message=text(body,1000,true);
    if(!message)return fail(400,'Напишите сообщение до 1000 знаков.');
    const [recent]=await run(q("SELECT COUNT(*) AS n FROM murr_messages WHERE thread=? AND author='user' AND created>?",id,new Date(Date.now()-DAY).toISOString()));
    if(Number(recent.results[0].n)>=200)return fail(429,'Слишком много сообщений за сутки. Напишите нам позже.');
    await saveBuyerMessage(id,user.login,message,true);
    return null;
  }
  async function direct(ctx,body){
    if(!ctx.user)return fail(403,'Войдите в аккаунт, чтобы открыть сообщения.');
    const id='direct-'+ctx.user.id;
    if(!ctx.read){const refused=await write(ctx.user,body.body);if(refused)return refused}
    const messages=await thread(id,opens(ctx)?'staff':'');
    return ok({messages,unread:waiting(messages)});
  }

  async function support(ctx,body){
    const id=ctx.uid;
    // The assistant answers buyers. The owner testing the chat from the storefront gets no automatic reply.
    let helper=!!assistant&&assistant.active()&&!ctx.owner;
    let receipt;
    if(!ctx.read){
      const structured=Object.hasOwn(body,'crypto');
      const message=text(body.body,1000,true);
      if((structured||cryptoIntent(message))&&(!ctx.user||ctx.owner))return fail(403,'Для оплаты в USDT войдите в аккаунт покупателя или зарегистрируйтесь.');
      if(structured&&Object.keys(body).length!==1)return fail(400,'Проверьте форму заявки.');
      if(!structured&&!message)return fail(400,'Напишите сообщение до 1000 знаков.');
      const [size]=await run(q("SELECT COUNT(*) AS n,SUM(CASE WHEN author='user' AND created>? THEN 1 ELSE 0 END) AS recent FROM murr_messages WHERE thread=?",
        new Date(Date.now()-DAY).toISOString(),id));
      if(Number(size.results[0].recent||0)>=200)return fail(429,'Слишком много сообщений за сутки. Напишите нам позже.');
      // Every guest cookie starts a conversation of its own, so one address may open twenty a day.
      if(!Number(size.results[0].n)&&!ctx.user&&!ctx.owner){
        if(over('thread:'+ctx.ip,20)){
          log('support-thread-limit ip='+ctx.ip);
          return fail(429,'С этого адреса сегодня открыто слишком много обращений. Создайте аккаунт или напишите завтра.');
        }
        hit('thread:'+ctx.ip,DAY);
      }
      const label=ctx.owner?'Администратор':ctx.user?ctx.user.login:'Гость '+id.slice(-6);
      if(structured){
        receipt=await crypto.request(ctx,body.crypto);
        if(receipt.error)return fail(receipt.status,receipt.error);
        helper=false;
      }else if(ctx.owner){
        await run(q("INSERT INTO murr_messages (thread,author,label,body,created) VALUES (?,'user',?,?,?)",id,label,message,new Date().toISOString()));
        if(!paymentIntent(message))notifier?.asked(label,message);
      }else if(await saveBuyerMessage(id,label,message))helper=false;
      if(helper)assistant.wake(id,label);
    }
    const messages=await thread(id,opens(ctx)?'staff':'');
    // The site polls this address, so it also learns here about new messages in the other conversation.
    let inbox=0;
    if(ctx.user){
      const [fresh]=await run(q("SELECT COUNT(*) AS n FROM murr_messages WHERE thread=? AND author='staff' AND seen=0",'direct-'+ctx.user.id));
      inbox=Number(fresh.results[0].n);
    }
    return ok({messages,unread:waiting(messages),inbox,assistant:helper,...receipt});
  }

  async function desk(ctx,body){
    if(!ctx.owner)return fail(401,'Войдите в Murr ещё раз.');
    let id=ctx.read?ctx.url.searchParams.get('thread'):body.thread;
    // Resolve only after owner authentication. The stable message number
    // follows the conversation when a guest creates a Murr account.
    if(ctx.read&&ctx.url.searchParams.has('message')){
      const params=ctx.url.searchParams;
      const seq=messageNumber(params.get('message'));
      if(!seq||params.getAll('message').length!==1||id!==null||params.has('login'))return fail(400,'Проверьте номер сообщения.');
      const [match]=await run(q("SELECT thread FROM murr_messages WHERE seq=? AND author='user' AND thread<>'murr-owner'",seq));
      id=match.results[0]?.thread;
      if(!id)return fail(404,'Сообщение не найдено.');
    }
    // The owner opens the conversation with a buyer by login, before anyone has written in it.
    const wanted=ctx.read?ctx.url.searchParams.get('login'):null;
    if(wanted!==null){
      const [found]=await run(q('SELECT id FROM murr_users WHERE login=?',loginOf(wanted)));
      if(!found.results[0])return fail(404,'Покупатель не найден.');
      id='direct-'+found.results[0].id;
    }
    if(id===null||id===undefined){
      const [list]=await run(q('SELECT m.thread,m.body,m.created,m.author,m.label AS tag,'+
        "(SELECT COUNT(*) FROM murr_messages u WHERE u.thread=m.thread AND u.author='user' AND u.seen=0) AS unread,"+
        "(SELECT l.label FROM murr_messages l WHERE l.thread=m.thread AND l.author='user' ORDER BY l.seq DESC LIMIT 1) AS label,"+
        "(SELECT b.login FROM murr_users b WHERE m.thread LIKE 'direct-%' AND b.id=substr(m.thread,8)) AS buyer "+
        'FROM murr_messages m WHERE m.seq IN (SELECT MAX(seq) FROM murr_messages GROUP BY thread) ORDER BY m.seq DESC LIMIT 200'));
      return ok({threads:list.results.map(row=>({thread:row.thread,last:row.body,created:row.created,author:row.author,bot:row.author==='staff'&&String(row.tag).startsWith('bot'),
        unread:Number(row.unread),label:row.buyer||row.label||'Покупатель'}))});
    }
    if(typeof id!=='string'||!/^(guest|user|direct)-[a-f0-9]{32}$|^murr-owner$/.test(id))return fail(400,'Переписка не найдена.');
    if(!ctx.read){
      const message=text(body.body,1000,true);
      if(!message)return fail(400,'Напишите ответ до 1000 знаков.');
      // In support the shop only answers. In a buyer's messages it may write first.
      const first=id.startsWith('direct-');
      const [made]=await run(q("INSERT INTO murr_messages (thread,author,body,created) SELECT ?,'staff',?,? WHERE EXISTS "+
        (first?'(SELECT 1 FROM murr_users WHERE id=?)':'(SELECT 1 FROM murr_messages WHERE thread=?)'),
        id,message,new Date().toISOString(),first?id.slice(7):id));
      if(made.meta.changes!==1)return fail(404,'Переписка не найдена.');
      if(first)reach?.message(id.slice(7),message);else if(id.startsWith('user-'))reach?.reply(id.slice(5),message);
    }
    const messages=await thread(id,'user',true);
    let buyer=null;
    if(/^(user|direct)-/.test(id)){
      const [found]=await run(q('SELECT login,name,contact,telegram,(SELECT COUNT(*) FROM murr_push p WHERE p.user_id=murr_users.id) AS browsers FROM murr_users WHERE id=?',id.slice(id.indexOf('-')+1)));
      buyer=found.results[0]||null;
    }
    return ok({thread:id,messages,buyer:buyer?{login:buyer.login,name:buyer.name,contact:buyer.contact,telegram:!!buyer.telegram,browsers:Number(buyer.browsers)}:null});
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
  // An automatic update may move a rate by at most 15 percent. A larger jump waits for the owner to press refresh.
  const steady=pair=>!raw||Date.now()-Date.parse(raw.at)>7*DAY||['EUR','RUB'].every(code=>Math.abs(pair[code]/raw[code]-1)<=0.15);
  async function refresh(force=false){
    if(pinned)return true;
    if(refreshing)return refreshing;
    refreshing=(async()=>{
      for(const [source,address,pick] of sources){
        try{
          const res=await fetch(address,{headers:{accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(8000)});
          if(!res.ok)continue;
          const pair=pick(await res.json());
          if(!valid(pair))continue;
          if(!force&&!steady(pair)){log('fx-jump-ignored source='+source+' EUR='+pair.EUR+' RUB='+pair.RUB);continue}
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
    await crypto.start();
    const [saved]=await run(q('SELECT key,value FROM murr_settings'));
    for(const row of saved.results){
      try{
        if(row.key==='markup'){const value=Number(row.value);if(value>=0&&value<=100)markup=value}
        if(row.key==='fx'){const value=JSON.parse(row.value);if(valid(value))raw=value}
      }catch{}
    }
    if(pinned)return;
    if(!raw||Date.now()-Date.parse(raw.at)>HOUR)refresh();
    setInterval(()=>refresh(),HOUR).unref();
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
      if(body.refresh===true){if(!await refresh(true))return fail(502,'Источник курса не ответил. Действует прежний курс.')}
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

  async function helperSettings(ctx,body){
    if(!ctx.owner)return fail(401,'Войдите в Murr ещё раз.');
    if(!assistant)return fail(404,'Автоответчик недоступен.');
    if(ctx.read)return ok(await assistant.state());
    const change={};
    if(body.enabled!==undefined){if(typeof body.enabled!=='boolean')return fail(400,'Укажите, включён ли автоответчик.');change.enabled=body.enabled}
    if(body.notes!==undefined){
      if(typeof body.notes!=='string'||body.notes.length>4000)return fail(400,'Сведения для помощника: до 4000 знаков.');
      change.notes=body.notes;
    }
    return ok(await assistant.configure(change));
  }

  // The owner credits a buyer's balance after receiving a payment, or takes a wrong amount back. Amounts are in USDT.
  async function balance(ctx,body){
    if(!ctx.owner)return fail(401,'Войдите в Murr ещё раз.');
    const login=loginOf(ctx.read?ctx.url.searchParams.get('login'):body.login);
    const [found]=await run(q('SELECT id,login FROM murr_users WHERE login=?',login));
    const user=found.results[0];
    if(!user)return fail(404,'Покупатель не найден.');
    if(!ctx.read){
      const cents=Math.round(Number(body.amount)*100),note=text(body.note??'',200);
      if(typeof body.amount!=='number'||!Number.isFinite(body.amount)||!cents||Math.abs(cents)>10000000||Math.abs(body.amount*100-cents)>1e-6){
        return fail(400,'Сумма: от 0,01 до 100 000 USDT, с точностью до цента. Для списания укажите её со знаком минус.');
      }
      if(note===null)return fail(400,'Комментарий: до 200 знаков, без переносов строк.');
      // A deduction never takes the balance below zero.
      const [done]=await run(q("INSERT INTO murr_ledger (user_id,amount_cents,kind,order_id,note,created) SELECT ?,?,?,'',?,? WHERE "+
        '(SELECT CAST(COALESCE(SUM(amount_cents),0) AS BIGINT) FROM murr_ledger WHERE user_id=?)+?>=0',
        user.id,cents,cents>0?'topup':'adjust',note,new Date().toISOString(),user.id,cents));
      if(done.meta.changes!==1)return fail(422,'На балансе меньше, чем вы списываете.');
      log('owner-balance login='+user.login+' amount='+(cents/100));
      if(cents>0)reach?.funded(user.id,cents/100);
    }
    const [sum,rows]=await run(
      q('SELECT CAST(COALESCE(SUM(amount_cents),0) AS BIGINT) AS cents FROM murr_ledger WHERE user_id=?',user.id),
      q('SELECT amount_cents,kind,order_id,note,created FROM murr_ledger WHERE user_id=? ORDER BY seq DESC LIMIT 50',user.id));
    return ok({login:user.login,balance:Number(sum.results[0].cents)/100,
      history:rows.results.map(row=>({amount:Number(row.amount_cents)/100,kind:row.kind,order:row.order_id,note:row.note,created:row.created}))});
  }

  async function teamChat(ctx,body){
    if(!ctx.owner)return fail(401,'Войдите в Murr ещё раз.');
    if(!notifier)return fail(404,'Уведомления недоступны.');
    const view=()=>ok({...notifier.state(),found:notifier.find()});
    if(ctx.read)return view();
    if(!notifier.configured)return fail(400,'Бот не подключён.');
    const linked=notifier.state();
    try{
      if(body.test===true){if(!linked.chat)return fail(400,'Сначала выберите беседу.');await notifier.test();return view()}
      if(body.digest===true){if(!linked.chat)return fail(400,'Сначала выберите беседу.');await notifier.digest(true);return view()}
      if(body.chat===null){if(linked.pinned)return fail(400,'Беседа задана переменной TELEGRAM_CHAT_ID.');await notifier.forget();return view()}
      if(typeof body.chat==='string'){
        if(linked.pinned)return fail(400,'Беседа задана переменной TELEGRAM_CHAT_ID.');
        const picked=notifier.find().find(item=>item.id===body.chat);
        if(!picked)return fail(404,'Беседа не найдена. Добавьте бота в беседу и обновите список.');
        await notifier.choose(picked.id,picked.title);return view();
      }
    }catch(err){return fail(502,'Telegram ответил ошибкой: '+String(err.message).slice(0,160))}
    return fail(400,'Неизвестное действие.');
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
      if(path==='/api/messages')return await direct(ctx,body);
      if(path==='/api/reach')return reach?await reach.handle(ctx,body):fail(404,'Уведомления недоступны.');
      if(path==='/api/admin/support')return await desk(ctx,body);
      if(path==='/api/admin/fx')return await rates(ctx,body);
      if(path==='/api/admin/users')return await users(ctx,body);
      if(path==='/api/admin/assistant')return await helperSettings(ctx,body);
      if(path==='/api/admin/telegram')return await teamChat(ctx,body);
      if(path==='/api/admin/balance')return await balance(ctx,body);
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
  return {owns:path=>paths.has(path),identify,handle,fx,currencyFor,start,rate,edit,write};
}
