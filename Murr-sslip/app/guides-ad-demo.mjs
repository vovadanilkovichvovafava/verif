// Static examples match the article. The interactive report never posts data.
const example=[[9000,180,90,9],[1000,60,60,6]];
export function adDemo(en=false){
 const fields=en?['Impressions','Clicks','Spend, USD','Purchases']:['Показы','Клики','Расход, USD','Покупки'];
 const heading=en?'Check your numbers':'Проверьте свои цифры';
 const rates=['CTR','CPC, USD','CR','CPA, USD'];
 const groups=example.map((values,i)=>`<fieldset><legend>${en?'Campaign':'Кампания'} ${i?'B':'A'}</legend>
 <div class="ad-fields">${fields.map((label,j)=>`<label>${label}<input type="text" id="ad-${i}-${j}" inputmode="${j===2?'decimal':'numeric'}" value="${values[j]}" autocomplete="off" aria-describedby="ad-format ad-error"></label>`).join('')}</div></fieldset>`).join('');
 return `<section class="ad-demo" id="ad-demo" hidden aria-labelledby="ad-heading">
 <h2 id="ad-heading">${heading}</h2>
 <p id="ad-format">${en?'Type whole counts and spend to the nearest cent. Your numbers stay in this tab.':'Укажите целые количества и расход с точностью до цента. Все расчёты остаются в этой вкладке.'}</p>
 <div class="ad-forms">${groups}</div>
 <p role="status" id="ad-error"></p>
 <div id="ad-results" aria-live="polite" aria-atomic="true">
 <div class="ad-scroll" tabindex="0" role="region" aria-label="${en?'Campaign comparison':'Сравнение кампаний'}">
 <table><caption>${en?'Rates calculated from totals':'Показатели по суммам'}</caption>
 <thead><tr><th scope="col">${en?'Metric':'Метрика'}</th><th scope="col">A</th><th scope="col">B</th><th scope="col">${en?'Total':'Итого'}</th></tr></thead>
 <tbody>${rates.map((label,j)=>`<tr><th scope="row">${label}</th>${[0,1,2].map(i=>`<td id="ad-rate-${i}-${j}"></td>`).join('')}</tr>`).join('')}</tbody></table>
 </div><p id="ad-totals"></p></div>
 <p>${en?'CR counts purchases per click. A dash means the denominator is zero.':'CR — доля покупок от числа кликов. Прочерк означает, что делитель равен нулю.'}</p>
 <div class="ad-actions"><button type="button" id="ad-download">${en?'Download input CSV':'Скачать данные CSV'}</button>
 <button type="button" id="ad-reset">${en?'Restore example':'Вернуть пример'}</button></div>
 </section><script defer src="/ads-demo.js"></script>`;
}

export const adDemoCSS=`
.read .ad-jump{display:none}
.read article:has(.ad-demo:not([hidden])) .ad-jump{display:block}
.read .ad-demo{scroll-margin-top:24px;background:#eeebe2;border-radius:20px;margin-block:28px;padding:clamp(14px,3vw,24px);font-size:1rem}
.read .ad-demo h2{margin-top:0}
.ad-demo [hidden],.ad-demo[hidden],.ad-demo #ad-error:empty{display:none}
.ad-demo fieldset{margin:0;padding:0;border:0;min-width:0}
.ad-demo legend,.ad-demo caption{font-weight:600;text-align:left;padding:0 0 8px}
.ad-forms,.ad-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}
.ad-fields{gap:10px}
.ad-fields label{font-size:.875rem;display:grid;gap:4px;align-content:end}
.ad-fields input{width:100%;min-width:0;box-sizing:border-box;font:inherit;font-size:1rem;border:1px solid #b5afa2;background:#fffefa;color:#252421;border-radius:10px;padding:9px}
.ad-fields input[aria-invalid=true]{border-color:#a33f20}
.ad-demo #ad-error{margin:14px 0;color:#912f16}
.ad-demo :focus-visible{outline:2px solid #9c4125;outline-offset:2px}
.ad-scroll{overflow:auto;margin-block:20px 10px}
.read .ad-demo th,.read .ad-demo td{white-space:nowrap;overflow-wrap:normal;padding:8px 4px;font-size:.92rem}
.read .ad-demo td:last-child{font-weight:600;color:#84371e}
.ad-demo p{font-size:.9rem}
.ad-actions{display:flex;gap:10px;flex-wrap:wrap}
.ad-actions button{border:1px solid #afa798;color:#252421;background:#fffefa;border-radius:24px;padding:10px 15px;cursor:pointer;font:inherit}
.ad-actions button:first-child{color:#fffefa;background:#27241f;border-color:#27241f}
.ad-actions button:disabled{opacity:.54;cursor:default}
@media(max-width:650px){.ad-forms{grid-template-columns:1fr}}
@media(max-width:420px){.read .ad-demo th,.read .ad-demo td{font-size:.8rem;padding-inline:3px}.ad-actions button{flex-grow:1}}
`;

