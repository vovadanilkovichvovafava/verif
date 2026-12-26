import {claudeRoutes,liveClaudePaths} from './claude-pages.mjs';
import {storeRoutes} from './store-pages.mjs';
import {storeHeader,storeDialogs} from './store-shell.mjs';
import {englishLessons,englishMaterials} from './guides-en.mjs';
import {practiceLessons} from './guides-practice.mjs';
import {workflowLessons} from './guides-workflows.mjs';
import {adDemo,adDemoScript,adDemoCSS} from './guides-ad-demo.mjs';
export {adDemoScript};
const additions=[...practiceLessons,...workflowLessons];
const enExtras=new Map(additions.map(g=>[g.key,g.en]));
// The text and links are editorial. Never render uploaded files, descriptions,
// private order data or arbitrary catalog HTML on these pages.
export const duplicatesCsv=[
  'id,quantity,unit_price,total',
  'A01,2,12,24','A03,3,8,24','A01,2,12,24',
  'B02,1,10,10','B02,2,10,20',''
].join('\r\n');

const lessons=[
  ...additions.map(({path,key,ru})=>({path,key,...ru,section:workflowLessons.some(g=>g.key===key)?'workflows':'practice'})),
  {
    path:'/guides/claude-csv-duplicates', key:'tables', label:'Таблицы',
    name:'Claude и таблицы · поиск ошибок',
    note:'Сверьте продажи и возвраты книжного магазина и найдите две ошибки в отчёте.',
    title:'Claude для работы с таблицами — дубли в CSV и выручка',
    description:'Как найти полные дубли и спорные повторы по ID заказа в Claude. Учебный CSV, готовый запрос и ручная проверка выручки.',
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
<p>Попробуйте заменить в последней строке количество на 4. Теперь две записи A01 противоречат друг другу. Перед исправлением потребуется сверить их с чеком.</p>
<h2>Один номер заказа, разные суммы</h2>
<p><a href="/examples/duplicates.csv" download="duplicates.csv">Скачать учебный CSV с пятью строками</a>. Все продажи вымышлены. Разделитель столбцов — запятая.</p>
<p>В файле к исходным трём строкам добавили две версии чека B02. В первой купили одну книгу за $10, во второй — две по $10. Покупатель платил один раз. Дайте Claude запрос из первого задания с новыми данными. Можно ли назвать точную выручку?</p>
<details><summary>Сверить расчёт</summary>
<p>В выгрузке $24 × 3 + $10 + $20 = $102. После удаления лишней строки A01 останется $78. В эту сумму по-прежнему входят обе версии B02.</p>
<p>По A01 и A03 подтверждено $48. Если в чеке B02 одна книга, итог $48 + $10 = $58. Если две, $48 + $20 = $68. Проверьте чек, прежде чем выбрать одну из строк.</p></details>`
  },
  {
    path:'/guides/claude-code-first-project',key:'code',label:'Claude Code',
    name:'Claude Code · первый проект',
    note:'Соберите в терминале личную книжную полку с поиском и фильтром по статусу.',
    title:'Как работать с Claude Code — первый проект с поиском',
    description:'Первый проект в Claude Code для начинающих. Создайте HTML-страницу без сервера и сравните поиск и фильтр со встроенным примером.',
    lead:'Соберём страницу для трёх книг. У двух книг один автор, но разные статусы. Такая пара поможет проверить, работает ли поиск вместе с фильтром.',
    lesson:`
<h2>Откройте пустую папку</h2>
<p>Пример рассчитан на установленный Claude Code. Если вы искали «Клод Код» или «Клауд Код», в документации этот инструмент называется Claude Code. Если вы ещё не запускали его, начните с <a href="https://code.claude.com/docs/en/quickstart">инструкции разработчика</a>. В терминале macOS или Linux создайте новую папку и запустите в ней Claude Code.</p>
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
<p>Повторите действия в обратном порядке. Сначала введите «РОЩ», затем выберите «Читаю». В обоих случаях должна остаться одна и та же книга.</p>
<h2>Сравните со своей страницей</h2>
<p>Каждую проверку начинайте со сброса. Сверяйте и число книг, и их названия. Два разных фильтра могут дать одинаковое число результатов.</p>
<section class="estimate bookshelf" id="bookshelf" aria-labelledby="book-title" hidden>
<h3 id="book-title">Книжная полка</h3>
<div class="seats">
<label>Название или автор<input id="book-query" type="search" placeholder="Например, рощ" autocomplete="off"></label>
<label>Статус<select id="book-status"><option value="">Все книги</option><option>Читаю</option><option>В планах</option></select></label>
</div>
<div class="book-tools"><output id="book-count" for="book-query book-status" aria-live="polite"></output><button type="button" id="book-clear">Сбросить</button></div>
<ul id="book-list">
<li><strong>Карта ветра</strong> · <span>Анна Рощина</span> <small>Читаю</small></li>
<li><strong>Северный сад</strong> · <span>Анна Рощина</span> <small>В планах</small></li>
<li><strong>Долгий путь</strong> · <span>Илья Речин</span> <small>Читаю</small></li>
</ul>
<p id="book-empty" hidden>Ничего не найдено. Измените запрос или статус.</p>
</section>
<script defer src="/books-demo.js"></script>
<figure><figcaption>Как должна работать книжная полка</figcaption>
<table class="book-tests"><thead><tr><th scope="col">Поиск</th><th scope="col">Статус</th><th scope="col">Результат</th></tr></thead>
<tbody>
<tr><td>Пусто</td><td>Все книги</td><td>Все три книги</td></tr>
<tr><td>Пусто</td><td>Читаю</td><td>«Карта ветра» и «Долгий путь»</td></tr>
<tr><td>рощ</td><td>Все книги</td><td>«Карта ветра» и «Северный сад»</td></tr>
<tr><td>РОЩ</td><td>Читаю</td><td>Только «Карта ветра»</td></tr>
<tr><td>сад</td><td>В планах</td><td>Только «Северный сад»</td></tr>
<tr><td>море</td><td>Все книги</td><td>Ни одной книги</td></tr>
</tbody></table></figure>
<p>После последней проверки нажмите «Сбросить». Поле поиска очистится, в списке статусов появится «Все книги», а счётчик покажет 3 из 3.</p>`
  },
  {
    path:'/guides/claude-login-support',key:'support',label:'Помощь со входом',
    name:'Самостоятельный вход в Claude и письма в поддержку',
    note:'Памятка на случай, если не получается войти, пройти проверку или найти подписку.',
    title:'Как войти в Claude, если письмо не пришло или ссылка не работает',
    description:'Что проверить, если не приходит письмо для входа в Claude или ссылка снова открывает форму. Шаблон обращения на русском и английском.',
    lead:'Вы запросили ссылку для входа в Claude, открыли письмо и снова увидели форму входа. Прежде чем запрашивать новое письмо, проверьте, на каком устройстве вы начали вход.',
    lesson:`
<h2>Что делать, если письмо для входа в Claude не пришло?</h2>
<p>Проверьте папку «Спам» и поищите письма с домена <strong>@mail.anthropic.com</strong>. Если почта рабочая, уточните у администратора, попало ли письмо в карантин. Через несколько минут попробуйте войти снова.</p>
<p>Если письмо пришло, но ссылка не срабатывает, проверьте <a href="https://status.claude.com/">статус сервисов Claude</a>. Если там указан сбой входа, дождитесь восстановления сервиса.</p>
<h2>Где вы открыли письмо?</h2>
<p>Если запросили ссылку на ноутбуке, а открыли её на телефоне, Claude может показать код. Введите его на том устройстве, с которого начали вход, в исходном окне Claude. Это описано в <a href="https://support.claude.com/ru/articles/13189465-войдите-в-свой-аккаунт-claude">справке по входу</a>.</p>
<p>Если оба действия выполняли на одном устройстве и форма появилась снова, запишите время, название браузера и текст ошибки. Если сообщения об ошибке нет, это тоже стоит указать.</p>
<h2>Как описать проблему</h2>
<p>Подставьте свои данные в квадратных скобках. Оставьте только те шаги, которые действительно выполняли.</p>
<blockquote>Здравствуйте! [Дата и время с часовым поясом] я запросил ссылку для входа в Claude в браузере [название и версия] на [устройство]. Открыл письмо на [устройство]. После нажатия на ссылку снова вижу форму входа. [Текст ошибки или «Сообщения об ошибке нет».] Подскажите, как продолжить вход?</blockquote>
<details><summary>Открыть шаблон на английском</summary>
<blockquote lang="en">Hi! On [date and time, including time zone] I requested a Claude sign-in link using [browser and version] on [device]. I opened the email on [device]. After clicking the link, I returned to the sign-in screen. [Exact error message, or “No error appeared.”] How can I complete sign-in?</blockquote></details>
<h2>Куда отправить сообщение</h2>
<p>Откройте <a href="https://support.claude.com/ru/articles/9015913-как-получить-поддержку">официальную инструкцию по связи с поддержкой Claude</a>. Если вы не можете войти, нажмите значок сообщения справа внизу, начните разговор и выберите «Я не могу войти». Какие вопросы можно решить без входа, перечислено в этом же разделе справки.</p>
<p>Если обращение уже открыто, добавьте подробности в ту же переписку. Murr не имеет доступа к вашей учётной записи Claude.</p>
<p>Не пересылайте письмо целиком. Уберите из сообщения и со снимка экрана коды, ссылки для входа, данные карт и другие личные сведения.</p>`
  },
  {
    path:'/guides/claude-plans',key:'plans',label:'Личные тарифы',
    title:'Тарифы Claude — сравнение Free, Pro, Max и Ultra',
    description:'Чем бесплатный тариф Claude отличается от Pro, Max и Ultra. Цены в долларах, лимиты и расчёт годовой подписки Pro.',
    lead:'При помесячной оплате у Anthropic тариф Pro стоит $20, Max — $100, Ultra — $200. Чтобы сравнить их для своей работы, сначала посмотрите, какой лимит вы исчерпываете.',
    lesson:`
<figure><figcaption>Цены Anthropic до налогов · 25 декабря 2026 года</figcaption>
<table><thead><tr><th>Тариф</th><th>В месяц</th><th>Лимит за неделю</th></tr></thead>
<tbody><tr><td>Free</td><td>$0</td><td>Ограничен</td></tr>
<tr><td>Pro</td><td>$20</td><td>Базовый для сравнения</td></tr>
<tr><td>Max</td><td>$100</td><td>5 × Pro</td></tr>
<tr><td>Ultra</td><td>$200</td><td>10 × Pro</td></tr></tbody></table></figure>
<p class="source">Источник — <a href="https://claude.com/pricing">официальные тарифы Claude</a>. Перед оплатой проверьте актуальную цену у Anthropic. Стоимость услуг сторонних магазинов в таблицу не входит.</p>
<h2>Что можно сделать на бесплатном тарифе Клода?</h2>
<p>На Free можно общаться в браузере, искать информацию в интернете и создавать файлы. Есть ограничения на пять часов и на неделю. Для короткой задачи, например <a href="/guides/claude-csv-duplicates">поиска дублей в таблице</a>, начните с Free и проверьте, хватает ли лимита на уточнения.</p>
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
    title:'Тарифы Claude Team — калькулятор Standard и Premium',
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
    title:'Как пройти проверку личности в Claude (Клод) самостоятельно',
    description:'Прохождение проверки в Claude через Persona. Что понадобится владельцу аккаунта, почему скан не подходит и куда обратиться при ошибке.',
    lead:'Если Claude попросил подтвердить личность, начните с уведомления в своём аккаунте. Проверку проводит партнёр Anthropic — Persona. Документ и селфи не нужно отправлять продавцу или в чат.',
    lesson:`
<h2>Что подготовить</h2>
<ul><li>Свой действующий оригинал удостоверения личности с фотографией. Подходящий тип документа зависит от страны выдачи.</li>
<li>Телефон с камерой, если в процессе потребуется сделать селфи.</li></ul>
<p>Для личной проверки используйте только свои данные. Не передавайте доступ к аккаунту третьим лицам и не платите посредникам за прохождение проверки от вашего имени.</p>
<h2>Где начать и как сделать снимок</h2>
<ol><li>Начните в своём аккаунте на <a href="https://claude.ai/">claude.ai</a>, если видите запрос проверки.</li><li>Следуйте подсказкам в форме. Вид документа и страну выдачи укажите по своему оригиналу.</li><li>Если сервис просит сделать снимок, проверьте, что все края документа попали в кадр, а на тексте нет бликов.</li></ol>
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
const related={tables:['adMetrics','pdfCompare'],code:['instructions','projects'],support:['identity','plans'],
  plans:['team','limits'],team:['plans','projects'],identity:['support','plans'],
  ...Object.fromEntries(additions.map(g=>[g.key,g.related]))};
const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export const studyLinks=notes.map(({name,note,key})=>({name,note,hash:'study-'+key}));
const links=items=>items.map(entry=>
  `<a href="${entry.path}"><small>${entry.label}</small><span>${entry.title}</span><b aria-hidden="true">↗</b></a>`).join('');
export const studyStrip=`<section class="wrap study" id="guides"><h2><a href="/guides">Практика с Claude</a> <a class="read-lang" href="/en/guides" lang="en" hreflang="en">English</a></h2><div class="study-links">${links(lessons)}</div></section>`;

export const studyCSS=`
.study{padding-block:40px 56px;border-top:1px solid var(--line)}
.study h2{margin-bottom:20px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.study h2 .read-lang{font:500 1rem/1.3 var(--sans,system-ui);letter-spacing:normal;color:#963d25;text-decoration:underline}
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
.read .lesson-graphic{display:block;width:100%;height:auto;margin:26px auto;border-radius:16px}
.read .library-intro{display:grid;grid-template-columns:1fr minmax(0,38%);gap:clamp(18px,3vw,32px);align-items:center}
.read .library-intro .lesson-graphic{margin:0}
@media(max-width:720px){.read .library-intro{display:block}.read .library-intro .lesson-graphic{margin-top:20px;max-width:420px}}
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
.read figure{overflow-x:auto}.read table{min-width:min-content}
.read .copy-example{display:block;margin:-9px 0 18px auto;padding:7px 13px;border:1px solid #d6cec2;background:transparent;color:#883e22;font:500 .9rem/1.35 system-ui;border-radius:20px;cursor:pointer}
.read .copy-example:hover{background:#eeebe2}.read .copy-example:focus-visible{outline:2px solid #9a4622;outline-offset:3px}
.read figcaption{font-size:.84rem;margin-bottom:10px;color:var(--muted)}
.read table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;font-size:clamp(.86rem,3.7vw,1rem)}
.read th,.read td{text-align:right;border-top:1px solid #d5d0c4;padding:8px 0}
.read th:first-child,.read td:first-child{text-align:left}
.read pre{white-space:pre-wrap;overflow-wrap:anywhere;font:normal .94rem/1.57 ui-monospace,Menlo,monospace;user-select:all}
.read blockquote{border-left:3px solid #bc5233;border-radius:0 12px 12px 0}
.read details{margin:22px 0;padding:14px 0;border-block:1px solid var(--line)}
.read summary{cursor:pointer;color:#933a22;font-weight:600}
.read summary + p{padding:10px 0 0}
.read .guide-store{margin:40px 0 0;padding-top:24px;border-top:1px solid var(--line);max-width:760px}.read .guide-store h2{margin:0 0 12px}.read .guide-store a{text-decoration:underline;text-underline-offset:.2em}
.read .more{padding:22px 0 0}.read .more small{display:block;margin:10px 0 0;color:var(--muted)}
.read .btn{white-space:normal;max-width:100%;text-align:center}
.read.wide{display:block;max-width:980px}
.read .read-tools{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:clamp(16px,3vw,26px) 0;color:var(--muted);font-size:.92rem;line-height:1.55}
.read .read-tools nav{display:block;margin:0;min-width:0;text-wrap:pretty}
.read .read-tools a{font-size:inherit;font-weight:500;text-underline-offset:3px}
.read .read-tools nav a:after{content:none}
.read .read-tools nav span{margin-inline:3px}
.read .read-tools .read-lang{flex:none;padding:6px 0;color:#963d25;text-decoration:underline}
.read .read-tools nav a:hover{color:#963d25;text-decoration:underline}
.read .read-tools a:focus-visible{outline:2px solid #a34a31;outline-offset:3px}
@media(max-width:440px){.read .read-tools{font-size:.85rem;gap:8px}.read .read-tools nav span{margin-inline:1px}}
.read .library-links{display:flex;align-items:center;gap:12px 20px;flex-wrap:wrap;margin-top:18px}
.read .library-links a{display:inline-flex;align-items:center;gap:7px;min-height:42px;padding:0 14px;border:1px solid #d6cec2;border-radius:22px;font:500 .94rem/1.35 system-ui;color:#883e22}
.read .library-links a:hover{background:#eeebe2}
.read .library-links a:focus-visible{outline:2px solid #a34a31;outline-offset:3px}
.read header{gap:16px;flex-wrap:wrap}
.read header nav,.read header>a:not(.brand){font-size:.92rem;color:#963d25}
.read header nav{flex:1;padding-left:10px}
.read header nav span{color:var(--muted);margin:0 4px}
.read header nav a,.read header>a:not(.brand){text-decoration:underline;text-underline-offset:3px}
@media(max-width:620px){.read header nav{order:3;flex:0 0 100%;padding-left:0}.read header>a:not(.brand,.read-lang){display:none}}
.read .source,.read .caption{color:var(--muted);font-size:.92rem}
.read .estimate{background:#efece4;border-radius:20px;padding:20px;margin-block:24px}
.read .estimate h3{font-size:1.55rem}
.seats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;padding:14px 0}
.seats label{font-size:.92rem;font-weight:600}
.seats input,.bookshelf select{display:block;width:100%;margin-top:5px;border:1px solid #c5bfb3;border-radius:10px;font-size:1.1rem;background:#fffdfa;padding:12px}
.bookshelf .seats{grid-template-columns:3fr 2fr}
.bookshelf .seats label{min-width:0}
.bookshelf input,.bookshelf select{min-height:48px;font-size:1rem;font-weight:400}
.book-tools{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.book-tools button{border:1px solid #c5bfb3;border-radius:24px;padding:8px 15px;font-size:.95rem;background:#fffdfa}
.book-tools button:hover{border-color:#963d25;color:#963d25}
.bookshelf ul{padding:0;list-style:none;margin:12px 0 0;font-size:1rem}
.bookshelf li{border-top:1px solid #d5d0c4;padding-top:10px}
.bookshelf small{display:block;color:#933a22}
.bookshelf #book-empty{font-size:.96rem;margin:14px 0 0}
.read .book-tests th,.read .book-tests td{text-align:left;padding-right:10px;vertical-align:top}
.book-tests th:first-child,.book-tests th:nth-child(2){width:24%}
@media(max-width:500px){.bookshelf .seats{grid-template-columns:1fr}}
.read output{white-space:pre-line;font-variant-numeric:tabular-nums;font-size:1rem}
.read .reference-grid{margin:38px 0 0}
.reference-grid h2{margin-bottom:20px}
.read .book{display:flex;flex-wrap:wrap;align-items:center;gap:12px 24px;padding:20px 0 14px;border-top:1px solid var(--line);margin-top:24px}
.read .book strong{font:normal 1.65rem var(--serif)}
.read section a:not(.btn):focus-visible,.read article a:focus-visible{outline:2px solid #a34a31;outline-offset:3px}
`;

// Search only the title and author. The status has its own independent filter.
export const booksDemoScript=`(()=>{
  const get=id=>document.getElementById(id);
  const en=document.documentElement?.lang==='en';
  const shelf=get('bookshelf'),query=get('book-query'),status=get('book-status');
  const books=Array.from(get('book-list').children,row=>({
    row,title:row.querySelector('strong').textContent.toLowerCase(),
    author:row.querySelector('span').textContent.toLowerCase(),
    state:row.querySelector('small').textContent
  }));
  function filter(){
    const text=query.value.trim().toLowerCase();
    let visible=0;
    for(const book of books){
      const match=book.title.includes(text)||book.author.includes(text);
      book.row.hidden=!(match&&(!status.value||book.state===status.value));
      if(!book.row.hidden)visible++;
    }
    get('book-count').textContent=(en?'Showing ':'Показано ')+visible+(en?' of ':' из ')+books.length;
    get('book-empty').hidden=visible>0;
  }
  query.addEventListener('input',filter);
  status.addEventListener('change',filter);
  get('book-clear').addEventListener('click',()=>{
    query.value='';status.value='';filter();query.focus();
  });
  filter();shelf.hidden=false;
})();`;

export function teamCost(standard,premium){
  if(![standard,premium].every(n=>Number.isSafeInteger(n)&&n>=0)||standard+premium<2||standard+premium>150)return null;
  const monthly=25*standard+125*premium,annual=(20*standard+100*premium)*12;
  return {monthly,annual,saved:monthly*12-annual};
}
export const costScript=teamCost.toString()+`
const box=document.getElementById('estimate'),output=document.getElementById('totals');
const en=document.documentElement?.lang==='en';
const money=value=>'$'+value.toLocaleString(en?'en-US':'ru-RU');
function update(){
 const cost=teamCost(document.getElementById('standard').valueAsNumber,document.getElementById('premium').valueAsNumber);
 if(en){
  output.textContent=cost?'Monthly payment — '+money(cost.monthly)+'\\nAnnual payment upfront — '+money(cost.annual)+'\\nAnnual savings — '+money(cost.saved):'Use whole numbers for both seat types. Choose 2 to 150 seats in total.';
 }else output.textContent=cost?'Ежемесячный платёж — '+money(cost.monthly)+'\\nЗа год авансом — '+money(cost.annual)+'\\nЭкономия за год — '+money(cost.saved):'Укажите целое число мест каждого типа. Всего от 2 до 150 мест.';
}
box.addEventListener('input',update);update();box.hidden=false;
`;

function copyExamples(){
 const en=document.documentElement.lang==='en';
 for(const block of document.querySelectorAll('article pre')){
  const button=document.createElement('button');
  const label=en?'Copy example':'Скопировать пример';
  button.textContent=label;button.type='button';button.className='copy-example';
  button.setAttribute('aria-live','polite');
  block.after(button);
  let timer;
  button.addEventListener('click',async()=>{
   try{
    await navigator.clipboard.writeText(block.textContent);
    button.textContent=en?'Copied':'Скопировано';
   }catch{
    const selection=window.getSelection();
    selection?.selectAllChildren(block);
    button.textContent=en?'Text selected · copy manually':'Текст выделен · скопируйте вручную';
   }
   clearTimeout(timer);
   timer=setTimeout(()=>{button.textContent=label},3000);
  });
 }
}
export const copyScript='('+copyExamples.toString()+')();';

const pathOf=g=>'/materials/'+g.key;
const paths=['/guides', ...lessons.map(g=>g.path), ...notes.map(pathOf)];
export const pageNames=new Map([['/','Главная'],...storeRoutes,...claudeRoutes,['/guides','Справочник Murr'],...lessons.map(g=>[g.path,g.label]),...notes.map(g=>[pathOf(g),g.name])]);
const entryPaths=new Set(['/',...storeRoutes.keys(),...claudeRoutes.keys(),...paths,...paths.map(path=>'/en'+path)]);
export const knownLanding=path=>entryPaths.has(path)?path:null;

// Bootstrap each editorial URL from its original, unambiguous product signature.
// Thereafter only the stable id matters. A deleted id remains reserved, so a new
// product with the same name cannot silently inherit the old page.
export async function ensureGuideLinks(DB){
  const sql=`INSERT INTO murr_guide_products(slug,product_id)
    SELECT ?,MIN(id) FROM murr_products
    WHERE name=? AND note=? AND period='once' AND min_qty=1 AND max_qty=1
    HAVING COUNT(*)=1 ON CONFLICT DO NOTHING`;
  await DB.batch(notes.map(g=>DB.prepare(sql).bind(g.key,g.name,g.note)));
}
async function listings(DB){
  const [found]=await DB.batch([DB.prepare(`SELECT l.slug,p.id,p.price_cents
    FROM murr_guide_products l JOIN murr_products p ON p.id=l.product_id
    WHERE p.available=1 AND p.period='once' AND p.min_qty=1 AND p.max_qty=1`).bind()]);
  return new Map(found.results.map(p=>[p.slug,{id:p.id,cents:Number(p.price_cents)}]));
}
const locales=(base,path)=>({ru:base+path,en:base+'/en'+path});
// Dates of editorial changes in the site history, in Minsk time.
// Metadata, page chrome and a new crawl do not change the date of a lesson.
const edited=new Map([
  ['/guides',{ru:'2026-12-26',en:'2026-12-26'}],
  ...['csv-duplicates','code-first-project','login-support','plans','team-seats','identity']
    .map(slug=>['/guides/claude-'+slug,{ru:'2026-12-25',en:'2026-12-26'}]),
  ...['compare-pdf','meeting-notes','excel-ads','md','usage-limits','projects']
    .map(slug=>['/guides/claude-'+slug,{ru:'2026-12-26',en:'2026-12-26'}])
]);
// The store and the guide bindings can be provisioned independently.
// A missing table must not hide other live pages or mask unrelated errors.
const withoutTable=fallback=>error=>{
  if(/no such table: (?:main\.)?murr_(?:guide_)?products\b/i.test(error.message)||
     (error.code==='42P01'&&/\bmurr_(?:guide_)?products\b/.test(error.message)))return fallback;
  throw error;
};
export async function guideMap(base,DB){
  const [active,subscriptions]=DB?.prepare?await Promise.all([
    listings(DB).catch(withoutTable(new Map())),
    liveClaudePaths(DB).catch(withoutTable([]))
  ]):[new Map(),[]];
  const pages=['/guides',...lessons.map(g=>g.path),...notes.filter(g=>active.has(g.key)).map(pathOf)];
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'+
    '<url><loc>'+esc(base)+'/</loc></url>\n'+
    [...storeRoutes.keys(),...subscriptions].map(path=>'<url><loc>'+esc(base+path)+'</loc></url>\n').join('')+pages.flatMap(path=>{
      const urls=locales(base,path);
      const alternates=Object.entries(urls).map(([lang,url])=>'<xhtml:link rel="alternate" hreflang="'+lang+'" href="'+esc(url)+'"/>').join('');
      return Object.entries(urls).map(([lang,url])=>{
        const date=edited.get(path)?.[lang];
        return '<url><loc>'+esc(url)+'</loc>'+(date?'<lastmod>'+date+'</lastmod>':'')+alternates+'</url>';
      });
    }).join('\n')+'\n</urlset>\n';
}
const money=(n,en)=>(n/100).toLocaleString(en?'en-US':'ru-RU',{maximumFractionDigits:2})+' USDT';
const schema=value=>'<script type="application/ld+json">'+JSON.stringify(value).replaceAll('<','\\u003c')+'</script>';
const localLessons=lessons.map(g=>({...g,...(enExtras.get(g.key)||englishLessons[g.key]),path:'/en'+g.path}));
const hubPath=en=>en?'/en/guides':'/guides';
const feedPath=en=>hubPath(en)+'/feed.xml';
const feedTitle=en=>en?'Murr · Claude guides':'Murr · Гайды по Claude';
// Only public lessons enter the feed. A commit timestamp is not a release time.
export function guideFeed(base,en=false){
  const origin=new URL(base).origin;
  const items=(en?localLessons:lessons).map(g=>{
    const url=esc(origin+g.path);
    return `<item>
<title>${esc(g.title)}</title>
<link>${url}</link>
<guid isPermaLink="true">${url}</guid>
<description>${esc(g.description)}</description>
</item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${esc(feedTitle(en))}</title>
<link>${esc(origin+hubPath(en))}</link>
<atom:link href="${esc(origin+feedPath(en))}" rel="self" type="application/rss+xml"/>
<description>${en?'Claude exercises with sample data, prompts and worked answers.':'Практика с Claude. Примеры, запросы и задания с разбором ответов.'}</description>
<language>${en?'en':'ru'}</language>
${items.join('\n')}
</channel>
</rss>
`;
}
const langSwitch=(lang,href)=>'<a class="read-lang" lang="'+lang+'" hreflang="'+lang+'" href="'+esc(href)+'">'+(lang==='en'?'English':'Русский')+'</a>';
// Paired examples use the same figures in both languages. These are editorial
// images, not previews of the private product files or remote content.
const diagrams={
  'guides':['Кот Murr ищет примеры в стопке книг.','The Murr cat searches a stack of books for examples.'],
  'claude-compare-pdf':['В апреле 49 наборов с доставкой стоят 471 доллар, а 50 с бесплатной доставкой — 450 долларов.','In April, 49 boxes cost $471 with delivery. With free delivery, 50 cost $450.'],
  'claude-meeting-notes':['В 10:04 срок был 14 августа. В 10:11 согласовали новую дату, 15 августа.','The August 14 deadline in the 10:04 note changed to August 15 at 10:11.'],
  'claude-excel-ads':['У кампании A CTR равен 2 %, у B — 6 %. В обоих случаях заказ стоит 10 долларов.','The click-through rate is 2% for A and 6% for B. Both campaigns cost $10 per purchase.'],
  'claude-md':['На складе 2 книги, в бронях 4. Правило в CLAUDE.md ограничивает доступный остаток нулём.','With two books and four reservations, the rule in CLAUDE.md keeps availability at zero.'],
  'claude-usage-limits':['Время сброса квоты и объём документов в одном чате — два разных ограничения.','The usage reset time and the amount of material in one chat are separate limits.'],
  'claude-projects':['На встречу записались 120 читателей. На входе отметили 86.','120 readers registered for the event. Only 86 checked in.'],
  'claude-csv-duplicates':['После удаления второй копии A01 остаются два чека по 24 доллара. Итого 48 долларов.','Removing the extra A01 leaves two $24 receipts for a total of $48.'],
  'claude-code-first-project':['Из трёх книг после поиска по автору и выбора статуса остаётся одна.','Only one of the three books matches both the author search and the reading status.'],
  'claude-login-support':['Ссылка из письма открывает доступ к аккаунту в браузере.','The email link unlocks the account in the browser.'],
  'claude-plans':['В примере на 25 декабря 2026 года недельные лимиты Max и Ultra в 5 и 10 раз выше базового лимита Pro.','In the December 25, 2026 example, Max and Ultra have 5 and 10 times the weekly allowance of Pro.'],
  'claude-team-seats':['Команда из пяти человек занимает четыре места Standard и одно Premium.','A five-person team with four Standard seats and one Premium seat.'],
  'claude-identity':['Документ с фотографией для проверки личности.','A photo ID for identity verification.'],
  'material-tables':['Учебная таблица и калькулятор для самостоятельной сверки выручки.','Practice spreadsheet and calculator for checking sales totals.'],
  'material-code':['Упражнение из PDF и проверка кода в терминале.','A PDF exercise with a code check in the terminal.'],
  'material-support':['Три шаблона писем в поддержку в одном PDF.','Three support email templates in one PDF.']
};
function render({base,path,en,title,description,label,lead,content,kind,calc=false,exercise=false,sectionId,ads=false}){
  const index=kind==='CollectionPage',material=kind==='ItemPage';
  const lang=en?'en':'ru',urls=locales(base,path),url=urls[lang],root=hubPath(en);
  const slug=(material?'material-':'')+path.split('/').pop();
  const illustration='/visual/'+slug+'.png',image=base+illustration;
  const alt=esc(diagrams[slug]?.[en?1:0]||title);
  const graphic='<img class="lesson-graphic" src="'+illustration+'" width="1200" height="630" alt="'+alt+'">';
  const markup={'@context':'https://schema.org','@type':kind,url,name:title,description,inLanguage:lang,image};
  const intro='<p class="lede">'+esc(lead)+'</p>';
  // Readers can attempt the exercise before seeing the worked solution.
  const afterPrompt=kind==='Article'&&['claude-meeting-notes','claude-compare-pdf','claude-excel-ads','claude-csv-duplicates'].includes(slug)&&content.includes('</pre>');
  const opening=index?'<div class="library-intro"><div>'+intro+'</div>'+graphic+'</div>':intro+(afterPrompt?'':graphic);
  if(afterPrompt)content=content.replace('</pre>',()=>'</pre>'+graphic);
  if(kind==='Article')Object.assign(markup,{headline:title,mainEntityOfPage:url,dateModified:edited.get(path)?.[lang]});
  const shopLinks=!en&&(index||['claude-plans','claude-usage-limits','claude-team-seats'].includes(slug))?
    '<aside class="guide-store"><h2>Подписки в Murr</h2><p>В магазине можно <a href="/">купить подписку Claude</a> на готовом аккаунте. Существующий аккаунт останется без изменений. <a href="/prices">Сравните цены Murr</a> и посмотрите, <a href="/payment">как оплатить через СБП</a>.</p></aside>':'';
  const hubLabel=en?'Guides':'Справочник';
  const section=sectionId||(material?'pdf':exercise?'practice':'reference');
  const sectionLabel=section==='workflows'?(en?'Claude setup':'Настройка Claude'):material?(en?'PDFs in Russian':'Учебные PDF'):exercise?(en?'Exercises':'Задания и примеры'):(en?'Plans and security':'Тарифы и безопасность');
  const trail=[[hubLabel,root],[sectionLabel,root+'#'+section],[title,url]];
  const crumbs=index?'':schema({'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:trail.map(([name,link],i)=>({
    '@type':'ListItem',position:i+1,name,item:i===2?url:base+link
  }))});
  const nav=index?'':
    '<nav aria-label="'+(en?'Breadcrumb':'Навигация по справочнику')+'">'+
    trail.slice(0,2).map(([name,href])=>'<a href="'+esc(href)+'">'+esc(name)+'</a>').join('<span aria-hidden="true"> / </span>')+'</nav>';
  const tag=`<span class="read-tag">${esc(label)}</span>`;
  const navigation=en
    ?`<header><a class="brand" href="${root}"><img src="/icon.svg" alt="" width="37" height="37">Murr</a>${nav}${langSwitch('ru',path)}</header>`
    :`<div class="read-tools">${nav||tag}${langSwitch('en','/en'+path)}</div>`;
  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Murr</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}">
<link rel="alternate" hreflang="ru" href="${esc(urls.ru)}">
<link rel="alternate" hreflang="en" href="${esc(urls.en)}">
<link rel="alternate" type="application/rss+xml" title="${esc(feedTitle(en))}" href="${esc(base+feedPath(en))}">
<meta property="og:locale" content="${en?'en_US':'ru_RU'}"><meta property="og:locale:alternate" content="${en?'ru_RU':'en_US'}">
<meta property="og:url" content="${esc(url)}"><meta property="og:type" content="${kind==='Article'?'article':'website'}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}">
<meta property="og:site_name" content="Murr">
<meta property="og:image" content="${esc(image)}"><meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${alt}">
<meta name="robots" content="max-image-preview:large">
<link rel="icon" href="/icon-192.png" type="image/png" sizes="192x192"><link rel="stylesheet" href="/style.css"><style>${pageCSS}${ads?adDemoCSS:''}</style>
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${esc(image)}"><meta name="twitter:image:alt" content="${alt}">
<meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(description)}">
${kind==='Article'?'<script defer src="/copy-example.js"></script>':''}
${schema(markup)}${crumbs}${calc?'<script defer src="/team-cost.js"></script>':''}<script defer src="/reading.js"></script></head>
<body>${en?'':storeHeader('/guides')}<main class="read${index?' wide':''}">
${navigation}
${en||!index?tag:''}<h1>${esc(title)}</h1>
${opening}${content}${shopLinks}
</main>${en?'':storeDialogs}</body></html>`;
}
const group=(name,items,id)=>`<section class="reference-grid" id="${id}"><h2>${name}</h2><div class="study-links">${links(items)}</div></section>`;
function hub(context,active){
  const {en}=context;
  const list=en?localLessons:lessons;
  const items=notes.filter(g=>active.has(g.key)).map(g=>({path:(en?'/en':'')+pathOf(g),
    title:(en?englishMaterials:materials)[g.key].heading,label:(en?'Russian PDF':'PDF')+' · '+money(active.get(g.key).cents,en)}));
  const intro=en?{
    title:'Claude guides and practice exercises',label:'Murr library',
    description:'Compare PDFs, check ad spend in Excel, turn meeting notes into tasks, set up Claude Projects and write a CLAUDE.md file. Includes sample data and prompts.',
    lead:'Choose a task, copy the example and check the result against the worked answer. You can try every guide and calculator without signing in to Murr.',
    content:'<details open><summary>Where do I start with Claude?</summary><p>Anthropic develops Claude. You can use <a href="https://claude.ai/">Claude in your browser</a> or get the app from <a href="https://claude.com/download">the official download page</a>. For a project in your terminal, try the <a href="/en/guides/claude-code-first-project">Claude Code bookshelf exercise</a>.</p></details>'
  }:{
    title:'Нейросеть Claude от Anthropic — справочник и практика',label:'Справочник Murr',
    description:'Как работать с Claude (Клод). Сравнение PDF, проверка рекламы в Excel, протокол встречи, Claude Code, проекты и лимиты. Примеры с ответами и калькуляторами.',
    lead:'Выберите задачу, скопируйте пример и сверьте ответ. Статьи и калькуляторы открываются без регистрации.',
    content:'<details open><summary>Клод, Клауд и Антропик — в чём разница?</summary><p>«Клод» и «Клауд» встречаются в русскоязычных запросах об одном помощнике — Claude. Anthropic («Антропик») — компания, которая его разработала. Для разговора с помощником откройте <a href="https://claude.ai/">claude.ai</a>. Для работы с файлами проекта в терминале есть <a href="/guides/claude-code-first-project">Claude Code</a>. Если вам нужно приложение, выберите устройство на <a href="https://claude.com/download">официальной странице загрузки Claude</a>.</p></details>'
  };
  const shortcuts=`<nav class="library-links" aria-label="${en?'Guide links':'Ссылки справочника'}">
<a href="#practice">${en?'Try an exercise ↓':'К упражнениям ↓'}</a>
<a href="${feedPath(en)}" type="application/rss+xml"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none"><circle cx="3" cy="13" r="1.6" fill="currentColor"/><path d="M2 7a7 7 0 0 1 7 7M2 2a12 12 0 0 1 12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>${en?'RSS feed':'RSS-лента'}</a>
</nav>`;
  return render({...context,...intro,kind:'CollectionPage',
    content:shortcuts+intro.content+group(en?'Exercises':'Задания и примеры',list.filter(g=>g.name||g.section==='practice'),'practice')+
      group(en?'Claude setup':'Настройка Claude',list.filter(g=>g.section==='workflows'),'workflows')+
      group(en?'Plans and security':'Тарифы и безопасность',list.filter(g=>!g.name&&!g.section),'reference')+
      (items.length?group(en?'PDFs in Russian':'Учебные PDF',items,'pdf'):'')});
}
function materialPage(context,g,listing){
  const {en}=context;
  const m=(en?englishMaterials:materials)[g.key],pages=materials[g.key].pages;
  const label=en?m.kind+' · PDF in Russian · '+pages+' pages':m.kind+' · PDF · '+pages+' страницы';
  return render({...context,kind:'ItemPage',title:m.heading+' · PDF',label,description:m.description,lead:m.description,
    content:`<article><h2>${en?'What you’ll do':'Что вы сделаете'}</h2><ol>${m.sections.map(s=>'<li>'+esc(s)+'</li>').join('')}</ol>
    <p>${m.need}</p><p>${m.sample} <a href="${en?'/en':''}${g.path}">${en?'View free example':'Посмотреть пример'}</a></p>
    ${en?'<p><strong>The PDF and checkout are in Russian.</strong> This page is an English summary.</p>':''}
    <div class="book"><strong>${money(listing.cents,en)}</strong><a class="btn dark" href="/#study-${g.key}/${encodeURIComponent(listing.id)}">${en?'View PDF in the store →':'Открыть карточку PDF →'}</a></div>
    <p class="caption">${en?'One-time purchase of a learning resource. A Claude subscription is sold separately by Anthropic.':'Разовая покупка учебного файла. Подписка Claude в стоимость не входит.'}</p></article>`});
}
export async function guidePage(requestPath,base,DB){
  const en=requestPath.startsWith('/en/'),path=en?requestPath.slice(3):requestPath;
  const context={base,path,en};
  const list=en?localLessons:lessons;
  const post=list.find(g=>g.path===requestPath),product=notes.find(g=>pathOf(g)===path);
  if(!post&&!product&&path!=='/guides')return null;
  let active=new Map();
  if(DB&&(!post||post.name)){
    try{active=await listings(DB)}
    catch(err){if(product)throw err;console.warn('[guides] Serving lessons without product links.')}
  }
  if(path==='/guides')return hub(context,active);
  if(product)return active.has(product.key)?materialPage(context,product,active.get(product.key)):null;
  const next=related[post.key].map(key=>list.find(g=>g.key===key));
  const offer=active.has(post.key)?`<div class="more"><a class="btn dark" href="${en?'/en':''}${pathOf(post)}">${en?'View the PDF in Russian →':'Посмотреть учебный PDF →'}</a><small>${en?'Paid material':'Платный материал'} · ${esc((en?englishMaterials:materials)[post.key].heading)}</small></div>`:'';
  return render({...context,kind:'Article',label:post.label,title:post.title,description:post.description,lead:post.lead,
    calc:post.key==='team',exercise:!!post.name||post.section==='practice',sectionId:post.section,ads:post.key==='adMetrics',
    content:'<article>'+(post.key==='adMetrics'?`<p class="metrics-jump"><a href="#metrics-demo">${en?'Jump to the CTR, CPC and CPA calculator':'К калькулятору CTR, CPC и CPA'} ↓</a></p>`:'')+post.lesson+(post.key==='adMetrics'?adDemo(en):'')+offer+'</article>'+group(en?'Read next':'Читайте также',next,'related')});
}
