// Screen recordings: what is accepted, whose visit they join, who may watch them, and when they are removed.
// SQLite by default. TEST_DATABASE_URL runs the same checks against an empty PostgreSQL database.
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID,randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {checked} from '../app/replay.mjs';

// Only known events with sane fields pass.
const first=[0,0,'<main><b>Привет</b></main>',1512,850,0,0];
assert.deepEqual(checked([first]),[first]);
assert.deepEqual(checked([[5,1,[['0.1','<i>1</i>']],[['2','class','on'],['3','open',null]]]]),[[5,1,[['0.1','<i>1</i>']],[['2','class','on'],['3','open',null]]]]);
assert.deepEqual(checked([[9.6,3,10.4,20,'mouse','Корзина',1,'extra']]),[[10,3,10,20,'mouse','Корзина',1]]);
assert.deepEqual(checked([[9,3,1,2,'<script>','',0]]),[[9,3,1,2,'mouse','',0]]);
for(const bad of [null,[],{},'x',[null],[[0,9]],[[0,'constructor']],[['0',2,1,1]],[[-1,2,1,1]],[[0,2,1]],[[0,2,1,'1']],[[0,2,1,1e9]],[[0,0,5,100,100,0,0]],[[0,0,'',0,100,0,0]],
 [[1,1,[['a','x']],[]]],[[1,1,[],[['0','onclick','x']]]],[[1,1,[],[['0','a b','x']]]],[[1,1,'x',[]]],[[1,4,'../x',0,0]],[[1,5,'0',7]],[[1,3,1,1,'mouse','x'.repeat(81),1]],Array(6001).fill([0,2,1,1])])
 assert.equal(checked(bad),null,JSON.stringify(bad)?.slice(0,80));

