// Contract tests only. No account, API key, browser, or network access.
import assert from 'node:assert/strict';
import {fetchGoogle,listGoogleDays} from '../app/seo-google.mjs';

const token='test-access-value',start='2026-11-25',end='2026-12-24';
const request=(fetchImpl,options={})=>fetchGoogle({token,start,end,fetchImpl,...options});
const success=data=>({ok:true,status:200,json:async()=>data});
const entry=(query,position=3.625)=>({keys:[query],clicks:2,impressions:15,position,ctr:2/15});
const dates=await listGoogleDays({token,start,end,fetchImpl:async(url,opts)=>{
 assert.deepEqual(JSON.parse(opts.body).dimensions,['date']);
 assert.equal(JSON.parse(opts.body).dataState,'final');
 return success({rows:[entry(start),entry(end)]});
}});
assert.deepEqual(dates,[end,start]);
assert.deepEqual(await listGoogleDays({token,start,end,fetchImpl:async()=>success({})}),[]);
await assert.rejects(listGoogleDays({token,start,end,fetchImpl:async()=>success({rows:[entry('2025-01-01')]})}));
const actual=await request(async(url,opts)=>{
 assert.equal(url,'https://www.googleapis.com/webmasters/v3/sites/https%3A%2F%2Fmurr.ac%2F/searchAnalytics/query');
 assert.equal(opts.headers.Authorization,'Bearer '+token);
 assert.equal(opts.headers['Content-Type'],'application/json');
 assert.equal(opts.method,'POST');
 assert.equal(opts.redirect,'error');
 assert(opts.signal instanceof AbortSignal);
 assert.deepEqual(JSON.parse(opts.body),{
  startDate:start,endDate:end,type:'web',dimensions:['query'],aggregationType:'byProperty',
  dataState:'final',rowLimit:25000,startRow:0
 });
 return success({rows:[entry('таблицы в примере'),{keys:['данные'],clicks:0,impressions:1},entry('строка',null)]});
});
assert.deepEqual(actual.rows,[{query:'таблицы в примере',clicks:2,impressions:15,position:3.625},
 {query:'данные',clicks:0,impressions:1,position:null},{query:'строка',clicks:2,impressions:15,position:null}]);
assert.equal(actual.start,start);
assert.equal(actual.end,end);
assert(actual.notes.some(x=>x.includes('2–3 дня')));
assert(!JSON.stringify(actual).includes(token));
for(const payload of [{},{rows:[]},{responseAggregationType:'byProperty'}]){
 const none=await request(async()=>success(payload),{start:end});
 assert.deepEqual(none.rows,[]);
 assert(none.notes.some(x=>x.includes('пока')));
}
const full=Array.from({length:25000},(_,i)=>entry('query-'+i));
let offsets=[];
const next=await request(async(url,{body})=>{
 const {startRow}=JSON.parse(body);
 offsets.push(startRow);
 return success({rows:startRow===0?full:[full.at(-1),entry('last',0)]});
});
assert.deepEqual(offsets,[0,25000]);
assert.equal(next.rows.length,25001);
assert.equal(next.rows.at(-1).query,'last');
assert.equal(next.rows.at(-1).position,null);
assert(next.notes.some(x=>x.includes('один раз')));
let count=0;
const capped=await request(async()=>{count++;return success({rows:full})});
assert.equal(count,4);
assert(capped.notes.some(x=>x.includes('100 000')));
let calls=0;
for(const options of [{token:''},{token:'a\nb'},{token:null},{start:'2026-02-29'},{end:'2022-01-08'},{end:'2026-12-32'}])
 await assert.rejects(request(async()=>{calls++},options));
assert.equal(calls,0);
const safe=err=>err instanceof Error&&!String(err.stack).includes(token)&&!err.cause;
for(const status of [301,400,401,403,429,500])
 await assert.rejects(request(async()=>({ok:false,status,statusText:token,json:async()=>({error:{message:token}})})),safe);
await assert.rejects(request(async()=>{throw Error(token)}),safe);
await assert.rejects(request(async()=>({ok:true,json:async()=>{throw Error(token)}})),safe);
for(const value of [null,[1],{rows:null},{error:{message:token}},{rows:[{...entry(token),clicks:-1}]},
 {rows:[entry(token,Infinity)]},{rows:[entry('',1)]},{rows:[{...entry(token),impressions:'15'}]}])
 await assert.rejects(request(async()=>success(value)),safe);
await assert.rejects(request(async(url,{body})=>JSON.parse(body).startRow?{ok:false,status:500}:success({rows:full})),safe);
console.log('PASS Google Search Console query report, access boundaries, pagination, missing rows and safe errors');
