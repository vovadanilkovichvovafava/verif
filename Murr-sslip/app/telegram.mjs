// The shop's team chat in Telegram: new orders, support messages and the assistant's replies arrive there.
// From the chat the team moves an order along, rates an assistant reply or corrects it, and gets an evening list of open orders.
// It stays off until TELEGRAM_BOT_TOKEN is set. Team actions work only in the chosen chat.
// Private chats with the bot belong to buyers and are handled in reach.mjs.
import {messageNumber,paymentTitle} from './payment-request.mjs';

const GAP=1100;
const clip=(value,limit)=>String(value??'').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,'').slice(0,limit);
const number=value=>value.toLocaleString('ru-RU').replace(/[\u00a0\u202f]/g,' ');
const amount=(value,currency)=>currency==='RUB'?number(value)+' ₽':(currency==='EUR'?'€':'$')+number(value);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const short=id=>String(id).slice(0,8).toUpperCase();
// The team's words for an order's three outcomes, and the shop statuses behind them.
const moves={w:['working','В работе'],d:['issued','Готово'],x:['cancelled','Отказ']};
const keys=(id,...codes)=>({inline_keyboard:[codes.map(code=>({text:moves[code][1],callback_data:'o:'+code+':'+id}))]});
const votes=(seq,mine=0)=>({inline_keyboard:[[{text:mine>0?'👍 учтено':'👍',callback_data:'r:+:'+seq},{text:mine<0?'👎 учтено':'👎',callback_data:'r:-:'+seq}]]});

