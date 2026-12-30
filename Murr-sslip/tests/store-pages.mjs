import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {publishAccountRates,withdrawDocumentCheck} from '../app/rates.mjs';
import {activePlans,firstCards,storePage,storeRoutes} from '../app/store-pages.mjs';

const requests=[
   ['chatgpt','Подписка ChatGPT'],['pay-claude','Claude · Единоразовая оплата'],['pay-claude-regular','Claude · Регулярная оплата'],
   ['pay-chatgpt','ChatGPT · Единоразовая оплата'],['pay-chatgpt-regular','ChatGPT · Регулярная оплата']
];
const base='https://murr.ac';
// Include starting prices, tier details and team totals, not just fixed-price cards.
function currencyAmounts(html){
 const amounts=[];
 const otherText=html.replace(/<span\b([^>]*\bdata-usd="([\d.]+)"[^>]*)>([^<]*)<\/span>/g,(_,attrs,usd,label)=>{
   const qty=Number(attrs.match(/data-qty="(\d+)"/)?.[1]||1);
   const amount=Math.round(Number(usd)*100)*qty/100;
   assert.ok(Number.isFinite(amount)&&amount>0,'invalid data-usd '+usd);
   assert.equal(label,amount.toLocaleString('ru-RU',{maximumFractionDigits:2})+' $');
   amounts.push(amount);
   return '';
 });
 assert.doesNotMatch(otherText,/\d\s*\$/,'amount missing currency metadata');
 return amounts;
}
const sql=new DatabaseSync(':memory:');
const db={
 prepare(query){const statement=sql.prepare(query);return {bind:(...args)=>()=>({results:statement.all(...args)})}},
 batch(queries){return queries.map(run=>run())}
};
try{
 sql.exec(`CREATE TABLE murr_products (
   id TEXT PRIMARY KEY, name TEXT, note TEXT, price_cents INTEGER,
   min_qty INTEGER, max_qty INTEGER, available INTEGER, period TEXT,
   brand TEXT, position INTEGER, private_note TEXT
 )`);
 const write=sql.prepare('INSERT INTO murr_products VALUES (?,?,?,?,?,?,?,?,?,?,?)');
 const add=(id,name,price=1250,min=1,max=1,pos=9,available=1,period='month',brand='claude',note='Для документов')=>
   write.run(id,name,note,price,min,max,available,period,brand,pos,'private-marker');
 assert.deepEqual(await activePlans(null),[]);
 assert.deepEqual(await activePlans(db),[]);
 assert.equal(firstCards([]),'');
 const empty=await storePage('/prices',base,db);
 assert.match(empty,/Подписок в продаже пока нет[\s\S]*href="\/support"/);
 assert.doesNotMatch(empty,/id="compare"/);
 add('off','Unavailable',3000,1,1,0,0);
 add('file','One-off',3000,1,1,0,1,'once');
 add('other','Other brand',3000,1,1,0,1,'month','other');
 add('free','Zero',0);
 add('invalid','Negative',-15);
 add('p" onclick="bad','Bad identifier');
 add('../private','Bad path');
 assert.deepEqual(await activePlans(db),[],'No enquiries without a sellable plan');
 add('cb','Claude Team',2999,5,20,1);
 add('ca','Claude Pro',1250,1,1,1);
 add('cc-1_v2','Claude <Pro> & "Max"',2000,1,1,2,1,'month','claude','</p><script>alert(1)</script>');
 for(let i=1;i<=4;i++)add('test'+i,'Variant '+i);
 const plans=await activePlans(db);
 assert.deepEqual(plans.map(p=>p.id),['ca',...requests.map(([id])=>id),'cb','cc-1_v2','test1','test2','test3','test4']);
 assert.ok(!plans.some(p=>'private_note' in p));
 for(const [id,name] of requests){
   const item=plans.find(p=>p.id===id);
   assert.equal(item.name,name);
   assert.equal(item.inquiry,true);
   assert.equal(item.price,null);
 }
 const cards=firstCards(plans);
 assert.equal(cards.match(/<article\b/g)?.length,9);
 assert.ok(cards.includes('Claude Pro')&&cards.includes('Claude Team')&&!cards.includes('Variant 4'));
 assert.equal(cards.match(/price by-request/g)?.length,5);
 assert.match(cards,/<span data-usd="12\.5">12,5 \$<\/span><small>в месяц/);
 assert.match(cards,/<span data-usd="29\.99">29,99 \$<\/span><small>за место в месяц/);
 assert.deepEqual(currencyAmounts(cards),plans.slice(0,9).flatMap(p=>p.regular?[p.tiers[0].amount,p.tiers[0].first]:[p.inquiry?p.tiers[0].amount:p.price_cents/100]));
 const prices=await storePage('/prices',base,db);
 assert.equal(prices.match(/id="compare"/g)?.length,1);
 const compare=prices.match(/<p class="lede">[^<]+<\/p><div id="compare">([\s\S]+?)<\/div><div class="rate-list">/)?.[1];
 assert.ok(compare,'compare methods immediately after the lead and before all rates');
 assert.match(compare,/<select\b/);
 assert.match(compare,/<a href="\/#plan\/pay-claude" data-compare-id="pay-claude"/);
 assert.match(compare,/<a href="\/#plan\/pay-claude-regular" data-compare-id="pay-claude-regular"/);
 assert.match(compare,/Только если регулярно продлеваете этот аккаунт через Murr/);
 assert.ok(currencyAmounts(compare).length>0,'comparison prices follow the same currency selection');
 const rates=prices.slice(prices.indexOf('<div class="rate-list">'));
 assert.equal(rates.match(/class="rate"/g)?.length,plans.length);
 assert.equal(rates.match(/class="murr-tiers"/g)?.length,5);
 const amounts=currencyAmounts(rates);
 for(const p of plans){
   if(!p.inquiry)assert.ok(amounts.includes(p.price_cents/100),p.name+' fixed price');
   else for(const tier of p.tiers){
     assert.ok(amounts.includes(tier.amount),p.name+' '+tier.name+' tier amount');
     if(tier.first)assert.ok(amounts.includes(tier.first),p.name+' '+tier.name+' first payment');
   }
 }
 for(const html of [cards,rates]){
   const count=html===cards?9:plans.length;
   assert.equal(html.match(/class="replacement"/g)?.length,2);
   assert.equal(html.match(/class="replacement no-replacement"/g)?.length,2);
   assert.equal(html.match(/class="replacement purchase-only"/g)?.length,count-4);
   assert.equal(html.match(/murr-art art-/g)?.length,count);
   const blocks=html===cards?html.split('<article class="card">').slice(1):html.split('<div class="rate">').slice(1);
   assert.equal(blocks.length,count);
   for(const [i,block] of blocks.entries()){
     const p=plans[i];
     assert.ok(block.includes('href="/#plan/'+p.id+'"'));
     const label=p.regular?'Замена при регулярных продлениях':p.period==='once'?'Без замены аккаунта':'Покупка без замены';
     assert.ok(block.includes(label),p.name+' must say '+label);
     if(p.regular)assert.ok(block.includes('Первый платёж '));
   }
   assert.doesNotMatch(html,/Бесплатная замена при блокировке|При регулярной оплате через Murr заменим/);
   assert.doesNotMatch(html,/По запросу/);
   assert.doesNotMatch(html,/(?:Продление от|>от|подтвердит итог|подтвердит поддержка)/);
   assert.doesNotMatch(html,/NaN|undefined|>0 \$|>null|по запросу<\/strong> в месяц/);
   assert.ok(html.includes('Claude &lt;Pro&gt; &amp; &quot;Max&quot;'));
   assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
   assert.doesNotMatch(html,/<script>alert|private-marker|onclick=|Unavailable|One-off|Other brand/);
   for(const p of plans.slice(0,9))assert.ok(html.includes('href="/#plan/'+p.id+'"'));
 }
 assert.ok(prices.includes('href="/#plan/test4"'));
 assert.match(rates,/Минимум 5 мест · <span data-usd="29\.99" data-qty="5">149,95 \$<\/span> в месяц/);
 assert.equal(rates.match(/Минимум /g)?.length,1);
 sql.exec("UPDATE murr_products SET price_cents=1355 WHERE id='ca'");
 assert.ok((await storePage('/prices',base,db)).includes('<span data-usd="13.55">13,55 $</span>'));

 const links={
   '/prices':['/payment','/guides/claude-plans','/guides/claude-usage-limits'],
   '/payment':['/prices','/#orders','/#profile','/#support','/#catalog'],
   '/support':['/#orders','/#support','/payment','/guides/claude-login-support','mailto:support@murr.ac']
 };
 assert.deepEqual([...storeRoutes.keys()].sort(),Object.keys(links).sort());
 const titles=new Set(),descriptions=new Set();
 for(const [path,name] of storeRoutes){
   const html=await storePage(path,base,db);
   const url=base+path;
   assert.doesNotMatch(html,/парол|логин/i);
   if(path!=='/prices'){
     assert.equal(html.match(/href="\/prices#compare"/g)?.length,1);
     assert.doesNotMatch(html,/id="compare"/);
     assert.match(html,/только если вы регулярно продлеваете подписку на этом же аккаунте через Murr/);
     assert.match(html,/Покупка аккаунта, первый платёж и единоразовая оплата сами по себе права на замену не дают/);
     assert.match(html,/Для ранее оплаченных заказов действуют <a href="\/terms">условия на момент оплаты/);
     assert.doesNotMatch(html,/комисси|выпуск карты|наценк|марж/i);
   }
   if(path==='/payment')assert.match(html,/В свой аккаунт вы входите сами/);
   if(path==='/support')assert.match(html,/Найдите номер заказа/);
   assert.equal(html.match(/<h1>/g)?.length,1);
   const title=html.match(/<title>([^<]+)<\/title>/)?.[1];
   const description=html.match(/<meta name="description" content="([^"]+)"/)?.[1];
   assert.ok(title?.includes('Murr')&&description?.length>30);
   assert.ok(title.includes('Claude')&&title.includes('ChatGPT'));
   for(const [id,name] of requests){
    assert.ok(html.includes('href="/#plan/'+id+'"'),path+' links '+id);
    assert.ok(html.includes(name),path+' mentions '+name);
   }
   titles.add(title);descriptions.add(description);
   assert.equal(html.match(/rel="canonical"/g)?.length,1);
   assert.ok(html.includes('rel="canonical" href="'+url+'"'));
   assert.ok(html.includes('property="og:url" content="'+url+'"'));
   assert.ok(html.includes('property="og:image" content="'+base+'/visual/store.png"'));
   assert.ok(html.includes('rel="icon" type="image/png"'));
   assert.ok(html.includes('src="/reading.js"'));
   assert.ok(html.includes('max-image-preview:large'));
   assert.doesNotMatch(html,/noindex|\/(?:api|admin)\b/i);
   const header=html.match(/<header>[\s\S]*?<\/header>/)?.[0];
   assert.ok(header,path+' missing store toolbar');
   const active=header.match(/<a\b[^>]*aria-current="page"[^>]*>/g)||[];
   assert.equal(active.length,1,path+' selected nav item');
   assert.ok(active[0].includes('href="'+path+'"'),path+' current link');
   for(const href of ['/',...storeRoutes.keys(),'/guides',...links[path]])assert.ok(html.includes('href="'+href+'"'),path+' → '+href);
   const crumbs=JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
   assert.equal(crumbs['@type'],'BreadcrumbList');
   assert.deepEqual(crumbs.itemListElement.map(c=>[c.position,c.name,c.item]),[[1,'Murr',base+'/'],[2,name,url]]);
 }
 assert.equal(titles.size,3);
 assert.equal(descriptions.size,3);
 for(const path of ['/admin','/','/prices/extra','/guides','__proto__'])assert.equal(await storePage(path,base,db),null);
 // New paid entries must replace matching enquiries, including a different ID.
 add('paid-gpt','Подписка ChatGPT',2749,1,1,3,1,'month','');
 add('pay-claude','Оплата Claude',3950,1,1,4,1,'once','');
 add('stopped','  оплата chatGPT  ',2100,1,1,5,0,'once','');
 const updated=await activePlans(db);
 assert.deepEqual(updated.filter(p=>p.inquiry).map(p=>p.id),['pay-claude','pay-claude-regular','pay-chatgpt-regular']);
 assert.ok(!updated.some(p=>['chatgpt','pay-chatgpt','stopped'].includes(p.id)));
 assert.equal(updated.find(p=>p.id==='paid-gpt').brand,'chatgpt');
 assert.equal(updated.find(p=>p.id==='pay-claude').brand,'pay-claude');
 const revised=await storePage('/prices',base,db);
 assert.ok(revised.includes('27,49 $')&&!revised.includes('39,5 $'));
 assert.match(revised,/>Купить</);
 assert.doesNotMatch(revised,/href="\/#plan\/(?:chatgpt|pay-chatgpt|stopped)"/);
 assert.equal(revised.match(/class="replacement"/g)?.length,2);
 assert.equal(revised.match(/class="replacement no-replacement"/g)?.length,1);
 assert.equal(revised.match(/class="replacement purchase-only"/g)?.length,updated.length-3);
 for(const path of storeRoutes.keys()){
   const page=await storePage(path,base,db);
   assert.doesNotMatch(page,/href="\/#plan\/(?:chatgpt|pay-chatgpt|stopped)"|Оплата ChatGPT/);
   assert.ok(page.includes('href="/#plan/paid-gpt"'));
 }
 // Dedicated Claude landing pages are discoverable alongside the actual ordering links.
 sql.exec("DELETE FROM murr_products");
 const levels=[['cp','pro'],['cm','max'],['cu','ultra']];
 for(const [id,level] of levels)add(id,'Аккаунт с Claude '+level);
 const landing=await storePage('/prices',base,db);
 const home=firstCards(await activePlans(db));
 for(const [id,level] of levels){
   for(const html of [landing,home]){
     assert.ok(html.includes('href="/claude/'+level+'"'),level+' details');
     assert.ok(html.includes('href="/#plan/'+id+'"'),level+' checkout');
   }
   assert.ok(landing.includes('src="/visual/claude-'+level+'.webp" width="480" height="270"'));
 }
 sql.exec("UPDATE murr_products SET available=0 WHERE id='cp'; UPDATE murr_products SET brand='chatgpt' WHERE id='cm'; UPDATE murr_products SET period='once' WHERE id='cu'");
 add('other-pro','Аккаунт с Claude Pro');
 for(const html of [await storePage('/prices',base,db),firstCards(await activePlans(db))]){
   assert.doesNotMatch(html,/href="\/claude\/(?:pro|max|ultra)"|src="\/visual\/claude-(?:pro|max|ultra)\.webp"/);
   assert.ok(html.includes('href="/#plan/other-pro"'));
 }
 console.log('PASS store pages: live catalog, prices, team minimum, escaping, links, metadata and breadcrumbs');
}finally{sql.close()}

