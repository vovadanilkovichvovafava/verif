// Payment enquiries are ordinary stored user messages. Never trust a client-supplied
// classification, price, contact or payment status. Only these labels leave the shop.
const services={claude:'Claude',chatgpt:'ChatGPT',both:'Claude и ChatGPT',other:'Подписка'};
const modes={once:'Единоразовая оплата',regular:'Регулярная оплата',new:'Новая подписка',renew:'Продление',pay:'Оплата подписки'};
export function paymentTitle(kind){
 if(kind==='balance')return 'Пополнение баланса Murr';
 const [service,mode]=String(kind).split(':');
 return Object.hasOwn(services,service)&&Object.hasOwn(modes,mode)?
  (service==='other'?'':services[service]+' · ')+modes[mode]:'';
}
export function messageNumber(value){
 const n=Number(value);
 return Number.isSafeInteger(n)&&n>0&&String(n)===String(value)?n:null;
}
export function paymentIntent(value){
 if(typeof value!=='string')return '';
 // Product names in a basket are editable. A name such as "Возврат" must
 // never turn a private payment conversation back into a general question.
 if(value.startsWith('Хочу пополнить баланс Murr через USDT.\n'))return 'balance';
 const s=' '+value.normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[^a-zа-я0-9]+/g,' ').trim()+' ';
 const claude=/ (?:claude|кл[оа]у?д[а-я]*) /.test(s);
 const chat=/ (?:chat ?gpt|чат ?(?:гпт|джипити)|гпт|gpt|чатгпт[а-я]+) /.test(s);
 const service=chat?(claude?'both':'chatgpt'):claude?'claude':'other';
 // Claims of past payment, disputes, refusals and errors are not new requests.
 if(/ (?:не (?:хочу|буду|могу|нужно|получается|надо)|отмен[а-я]*|возврат[а-я]*|верните|оплатил[аи]?|оплачен[аоы]?|пополн(?:ил[аи]?|ен[ао]?)|перев[ео]л[аи]?|ошибк[а-я]*|списал[а-я]*|не (?:прош[а-я]+|зачисл[а-я]+|приш[а-я]+|проходит)) /.test(s))return '';
 if(/ (?:что такое|чем отлич[а-я]*|в чем разница|как работает|статус|прошла|зачислена|проверьте оплату|подтвердите оплату) /.test(s))return '';
 const topUp=/ (?:пополнить|пополните|пополнение|пополнения|добавить (?:деньги|средства)|закинуть (?:деньги|средства)) /.test(s);
 if(topUp&&(/ (?:баланс[а-я]*|кошелек|счет[а]?|murr|мурр) /.test(s)||service==='other'))return 'balance';
 const once=/ (?:единоразов|разов)[а-я]* (?:оплат[а-я]*|платеж[а-я]*) | (?:разово|единоразово|один раз) /.test(s);
 const regular=/ (?:регулярн|постоянн|ежемесячн)[а-я]* (?:оплат[а-я]*|платеж[а-я]*|продлени[а-я]*) | (?:регулярно|постоянно|ежемесячно) /.test(s);
 const renew=/ (?:продлить|продлите|продление|продлеваю) /.test(s);
 const buy=/ (?:купить|покупаю|приобрести|оформить|оформите|подключить|подключите) /.test(s);
 const pay=/ (?:оплатить|оплатите|оплачу|заплатить|оплачивать|выставьте счет|дайте реквизиты|пришлите реквизиты|ссылку на оплату|полную сумму и порядок оплаты) /.test(s);
 const objective=service!=='other'||/ (?:подписк[а-я]*|тариф[а-я]*|аккаунт[а-я]*) /.test(s);
 if(!(topUp||pay||((buy||renew)&&objective)||((once||regular)&&/ оплат[а-я]* /.test(s))||
    (service!=='other'&&/ (?:оплата|оплату|заявка на оплату|что нужно для оформления) /.test(s))))return '';
 return service+':'+(once?'once':regular?'regular':renew?'renew':buy?'new':'pay');
}

// A guest may ask about supported payment methods, but cannot open a USDT enquiry.
export function cryptoIntent(value){
 if(typeof value!=='string')return false;
 const s=' '+value.normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[^a-zа-я0-9]+/g,' ').trim()+' ';
 if(!/ (?:[0-9]*u ?s ?d ?t|юсдт|юсдити|тезер[а-я]*|tether|крипт[а-я]*|trc ?20|erc ?20) /.test(s))return false;
 return !!paymentIntent(value)||/ (?:заявк[ауи]|реквизиты|кошелек|оплат[ау]|оплачу|перевести|хочу купить|готов платить|хочу заплатить|хочу через) /.test(s);
}
