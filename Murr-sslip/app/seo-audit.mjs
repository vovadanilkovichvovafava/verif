// Audit a supplied snapshot of Murr's public HTML. Nothing here requests URLs,
// reads the database or follows links outside the supplied set of pages.
import {claudeRoutes} from './claude-pages.mjs';
const editorial=/^\/(?:en\/)?(?:guides|materials)(?:\/|$)/;
const language=path=>path.startsWith('/en/')?'en':'ru';
const strip=html=>html.replace(/<!--[\s\S]*?-->|<(script|style|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
const clean=text=>text.replace(/<[^>]*>/g,' ').replace(/&(?:nbsp|#160|#xa0);/gi,' ').replace(/\s+/g,' ').trim();
const decode=text=>text.replace(/&(?:amp|lt|gt|quot|apos|#39);/g,entity=>({
 '&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&#39;':"'"
})[entity]);
const tags=(html,name)=>Array.from(html.matchAll(new RegExp('<'+name+'(?=[\\s/>])([^>]*)>','gi')),m=>{
 const props=Object.create(null);
 for(const [,key,dq,sq,word] of m[1].matchAll(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)){
  props[key.toLowerCase()]=decode(dq??sq??word).trim();
 }
 return props;
});
const rel=(node,token)=>(node.rel||'').toLowerCase().split(/\s+/).includes(token);
function resolve(href,base){
 if(!href)return null;
 try{return new URL(href,base)}catch{return null}
}
function snapshot({path,html,status,robots},origin){
 const url=new URL(path,origin);
 const body=strip(String(html||''));
 const head=body.split(/<\/head\s*>/i,1)[0];
 const titles=Array.from(head.matchAll(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/gi),m=>decode(clean(m[1])));
 const title=titles[0]||'';
 const issues=new Set(),outgoing=new Map();
 const data={path,title,status,issues,outgoing,incoming:0};
 if(status!==200){
  issues.add(status?'Код HTTP '+status:'Страница недоступна');
  return data;
 }
 if(!body.trim()){
  issues.add('Пустой ответ');
  return data;
 }
 const meta=tags(head,'meta'),links=tags(head,'link');
 const descriptions=meta.filter(m=>m.name?.toLowerCase()==='description');
 const headers=Array.from(body.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/gi));
 const canonical=links.filter(l=>rel(l,'canonical'));
 if(!title)issues.add('Нет заголовка title');
 if(titles.length>1)issues.add('Несколько title');
 if(!descriptions[0]?.content)issues.add('Нет описания страницы');
 if(descriptions.length>1)issues.add('Несколько описаний страницы');
 if(!headers.length||!clean(headers[0][1]))issues.add('Нет заголовка H1');
 if(headers.length>1)issues.add('Несколько заголовков H1');
 if(!canonical.length)issues.add('Нет canonical');
 else if(canonical.length>1)issues.add('Несколько canonical');
 else if(resolve(canonical[0].href,url)?.href!==url.href)issues.add('Неверный адрес canonical');
 const directives=[robots,...meta.filter(m=>/^(robots|googlebot|yandex|bingbot)$/i.test(m.name)).map(m=>m.content)].join(' ');
 if(/\b(?:noindex|none)\b/i.test(directives))issues.add('Индексация запрещена (noindex)');
 if(editorial.test(path)){
  const plain=path.replace(/^\/en\//,'/');
  const lang=tags(head,'html')[0]?.lang?.toLowerCase().split('-')[0];
  if(lang!==language(path))issues.add('Проверьте язык страницы');
  for(const [lang,target] of [['ru',plain],['en','/en'+plain]]){
   const alternatives=links.filter(l=>rel(l,'alternate')&&l.hreflang?.toLowerCase()===lang);
   if(alternatives.length!==1||resolve(alternatives[0].href,url)?.href!==origin+target)issues.add('Проверьте hreflang '+lang);
  }
  data.translation=path===plain?'/en'+plain:plain;
 }
 data.ids=new Set(Array.from(body.matchAll(/\sid\s*=\s*["']([^"']+)["']/gi),m=>m[1]));
 for(const a of tags(body,'a')){
  const to=resolve(a.href,url);
  if(!to||to.origin!==origin||(!editorial.test(to.pathname)&&!claudeRoutes.has(to.pathname)))continue;
  // The syndication feeds intentionally stay outside the HTML sitemap.
  if(to.pathname==='/guides/feed.xml'||to.pathname==='/en/guides/feed.xml')continue;
  if(!outgoing.has(to.pathname))outgoing.set(to.pathname,new Set());
  if(to.hash&&to.hash!=='#top'){
   try{outgoing.get(to.pathname).add(decodeURIComponent(to.hash.slice(1)))}catch{issues.add('Ошибочный якорь в ссылке')}
  }
 }
 return data;
}

export function auditPages(base,pages){
 const origin=new URL(base).origin;
 const rows=pages.map(page=>snapshot(page,origin));
 const byPath=new Map(rows.map(row=>[row.path,row])),titles=new Map();
 for(const row of rows){
  if(row.title&&row.status===200){
   const key=row.title.toLowerCase(),first=titles.get(key);
   if(first){
    row.issues.add('Повтор title с '+first.path);
    first.issues.add('Повтор title с '+row.path);
   }else titles.set(key,row);
  }
  if(row.translation&&byPath.get(row.translation)?.status!==200)row.issues.add('Недоступен перевод '+row.translation);
  // One incoming link per distinct source page, excluding self and metadata.
  for(const [path,anchors] of row.outgoing){
   const target=byPath.get(path);
   if(!target){row.issues.add('Ссылка вне карты сайта '+path);continue}
   if(row!==target)target.incoming++;
   if(target.status!==200){row.issues.add('Недоступная ссылка '+path);continue}
   for(const anchor of anchors)if(!target.ids?.has(anchor))row.issues.add('Нет якоря '+path+'#'+anchor);
  }
 }
 // A group of pages linking only to each other is still isolated. Do not let
 // alternate languages or a failed hub create misleading reachability results.
 for(const hub of ['/guides','/en/guides']){
  if(byPath.get(hub)?.status!==200)continue;
  const seen=new Set([hub]);
  for(const src of seen){
   for(const path of byPath.get(src).outgoing.keys()){
    if(language(path)===language(hub)&&byPath.get(path)?.status===200)seen.add(path);
   }
  }
  for(const row of rows)if(row.status===200&&editorial.test(row.path)&&language(row.path)===language(hub)&&!seen.has(row.path)){
   row.issues.add('Нет пути из справочника '+hub);
  }
 }
 return rows.map(({path,issues,title,incoming})=>({path,issues:[...issues],title,incoming}));
}
