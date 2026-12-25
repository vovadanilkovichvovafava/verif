import assert from 'node:assert/strict';
import {fetchYandex} from '../app/seo-yandex.mjs';

// No real tokens or network. Fake the published v4 query-analytics contract.
const token='only-for-offline-tests',start='2026-11-20',end='2026-12-24';
const user='https://api.webmaster.yandex.net/v4/user';
const service=user+'/1234/hosts/https:murr.ac:443/query-analytics/list';
const row=(value,...stats)=>({text_indicator:{type:'QUERY',value},statistics:stats.flat()});
const day=(date,clicks,impressions,position)=>[
 {date,field:'CLICKS',value:clicks},{date,field:'POSITION',value:position},
 {date,field:'IMPRESSIONS',value:impressions},{date,field:'CTR',value:0}];
const page=(count,items)=>Response.json({count,text_indicator_to_statistics:items});
function mock(...pages){
 const calls=[];
 const fetchImpl=async(url,params)=>{
  calls.push({url,...params});
  return calls.length===1?Response.json({user_id:1234}):pages.shift();
 };
 return {fetchImpl,calls};
}
const a='2026-12-20',b='2026-12-21',c='2026-12-22',d='2026-12-23';
const q=row('работа с таблицами',day('2026-11-19',99,999,44),day(a,2,30,4),day(b,1,10,1),day(c,0,0,null),day('2026-12-25',1,12,22));
const noPos=row('пример',day(b,1,8,null),day(d,1,3,0));
const many=Array.from({length:499},(_,i)=>row('test'+i,day(b,0,1,7)));
const {fetchImpl,calls}=mock(page(501,[q,...many]),page(501,[noPos]));
const report=await fetchYandex({token,start,end,fetchImpl});
assert.deepEqual(calls.map(r=>[r.url,r.method]),[[user,'GET'],[service,'POST'],[service,'POST']]);
for(const r of calls){
 assert.equal(r.headers.Authorization,'OAuth '+token);
 assert.equal(r.redirect,'error');
 assert(r.signal instanceof AbortSignal);
}
assert.deepEqual(calls.slice(1).map(r=>JSON.parse(r.body)),[0,500].map(offset=>({
 text_indicator:'QUERY',device_type_indicator:'ALL',search_location:'WEB_LOCATION',offset,limit:500
})));
assert.deepEqual([report.start,report.end,report.rows.length,report.partial],[a,d,501,false]);
assert.deepEqual(report.rows.slice(0,2),[
 {query:'работа с таблицами',impressions:40,clicks:3,position:3.25},
 {query:'пример',impressions:11,clicks:2,position:null}
]);
assert.deepEqual(report.days.map(t=>[t.day,t.rows.length]),[[a,1],[b,501],[c,0],[d,1]]);
assert.deepEqual(report.days[0].rows[0],{query:'работа с таблицами',clicks:2,impressions:30,position:4});
assert(!JSON.stringify(report).includes(token));
const read=(...responses)=>fetchYandex({token,start,end,fetchImpl:mock(...responses).fetchImpl});
const duplicate=await read(page(2,[q]),page(2,[q]));
assert.equal(duplicate.partial,true);
assert.equal(duplicate.rows.length,1);
assert.equal(duplicate.days[0].rows.length,1);
const noMeasurements=await read(page(1,[row('пусто',{date:a,field:'DEMAND',value:133})]));
assert.deepEqual(noMeasurements.days,[]);
assert.deepEqual((await read(page('0',[]))).rows,[]);
const dataGap=await read(page(1,[row('x',day(a,0,1,null),day(c,1,100,3.8))]));
assert.equal(dataGap.rows[0].position,3.8);
assert(dataGap.notes.join(' ').includes('пропуски'));
for(const [status,reason,code] of [
 [401,'INVALID_OAUTH_TOKEN','AUTH'],[403,'INVALID_USER_ID','PERMISSIONS'],
 [404,'HOST_NOT_INDEXED','PENDING'],[404,'HOST_NOT_VERIFIED','PERMISSIONS'],
 [404,'HOST_NOT_LOADED','PENDING'],[429,'TOO_MANY_REQUESTS_ERROR','RATE_LIMITED'],
 [500,'NOT_AVAILABLE','UPSTREAM']
]){
 await assert.rejects(read(Response.json({error_code:reason,error_message:token},{status})),
  err=>err.code===code&&!err.message.includes(token));
}
await assert.rejects(read(new Response('invalid'+token)),{code:'INVALID'});
await assert.rejects(read(page(1,[row('bad',day(a,1,-1,2))])),{code:'INVALID'});
await assert.rejects(fetchYandex({token,start,end,fetchImpl:async()=>{throw Error(token)}}),
 err=>err.code==='UPSTREAM'&&!err.message.includes(token));
await assert.rejects(fetchYandex({token,start,end,fetchImpl:async()=>Response.json({user_id:'../'})}),{code:'INVALID'});
await assert.rejects(fetchYandex({token,start:'2026-02-30',end,fetchImpl}),{code:'INVALID'});
await assert.rejects(fetchYandex({token:'',start,end,fetchImpl}),{code:'AUTH'});
console.log('PASS Yandex Webmaster fixed host, OAuth, daily query pagination, weighted positions, partial responses and sanitized failures');
