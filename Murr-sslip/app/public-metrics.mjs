// Optional Yandex Metrica. Only the server can opt a public document into this
// module. The visitor must independently opt in before any third-party request.
// https://yandex.ru/support/metrica/ru/code/counter-initialize
// https://yandex.ru/support/metrica/ru/objects/hit
// https://yandex.ru/support/metrica/ru/objects/reachgoal
import {claudeRoutes} from './claude-pages.mjs';
import {storeRoutes} from './store-pages.mjs';
function publicMetrics(id,storePaths){
  'use strict';
  const site='https://murr.ac', key='murr:ym:v1:'+id;
  if(location.origin!==site||window!==window.top||navigator.globalPrivacyControl===true||navigator.doNotTrack==='1')return;
  const path=location.pathname;
  // /payment is the public information article, never the payment form.
  const storefront=storePaths.includes(path);
  const library=/^\/(?:en\/)?(?:guides(?:\/claude-[a-z0-9-]+)?|materials\/(?:support|code|tables))$/.test(path);
  if(!storefront&&!library)return;
  // The store resolves the public plan id, removes the hash and reports a
  // product view only after the actual item has been found and opened.
  const safeHash=()=>!location.hash||((path==='/prices'||(storefront&&path.startsWith('/claude/')))&&location.hash==='#compare')||(path==='/'&&/^#plan\/[a-zA-Z0-9_-]{1,64}$/.test(location.hash))||/^#(?:catalog|how|faq|guides|metrics-demo|top)$/.test(location.hash);
  if(!safeHash())return;
  // Never load the library on a link carrying unknown parameters. Even with
  // manual hit(), a tag on the page could otherwise read the raw query string.
  const allowed={
    utm_source:/^(?:x|twitter|threads|telegram|tg|instagram|youtube|vk|tiktok|google|yandex)$/i,
    utm_medium:/^(?:organic_social|organic|social|referral|cpc|email)$/i,
    utm_campaign:/^(?:murr_20\d{6}_(?:morning|afternoon|day|evening)|murr_payment_outreach|murr_payment_ai_seller|bio|profile)$/i
  };
  const page=new URL(path,site);
  for(const [name,value] of new URLSearchParams(location.search)){
    if(!Object.hasOwn(allowed,name)||page.searchParams.has(name)||!allowed[name].test(value))return;
    page.searchParams.set(name,value.toLowerCase());
  }
  let referer='';
  try{
    const src=new URL(document.referrer);
    if(/^https?:$/.test(src.protocol)&&/^(?:(?:www\.)?(?:google\.(?:com|ru|by|kz|de|at|co\.uk)|yandex\.(?:ru|com|by|kz)|ya\.ru|x\.com|twitter\.com|t\.co|t\.me|threads\.(?:net|com)|bing\.com|duckduckgo\.com))$/.test(src.hostname))referer=src.origin+'/';
  }catch{}
  const controls=document.getElementById('murr-ym');
  if(!controls)return;
  const yes=controls.querySelector('[data-allow]'),no=controls.querySelector('[data-deny]'),
        edit=controls.querySelector('[data-edit]'),notice=controls.querySelector('div');
  const lifetime=180*86400000;
  let state='',running=false,queue=[],tag,guard;
  const saved=()=>{
    try{
      const data=JSON.parse(localStorage.getItem(key));
      return data&&Date.now()<data.until&&['yes','no'].includes(data.choice)?data.choice:'';
    }catch{return ''}
  };
  const show=opened=>{notice.hidden=!opened;edit.hidden=opened;controls.hidden=false};
  const permitted=()=>state==='yes'&&safeHash()&&location.pathname===path&&location.search===initialQuery;
  const initialQuery=location.search;
  const goal=kind=>{
    if(!permitted()||!['product','cart','checkout','order'].includes(kind))return;
    try{
      if(running)window.ym(id,'reachGoal',kind);
      else if(queue.length<12)queue.push(kind);
    }catch{}
  };
  // The storefront builds its cart and sign-in forms dynamically. Apply
  // the Yandex opt-out classes before loading the library and on later inserts.
  const protect=root=>{
    for(const [selector,cls] of [['input,textarea,select','ym-disable-keys'],
      ['form','ym-disable-submit'],['dialog,[data-private],#murr-ym','ym-hide-content']]){
      if(root.matches?.(selector))root.classList.add(cls);
      root.querySelectorAll(selector).forEach(el=>el.classList.add(cls));
    }
  };
  const start=()=>{
    if(!permitted()||tag||window.ym)return;
    protect(document);
    guard=new MutationObserver(records=>{
      for(const row of records)for(const node of row.addedNodes)if(node.nodeType===1)protect(node);
    });
    guard.observe(document.body,{childList:true,subtree:true});
    const stub=function(){(stub.a=stub.a||[]).push(arguments)};
    stub.l=Date.now();
    window.ym=stub;
    tag=document.createElement('script');
    tag.async=true;
    tag.referrerPolicy='no-referrer';
    tag.src='https://mc.yandex.ru/metrika/tag.js';
    tag.onload=()=>{
      if(!permitted())return;
      try{
        window.ym(id,'init',{defer:true,webvisor:false,clickmap:false,trackLinks:false,
          sendTitle:false,trackHash:false,accurateTrackBounce:false,childIframe:false,ecommerce:false});
        window.ym(id,'hit',page.href,{referer,title:''});
        running=true;
        for(const kind of queue)goal(kind);
      }catch{}finally{queue=[]}
    };
    tag.onerror=()=>{queue=[]};
    document.head.appendChild(tag);
  };
  const change=(choice,remember)=>{
    if(remember){
      try{localStorage.setItem(key,JSON.stringify({choice,until:Date.now()+lifetime}))}
      catch{if(choice==='no')try{localStorage.removeItem(key)}catch{}}

    }
    const revoke=state==='yes'&&choice!=='yes';
    state=choice;
    if(!choice)document.querySelector('header')?.after(controls);
    else if(controls.parentElement!==document.body||controls.nextElementSibling)document.body.appendChild(controls);
    show(!choice);
    if(choice==='yes')start();
    if(revoke){
      running=false;queue=[];guard?.disconnect();
      if(tag){tag.onload=null;tag.remove()}
      // Reload the public page to unload tag listeners entirely. The existing
      // store cart is persisted separately in sessionStorage.
      try{localStorage.removeItem('_ym_uid');localStorage.removeItem('_ym_d')}catch{}
      for(const name of ['_ym_uid','_ym_d','_ym_isad','_ym_visorc','_ym_metrika_enabled']){
        for(const domain of ['','; Domain=murr.ac']){
          try{document.cookie=name+'=; Max-Age=0; Path=/; Secure; SameSite=Lax'+domain}catch{}
        }
      }
      location.reload();
    }
  };
  edit.addEventListener('click',()=>{show(true);yes.focus()});
  yes.addEventListener('click',()=>change('yes',true));
  no.addEventListener('click',()=>change('no',true));
  addEventListener('storage',e=>{if(e.key===key||e.key===null)change(saved(),false)});
  addEventListener('pageshow',e=>{if(e.persisted)change(saved(),false)});
  window.murrGoal=goal;
  change(saved(),false);
}

function consentMarkup(en){
  const heading=en?'Analytics preferences':'Настройки аналитики';
  const text=en?'Allow Yandex Metrica cookies to measure visits and shopping steps? The store works either way.':
    'Разрешить cookie Яндекс Метрики для учёта визитов и этапов покупки? Магазин работает и без них.';
  return '<aside hidden data-nosnippet id="murr-ym" aria-label="'+heading+'">'+
    '<button type="button" data-edit>'+heading+'</button>'+
    '<div hidden><p>'+text+' <a href="/privacy">'+(en?'Privacy policy (RU)':'Подробнее')+'</a></p>'+
    '<button type="button" data-allow>'+(en?'Allow':'Разрешить')+'</button>'+
    '<button type="button" data-deny>'+(en?'Decline':'Отказаться')+'</button></div></aside>';
}

const style=`<style>
#murr-ym{max-width:1220px;margin:12px auto;width:90%;color:#514e48;font:normal 14px/1.45 system-ui,sans-serif}
#murr-ym [hidden],#murr-ym[hidden]{display:none!important}
#murr-ym a,#murr-ym [data-edit]{text-decoration:underline;text-underline-offset:3px}
#murr-ym [data-edit]{display:block;margin:10px auto 80px}
#murr-ym div{display:flex;align-items:center;gap:12px;padding:12px 18px;background:#f1ece2;border:1px solid #ded9ce;border-radius:16px}
#murr-ym p{flex:1;margin:0;font:inherit;color:inherit}
#murr-ym button{padding:9px 16px;min-height:44px;border-radius:30px;font:inherit;color:#39352e;cursor:pointer}
#murr-ym div button{background:#fffcf6;border:1px solid #c9c1b2}
#murr-ym div button:hover{border-color:#855744}
@media(max-width:720px){
#murr-ym{width:calc(100% - 28px);font-size:13px}
#murr-ym div{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;padding:12px}
#murr-ym p{grid-column:1/-1}
#murr-ym button{padding-inline:6px;overflow-wrap:anywhere}
}
</style><script defer src="/public-metrics.js"></script>`;

export function createPublicMetrics(value){
  const raw=String(value||'').trim();
  const enabled=/^[1-9]\d{0,11}$/.test(raw);
  const storePaths=['/',...storeRoutes.keys(),...claudeRoutes.keys()];
  const script=enabled?'('+publicMetrics.toString()+')('+raw+','+JSON.stringify(storePaths)+');':'';
  return {
    enabled,
    asset(path){
      if(!enabled||path!=='/public-metrics.js')return null;
      return {type:'text/javascript; charset=utf-8',body:script,headers:{
        'Cache-Control':'private, no-store','X-Robots-Tag':'noindex'
      }};
    },
    decorate(html,res){
      if(!enabled||!html.includes('</head>')||!html.includes('</body>')||html.includes('id="murr-ym"'))return html;
      const csp=res.getHeader('Content-Security-Policy');
      if(typeof csp!=='string'||!['script-src','connect-src','img-src'].every(name=>csp.includes(name+" 'self'")))return html;
      const host=' https://mc.yandex.ru',network=host+' https://mc.yandex.com';
      res.setHeader('Content-Security-Policy',csp
        .replace("script-src 'self'","script-src 'self'"+host)
        .replace("connect-src 'self'","connect-src 'self'"+network)
        .replace("img-src 'self'","img-src 'self'"+network));
      // Place the local bootstrap before /app.js so a previously consented
      // arrival from /prices can report product, even with cached catalogue data.
      return html.replace('</head>',style+'</head>').replace('</body>',consentMarkup(/<html\s+lang="en"/.test(html))+'</body>');
    }
  };
}
