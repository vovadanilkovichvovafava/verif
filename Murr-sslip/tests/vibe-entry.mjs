// Local integration test. Isolated DB, no production credentials, no wall-clock switch in the application.
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:net';
const socket=createServer();socket.listen(0,'127.0.0.1');await once(socket,'listening');
const port=socket.address().port;await new Promise(r=>socket.close(r));
const origin='http://127.0.0.1:'+port,dir=mkdtempSync(tmpdir()+'/murr-vibe-'),password=randomUUID();
let child;
async function stop(){
 if(child&&child.exitCode===null){child.kill('SIGTERM');await once(child,'exit')}
}
async function start(){
 await stop();
 child=spawn(process.execPath,['app/server.mjs'],{
  env:{PATH:process.env.PATH,PORT:String(port),DATA_DIR:dir,PUBLIC_ORIGIN:origin,MURR_PASSWORD:password,MURR_FX_FIXED:'EUR=0.9,RUB=91.23',MURR_STOREFRONT:'public'},
  stdio:['ignore','pipe','inherit']});
 const ready=once(child.stdout,'data').then(([s])=>assert.match(String(s),/ready/));
 await Promise.race([ready,once(child,'exit').then(()=>{throw Error('server startup')})]);
}
function client(){
 const cookies=new Map();
 return async(path,status=200,body,headers={})=>{
  const response=await fetch(origin+path,{method:body===undefined?'GET':'POST',redirect:'manual',body:typeof body==='string'?body:JSON.stringify(body),
    headers:{origin,cookie:[...cookies].map(([k,v])=>k+'='+v).join('; '),'content-type':typeof body==='string'?'application/x-www-form-urlencoded':'application/json',...headers}});
  for(const entry of response.headers.getSetCookie()){const [k,v]=entry.split(';')[0].split('=');cookies.set(k,v)}
  const out=await response.text();
  if(status!==null)assert.equal(response.status,status,path+' '+response.status+' '+out.slice(0,200));
  if(status===null)return response.status;
  return response.headers.get('content-type')?.includes('json')?JSON.parse(out):out
 }
}
const buyer=client(),other=client(),guest=client();
const number='452314',join={number};
try{
 await start();
 assert.match(await guest('/vibe'),/Госрасстрел/);
 const script=await guest('/app.js');new Function(script);
 assert.match(script,/сохраним его номер в профиле Murr/);
 new Function(await guest('/vibe.js'));
 assert.deepEqual(await guest('/api/vibe'),{registered:false,number:''});
 await guest('/api/vibe',403,join);
 await buyer('/api/account/register',200,{login:'vibe_tester',password:randomUUID()});
 await other('/api/account/register',200,{login:'second_tester',password:randomUUID()});
 const empty={registered:true,number:''},linked={registered:true,number};
 assert.deepEqual(await buyer('/api/vibe'),empty);
 await buyer('/api/vibe',403,join,{origin:'https://external.example'});
 for(const data of [{...join,project:'Учебный проект'},{...join,name:'test'},{...join,user_id:'123'},null,[],{number:123456},{number:'123'},{number:'000000'}]){
  await buyer('/api/vibe',400,data);
 }
 assert.deepEqual(await buyer('/api/vibe',200,join),linked);
 assert.deepEqual(await buyer('/api/vibe',200,join),linked);
 assert.deepEqual(await other('/api/vibe'),empty);
 assert.deepEqual(await buyer('/api/vibe'),linked);
 await start();
 assert.deepEqual(await buyer('/api/vibe'),linked);
 assert.deepEqual(await buyer('/api/vibe',200,{number:'876543'}),{registered:true,number:'876543'});
 assert.deepEqual(await buyer('/api/vibe'),{registered:true,number:'876543'});
 assert.deepEqual(await other('/api/vibe'),empty);
 console.log('PASS guest, two isolated profiles, number only, repeated submission, restart and replacement');
}finally{await stop();rmSync(dir,{recursive:true,force:true})}
