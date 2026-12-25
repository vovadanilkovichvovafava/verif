// Plays a recorded visit in the admin. The page is rebuilt in a frame that cannot run scripts, whatever the recording holds.
'use strict';
window.murrPlayer=(()=>{
 const BLOCK=/^(script|style|link|meta|base|iframe|frame|object|embed|template|noscript|video|audio)$/i;
 const DROP=/^(on|data-|srcset$|srcdoc$|name$|action$|formaction$|autofocus$|target$|download$|ping$|nonce$|background$|poster$)/i;
 const LULL=1500;
 const text=v=>String(v??'').replace(/[<>"'&]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const length=ms=>{const s=Math.max(0,Math.round(ms/1000));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
 const clock=t=>new Date(t).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
 const icon=d=>'<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+d+'"/></svg>';
 const play=icon('M7 4.5v15l12-7.5Z'),pause=icon('M8 5v14M16 5v14');
 const allowed=(name,value)=>!DROP.test(name)&&(/^(xlink:)?href$/i.test(name)?value.startsWith('#'):/^src$/i.test(name)?/^\/(img\/[\w.-]+|icon[\w.-]*)$/.test(value):!/url\((?!["']?#)/i.test(value));

 let box=null,part=null,parts=[],about={},events=[],times=[],total=0,next=0,position=0,running=false,speed=1,brisk=true,last=0,turn=0,scene='';
 let frame,page,body,modal,scale=1,size=[1280,800];
 const $=q=>box.querySelector(q);

 // Text of the recording becomes elements in a detached document, where nothing loads or runs, and is cleaned there.
 const lab=document.implementation.createHTMLDocument('');
 function build(parent,html){
  const holder=lab.importNode(parent,false);holder.innerHTML=html;
  for(const el of [...holder.querySelectorAll('*')]){
   if(BLOCK.test(el.localName)){el.remove();continue}
   for(const a of [...el.attributes])if(!allowed(a.name,a.value))el.removeAttribute(a.name)
  }
  return [...holder.childNodes]
 }
 const find=where=>where===''?body:where.split('.').reduce((el,i)=>el?.children[i],body);
 // A window over the page is opened as a real one, so it looks as the visitor saw it.
 function windows(root){
  root.querySelectorAll('dialog[open]').forEach(d=>{if(modal.has(d))return;d.removeAttribute('open');d.showModal();modal.add(d)});
  if(document.activeElement===frame)$('.cin-play').focus({preventScroll:true})
 }
 function fill(el,html){
  el.replaceChildren(...build(el,html));
  if(scene)el.querySelectorAll('.etch').forEach(art=>{if(!art.childNodes.length)art.replaceChildren(...build(art,scene))});
  windows(el)
 }
 function apply(e,live){
  const kind=e[1];
  if(kind===0){modal=new WeakSet();size=[e[3],e[4]];fit();fill(body,e[2]);page.defaultView.scrollTo({left:e[5],top:e[6],behavior:'instant'})}
  else if(kind===1){
   for(const [where,html] of e[2]){const el=find(where);if(el)fill(el,html)}
   for(const [where,name,value] of e[3]){
    const el=find(where);if(!el)continue;
    if(name==='open'&&el.localName==='dialog'){if(value!==null){if(!el.open)el.showModal();modal.add(el)}else if(el.open){el.close();modal.delete(el)}}
    else if(value===null)el.removeAttribute(name);else if(allowed(name,value))el.setAttribute(name,value)
   }
   if(document.activeElement===frame)$('.cin-play').focus({preventScroll:true})
  }
  else if(kind===2)point(e[2],e[3],live);
  else if(kind===3){if(e[4]==='mouse')point(e[2],e[3],live);if(live)tap(e[2],e[3]);else if(e[4]!=='mouse')$('.cin-cursor').hidden=true}
  else if(kind===4){const to={left:e[3],top:e[4],behavior:'instant'};if(e[2]==='*')page.defaultView.scrollTo(to);else find(e[2])?.scrollTo(to)}
  else if(kind===5){const el=find(e[2]);if(!el)return;if(el.localName==='select')el.selectedIndex=Number(e[3]);else if(/^(checkbox|radio)$/.test(el.type))el.checked=!!e[3];else if('value' in el)el.value=e[3]}
  else if(kind===6){size=[e[2],e[3]];fit()}
  else if(kind===7)$('.cin-away').hidden=!e[2]
 }
 function point(x,y,live){const c=$('.cin-cursor');c.hidden=false;c.classList.toggle('live',!!live);c.style.translate=x+'px '+y+'px'}
 function tap(x,y){const t=document.createElement('i');t.style.left=x+'px';t.style.top=y+'px';$('.cin-taps').append(t);setTimeout(()=>t.remove(),900)}
 function fit(){
  const stage=$('.cin-stage'),screen=$('.cin-screen');if(!stage)return;
  const [w,h]=size,room=stage.getBoundingClientRect();
  scale=Math.min(1,room.width/w,room.height/h)||1;
  screen.style.width=w+'px';screen.style.height=h+'px';screen.style.scale=scale;screen.style.setProperty('--back',1/scale);
  screen.style.left=(room.width-w*scale)/2+'px';screen.style.top=(room.height-h*scale)/2+'px'
 }

 // Playing time: long silences are cut short unless the owner wants them.
 function measure(){
  let at=0,before=0;
  times=events.map(e=>{const gap=Math.max(0,e[0]-before);before=Math.max(before,e[0]);at+=brisk?Math.min(gap,LULL):gap;return at});
  total=at+700;
  const bar=$('.cin-seek');bar.max=Math.round(total);
  $('.cin-marks').innerHTML=events.map((e,i)=>e[1]===3?'<i style="left:'+100*times[i]/total+'%"></i>':'').join('')
 }
 function show(){
  const bar=$('.cin-seek');bar.value=Math.round(position);bar.style.setProperty('--done',100*position/total+'%');
  bar.setAttribute('aria-valuetext',length(position)+' из '+length(total));
  $('.cin-time').textContent=length(position)+' / '+length(total);
  let current=null;for(const row of box.querySelectorAll('.cin-list button')){row.removeAttribute('aria-current');if(Number(row.dataset.at)<next)current=row}
  current?.setAttribute('aria-current','true');
  if(running&&current&&current!==show.row){const list=$('.cin-list');list.scrollTop=current.offsetTop-list.clientHeight/2}
  show.row=current
 }
 function seek(to){
  to=Math.min(total,Math.max(0,to));
  if(to<position)next=0;
  if(next===0){$('.cin-cursor').hidden=true;$('.cin-away').hidden=true}
  $('.cin-taps').replaceChildren();
  while(next<events.length&&times[next]<=to)step(false);
  // After a jump windows and cards stand in their places at once.
  page.getAnimations().forEach(a=>{try{a.finish()}catch{}});
  position=to;show()
 }
 // A damaged piece is passed over, the rest still plays.
 function step(live){try{apply(events[next],live)}catch(e){console.warn(e)}next++}
 function tick(at){
  if(!running)return;
  position=Math.min(total,position+Math.min(250,at-last)*speed);last=at;
  while(next<events.length&&times[next]<=position)step(true);
  if(position>=total){
   run(false);show();
   // The visit goes on in its next recording, if the page was opened again.
   const more=parts[parts.indexOf(part)+1];if(more)load(more.part).catch(failed);return
  }
  show();if(running)requestAnimationFrame(tick)
 }
 function run(want){
  if(want&&position>=total)seek(0);
  running=want;const b=$('.cin-play');b.innerHTML=want?pause:play;b.setAttribute('aria-label',want?'Пауза':'Смотреть');
  if(want){last=performance.now();requestAnimationFrame(tick)}
 }
 const loaded=make=>new Promise(resolve=>{make.addEventListener('load',resolve,{once:true})});

 async function load(id){
  const mine=++turn;run(false);part=parts.find(p=>p.part===id);events=[];
  box.querySelectorAll('.cin-parts button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.part===id));
  const word=$('.cin-word');word.hidden=false;word.textContent='Загружаем запись…';box.classList.add('waiting');
  const res=await fetch('/api/admin/replay?visit='+about.visit+'&part='+id,{cache:'no-store'});
  if(res.status===401)return location.replace('/login?next=admin');
  const got=await res.json().catch(()=>({}));if(mine!==turn||!box)return;
  if(!res.ok||!got.events?.length){word.textContent=got.error||'Не удалось загрузить запись. Попробуйте ещё раз.';return}
  if(!scene)try{scene=new DOMParser().parseFromString(await (await fetch('/')).text(),'text/html').querySelector('.etch')?.innerHTML||''}catch{}
  if(mine!==turn||!box)return;
  // Without allow-scripts the frame runs nothing. allow-same-origin only lets this page rebuild what is inside.
  frame=document.createElement('iframe');frame.setAttribute('sandbox','allow-same-origin');frame.inert=true;frame.tabIndex=-1;frame.title='Экран посетителя';
  frame.srcdoc='<!doctype html><html lang="ru"><head><link rel="stylesheet" href="/style.css"></head><body></body></html>';
  const ready=loaded(frame);$('.cin-frame').replaceChildren(frame);await ready;if(mine!==turn||!box)return;
  page=frame.contentDocument;body=page.body;modal=new WeakSet();
  events=got.events;next=0;position=0;
  const taps=events.map((e,i)=>[e,i]).filter(([e])=>e[1]===3);
  $('.cin-count').textContent=taps.length;
  $('.cin-list').innerHTML=taps.map(([e,i])=>'<li><button data-at="'+i+'" class="'+(e[6]?'':'blank-tap')+'"><span>'+text(e[6]?e[5]||'Кнопка без подписи':'Мимо кнопок')+'</span><time>'+clock(part.at+e[0])+'</time></button></li>').join('')||'<li class="cin-none">Нажатий не было.</li>';
  measure();word.hidden=true;box.classList.remove('waiting');seek(0);run(true)
 }
 function close(){turn++;running=false;watcher.disconnect();box?.remove();box=null}
 const watcher=new ResizeObserver(()=>{if(box)fit()});

 function open(given){
  if(box)close();
  about=given;parts=given.parts;show.row=null;
  box=document.createElement('dialog');box.id='cinema';box.setAttribute('aria-labelledby','cin-title');
  box.innerHTML='<div class="cin-top"><div><h2 id="cin-title">'+text(about.title)+'</h2><p>'+text(about.note)+'</p></div><button class="round cin-close" aria-label="Закрыть">'+icon('M6 6l12 12M18 6 6 18')+'</button></div>'+
   (parts.length>1?'<div class="cin-parts" role="group" aria-label="Записи посещения">'+parts.map(p=>'<button data-part="'+p.part+'" aria-pressed="false">'+clock(p.at)+' · '+length(p.length)+'</button>').join('')+'</div>':'')+
   '<div class="cin-main"><div class="cin-stage"><div class="cin-screen"><div class="cin-frame"></div><div class="cin-taps"></div><span class="cin-cursor" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 2v17l4.6-4.2 3 6.6 3.1-1.4-3-6.5H18Z"/></svg></span></div><p class="cin-away" hidden>Вкладка свёрнута</p><p class="cin-word" role="status"></p></div>'+
   '<section class="cin-side"><h3>Нажатия · <span class="cin-count">0</span></h3><ol class="cin-list"></ol></section></div>'+
   '<div class="cin-bar"><button class="round cin-play" aria-label="Смотреть">'+play+'</button><div class="cin-line"><div class="cin-marks" aria-hidden="true"></div><input class="cin-seek" type="range" min="0" max="1" step="any" value="0" aria-label="Момент записи"></div><span class="cin-time">0:00 / 0:00</span>'+
   '<div class="cin-speed" role="group" aria-label="Скорость">'+[1,2,4].map(n=>'<button data-speed="'+n+'" aria-pressed="'+(n===speed)+'">'+n+'×</button>').join('')+'</div><label class="cin-skip"><input type="checkbox"'+(brisk?' checked':'')+'>Пропускать паузы</label></div>';
  document.body.append(box);
  box.addEventListener('close',close);
  box.addEventListener('click',e=>{
   // Presses here are not the admin's own buttons.
   e.stopPropagation();const b=e.target.closest('button');if(!b)return;
   if(b.classList.contains('cin-close'))return box.close();
   if(b.dataset.part)return load(b.dataset.part).catch(failed);
   if(b.dataset.speed){speed=Number(b.dataset.speed);box.querySelectorAll('[data-speed]').forEach(x=>x.setAttribute('aria-pressed',x===b));return}
   if(!events.length)return;
   if(b.classList.contains('cin-play'))run(!running);
   else if(b.dataset.at){seek(times[Number(b.dataset.at)]-900);run(true)}
  });
  $('.cin-seek').addEventListener('input',e=>{if(events.length)seek(Number(e.target.value))});
  $('.cin-skip input').addEventListener('change',e=>{
   brisk=e.target.checked;if(!events.length)return;
   const here=next;measure();position=here?times[here-1]:0;show()
  });
  box.addEventListener('keydown',e=>{if(e.key===' '&&!e.target.closest('button,input')&&events.length){e.preventDefault();run(!running)}});
  box.showModal();watcher.observe($('.cin-stage'));fit();
  load(parts[0].part).catch(failed)
 }
 function failed(){if(box){const word=$('.cin-word');word.hidden=false;word.textContent='Не удалось открыть запись. Проверьте соединение и попробуйте ещё раз.'}}
 return {open}
})();
