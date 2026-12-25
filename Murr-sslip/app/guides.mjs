// The text and links are editorial. Never render uploaded files, descriptions,
// private order data or arbitrary catalog HTML on these pages.
const lessons=[
  {
    path:'/guides/claude-csv-duplicates', key:'tables', label:'Таблицы',
    name:'Claude и таблицы · поиск ошибок',
    note:'Сверьте продажи и возвраты книжного магазина и найдите две ошибки в отчёте.',
    title:'Как найти дубли в CSV с Claude и проверить выручку',
    description:'Разбираем три строки продаж книжного магазина. Готовый запрос для Claude, проверка повторов по ID и ручной расчёт выручки.',
    lead:'Выгрузка показывает три продажи по 24 доллара. Сколько денег в кассе? Ответ зависит от того, какие именно поля совпали.',
    lesson:`
<h2>Сначала определите, что значит одна строка</h2>
<p>В этом учебном файле каждая строка обозначает отдельную продажу. ID присваивается при оплате. Если касса дважды выгрузит одну продажу, номер останется тем же.</p>
<figure><figcaption>Выгрузка за смену · USD</figcaption><table>
<thead><tr><th>ID</th><th>Книг</th><th>Цена</th><th>Сумма</th></tr></thead>
<tbody><tr><td>A01</td><td>2</td><td>12</td><td>24</td></tr>
<tr><td>A03</td><td>3</td><td>8</td><td>24</td></tr>
<tr><td>A01</td><td>2</td><td>12</td><td>24</td></tr></tbody></table></figure>
<h2>Скопируйте запрос вместе с данными</h2>
<pre>Каждый ID означает одну продажу. Найди полные повторы строк и отдельно покажи одинаковые ID с разными данными. Объясни, какие строки оставишь. Проверь количество × цену и выведи сумму до и после удаления полных повторов.

id,quantity,unit_price,total
A01,2,12,24
A03,3,8,24
A01,2,12,24</pre>
<details><summary>Проверить ответ</summary><p>До очистки получается 24 + 24 + 24 = 72 доллара. Строка A01 повторяется целиком. Оставляем один экземпляр A01 и строку A03. В кассе <strong>2 × 12 + 3 × 8 = 48 долларов</strong>.</p></details>
<h2>Когда совпадения нужно оставить</h2>
<p>При удалении дублей по сумме здесь останется всего 24 доллара. Но у A01 и A03 разные номера и разное количество книг. Если в вашей выгрузке один заказ занимает несколько строк, проверьте ещё и номер позиции. Иначе можно потерять часть корзины.</p>
<p>Попробуйте заменить в последней строке количество на 4. Теперь две записи A01 противоречат друг другу. Перед исправлением потребуется сверить их с чеком.</p>`
  },
  {
    path:'/guides/claude-code-first-project',key:'code',label:'Claude Code',
    name:'Claude Code · первый проект',
    note:'Соберите в терминале личную книжную полку с поиском и фильтром по статусу.',
    title:'Первый проект в Claude Code — книжная полка с поиском',
    description:'Соберите локальную HTML-страницу в Claude Code. Проверьте поиск по автору, фильтр статуса и счётчик на трёх книгах.',
    lead:'Соберём страницу для трёх книг. У двух книг один автор, но разные статусы. Такая пара поможет проверить, работает ли поиск вместе с фильтром.',
    lesson:`
<h2>Откройте пустую папку</h2>
<p>Пример рассчитан на установленный Claude Code. Если вы ещё не запускали его, начните с <a href="https://code.claude.com/docs/en/quickstart">инструкции разработчика</a>. В терминале macOS или Linux создайте новую папку и запустите в ней Claude Code.</p>
<pre>mkdir murr-books
cd murr-books
claude</pre>
<h2>Дайте задачу с примерами</h2>
<pre>Создай один файл index.html без внешних библиотек. Он должен открываться в браузере без сервера.

Покажи три книги с автором и статусом.
1. Карта ветра — Анна Рощина — Читаю
2. Северный сад — Анна Рощина — В планах
3. Долгий путь — Илья Речин — Читаю

Сделай поиск по части названия и имени автора без учёта регистра. Фильтр статуса должен работать вместе с поиском. Добавь счётчик «Показано X из 3» и кнопку сброса.</pre>
<p>Просмотрите предложенные изменения. Когда файл появится в папке, откройте его в браузере. Вначале должны быть видны все три книги.</p>
<h2>Проверьте, что условия работают вместе</h2>
<ol><li>Выберите «Читаю». Останутся «Карта ветра» и «Долгий путь».</li>
<li>Введите «рощ». Ожидается одна книга — «Карта ветра».</li>
<li>Сотрите текст поиска. Снова должны появиться две книги со статусом «Читаю».</li></ol>
<details><summary>Почему виден «Северный сад»?</summary><p>У книги подходит автор, но статус «В планах». Попросите Claude Code проверить, что список сначала учитывает оба условия, а затем пересчитывает количество видимых книг. Передайте ему точные шаги и результат, который увидели.</p></details>
<p>Повторите действия в обратном порядке. Сначала введите «РОЩ», затем выберите «Читаю». В обоих случаях должна остаться одна и та же книга.</p>`
  },
  {
    path:'/guides/claude-login-support',key:'support',label:'Помощь со входом',
    name:'Самостоятельный вход в Claude и письма в поддержку',
    note:'Памятка на случай, если не получается войти, пройти проверку или найти подписку.',
    title:'Claude возвращает на экран входа — что написать в поддержку',
    description:'Как проверить вход по ссылке из письма и описать проблему поддержке Claude. Шаблон сообщения на русском и английском без паролей и кодов.',
    lead:'Вы запросили ссылку для входа в Claude, открыли письмо и снова увидели форму входа. Прежде чем запрашивать новое письмо, проверьте, на каком устройстве вы начали вход.',
    lesson:`
<h2>Где вы открыли письмо?</h2>
<p>Если запросили ссылку на ноутбуке, а открыли её на телефоне, Claude может показать код. Введите его на том устройстве, с которого начали вход, в исходном окне Claude. Это описано в <a href="https://support.claude.com/en/articles/13189465-log-in-to-your-claude-account">справке по входу</a>.</p>
<p>Если оба действия выполняли на одном устройстве и форма появилась снова, запишите время, название браузера и текст ошибки. Если сообщения об ошибке нет, это тоже стоит указать.</p>
<h2>Как описать проблему</h2>
<p>Подставьте свои данные в квадратных скобках. Оставьте только те шаги, которые действительно выполняли.</p>
<blockquote>Здравствуйте! [Дата и время с часовым поясом] я запросил ссылку для входа в Claude в браузере [название и версия] на [устройство]. Открыл письмо на [устройство]. После нажатия на ссылку снова вижу форму входа. [Текст ошибки или «Сообщения об ошибке нет».] Подскажите, как продолжить вход?</blockquote>
<details><summary>Открыть шаблон на английском</summary>
<blockquote lang="en">Hi! On [date and time, including time zone] I requested a Claude sign-in link using [browser and version] on [device]. I opened the email on [device]. After clicking the link, I returned to the sign-in screen. [Exact error message, or “No error appeared.”] How can I complete sign-in?</blockquote></details>
<h2>Куда отправить сообщение</h2>
<p>Откройте <a href="https://support.claude.com/en/articles/9015913-how-to-get-support">официальную инструкцию по связи с поддержкой Claude</a> и выберите вариант для своего случая. Murr не имеет доступа к вашей учётной записи Claude.</p>
<p>Не пересылайте письмо целиком. Уберите из сообщения и со снимка экрана коды, ссылки для входа, данные карт и другие личные сведения.</p>`
  },
  {
    path:'/guides/claude-plans',key:'plans',label:'Личные тарифы',
    title:'Claude Pro, Max или Ultra — цены и лимиты в одной таблице',
    description:'Официальные цены Claude Pro, Max и Ultra в долларах. Сравнение недельных лимитов и пример расчёта годовой подписки Pro.',
    lead:'При помесячной оплате у Anthropic тариф Pro стоит $20, Max — $100, Ultra — $200. Чтобы сравнить их для своей работы, сначала посмотрите, какой лимит вы исчерпываете.',
    lesson:`
<figure><figcaption>Цены Anthropic до налогов · 25 декабря 2026 года</figcaption>
<table><thead><tr><th>Тариф</th><th>В месяц</th><th>Лимит за неделю</th></tr></thead>
<tbody><tr><td>Pro</td><td>$20</td><td>Базовый для сравнения</td></tr>
<tr><td>Max</td><td>$100</td><td>5 × Pro</td></tr>
<tr><td>Ultra</td><td>$200</td><td>10 × Pro</td></tr></tbody></table></figure>
<p class="source">Источник — <a href="https://claude.com/pricing">официальные тарифы Claude</a>. Перед оплатой проверьте актуальную цену у Anthropic. Стоимость услуг сторонних магазинов в таблицу не входит.</p>
<h2>Сколько стоит год Pro</h2>
<p>Двенадцать ежемесячных платежей по $20 обойдутся в $240. При годовой оплате Anthropic указывает $200 авансом. Разница за год составляет $40. Если вы пользуетесь сервисом ровно десять месяцев, 10 × $20 дают те же $200.</p>
<h2>Как понять, какой лимит мешает</h2>
<p>Возьмите один обычный рабочий день и запишите, когда пришлось остановиться. Если доступ возвращается спустя несколько часов, проверьте лимит сессии. Если приходится ждать до следующей недели, сравнивайте недельный объём.</p>
<details><summary>Сколько сообщений можно отправить?</summary>
<p>Фиксированного числа нет. Расход зависит от модели, длины диалога и размера файлов. Одинаковое количество коротких вопросов и разборов больших документов может исчерпать разную долю лимита.</p></details>
<details><summary>На Ultra есть ограничение в пять часов?</summary>
<p>Для подтверждённых аккаунтов Anthropic указывает отсутствие пятичасового ограничения. Недельный лимит остаётся. У Max заявлено в пять раз больше использования относительно Pro за пять часов и за неделю.</p></details>
<details><summary>Что меняется при работе в Claude Code?</summary>
<p>По данным Anthropic, работа в Claude Code и общение через веб-интерфейс расходуют общий лимит подписки. При оценке нагрузки учитывайте оба сценария.</p></details>`
  },
  {
    path:'/guides/claude-team-seats',key:'team',label:'Для команды',
    title:'Claude Team Standard и Premium — сколько стоит команда',
    description:'Сравните официальные цены двух типов мест Claude Team. Калькулятор для 2–150 сотрудников и пример смешанного состава на пять человек.',
    lead:'В Claude Team можно сочетать Standard и Premium. Например, четыре места Standard и одно Premium стоят $225 в месяц при помесячной оплате у Anthropic.',
    lesson:`
<figure><figcaption>За одно место в месяц · USD до налогов</figcaption>
<table><thead><tr><th>Место</th><th>Помесячно</th><th>При оплате за год</th></tr></thead>
<tbody><tr><td>Standard</td><td>$25</td><td>$20</td></tr>
<tr><td>Premium</td><td>$125</td><td>$100</td></tr></tbody></table></figure>
<p class="source">Источник — <a href="https://claude.com/pricing">тарифы Anthropic, раздел Team</a>. Цены проверены 25 декабря 2026 года. Перед оплатой сверьте их с актуальными условиями поставщика.</p>
<h2>Расчёт на пять сотрудников</h2>
<p>При помесячной оплате получается 4 × $25 + $125 = $225. За 12 месяцев это $2 700. При годовой оплате те же места стоят (4 × $20 + $100) × 12 = $2 160. Разница за год — $540.</p>
<section class="estimate" id="estimate" hidden aria-labelledby="est-title">
<h3 id="est-title">Рассчитайте свой состав</h3>
<div class="seats"><label>Standard<input id="standard" type="number" min="0" max="150" step="1" value="4" inputmode="numeric"></label>
<label>Premium<input id="premium" type="number" min="0" max="150" step="1" value="1" inputmode="numeric"></label></div>
<output id="totals" for="standard premium" aria-live="polite"></output>
</section>
<h2>Кому выделить Premium</h2>
<p>У Premium заявлен объём использования в пять раз больше, чем у Standard. Чтобы понять, оправдана ли разница, проверьте, кому из команды регулярно не хватает лимита. Перевод одного места на Premium при помесячной оплате добавит к счёту $125 − $25 = $100 в месяц.</p>
<details><summary>Можно ли взять одно командное место?</summary><p>На странице тарифов указан диапазон от 2 до 150 участников. Для одного человека у Anthropic есть индивидуальные планы.</p></details>
<details><summary>Почему расчёт за год отличается от месячной цены?</summary><p>В правой колонке таблицы приведена средняя стоимость месяца при годовой оплате. Для бюджета на весь год умножьте сумму этой колонки по всем участникам на 12.</p></details>`
  },
  {
    path:'/guides/claude-identity',key:'identity',label:'Защита аккаунта',
    title:'Проверка личности в Claude — что делать владельцу аккаунта',
    description:'Что запросит Claude при проверке личности, почему скан не подходит и куда обратиться, если официальный процесс остановился.',
    lead:'Если Claude попросил подтвердить личность, начните с уведомления в своём аккаунте. Проверку проводит партнёр Anthropic — Persona. Документ и селфи не нужно отправлять продавцу или в чат.',
    lesson:`
<h2>Что подготовить</h2>
<ul><li>Свой действующий оригинал удостоверения личности с фотографией. Подходящий тип документа зависит от страны выдачи.</li>
<li>Телефон с камерой, если в процессе потребуется сделать селфи.</li></ul>
<p>Для личной проверки используйте только свои данные. Не передавайте доступ к аккаунту третьим лицам и не платите посредникам за прохождение проверки от вашего имени.</p>
<h2>Если проверка прервалась</h2>
<p>Сначала посмотрите, на каком этапе остановился процесс. Если снимок плохо читается, проверьте освещение, блики и срок действия документа. Повторите попытку только через официальный интерфейс, если он её предлагает.</p>
<details><summary>Подойдёт ли скан документа?</summary><p>Anthropic указывает, что скриншоты, копии, сканы и фотографии другого снимка для этой процедуры не принимаются.</p></details>
<details><summary>Нужно ли что-то высылать Murr?</summary><p>Нет. Murr не участвует в официальной проверке личности. Не присылайте документы, фото лица, коды и ссылки для входа.</p></details>
<h2>Как описать ошибку поддержке</h2>
<blockquote>Здравствуйте! Проверка остановилась на этапе [этап]. Я вижу сообщение [текст ошибки без личных данных]. Это произошло [дата и время с часовым поясом] в [браузер или приложение]. Как мне продолжить проверку?</blockquote>
<p>Проверьте <a href="https://support.claude.com/en/articles/14328960-identity-verification-on-claude">требования Anthropic к документам</a>. Если проблема осталась, воспользуйтесь <a href="https://support.claude.com/en/articles/9015913-how-to-get-support">официальным каналом поддержки Claude</a>.</p>`
  }
];

