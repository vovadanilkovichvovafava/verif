// No network, external keys, accounts or real quotas.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {randomBytes} from 'node:crypto';
import {createSearch} from '../app/seo-sync.mjs';
import {createRanks} from '../app/seo-ranks.mjs';

const db=new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../app/migrations/0013_seo_tools.sql',import.meta.url),'utf8'));
const DB={
 prepare(sql){return {bind(...args){return {sql,args}}}},
 async batch(statements){
  db.exec('BEGIN IMMEDIATE');
  try{
   const output=statements.map(({sql,args})=>{
    const q=db.prepare(sql);
    if(q.columns().length)return {results:q.all(...args),meta:{changes:0}};
    return {results:[],meta:{changes:q.run(...args).changes}};
   });
   db.exec('COMMIT');return output;
  }catch(error){db.exec('ROLLBACK');throw error}
 }
};
const day=86400000,key=randomBytes(32).toString('hex'),calls=[];
const {sealRankKey,openRankKey}=createSearch({DB,master:randomBytes(32)});
let clock=Date.parse('2026-12-01T04:30:00Z'),place=6,failure=0;
async function fake(url,options){
 const u=new URL(url),q=u.searchParams;
 const e=q.get('engine');
 calls.push({engine:e,phrase:q.get('q')||q.get('text'),gl:q.get('gl'),hl:q.get('hl'),lang:q.get('lang'),domain:q.get('yandex_domain')});
 assert.equal(u.origin+u.pathname,'https://serpapi.com/search.json');
 assert.equal(q.get('api_key'),key);
 assert.equal(q.get('device'),'desktop');
 assert.equal(q.get(e==='google'?'start':'p'),'0');
 assert.equal(options.redirect,'error');
 assert.ok(options.signal instanceof AbortSignal);
 if(failure===-1)throw Error(url);
 if(failure)return Response.json({error:key},{status:failure});
 return Response.json({search_metadata:{status:'Success',secret:key},ads:[{position:1,link:'https://murr.ac'}],
  organic_results:[
   {position:1,link:'https://www.one.test/page?private='+key},
   {position:7,link:'https://one.test/extra'},
   {position:2,link:'https://murr.ac.other.test/',title:key},
   {position:3,link:'https://other.test/'},
   ...(e==='google'?[{position:place,link:'https://murr.ac/en/guides'}]:[])
  ]});
}
const options={DB,now:()=>clock,sealRankKey,openRankKey,fetchImpl:fake};
const ranks=createRanks(options),other=createRanks(options);
function privateOnly(value){
 const stored=['murr_seo_jobs','murr_seo_ranks'].map(t=>db.prepare('SELECT * FROM '+t).all());
 assert(!JSON.stringify([value,stored]).includes(key));
 assert(!JSON.stringify(value).includes('secret'));
}
try{
 const before=await ranks.read();
 assert.deepEqual([before.enabled,before.hasKey,before.market,before.budget,before.phrases.length],[false,false,'RU',50,4]);
 await ranks.tick();await assert.rejects(ranks.sync(),{code:'AUTH'});
 await assert.rejects(ranks.save({enabled:true}),{code:'AUTH'});
 for(const payload of [{budget:1.5},{domains:['bad.test?key=1']},{market:'XX'},{phrases:['']},{key:'invalid'},{enabled:1}]){
  await assert.rejects(ranks.save(payload),{code:'INVALID'});
 }
 privateOnly(await ranks.save({key}));
 await ranks.tick();
 assert.equal(calls.length,0,'saving a key alone cannot start the job');
 const settings={enabled:true,budget:4,phrases:['Пример',' пример ']};
 await ranks.save(settings);
 await Promise.all([ranks.tick(),other.tick()]);
 assert.equal(calls.length,2);
 const first=await ranks.read();
 assert.equal(first.error,'');
 assert.deepEqual([first.used,first.remaining,first.lastRun,first.nextRun],[2,2,new Date(clock).toISOString(),new Date(clock+7*day).toISOString()]);
 assert.deepEqual(calls.map(c=>[c.engine,c.phrase]),[['google','пример'],['yandex','пример']]);
 assert.deepEqual([calls[0].gl,calls[0].hl,calls[1].domain,calls[1].lang],['ru','ru','yandex.ru','ru']);
 assert.deepEqual(first.rows[0].positions.map(p=>[p.domain,p.position]),[['murr.ac',6],['one.test',1],['murr.ac.other.test',2],['other.test',3]]);
 assert.equal(first.rows[1].positions[0].position,null,'ads and other domains do not count');
 privateOnly(first);
 await assert.rejects(other.sync(),{code:'RATE'});
 clock+=7*day-1;
 await ranks.tick();assert.equal(calls.length,2);
 clock++;place=4;
 await other.tick();
 const again=await ranks.read();
 assert.deepEqual(again.rows[0].positions[0],{domain:'murr.ac',position:4,previous:6});
 assert.equal(again.rows[0].previousDay,'2026-12-01');
 assert.equal(again.history.length,4);
 const custom=await ranks.save({domains:['https://www.one.test/','absent.test']});
 assert.deepEqual(custom.rows[0].positions.map(p=>[p.domain,p.previous]),[['murr.ac',6],['one.test',1],['absent.test',null]]);
 clock+=7*day;
 await ranks.tick();
 await assert.rejects(other.sync(),{code:'BUDGET'});
 assert.equal(calls.length,4);
 assert.equal((await ranks.read()).nextRun,'2027-01-01T00:00:00.000Z');
 // Editing country or deleting the key cannot reset the monthly counter.
 await ranks.save({clearKey:true});
 const changed=await ranks.save({key,market:'BY',enabled:true});
 assert.equal(changed.used,4);assert.deepEqual(changed.rows,[]);
 await assert.rejects(other.sync(),{code:'BUDGET'});
 clock=Date.parse('2027-01-02T03:00:00Z');
 const by=await ranks.sync();
 assert.equal(by.used,2);
 assert.deepEqual([calls[4].gl,calls[4].hl,calls[5].domain,calls[5].lang],['by','ru','yandex.by','ru']);
 clock+=day;await ranks.save({market:'US',budget:50});
 const us=await ranks.sync();
 assert.deepEqual([calls[6].gl,calls[6].hl,calls[7].domain,calls[7].lang],['us','en','yandex.com','en']);
 privateOnly(us);
 for(const status of [429,403,-1,200]){
  clock+=day;failure=status;
  const previous=calls.length;
  const report=await other.sync();
  assert.ok(report.error);
  assert.equal(calls.length,previous+1);
  assert.equal(report.rows[0].positions[0].position,4);
  privateOnly(report);
 }
 clock+=day;
 const lost=createRanks({...options,openRankKey(){throw Error(key)}});
 await assert.rejects(lost.sync(),{code:'KEY'});
 privateOnly(await lost.read());
 // Disable while the first call is in flight. No second charge or persisted
 // result is allowed for this job, even in a second worker.
 const old=calls.length;
 failure=0;
 const stop=createRanks({...options,fetchImpl:async(...args)=>{
  await other.save({clearKey:true});return fake(...args);
 }});
 await stop.sync();
 const disabled=await ranks.read();
 assert(!disabled.hasKey&&!disabled.enabled&&!disabled.running);
 assert.equal(calls.length,old+1);
 assert.equal(disabled.rows[0].day,'2027-01-03');
 privateOnly(disabled);
 clock+=95*day;
 await ranks.tick();assert.equal(calls.length,old+1);
 assert.deepEqual((await ranks.read()).history,[]);
 // Manual HTTP handlers may return while a longer job is still running.
 // Wait for the worker result through the same read() used by the dashboard.
 await ranks.save({key,enabled:true});
 const gate=Promise.withResolvers();
 const slow=createRanks({...options,fetchImpl:async(...args)=>{await gate.promise;return fake(...args)}});
 const abort=setTimeout(()=>gate.resolve(),3500);
 try{
  const pending=await slow.sync();
  assert.equal(pending.running,true);
  await assert.rejects(other.sync(),{code:'RATE'});
 }finally{clearTimeout(abort);gate.resolve()}
 for(let i=0;i<50&&(await ranks.read()).running;i++)await delay(5);
 const done=await ranks.read();
 assert.deepEqual([done.running,done.history.length,done.used],[false,2,2]);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM murr_seo_ranks').get().n,2);
 privateOnly(done);
 console.log('PASS ranks: opt-in, encrypted credentials, budget, schedule, countries, domain ranks, history, failures and concurrent disable');
}finally{db.close()}
