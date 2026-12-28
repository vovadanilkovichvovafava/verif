// The form and printable ticket are local. Only the number is linked to a buyer.
const articles=[
 ['404','Выложил в прод, потому что у меня работает.','Свидетель по делу — мой ноутбук.'],
 ['001','Мой язык программирования — русский.','Стаж определяется по длине переписки.'],
 ['418','Попросил «чуть красивее» 47 раз.','Дизайнер просит защиты свидетелей.'],
 ['500','Нажал «Принять всё». Всё принялось.','Смягчающее обстоятельство — был бэкап.'],
 ['403','Назначил себя сеньором за выходные.','Стажёр на допросе оказался тем же лицом.'],
 ['200','Код работает. Объяснить не могу.','Экспертиза тоже не смогла.'],
 ['429','Потратил все токены на одну кнопку.','Кнопка по делу проходит как потерпевшая.'],
 ['302','Попросил исправить баг. Баг переехал.','Дело передано по месту нового бага.']
];
function normalize(value,handle=false){
 const text=String(value||'').normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu,' ').replace(/\s+/gu,' ').trim();
 return handle?text.replace(/^@/,'').replace(/[^\p{L}\p{N}._-]/gu,'').slice(0,20).replace(/[\uD800-\uDBFF]$/,''):text.slice(0,48).replace(/[\uD800-\uDBFF]$/,'');
}