const materials={
  tables:{heading:'Как сверить продажи и возвраты в Claude',kind:'Практикум',pages:3,
    description:'PDF с учебной выгрузкой книжного магазина. В трёх заданиях вы найдёте повторы, проверите арифметику и пересчитаете выручку после возвратов.',
    sections:['Скопировать учебную таблицу продаж в диалог с Claude.','Найти лишние строки и проверить суммы вручную.','Сверить итог за смену с контрольным ответом.'],
    sample:'Попробуйте бесплатное задание с тремя строками до покупки.',
    need:'Для упражнений понадобится собственный доступ к Claude. Данные ваших клиентов не нужны.'},
  code:{heading:'Книжная полка в Claude Code',kind:'Практикум',pages:3,
    description:'Пошаговое задание в PDF для первого проекта на Claude Code. Четыре запроса и шесть проверок поиска, фильтров и счётчика.',
    sections:['Описать личную книжную полку и подготовить список книг.','Добавить фильтр статуса и поиск по названию или автору.','Убедиться, что фильтр и поиск не сбрасывают друг друга.'],
    sample:'В бесплатной версии задания можно собрать полку из трёх книг.',
    need:'Для работы нужны терминал и собственный доступ к Claude Code.'},
  support:{heading:'Письма в поддержку Claude на русском и английском',kind:'Памятка',pages:4,
    description:'Шаблоны писем для трёх ситуаций — вход в аккаунт, самостоятельная проверка личности и поиск оплаченной подписки.',
    sections:['Определить, на каком шаге возникла проблема.','Выбрать подходящий шаблон и подставить свои данные.','Убрать из обращения коды, ссылки и лишние сведения.'],
    sample:'Бесплатный пример показывает, как описать возврат к форме входа.',
    need:'Вы самостоятельно обращаетесь в поддержку Claude. Памятка не даёт доступ к аккаунту и не гарантирует решение обращения.'}
};
const notes=lessons.filter(g=>Object.hasOwn(materials,g.key));
const related={tables:['code','support'],code:['tables','plans'],support:['identity','plans'],
  plans:['team','identity'],team:['plans','identity'],identity:['plans','team']};
