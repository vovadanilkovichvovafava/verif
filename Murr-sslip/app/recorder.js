// Records what a visitor sees on the storefront and where they press, for the owner's «Посещения» page.
// What is typed never leaves the browser: fields and everything marked data-private become dots here, before sending.
'use strict';
window.murrRecorder=(()=>{
 const BLOCK=new Set(['script','style','link','meta','base','iframe','frame','object','embed','template','noscript','video','audio']);
 const VOID=new Set(['br','hr','img','input','wbr','area','col','source','track']);
 const DROP=/^(on|data-|aria-label|srcset$|srcdoc$|title$|name$|action$|formaction$|value$|autofocus$|target$|download$|ping$|nonce$)/i;
 const GAP=5000,FULL=150000;
 const quote=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
 const dots=s=>s.replace(/\S/g,'•');
 // The little sparks around a pressed heart come and go by themselves, so they are not part of the page.
 const skipped=n=>n.nodeType===1&&(BLOCK.has(n.localName)||n.classList.contains('fleck'));
 const kids=el=>[...el.children].filter(c=>!skipped(c));
 const hidden=el=>!!el.closest('[data-private]');

 // An attribute as the recording keeps it, or null. Links lose their address: some hold one-time codes.
 function attribute(name,value){
  if(DROP.test(name))return null;
  if(/^(xlink:)?href$/.test(name))return value.startsWith('#')?value:'#';
  if(name==='src')return /^\/(img\/[\w.-]+|icon[\w.-]*)$/.test(value)?value:null;
  return /url\((?!["']?#)/i.test(value)?null:value
 }
 function write(node,veil){
  if(node.nodeType===3)return node.data.trim()?quote(veil?dots(node.data):node.data):node.data?' ':'';
  if(node.nodeType!==1||skipped(node))return '';
  const tag=node.localName;veil=veil||node.hasAttribute('data-private');
  let out='<'+tag;
  for(const a of node.attributes){const value=attribute(a.name,a.value);if(value!==null)out+=' '+a.name+'="'+quote(value)+'"'}
  if(VOID.has(tag))return out+'>';
  // The drawing on the front page never changes, so the player takes it from the site itself.
  return out+'>'+(tag==='textarea'||node.classList.contains('etch')?'':inside(node,veil))+'</'+tag+'>'
 }
 const inside=(el,veil)=>[...el.childNodes].map(n=>write(n,veil)).join('');
 // Where an element is, as positions from the page's body. Null when it is not on the recorded page.
 function place(el){
  const steps=[];
  for(;el!==document.body;el=el.parentElement){if(!el?.parentElement)return null;const at=kids(el.parentElement).indexOf(el);if(at<0)return null;steps.unshift(at)}
  return steps.join('.')
 }
 const value=el=>el.localName==='select'?String(el.selectedIndex):/^(checkbox|radio)$/.test(el.type)?el.checked?'1':'':el.type==='password'?el.value?'••••••••':'':dots(el.value.slice(0,300));
 // The words on a control, for the list of presses.
 function words(el){
  if(hidden(el))return 'Скрытый текст';
  const said=el.getAttribute('aria-label')||el.closest('label')?.querySelector('span')?.textContent||(/^(input|textarea|select)$/.test(el.localName)?el.getAttribute('placeholder')||'поле':'');
  if(said)return said.trim().slice(0,80);
  let text='';const walk=n=>{if(n.nodeType===3)text+=n.data+' ';else if(n.nodeType===1&&!skipped(n)&&!n.hasAttribute('data-private'))n.childNodes.forEach(walk)};
  walk(el);return text.replace(/\s+/g,' ').trim().slice(0,80)
 }

 let on=false,options={},part='',count=0,zero=0,events=[],weight=0,queue=[],busy=false;
 let known=new WeakMap(),dirty=new Set(),marks=new Map(),settling=0,moved=0,pointer='mouse',resizing=0;
 const slides=new Map();
 const now=()=>Math.round(performance.now()-zero);
 function put(event,size=30){if(!on)return;events.push(event);weight+=size;if(weight>FULL){cut();pump()}}

 function fields(){
  document.querySelectorAll('input,textarea,select').forEach(el=>{
   const v=value(el);if(known.get(el)===v)return;
   const where=v===''&&!known.has(el)?null:place(el);known.set(el,v);
   if(where!==null)put([now(),5,where,v])
  })
 }
 const above=(el,set)=>{for(let up=el.parentElement;up;up=up.parentElement)if(set.has(up))return true;return false};
 // Every changed place is written once, as it is now. A place inside another changed place is already in it.
 function settle(){
  clearTimeout(settling);settling=0;
  gather(observer.takeRecords());
  if(dirty.size||marks.size){
   const parts=[],names=[];let size=30;
   for(const el of dirty){
    if(above(el,dirty)||el.closest('.etch'))continue;
    const where=place(el);if(where===null)continue;
    const html=inside(el,hidden(el));parts.push([where,html]);size+=html.length;
    // What the fields hold is told again after the place around them is rebuilt.
    known.delete(el);el.querySelectorAll('input,textarea,select').forEach(f=>known.delete(f))
   }
   for(const [el,list] of marks){
    if(above(el,dirty)||el.closest('.etch'))continue;
    const where=place(el);if(where===null)continue;
    for(const name of list){const text=el.getAttribute(name);if(DROP.test(name))continue;const v=text===null?null:attribute(name,text);names.push([where,name,v]);size+=40+(v||'').length}
   }
   dirty.clear();marks.clear();
   if(parts.length||names.length)put([now(),1,parts,names],size)
  }
  fields()
 }
 function gather(records){
  for(const r of records){
   const el=r.target.nodeType===1?r.target:r.target.parentElement;if(!el)continue;
   if(r.type==='attributes'){if(!marks.has(el))marks.set(el,new Set());marks.get(el).add(r.attributeName)}
   else if(r.type!=='childList'||[...r.addedNodes,...r.removedNodes].some(n=>!skipped(n)))dirty.add(el)
  }
 }
 const guard=work=>event=>{if(on)try{work(event)}catch{halt()}};
 const observer=new MutationObserver(guard(records=>{gather(records);if((dirty.size||marks.size)&&!settling)settling=setTimeout(guard(settle),60)}));

 function press(e){
  if(!e.isTrusted)return;
  settle();
  const target=e.target.nodeType===1?e.target:document.body,control=target.closest('button,a,summary,input,textarea,select')||target.closest('label');
  let x=e.clientX,y=e.clientY,how=e.pointerType||pointer;
  if(!e.detail){const r=target.getBoundingClientRect();x=r.left+r.width/2;y=r.top+r.height/2;how='key'}
  put([now(),3,Math.round(x),Math.round(y),['mouse','touch','pen','key'].includes(how)?how:'mouse',control?words(control):'',control?1:0],80)
 }
 function slide(e){
  const target=e.target;if(slides.has(target))return;
  slides.set(target,setTimeout(guard(()=>{
   slides.delete(target);
   if(target===document)return put([now(),4,'*',Math.round(scrollX),Math.round(scrollY)]);
   settle();const where=place(target);if(where!==null)put([now(),4,where,Math.round(target.scrollLeft),Math.round(target.scrollTop)])
  }),110))
 }
 function move(e){
  if(e.pointerType!=='mouse'||e.timeStamp-moved<80)return;
  moved=e.timeStamp;put([now(),2,Math.round(e.clientX),Math.round(e.clientY)],18)
 }
 function resize(){clearTimeout(resizing);resizing=setTimeout(guard(()=>put([now(),6,innerWidth,innerHeight])),200)}

 function snapshot(){
  part=[...crypto.getRandomValues(new Uint8Array(8))].map(b=>b.toString(16).padStart(2,'0')).join('');
  count=0;zero=performance.now();events=[];weight=0;queue=[];known=new WeakMap();
  observer.takeRecords();dirty.clear();marks.clear();
  const html=inside(document.body,false);
  put([0,0,html,innerWidth,innerHeight,Math.round(scrollX),Math.round(scrollY)],html.length);
  fields();
  document.querySelectorAll('dialog[open],.chat').forEach(el=>{if(el.scrollTop)put([now(),4,place(el),0,Math.round(el.scrollTop)])})
 }
 function cut(){if(!events.length)return;queue.push({part,n:count++,events});events=[];weight=0}
 async function deliver(piece){
  const body=JSON.stringify({...piece,age:now()});
  // A page being closed may still send small bodies.
  const res=await fetch('/api/replay',{method:'POST',headers:{'Content-Type':'application/json'},body,keepalive:new Blob([body]).size<60000});
  if(res.status===400||res.status===413)return {stop:true};
  if(!res.ok)throw Error('later');
  return res.json()
 }
 // One piece at a time and in order. A piece that did not arrive is sent again with the next one.
 async function pump(){
  if(busy)return;busy=true;
  try{
   await options.ready();
   while(on&&queue.length){
    const piece=queue[0],answer=await deliver(piece);
    if(answer.stop){halt();break}
    if(answer.again||answer.fresh){if(answer.again)await options.reopen();if(on)snapshot();break}
    if(queue[0]===piece)queue.shift()
   }
  }catch{if(queue.length>12)halt()}finally{busy=false}
 }
 function leave(){if(!on)return;settle();cut();if(busy)for(const piece of queue)deliver(piece).catch(()=>{});else pump()}

 const listeners=[[document,'click',guard(press)],[document,'scroll',guard(slide)],[document,'pointermove',guard(move)],[document,'pointerdown',guard(e=>{pointer=e.pointerType||'mouse'})],
  [document,'input',guard(settle)],[document,'change',guard(settle)],[window,'resize',guard(resize)],[window,'pagehide',guard(leave)],
  [document,'visibilitychange',guard(()=>{put([now(),7,document.hidden?1:0]);if(document.hidden)leave()})]];
 let clock=0;
 function halt(){
  on=false;observer.disconnect();clearInterval(clock);clearTimeout(settling);events=[];queue=[];
  for(const [where,name,work] of listeners)where.removeEventListener(name,work,true)
 }
 // ready() settles when the visit is known to the shop, reopen() starts a new one after a long pause.
 function start(given){
  if(on)return;
  try{
   options=given;on=true;snapshot();
   observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true});
   for(const [where,name,work] of listeners)where.addEventListener(name,work,{capture:true,passive:true});
   cut();pump();
   clock=setInterval(guard(()=>{settle();cut();if(queue.length)pump()}),GAP)
  }catch{halt()}
 }
 return {start}
})();
