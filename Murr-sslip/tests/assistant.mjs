// Support assistant through OpenRouter, checked against a local stand-in for the OpenRouter API. No real key is used.
// SQLite by default. TEST_DATABASE_URL runs the same checks against an empty PostgreSQL database.
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {inquiryPrices} from '../app/assistant.mjs';
import {offers} from '../app/offers.mjs';

// The support prompt must not quote the first payment as the price of a renewal.
const pricing={name:'Тариф',note:'Внутреннее примечание',tiers:[
 {name:'А',amount:19.95,first:24.50},{name:'Б',amount:31}
]};
assert.equal(inquiryPrices(pricing),'- Тариф (через поддержку) — А — первый платёж 24,5 USD, продление 19,95 USD. Б — 31 USD.');
assert.match(inquiryPrices({name:'Тариф'}),/цена по запросу/);

const dir=mkdtempSync(tmpdir()+'/murr-assistant-');
const origin='http://127.0.0.1:14774',password=randomUUID(),secret='test-key-'+randomUUID();
const env={...process.env,PUBLIC_ORIGIN:origin,PORT:'14774',DATA_DIR:dir,MURR_PASSWORD:password,MURR_STOREFRONT:'public',MURR_FX_FIXED:'EUR=0.9,RUB=90',
 OPENROUTER_API_KEY:secret,OPENROUTER_URL:'http://127.0.0.1:14775/api/v1'};
delete env.DATABASE_URL;delete env.TELEGRAM_BOT_TOKEN;delete env.OPENROUTER_MODEL;
if(process.env.TEST_DATABASE_URL)env.DATABASE_URL=process.env.TEST_DATABASE_URL;