const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export const studyLinks=notes.map(({name,note,key})=>({name,note,hash:'study-'+key}));
const links=items=>items.map(entry=>
  `<a href="${entry.path}"><small>${entry.label}</small><span>${entry.title}</span><b aria-hidden="true">↗</b></a>`).join('');
export const studyStrip=`<section class="wrap study" id="guides"><h2><a href="/guides">Практика с Claude</a></h2><div class="study-links">${links(lessons)}</div></section>`;

export const studyCSS=`
.study{padding-block:40px 56px;border-top:1px solid var(--line)}
.study h2{margin-bottom:20px}
.study-links{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}.read:not(.wide) .study-links{grid-template-columns:repeat(2,minmax(0,1fr))}@media(max-width:860px){.study-links{grid-template-columns:repeat(2,minmax(0,1fr))}}
.study-links a{border-top:1px solid var(--line);position:relative;padding:16px 27px 14px 0;transition:color .2s}
.study-links small,.read-tag{display:block;color:#9e4127;font-size:.81rem;font-weight:600;letter-spacing:.015em}
.study-links span{display:block;margin-top:8px;font:normal 1.48rem/1.14 var(--serif);letter-spacing:-.02em;text-wrap:balance}
.study-links b{font-weight:400;position:absolute;top:13px;right:2px;color:#a34126;font-size:1.15rem;transition:transform .2s}
.study-links a:hover b{transform:translate(2px,-2px)}.study-links a:hover{color:#9e4127}
@media(max-width:620px){.study-links,.read:not(.wide) .study-links{grid-template-columns:1fr;gap:4px}.study{padding-block:30px}}
`;
const pageCSS=`
.read{max-width:730px;width:89%;margin:0 auto 70px}
.read header{display:flex;align-items:center;justify-content:space-between;padding:18px 0;margin-bottom:clamp(28px,6vw,65px)}
.read header img{width:37px;height:37px}
.read .brand{display:flex;align-items:center;gap:8px;font-size:1.55rem}
.read h1{font-size:clamp(2.15rem,6.1vw,3.8rem);letter-spacing:-.041em;line-height:1.05;margin:14px 0 18px;text-wrap:balance}
.read h2{font-size:clamp(1.7rem,3.8vw,2.1rem);line-height:1.14;letter-spacing:-.022em;margin:40px 0 14px}
.read article{font-size:1.085rem;line-height:1.62;overflow-wrap:anywhere}
.read .lede{font:normal clamp(1.23rem,3vw,1.44rem)/1.44 var(--serif);color:#54524b;max-width:650px}
.read article p{margin-bottom:16px}
.read li+li{margin-top:9px}
.read article a:not(.btn),.read header>a:last-child{color:#963d25;text-decoration:underline;text-underline-offset:3px}
.read header>a:last-child{font-size:.92rem}
.read figure,.read pre,.read blockquote{margin:18px 0;padding:clamp(14px,3vw,24px);background:#eeebe2;border-radius:16px}
.read figcaption{font-size:.84rem;margin-bottom:10px;color:var(--muted)}
.read table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;font-size:clamp(.86rem,3.7vw,1rem)}
.read th,.read td{text-align:right;border-top:1px solid #d5d0c4;padding:8px 0}
.read th:first-child,.read td:first-child{text-align:left}
.read pre{white-space:pre-wrap;overflow-wrap:anywhere;font:normal .94rem/1.57 ui-monospace,Menlo,monospace;user-select:all}
.read blockquote{border-left:3px solid #bc5233;border-radius:0 12px 12px 0}
.read details{margin:22px 0;padding:14px 0;border-block:1px solid var(--line)}
.read summary{cursor:pointer;color:#933a22;font-weight:600}
.read summary + p{padding:10px 0 0}
.read .more{padding:22px 0 0}.read .more small{display:block;margin:10px 0 0;color:var(--muted)}
.read .btn{white-space:normal;max-width:100%;text-align:center}
.read.wide{max-width:980px}
.read header{gap:18px}
.read .source,.read .caption{color:var(--muted);font-size:.92rem}
.read .estimate{background:#efece4;border-radius:20px;padding:20px;margin-block:24px}
.read .estimate h3{font-size:1.55rem}
.seats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;padding:14px 0}
.seats label{font-size:.92rem;font-weight:600}
.seats input{display:block;width:100%;margin-top:5px;border:1px solid #c5bfb3;border-radius:10px;font-size:1.1rem;background:#fffdfa;padding:12px}
.read output{white-space:pre-line;font-variant-numeric:tabular-nums;font-size:1rem}
.read .reference-grid{margin:38px 0 0}
.reference-grid h2{margin-bottom:20px}
.read .book{display:flex;flex-wrap:wrap;align-items:center;gap:12px 24px;padding:20px 0 14px;border-top:1px solid var(--line);margin-top:24px}
.read .book strong{font:normal 1.65rem var(--serif)}
.read section a:not(.btn):focus-visible,.read article a:focus-visible{outline:2px solid #a34a31;outline-offset:3px}
`;

