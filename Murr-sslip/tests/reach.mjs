// Files handed over right after payment, browser notifications, and the buyer's side of the Telegram bot.
// Local stand-ins replace Telegram and the push service. No real token is used.
// SQLite by default. TEST_DATABASE_URL runs the same checks against an empty PostgreSQL database.
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {createDecipheriv,createECDH,createPublicKey,hkdfSync,randomBytes,randomUUID,verify} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {encrypt,trusted} from '../app/push.mjs';

// The published example of RFC 8291, appendix A.
assert.equal(encrypt('When I grow up, I want to be a watermelon',
 {p256dh:'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',auth:'BTBZMqHH6r4Tts7J_aSIgg'},
 {key:'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',salt:'DGv6ra1nlYgDCS1FRnbzlw'}).toString('base64url'),
 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
// The server calls only the browser vendors' own services.
for(const good of ['https://fcm.googleapis.com/fcm/send/x','https://updates.push.services.mozilla.com/wpush/v2/x','https://web.push.apple.com/x','https://wns2-by3p.notify.windows.com/w/?token=x'])assert(trusted(good),good);
for(const bad of ['http://fcm.googleapis.com/x','https://fcm.googleapis.com.evil.test/x','https://evil.test/x','https://127.0.0.1/x','https://fcm.googleapis.com:8443/x','https://a@fcm.googleapis.com/x','http://127.0.0.1:1/x','x'])assert(!trusted(bad),bad);

const dir=mkdtempSync(tmpdir()+'/murr-reach-');
const origin='http://127.0.0.1:14790',password=randomUUID(),token='123456:TEST-'+randomUUID(),team='-100777';
const env={...process.env,PUBLIC_ORIGIN:origin,PORT:'14790',DATA_DIR:dir,MURR_PASSWORD:password,MURR_STOREFRONT:'public',MURR_FX_FIXED:'EUR=0.9,RUB=90',
 TELEGRAM_BOT_TOKEN:token,TELEGRAM_API_URL:'http://127.0.0.1:14791',TELEGRAM_CHAT_ID:team};
delete env.DATABASE_URL;delete env.OPENROUTER_API_KEY;delete env.TELEGRAM_DIGEST_HOUR;
if(process.env.TEST_DATABASE_URL)env.DATABASE_URL=process.env.TEST_DATABASE_URL;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const bytesOf=async req=>{const chunks=[];for await(const chunk of req)chunks.push(chunk);return Buffer.concat(chunks)};

const sent=[],pending=[],blocked=new Set();
let serial=100,updateId=1;
const telegram=createServer(async(req,res)=>{
 const body=JSON.parse((await bytesOf(req)).toString('utf8')||'{}'),method=req.url.split('/').pop();
 const reply=(result,code=200)=>{res.writeHead(code,{'content-type':'application/json'});res.end(JSON.stringify(code===200?{ok:true,result}:result))};
 if(method==='getUpdates'){
  for(let i=0;i<10&&!pending.some(item=>item.update_id>=(body.offset||0));i++)await pause(50);
  return reply(pending.filter(item=>item.update_id>=(body.offset||0)));
 }
 if(method==='sendMessage'&&blocked.has(String(body.chat_id)))return reply({ok:false,description:'Forbidden: bot was blocked by the user'},403);
 if(method==='sendMessage'){sent.push(body);return reply({message_id:++serial})}
 if(method==='getMe')return reply({id:123456,is_bot:true,username:'murr_test_bot'});
 if(method==='answerCallbackQuery')return reply(true);
 reply({ok:false,description:'Not Found'},404);
});
telegram.listen(14791,'127.0.0.1');
const pushed=[];let pushStatus=201;
const service=createServer(async(req,res)=>{pushed.push({path:req.url,headers:req.headers,body:await bytesOf(req)});res.writeHead(pushStatus);res.end()});
service.listen(14792,'127.0.0.1');
await Promise.all([once(telegram,'listening'),once(service,'listening')]);
const write=(chat,text)=>pending.push({update_id:updateId++,message:{message_id:updateId,chat:{id:Number(chat),type:'private',first_name:'Покупатель'},from:{first_name:'Покупатель'},...(text===undefined?{photo:[]}:{text})}});

// A stand-in for the buyer's browser: it holds the keys and can read what was sent to it.
function device(name){
 const ecdh=createECDH('prime256v1'),auth=randomBytes(16);ecdh.generateKeys();
 return {sub:{endpoint:'http://127.0.0.1:14792/'+name,keys:{p256dh:ecdh.getPublicKey('base64url'),auth:auth.toString('base64url')}},
  read(box){
   const salt=box.subarray(0,16),from=box.subarray(21,86),data=box.subarray(86);
   const derive=(key,salt,info,size)=>Buffer.from(hkdfSync('sha256',key,salt,info,size));
   const secret=derive(ecdh.computeSecret(from),auth,Buffer.concat([Buffer.from('WebPush: info\0'),ecdh.getPublicKey(),from]),32);
   const open=createDecipheriv('aes-128-gcm',derive(secret,salt,'Content-Encoding: aes128gcm\0',16),derive(secret,salt,'Content-Encoding: nonce\0',12));
   open.setAuthTag(data.subarray(-16));
   return JSON.parse(Buffer.concat([open.update(data.subarray(0,-16)),open.final()]).subarray(0,-1).toString('utf8'));
  }};
}
let server;
const start=async()=>{
 server=spawn(process.execPath,['container.mjs'],{env,stdio:['ignore','pipe','inherit']});
 const line=await once(server.stdout,'data');assert.match(line.toString(),/ready/);server.stdout.resume();
};
const stop=async()=>{if(server&&server.exitCode===null){server.kill('SIGTERM');await once(server,'exit')}};
let seat=10;
function browser(){
 const jar=new Map(),address='192.0.2.'+(seat++);
 return async function call(path,code=200,body,type='application/json',raw=false){
  const post=body!==undefined;
  const res=await fetch(origin+path,{method:post?'POST':'GET',redirect:'manual',body:post?(type==='application/json'?JSON.stringify(body):body):undefined,
   headers:{cookie:[...jar].map(([k,v])=>k+'='+v).join('; '),'cf-connecting-ip':address,...(post?{origin,'content-type':type}:{})}});
  for(const line of res.headers.getSetCookie()){const [pair]=line.split(';'),at=pair.indexOf('=');if(pair.slice(at+1))jar.set(pair.slice(0,at),pair.slice(at+1));else jar.delete(pair.slice(0,at))}
  const bytes=Buffer.from(await res.arrayBuffer());
  assert.equal(res.status,code,path+' '+res.status+' '+bytes.toString('utf8').slice(0,160));
  if(raw)return {headers:res.headers,bytes};
  try{return JSON.parse(bytes.toString('utf8'))}catch{return bytes.toString('utf8')}
 };
}
async function until(find,what){
 for(let i=0;i<120;i++){const got=await find();if(got)return got;await pause(100)}
 assert.fail('не дождались: '+what);
}
const letter=(chat,text)=>until(()=>sent.find(item=>String(item.chat_id)===String(chat)&&item.text.includes(text)),chat+' '+text);
const order=(items,total)=>({requestId:randomUUID(),items:items.map(id=>({id,qty:1})),method:'sbp',total});
const short=id=>id.slice(0,8).toUpperCase();
const pdf=Buffer.concat([Buffer.from('%PDF-1.4\n'),randomBytes(3*1024*1024)]);
try{
 await start();
 const owner=browser(),buyer=browser(),other=browser(),guest=browser();
 await owner('/login?next=admin',303,'password='+encodeURIComponent(password),'application/x-www-form-urlencoded');
 for(const [who,login] of [[buyer,'reader'],[other,'stranger']]){
  await who('/api/account/register',200,{login,password:'long-enough-1'});
  await owner('/api/admin/balance',200,{login,amount:100});
 }

 // ---- products with files
 const file=(name,bytes,code=200)=>owner('/api/admin/file?name='+encodeURIComponent(name),code,bytes,'application/octet-stream');
 await file('virus.exe',Buffer.from('MZ'),415);await file('page.html',Buffer.from('<script>'),415);await file('fake.pdf',Buffer.from('not a pdf'),415);
 await file('big.zip',Buffer.alloc(20*1024*1024+1),413);
 const guide=await file('Гайд: «Claude» с нуля.pdf',pdf),extra=await file('промпты.txt',Buffer.from('один'));
 assert.equal(guide.name,'Гайд «Claude» с нуля.pdf');assert.equal(guide.size,pdf.length);
 const product={name:'Гайд по Claude',note:'PDF',body:'',features:[],price:9.5,available:true,section:'',period:'once',min:1,max:1,image:'',auto:true,gift:'Канал: https://t.me/+secret',files:[guide.id,extra.id]};
 for(const bad of [{files:[],gift:''},{period:'month'},{max:3},{files:['0'.repeat(32)]},{files:[guide.id,guide.id]},{gift:'я'.repeat(2001)}])await owner('/api/admin/product',400,{...product,...bad});
 const id=(await owner('/api/admin/product',200,product)).id;
 const listed=(await owner('/api/admin')).plans.at(-1);
 assert.deepEqual(listed.files,[guide,extra]);assert.equal(listed.gift,product.gift);
 // Before payment nobody but the owner learns what is inside.
 const shown=(await buyer('/api/me')).plans.at(-1);
 assert.equal(shown.auto,true);assert(!('gift' in shown)&&!('files' in shown));
 for(const who of [buyer,guest])await who('/api/file/'+guide.id,404);
 // One product's file cannot be taken by another product.
 await owner('/api/admin/product',400,{...product,files:[guide.id]});

 // Paid at once, handed over at once. The team is told, and there is nothing for it to press.
 let me=await buyer('/api/orders',200,order([id],9.5));
 const first=me.orders[0];
 assert.equal(first.status,'issued');assert.equal(first.paid,9.5);assert.equal(me.balance,90.5);
 assert.deepEqual(first.history.map(step=>step.status),['new','issued']);
 assert.deepEqual(first.items[0].files,[guide,extra]);assert.equal(first.items[0].gift,product.gift);
 const got=await buyer('/api/file/'+guide.id,200,undefined,undefined,true);
 assert(got.bytes.equals(pdf));assert.equal(got.headers.get('content-type'),'application/pdf');
 assert.equal(got.headers.get('content-disposition'),"attachment; filename*=UTF-8''"+encodeURIComponent(guide.name));
 assert.equal(got.headers.get('x-content-type-options'),'nosniff');assert.equal(got.headers.get('cache-control'),'private, no-store');
 await other('/api/file/'+guide.id,404);await guest('/api/file/'+guide.id,404);
 await buyer('/api/cancel',409,{id:first.id});
 const notice=await letter(team,'⚡ Автовыдача, заказ № '+short(first.id));
 assert.equal(notice.reply_markup,undefined);

 // A mixed cart becomes two orders in one payment: the guide is open, the subscription waits for the shop.
 const mixed=order(['cp',id],29.5);
 await other('/api/orders',409,{...mixed,requestId:randomUUID(),total:20});
 me=await other('/api/orders',200,mixed);
 assert.deepEqual(me.orders.map(item=>[item.status,item.total,item.items[0].id]),[['issued',9.5,id],['new',20,'cp']]);assert.equal(me.balance,70.5);
 me=await other('/api/orders',200,mixed);
 assert.equal(me.orders.length,2);assert.equal(me.balance,70.5);
 await other('/api/cancel',200,{id:me.orders[1].id});
 me=await other('/api/me');
 assert.equal(me.balance,90.5);assert.equal(me.orders[0].status,'issued');await other('/api/file/'+extra.id);
 // Short of money, neither part is stored.
 await owner('/api/admin/balance',200,{login:'stranger',amount:-70});
 await other('/api/orders',402,order(['cp',id],29.5));
 assert.equal((await other('/api/me')).orders.length,2);

 // A new edition reaches new buyers. Past orders keep what they paid for, even after the product is gone.
 const second=await file('Гайд 2.pdf',Buffer.concat([pdf,Buffer.from('2')]));
 await owner('/api/admin/product',200,{...product,id,files:[second.id],gift:''});
 assert((await buyer('/api/file/'+guide.id,200,undefined,undefined,true)).bytes.equals(pdf));
 await buyer('/api/file/'+second.id,404);
 await owner('/api/admin/product/delete',200,{id});
 await buyer('/api/file/'+guide.id,200,undefined,undefined,true);
 // Deleting the order takes its files away as well.
 await owner('/api/admin/delete',200,{ids:[first.id]});
 await buyer('/api/file/'+guide.id,404);

 // ---- browser notifications
 const phone=device('phone');
 await guest('/api/reach',403,{subscribe:phone.sub});await buyer('/api/reach',405);
 await buyer('/api/reach',400,{subscribe:{...phone.sub,endpoint:'https://evil.test/x'}});
 await buyer('/api/reach',400,{subscribe:{...phone.sub,keys:{p256dh:'AAAA',auth:'BBBB'}}});
 await buyer('/api/reach',200,{subscribe:phone.sub,hello:true});
 const hello=await until(()=>pushed[0],'первое уведомление');
 assert.equal(phone.read(hello.body).title,'Уведомления включены');assert.equal(hello.headers['content-encoding'],'aes128gcm');
 // The sender's signature is made with the key the browser was given.
 const key=(await buyer('/api/me')).reach.key,[,jwt,named]=/^vapid t=(.+), k=(.+)$/.exec(hello.headers.authorization),[head,claims,mark]=jwt.split('.');
 assert.equal(named,key);const point=Buffer.from(key,'base64url');
 assert(verify('sha256',Buffer.from(head+'.'+claims),{key:createPublicKey({format:'jwk',key:{kty:'EC',crv:'P-256',x:point.subarray(1,33).toString('base64url'),y:point.subarray(33).toString('base64url')}}),dsaEncoding:'ieee-p1363'},Buffer.from(mark,'base64url')));
 assert.equal(JSON.parse(Buffer.from(claims,'base64url')).aud,'http://127.0.0.1:14792');
 const next=async()=>{const n=pushed.length;return ()=>until(()=>pushed[n]&&phone.read(pushed[n].body),'уведомление')};
 let wait=await next();
 const thread=(await owner('/api/admin/support?login=reader')).thread;
 let talk=await owner('/api/admin/support',200,{thread,body:'Пришлите код <b>верификации</b>'});
 assert.deepEqual([talk.buyer.telegram,talk.buyer.browsers],[false,1]);
 // The shop's own words never travel in a push: it is shown on a locked screen.
 const ping=await wait();
 assert.equal(ping.path,'messages');assert(!JSON.stringify(ping).includes('верификации'));
 const plan=(await buyer('/api/orders',200,order(['cp'],20))).orders[0];
 const update=async(status,message='')=>{const o=(await owner('/api/admin')).orders.find(item=>item.id===plan.id);await owner('/api/admin/order',200,{id:o.id,status,updated:o.updated,note:'',message})};
 wait=await next();await update('working');
 assert.equal((await wait()).title,'Заказ № '+short(plan.id)+' в работе');
 // The keys survive a restart, otherwise every browser would have to subscribe again.
 await stop();await start();
 await owner('/login?next=admin',303,'password='+encodeURIComponent(password),'application/x-www-form-urlencoded');
 assert.equal((await buyer('/api/me')).reach.key,key);

 // ---- the bot and a buyer
 write(501,'/start');
 await letter(501,'нажмите «Следить в Telegram»');
 const found=await until(async()=>{const now=await buyer('/api/reach',200,{telegram:true});return now.url?now:null},'ссылка');
 const code=/^https:\/\/t\.me\/murr_test_bot\?start=([a-f0-9]{32})$/.exec(found.url)[1];
 assert.equal((await buyer('/api/reach',200,{telegram:true})).url,found.url);
 write(501,'/start '+code);
 await letter(501,'это чат аккаунта reader');
 assert.equal((await buyer('/api/me')).reach.telegram,true);
 // The link works once.
 write(502,'/start '+code);await letter(502,'Ссылка устарела');
 // Buyers never show up among the chats the owner can choose for the team.
 assert.deepEqual((await owner('/api/admin/telegram')).found,[]);
 write(501,'/orders');
 assert((await letter(501,'📦 Последние заказы')).text.includes('№ '+short(plan.id)+' · Claude Pro\nСтатус: В работе'));
 // A question gets the order's state from the bot and reaches the shop.
 write(501,'Когда будет готов заказ?');
 const answer=await letter(501,'Передали ваш вопрос магазину');
 assert(answer.text.startsWith('№ '+short(plan.id)));
 await letter(team,'✉️ Сообщение из кабинета · reader\nКогда будет готов заказ?');
 assert.equal((await buyer('/api/messages')).messages.at(-1).body,'Когда будет готов заказ?');
 // Only the number: the bot answers by itself. Another buyer's number shows nothing.
 const before=(await buyer('/api/messages')).messages.length;
 write(501,'№ '+short(plan.id));
 await until(()=>sent.filter(item=>String(item.chat_id)==='501'&&item.text.startsWith('№ '+short(plan.id))&&!item.text.includes('Передали')).length,'статус по номеру');
 assert.equal((await buyer('/api/messages')).messages.length,before);
 write(501);await letter(501,'только текст');
 // The shop's words and the order's status come to the chat.
 await owner('/api/admin/support',200,{thread,body:'Ждём код'});
 assert((await letter(501,'Ждём код')).text.endsWith(origin+'/#messages'));
 await update('issued','Проверьте кабинет');
 assert((await letter(501,'Заказ № '+short(plan.id)+' выдан')).text.includes('Сообщение магазина: Проверьте кабинет'));
 await owner('/api/admin/balance',200,{login:'reader',amount:5});await letter(501,'Баланс пополнен: 5 USDT');
 // A stranger in the private chat cannot use the team's buttons.
 pending.push({update_id:updateId++,callback_query:{id:'x',from:{first_name:'Чужой'},data:'o:x:'+plan.id,message:{message_id:1,chat:{id:501,type:'private'},text:''}}});
 pending.push({update_id:updateId++,callback_query:{id:'y',from:{first_name:'Покупатель'},data:'b:orders',message:{message_id:1,chat:{id:501,type:'private'},text:''}}});
 await until(()=>sent.filter(item=>String(item.chat_id)==='501'&&item.text.startsWith('📦 Последние заказы')).length===2,'заказы по кнопке');
 assert.equal((await buyer('/api/me')).orders[0].status,'issued');
 // /stop and a blocked bot both end the link.
 write(501,'/stop');await letter(501,'отключены');
 assert.equal((await buyer('/api/me')).reach.telegram,false);
 const again=/start=(.+)$/.exec((await buyer('/api/reach',200,{telegram:true})).url)[1];
 write(501,'/start '+again);
 await until(async()=>(await buyer('/api/me')).reach.telegram,'повторная связь');
 await pause(200);blocked.add('501');
 await owner('/api/admin/support',200,{thread,body:'Ещё одно'});
 await until(async()=>!(await buyer('/api/me')).reach.telegram,'связь снята');

 // A browser that dropped its subscription is forgotten, and so are all of them after a password change.
 pushStatus=410;
 await owner('/api/admin/support',200,{thread,body:'Проверка'});
 await until(async()=>(await owner('/api/admin/support?login=reader')).buyer.browsers===0,'подписка снята');
 pushStatus=201;
 await buyer('/api/reach',200,{subscribe:phone.sub});
 assert.equal((await owner('/api/admin/support?login=reader')).buyer.browsers,1);
 // The same browser under another account belongs to that account only.
 await other('/api/reach',200,{subscribe:phone.sub});
 assert.equal((await owner('/api/admin/support?login=reader')).buyer.browsers,0);
 await other('/api/account/password',200,{current:'long-enough-1',next:'long-enough-2'});
 assert.equal((await owner('/api/admin/support?login=stranger')).buyer.browsers,0);
 // The page parts notifications need are served to visitors.
 const sw=await guest('/sw.js',200,undefined,undefined,true),manifest=await guest('/manifest.webmanifest',200);
 assert.match(sw.headers.get('content-type'),/javascript/);assert.equal(manifest.icons.length,2);
 for(const icon of manifest.icons)assert.equal((await guest(icon.src,200,undefined,undefined,true)).headers.get('content-type'),'image/png');
 console.log('PASS files after payment, mixed cart, editions, push encryption and signature, buyer chat with the bot, unlinking on '+(env.DATABASE_URL?'PostgreSQL':'SQLite'));
}finally{await stop();telegram.close();service.close();telegram.closeAllConnections();service.closeAllConnections();rmSync(dir,{recursive:true,force:true})}
