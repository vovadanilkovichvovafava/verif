// Embedded verbatim in the admin script. Render only aggregate counts, never
// visit details. A missing transition on an older server is not a zero.
export function visitFunnel(t){
 if(!t?.transitions||!Array.isArray(t.steps))return '';
 const pairs=[
  ['product','Карточка товара → добавление в корзину'],
  ['cart','Добавление в корзину → оформление'],
  ['checkout','Оформление → созданный заказ'],
  ['auth','Форма входа → вход или регистрация'],
  ['payform','Форма USDT → заявка принята сайтом']
 ];
 const rows=pairs.map(([kind,label])=>{
  const opened=t.steps.find(step=>step.kind===kind)?.n,done=t.transitions[kind];
  if(!Number.isSafeInteger(opened)||!Number.isSafeInteger(done)||done<0||done>opened)return '';
  const ratio=opened?100*done/opened:0;
  const percent=opened?ratio.toLocaleString('ru-RU',{maximumFractionDigits:1})+'%':'—';
  const count=opened?done.toLocaleString('ru-RU')+' из '+opened.toLocaleString('ru-RU'):'Нет сессий';
  return '<div class="split-row"><span>'+label+'</span><b>'+count+'</b><small>'+percent+
   '</small><i class="track" aria-hidden="true"><u style="width:'+ratio+'%"></u></i></div>';
 }).join('');
 if(!rows)return '';
 return '<section class="box split wide"><h2>Конверсия между шагами</h2>'+
  '<p class="box-sub">В каждой строке показано, сколько сессий с первым действием дошли до второго. Повторные действия в одной сессии считаем один раз.</p>'+
  rows+'<p class="box-sub">Заявка на оплату в USDT передаётся оператору. Поступление денег проверяется отдельно.</p></section>';
}