export function createNotifier({DB,token='',chat='',base,site,zone='Europe/Moscow',hour=22,actions={},log=()=>{}}){
  const q=(sql,...args)=>args.length?DB.prepare(sql).bind(...args):DB.prepare(sql);
  const run=(...statements)=>DB.batch(statements);
  // The token leaves this process only for Telegram, over HTTPS. The local address is for tests.
  const address=(()=>{try{const url=new URL(base);return url.protocol==='https:'||url.hostname==='127.0.0.1'?url.href.replace(/\/$/,''):''}catch{return ''}})();
  const configured=/^\d+:[\w-]{10,}$/.test(token)&&!!address;
  if(token&&!configured)log('telegram-off reason='+(address?'TELEGRAM_BOT_TOKEN-format':'TELEGRAM_API_URL-must-be-https'));
  const pinned=/^-?\d{1,20}$/.test(chat.trim())?chat.trim():'';
  let target=pinned?{id:pinned,title:''}:null;
  let sentDay='',name='',trouble='',troubleLogged=0;
  const queue=[],known=new Map();
  let draining=false,lastFailure=0;
  const letters=[];
  let mailing=false;
  const save=(name,value)=>run(q('INSERT INTO murr_settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',name,value));

  async function call(method,payload,wait=15000){
    const res=await fetch(address+'/bot'+token+'/'+method,{method:'POST',redirect:'error',signal:AbortSignal.timeout(wait),
      headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
    let data={};try{data=JSON.parse((await res.text()).slice(0,1000000))}catch{}
    if(!res.ok||!data.ok)throw Object.assign(Error(clip(data.description||'status '+res.status,160)),{status:res.status,wait:Number(data.parameters?.retry_after)||0});
    return data.result;
  }

  // Messages go out one at a time with a pause, which keeps a busy hour inside Telegram's limits for a chat.
  async function drain(){
    if(draining)return;
    draining=true;
    try{
      while(queue.length&&target){
        const {text,markup,recipient}=queue[0];
        if(recipient&&target.id!==recipient){queue.shift();continue}
        try{await call('sendMessage',{chat_id:target.id,text,disable_web_page_preview:true,...(markup?{reply_markup:markup}:{})});queue.shift()}
        catch(err){
          if(err.status===429&&err.wait<=60){await sleep((err.wait||1)*1000);continue}
          queue.shift();
          if(Date.now()-lastFailure>60000){lastFailure=Date.now();log('telegram-failed '+clip(err.message,160))}
        }
        await sleep(GAP);
      }
    }finally{draining=false}
  }
  function notify(text,markup,recipient){
    if(!configured||!target)return;
    if(queue.length>=200){queue.shift();log('telegram-queue-full')}
    queue.push({text:clip(text,3900),markup,recipient});
    drain();
  }

  // Buyers have a queue of their own, so a busy team chat does not hold them up and they cannot crowd the team out.
  async function post(){
    if(mailing)return;
    mailing=true;
    try{
      while(letters.length){
        const {chat,text,markup}=letters[0];
        try{await call('sendMessage',{chat_id:chat,text,disable_web_page_preview:true,...(markup?{reply_markup:markup}:{})})}
        catch(err){
          if(err.status===429&&err.wait<=60){await sleep((err.wait||1)*1000);continue}
          // The buyer blocked the bot or deleted the chat, so the link is dropped.
          if(err.status===403)await actions.gone?.(chat);
          else log('telegram-buyer-failed '+clip(err.message,160));
        }
        letters.shift();
        await sleep(60);
      }
    }finally{mailing=false}
  }
  function direct(chat,text,markup){
    if(!configured)return;
    if(letters.length>=2000){letters.shift();log('telegram-buyer-queue-full')}
    letters.push({chat:String(chat),text:clip(text,3900),markup});
    post();
  }

  const where=part=>site+'/admin#'+part;
  function payment(seq,intent,test=false){
    const title=paymentTitle(intent);
    if(!title||!messageNumber(seq)||!target?.id.startsWith('-'))return;
    const prefix=test?'🧪 ТЕСТ Murr · заявка на оплату №':'💳 Заявка на оплату №';
    const note=test?'Проверка уведомлений. Заказ не оформлять.':'Оплата не подтверждена. Согласуйте сумму с клиентом.';
    notify(prefix+seq+'\n'+title+'\n'+note+'\n'+
      site+'/admin?message='+seq+'#support',undefined,target.id);
  }
  const line=o=>'№ '+short(o.id)+' · '+clip(o.customer,60)+' · '+o.items.map(item=>clip(item.name,60)+' × '+item.qty).join(', ')+' · '+number(o.total)+' USDT';
  const order=o=>o.auto?notify('⚡ Автовыдача, заказ № '+short(o.id)+'\nПокупатель: '+clip(o.customer,60)+'\n'+
    o.items.map(item=>clip(item.name,60)+' × '+item.qty).join('\n')+'\nСумма: '+number(o.total)+' USDT, '+(o.paid?'оплачено с баланса':'не оплачено')+(o.source?'\nОткуда: '+clip(o.source,150):'')+'\nФайлы уже у покупателя, делать ничего не нужно.')
    :notify((o.renews?'🔁 Продление, заявка № ':'🛒 Новая заявка № ')+short(o.id)+(o.renews?'\nПродлевает заявку № '+short(o.renews):'')+'\nПокупатель: '+clip(o.customer,60)+'\n'+
    o.items.map(item=>clip(item.name,60)+' × '+item.qty).join('\n')+'\nСумма: '+number(o.total)+' USDT'+
    (o.currency&&o.currency!=='USD'?' · покупатель видит '+amount(o.shown,o.currency):'')+'\nОплата: '+(o.paid?'с баланса, '+number(o.paid)+' USDT':'не оплачена')+(o.source?'\nОткуда: '+clip(o.source,150):'')+'\n'+where('orders'),keys(o.id,'w','d','x'));
  const receipt=login=>notify('📄 Новый чек от покупателя · '+clip(login,60)+'\n'+where('users'));
  const asked=(label,body,direct=false)=>notify((direct?'✉️ Сообщение из кабинета · ':'💬 Обращение · ')+clip(label,60)+'\n'+clip(body,1000)+'\n'+where('support'));
  // The tag at the end ties a reply in the chat to the message it corrects.
  const answered=(label,body,handover,seq)=>notify((handover?'🙋 Помощник передал вопрос оператору · ':'🤖 Автоответ · ')+clip(label,60)+'\n'+clip(body,1000)+
    '\n\nЧтобы уточнить, ответьте на это сообщение: покупатель получит ваш текст отдельным сообщением. #m'+seq,votes(seq));
  let lastSilence=0;
  const silent=(label,reason)=>{
    if(Date.now()-lastSilence<600000)return;
    lastSilence=Date.now();
    notify('⚠️ Помощник не ответил · '+clip(label,60)+'\nПричина: '+clip(reason,160)+'\nОбращение ждёт оператора. '+where('support'));
  };

  // The evening list: every order still in work, and how many new ones nobody has taken yet.
  async function digest(force=false){
    const orders=await actions.orders();
    const working=orders.filter(o=>o.status==='working'),fresh=orders.filter(o=>o.status==='new').length;
    if(!working.length&&!fresh&&!force)return false;
    notify('🕙 Заказы в работе: '+working.length+(working.length?'\n'+working.slice(0,40).map(line).join('\n'):'')+
      (working.length>40?'\n…и ещё '+(working.length-40):'')+'\nНовых, которые ещё никто не взял: '+fresh+'\n'+where('orders'));
    return true;
  }
  const clock=()=>{
    const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'})
      .formatToParts(new Date()).map(part=>[part.type,part.value]));
    return {day:parts.year+'-'+parts.month+'-'+parts.day,hour:Number(parts.hour)};
  };
  async function tick(){
    if(!target)return;
    const now=clock();
    if(now.hour<hour||sentDay===now.day)return;
    sentDay=now.day;
    try{await save('tg_digest',now.day);await digest()}catch(err){log('telegram-digest-failed '+clip(err.message,160))}
  }

  const who=from=>clip([from?.first_name,from?.last_name].filter(Boolean).join(' ')||from?.username||'участник',60);
  const ack=(id,text)=>call('answerCallbackQuery',{callback_query_id:id,text:clip(text,190)}).catch(()=>{});
  async function pressed(press){
    const message=press.message,data=String(press.data||'');
    if(data==='b:orders'&&message?.chat?.type==='private'){await ack(press.id,'');return actions.pressed?.(String(message.chat.id))}
    if(!message||String(message.chat?.id)!==target.id)return ack(press.id,'Эта беседа не подключена к магазину.');
    const rate=/^r:([+-]):(\d{1,15})$/.exec(data),move=/^o:([wdx]):([0-9a-f-]{36})$/.exec(data);
    if(rate){
      const value=rate[1]==='+'?1:-1;
      if(!await actions.rate(Number(rate[2]),value))return ack(press.id,'Ответ не найден.');
      await call('editMessageReplyMarkup',{chat_id:target.id,message_id:message.message_id,reply_markup:votes(rate[2],value)}).catch(()=>{});
      log('telegram-rated message='+rate[2]+' value='+value+' by='+who(press.from));
      return ack(press.id,value>0?'Оценка 👍 сохранена.':'Оценка 👎 сохранена.');
    }
    if(move){
      const [status,name]=moves[move[1]];
      const result=await actions.move(move[2],status);
      if(!result.ok)return ack(press.id,result.error);
      const text=clip(String(message.text||'').replace(/\n\nСтатус: [^\n]*$/,''),3800)+'\n\nСтатус: '+name+' · '+who(press.from);
      await call('editMessageText',{chat_id:target.id,message_id:message.message_id,text,disable_web_page_preview:true,
        ...(status==='working'?{reply_markup:keys(move[2],'d','x')}:{})}).catch(()=>{});
      log('telegram-order order='+short(move[2])+' status='+status+' by='+who(press.from));
      return ack(press.id,'Заказ № '+short(move[2])+': '+name+'.');
    }
    return ack(press.id,'Неизвестное действие.');
  }
  // A reply to one of the bot's assistant messages replaces that answer for the buyer.
  async function replied(message){
    const tag=/#m(\d{1,15})\s*$/.exec(String(message.reply_to_message?.text||''));
    if(!tag||!message.reply_to_message.from?.is_bot||typeof message.text!=='string')return;
    const outcome=await actions.edit(Number(tag[1]),message.text);
    log('telegram-edited message='+tag[1]+' ok='+outcome.ok+' by='+who(message.from));
    await call('sendMessage',{chat_id:target.id,reply_to_message_id:message.message_id,
      text:outcome.ok?'✏️ Уточнение отправлено покупателю отдельным сообщением.':'Не получилось: '+outcome.error}).catch(()=>{});
  }
  async function handle(update){
    const seen=update.my_chat_member?.chat||update.message?.chat,own=seen?.type==='private';
    // A buyer's private chat is never offered as the team's chat. Until a team chat is chosen, an unknown one may be the owner's.
    const offered=own?!target&&!/^\/start [a-f0-9]{32}$/.test(update.message?.text||'')&&!await actions.buyer?.(String(seen.id)):['group','supergroup'].includes(seen?.type);
    if(offered){
      const before=known.get(String(seen.id));
      // An update without a title keeps the name already known for that chat.
      const title=seen.title||[seen.first_name,seen.last_name].filter(Boolean).join(' ')||before?.title||(seen.type==='private'?'Личный чат':'Беседа');
      const entry={id:String(seen.id),title:clip(title,120),type:seen.type};
      if(!before||before.title!==entry.title){
        if(!before&&known.size>=50)known.delete(known.keys().next().value);
        known.set(entry.id,entry);
        // Kept in the database, so a restart does not lose the chats the bot has already seen.
        await save('tg_known',JSON.stringify([...known.values()])).catch(()=>{});
      }
    }
    if(update.callback_query)return target||update.callback_query.data==='b:orders'?pressed(update.callback_query):undefined;
    if(own&&update.message&&actions.talk&&await actions.talk(String(seen.id),update.message.text,target?.id===String(seen.id)))return;
    if(!target)return;
    if(update.message&&String(update.message.chat?.id)===target.id&&update.message.reply_to_message)return replied(update.message);
  }
  // Long polling: the bot asks Telegram for news, so the site needs no address open to Telegram.
  async function listen(){
    let offset=0;
    for(;;){
      try{
        const updates=await call('getUpdates',{offset,timeout:25,allowed_updates:['message','my_chat_member','callback_query']},40000);
        trouble='';
        if(!name)await call('getMe',{}).then(me=>{name=clip(me.username,64)}).catch(()=>{});
        for(const update of updates){
          offset=update.update_id+1;
          try{await handle(update)}catch(err){log('telegram-update-failed '+clip(err.message,160))}
        }
      }catch(err){
        // 409 means something else receives this bot's updates: another copy of the app during a deploy, another program, or a webhook.
        trouble=clip(err.message,160);
        if(Date.now()-troubleLogged>600000){troubleLogged=Date.now();log('telegram-updates-failed '+trouble)}
        await sleep(err.status===409?20000:5000);
      }
    }
  }

  async function start(){
    if(!configured)return;
    const [saved]=await run(q("SELECT key,value FROM murr_settings WHERE key IN ('tg_chat','tg_digest','tg_known')"));
    for(const row of saved.results){
      if(row.key==='tg_digest')sentDay=row.value;
      if(row.key==='tg_known'){
        try{for(const entry of JSON.parse(row.value))if(/^-?\d{1,20}$/.test(String(entry.id)))known.set(String(entry.id),{id:String(entry.id),title:clip(entry.title,120),type:clip(entry.type,20)})}catch{}
      }
      if(row.key==='tg_chat'&&!pinned){
        try{const value=JSON.parse(row.value);if(value&&/^-?\d{1,20}$/.test(String(value.id)))target={id:String(value.id),title:clip(value.title,120)}}catch{}
      }
    }
    call('getMe',{}).then(me=>{name=clip(me.username,64)},err=>{trouble=clip(err.message,160);log('telegram-getme-failed '+trouble)});
    listen();
    setInterval(tick,20000).unref();
  }
  const state=()=>({configured,chat:target?{id:target.id,title:target.title}:null,pinned:!!pinned,hour,zone,name,trouble});
  const find=()=>[...known.values()];
  async function choose(id,title){
    const next={id:String(id),title:clip(title,120)};
    // The first message proves the bot can write there before the choice is kept.
    await call('sendMessage',{chat_id:next.id,text:'✅ Murr подключён. Сюда будут приходить новые заявки, обращения в поддержку и ответы помощника. В '+hour+':00 придёт список заказов в работе.'});
    target=next;
    await save('tg_chat',JSON.stringify(next));
    return state();
  }
  async function forget(){
    target=null;queue.length=0;
    await run(q("DELETE FROM murr_settings WHERE key='tg_chat'"));
    return state();
  }
  async function test(){
    await call('sendMessage',{chat_id:target.id,text:'🔔 Проверка уведомлений Murr. Всё работает.'});
    return state();
  }
  // The SEO report is time-bound and pinned to the owner's approved team.
  // Never enqueue it for delivery to whichever chat is active later. A timeout
  // is ambiguous, so let its daily scheduler record it without a blind retry.
  async function sendSeoDigest(expected,text,inWindow){
    const same=()=>configured&&target&&target.id===expected&&typeof inWindow==='function'&&inWindow();
    if(!same()||typeof text!=='string'||!text.trim()||text.length>3900)return false;
    if(!pinned){
      const [saved]=await run(q("SELECT value FROM murr_settings WHERE key='tg_chat'"));
      let current;
      try{current=JSON.parse(saved.results[0]?.value)}catch{return false}
      if(String(current?.id)!==expected||!same())return false;
    }
    const result=await call('sendMessage',{chat_id:expected,text,disable_web_page_preview:true});
    return String(result?.chat?.id)===expected;
  }
  return {configured,start,state,find,choose,forget,test,digest,order,asked,receipt,payment,answered,silent,direct,sendSeoDigest};
}
