// How the shop reaches a buyer who has left the site: browser notifications, and a private chat with the shop's Telegram bot.
// In that chat the bot also shows the buyer's orders and passes their text on to the shop.
import {randomBytes} from 'node:crypto';
import {deliver,newKeys,publicKey,sound,trusted} from './push.mjs';

const HALF_HOUR=30*60*1000,DEVICES=10;
const statusName={new:'Новая, скоро возьмём в работу',working:'В работе',issued:'Выдано',cancelled:'Отменено'};
const clip=(value,limit)=>String(value??'').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,'').slice(0,limit);
const short=id=>String(id).slice(0,8).toUpperCase();
const number=value=>value.toLocaleString('ru-RU').replace(/[\u00a0\u202f]/g,' ');
const ok=body=>({status:200,body,cookies:[]});
const fail=(status,error)=>({status,body:{error},cookies:[]});

export function createReach({DB,site,local=false,notifier=null,actions={},log=()=>{}}){
  const q=(sql,...args)=>args.length?DB.prepare(sql).bind(...args):DB.prepare(sql);
  const run=(...statements)=>DB.batch(statements);
  const contact=site.startsWith('https:')?site:'mailto:test@example.com';
  let keys=null;
  async function start(){
    // Two copies of the app may start together during a deploy. The first stored pair wins for both.
    const [,saved]=await run(q("INSERT INTO murr_settings (key,value) VALUES ('push_keys',?) ON CONFLICT(key) DO NOTHING",JSON.stringify(newKeys())),
      q("SELECT value FROM murr_settings WHERE key='push_keys'"));
    keys=JSON.parse(saved.results[0].value);
  }
  const bot=()=>notifier?.configured?notifier.state().name:'';
  const state=()=>({key:keys?publicKey(keys):'',bot:bot()});

  // One-time codes tie a Telegram chat to the account that asked for the link. They live in memory for half an hour.
  const codes=new Map(),held=new Map();
  function invite(user){
    const now=Date.now();
    for(const [code,entry] of codes)if(entry.until<=now){codes.delete(code);held.delete(entry.user)}
    const mine=held.get(user);
    if(mine&&codes.get(mine).until-now>HALF_HOUR/3)return mine;
    if(mine)codes.delete(mine);
    if(codes.size>=5000){const [code,entry]=codes.entries().next().value;codes.delete(code);held.delete(entry.user)}
    const code=randomBytes(16).toString('hex');
    codes.set(code,{user,until:now+HALF_HOUR});held.set(user,code);
    return code;
  }

  // /api/reach: a signed-in buyer adds or removes this browser, asks for a Telegram link, or unlinks the chat.
  async function handle(ctx,body){
    if(!ctx.user)return fail(403,'Войдите в аккаунт, чтобы включить уведомления.');
    if(ctx.read)return fail(405,'Метод не поддерживается.');
    const id=ctx.user.id;
    if(body.subscribe){
      const {endpoint,keys:pair}=body.subscribe;
      if(typeof endpoint!=='string'||!trusted(endpoint,local)||!sound(pair||{})){
        let host='';try{host=new URL(endpoint).hostname}catch{}
        log('push-refused host='+clip(host,80));
        return fail(400,'Этот браузер не поддерживает уведомления сайта. Подключите Telegram.');
      }
      await run(
        q('INSERT INTO murr_push (endpoint,user_id,p256dh,auth,created) VALUES (?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET '+
          'user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth',endpoint,id,pair.p256dh,pair.auth,new Date().toISOString()),
        q('DELETE FROM murr_push WHERE user_id=? AND endpoint NOT IN (SELECT endpoint FROM murr_push WHERE user_id=? ORDER BY created DESC LIMIT '+DEVICES+')',id,id));
      // The first notification shows the buyer at once that it works.
      if(body.hello===true)push(id,{title:'Уведомления включены',body:'Напишем сюда, когда что-то изменится по заказу.',path:'orders'},endpoint);
      return ok({});
    }
    if(typeof body.unsubscribe==='string'){await run(q('DELETE FROM murr_push WHERE user_id=? AND endpoint=?',id,body.unsubscribe));return ok({})}
    if(body.telegram===true){
      const name=bot();
      return name?ok({url:'https://t.me/'+name+'?start='+invite(id)}):fail(503,'Бот в Telegram сейчас недоступен.');
    }
    if(body.telegram===false){await run(q("UPDATE murr_users SET telegram='' WHERE id=?",id));return ok({})}
    return fail(400,'Неизвестное действие.');
  }

  async function push(user,{title,body,path},only=''){
    const [found]=await run(q('SELECT endpoint,p256dh,auth FROM murr_push WHERE user_id=?',user));
    await Promise.all(found.results.filter(sub=>!only||sub.endpoint===only).map(async sub=>{
      try{
        const status=await deliver(sub,{title,body,path},keys,contact);
        if(status===404||status===410)await run(q('DELETE FROM murr_push WHERE endpoint=?',sub.endpoint));
        else if(status>=300)log('push-failed host='+new URL(sub.endpoint).hostname+' status='+status);
      }catch(err){log('push-failed host='+new URL(sub.endpoint).hostname+' '+clip(err.message,100))}
    }));
  }
  // Tells a buyer something in every channel they turned on. A push shows on a locked screen, so it never carries the shop's own text.
  // message.quiet keeps it out of push: the buyer has just done it on the site.
  function tell(user,message){
    if(!user||!keys)return;
    (async()=>{
      const [found]=await run(q('SELECT telegram FROM murr_users WHERE id=?',user));
      const chat=found.results[0]?.telegram;
      if(chat&&notifier?.configured)notifier.direct(chat,(message.telegram||message.title+'\n'+message.body)+'\n'+site+'/#'+message.path);
      if(!message.quiet)await push(user,message);
    })().catch(err=>log('reach-failed '+clip(err.message,120)));
  }
  const message=(user,text)=>tell(user,{title:'Новое сообщение от Murr',body:'Откройте кабинет, чтобы прочитать и ответить.',path:'messages',
    telegram:'✉️ Сообщение от магазина\n'+text+'\n\nОтветить можно прямо здесь.'});
  const reply=(user,text)=>tell(user,{title:'Поддержка Murr ответила',body:'Откройте сайт, чтобы прочитать ответ.',path:'support',telegram:'💬 Ответ поддержки\n'+text});
  const funded=(user,value)=>tell(user,{title:'Баланс пополнен',body:'Зачислено '+number(value)+' USDT.',path:'profile',telegram:'💰 Баланс пополнен: '+number(value)+' USDT'});
  const placed=o=>tell(o.user,{quiet:true,path:'orders',telegram:(o.auto?'📎 Заказ № '+short(o.id)+' выдан. Файлы лежат в заказе на сайте.':'🛒 Заказ № '+short(o.id)+' принят. Напишем сюда, когда статус изменится.')});
  function changed(o){
    const n='Заказ № '+short(o.id),text=o.message?'\nСообщение магазина: '+o.message:'';
    const title=!o.moved?n+': новое сообщение':o.status==='working'?n+' в работе':o.status==='issued'?n+' выдан':n+' отменён';
    const body=o.moved&&o.status==='cancelled'&&o.paid?'Деньги вернулись на баланс.':'Подробности в личном кабинете.';
    tell(o.user,{title,body,path:'orders',telegram:'📦 '+title+(o.moved&&o.status==='cancelled'&&o.paid?'\nДеньги вернулись на баланс.':'')+text});
  }

  // ---- the buyer's side of the bot
  const menu={inline_keyboard:[[{text:'📦 Мои заказы',callback_data:'b:orders'}]]};
  const ORDERS="SELECT id,items,message,(CASE WHEN status='cancelled' THEN 'cancelled' ELSE progress END) AS progress FROM cabinet_orders WHERE user_id=? ";
  const row=o=>{
    const items=JSON.parse(o.items);
    return '№ '+short(o.id)+' · '+items.map(item=>clip(item.name,60)+(item.qty>1?' × '+item.qty:'')).join(', ')+'\nСтатус: '+statusName[o.progress]+
      (items[0].auto?'\nФайлы лежат в заказе на сайте.':o.message?'\nСообщение магазина: '+clip(o.message,500):'');
  };
  async function overview(user){
    const [found]=await run(q(ORDERS+'ORDER BY created DESC LIMIT 5','user-'+user));
    return found.results.length?'📦 Последние заказы\n\n'+found.results.map(row).join('\n\n')+'\n\n'+site+'/#orders':'Заказов пока нет. Каталог: '+site;
  }
  const buyer=async chat=>(await run(q('SELECT id,login FROM murr_users WHERE telegram=?',chat)))[0].results[0]||null;
  const gone=chat=>run(q("UPDATE murr_users SET telegram='' WHERE telegram=?",chat)).catch(()=>{});
  const rates=new Map();
  // Twenty actions a minute from one chat. Anything above is dropped without an answer.
  function calm(chat){
    const now=Date.now();let mark=rates.get(chat);
    if(!mark||mark.until<=now){if(rates.size>=20000)rates.clear();mark={count:0,until:now+60000};rates.set(chat,mark)}
    return ++mark.count<=20;
  }
  const HOWTO='Это бот магазина Murr. Чтобы следить за заказом, откройте кабинет на сайте и нажмите «Следить в Telegram»: '+site+'/#profile';
  // Handles a private chat with the bot. Returns false when the message is not a buyer's business.
  // team is true for the private chat the owner chose for the shop's own notices: there only commands count.
  async function talk(chat,text,team=false){
    const linking=/^\/start ([a-f0-9]{32})$/.exec(text||'');
    if(team&&!linking&&!/^\/(orders|stop)\b/.test(text||''))return false;
    if(!calm(chat))return true;
    const say=(words,markup)=>notifier.direct(chat,words,markup);
    if(linking){
      const entry=codes.get(linking[1]);
      if(!entry||entry.until<=Date.now()){say('Ссылка устарела. Откройте кабинет на сайте и нажмите «Следить в Telegram» ещё раз: '+site+'/#profile');return true}
      codes.delete(linking[1]);held.delete(entry.user);
      const done=await run(q("UPDATE murr_users SET telegram='' WHERE telegram=? AND id<>?",chat,entry.user),
        q('UPDATE murr_users SET telegram=? WHERE id=?',chat,entry.user),q('SELECT login FROM murr_users WHERE id=?',entry.user));
      log('buyer-telegram-linked login='+done[2].results[0]?.login);
      say('✅ Готово, это чат аккаунта '+done[2].results[0]?.login+'.\nСюда придут статусы заказов и сообщения магазина. Напишите вопрос прямо здесь, и мы ответим.\nОтключить: /stop',menu);
      return true;
    }
    const user=await buyer(chat);
    if(!user){say(HOWTO);return true}
    if(/^\/stop\b/.test(text||'')){await gone(chat);say('Уведомления в Telegram отключены. Включить снова можно в профиле на сайте.');return true}
    if(/^\/(start|orders|help)\b/.test(text||'')){say(await overview(user.id),menu);return true}
    if(typeof text!=='string'||!text.trim()){say('Пока принимаем только текст. Опишите вопрос словами.');return true}
    // An order number gets that order. Any other text goes to the shop, with the current state on top when it asks about an order.
    const asked=/(?:^|[^0-9a-z])([0-9a-f]{8})(?![0-9a-z])/i.exec(text);
    let head='';
    if(asked){
      const [found]=await run(q(ORDERS+'AND id LIKE ? LIMIT 1','user-'+user.id,asked[1].toLowerCase()+'-%'));
      if(found.results[0])head=row(found.results[0]);
      if(head&&text.replace(/[№#\s]/g,'').length===8){say(head,menu);return true}
    }else if(/заказ|заявк|статус|готов|когда/i.test(text)){
      const [found]=await run(q(ORDERS+"AND status<>'cancelled' AND progress IN ('new','working') ORDER BY created DESC LIMIT 3",'user-'+user.id));
      head=found.results.map(row).join('\n\n');
    }
    const refused=await actions.write(user,text);
    say((head?head+'\n\n':'')+(refused||'Передали ваш вопрос магазину. Ответ придёт сюда.'),head?menu:undefined);
    return true;
  }
  async function pressed(chat){
    if(!calm(chat))return;
    const user=await buyer(chat);
    notifier.direct(chat,user?await overview(user.id):HOWTO,user?menu:undefined);
  }
  return {start,state,handle,message,reply,funded,placed,changed,talk,pressed,gone,buyer};
}
