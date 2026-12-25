import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {createSearch} from '../app/seo-sync.mjs';

// Match the SQLite batch/transaction interface of server.mjs. A fresh memory DB
// and an injected clock keep this test independent of shop data and real time.
const db=new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../app/migrations/0012_search.sql',import.meta.url),'utf8'));
const DB={
 dialect:'sqlite',
 prepare(sql){return {sql,args:[],bind(...args){return {sql,args}}}},
 async batch(stmts){
  db.exec('BEGIN IMMEDIATE');
  try{
   const output=stmts.map(({sql,args})=>{
    const q=db.prepare(sql);
    return q.columns().length?{results:q.all(...args),meta:{changes:0}}:
     {results:[],meta:{changes:Number(q.run(...args).changes)}};
   });
   db.exec('COMMIT');
   return output;
  }catch(error){db.exec('ROLLBACK');throw error}
 }
};
let clock=Date.parse('2026-12-25T18:00:00Z'),denied=false;
const now=()=>clock,master=randomBytes(32);
const google={client_id:'12345-murrtesting.apps.googleusercontent.com',client_secret:'GOCSPX-test-only-'+randomBytes(18).toString('hex'),
 refresh_token:'1//test-'+randomBytes(24).toString('hex')};
const ya='y0_test_'+randomBytes(32).toString('hex'),access='test-access-'+randomBytes(24).toString('hex');
const sensitive=[ya,access,google.client_secret,google.refresh_token];
function privateOnly(value){
 const serialized=JSON.stringify(value)??'';
 for(const key of sensitive)assert(!serialized.includes(key),'a credential was exposed');
}
function inspectStorage(){
 const connections=db.prepare('SELECT * FROM murr_search_connections').all();
 const history=db.prepare('SELECT * FROM murr_search_days').all();
 privateOnly({connections,history});
 return {connections,history};
}
const provider=(report,id)=>report.providers.find(p=>p.id===id);
const calls={access:0,google:0,yandex:0};
const phrase='учебное задание',unknown='проверка таблицы';
const data=(query,clicks,impressions,position)=>({query,clicks,impressions,position});
const googleDays=new Map([
 ['2026-12-20',[data(phrase,2,30,4)]],
 ['2026-12-21',[data(phrase,1,10,1),data(unknown,0,9,null)]]
]);
const yandexDays=new Map([
 ['2026-12-13',[data(phrase,1,2,9)]],
 ['2026-12-14',[data(phrase,1,2,7)]],
 ['2026-12-20',[data(phrase,4,50,5)]],
 ['2026-12-21',[data(phrase,1,10,2),data(unknown,0,2,null)]],
 ['2026-12-22',[]]
]);
const options={DB,master,now,
 googleAccessFn:async credentials=>{
  calls.access++;
  assert.equal(credentials.refresh_token,google.refresh_token);
  assert.equal(credentials.client_secret,google.client_secret);
  return access;
 },
 fetchGoogleFn:async({token,start,end})=>{
  calls.google++;
  assert.equal(token,access);
  assert.equal(start,end,'Google must fetch one daily report at a time');
  return {start,end,rows:googleDays.get(start)||[],notes:[]};
 },
 fetchYandexFn:async({token,start,end})=>{
  calls.yandex++;
  assert.equal(token,ya);
  // Deliberately include a secret in the mock upstream error. It must not be stored.
  if(denied)throw Object.assign(Error('OAuth error '+ya),{code:'AUTH'});
  const days=[...yandexDays].filter(([day])=>day>=start&&day<=end).map(([day,rows])=>({day,rows}));
  return {start:days[0]?.day||start,end:days.at(-1)?.day||end,days,partial:false,
   rows:days.flatMap(day=>day.rows),notes:['Отчёт за доступные дни.']};
 }
};
const savedFetch=globalThis.fetch;
globalThis.fetch=async()=>{throw Error('Network disabled for the sync test')};
try{
 const search=createSearch(options);
 const initial=await search.read(14);
 assert.equal(initial.providers.length,2);
 assert(initial.providers.every(p=>!p.connected&&p.rows.length===0));
 assert(Array.isArray(initial.keywords));
 await search.tick();
 assert.deepEqual(calls,{access:0,google:0,yandex:0});
 privateOnly(await search.connect('google',google));
 privateOnly(await search.connect('yandex',ya));
 assert(calls.google>=7&&calls.access>0&&calls.yandex>0);
 const report=await search.read(7);
 privateOnly(report);
 assert.equal(report.days,7);
 for(const id of ['google','yandex']){
  const p=provider(report,id);
  assert(p.connected&&!p.blocked);
  assert(Number.isFinite(Date.parse(p.lastSync)));
  assert.equal(p.rows.find(row=>row.query===unknown).position,null);
 }
 const g=provider(report,'google').rows.find(row=>row.query===phrase);
 assert.deepEqual([g.clicks,g.impressions,g.position],[3,40,3.25]);
 const y=provider(report,'yandex').rows.find(row=>row.query===phrase);
 assert.deepEqual([y.clicks,y.impressions,y.position,y.previous],[5,60,4.5,8]);
 const stored=inspectStorage();
 assert.equal(stored.connections.length,2);
 assert(stored.history.length>0);
 assert(stored.connections.every(row=>row.secret.length>0));
 // The throttle must survive a process restart, and reading must not consume quota.
 const restarted=createSearch(options);
 const before={...calls};
 clock+=59*60000;
 await restarted.tick();
 privateOnly(await restarted.read(14));
 assert.deepEqual(calls,before);
 // A rejected credential should stop automated retries without clearing history.
 denied=true;
 clock+=24*3600000;
 await restarted.tick();
 assert(calls.yandex>before.yandex);
 const failed=await restarted.read(14);
 privateOnly(failed);
 inspectStorage();
 const broken=provider(failed,'yandex');
 assert(broken.blocked&&broken.error);
 assert(broken.rows.some(row=>row.query===phrase));
 assert.equal(broken.lastSync,provider(report,'yandex').lastSync);
 assert(!provider(failed,'google').blocked);
 const afterFailure=calls.yandex;
 clock+=24*3600000;
 await restarted.tick();
 assert.equal(calls.yandex,afterFailure);
 privateOnly(await restarted.disconnect('yandex'));
 const afterRemoval=await restarted.read(14);
 privateOnly(afterRemoval);
 assert(!provider(afterRemoval,'yandex').connected);
 assert.deepEqual(provider(afterRemoval,'yandex').rows,[]);
 assert(provider(afterRemoval,'google').connected);
 const remaining=inspectStorage();
 assert.equal(remaining.connections.length,1);
 assert(remaining.history.every(x=>x.provider==='google'));
 privateOnly(await restarted.disconnect('google'));
 assert.deepEqual(inspectStorage(),{connections:[],history:[]});
 const finalCalls={...calls};
 clock+=24*3600000;
 await restarted.tick();
 assert.deepEqual(calls,finalCalls);
 // A newly verified site can return HOST_NOT_LOADED. Keep it connected
 // without presenting a successful sync, then retry on the normal schedule.
 let mode='waiting',attempts=0;
 const pendingOptions={...options,fetchYandexFn:async({token,start,end})=>{
  assert.equal(token,ya);
  attempts++;
  if(mode==='waiting')throw Object.assign(Error('Not loaded '+token),{code:'PENDING'});
  const replacement=mode==='partial'?777:5;
  return {start,end,partial:mode==='partial',rows:[],notes:[],
   days:[{day:'2026-12-27',rows:[data(phrase,1,replacement,3)]}]};
 }};
 const later=createSearch(pendingOptions);
 const status=async client=>{
  const report=await client.read(14);
  privateOnly(report);inspectStorage();
  return provider(report,'yandex');
 };
 await later.connect('yandex',ya);
 const waiting=await status(later);
 assert(waiting.connected&&!waiting.blocked&&!waiting.error);
 assert.equal(waiting.lastSync,null);
 assert(waiting.notes.length>0);
 assert.deepEqual(waiting.rows,[]);
 assert.equal(inspectStorage().history.length,0);
 await later.tick();
 assert.equal(attempts,1);
 mode='ready';
 clock+=12*3600000;
 await later.tick();
 const ready=await status(later);
 assert.equal(attempts,2);
 assert.equal(ready.lastSync,new Date(clock).toISOString());
 assert.equal(ready.rows[0].impressions,5);

 // A partial page must not overwrite a complete daily snapshot.
 mode='partial';
 clock+=12*3600000;
 await later.tick();
 const partial=await status(later);
 assert.equal(attempts,3);
 assert(partial.error&&!partial.blocked);
 assert.deepEqual(partial.rows,ready.rows);
 assert.equal(partial.lastSync,ready.lastSync);
 await assert.rejects(later.sync('yandex'),e=>e.status===429);

 // If the server's storage key changed, never send a damaged token to Yandex.
 const rotated=createSearch({...pendingOptions,master:randomBytes(32)});
 clock+=12*3600000;
 await rotated.tick();
 const locked=await status(rotated);
 assert(locked.error&&locked.blocked);
 assert.equal(attempts,3);
 assert.deepEqual(locked.rows,ready.rows);
 mode='ready';
 await rotated.connect('yandex',ya);
 const recovered=await status(rotated);
 assert(!recovered.error&&!recovered.blocked&&recovered.connected);
 assert.equal(attempts,4);
 assert.deepEqual(recovered.rows,ready.rows);
 assert.equal(inspectStorage().history.length,1);
 await rotated.disconnect('yandex');
 assert.deepEqual(inspectStorage(),{connections:[],history:[]});
 console.log('PASS search sync, encrypted SQLite storage, daily history, throttling, blocked auth, pending, partial snapshots, key rotation and disconnect');
}finally{
 globalThis.fetch=savedFetch;
 db.close();
}
