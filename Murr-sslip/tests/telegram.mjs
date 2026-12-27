// The team chat in Telegram, checked against local stand-ins for the Telegram and OpenRouter APIs. No real token is used.
// SQLite by default. TEST_DATABASE_URL runs the same checks against an empty PostgreSQL database.
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:http';
const dir=mkdtempSync(tmpdir()+'/murr-telegram-');
const origin='http://127.0.0.1:14776',password=randomUUID(),token='123456:TEST-'+randomUUID(),team='-100555';
const env={...process.env,PUBLIC_ORIGIN:origin,PORT:'14776',DATA_DIR:dir,MURR_PASSWORD:password,MURR_STOREFRONT:'public',MURR_FX_FIXED:'EUR=0.9,RUB=90',
 TELEGRAM_BOT_TOKEN:token,TELEGRAM_API_URL:'http://127.0.0.1:14777',OPENROUTER_API_KEY:'test-key',OPENROUTER_URL:'http://127.0.0.1:14778/api/v1'};
delete env.DATABASE_URL;delete env.TELEGRAM_CHAT_ID;delete env.TELEGRAM_DIGEST_HOUR;
if(process.env.TEST_DATABASE_URL)env.DATABASE_URL=process.env.TEST_DATABASE_URL;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const read=async req=>{const chunks=[];for await(const chunk of req)chunks.push(chunk);return JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}')};

// Telegram: records what the bot sends and hands it the updates the test queues.
const sent=[],edits=[],acks=[],pending=[],prompts=[];
let serial=100,updateId=1;
const telegram=createServer(async(req,res)=>{
 const body=await read(req),method=req.url.split('/').pop();
 const reply=(result,code=200)=>{res.writeHead(code,{'content-type':'application/json'});res.end(JSON.stringify(code===200?{ok:true,result}:result))};
 if(!req.url.startsWith('/bot'+token+'/'))return reply({ok:false,description:'Unauthorized'},401);
 if(method==='getUpdates'){
  for(let i=0;i<10&&!pending.some(item=>item.update_id>=(body.offset||0));i++)await pause(50);
  return reply(pending.filter(item=>item.update_id>=(body.offset||0)));
 }
 if(method==='sendMessage'){const message={message_id:++serial,...body};sent.push(message);return reply({message_id:message.message_id,chat:{id:body.chat_id},text:body.text})}
 if(method==='getMe')return reply({id:123456,is_bot:true,username:'murr_test_bot'});
 if(method==='answerCallbackQuery'){acks.push(body);return reply(true)}
 if(method==='editMessageText'||method==='editMessageReplyMarkup'){edits.push({method,...body});return reply(true)}
 reply({ok:false,description:'Not Found'},404);
});
telegram.listen(14777,'127.0.0.1');
const provider=createServer(async(req,res)=>{
 prompts.push(await read(req));
 res.writeHead(200,{'content-type':'application/json'});
 res.end(JSON.stringify({choices:[{message:{role:'assistant',content:'Claude Pro стоит 20 USDT в месяц.'}}],usage:{prompt_tokens:900,completion_tokens:20}}));
});
provider.listen(14778,'127.0.0.1');
await Promise.all([once(telegram,'listening'),once(provider,'listening')]);
const push=update=>pending.push({update_id:updateId++,...update});
const press=(data,message,from='Анна',chat=team)=>push({callback_query:{id:'cb'+updateId,from:{first_name:from},data,message:{message_id:message.message_id,chat:{id:Number(chat)},text:message.text}}});

