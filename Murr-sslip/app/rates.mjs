import {calculateQuote} from './quote-calculator.mjs';

// Monthly USD list prices before local tax. Team uses one payment for the
// minimum two-seat order. Round each seat up so the minimum covers costs.
const claude=[
 ['Pro',20,'cp',45],['Max',100,'cm',179],['Ultra',200,'cu',349],
 ['Team Standard',25,'ts',55,2],['Team Premium',125,'tp',225,2]
];
const gpt=[['Plus',20],['Pro 100',100],['Pro 200',200],['Pro 500',500]];
const priceTiers=(rows,transaction)=>rows.map(([name,monthly,id,previous,seats=1])=>{
 const q=calculateQuote({bill:monthly*seats,issue:15,transaction});
 if(!q.start?.ok||!q.once?.ok||!q.repeat?.ok)throw Error('Invalid tariff: '+name);
 const each=o=>Math.ceil(o.total/(100*seats));
 return {id,name,previous,seats,first:each(q.start),single:Math.max(each(q.once),each(q.repeat)+1),renewal:each(q.repeat)};
});
const accounts=priceTiers(claude,.50);
const chat=priceTiers(gpt,1.71);
// Payments on a customer's existing account are quoted separately from
// ready-made accounts. Keep the catalogue migration and all other plans intact.
const individualPayments={
 cp:{single:52,first:55,renewal:35},
 cm:{single:179,first:189,renewal:169},
 cu:{single:339,first:355,renewal:335}
};
const claudePayments=accounts.map(t=>({...t,...individualPayments[t.id]}));
// Only customer-facing dollar amounts leave the server.
export function publishedTiers(p){
 return (p.service==='Claude'?claudePayments:chat).map(t=>({
  name:t.name+(t.seats>1?' · за место, от 2':''),
  amount:p.regular?t.renewal:p.service?t.single:t.first,
  ...(p.regular?{first:t.first}:{})
 }));
}

// A single, guarded change to the live catalogue. Never rewrite a price the
// owner has edited, historical orders, or settings outside this release.
export async function publishAccountRates(db){
 const marker='prices_20261226_v1',now=new Date().toISOString();
 const query=(sql,...args)=>db.prepare(sql).bind(...args);
 await db.batch([
  ...accounts.map(t=>query(
   "UPDATE murr_products SET price_cents=?, updated=? WHERE id=? AND brand='claude' AND period='month' AND name=? AND price_cents=? AND available=1 AND min_qty=? AND NOT EXISTS (SELECT 1 FROM murr_settings WHERE key=?)",
   t.first*100,now,t.id,'Аккаунт с Claude '+t.name,t.previous*100,t.seats,marker)),
  query("INSERT INTO murr_settings (key,value) VALUES (?,?) ON CONFLICT(key) DO NOTHING",marker,now)
 ]);
}

// The document check is no longer sold. Hide it once: the owner stays free to edit or delete the card.
export async function withdrawDocumentCheck(db){
 const marker='withdraw_20261230_v1',now=new Date().toISOString();
 await db.batch([
  db.prepare('UPDATE murr_products SET available=0, updated=? WHERE id=? AND NOT EXISTS (SELECT 1 FROM murr_settings WHERE key=?)').bind(now,'p25a39187d2684439',marker),
  db.prepare('INSERT INTO murr_settings (key,value) VALUES (?,?) ON CONFLICT(key) DO NOTHING').bind(marker,now)
 ]);
}