function setupAds(){
 const get=id=>document.getElementById(id);
 const root=get('ad-demo');
 if(!root)return;
 const en=document.documentElement.lang==='en';
 const numbers=new Intl.NumberFormat(en?'en-US':'ru-RU');
 const pct=new Intl.NumberFormat(en?'en-US':'ru-RU',{style:'percent',maximumFractionDigits:2});
 const cash=n=>new Intl.NumberFormat(en?'en-US':'ru-RU',{minimumFractionDigits:n,maximumFractionDigits:n});
 const money=cash(2),cpc=cash(3);
 const fields=[0,1].map(i=>[0,1,2,3].map(j=>get('ad-'+i+'-'+j)));
 const download=get('ad-download'),error=get('ad-error'),results=get('ad-results');
 function read(value,spend){
  const text=value.trim();
  if(!spend)return /^\d{1,12}$/.test(text)?Number(text):null;
  const match=/^(\d{1,12})(?:[.,](\d{1,2}))?$/.exec(text);
  return match?100*Number(match[1])+Number((match[2]||'').padEnd(2,'0')):null;
 }
 function update(){
  let invalid=false;
  const rows=fields.map(group=>group.map((el,j)=>{
   const value=read(el.value,j===2);
   el.setAttribute('aria-invalid',String(value===null));
   if(value===null)invalid=true;
   return value;
  }));
  download.disabled=invalid;results.hidden=invalid;
  error.textContent=invalid?(en?'Enter 1 to 12 digits per field, without signs or thousands separators. Spend can include up to two decimals.':'Введите от 1 до 12 цифр без знаков и разделителей тысяч. Для расхода можно добавить до двух цифр после запятой.'):'';
  if(invalid)return;
  const sums=rows[0].map((n,j)=>n+rows[1][j]);
  const ratio=(n,d,fmt)=>d?fmt.format(n/d):'—';
  [...rows,sums].forEach(([views,clicks,cents,orders],i)=>{
   const metrics=[ratio(clicks,views,pct),ratio(cents,100*clicks,cpc),ratio(orders,clicks,pct),ratio(cents,100*orders,money)];
   metrics.forEach((value,j)=>{get('ad-rate-'+i+'-'+j).textContent=value});
  });
  const [v,c,s,p]=sums.map((n,j)=>j===2?money.format(n/100):numbers.format(n));
  get('ad-totals').textContent=en?`Impressions ${v} · Clicks ${c} · Spend $${s} · Purchases ${p}`:
    `Показы ${v} · Клики ${c} · Расход ${s} USD · Покупки ${p}`;
  return rows;
 }
 root.addEventListener('input',update);
 get('ad-reset').addEventListener('click',()=>{
  fields.flat().forEach(el=>{el.value=el.defaultValue});
  update();fields[0][0].focus();
 });
 download.addEventListener('click',()=>{
  const rows=update();
  if(!rows)return;
  // Only validated numeric values and fixed labels enter the CSV.
  const csv=['campaign,impressions,clicks,spend,purchase',
    ...rows.map(([v,c,s,p],i)=>[i?'B':'A',v,c,(s/100).toFixed(2),p].join(',')),''].join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;link.download='murr-campaigns.csv';
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 });
 update();root.hidden=false;
}
export const adDemoScript='('+setupAds.toString()+')();';
