import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {createPublicMetrics} from '../app/public-metrics.mjs';

const home='<html lang="ru"><head></head><body>Тест<script defer src="/app.js"></script></body></html>';
const csp="default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'";
for(const invalid of [undefined,0,'00','-10','x123', '1);alert(2);','1.1','1e3','1'.repeat(13)]){
  const disabled=createPublicMetrics(invalid);
  assert.equal(disabled.enabled,false);
  assert.equal(disabled.asset('/public-metrics.js'),null);
  assert.equal(disabled.decorate(home),home);
}
const service=createPublicMetrics('12345678');
const res={policy:csp,getHeader:()=>res.policy,setHeader:(k,v)=>{assert.equal(k,'Content-Security-Policy');res.policy=v}};
const content=service.decorate(home,res);
assert(content.includes('Разрешить')&&content.includes('Отказаться'));
assert(content.indexOf('/public-metrics.js')<content.indexOf('/app.js'));
assert(!content.includes('https://mc.yandex.ru'));
assert.match(res.policy,/script-src 'self' https:\/\/mc\.yandex\.ru;/);
assert.match(res.policy,/frame-ancestors 'none'/);
assert.equal(service.decorate(content,res),content);
assert(service.decorate(home.replace('lang="ru"','lang="en"'),{...res,getHeader:()=>csp}).includes('Decline'));
assert.equal(service.decorate(home,{getHeader:()=>undefined}),home);
assert.equal(service.asset('/admin'),null);
const {body}=service.asset('/public-metrics.js');
function launch(path='/',opts={}){
  const js=[],calls=[],events={},buttons={},settings=opts.settings||new Map();
  let reloads=0,placement='',observe;
  const classes=new Set();
  class MutationObserver{
    constructor(callback){observe=callback}
    observe(){}
    disconnect(){observe=null}
  }
  const controls={querySelector:n=>buttons[n]??={addEventListener:(ev,cb)=>{buttons[n][ev]=cb},focus(){}}};
  const location=new URL(path,'https://murr.ac/');
  location.reload=()=>reloads++;
  const top={},window={};window.top=opts.framed?top:window;
  const document={head:{appendChild:tag=>js.push(tag)},referrer:opts.referrer||'',
    body:{appendChild(){placement='end'}},querySelector:()=>({after(){placement='header'}}),
    querySelectorAll:selector=>[{classList:{add:name=>classes.add(name)}}],
    getElementById:()=>controls,createElement:name=>{assert.equal(name,'script');return {remove(){}}}};
  const localStorage={getItem:k=>settings.get(k),setItem:(k,v)=>{if(opts.full)throw Error();settings.set(k,v)},removeItem:k=>settings.delete(k)};
  runInNewContext(body,{MutationObserver,window,location,document,localStorage,navigator:opts.navigator||{},URL,URLSearchParams,
    addEventListener:(ev,fn)=>{events[ev]=fn}});
  const load=()=>{window.ym=(...args)=>calls.push(JSON.parse(JSON.stringify(args)));js[0]?.onload?.()};
  return {classes,location,placement:()=>placement,changed:node=>observe([{addedNodes:[node]}]),settings,window,js,calls,events,buttons,load,reloads:()=>reloads};
}
const v=launch('/?utm_source=x&utm_medium=organic_social&utm_campaign=murr_20261226_afternoon#catalog',{referrer:'https://t.co/Abc?secret=1234'});
assert.equal(v.placement(),'header');
assert.equal(v.js.length,0);
v.window.murrGoal('product');
v.buttons['[data-deny]'].click();
assert.equal(v.js.length,0);
const previous=launch('/',{settings:v.settings});
assert.equal(previous.js.length,0);
previous.buttons['[data-edit]'].click();
assert.equal(previous.js.length,0);
v.buttons['[data-allow]'].click();
assert.equal(v.placement(),'end');
assert.deepEqual([...v.classes].sort(),['ym-disable-keys','ym-disable-submit','ym-hide-content']);
const labels=[];
v.changed({nodeType:1,classList:{add:x=>labels.push(x)},matches:s=>s.includes('textarea'),querySelectorAll:()=>[]});
assert.deepEqual(labels,['ym-disable-keys']);
assert.equal(v.js.length,1);
assert.equal(v.js[0].src,'https://mc.yandex.ru/metrika/tag.js');
assert.equal(v.js[0].referrerPolicy,'no-referrer');
v.window.murrGoal('product');
v.load();
assert.equal(v.calls[0][1],'init');
assert.equal(v.calls[0][2].defer,true);
for(const key of ['webvisor','clickmap','trackLinks','sendTitle','trackHash','childIframe','ecommerce'])assert.equal(v.calls[0][2][key],false);
assert.deepEqual(v.calls[1],[12345678,'hit','https://murr.ac/?utm_source=x&utm_medium=organic_social&utm_campaign=murr_20261226_afternoon',{referer:'https://t.co/',title:''}]);
for(const name of ['cart','checkout','order','password','test@example.org','ping','open','profile'])v.window.murrGoal(name,'secret');
assert.deepEqual(v.calls.slice(2),['product','cart','checkout','order'].map(name=>[12345678,'reachGoal',name]));
for(const path of ['/admin','/admin/seo','/api/account','/orders','/profile','/login','/payment/confirm','/checkout',
  '/#plan/abc/def','/#plan/xxx%40mail','/prices#plan/pro','/claude/max/admin','/en/claude/pro','/claude/pro#private','/claude/other#compare','/claude/other','/support#compare','/prices?utm_campaign=murr_payment_outreach_personal','/#profile','/#support','/?email=me@mail.com','/?utm_source=email%40example.org','/?utm_source=x&utm_source=yandex',
  '/?utm_campaign=qa_murr_123','/?code=123','https://other.invalid/']){
  const other=launch(path,{settings:v.settings});
  assert.equal(other.js.length,0,path);
}
for(const opt of [{navigator:{doNotTrack:'1'}},{navigator:{globalPrivacyControl:true}},{framed:true}]){
  assert.equal(launch('/',{settings:v.settings,...opt}).js.length,0);
}
for(const [referrer,expected] of [['https://www.google.com/search?q=private','https://www.google.com/'],
  ['https://yandex.ru/search?text=private','https://yandex.ru/'],['https://evil-google.com/',''],['https://private.example/','']]){
  const other=launch('/guides/claude-excel-ads',{settings:v.settings,referrer});
  other.load();
  assert.equal(other.calls[1][3].referer,expected);
}
for (const path of ['/prices','/support','/payment','/claude/pro','/claude/max','/claude/ultra','/guides','/en/guides','/en/materials/tables']){
  const page=launch(path,{settings:v.settings});page.load();
  assert.equal(page.calls[1][2],'https://murr.ac'+path);
}
const compare=launch('/prices#compare',{settings:v.settings});compare.load();
assert.equal(compare.calls[1][2],'https://murr.ac/prices');
for(const slug of ['pro','max','ultra']){
  const page=launch('/claude/'+slug+'#compare',{settings:v.settings});page.load();
  assert.equal(page.calls[1][2],'https://murr.ac/claude/'+slug);
}
for(const campaign of ['murr_payment_outreach','murr_payment_ai_seller','murr_20261226_day']){
  const link='/prices?utm_source=telegram&utm_medium=organic_social&utm_campaign='+campaign;
  const guest=launch(link+'#compare');
  assert.equal(guest.js.length,0);
  const opted=launch(link+'#compare',{settings:v.settings});opted.load();
  assert.equal(opted.calls[1][2],'https://murr.ac'+link);
}
// Exercise the actual storefront follow() code, including its hash cleanup,
// not a synthetic product hit. Consent on /prices must survive the navigation.
const settings=new Map();
const pricing=launch('/prices',{settings});
pricing.buttons['[data-allow]'].click();
const shop=launch('/#plan/claude_PRO-1',{settings,referrer:'https://murr.ac/prices'});
const worker=readFileSync(new URL('../app/worker.mjs',import.meta.url),'utf8');
const follow=worker.slice(worker.indexOf('function follow(){'),worker.indexOf('if(canPush)navigator.serviceWorker.addEventListener'));
assert(follow.includes("track('product',p.id)"));
runInNewContext(follow+';follow();',{location:shop.location,history:{replaceState(){shop.location.hash=''}},
  plans:[{id:'claude_PRO-1',brand:'claude',period:'month'}],me:{},d:{open:true},mode:'detail',
  detail(){},track:shop.window.murrGoal});
shop.load();
assert.deepEqual(shop.calls.slice(1),[[12345678,'hit','https://murr.ac/',{referer:'',title:''}],[12345678,'reachGoal','product']]);
const bfc=launch('/prices',{settings});
const failed=launch('/prices',{settings,full:true});
failed.buttons['[data-deny]'].click();
assert.equal(settings.size,0);
bfc.events.pageshow({persisted:true});
assert.equal(bfc.reloads(),1);
assert.equal(launch('/prices',{settings}).js.length,0);
const next=launch('/guides',{settings:v.settings});
assert.equal(next.js.length,1);
v.buttons['[data-edit]'].click();v.buttons['[data-deny]'].click();
assert.equal(v.reloads(),1);
v.window.murrGoal('order');
assert.equal(v.calls.length,6);
next.events.storage({key:'murr:ym:v1:12345678'});
next.load();
assert.equal(next.calls.length,0);
assert.equal(next.reloads(),1);
assert.equal(launch('/',{settings:v.settings}).js.length,0);
console.log('PASS optional public metrics, consent, revocation, source allowlist, isolated CSP, four anonymous goal events');