const dir=mkdtempSync(tmpdir()+'/murr-replay-'),origin='http://127.0.0.1:14789',password=randomUUID();
const env={...process.env,PUBLIC_ORIGIN:origin,PORT:'14789',DATA_DIR:dir,MURR_PASSWORD:password,MURR_STOREFRONT:'public',MURR_FX_FIXED:'EUR=0.9,RUB=90'};
delete env.DATABASE_URL;delete env.TELEGRAM_BOT_TOKEN;delete env.OPENROUTER_API_KEY;delete env.MURR_REPLAY_MB;
if(process.env.TEST_DATABASE_URL)env.DATABASE_URL=process.env.TEST_DATABASE_URL;
let server,seat=10;
const start=async(extra={})=>{server=spawn(process.execPath,['container.mjs'],{env:{...env,...extra},stdio:['ignore','pipe','inherit']});assert.match((await once(server.stdout,'data')).toString(),/ready/)};
const stop=async()=>{if(server&&server.exitCode===null){server.kill('SIGTERM');await once(server,'exit')}};
function browser(){
 const jar=new Map(),address='192.0.2.'+(seat++);
 return async(path,code=200,body,type='application/json',extra={})=>{
  const post=body!==undefined;
  const res=await fetch(origin+path,{method:post?'POST':'GET',redirect:'manual',body:post?(type==='application/json'&&typeof body!=='string'?JSON.stringify(body):body):undefined,
   headers:{cookie:[...jar].map(([k,v])=>k+'='+v).join('; '),'cf-connecting-ip':address,'user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0.0.0 Safari/537.36',...(post?{origin,'content-type':type}:{}),...extra}});
  for(const line of res.headers.getSetCookie()){const [pair]=line.split(';'),at=pair.indexOf('=');if(pair.slice(at+1))jar.set(pair.slice(0,at),pair.slice(at+1));else jar.delete(pair.slice(0,at))}
  const said=await res.text();assert.equal(res.status,code,path+' '+res.status+' '+said.slice(0,160));
  try{return JSON.parse(said)}catch{return said}
 }
}
async function sql(text){
 if(env.DATABASE_URL){const {default:pg}=await import('pg');const client=new pg.Client(env.DATABASE_URL);await client.connect();try{return (await client.query(text)).rows}finally{await client.end()}}
 const {DatabaseSync}=await import('node:sqlite');const db=new DatabaseSync(join(dir,'murr.sqlite'));
 try{db.exec('PRAGMA busy_timeout=5000');const query=db.prepare(text);if(query.columns().length)return query.all();query.run();return []}finally{db.close()}
}
const id=()=>randomBytes(8).toString('hex');
const noise=size=>[0,0,randomBytes(size).toString('base64'),800,600,0,0];
try{
 await start();
 const owner=browser(),login=()=>owner('/login?next=admin',303,'password='+encodeURIComponent(password),'application/x-www-form-urlencoded');
 await login();
 const visits=()=>owner('/api/admin/visits'),one=async()=>owner('/api/admin/visits?id='+(await visits()).list[0].id);

 const guest=browser(),part=id(),film=(body,code=200)=>guest('/api/replay',code,body);
 await guest('/');
 assert.deepEqual(await film({part,n:0,age:0,events:[first]}),{again:true},'a recording needs a visit');
 await guest('/api/visit',200,{kind:'open'});
 assert.deepEqual(await film({part,n:1,age:0,events:[[5,2,1,1]]}),{fresh:true},'a recording begins with the page itself');
 await film({part,n:0,age:0,events:[[5,2,1,1]]},400);
 const before=Date.now();
 assert.deepEqual(await film({part,n:0,age:4000,events:[first]}),{});
 const more={part,n:1,age:9000,events:[[1000,2,40,50],[1200,3,40,50,'mouse','В корзину · Claude Pro',1],[8000,3,4,5,'mouse','',0]]};
 assert.deepEqual(await film(more),{});assert.deepEqual(await film(more),{},'a repeated piece is accepted');
 const seen=await one();
 assert.equal(seen.recordings.length,1);assert.equal((await visits()).list[0].filmed,1);
 const [tape]=seen.recordings;
 assert.deepEqual([tape.part,tape.taps],[part,2],'and stored once');
 assert.ok(Math.abs(tape.at-(before-4000))<3000);assert.equal(tape.length,8000);
 const watch='/api/admin/replay?visit='+seen.id+'&part='+part;
 assert.deepEqual((await owner(watch)).events,[first,...more.events]);
 assert.deepEqual((await owner(watch,200,undefined,'',{'accept-encoding':'identity'})).events.length,4);

 // Only the owner watches. The player is not given to buyers, the recorder is.
 await guest(watch,401);await guest('/admin-player.js',401);await guest('/admin-player.css',401);
 const recorder=await guest('/recorder.js');assert.match(recorder,/murrRecorder/);
 assert.doesNotMatch(recorder,/\bel\.(?:value|checked|selectedIndex)\b|\[document,'(?:input|change)'|function fields\(/);
assert.match(await owner('/admin-player.js'),/sandbox','allow-same-origin'/);
 for(const wrong of ['?visit='+seen.id+'&part='+id(),'?visit=%27&part=1',''])await owner('/api/admin/replay'+wrong,404);

 // A piece lost on the way ends the recording there.
 const gap=id();for(const n of [0,1,3])await film({part:gap,n,age:0,events:n?[[n,2,n,n]]:[first]});
 assert.equal((await owner('/api/admin/replay?visit='+seen.id+'&part='+gap)).events.length,2);

 // The owner is never recorded, a stranger's browser cannot add to another visit, and other sites cannot write.
 assert.deepEqual(await owner('/api/replay',200,{part:id(),n:0,age:0,events:[first]}),{stop:true});
 assert.deepEqual(await browser()('/api/replay',200,{part,n:1,age:0,events:[[5,2,1,1]]}),{stop:true});
 const other=browser();await other('/');await other('/api/visit',200,{kind:'open'});
 assert.deepEqual(await other('/api/replay',200,{part,n:2,age:0,events:[[5,2,1,1]]}),{fresh:true});
 await guest('/api/replay',403,{part,n:2,events:[[5,2,1,1]]},'application/json',{origin:'https://other.test'});
 await guest('/api/replay',405);await guest('/api/replay',415,'x','text/plain');
 for(const bad of ['nope','null','[]',{part:'x',n:0,events:[first]},{part,n:-1,events:[first]},{part,n:2,events:[[0,9]]}])await film(bad,400);

 // One visit has a limit of its own.
 let answer={},sent=0;const heavy=id();
 while(!answer.stop&&sent<30)answer=await film({part:heavy,n:sent,age:0,events:[noise(150000),noise(60000)].slice(0,sent?2:1)}),sent++;
 assert.ok(answer.stop&&sent>5&&sent<20,'stopped after '+sent);
 assert.ok(Number((await sql("SELECT SUM(size) AS n FROM murr_replays"))[0].n)<=2*1024*1024);

 // After half an hour of silence the recording belongs to a new visit.
 await sql('UPDATE murr_visits SET last='+(Date.now()-31*60000));
 assert.deepEqual(await film({part,n:2,age:0,events:[[5,2,1,1]]}),{again:true});
 await guest('/api/visit',200,{kind:'open'});
 assert.deepEqual(await film({part,n:2,age:0,events:[[5,2,1,1]]}),{fresh:true});
 const later=id();assert.deepEqual(await film({part:later,n:0,age:0,events:[first]}),{});

 // A month later a recording goes, the visit stays. The room it may take is limited, the oldest go first, and 0 turns it off.
 await stop();
 await sql('UPDATE murr_replays SET at='+(Date.now()-31*86400000)+" WHERE part='"+part+"'");
 await start({MURR_REPLAY_MB:'1'});await login();
 assert.equal((await sql("SELECT part FROM murr_replays WHERE part='"+part+"'")).length,0);
 assert.deepEqual((await sql('SELECT DISTINCT part FROM murr_replays')).map(r=>r.part),[later],'the full visit is dropped, the newest is kept');
 assert.equal((await visits()).sessions,3);
 await stop();await start({MURR_REPLAY_MB:'0'});await login();
 assert.deepEqual(await film({part:id(),n:0,age:0,events:[first]}),{stop:true});
 assert.equal((await one()).recordings.length,1);

 // Recordings of removed visits are removed with them.
 await stop();await sql("DELETE FROM murr_visits");await start();
 assert.equal((await sql('SELECT part FROM murr_replays')).length,0);
 console.log('PASS replay');
}finally{await stop();rmSync(dir,{recursive:true,force:true})}