let server,output='';
const start=async()=>{
 server=spawn(process.execPath,['container.mjs'],{env,stdio:['ignore','pipe','inherit']});
 server.stdout.on('data',chunk=>{output+=chunk});
 const line=await once(server.stdout,'data');assert.match(line.toString(),/ready/);
};
const stop=async()=>{if(server&&server.exitCode===null){server.kill('SIGTERM');await once(server,'exit')}};
let seat=10;
function browser(){
 const jar=new Map(),address='192.0.2.'+(seat++);
 return async function call(path,code=200,body,form){
  const post=body!==undefined;
  const res=await fetch(origin+path,{method:post?'POST':'GET',redirect:'manual',body:post?(form?body:JSON.stringify(body)):undefined,
   headers:{cookie:[...jar].map(([k,v])=>k+'='+v).join('; '),'cf-connecting-ip':address,...(post?{origin,'content-type':form?'application/x-www-form-urlencoded':'application/json'}:{})}});
  for(const line of res.headers.getSetCookie()){const [pair]=line.split(';'),at=pair.indexOf('=');if(pair.slice(at+1))jar.set(pair.slice(0,at),pair.slice(at+1));else jar.delete(pair.slice(0,at))}
  const txt=await res.text();
  assert.equal(res.status,code,path+' '+res.status+' '+txt.slice(0,160));
  try{return JSON.parse(txt)}catch{return txt}
 };
}
// Wait for something to appear, as the team would see it arrive.
async function until(find,what){
 for(let i=0;i<120;i++){const got=await find();if(got)return got;await pause(100)}
 assert.fail('не дождались: '+what);
}
const message=text=>until(()=>sent.find(item=>item.text.includes(text)),text);
const order=(id,total)=>({requestId:randomUUID(),items:[{id,qty:1}],method:'sbp',total});
try{
 await start();
 const owner=browser(),buyer=browser();
 await owner('/login?next=admin',303,'password='+encodeURIComponent(password),true);
 let link=await owner('/api/admin/telegram');
 assert.equal(link.configured,true);assert.equal(link.chat,null);assert.equal(link.hour,22);assert.equal(link.zone,'Europe/Moscow');
 assert.equal(link.name,'murr_test_bot');assert.equal(link.trouble,'');assert.deepEqual(link.found,[]);
 await buyer('/api/admin/telegram',401);
 await owner('/api/admin/telegram',400,{test:true});

 // The bot is added to the team's chat, the owner sees that chat and picks it.
 push({my_chat_member:{chat:{id:Number(team),title:'Murr · команда',type:'supergroup'}}});
 link=await until(async()=>{const now=await owner('/api/admin/telegram');return now.found.length?now:null},'беседа в списке');
 assert.deepEqual(link.found,[{id:team,title:'Murr · команда',type:'supergroup'}]);
 await owner('/api/admin/telegram',404,{chat:'-42'});
 link=await owner('/api/admin/telegram',200,{chat:team});
 assert.deepEqual(link.chat,{id:team,title:'Murr · команда'});
 assert.equal(String((await message('Murr подключён')).chat_id),team);

 // A new order arrives with the three buttons. Sending the same request again is not announced twice.
 await buyer('/');await buyer('/api/visit',200,{kind:'open',source:'threads',campaign:'winter'});
 await buyer('/api/account/register',200,{login:'tg_buyer',password:'long-enough-1',heard:'friend'});
 await owner('/api/admin/balance',200,{login:'tg_buyer',amount:500});
 const request=order('cp',20);
 const placed=(await buyer('/api/orders',200,request)).orders[0];
 const card=await message('Новая заявка № '+placed.id.slice(0,8).toUpperCase());
 assert.match(card.text,/Покупатель: tg_buyer\nClaude Pro × 1\nСумма: 20 USDT\nОплата: с баланса, 20 USDT\nОткуда: Threads, winter, со слов клиента: Рекомендация\nhttp:\/\/127\.0\.0\.1:14776\/admin#orders$/);
 assert.deepEqual(card.reply_markup.inline_keyboard[0].map(key=>[key.text,key.callback_data]),
  [['В работе','o:w:'+placed.id],['Готово','o:d:'+placed.id],['Отказ','o:x:'+placed.id]]);
 await buyer('/api/orders',200,request);

 // A press from another chat changes nothing. A press from the team's chat moves the order.
 press('o:w:'+placed.id,card,'Чужой','-777');
 await until(()=>acks.find(item=>item.text.includes('не подключена')),'отказ чужой беседе');
 assert.equal((await buyer('/api/me')).orders[0].status,'new');
 press('o:w:'+placed.id,card);
 await until(()=>acks.find(item=>item.text==='Заказ № '+placed.id.slice(0,8).toUpperCase()+': В работе.'),'подтверждение «В работе»');
 assert.equal((await buyer('/api/me')).orders[0].status,'working');
 const moved=edits.find(item=>item.method==='editMessageText');
 assert.match(moved.text,/\n\nСтатус: В работе · Анна$/);
 assert.deepEqual(moved.reply_markup.inline_keyboard[0].map(key=>key.text),['Готово','Отказ']);

 // The evening list names the order that is still in work.
 const waiting=(await buyer('/api/orders',200,order('cm',100))).orders[0];
 await owner('/api/admin/telegram',200,{digest:true});
 const list=await message('Заказы в работе: 1');
 assert(list.text.includes('№ '+placed.id.slice(0,8).toUpperCase()+' · tg_buyer · '));assert(list.text.includes('Новых, которые ещё никто не взял: 1'));

 // «Готово» closes the order with a message for the buyer. A closed order cannot be refused afterwards.
 press('o:d:'+placed.id,{message_id:card.message_id,text:moved.text},'Борис');
 await until(()=>acks.find(item=>item.text.endsWith(': Готово.')),'подтверждение «Готово»');
 let mine=(await buyer('/api/me')).orders.find(item=>item.id===placed.id);
 assert.equal(mine.status,'issued');assert.equal(mine.message,'Заказ готов.');
 assert.deepEqual(mine.history.map(step=>step.status),['new','working','issued']);
 assert.equal(edits.filter(item=>item.method==='editMessageText').at(-1).reply_markup,undefined);
 press('o:x:'+placed.id,card);
 await until(()=>acks.find(item=>item.text==='Нельзя изменить статус закрытой заявки.'),'отказ для закрытой заявки');
 const second=await message('Новая заявка № '+waiting.id.slice(0,8).toUpperCase());
 press('o:x:'+waiting.id,second);
 await until(()=>acks.find(item=>item.text.endsWith(': Отказ.')),'подтверждение «Отказ»');
 // A refused order returns its money to the buyer's balance. A renewal is announced as one.
 let funds=await buyer('/api/me');
 assert.equal(funds.orders.find(item=>item.id===waiting.id).status,'cancelled');assert.equal(funds.balance,480);
 await buyer('/api/orders',200,{...order('cp',20),renews:placed.id});
 const again=await message('🔁 Продление, заявка № ');
 assert(again.text.includes('Продлевает заявку № '+placed.id.slice(0,8).toUpperCase()));

 // A support message and the assistant's reply both arrive. The reply can be rated and corrected from the chat.
 await buyer('/api/messages',200,{body:'Готов к верификации'});
 assert.match((await message('✉️ Сообщение из кабинета · tg_buyer')).text,/Готов к верификации\nhttp:\/\/127\.0\.0\.1:14776\/admin#support$/);
 await buyer('/api/support',200,{body:'Сколько стоит Claude Pro?'});
 assert.match((await message('💬 Обращение · tg_buyer')).text,/Сколько стоит Claude Pro\?\nhttp:\/\/127\.0\.0\.1:14776\/admin#support$/);
 const auto=await message('🤖 Автоответ · tg_buyer');
 assert(auto.text.includes('Claude Pro стоит 20 USDT в месяц.'));
 const seq=/#m(\d+)$/.exec(auto.text)[1];
 assert.deepEqual(auto.reply_markup.inline_keyboard[0].map(key=>key.callback_data),['r:+:'+seq,'r:-:'+seq]);
 press('r:+:'+seq,auto);
 await until(()=>acks.find(item=>item.text==='Оценка 👍 сохранена.'),'подтверждение оценки');
 const thread=(await owner('/api/admin/support')).threads[0].thread;
 assert.equal((await owner('/api/admin/support?thread='+thread)).messages[1].rating,1);
 assert(!('rating' in (await buyer('/api/support')).messages[1]));
 const marks=await owner('/api/admin/assistant');
 assert.equal(marks.liked,1);assert.equal(marks.disliked,0);
 assert.equal(edits.find(item=>item.method==='editMessageReplyMarkup').reply_markup.inline_keyboard[0][0].text,'👍 учтено');
 press('r:-:'+seq,auto);
 await until(async()=>(await owner('/api/admin/assistant')).disliked===1,'смена оценки');

 push({message:{message_id:900,chat:{id:Number(team),type:'supergroup'},from:{first_name:'Анна'},text:'Claude Pro стоит 20 USDT в месяц, заявку обрабатываем в течение часа.',
  reply_to_message:{message_id:auto.message_id,from:{is_bot:true},text:auto.text}}});
 const fixed=await message('✏️ Уточнение отправлено покупателю');
 assert.equal(fixed.reply_to_message_id,900);
 // The buyer keeps the answer they already read, now marked, and gets the correction as a new unread message from the shop.
 const after=await buyer('/api/support');
 assert.deepEqual(after.messages.map(item=>[item.author,item.bot,item.corrected]),[['user',false,false],['staff',true,true],['staff',false,false]]);
 assert.equal(after.messages[1].body,'Claude Pro стоит 20 USDT в месяц.');
 assert.equal(after.messages[2].body,'Claude Pro стоит 20 USDT в месяц, заявку обрабатываем в течение часа.');
 assert.equal(after.unread,2);assert.equal((await buyer('/api/me')).unread,2);
 assert.equal((await owner('/api/admin/assistant')).today,1);
 // A reply to a message that is not an assistant answer is ignored.
 push({message:{message_id:901,chat:{id:Number(team),type:'supergroup'},from:{first_name:'Анна'},text:'Просто разговор',reply_to_message:{message_id:card.message_id,from:{is_bot:true},text:card.text}}});

 // A payment enquiry goes to the existing team once, only on a real submission.
 // Neither the Telegram card nor the model receives the buyer's details.
 const paymentStart=sent.length,beforePrompts=prompts.length,payer=browser();
 await payer('/api/account/register',200,{login:'quote_buyer',password:'long-enough-2'});
 await payer('/api/support?open=1');
 await payer('/api/support',400,{body:'   ',payment:'claude:regular'});
 const ownerTest=await owner('/api/support',200,{body:'Хочу оплатить ChatGPT'});
 await owner('/api/admin/support?message='+ownerTest.messages.at(-1).id,404);
 const quote='Здравствуйте! Интересует «Claude · Регулярная оплата». Подскажите полную сумму и порядок оплаты. Тариф — Pro, страна выставления счёта — PRIVATE_KEYWORD';
 const offer=await payer('/api/support',200,{body:quote});
 assert.equal(offer.assistant,false);
 const firstId=offer.messages.at(-1).id;
 const notice=async(id,title)=>{
   const card=await message('💳 Заявка на оплату №'+id+'\n');
   assert.equal(String(card.chat_id),team);
   assert.equal(card.text,'💳 Заявка на оплату №'+id+'\n'+title+'\nОплата не подтверждена. Согласуйте сумму с клиентом.\n'+origin+'/admin?message='+id+'#support');
   assert.equal(card.reply_markup,undefined);
   assert.equal(card.disable_web_page_preview,true);
 };
 await notice(firstId,'Claude · Регулярная оплата');
 await payer('/api/admin/support?message='+firstId,401);
 const opened=await owner('/api/admin/support?message='+firstId);
 assert.equal(opened.messages[0].body,quote);
 assert.equal(opened.buyer.login,'quote_buyer');
 assert.equal((await payer('/api/support',200,{body:'Страна выставления счёта PRIVATE_FOLLOWUP'})).assistant,false);
 const refill=await payer('/api/support',200,{body:'Хочу пополнить баланс, PRIVATE_TOPUP'});
 assert.equal(refill.assistant,false);
 await notice(refill.messages.at(-1).id,'Пополнение баланса Murr');
 const direct=await payer('/api/messages',200,{body:'Нужно оплатить ChatGPT разово, PRIVATE_DIRECT'});
 await notice(direct.messages.at(-1).id,'ChatGPT · Единоразовая оплата');
 const account=await payer('/api/me');
 assert.equal(account.balance,0);assert.deepEqual(account.ledger,[]);assert.deepEqual(account.orders,[]);
 assert.equal((await owner('/api/admin/support')).threads.find(t=>t.thread===opened.thread).unread,2);
 await owner('/api/admin/telegram',200,{test:true});
 await message('Проверка уведомлений Murr');
 assert.equal(sent.slice(paymentStart,-1).length,3);
 // A signed-in buyer can request a private USDT quote, never buy at a client-supplied price.
 const visitor=browser();
 const crypto={requestId:randomUUID(),id:'pay-claude-regular',tier:'Pro',renew:false,qty:1,amount:55,
   country:'Польша',email:'PRIVATE_MAIL@example.test',telegram:'@PRIVATE_TG'};
 await visitor('/api/support',403,{crypto});
 await visitor('/api/support',403,{body:'Хочу оплатить Claude через USDT'});
 await owner('/api/support',403,{crypto});
 await payer('/api/support',400,{crypto,body:'лишнее поле'});
 for(const change of [{email:''},{telegram:'@a'},{requestId:'xyz'},{qty:2},{country:''},{tier:'Pro+'},{amount:1.999}])
   await payer('/api/support',400,{crypto:{...crypto,...change}});
 await payer('/api/support',409,{crypto:{...crypto,amount:35}});
 const pair=await Promise.all([payer('/api/support',200,{crypto}),payer('/api/support',200,{crypto})]);
 const number=pair[0].paymentRequest;
 assert(Number.isSafeInteger(number)&&number>0);
 assert.deepEqual(pair.map(r=>r.duplicate).sort(),[false,true]);
 for(const response of pair){
   assert.equal(response.assistant,false);
   assert.equal(response.paymentRequest,number);
   assert.equal(response.messages.filter(m=>m.id===number).length,1);
   const entry=response.messages.at(-1);
   assert.equal(entry.id,number);assert.equal(entry.author,'user');
   for(const phrase of ['№'+number,'Claude Pro','55 USDT',crypto.country,crypto.email,crypto.telegram])
     assert(entry.body.includes(phrase));
 }
 await notice(number,'Claude · Регулярная оплата');
 await payer('/api/support',409,{crypto:{...crypto,email:'different@example.test'}});
 assert.equal((await owner('/api/admin/support?message='+number)).messages.at(-1).body,pair[0].messages.at(-1).body);
 assert.doesNotMatch(JSON.stringify((await owner('/api/admin/support')).threads),/PRIVATE_MAIL|PRIVATE_TG|Польша/);
 assert.doesNotMatch(JSON.stringify(await buyer('/api/support')),/PRIVATE_MAIL|PRIVATE_TG|Польша/);
 assert.deepEqual((await visitor('/api/support')).messages,[]);
 assert.equal((await payer('/api/support',200,{body:'Дополнение PRIVATE_PAYMENT'})).assistant,false);
 const teamQuote={...crypto,requestId:randomUUID(),tier:'Team Standard · за место, от 2',qty:2,amount:128};
 await payer('/api/support',400,{crypto:{...teamQuote,qty:1}});
 const seats=await payer('/api/support',200,{crypto:teamQuote});
 assert.match(seats.messages.at(-1).body,/мест 2.*128 USDT/);
 await notice(seats.paymentRequest,'Claude · Регулярная оплата');
 const renewed=await payer('/api/support',200,{crypto:{...crypto,requestId:randomUUID(),renew:true,amount:35}});
 await notice(renewed.paymentRequest,'Claude · Продление');
 await owner('/api/admin/balance',200,{login:'quote_buyer',amount:3});
 const beforeCart=await payer('/api/me');
 const cart={requestId:randomUUID(),id:'cart',items:[{id:'cp',qty:1}],amount:17,email:crypto.email,telegram:crypto.telegram};
 await payer('/api/support',409,{crypto:{...cart,amount:20}});
 await payer('/api/support',409,{crypto:{...cart,items:[{id:'pay-claude',qty:1}]}});
 await payer('/api/support',400,{crypto:{...cart,items:[...cart.items,...cart.items]}});
 const topup=await payer('/api/support',200,{crypto:cart});
 assert.match(topup.messages.at(-1).body,/20 USDT.*3 USDT.*17 USDT/);
 await notice(topup.paymentRequest,'Пополнение баланса Murr');
 const afterCart=await payer('/api/me');
 assert.equal(afterCart.balance,3);
 assert.deepEqual(afterCart.ledger,beforeCart.ledger);
 assert.deepEqual(afterCart.orders,[]);
 assert.equal(sent.filter(m=>m.text.startsWith('💳 Заявка на оплату №'+number+'\n')).length,1);
 assert.doesNotMatch(output,/PRIVATE_MAIL|PRIVATE_TG|Польша/);
 const probe=await payer('/api/support',200,{body:'ТЕСТ Murr — заявка на оплату Claude, заказ не оформлять'});
 const probeNotice=await message('🧪 ТЕСТ Murr · заявка на оплату №'+probe.messages.at(-1).id);
 assert.equal(String(probeNotice.chat_id),team);
 assert.match(probeNotice.text,/Проверка уведомлений\. Заказ не оформлять\./);
 assert.equal(probe.assistant,false);
 assert.doesNotMatch(JSON.stringify(sent.slice(paymentStart)),/quote_buyer|PRIVATE_/);
 assert.equal(prompts.length,beforePrompts);
 assert(!output.includes(token));
 assert.match(output,/\[telegram\] telegram-order order=[0-9A-F]{8} status=working by=Анна/);

 // The chosen chat survives a restart. Unlinked, the shop sends nothing.
 await stop();await start();
 await owner('/login?next=admin',303,'password='+encodeURIComponent(password),true);
 const retry=await payer('/api/support',200,{crypto});
 assert.equal(retry.paymentRequest,number);assert.equal(retry.duplicate,true);
 assert.equal(retry.messages.find(m=>m.id===number).body,pair[0].messages.at(-1).body);
 assert.deepEqual((await owner('/api/admin/telegram')).chat,{id:team,title:'Murr · команда'});
 // The chats the bot has seen are remembered too, so the owner can pick one again after a restart.
 link=await owner('/api/admin/telegram',200,{chat:null});
 assert.equal(link.chat,null);assert.deepEqual(link.found,[{id:team,title:'Murr · команда',type:'supergroup'}]);
 const quiet=sent.length;
 await buyer('/api/support',200,{body:'Как пополнить баланс?'});
 await buyer('/api/orders',200,order('cp',20));
 await pause(1500);
 assert.equal(sent.length,quiet);
 console.log('PASS team chat link, order notice and buttons, evening list, support and assistant notices, private payment enquiries, rating, correction on '+(env.DATABASE_URL?'PostgreSQL':'SQLite'));
}finally{await stop();telegram.close();provider.close();telegram.closeAllConnections();provider.closeAllConnections();rmSync(dir,{recursive:true,force:true})}
