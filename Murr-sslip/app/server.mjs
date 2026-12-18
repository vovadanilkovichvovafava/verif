// Standalone private Murr demo. No payment processing or credential provisioning.
import {createServer} from 'node:http';
import {readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs';
import {randomBytes,timingSafeEqual,scrypt,createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {join} from 'node:path';
import worker from './worker.mjs';
import {createShop} from './shop.mjs';

process.umask(0o077);
// PUBLIC_ORIGIN is the only address the site answers on. Outside the local test address it must be HTTPS.
const origin = new URL(process.env.PUBLIC_ORIGIN || 'https://murr.82-118-16-165.sslip.io');
const local = origin.protocol==='http:' && origin.hostname==='127.0.0.1';
if (!local && (origin.protocol!=='https:' || origin.username || origin.password || origin.pathname!=='/' || origin.search || origin.hash)) {
  console.error('PUBLIC_ORIGIN: укажите адрес сайта в виде https://домен без пути.');process.exit(2)
}
const data=process.env.DATA_DIR||'/data', passwordFile=join(data,'owner.json');
mkdirSync(data,{recursive:true,mode:0o700});
const derive=(pw,salt)=>promisify(scrypt)(pw,salt,32,{N:65536,r:8,p:2,maxmem:96*1024*1024});
const sha=t=>createHash('sha256').update(t).digest('hex');
const cmd=process.argv[2];
const weak=secret=>secret.length<14||Buffer.byteLength(secret)>256||/[\r\n\x00]/.test(secret)||!secret.trim();
async function seal(secret,replace){
  const salt=randomBytes(24).toString('hex');
  const hash=(await derive(secret,salt)).toString('hex');
  const to=replace?passwordFile+'.'+randomBytes(8).toString('hex'):passwordFile;
  writeFileSync(to,JSON.stringify({salt,hash}),{flag:'wx',mode:0o600});
  if(replace)renameSync(to,passwordFile);
}
if(cmd==='init'||cmd==='reset'){
  const secret=readFileSync(0,'utf8').replace(/\r?\n$/,'');
  if(weak(secret)){
    console.error('Укажите пароль длиной от 14 символов до 256 байт.');process.exit(2)
  }
  await seal(secret,cmd==='reset');
  process.exit(0);
}
function readOwner(){
  let saved;
  try{saved=JSON.parse(readFileSync(passwordFile,'utf8'))}catch(err){if(err.code==='ENOENT')return null;throw err}
  if(!/^[a-f0-9]{64}$/.test(saved.hash)||!/^[a-f0-9]{48}$/.test(saved.salt)) throw Error('Owner configuration invalid');
  return saved;
}
let owner=readOwner();
// A hosted deploy has no terminal for init. There MURR_PASSWORD decides the owner password on every start.
const hosted=process.env.MURR_PASSWORD||'';
delete process.env.MURR_PASSWORD;
if(hosted){
  if(weak(hosted)){
    console.error('MURR_PASSWORD: нужен пароль длиной от 14 символов до 256 байт, без переноса строки.');process.exit(2)
  }
  if(!owner||!timingSafeEqual(await derive(hosted,owner.salt),Buffer.from(owner.hash,'hex'))){
    await seal(hosted,true);owner=readOwner();
  }
}
if(!owner){
  console.error('Владелец не создан. Задайте переменную MURR_PASSWORD (от 14 символов) или выполните init.');process.exit(2)
}

// DATABASE_URL selects a separate PostgreSQL database. Without it the data lives in a SQLite file in DATA_DIR.
const databaseUrl=process.env.DATABASE_URL||'';
delete process.env.DATABASE_URL;
let DB,closeStore;
if(databaseUrl){
  try{
    ({DB,close:closeStore}=await (await import('./postgres.mjs')).connect(databaseUrl));
  }catch(err){
    console.error('Не удалось подключиться к PostgreSQL по DATABASE_URL: '+(err.code?err.code+' ':'')+err.message);process.exit(1)
  }
}else{
  const {DatabaseSync}=await import('node:sqlite');
  const db=new DatabaseSync(join(data,'murr.sqlite'));
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;');
  const migrations=['0000_cabinet.sql','0001_management.sql','0002_shop.sql'];
  const version=db.prepare('PRAGMA user_version').get().user_version;
  if(version>migrations.length)throw Error('Schema is newer than this version');
  const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result}catch(err){db.exec('ROLLBACK');throw err}};
  for(let i=version;i<migrations.length;i++){
    const sql=readFileSync(new URL('./migrations/'+migrations[i],import.meta.url),'utf8');
    transaction(()=>db.exec(sql+'\nPRAGMA user_version='+(i+1)));
  }
  DB={
   dialect:'sqlite',
   prepare(sql){return {sql,args:[],bind(...args){return {sql,args}}}},
   async batch(stmts){return transaction(()=>stmts.map(({sql,args})=>{
     const query=db.prepare(sql);
     if(query.columns().length)return {results:query.all(...args),meta:{changes:0}};
     return {results:[],meta:{changes:Number(query.run(...args).changes)}};
   }))}
  };
  closeStore=()=>db.close();
}
const account='admin@murr.invalid';
const env={MURR_OWNER_EMAIL:account,DB};
const loginTemplate=readFileSync(new URL('./login.html',import.meta.url),'utf8');
// The tab icon is the only site file shown before sign-in.
const icon=await (await worker.fetch(new Request(new URL('/icon.svg',origin)),env)).text();
const maxAge=43200, sessions=new Map(), failures=new Map();
const cookieName=(local?'':'__Host-')+'murr';
const cookie=(value,ttl)=>cookieName+'='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+ttl+(local?'':'; Secure');
const readCookie=(req,name)=>(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1)||'';
const sessionKey=req=>sha(readCookie(req,cookieName));
// MURR_STOREFRONT=public opens the shop to visitors. Each browser gets its own guest cabinet, the admin stays behind the password.
const open=process.env.MURR_STOREFRONT==='public';
const guestName=(local?'':'__Host-')+'murr-guest';
// Lax, so a visitor who follows a link from another site keeps the same cabinet. Writes still require the site's own Origin.
const guestCookie=value=>guestName+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000'+(local?'':'; Secure');
// Accounts, the support chat and currency rates exist only on the public storefront.
const shop=open?createShop({DB,secure:!local,fixed:process.env.MURR_FX_FIXED||''}):null;
if(shop){await shop.start();env.FX=shop.fx}
const writes=new Map();
let surge={count:0,until:0};
const clientOf=req=>String(req.headers['cf-connecting-ip']||(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',').at(-1)).trim().slice(0,64);
// Visitors may write 30 times per address and 600 times in total per ten minutes.
function throttled(req){
 const now=Date.now();
 const who=clientOf(req);
 if(surge.until<=now)surge={count:0,until:now+600000};
 const known=writes.get(who),record=known&&known.until>now?known:{count:0,until:now+600000};
 if(record.count>=30||surge.count>=600||(!known&&writes.size>=8192))return true;
 record.count++;surge.count++;writes.set(who,record);return false;
}
const send=(res,code,body='',type='text/plain; charset=utf-8',extra={})=>{
 res.writeHead(code,{'Content-Type':type,...extra});res.end(body)
};
const redirect=(res,url,ck)=>send(res,303,'','text/plain',{Location:url,...(ck?{'Set-Cookie':ck}:{})});
const page=(res,path,error='',code=200)=>send(res,code,loginTemplate.replace('%%NEXT%%',path).replace('%%ERROR%%',error),'text/html; charset=utf-8');
const sweep=()=>{const t=Date.now();for(const [k,v] of sessions)if(v<=t)sessions.delete(k);for(const [k,v] of failures)if(v.until<=t)failures.delete(k);for(const [k,v] of writes)if(v.until<=t)writes.delete(k)};
setInterval(sweep,60_000).unref();
let signing=0;
const strangers=new Set();
async function getBytes(req,limit){
 const chunks=[];let size=0;
 for await(const b of req){size+=b.length;if(size>limit)throw Error('limit');chunks.push(b)}
 return Buffer.concat(chunks)
}
async function handle(req,res){
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('Referrer-Policy','same-origin');
 res.setHeader('X-Frame-Options','DENY');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
 // A platform health probe reaches the container by its internal address, so it is answered before the host check.
 if((req.method==='GET'||req.method==='HEAD')&&req.url==='/healthz')return send(res,200,'murr-ok');
 if(req.headers.host!==origin.host){
   const host=String(req.headers.host||'').slice(0,120);
   if(strangers.size<8&&!strangers.has(host)){
     strangers.add(host);
     console.error('Отклонён запрос на адрес '+JSON.stringify(host)+'. Сайт отвечает только на '+origin.origin+' (переменная PUBLIC_ORIGIN).');
   }
   return send(res,400,'Адрес сайта не совпадает с PUBLIC_ORIGIN.');
 }
 if(!req.url.startsWith('/')||req.url.startsWith('//'))return send(res,400);
 const url=new URL(req.url,origin),path=url.pathname,method=req.method;
 if(url.origin!==origin.origin)return send(res,400);
 const read=method==='GET'||method==='HEAD';
 if(!read&&method!=='POST'&&method!=='PUT')return send(res,405);
 if(!read&&(req.headers.origin!==origin.origin||(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')))return send(res,403);
 if(read&&path==='/healthz')return send(res,200,'murr-ok');
 if(read&&(path==='/icon.svg'||path==='/favicon.ico'))return send(res,200,icon,'image/svg+xml',{'Cache-Control':'public, max-age=3600'});
 const key=sessionKey(req),auth=(sessions.get(key)||0)>Date.now();
 if(path==='/logout'&&method==='POST'){
   sessions.delete(key);res.setHeader('Clear-Site-Data','"storage"');
   return redirect(res,'/login',cookie('',0))
 }
 const next=url.searchParams.get('next')==='shop'?'shop':'admin';
 const destination=next==='shop'?'/':'/admin';
 if(path==='/login'){
   if(read)return auth?redirect(res,destination):page(res,next);
   if(method!=='POST'||req.headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded')return send(res,415);
   const fields=new URLSearchParams((await getBytes(req,2048)).toString('utf8'));
   const password=fields.get('password')||'';
   const client=(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').at(-1).trim();
   sweep();
   const record=failures.get(client)||{count:0,until:Date.now()+5*60000};
   if(record.count>=8||signing>=2||failures.size>4096)return page(res,next,'Слишком много попыток. Попробуйте позже.',429);
   record.count++;failures.set(client,record);signing++;
   try{
    if(!password||Buffer.byteLength(password)>256||!timingSafeEqual(await derive(password,owner.salt),Buffer.from(owner.hash,'hex')))return page(res,next,'Пароль не подошёл. Попробуйте ещё раз.',401);
    sessions.delete(key);failures.delete(client);
    if(sessions.size>=12)sessions.delete(sessions.keys().next().value);
    const token=randomBytes(32).toString('hex');sessions.set(sha(token),Date.now()+maxAge*1000);
    return redirect(res,destination,cookie(token,maxAge))
   }finally{signing--}
 }
 const json='application/json; charset=utf-8',cookies=[];
 let uid='murr-owner',email=account,login='',user=null,guest='';
 if(!auth){
  if(read&&['/admin','/admin/'].includes(path))return redirect(res,'/login?next=admin');
  if(read&&path==='/'&&!open)return redirect(res,'/login?next=shop');
  if(!open||path.startsWith('/admin')||path.startsWith('/api/admin'))return send(res,401,JSON.stringify({error:'Войдите в Murr ещё раз.'}),json);
  if(!read&&throttled(req))return send(res,429,JSON.stringify({error:'Слишком много запросов. Попробуйте позже.'}),json);
  user=await shop.identify(req);
  let token=readCookie(req,guestName);
  const known=/^[a-f0-9]{64}$/.test(token);
  if(known)guest='guest-'+sha(token).slice(0,32);
  if(user){uid=user.uid;login=user.login;email='buyer@murr.invalid'}
  else{
   if(!known){token=randomBytes(32).toString('hex');cookies.push(guestCookie(token));guest='guest-'+sha(token).slice(0,32)}
   uid=guest;email='guest@murr.invalid';
  }
 }
 if(!read&&!path.startsWith('/api/'))return send(res,405);
 const body=read?undefined:await getBytes(req,16384);
 if(shop?.owns(path)){
  const out=await shop.handle({req,url,path,method,read,body,owner:auth,user,uid,guest,ip:clientOf(req)});
  const all=[...cookies,...out.cookies];
  return send(res,out.status,JSON.stringify(out.body),json,all.length?{'Set-Cookie':all}:{});
 }
 // Only a valid owner session, a buyer session or a guest cookie issued here can generate the worker identity. No user headers are forwarded.
 const headers=new Headers({'oai-authenticated-user-id':uid,'oai-authenticated-user-email':email});
 if(login)headers.set('x-murr-login',login);
 if(shop)headers.set('x-murr-currency',shop.currencyFor(req.headers['cf-ipcountry']));
 for(const name of ['origin','content-type','sec-fetch-site'])if(req.headers[name])headers.set(name,req.headers[name]);
 const response=await worker.fetch(new Request(url,{method,headers,body}),env);
 const type=response.headers.get('content-type')||'text/plain; charset=utf-8';
 send(res,response.status,Buffer.from(await response.arrayBuffer()),type,cookies.length?{'Set-Cookie':cookies}:{});
}
const server=createServer({requestTimeout:15000,headersTimeout:12000},(req,res)=>handle(req,res).catch(e=>{
 if(!res.headersSent)send(res,e.message==='limit'?413:500,'Ошибка запроса.');else res.end();
}));
server.listen(Number(process.env.PORT||3000),local?'127.0.0.1':'0.0.0.0',()=>console.log('Murr ready'));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(async()=>{try{await closeStore()}finally{process.exit(0)}}));
