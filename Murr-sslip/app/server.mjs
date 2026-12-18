// Standalone private Murr demo. No payment processing or credential provisioning.
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs';
import {randomBytes,timingSafeEqual,scrypt,createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {join} from 'node:path';
import worker from './worker.mjs';

process.umask(0o077);
const origin = new URL(process.env.PUBLIC_ORIGIN || 'https://murr.82-118-16-165.sslip.io');
const local = origin.protocol==='http:' && origin.hostname==='127.0.0.1';
if (!local && (origin.protocol!=='https:' || origin.hostname!=='murr.82-118-16-165.sslip.io')) throw Error('Invalid origin');
const data=process.env.DATA_DIR||'/data', passwordFile=join(data,'owner.json');
mkdirSync(data,{recursive:true,mode:0o700});
const derive=(pw,salt)=>promisify(scrypt)(pw,salt,32,{N:65536,r:8,p:2,maxmem:96*1024*1024});
const sha=t=>createHash('sha256').update(t).digest('hex');
const cmd=process.argv[2];
if(cmd==='init'||cmd==='reset'){
  const secret=readFileSync(0,'utf8').replace(/\r?\n$/,'');
  if(secret.length<14||Buffer.byteLength(secret)>256||/[\r\n\x00]/.test(secret)||!secret.trim()){
    console.error('Укажите пароль длиной от 14 символов до 256 байт.');process.exit(2)
  }
  const salt=randomBytes(24).toString('hex');
  const hash=(await derive(secret,salt)).toString('hex');
  const to=cmd==='init'?passwordFile:passwordFile+'.'+randomBytes(8).toString('hex');
  writeFileSync(to,JSON.stringify({salt,hash}),{flag:'wx',mode:0o600});
  if(cmd==='reset')renameSync(to,passwordFile);
  process.exit(0);
}
const owner=JSON.parse(readFileSync(passwordFile,'utf8'));
if(!/^[a-f0-9]{64}$/.test(owner.hash)||!/^[a-f0-9]{48}$/.test(owner.salt)) throw Error('Owner configuration invalid');

const db=new DatabaseSync(join(data,'murr.sqlite'));
db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;');
const migrations=['0000_cabinet.sql','0001_management.sql'];
const version=db.prepare('PRAGMA user_version').get().user_version;
if(version>migrations.length)throw Error('Schema is newer than this version');
function transaction(fn){db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result}catch(err){db.exec('ROLLBACK');throw err}}
for(let i=version;i<migrations.length;i++){
  const sql=readFileSync(new URL('./migrations/'+migrations[i],import.meta.url),'utf8');
  transaction(()=>db.exec(sql+'\nPRAGMA user_version='+(i+1)));
}
const DB={
 prepare(sql){return {sql,args:[],bind(...args){return {sql,args}}}},
 async batch(stmts){return transaction(()=>stmts.map(({sql,args})=>{
   const query=db.prepare(sql);
   if(query.columns().length)return {results:query.all(...args),meta:{changes:0}};
   return {results:[],meta:{changes:Number(query.run(...args).changes)}};
 }))}
};
const account='admin@murr.invalid';
const env={MURR_OWNER_EMAIL:account,DB};
const loginTemplate=readFileSync(new URL('./login.html',import.meta.url),'utf8');
const maxAge=43200, sessions=new Map(), failures=new Map();
const cookieName=(local?'':'__Host-')+'murr';
const cookie=(value,ttl)=>cookieName+'='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+ttl+(local?'':'; Secure');
const sessionKey=req=>{
 const v=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='));
 return sha(v?.slice(cookieName.length+1)||'');
};
const send=(res,code,body='',type='text/plain; charset=utf-8',extra={})=>{
 res.writeHead(code,{'Content-Type':type,...extra});res.end(body)
};
const redirect=(res,url,ck)=>send(res,303,'','text/plain',{Location:url,...(ck?{'Set-Cookie':ck}:{})});
const page=(res,path,error='',code=200)=>send(res,code,loginTemplate.replace('%%NEXT%%',path).replace('%%ERROR%%',error),'text/html; charset=utf-8');
const sweep=()=>{const t=Date.now();for(const [k,v] of sessions)if(v<=t)sessions.delete(k);for(const [k,v] of failures)if(v.until<=t)failures.delete(k)};
setInterval(sweep,60_000).unref();
let signing=0;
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
 if(req.headers.host!==origin.host||!req.url.startsWith('/')||req.url.startsWith('//'))return send(res,400);
 const url=new URL(req.url,origin),path=url.pathname,method=req.method;
 if(url.origin!==origin.origin)return send(res,400);
 const read=method==='GET'||method==='HEAD';
 if(!read&&method!=='POST'&&method!=='PUT')return send(res,405);
 if(!read&&(req.headers.origin!==origin.origin||(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')))return send(res,403);
 if(read&&path==='/healthz')return send(res,200,'murr-ok');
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
 if(!auth){
  if(read&&['/','/admin','/admin/'].includes(path))return redirect(res,'/login?next='+(path==='/'?'shop':'admin'));
  return send(res,401,JSON.stringify({error:'Войдите в Murr ещё раз.'}),'application/json; charset=utf-8')
 }
 if(!read&&!path.startsWith('/api/'))return send(res,405);
 const body=read?undefined:await getBytes(req,16384);
 // Only a valid local session can generate the worker identity. No user headers are forwarded.
 const headers=new Headers({'oai-authenticated-user-id':'murr-owner','oai-authenticated-user-email':account});
 for(const name of ['origin','content-type','sec-fetch-site'])if(req.headers[name])headers.set(name,req.headers[name]);
 const response=await worker.fetch(new Request(url,{method,headers,body}),env);
 const type=response.headers.get('content-type')||'text/plain; charset=utf-8';
 send(res,response.status,Buffer.from(await response.arrayBuffer()),type);
}
const server=createServer({requestTimeout:15000,headersTimeout:12000},(req,res)=>handle(req,res).catch(e=>{
 if(!res.headersSent)send(res,e.message==='limit'?413:500,'Ошибка запроса.');else res.end();
}));
server.listen(Number(process.env.PORT||3000),local?'127.0.0.1':'0.0.0.0',()=>console.log('Murr ready'));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>{db.close();process.exit(0)}));