// The stand-in records what it was sent and answers by the buyer's last words.
const calls=[];
const slowReply=Promise.withResolvers();
const provider=createServer(async(req,res)=>{
 const chunks=[];for await(const chunk of req)chunks.push(chunk);
 const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
 calls.push({path:req.url,auth:req.headers.authorization,body});
 const asked=body.messages.at(-1).content;
 if(asked==='Какие есть тарифы?')await slowReply.promise;
 if(asked.includes('сбой')){res.writeHead(402,{'content-type':'application/json'});return res.end(JSON.stringify({error:{code:402,message:'Insufficient credits'}}))}
 const content=asked.includes('человек')?'Передаю ваш вопрос оператору, он ответит в этом чате.\n[ОПЕРАТОР]':'**Здравствуйте!** Claude Pro стоит 20 USDT в месяц.';
 res.writeHead(200,{'content-type':'application/json'});
 res.end(JSON.stringify({choices:[{message:{role:'assistant',content}}],usage:{prompt_tokens:900,completion_tokens:30}}));
});
provider.listen(14775,'127.0.0.1');await once(provider,'listening');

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
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
// Wait until the chat holds the expected number of messages, as the storefront does after a buyer writes.
async function settled(visitor,count){
 for(let i=0;i<40;i++){const chat=await visitor('/api/support');if(chat.messages.length>=count)return chat;await pause(100)}
 assert.fail('автоответ не пришёл');
}
try{
 await start();
 const owner=browser(),buyer=browser();
 const publicPlans=(await buyer('/api/me')).plans.filter(p=>p.id.includes('chatgpt'));
 assert.deepEqual(publicPlans.map(p=>[p.id,p.tiers[0].name,p.tiers[0].amount]),[
  ['chatgpt','Plus',68],['pay-chatgpt','Plus',63],['pay-chatgpt-regular','Plus',44]
 ]);
 for(const p of publicPlans)assert.ok(p.tiers.every(t=>t.name!=='Go'));
 const publicPrices=await buyer('/prices');
 assert.doesNotMatch(publicPrices,/<th scope="row">Go<\/th>/i);
 assert.equal(publicPrices.match(/<th scope="row">Plus<\/th>/g)?.length,3);
 await owner('/login?next=admin',303,'password='+encodeURIComponent(password),true);
 let desk=await owner('/api/admin/assistant');
 assert.equal(desk.configured,true);assert.equal(desk.enabled,true);assert.equal(desk.model,'qwen/qwen3-235b-a22b-2507');assert.equal(desk.today,0);
 assert.match(desk.notes,/^Заявку обрабатывает оператор/);
 await buyer('/api/admin/assistant',401);

 // A buyer with an order asks a question. The assistant answers in the chat within seconds.
 await buyer('/api/account/register',200,{login:'asker_1',password:'long-enough-1'});
 await owner('/api/admin/balance',200,{login:'asker_1',amount:50});
 const placed=(await buyer('/api/orders',200,{requestId:randomUUID(),items:[{id:'cp',qty:1}],method:'sbp',total:20,currency:'RUB',shown:1800})).orders[0];
 const sent=await buyer('/api/support',200,{body:'Сколько стоит Claude Pro?'});
 assert.equal(sent.assistant,true);assert.equal(sent.messages.length,1);
 let chat=await settled(buyer,2);
 assert.deepEqual(chat.messages.map(item=>[item.author,item.bot]),[['user',false],['staff',true]]);
 assert.equal(chat.messages[1].body,'Здравствуйте! Claude Pro стоит 20 USDT в месяц.');
 assert.equal(chat.unread,1);
 // What OpenRouter received: the key, the model, the shop's rules, live prices and this buyer's own order.
 assert.equal(calls.length,1);
 assert.equal(calls[0].path,'/api/v1/chat/completions');assert.equal(calls[0].auth,'Bearer '+secret);
 assert.equal(calls[0].body.model,'qwen/qwen3-235b-a22b-2507');assert.equal(calls[0].body.max_tokens,400);
 const brief=calls[0].body.messages[0];
 assert.equal(brief.role,'system');
 for(const offer of offers)assert.ok(brief.content.includes(inquiryPrices(offer)),offer.name);
 // Check the actual catalogue in the assistant brief separately from the
 // shop's instructions, which may mention unavailable plans by name.
 const catalogue=brief.content.match(/Товары в каталоге:\n([\s\S]*?)\n\nСведения от владельца магазина:/)?.[1];
 assert.ok(catalogue);
 assert.doesNotMatch(catalogue,/\bGo\b/i);
 assert.match(catalogue,/Подписка ChatGPT \(через поддержку\) — Plus — 68 USD\./);
 assert.match(catalogue,/ChatGPT · Единоразовая оплата \(через поддержку\) — Plus — 63 USD\./);
 assert.match(catalogue,/ChatGPT · Регулярная оплата \(через поддержку\) — Plus — первый платёж 68 USD, продление 44 USD\./);
 // Check the benefit stated in the terms against every published regular tariff.
 const regular=offers.filter(p=>p.regular);
 assert.ok(regular.length);
 for(const offer of regular){
  assert.ok(offer.tiers.length);
  for(const tier of offer.tiers)assert.ok(tier.amount<tier.first,offer.name+' '+tier.name);
 }
 const terms=await buyer('/terms');
 assert.match(terms,/не гарантирует перенос истории переписки/);
 assert.match(brief.content,/Не обещай разблокировку, восстановление чатов или перенос переписки/);
 for(const text of [terms,brief.content]){
  assert.match(text,/бесплатно заменяет его, только если (?:Пользователь|покупатель) регулярно продлевает подписку на этом же аккаунте через Murr/);
  assert.match(text,/Покупка аккаунта, первый платёж при выборе регулярной оплаты и единоразовая оплата сами по себе не дают права на бесплатную замену/);
  assert.match(text,/цена продления ниже первого платежа по тому же тарифу/);
  assert.match(text,/подтверждает каждое продление и его итоговую стоимость отдельно/);
  assert.match(text,/Murr не списывает средства за продление автоматически/);
  assert.match(text,/Для ранее оплаченных заказов сохраняются условия/);
  assert.match(text,/Цены [^.]*каталоге[^.]* окончательны/);
  assert.doesNotMatch(text,/налог/i);
 }
 assert.doesNotMatch(terms,/комисси|выпуск карты|наценк|марж/i);
 for(const part of ['Claude Pro: 20 USDT','Claude Team Standard: 25 USDT за одно место','Заявку обрабатывает оператор','Аккаунт с логином asker_1','Баланс покупателя: 30 USDT','деньги на балансе','№ '+placed.id.slice(0,8).toUpperCase(),'1 800 ₽','[ОПЕРАТОР]'])assert(brief.content.includes(part),'нет в инструкции: '+part);
 assert.deepEqual(calls[0].body.messages.slice(1),[{role:'user',content:'Сколько стоит Claude Pro?'}]);
 // An answered question does not wait for the owner.
 let threads=(await owner('/api/admin/support')).threads;
 assert.equal(threads[0].unread,0);assert.equal(threads[0].bot,true);
 assert.equal((await owner('/api/admin/assistant')).today,1);

 // A question for a person: the buyer is told so, and the conversation is marked new for the owner.
 await buyer('/api/support',200,{body:'Позовите человека, пожалуйста'});
 chat=await settled(buyer,4);
 assert.equal(chat.messages[3].body,'Передаю ваш вопрос оператору, он ответит в этом чате.');assert.equal(chat.messages[3].bot,true);
 threads=(await owner('/api/admin/support')).threads;
 assert.equal(threads[0].unread,1);
 assert.deepEqual(calls[1].body.messages.slice(1).map(item=>item.role),['user','assistant','user']);

 // Once the owner writes, the assistant stays out of that conversation.
 await owner('/api/admin/support',200,{thread:threads[0].thread,body:'Здравствуйте, я оператор.'});
 assert.equal((await buyer('/api/support',200,{body:'Спасибо, жду'})).messages.at(-2).bot,false);
 await pause(700);
 assert.equal(calls.length,2);assert.equal((await buyer('/api/support')).messages.length,6);

 // The buyer's messages with the shop never reach the assistant.
 await buyer('/api/messages',200,{body:'Код для верификации 1234'});
 await pause(700);
 assert.equal(calls.length,2);assert.equal((await buyer('/api/messages')).messages.length,1);

 // The owner's notes reach the next answer. A provider failure leaves the question to the owner.
 desk=await owner('/api/admin/assistant',200,{notes:'Выдача занимает до 15 минут.'});
 assert.equal(desk.notes,'Выдача занимает до 15 минут.');
 await owner('/api/admin/assistant',400,{enabled:'yes'});
 const second=browser();
 await second('/api/support',200,{body:'Как быстро выдают?'});
 await settled(second,2);
 assert(calls[2].body.messages[0].content.includes('Выдача занимает до 15 минут.'));
 assert(!calls[2].body.messages[0].content.includes('Заявку обрабатывает оператор'));
 const third=browser();
 await third('/api/support',200,{body:'Тут будет сбой'});
 await pause(700);
 assert.equal(calls.length,4);assert.equal((await third('/api/support')).messages.length,1);
 assert.equal((await owner('/api/admin/support')).threads[0].unread,1);
 assert.match(output,/\[assistant\] assistant-failed thread=guest-[a-f0-9]{32} status=402 Insufficient credits/);
 assert(!output.includes(secret));

 // A payment request overtakes an ordinary question while the model is busy.
 // Do not show the old reply or send this request and its details to the provider.
 const payment=browser();
 await payment('/api/support',200,{body:'Какие есть тарифы?'});
 for(let i=0;i<40&&calls.length<5;i++)await pause(50);
 assert.equal(calls.length,5);
 const quote=await payment('/api/support',200,{body:'Хочу оплатить Claude, PRIVATE_QUOTE'});
 assert.equal(quote.assistant,false);
 const details=await payment('/api/support',200,{body:'Тариф Pro, PRIVATE_DETAILS'});
 assert.equal(details.assistant,false);
 slowReply.resolve();
 await pause(500);
 assert.equal(calls.length,5);
 assert.doesNotMatch(JSON.stringify(calls),/PRIVATE_QUOTE|PRIVATE_DETAILS/);
 assert.deepEqual((await payment('/api/support')).messages.map(m=>m.author),['user','user','user']);
 assert.equal((await owner('/api/admin/support')).threads[0].unread,3);

 // Switched off, it neither answers nor calls the provider. The setting survives a restart.
 assert.equal((await owner('/api/admin/assistant',200,{enabled:false})).enabled,false);
 const fourth=browser();
 assert.equal((await fourth('/api/support',200,{body:'Есть кто-нибудь?'})).assistant,false);
 await pause(500);assert.equal(calls.length,5);
 await stop();await start();
 await owner('/login?next=admin',303,'password='+encodeURIComponent(password),true);
 desk=await owner('/api/admin/assistant');
 assert.equal(desk.enabled,false);assert.equal(desk.notes,'Выдача занимает до 15 минут.');
 console.log('PASS assistant reply, request to OpenRouter, handover to the owner, silence after a human reply, owner notes, provider failure, switch off on '+(env.DATABASE_URL?'PostgreSQL':'SQLite'));
}finally{slowReply.resolve();await stop();provider.close();rmSync(dir,{recursive:true,force:true})}
