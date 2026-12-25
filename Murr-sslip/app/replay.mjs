// Screen recordings of visits: accepted from the storefront, kept compressed for a month, played on the owner's page.
import {readFileSync} from 'node:fs';
import {gzip,gunzip} from 'node:zlib';
import {promisify} from 'node:util';

const DAY=86400000,KEEP=30,VISIT=2*1024*1024,PARTS=40,PIECE=8*1024*1024;
const pack=promisify(gzip),unpack=promisify(gunzip);
const own=name=>readFileSync(new URL(name,import.meta.url),'utf8');
// A name under /admin is given to the owner only.
export const replayFiles={'/recorder.js':['text/javascript',own('./recorder.js')],'/admin-player.js':['text/javascript',own('./player.js')],'/admin-player.css':['text/css',own('./player.css')]};
export const FILMED='(SELECT COUNT(DISTINCT r.part) FROM murr_replays r WHERE r.visit=v.id AND r.n=0)';

// The recorder runs in a stranger's browser, so every event is checked and only its known fields are kept.
const whole=(v,max)=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=max?Math.round(v):null;
const line=(v,max)=>typeof v==='string'&&v.length<=max?v:null;
const where=v=>typeof v==='string'&&v.length<=300&&/^(\d{1,4}(\.\d{1,4})*)?$/.test(v)?v:null;
const point=v=>whole(v,1e6),side=v=>v>0?whole(v,20000):null;
const name=v=>typeof v==='string'&&/^(?!on)[a-z][a-z0-9:-]{0,40}$/i.test(v)?v:null;
const list=(v,each)=>Array.isArray(v)&&v.length<=3000?v.map(each):null;
const shape=[
  e=>[line(e[2],300000),side(e[3]),side(e[4]),point(e[5]),point(e[6])],
  e=>[list(e[2],x=>[where(x?.[0]),line(x?.[1],300000)]),list(e[3],x=>[where(x?.[0]),name(x?.[1]),x?.[2]===null?false:line(x?.[2],20000)])],
  e=>[point(e[2]),point(e[3])],
  e=>[point(e[2]),point(e[3]),['mouse','touch','pen','key'].includes(e[4])?e[4]:'mouse',line(e[5],80),e[6]?1:0],
  e=>[e[2]==='*'?'*':where(e[2]),point(e[3]),point(e[4])],
  e=>[where(e[2]),line(e[3],300)],
  e=>[side(e[2]),side(e[3])],
  e=>[e[2]?1:0]
];
const broken=v=>v===null||(Array.isArray(v)&&v.some(broken));
export function checked(events){
  if(!Array.isArray(events)||!events.length||events.length>6000)return null;
  const out=[];
  for(const e of events){
    const at=whole(e?.[0],DAY),read=Object.hasOwn(shape,e?.[1])&&typeof e[1]==='number'?shape[e[1]](e):null;
    if(at===null||at<0||!read||broken(read))return null;
    // A removed attribute travels as null, which above means a mistake.
    if(e[1]===1)for(const change of read[1])if(change[2]===false)change[2]=null;
    out.push([at,e[1],...read]);
  }
  return out;
}

export function createReplays({DB,current,limit=300*1024*1024,log=()=>{}}){
  const q=(sql,...args)=>args.length?DB.prepare(sql).bind(...args):DB.prepare(sql);
  const run=(...statements)=>DB.batch(statements);
  let held=0,pruning=false;
  const weigh=async()=>{held=Number((await run(q('SELECT COALESCE(SUM(size),0) AS size FROM murr_replays')))[0].results[0].size)};

  // stop: nothing more is wanted from this page. again: the visit is over, introduce yourself. fresh: begin a new recording.
  async function accept({key,may=()=>true},told){
    if(!key||!(limit>0))return {stop:true};
    const events=checked(told?.events),{part,n}=told||{};
    if(!events||typeof part!=='string'||!/^[a-f0-9]{16}$/.test(part)||!Number.isInteger(n)||n<0||n>5000||(n===0&&events[0][1]!==0))return null;
    const visit=await current(key);
    if(!visit)return {again:true};
    const [sum]=await run(q('SELECT COALESCE(SUM(size),0) AS size,COUNT(DISTINCT part) AS parts,COALESCE(MAX(CASE WHEN part=? THEN 1 ELSE 0 END),0) AS known FROM murr_replays WHERE visit=?',part,visit));
    const has=sum.results[0];
    if(n>0&&!Number(has.known))return {fresh:true};
    if(!Number(has.known)&&(Number(has.parts)>=PARTS||!may()))return {stop:true};
    const body=await pack(JSON.stringify(events));
    if(Number(has.size)+body.length>VISIT)return {stop:true};
    // The visitor's clock may be wrong. Only the age of the recording is taken from there.
    const now=Date.now(),at=now-Math.max(0,whole(told.age,DAY)??0);
    const [saved]=await run(q('INSERT INTO murr_replays (visit,part,n,at,lasts,taps,size,body) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',
      visit,part,n,at,events.at(-1)[0],events.filter(e=>e[1]===3).length,body.length,body));
    if(saved.meta.changes)held+=body.length;
    if(held>limit)prune();
    return {};
  }

  const recordings=async visit=>(await run(q('SELECT part,MAX(CASE WHEN n=0 THEN at ELSE 0 END) AS at,MAX(lasts) AS lasts,CAST(SUM(taps) AS BIGINT) AS taps FROM murr_replays WHERE visit=? GROUP BY part HAVING MIN(n)=0 ORDER BY MIN(at)',visit)))[0]
    .results.map(row=>({part:row.part,at:Number(row.at),length:Number(row.lasts),taps:Number(row.taps)}));

  async function view(search){
    const visit=search.get('visit')||'',part=search.get('part')||'';
    const rows=/^[a-f0-9]{24}$/.test(visit)&&/^[a-f0-9]{16}$/.test(part)?(await run(q('SELECT n,body FROM murr_replays WHERE visit=? AND part=? ORDER BY n',visit,part)))[0].results:[];
    const events=[];
    // After a lost piece the rest would no longer match the page, so the recording ends there.
    for(const [index,row] of rows.entries()){if(Number(row.n)!==index)break;for(const e of JSON.parse((await unpack(row.body,{maxOutputLength:PIECE})).toString('utf8')))events.push(e)}
    return events.length?{status:200,body:{events}}:{status:404,body:{error:'Этой записи уже нет.'}};
  }

  // Over the limit the oldest visits lose their recordings first, down to nine tenths of it.
  async function prune(){
    if(pruning)return;pruning=true;
    try{
      await weigh();
      while(held>limit*.9){
        const [old]=await run(q('SELECT visit,CAST(SUM(size) AS BIGINT) AS size FROM murr_replays GROUP BY visit ORDER BY MIN(at) LIMIT 100'));
        const gone=[];
        for(const row of old.results){if(held<=limit*.9)break;gone.push(row.visit);held-=Number(row.size)}
        if(!gone.length)break;
        await run(q('DELETE FROM murr_replays WHERE visit IN ('+gone.map(()=>'?').join(',')+')',...gone));
      }
    }catch(err){log('prune: '+err.message)}finally{pruning=false}
  }
  async function tidy(){
    try{await run(q('DELETE FROM murr_replays WHERE at<? OR visit NOT IN (SELECT id FROM murr_visits)',Date.now()-KEEP*DAY));await weigh()}catch(err){log('tidy: '+err.message)}
    if(limit>0&&held>limit)await prune();
  }
  async function start(){await tidy();setInterval(tidy,DAY).unref()}
  return {start,accept,view,recordings,keep:KEEP};
}