function certificate({name,project,line,number,issued},articles,clean){
 const safe=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
 const id=/^\d{6}$/.test(number)?number:'010127';
 const handle=clean(name,true)||'vibecoder';
 const projectName=clean(project)||'Бот, который напоминает лечь спать';
 const [law,reason]=articles[Number.isInteger(line)?line:0]||articles[0];
 const ink='#102f50',grey='#46617e',red='#b92e28';
 const txt=(x,y,s,size=32,weight=500,color=ink,anc='start',mono=false)=>{
  // Estimate the width conservatively, including wide Cyrillic capitals and emoji.
  const units=Array.from(s).reduce((n,c)=>n+(/[\s.,!'|:;]/.test(c)?.32:/[ШЩМЖЮФЫДMW@%]/.test(c)||c.codePointAt(0)>0x2fff?1.06:/[A-ZА-ЯЁ]/.test(c)?.77:.61),0);
  const max=anc==='end'?x-380:(x===90?888:960);
  const fit=units*size>max&&anc!=='middle'&&x<165?' textLength="'+max+'" lengthAdjust="spacingAndGlyphs"':'';
  return '<text x="'+x+'" y="'+y+'" font-size="'+size+'" fill="'+color+'" font-family="'+(mono?'Menlo, Courier New, monospace':'Arial, sans-serif')+'" font-weight="'+weight+'" text-anchor="'+anc+'"'+fit+'>'+safe(s)+'</text>';
 };
 const head=(x,y,s,align='start')=>txt(x,y,s,27,700,grey,align,true);
 const code=Array.from({length:47},(_,i)=>'<rect x="'+(64+i*6)+'" y="1155" width="'+(1+(Number(id[i%6])+i)%5)+'" height="74"/>').join('');
 const title=Array.from(projectName);
 const split=title.length>28?Math.ceil(title.length/2):0;
 let at=split;
 if(split){
  const spaces=title.map((ch,i)=>ch===' '?i:0).filter(i=>i>0&&i<=32&&title.length-i-1<=32);
  if(spaces.length)at=spaces.sort((a,b)=>Math.abs(a-split)-Math.abs(b-split))[0];
 }
 const projectLines=at?[title.slice(0,at).join('').trim(),title.slice(at).join('').trim()]:[projectName];
 const projectText=projectLines.map((s,i)=>txt(64,projectLines.length===1?554:527+48*i,s,43,700)).join('');
 return '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350" role="img" aria-label="Шуточный талон Murr для вайбкодера">'+
    '<path fill="#fffdf5" d="M0 0H1080V1063a24 24 0 0 0 0 48v239H0v-239a24 24 0 0 0 0-48Z"/>'+
    '<g transform="translate(62 40) scale(2.2)"><path fill="'+ink+'" d="M4 23 3 6Q3 2 7 5L16 11Q23 9 30 11L39 4Q43 1 43 7L42 25Q42 41 23 41Q4 41 4 23"/><g fill="#fffdf5"><ellipse cx="16" cy="23" rx="4" ry="6"/><ellipse cx="30" cy="23" rx="4" ry="6"/></g><g fill="'+ink+'"><ellipse cx="17" cy="23" rx="2" ry="4"/><ellipse cx="31" cy="23" rx="2" ry="4"/></g><path fill="#ef855b" d="M20 29h6l-3 3z"/></g>'+
    txt(180,111,'Murr',68,800)+head(1018,74,'ОТДЕЛ ВАЙБКОДИНГА','end')+
    head(1018,112,'ПАРОДИЯ   /   ФОРМА ВК-01','end')+
    '<path stroke="'+ink+'" stroke-width="4" d="M62 158H1018M62 167H1018"/>'+
    txt(60,239,'ТАЛОН НА ГОСРАССТРЕЛ',53,800)+txt(55,341,'ВК-'+id,94,800,ink,'start',true)+
    '<g transform="rotate(-8 830 330)"><rect x="656" y="286" width="352" height="90" rx="8" fill="#fffdf5" stroke="'+red+'" stroke-width="6"/><rect x="665" y="295" width="334" height="72" rx="3" fill="none" stroke="'+red+'" stroke-width="2"/>'+
    txt(832,345,issued?'СМЯГЧЕНО':'ОБРАЗЕЦ',45,800,red,'middle')+'</g>'+
    txt(62,419,'@'+handle,47,780)+head(63,475,'ПРОЕКТ, ЗА КОТОРЫЙ МЕНЯ СУДЯТ')+projectText+
    '<rect x="62" y="609" width="956" height="159" rx="12" fill="#eaf0f6"/>'+
    head(90,663,'СТАТЬЯ '+law+'  /  ВАЙБКОДИНГ')+txt(90,726,reason,39,700)+
    head(63,838,'ПОСТАНОВЛЕНИЕ')+txt(60,900,'За сам факт вайбкодинга назначить',46,700)+
    txt(60,958,'госрасстрел и тут же заменить его',46,700)+
    txt(61,1016,'покупкой подписки Claude Pro в Murr.',46,800,red)+
    '<path stroke="#7891a9" stroke-width="3" stroke-dasharray="16 14" d="M42 1087H1038"/>'+
    '<g fill="'+ink+'">'+code+'</g>'+txt(61,1288,'MURR.AC/VIBE',35,800,ink,'start',true)+
    head(1018,1161,'ОКНО 01  /  01.01.2027','end')+
    txt(1018,1222,'При себе иметь ноутбук',41,700,ink,'end')+
    txt(1018,1285,'и объяснение, как это работает.',34,500,grey,'end')+'</svg>';
}
export function vibePreview({name='vibecoder',project='Мессенджер для тех, кто не отвечает',line=0,number='010127',issued=true}={}){
 return certificate({name,project,line,number,issued},articles,normalize);
}

function vibeClient(settings,makeTicket,clean){
 'use strict';
 const {demo,articles}=settings;
 const $=id=>document.getElementById(id);
 const storage='murr-ticket-v2';
 const query=new URLSearchParams(location.search);
 const shareUrl='https://murr.ac/vibe?utm_source=share&utm_medium=referral&utm_campaign=vibe2027';
 const choices=Array.from(document.querySelectorAll('input[name="line"]'));
 const selected=()=>Math.max(0,choices.findIndex(button=>button.checked));
 let saved={};
 if(!demo){
  try{saved=JSON.parse(sessionStorage.getItem(storage))||{}}catch{}
 }
 $('name').value=clean(saved.name,true);
 $('project').value=clean(saved.project);
 if(Number.isInteger(saved.line)&&choices[saved.line])choices[saved.line].checked=true;
 let number=/^\d{6}$/.test(saved.number)?saved.number:'010127';
 let issued=!!(saved.issued&&$('name').value&&$('project').value);
 const returning=!!(issued&&saved.attach&&query.get('return')==='account');
 let svg='',seq=0;
 function remember(attach=false){
  if(demo)return;
  try{sessionStorage.setItem(storage,JSON.stringify({attach,issued,number,name:clean($('name').value,true),project:clean($('project').value),line:selected()}))}catch{}
 }
 function draw(){
  const line=selected();
  svg=makeTicket({name:$('name').value,project:$('project').value,line,number,issued},articles,clean);
  $('ticket').innerHTML=svg;
  $('caption').textContent=issued?'Талон ВК-'+number:'Образец талона';
  $('comment').textContent=articles[line][2];
 }
 function paint(){
  seq++;
  $('entry').hidden=issued;
  $('result').hidden=!issued;
  $('tools').hidden=!issued;
  $('page').classList.toggle('ready',issued);
  $('caseTitle').textContent=issued?'Талон выдан':'Госрасстрел для вайбкодеров';
  $('lead').textContent=issued?'ВК-'+number+' · '+articles[selected()][2]:'Достаточно самого факта вайбкодинга. Если код работает, это отягчающее обстоятельство.';
  $('notice').textContent='';$('copy').hidden=true;
  $('signin').hidden=true;$('retry').hidden=true;
  $('caseText').textContent='При себе иметь ноутбук. Объяснительную можно написать с помощью Claude.';
  draw();
 }
 // The ticket already exists when we check the account. A stale response
 // from a previous form must never repaint or submit a different number.
 async function attach(want){
  if(demo||!issued)return;
  const current=++seq,folio=number;
  $('retry').hidden=true;
  const request=async post=>{
   const response=await fetch('/api/vibe',{cache:'no-store',credentials:'same-origin',...(post?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({number:folio}),keepalive:true}:{})});
   if(!response.ok)throw Error();
   const item=await response.json();
   if(typeof item.registered!=='boolean'||typeof item.number!=='string')throw Error();
   return item;
  };
  try{
   let info=await request(false);
   if(current!==seq)return;
   if(info.registered&&info.number!==folio&&want)info=await request(true);
   if(current!==seq)return;
   if(info.registered&&info.number===folio){
    $('caseText').textContent='Талон ВК-'+folio+' прикреплён к профилю Murr. Картинку сохрани на устройство.';
   }else if(info.registered){
    $('caseText').textContent='Этот номер можно прикрепить к профилю Murr.';
    $('retry').hidden=false;
   }else{
    $('caseText').textContent='Талон уже твой. Войди, если хочешь сохранить его номер в профиле Murr.';
    $('signin').hidden=false;
   }
  }catch{
   if(current!==seq)return;
   $('caseText').textContent='Талон готов. Не удалось проверить привязку к профилю. Картинку можно скачать прямо сейчас.';
   $('retry').hidden=false;
  }
 }
 $('entry').addEventListener('input',()=>{
  $('name').setCustomValidity('');$('project').setCustomValidity('');draw();
 });
 $('more').onclick=()=>{
  const past=selected(),next=(past+1+Math.floor(Math.random()*(choices.length-1)))%choices.length;
  choices[next].checked=true;
  if(next>2)$('extra').open=true;
  draw();
 };
 $('entry').onsubmit=e=>{
   e.preventDefault();
   const raw=$('name').value.trim(),name=clean(raw,true),project=clean($('project').value);
   $('name').setCustomValidity(name&&raw.replace(/^@/,'').normalize('NFC')===name?'':'Введите ник до 20 знаков. Подойдут буквы, цифры, точка, дефис и подчёркивание.');
   $('project').setCustomValidity(project?'':'Напишите название или пару слов о проекте.');
   if(!$('entry').reportValidity()||issued)return;
   $('name').value=name;$('project').value=project;
   number=String(Math.floor(100000+Math.random()*900000));
   issued=true;
   remember();paint();
   $('folio').focus({preventScroll:true});
   $('folio').scrollIntoView({block:'nearest'});
   void attach(true);
 };
 $('edit').onclick=()=>{
   issued=false;number='010127';remember();paint();$('name').focus();
 };
 if(!demo){
  $('retry').onclick=()=>attach(true);
  for(const a of document.querySelectorAll('#signin a'))a.addEventListener('click',()=>remember(true));
 }
  function download(blob,extension,file){
    const href=URL.createObjectURL(blob);
    const link=document.createElement('a');
    link.href=href;
    link.download='Murr-VK-'+file+'.'+extension;
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(href),30000);
  }
  $('download').onclick=async()=>{
    if(!issued || !svg)return;
    $('download').disabled=true;
    $('notice').textContent='';
    const current=svg, file=number;
    try {
      const image=new Image();
      // The public CSP allows data: images but intentionally forbids blob: images.
      image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(current);
      await image.decode();
      const canvas=document.createElement('canvas');
      canvas.width=1440;canvas.height=1800;
      canvas.getContext('2d').drawImage(image,0,0,1440,1800);
      const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      if (!png) throw new Error();
      download(png,'png',file);
    } catch {
      download(new Blob([current],{type:'image/svg+xml;charset=utf-8'}),'svg',file);
      $('notice').textContent='В этом браузере PNG недоступен. Сохраняем исходник SVG.';
    }finally{$('download').disabled=false}
  };
  if(!demo) $('share').onclick=async()=>{
    try {
      if(navigator.share){
        await navigator.share({title:'Госрасстрел для вайбкодеров · Murr',url:shareUrl});
        return;
      }
    } catch(e) { if(e.name==='AbortError')return; }
    try {
      await navigator.clipboard.writeText(shareUrl);
      $('notice').textContent='Ссылка на форму скопирована. Ник и проект в неё не попали.';
    }catch{
      $('copy').hidden=false;
      $('copy').value=shareUrl;
      $('copy').focus();
      $('copy').select();
      $('notice').textContent='Скопируйте выделенную ссылку.';
    }
  };

 if(selected()>2)$('extra').open=true;
 paint();
 if(issued)void attach(returning);
 if(returning){
  remember(false);
  history.replaceState(null,'',location.pathname);
 }
}
function script(demo){
 return '('+vibeClient.toString()+')('+JSON.stringify({demo,articles})+', '+certificate.toString()+', '+normalize.toString()+');';
}
export const vibeScript=script(false);

const css = `
:root{color-scheme:light;--ink:#0e2d4d;--red:#b83027;--grey:#48617c;--rule:#c5d2e0;--blue:#164ec7;--fog:#edf3f9}
*{box-sizing:border-box}
body{margin:0;color:var(--ink);background:var(--fog);font:16px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif}
[hidden]{display:none!important}
button,input,a{font:inherit}
button,a {touch-action:manipulation}
button{color:inherit;cursor:pointer;background:none;border:none;padding:0}
button:disabled{opacity:.68;cursor:progress}
a{color:var(--blue);text-decoration-thickness:1px;text-underline-offset:3px}
:focus-visible{outline:3px solid #d87b17;outline-offset:3px}
h1,h2,p{margin:0}
.wrap{max-width:1160px;margin:auto;padding-inline:28px}
.row,.mark,.bar,.actions,.tools{display:flex;align-items:center;gap:12px}
.row,.bar{justify-content:space-between}
header{background:#fff;border-bottom:1px solid var(--rule)}
.bar{min-height:75px}
.mark{gap:9px;color:#242421;font-size:30px;font-weight:780;letter-spacing:-.05em;text-decoration:none}
.bar>span:not(.mark),.over,.row,.footnote{font:650 12px/1.4 Menlo,monospace;text-transform:uppercase;letter-spacing:.07em}
.bar>span:not(.mark),.footnote,.small{color:var(--grey)}
main{padding-block:38px}
.grid{display:grid;grid-template-columns:1fr .96fr;gap:clamp(24px,4vw,54px);align-items:start}
.over{margin:3px 0 17px;color:var(--red)}
.over:before{content:"";display:inline-block;width:8px;height:8px;margin-right:8px;background:var(--red);border-radius:50%}
h1{font-size:clamp(38px,4.7vw,62px);line-height:1;letter-spacing:-.055em}
.lead{margin:18px 0 23px;font-size:clamp(17px,1.58vw,19px);color:var(--grey);line-height:1.43}
.box{padding:24px;border:1px solid var(--rule);border-radius:15px;background:#fff}
.cap,legend{display:block;font-weight:680;line-height:1.3;margin:0 0 10px;padding:0}
.small{font-size:14px;font-weight:400}
input[type=text]{min-width:0;width:100%;border:1px solid #97aeca;padding:12px 14px;border-radius:8px;background:white;color:var(--ink)}
input::placeholder{color:#647993}
fieldset{padding:0;margin:20px 0;border:none;min-width:0}
.choice{display:flex;padding:12px;gap:11px;cursor:pointer;border:1px solid var(--rule);border-radius:9px;align-items:center;font-size:15px;line-height:1.35}
.choice+.choice{margin-top:7px}
.choice:has(:checked){background:#eff5ff;color:#113e98;border-color:#1c54cb}
.choice input{width:18px;height:18px;flex-shrink:0;margin:0;accent-color:var(--blue)}
.btn{display:inline-flex;align-items:center;justify-content:center;line-height:1.26;padding:14px 15px;border-radius:9px;background:var(--blue);border:1px solid var(--blue);color:white;text-decoration:none;font-weight:650;text-align:center;min-height:48px}
.btn:hover{background:#103ba2}
.alt{background:#fff;color:var(--blue);border-color:#b1c8ee}
.alt:hover{background:#eef4fc}
.full{width:100%}
.inset{font-size:14px;color:var(--grey);margin-top:14px}
#result:focus{outline:none}
#part{color:var(--blue);margin-bottom:13px;font-size:13px;letter-spacing:.02em;font-weight:650}
h2{font-size:clamp(23px,2.4vw,29px);line-height:1.11;letter-spacing:-.03em}
#desc{margin:13px 0 20px}
.actions,.tools{flex-wrap:wrap}
.actions .btn,.tools .btn{flex:1}
.edit{margin-top:15px;color:var(--blue);text-decoration:underline;text-underline-offset:3px}
.folio{min-width:0;padding:20px clamp(16px,2.25vw,30px) 25px;border-radius:18px;background-color:#123256;background-image:repeating-radial-gradient(ellipse at 75% 82%,#c9ddfd10 0 1px,transparent 1px 14px);color:#fff}
.row{margin-bottom:15px}
.row span:last-child{font-weight:500;color:#bbd1ec}
#ticket svg{display:block;width:100%;height:auto;filter:drop-shadow(0 10px 12px #05132b66);border-radius:6px}
.tools{margin-top:20px}
.tools .btn{font-size:15px;background:#0d2b4a;border-color:#a6bbd1}
.tools .btn:hover{background:#1d466d}
.tools #download{background:#fff;color:#123256}
.tools #download:hover{background:#e4efff}
#notice:not(:empty),#copy{margin-top:13px;font-size:14px}
footer{padding-bottom:22px}
.footer{border-top:1px solid var(--rule);padding-top:17px;font-size:14px;color:var(--grey)}
.footer p+p{margin-top:7px}
#error:not(:empty){color:var(--red);margin-bottom:9px}
#retry,#blocked{margin-bottom:16px}
#blocked p{margin:12px 0}
.demo{background:#ffedc5;color:#714419;text-align:center;font-size:14px;padding:10px 15px;font-weight:650}
@media(max-width:900px){
 .wrap{padding-inline:19px;max-width:620px}
 .grid{grid-template-columns:1fr;gap:21px}
 .bar{min-height:62px}
 main{padding-block:25px}
 .box{padding:19px}
 .bar>span:not(.mark),.row{font-size:10px}
 .lead{margin:14px 0 17px}
 .over{margin-bottom:14px}
 .mark{font-size:26px}
 .mark svg{width:32px}
 .choice{padding:11px}
 .folio{padding:16px}
}
@media(max-width:460px){
 .wrap{padding-inline:14px}
 .box{padding:15px}
 .tools{gap:8px}
 .tools .btn{padding:11px 9px;font-size:14px}
 .row{letter-spacing:.01em}
 .bar>span:not(.mark){display:none}
}

.btn:focus-visible,summary:focus-visible{outline:3px solid #ee9b19;outline-offset:3px}
.bar{min-height:64px}.mark{font-size:27px}.mark svg{width:34px}
.badge{font-size:12px;font-style:normal;letter-spacing:.03em;font-weight:600;background:#eff4fa;color:#365578;padding:5px 10px;border-radius:20px}
main{padding-block:24px}.wrap{max-width:1180px}
.path{display:flex;align-items:center;gap:12px;font-size:14px;color:var(--grey);margin-bottom:20px}.path i{font-style:normal;color:#7991ad}
.grid{gap:clamp(20px,3vw,42px);grid-template-columns:1.13fr 1fr}
.over{margin:0 0 12px}.lead{font-size:17px;margin:12px 0 20px}
h1{font-size:clamp(38px,4.2vw,55px);max-width:500px;line-height:1.02}
label{cursor:pointer}.fields{display:grid;grid-template-columns:minmax(120px, .75fr) minmax(0,1.35fr);gap:12px}
.fields label{min-width:0;font-weight:650;font-size:15px}
.fields input{font-size:16px;margin-top:8px;font-weight:400}.fields .prefix{display:block;position:relative}
.prefix b{position:absolute;left:12px;top:21px;font-weight:500;color:#68809c}.prefix input{padding-left:34px}
input[type=text]:focus{outline:2px solid #164ec7;outline-offset:-1px}
fieldset{margin-bottom:12px}legend{font-size:18px;margin-bottom:11px}
.choice{padding:10px 12px;gap:10px;display:grid;grid-template-columns:18px 1fr auto;font-size:15px;line-height:1.28}
.choice tt{color:var(--grey);font:500 12px Menlo,monospace}
summary,.textbtn{cursor:pointer;color:var(--blue);font-size:14px;font-weight:600}
#extra{margin:13px 0 0}#extra[open] summary{margin-bottom:10px}
#extra[open] .collapsed{display:none}#extra:not([open]) .expanded{display:none}
#more{margin-top:12px;float:right;position:relative;z-index:1}
#comment{color:#516885;margin-top:13px;font-size:14px;clear:both}
.inset{font-size:13px;line-height:1.42;margin-top:12px}
.box{padding:22px;border-radius:18px}.box,.folio{box-shadow:0 3px 8px #18396008}
.folio{padding:19px 24px 23px}.row{font-size:12px}
.folio:focus{outline:none}.line{display:flex;align-items:center;justify-content:space-between;gap:14px;font-size:14px;margin:17px 0 0;color:#d4e5ff}
.line b{color:#fff;font-size:15px;white-space:nowrap}.line b:before{display:inline-block;content:'';vertical-align:1px;width:8px;height:8px;margin-right:8px;border-radius:50%;background:#76e3ae}
.line span{text-align:right;font-size:13px}
#notice{font-size:14px}.tools .btn{min-height:48px}
.board{display:flex;justify-content:space-between;padding:15px 3px 0;gap:10px;color:var(--grey);font-size:13px}.board span{display:grid;gap:2px}
.board strong{color:var(--ink);font-weight:650;font-size:15px}
#result h2{margin-bottom:7px}#caseText{line-height:1.48;color:var(--grey)}
.actions{margin-top:17px}
#retry,#edit{margin-top:17px}
#entry .btn{margin-top:4px}
@media(max-width:900px){
 .grid{grid-template-columns:1fr}.grid.ready .folio{grid-row:1}.grid.ready .receiptTitle{display:none}
 .bar{min-height:58px}.folio{padding:17px}.path{margin-bottom:16px}
 .grid.ready .line{display:none}.line{font-size:12px}
 .box{padding:17px}.ready .over{display:none}
 .grid.ready .left{margin-top:-4px}
}
@media(max-width:560px){
 main{padding-block:18px}.path{font-size:12px;gap:9px}.fields{grid-template-columns:1fr;gap:12px}
 h1{font-size:36px}.lead{font-size:15px;margin-bottom:14px}
 .cap{font-size:15px}fieldset{margin-top:14px}.choice{font-size:14px}
 .line b{font-size:13px}.line span{font-size:12px}
 .board{gap:5px;flex-wrap:wrap;font-size:12px}.board strong{font-size:13px}
 .bar>span:not(.mark){display:none}.row{font-size:10px}
 .folio{padding:14px}.tools{margin-top:12px}.btn{font-size:15px}
 .badge{font-size:11px}.over{font-size:10px}.mark{font-size:24px}
}
@media(max-width:355px){.choice tt{display:none}.choice{grid-template-columns:18px 1fr}.tools .btn{font-size:13px}}
@media print{
 header,.path,.line,.left,.row,.tools,#copy,#notice,footer,.demo{display:none!important}
 .grid,.wrap,.folio,body{display:block;max-width:none;padding:0;margin:0;background:#fff}
 #ticket svg{height:94vh;filter:none}
}
`;

const logo = '<svg aria-hidden="true" width="40" height="38" viewBox="0 0 46 44"><path fill="#252421" d="M4 23 3 6Q3 2 7 5L16 11Q23 9 30 11L39 4Q43 1 43 7L42 25Q42 41 23 41Q4 41 4 23"/><g fill="#fff6e2"><ellipse cx="16" cy="23" rx="4" ry="6"/><ellipse cx="30" cy="23" rx="4" ry="6"/></g><g fill="#252421"><ellipse cx="17" cy="23" rx="2" ry="4"/><ellipse cx="31" cy="23" rx="2" ry="4"/></g><path fill="#ef855b" d="M20 29h6l-3 3z"/></svg>';

export function vibePage({demo=false}={}) {
  const title='Госрасстрел для вайбкодеров · Murr';
  const description='А ты за что виновен? Впиши ник и проект, выбери статью и получи свой шуточный талон. Электронная очередь Murr для вайбкодеров.';
  return `<!doctype html>
<html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<meta name="robots" content="noindex,follow">
<meta name="referrer" content="no-referrer">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:type" content="website">
<meta property="og:url" content="https://murr.ac/vibe">
<meta property="og:site_name" content="Murr">
<meta property="og:image" content="https://murr.ac/vibe-cover.png?v=2">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Murr. Постановление за сам факт вайбкодинга. Новогодняя пародия.">
<meta name="twitter:card" content="summary_large_image">
${demo?'':'<link rel="icon" href="/icon.svg">'}
<style>${css}</style>
</head><body>
${demo?'<div class="demo">Пробный бланк · Данные остаются в браузере</div>':''}
<header><div class="wrap bar">
${demo?'<span class="mark">'+logo+'Murr</span>':'<a class="mark" href="/">'+logo+'Murr <i class="badge">Пародия</i></a>'}
<span>Бюро исправительных работ</span>
${demo?'':'<a href="/#profile">Кабинет</a>'}
</div></header>

<main class="wrap">
<noscript>Для выдачи талона включите JavaScript в браузере.</noscript>
<nav class="path" aria-label="Разделы"><span>Услуги</span><i>›</i><span>ИТ и магия</span><i>›</i><b>Запись на 1 января</b></nav>
<div class="grid" id="page">
<section class="left">
<div class="receiptTitle">
<p class="over">Электронная очередь · ВК-01</p>
<h1 id="caseTitle">Госрасстрел для вайбкодеров</h1>
<p class="lead" id="lead">Достаточно самого факта вайбкодинга. Если код работает, это отягчающее обстоятельство.</p>
</div>
<form id="entry" class="box" autocomplete="off">
<div class="fields">
<label>Твой ник<span class="prefix"><b aria-hidden="true">@</b><input id="name" type="text" required maxlength="21" placeholder="vibecoder" spellcheck="false" autocapitalize="off" autocomplete="off" data-private></span></label>
<label>За какой проект?<input id="project" type="text" required maxlength="48" placeholder="Бот, который будит кота" autocomplete="off" data-private></label>
</div>
<fieldset><legend>А ты за что виновен?</legend>
${articles.map(([law,text],i)=>(i===3?'<button type="button" class="textbtn" id="more">↻ Наугад</button><details id="extra"><summary><span class="collapsed">Ещё 5 статей</span><span class="expanded">Свернуть статьи</span></summary>':'')+'<label class="choice"><input type="radio" name="line" value="'+i+'" '+(!i?'checked':'')+'><span>'+text+'</span><tt>§ '+law+'</tt></label>').join('')}
</details>
<p id="comment" aria-live="polite"></p>
</fieldset>
<button class="btn full" type="submit" id="issue">Получить талон →</button>
<p class="inset">Талон выдаётся сразу, без регистрации. Ник и проект остаются в этой вкладке и на талоне.${demo?'':' Если ты уже вошёл в Murr, в профиле сохранится номер последнего талона.'}</p>
</form>
<div class="box" id="result" hidden>
<h2>Дело принято</h2>
<p id="caseText"></p>
<div class="actions" id="signin" hidden>
${demo?'':'<a class="btn" href="/#vibe-register">Регистрация</a><a class="btn alt" href="/#vibe-login">Войти</a>'}
</div>
<button type="button" id="retry" class="btn alt full" hidden>Прикрепить номер талона</button>
<button type="button" class="edit" id="edit">Оформить ещё один талон</button>
${demo?'':'<div class="actions"><a class="btn alt" href="/#catalog">Встать на путь исправления →</a></div>'}
</div>
<div class="board"><span>Госпошлина<strong>0 ₽</strong></span><span>Срок выдачи<strong>Сразу</strong></span><span>Оригиналы документов<strong>В голове у Claude</strong></span></div>
</section>
<section class="folio" id="folio" tabindex="-1" aria-label="Талон">
<div class="row"><span id="caption" aria-live="polite">Образец талона</span><span>01.01.2027</span></div>
<div id="ticket" data-private></div>
<div class="tools" id="tools" hidden>
<button class="btn" id="download" type="button">Скачать PNG ↓</button>
${demo?'':'<button class="btn" id="share" type="button">Поделиться формой</button>'}
</div>
<p role="status" id="notice"></p>
<input type="text" id="copy" aria-label="Ссылка на страницу" readonly hidden>
<div class="line"><b>Окно № 1 открыто</b><span>Окно № 2 ушло за контекстом</span></div>
</section>
</div>
</main>
<footer class="wrap"><div class="footer">
<p>Шуточный сервис Murr. С госорганами не связан. Покупка добровольная.</p>
</div></footer>
${demo?'<script>'+script(true)+'</script>':'<script src="/vibe.js" defer></script>'}
</body></html>`;
}
