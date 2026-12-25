import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createSeoDigest} from '../app/seo-digest.mjs';
import {createNotifier} from '../app/telegram.mjs';

const db=new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../app/migrations/0013_seo_tools.sql',import.meta.url),'utf8'));
db.exec('CREATE TABLE murr_settings(key TEXT NOT NULL PRIMARY KEY,value TEXT NOT NULL)');
const DB={
 prepare(sql){return {sql,args:[],bind:(...args)=>({sql,args})}},
 async batch(stmts){
  db.exec('BEGIN IMMEDIATE');
  try{
   const out=stmts.map(({sql,args})=>{
    const query=db.prepare(sql);
    return query.columns().length?{results:query.all(...args),meta:{changes:0}}:
     {results:[],meta:{changes:Number(query.run(...args).changes)}};
   });
   db.exec('COMMIT');
   return out;
  }catch(err){db.exec('ROLLBACK');throw err}
 }
};
const saved=globalThis.fetch;
globalThis.fetch=async()=>{throw Error('Network disabled for the digest test')};
const site='https://murr.ac',zone='Europe/Minsk',A='-1000001',B='-1000002';
let time=Date.parse('2026-12-25T06:59:59Z'),chat=A,failed=false,broken=false;
const now=()=>time,move=utc=>{time=Date.parse(utc)};
const tomorrow=()=>{time+=86400000};
const secret='PRIVATE SENTINEL',teamTitle='Private team name',messages=[];
const notifier={
 state:()=>({configured:true,zone,chat:chat?{id:chat,title:teamTitle}:null}),
 async sendSeoDigest(expected,text,inWindow){
  assert.equal(expected,chat);assert.equal(inWindow(),true);
  messages.push({expected,text});
  if(failed)throw Error(secret);
  return true;
 }
};
let afterCompose=null;
const visits={
 async seo(p){
  assert.equal(p.toString(),'days=1&through=yesterday');
  const since=new Date(time+3*3600000-86400000).toISOString().slice(0,10);
  return {since,visitors:123,sessions:144,funnel:{signups:11,funded:8,paid:3},
   sales:{buyers:6,orders:7,paidCents:98765,customer:secret},pages:[secret],line:[secret]};
 }
};
const monitor={async read(){
 if(broken)throw Error(secret);
 if(afterCompose){const f=afterCompose;afterCompose=null;f()}
 const rows=['indexed','unknown','excluded'].map(status=>({status,url:secret}));
 return {urls:[secret,secret,secret],providers:[
  {id:'google',lastSync:'2026-12-25T01:00:00Z',rows,error:''},
  {id:'yandex',lastSync:null,rows:[],error:secret}
 ]};
}};
const create=(changes={})=>createSeoDigest({DB,notifier,visits,monitor,site,now,approved:true,...changes});
const launch=async digest=>{await digest.start();await new Promise(resolve=>setImmediate(resolve))};
const row=()=>db.prepare("SELECT * FROM murr_seo_jobs WHERE job='digest'").get();
const reset=()=>db.exec("DELETE FROM murr_seo_jobs WHERE job='digest'");
try{
 // Neither an unapproved installation nor an alternate origin can auto-enable.
 for(const opts of [{approved:undefined},{approved:'true'},{site:'https://staging.invalid'}]){
  const off=create(opts);await launch(off);
  assert.equal((await off.read()).available,false);
  assert.equal(row(),undefined);
  await assert.rejects(off.save({enabled:true,hour:10}));
  assert.equal(await off.tick(),false);
 }
 chat=null;
 const missing=create();await launch(missing);
 assert.equal((await missing.read()).available,false);
 await assert.rejects(missing.save({enabled:true,hour:10}));
 chat=A;
 await launch(create());
 assert.equal((await missing.read()).enabled,false,'a newly selected team must opt in explicitly');
 reset();
 const digest=create(),other=create();
 await Promise.all([launch(digest),launch(other)]);
 assert.equal(messages.length,0);
 const start=await digest.read();
 assert.deepEqual([start.enabled,start.available,start.hour,start.zone,start.chat,start.lastRun],[true,true,10,zone,teamTitle,null]);
 assert.match(start.preview,/24\.12\.2026/);
 assert.match(start.preview,/Посетители — 123 · Сессии — 144/);
 assert.match(start.preview,/Регистрации — 11 · Пополнили баланс — 8 · Купили — 3/);
 assert.match(start.preview,/Покупатели — 6 · Оплаченные заказы — 7/);
 assert.match(start.preview,/987,65 USDT/);
 assert.match(start.preview,/Google — в поиске 1 из 3, исключено 1, без данных 1/);
 assert.match(start.preview,/Яндекс — нет данных/);
 assert(!start.preview.includes(secret)&&!start.preview.includes(teamTitle)&&!start.preview.includes(A));
 assert.equal(await digest.tick(),false);
 move('2026-12-25T07:00:00Z'); // 10:00 Minsk
 const result=await Promise.all([digest.tick(),other.tick(),other.tick(),digest.tick()]);
 assert.equal(result.filter(Boolean).length,1);
 assert.deepEqual(messages,[{expected:A,text:start.preview}]);
 const first=(await digest.read()).lastRun;
 assert.equal(first,new Date(now()).toISOString());
 const restarted=create();await launch(restarted);
 assert.equal(await restarted.tick(),false);
 assert.equal(messages.length,1);
 // Changing the hour or restarting the process does not reopen the same day.
 await digest.save({enabled:true,hour:11});
 move('2026-12-25T08:20:00Z');
 assert.equal(await digest.tick(),false);
 tomorrow();
 move('2026-12-26T09:00:00Z');
 assert.equal(await digest.tick(),false,'missed hour has no catch-up');
 assert.equal(messages.length,1);
 move('2026-12-27T08:59:59Z');
 afterCompose=()=>{time+=1000};
 assert.equal(await digest.tick(),false,'time must be verified immediately before sending');
 assert.equal(messages.length,1);
 move('2026-12-28T08:00:01Z');
 afterCompose=()=>{chat=B};
 assert.equal(await digest.tick(),false,'the destination changed during preparation');
 assert.equal((await digest.read()).enabled,false);
 assert.match((await digest.read()).error,/Чат изменился/);
 chat=A;
 assert.equal(await digest.tick(),false,'switching back does not silently re-enable a paused report');
 chat=B;
 assert.equal((await digest.save({enabled:true,hour:11})).error,'');
 assert.equal(messages.length,1,'saving settings and previewing never sends');
 assert.equal(await digest.tick(),true);
 assert.equal(messages.at(-1).expected,B);
 const previous=(await digest.read()).lastRun;
 failed=true;tomorrow();
 assert.equal(await digest.tick(),false);
 assert.equal(messages.length,3);
 assert.equal(await restarted.tick(),false);
 assert.equal(messages.length,3,'no retries after an ambiguous delivery');
 assert.equal((await digest.read()).lastRun,previous);
 assert.match((await digest.read()).error,/не подтвердил/);
 assert(!JSON.stringify(row()).includes(secret));
 assert(!JSON.stringify(await digest.read()).includes(secret));
 failed=false;broken=true;tomorrow();
 assert.equal(await digest.tick(),true);
 assert.match(messages.at(-1).text,/Google — нет данных/);
 assert.equal((await digest.read()).error,'');
 assert(!messages.at(-1).text.includes(secret));
 for(const hour of [-1,24,1.5,'10',undefined])await assert.rejects(digest.save({enabled:true,hour}));
 await assert.rejects(digest.save({enabled:1,hour:10}));
 await digest.save({enabled:false,hour:0});
 await launch(create());
 move('2026-12-30T21:00:00Z'); // midnight, Dec 31 in Minsk
 assert.equal(await digest.tick(),false);
 await digest.save({enabled:true,hour:0});
 assert.equal(await digest.tick(),true);
 assert.match(messages.at(-1).text,/30\.12\.2026/);
 assert.equal(messages.length,5);

 // Exercise the new single-attempt Telegram method entirely in memory.
 const calls=[];
 globalThis.fetch=async(url,request)=>{
  assert.equal(new URL(url).hostname,'unit-test.invalid');
  assert(url.endsWith('/sendMessage'));
  assert.equal(request.redirect,'error');
  const body=JSON.parse(request.body);
  calls.push(body);
  return new Response(JSON.stringify({ok:true,result:{chat:{id:Number(body.chat_id)}}}));
 };
 const makeBot=chat=>createNotifier({DB,token:'123456789:test_only_fake_bot',base:'https://unit-test.invalid',site,zone,chat});
 const bot=makeBot(A);
 assert.equal(await bot.sendSeoDigest(B,'Test',()=>true),false);
 assert.equal(await bot.sendSeoDigest(A,'Test',()=>false),false);
 assert.equal(await bot.sendSeoDigest(A,'Test'),false);
 assert.equal(calls.length,0);
 assert.equal(await bot.sendSeoDigest(A,'Test',()=>true),true);
 assert.deepEqual(calls,[{chat_id:A,text:'Test',disable_web_page_preview:true}]);
 const dynamic=makeBot('');
 await dynamic.choose(B,'Test team');
 assert.equal(await dynamic.sendSeoDigest(B,'Test',()=>true),true);
 // A second instance changed the persisted team even though this one still holds B.
 db.prepare("UPDATE murr_settings SET value=? WHERE key='tg_chat'").run(JSON.stringify({id:A}));
 assert.equal(await dynamic.sendSeoDigest(B,'Wrong team',()=>true),false);
 assert.equal(calls.length,3);
 console.log('PASS SEO digest, owner consent, clock, chat changes, deduplication, sanitized summary and Telegram guard');
}finally{
 globalThis.fetch=saved;
 db.close();
}