// Exercise the live price update against a disposable database. A second boot
// must not reset a manual edit, even if it restores the original price.
const migration=new DatabaseSync(':memory:');
try{
 migration.exec(`CREATE TABLE murr_products(id TEXT PRIMARY KEY,brand TEXT,period TEXT,name TEXT,price_cents INTEGER,min_qty INTEGER,available INTEGER,updated TEXT);
 CREATE TABLE murr_settings(key TEXT PRIMARY KEY,value TEXT);
 INSERT INTO murr_products VALUES
 ('cp','claude','month','Аккаунт с Claude Pro',4500,1,1,''),
 ('cm','claude','month','Аккаунт с Claude Max',17900,1,1,''),
 ('cu','claude','month','Аккаунт с Claude Ultra',34900,1,1,''),
 ('ts','claude','month','Аккаунт с Claude Team Standard',5500,2,1,''),
 ('tp','claude','month','Аккаунт с Claude Team Premium',22500,2,1,''),
 ('guide','claude','once','PDF',500,1,1,'')`);
 const db={prepare:q=>({bind:(...args)=>()=>migration.prepare(q).run(...args)}),batch:ops=>ops.map(op=>op())};
 const prices=()=>Object.fromEntries(migration.prepare('SELECT id,price_cents FROM murr_products').all().map(row=>[row.id,row.price_cents]));
 await publishAccountRates(db);
 assert.deepEqual(prices(),{cp:6600,cm:22900,cu:43300,ts:6400,tp:26800,guide:500});
 migration.exec("UPDATE murr_products SET price_cents=4500 WHERE id='cp'");
 await publishAccountRates(db);
 assert.equal(prices().cp,4500);
 migration.exec("DELETE FROM murr_settings; UPDATE murr_products SET price_cents=4800 WHERE id='cp'");
 await publishAccountRates(db);
 assert.equal(prices().cp,4800);
 // The withdrawn card is hidden once. Other cards and a later decision of the owner stay as they are.
 migration.exec("INSERT INTO murr_products VALUES ('p25a39187d2684439','','once','Проверка',5000,1,1,'')");
 const shown=()=>migration.prepare('SELECT id FROM murr_products WHERE available=1').all().map(row=>row.id);
 const others=shown().filter(id=>id!=='p25a39187d2684439');
 await withdrawDocumentCheck(db);
 assert.deepEqual(shown(),others);
 migration.exec("UPDATE murr_products SET available=1 WHERE id='p25a39187d2684439'");
 await withdrawDocumentCheck(db);
 assert.equal(shown().length,others.length+1);
}finally{migration.close()}
