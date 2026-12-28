// The owner's catalog: products, sections, order, pictures, and what a buyer sees and can order.
// SQLite by default. TEST_DATABASE_URL runs the same checks against an empty PostgreSQL database.
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {randomUUID,randomBytes} from 'node:crypto';
import {once} from 'node:events';
const dir=mkdtempSync(tmpdir()+'/murr-catalog-');
const origin='http://127.0.0.1:14785',password=randomUUID();
const env={...process.env,PUBLIC_ORIGIN:origin,PORT:'14785',DATA_DIR:dir,MURR_PASSWORD:password,MURR_STOREFRONT:'public',MURR_FX_FIXED:'EUR=0.9,RUB=90'};
delete env.DATABASE_URL;delete env.TELEGRAM_BOT_TOKEN;delete env.OPENROUTER_API_KEY;
if(process.env.TEST_DATABASE_URL)env.DATABASE_URL=process.env.TEST_DATABASE_URL;
let server;
const start=async()=>{
 server=spawn(process.execPath,['container.mjs'],{env,stdio:['ignore','pipe','inherit']});
 const line=await once(server.stdout,'data');assert.match(line.toString(),/ready/);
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
const order=(id,qty,total,extra={})=>({requestId:randomUUID(),items:[{id,qty}],method:'sbp',total,...extra});
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
try{
 await start();
 const owner=browser(),buyer=browser();
 await owner('/login?next=admin',303,'password='+encodeURIComponent(password),'application/x-www-form-urlencoded');
 const ids=list=>list.map(item=>item.id);

 // The public catalog has five priced plans plus five inquiries.
 let shop=await buyer('/api/me');
 assert.deepEqual(ids(shop.plans),['cp','chatgpt','pay-claude','pay-claude-regular','pay-chatgpt','pay-chatgpt-regular','cm','cu','ts','tp']);
 assert.deepEqual(shop.sections,[{id:'self',name:'Для себя'},{id:'team',name:'Для команды'},{id:'murr-gpt',name:'ChatGPT'},{id:'murr-pay',name:'Оплата подписки'}]);
 assert.deepEqual([shop.plans[8].price,shop.plans[8].min,shop.plans[8].max,shop.plans[8].section,shop.plans[8].features.length],[25,2,150,'team',3]);

 // Only the owner edits it.
 for(const path of ['product','product/delete','section','section/delete','arrange','image','file'])await buyer('/api/admin/'+path,401,{});
 await owner('/api/admin/product',405);

 // A section and a product with a picture.
 await owner('/api/admin/section',400,{name:'  '});
 await owner('/api/admin/section',400,{name:'я'.repeat(41)});
 const games=(await owner('/api/admin/section',200,{name:'Игры & ключи'})).id;
 await owner('/api/admin/image',415,Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'),'image/png');
 await owner('/api/admin/image',413,Buffer.concat([png,randomBytes(1600*1024)]),'image/png');
 const image=(await owner('/api/admin/image',200,png,'text/html')).image;
 assert.match(image,/^\/img\/[a-f0-9]{32}\.png$/);
 const served=await buyer(image,200,undefined,undefined,true);
 assert(served.bytes.equals(png));
 assert.equal(served.headers.get('content-type'),'image/png');assert.equal(served.headers.get('x-content-type-options'),'nosniff');
 assert.equal(served.headers.get('cache-control'),'public, max-age=31536000, immutable');assert.equal(served.headers.get('set-cookie'),null);
 await buyer('/img/'+'0'.repeat(32)+'.png',404);await buyer('/img/../owner.json',404);

 const fresh={name:'Ключ <b>Steam</b>',note:'Подарочный код',body:'Первая строка\nВторая "строка"'+'я'.repeat(2900),features:['Приходит в кабинет','Любой регион',...Array(10).fill('я'.repeat(300))],
  price:15.5,available:true,section:games,period:'once',min:1,max:5,image};
 for(const bad of [{name:''},{price:0},{price:1.005},{price:'15'},{features:Array(13).fill('x')},{features:['']},{features:['я'.repeat(301)]},{price:0,gift:'я'.repeat(2000)},{period:'year'},{min:3,max:2},{max:1001},{section:'nope'},{image:'/img/'+'0'.repeat(32)+'.png'},{note:'две\nстроки'},{body:'я'.repeat(3001)}])
  await owner('/api/admin/product',400,{...fresh,...bad});
 const id=(await owner('/api/admin/product',200,fresh)).id;
 assert.match(id,/^p[a-f0-9]{16}$/);
 shop=await buyer('/api/me');
 assert.deepEqual(shop.plans.at(-1),{id,...fresh,brand:'',auto:false});assert.equal(shop.sections.find(c=>c.id===games).name,'Игры & ключи');

 // It can be bought like any other, within its quantity limits, and the order keeps its own copy of the name and price.
 await buyer('/api/account/register',200,{login:'catalog_buyer',password:'long-enough-1'});
 await owner('/api/admin/balance',200,{login:'catalog_buyer',amount:200});
 await buyer('/api/orders',400,order(id,6,93));
 const bought=await buyer('/api/orders',200,order(id,3,46.5,{currency:'RUB',shown:4185}));
 assert.equal(bought.balance,153.5);assert.equal(bought.orders[0].items[0].name,fresh.name);
 assert.deepEqual((await buyer('/api/favorites',405,{favorites:[id]})),{error:'Метод не поддерживается.'});

 // An edit changes everything at once. A buyer with the old price has to look again.
 await owner('/api/admin/product',200,{...fresh,id,name:'Код Steam',price:16,period:'month',image:''});
 await owner('/api/admin/product',404,{...fresh,id:'p'+'0'.repeat(16)});
 await buyer('/api/orders',409,order(id,1,15.5));
 shop=await buyer('/api/me');
 assert.equal(shop.plans.at(-1).name,'Код Steam');assert.equal(shop.plans.at(-1).image,'');assert.equal(shop.orders[0].items[0].name,fresh.name);

 // Order of products and sections.
 await owner('/api/admin/arrange',400,{kind:'users',ids:['cp']});
 await owner('/api/admin/arrange',400,{kind:'products',ids:['cp','cp']});
 await owner('/api/admin/arrange',200,{kind:'products',ids:[id,'cp','cm','cu','ts','tp']});
 await owner('/api/admin/arrange',200,{kind:'sections',ids:[games,'team','self']});
 shop=await buyer('/api/me');
 assert.equal(shop.plans[0].id,id);assert.deepEqual(ids(shop.sections),[games,'team','self','murr-gpt','murr-pay']);

 // A hidden product is seen only by the owner and cannot be ordered.
 await owner('/api/admin/plan',200,{id,price:16,available:false});
 shop=await buyer('/api/me');
 assert(!ids(shop.plans).includes(id));assert(ids((await owner('/api/admin')).plans).includes(id));
 await buyer('/api/orders',409,order(id,1,16));

 // Removing a section keeps its products. Removing a product keeps past orders for both sides.
 await owner('/api/admin/section',200,{id:games,name:'Ключи'});
 await owner('/api/admin/section/delete',200,{id:games});
 await owner('/api/admin/section/delete',404,{id:games});
 assert.equal((await owner('/api/admin')).plans.find(item=>item.id===id).section,'');
 await owner('/api/admin/product/delete',200,{id});
 await owner('/api/admin/product/delete',404,{id});
 await buyer('/api/orders',400,order(id,1,16));
 assert.equal((await buyer('/api/me')).orders[0].items[0].name,fresh.name);
 const desk=(await owner('/api/admin')).orders[0];
 assert.equal(desk.items[0].name,fresh.name);
 await owner('/api/admin/order',200,{id:desk.id,status:'working',updated:desk.updated,note:'',message:''});

 // Price activation is available only for new subscriptions, never for a payment service.
 const quotes=(await owner('/api/admin')).inquiries;
 assert.deepEqual(ids(quotes),['chatgpt','pay-claude','pay-claude-regular','pay-chatgpt','pay-chatgpt-regular']);
 for(const payment of quotes.slice(1)){
  const {id:offer,name,note,body,features,period,min,max}=payment;
  const payable={offer,name,note,body,features,period,min,max,price:13.33,available:true,section:'self'};
  await buyer('/api/admin/product',401,payable);
  await owner('/api/admin/product',400,payable);
  await owner('/api/admin/product',400,{...payable,name:'Новое название'});
  await owner('/api/admin/product',400,{...payable,offer:undefined});
  await buyer('/api/orders',400,order(offer,1,13.33));
 }
 const {id:offer,name,note,body,features,period,min,max}=quotes[0];
 const payable={offer,name,note,body,features,period,min,max,price:13.33,available:true,section:'self'};
 await owner('/api/admin/product',400,{...payable,name:'Оплата подписки ChatGPT'});
 await owner('/api/admin/product',400,{...payable,price:0});
 await owner('/api/admin/product',400,{...payable,offer:'untrusted'});
 await owner('/api/admin/product',400,{...payable,period:'once'});
 await owner('/api/admin/product',200,payable);
 await owner('/api/admin/product',409,payable);
 const single=(await buyer('/api/me')).plans.filter(row=>row.id===offer);
 assert.equal(single.length,1);assert.equal(single[0].price,13.33);assert.equal(single[0].brand,'chatgpt');assert(!single[0].inquiry);
 await owner('/api/admin/plan',200,{id:offer,price:13.33,available:false});
 assert(!(await buyer('/api/me')).plans.some(p=>p.id===offer));
 // Recreate the legacy entry from the previous release, without a change to any real order.
 if(!env.DATABASE_URL){
  const {DatabaseSync}=await import('node:sqlite');
  const db=new DatabaseSync(dir+'/murr.sqlite');
  db.prepare("UPDATE murr_products SET name='Оплата подписки ChatGPT',available=1,price_cents=3000 WHERE id='chatgpt'").run();
  db.close();
  const legacy=await buyer('/api/me'),admin=await owner('/api/admin');
  const plan=legacy.plans.find(p=>p.id==='chatgpt');
  assert.equal(legacy.plans.filter(p=>p.id==='chatgpt').length,1);
  assert.equal(plan.price,null);assert.ok(plan.inquiry&&plan.quoteOnly);
  assert(!admin.plans.some(p=>p.id==='chatgpt'));assert(admin.inquiries.find(p=>p.id==='chatgpt').quoteOnly);
  await buyer('/api/orders',400,order('chatgpt',1,30));
  assert.equal((await buyer('/api/me')).balance,legacy.balance);
  await owner('/api/admin/plan',400,{id:offer,price:30,available:true});
  for(const path of ['/prices','/'])assert.doesNotMatch(await buyer(path),/30 \$|Оплата подписки ChatGPT/);
 }
 // The catalog and pictures survive a restart.
 await owner('/api/admin/plan',200,{id:'cp',price:44.95,available:true});
 await stop();await start();
 shop=await buyer('/api/me');
 assert.equal(shop.plans.find(item=>item.id==='cp').price,44.95);assert.deepEqual(ids(shop.sections),env.DATABASE_URL?['team','self','murr-pay']:['team','self','murr-gpt','murr-pay']);
 assert((await buyer(image,200,undefined,undefined,true)).bytes.equals(png));
 console.log('PASS starting catalog, sections, products, pictures, limits, order of items, hidden and removed products on '+(env.DATABASE_URL?'PostgreSQL':'SQLite'));
}finally{await stop();rmSync(dir,{recursive:true,force:true})}