export function teamCost(standard,premium){
  if(![standard,premium].every(n=>Number.isSafeInteger(n)&&n>=0)||standard+premium<2||standard+premium>150)return null;
  const monthly=25*standard+125*premium,annual=(20*standard+100*premium)*12;
  return {monthly,annual,saved:monthly*12-annual};
}
export const costScript=teamCost.toString()+`
const box=document.getElementById('estimate'),output=document.getElementById('totals');
const money=value=>'$'+value.toLocaleString('ru-RU');
function update(){
 const cost=teamCost(document.getElementById('standard').valueAsNumber,document.getElementById('premium').valueAsNumber);
 output.textContent=cost?'Ежемесячный платёж — '+money(cost.monthly)+'\\nЗа год авансом — '+money(cost.annual)+'\\nЭкономия за год — '+money(cost.saved):'Укажите целое число мест каждого типа. Всего от 2 до 150 мест.';
}
box.addEventListener('input',update);update();box.hidden=false;
`;

const pathOf=g=>'/materials/'+g.key;
const entryPaths=new Set(['/', '/guides', ...lessons.map(g=>g.path), ...notes.map(pathOf)]);
export const knownLanding=path=>entryPaths.has(path)?path:null;
async function listings(DB){
  // Fetch only the exact, publicly listed single-copy educational products.
  const tests=notes.map(()=>'(name=? AND note=?)').join(' OR ');
  const [found]=await DB.batch([DB.prepare("SELECT name,note,price_cents FROM murr_products WHERE available=1 AND period='once' AND min_qty=1 AND max_qty=1 AND ("+tests+") ORDER BY position,id")
    .bind(...notes.flatMap(g=>[g.name,g.note]))]);
  const result=new Map();
  for(const g of notes){
    const row=found.results.find(p=>p.name===g.name&&p.note===g.note);
    if(row)result.set(g.key,Number(row.price_cents));
  }
  return result;
}
export async function guideMap(base,DB){
  const active=await listings(DB);
  const pages=['/guides',...lessons.map(g=>g.path),...notes.filter(g=>active.has(g.key)).map(pathOf)];
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+
    pages.map(path=>'<url><loc>'+esc(base+path)+'</loc></url>').join('\n')+'\n</urlset>\n';
}
const money=n=>(n/100).toLocaleString('ru-RU',{maximumFractionDigits:2})+' USDT';
const schema=value=>'<script type="application/ld+json">'+JSON.stringify(value).replaceAll('<','\\u003c')+'</script>';
function render({url,title,description,label,lead,content,kind,calc=false}){
  const index=kind==='CollectionPage';
  const markup={'@context':'https://schema.org','@type':kind,url,name:title,description,inLanguage:'ru'};
  if(kind==='Article')Object.assign(markup,{headline:title,mainEntityOfPage:url});
  const headerLink=index?'<a href="#practice">К упражнениям ↓</a>':'<a href="/guides">Все материалы</a>';
  return `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Murr</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:url" content="${esc(url)}"><meta property="og:type" content="${kind==='Article'?'article':'website'}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}">
<link rel="icon" href="/icon.svg"><link rel="stylesheet" href="/style.css"><style>${pageCSS}</style>
${schema(markup)}${calc?'<script defer src="/team-cost.js"></script>':''}<script defer src="/reading.js"></script></head>
<body><main class="read${index?' wide':''}">
<header><a class="brand" href="/guides"><img src="/icon.svg" alt="" width="37" height="37">Murr</a>${headerLink}</header>
<span class="read-tag">${esc(label)}</span><h1>${esc(title)}</h1>
<p class="lede">${esc(lead)}</p>${content}
</main></body></html>`;
}
const group=(name,items,id)=>`<section class="reference-grid" id="${id}"><h2>${name}</h2><div class="study-links">${links(items)}</div></section>`;
function hub(url,active){
  const items=notes.filter(g=>active.has(g.key)).map(g=>({path:pathOf(g),title:materials[g.key].heading,label:'PDF · '+money(active.get(g.key))}));
  return render({url,kind:'CollectionPage',title:'Практика с Claude',label:'Справочник Murr',
    description:'Шесть бесплатных материалов о Claude. Сравнение тарифов Pro, Max и Ultra, расчёт мест Team, помощь со входом, задания по CSV и Claude Code.',
    lead:'Сравните тарифы, посчитайте бюджет команды или проверьте себя на коротком задании. Все статьи открываются без регистрации.',
    content:group('Тарифы и безопасность',lessons.filter(g=>!g.name),'reference')+
      group('Задания и примеры',notes,'practice')+(items.length?group('Учебные PDF',items,'pdf'):'')});
}
function materialPage(url,g,cents){
  const m=materials[g.key];
  return render({url,kind:'ItemPage',title:m.heading+' · PDF',label:m.kind+' · PDF · '+m.pages+' страницы',
    description:m.description,lead:m.description,
    content:`<article><h2>Что вы сделаете</h2><ol>${m.sections.map(s=>'<li>'+esc(s)+'</li>').join('')}</ol>
    <p>${m.need}</p><p>${m.sample} <a href="${g.path}">Посмотреть пример</a></p>
    <div class="book"><strong>${money(cents)}</strong><a class="btn dark" href="/#study-${g.key}">Открыть карточку PDF →</a></div>
    <p class="caption">Разовая покупка учебного файла. Подписка Claude в стоимость не входит.</p></article>`});
}
export async function guidePage(path,base,DB){
  const url=base+path;
  const post=lessons.find(g=>g.path===path),product=notes.find(g=>pathOf(g)===path);
  if(!post&&!product&&path!=='/guides')return null;
  let active=new Map();
  if(!post||post.name){
    try{active=await listings(DB)}
    catch(err){if(product)throw err;console.warn('[guides] Serving lessons without product links.')}
  }
  if(path==='/guides')return hub(url,active);
  if(product)return active.has(product.key)?materialPage(url,product,active.get(product.key)):null;
  const next=related[post.key].map(key=>lessons.find(g=>g.key===key));
  const offer=active.has(post.key)?`<div class="more"><a class="btn dark" href="${pathOf(post)}">Посмотреть учебный PDF →</a><small>Платный материал · ${esc(post.name)}</small></div>`:'';
  return render({url,kind:'Article',label:post.label,title:post.title,description:post.description,lead:post.lead,
    calc:post.key==='team',content:'<article>'+post.lesson+offer+'</article>'+group('Читайте также',next,'related')});
}
