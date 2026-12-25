// Original exercises. Both languages use the same examples and control totals.
const uploads='https://support.claude.com/en/articles/8241126-upload-files-to-claude';
const minutes='https://academy.claude.com/use-cases/meeting-notes-and-filed-tasks-from-a-call-transcript';
const campaign='https://academy.claude.com/use-cases/analyze-campaign-performance';

export const practiceLessons=[
 {
  key:'pdfCompare',path:'/guides/claude-compare-pdf',related:['meeting','adMetrics'],
  ru:{
   label:'Сравнение PDF',
   title:'Как сравнить два PDF в Claude и проверить цитаты',
   description:'Сравните две версии предложения поставщика. Промпт для Claude, сверка цитат по страницам и расчёт цены при изменении условий доставки.',
   lead:'При заказе 49 наборов завтрак стоит дороже, чем при заказе 50. Разберёмся, как найти это условие в двух версиях предложения и убедиться, что Claude верно прочитал мелкий шрифт.',
   lesson:`
<h2>Дайте версиям разные имена</h2>
<p>Назовите файлы «А — март» и «Б — апрель». Укажите, какой документ новее, сколько наборов покупаете и что входит в итог. Если есть титульный лист, печатная нумерация может сдвинуться. В запросе используйте номер страницы из просмотрщика PDF.</p>
<p>Для тренировки скопируйте блок целиком. В нём вымышленные условия одного поставщика. Потом замените отрывки двумя файлами, которыми можно делиться.</p>
<pre>Сравни две версии предложения для заказа 49 и 50 наборов. Один заказ доставляют за один рейс. Все суммы в USD.

А — март, стр. 2
Цена одного набора — 8 долларов.
Доставка стоит 40 долларов за рейс.
В комплект входит кофе.

Б — апрель, стр. 3
В комплект входит кофе.
Цена одного набора — 9 долларов.
Доставка стоит 30 долларов за рейс. При заказе от 50 наборов доставка бесплатна.

Сначала составь таблицу изменений. Для каждого изменения укажи короткую дословную цитату из А и Б, имя файла и страницу. Если условие не найдено, прямо скажи об этом. Перенос фразы в другой абзац изменением не считай.

Затем для каждого объёма отдельно покажи стоимость наборов, доставку и итог по обеим версиям. Отдели расчёты от цитат. Можно ли сэкономить на заказе по версии Б, добавив один набор к 49?</pre>
<h2>Найдите две фразы в оригинале</h2>
<p>В апрельской версии найдите «от 50 наборов» и «за рейс». Первая фраза включает сам порог в 50 штук. Вторая означает, что доставку прибавляют к заказу один раз. Если ответ содержит «более 50», откройте страницу 3 и сверьте эти слова. Одно неточное слово меняет сумму на 30 долларов.</p>
<figure><figcaption>Контрольная сумма за один рейс, USD</figcaption><table>
<thead><tr><th>Наборы</th><th>Март</th><th>Апрель</th></tr></thead>
<tbody><tr><td>49</td><td>49 × 8 + 40 = 432</td><td>49 × 9 + 30 = 471</td></tr>
<tr><td>50</td><td>50 × 8 + 40 = 440</td><td>50 × 9 + 0 = 450</td></tr></tbody></table></figure>
<p>В апреле дополнительный набор снимает плату за рейс. Экономия составит 471 − 450 = <strong>21 доллар</strong>. Если сравнивать март и апрель при одинаковом объёме в 50 наборов, цена выросла на 450 − 440 = 10 долларов. Это два разных вопроса.</p>
<details><summary>Что делать, если не получается найти цитату?</summary><p>Проверьте нужный фрагмент глазами. На скане число может быть частью картинки. Уточните номер страницы, приложите разрешённый фрагмент отдельно и попросите переписать строку без расчётов. Пока текст не сверен, пометьте это условие как неподтверждённое.</p></details>
<p class="source">В <a href="${uploads}">справке Anthropic о загрузке файлов</a> указано, когда Claude читает изображения в PDF и как ссылаться на страницы.</p>`
  },
  en:{
   label:'PDF comparison',
   title:'How to compare two PDFs in Claude and check the quotes',
   description:'Try a side-by-side comparison of two supplier quotes. Check page references and calculate the effect of a delivery threshold on the final price.',
   lead:'Why would ordering 50 breakfast boxes cost less than ordering 49? Two versions of a supplier’s price sheet make a good test of how closely Claude reads delivery terms.',
   lesson:`
<h2>Tell Claude which version came first</h2>
<p>Give the PDFs distinct names such as “A — March” and “B — April”. Mention the order size and the number of deliveries. Ask for the page number shown by your PDF viewer. A cover sheet can put the printed page number one page behind.</p>
<p>Copy this exercise into a chat. The two excerpts are fictional. For a real comparison, replace them with files you have permission to share.</p>
<pre>Compare two offers for orders of 49 and 50 breakfast boxes. Each order takes one delivery trip. All prices are in USD.

A — March, page 2
Each box costs $8.
Delivery costs $40 per trip.
Coffee is included.

B — April, page 3
Coffee is included.
Each box costs $9.
Delivery costs $30 per trip. Orders of 50 boxes or more qualify for free delivery.

First, make a table of changes. For each change, show a short verbatim quote from A and B with the file name and page. Mark missing terms as “not found”. Ignore changes in paragraph order.

For each order size, show the cost of the boxes, the delivery charge and the total under both offers. Keep calculations separate from quotations. Under B, could we save money by adding one box to an order of 49?</pre>
<h2>Check two phrases against the PDF</h2>
<p>Find “50 boxes or more” and “per trip” on page 3. The first phrase includes an order of exactly 50. The second means that you add the charge only once. If Claude paraphrases the threshold as “more than 50”, the result will be $30 too high for an order of 50.</p>
<figure><figcaption>Check figures for a single delivery, USD</figcaption><table>
<thead><tr><th>Boxes</th><th>March</th><th>April</th></tr></thead>
<tbody><tr><td>49</td><td>49 × 8 + 40 = 432</td><td>49 × 9 + 30 = 471</td></tr>
<tr><td>50</td><td>50 × 8 + 40 = 440</td><td>50 × 9 + 0 = 450</td></tr></tbody></table></figure>
<p>In April, the extra box makes the order eligible for free delivery. You save <strong>$21</strong> because $471 − $450 = $21. Comparing the same 50 boxes across months answers a different question. The supplier raised the total by $450 − $440 = $10.</p>
<details><summary>What if I can’t find a quote?</summary><p>Look at the original page. On a scan, the number may be part of an image. If permitted, attach just the relevant excerpt and ask Claude to transcribe the line before doing any arithmetic. Flag the term as unverified until you can match it to the original.</p></details>
<p class="source"><a href="${uploads}">Anthropic’s file upload guide</a> explains how Claude handles PDF images and page numbers.</p>`
  }
 },
 {
  key:'meeting',path:'/guides/claude-meeting-notes',related:['pdfCompare','adMetrics'],
  ru:{
   label:'Итоги встречи',
   title:'Как составить протокол встречи в Claude и собрать задачи',
   description:'Пример заметок со встречи и готовый промпт для Claude. Разделите решения, задачи, сроки и открытые вопросы, затем сверьте ответственных по репликам.',
   lead:'«Может, Лена обновит баннеры?» Через час в протоколе у Лены уже стоит задача. Покажем, как поймать такое назначение до отправки итогов команде.',
   lesson:`
<h2>Сохраните имена и порядок реплик</h2>
<p>Если в заметках есть время, оставьте его рядом с именем говорящего. Так вы быстро найдёте момент, когда срок перенесли или предложение отклонили. Для упражнения хватит шести вымышленных реплик. В рабочем чате используйте только разрешённые записи, уберите личные данные и закрытые ссылки.</p>
<pre>Подготовь черновик протокола по заметкам от 12 августа. Используй только реплики ниже. Никаких сообщений не отправляй и задач в трекере не создавай.

10:02 Олег — Решили запустить страницу 20 августа.
10:04 Ира — Я подготовлю два заголовка к 14 августа.
10:06 Олег — Может, Лена обновит баннеры?
10:07 Лена — Я проверю размеры в макете. Кто нарисует баннеры, пока не знаем.
10:10 Ира — Переношу заголовки на 15 августа. Олег, успеем?
10:11 Олег — Да, 15 августа подходит. Дату запуска оставляем.

Сначала перечисли решения. Затем составь таблицу задач с колонками «Результат», «Кто взял», «Срок», «Реплика и время». Для перенесённого срока покажи подтверждение и оставь в колонке только действующую дату. Для отсутствующего срока напиши «не указан». Предложения без согласия вынеси в открытые вопросы.

В конце дай короткий текст для командного чата с вопросами по недостающим данным.</pre>
<h2>Проверьте, где кончается обещание</h2>
<p>В строке 10:07 Лена берёт на себя проверку размеров. Если Claude запишет ей ещё и отрисовку, попросите привести точные слова, которыми она это подтвердила. В заметках такой реплики нет.</p>
<figure><figcaption>Две задачи с подтверждёнными исполнителями</figcaption><table>
<thead><tr><th>Задача</th><th>Кто</th><th>Срок</th><th>Проверить</th></tr></thead>
<tbody><tr><td>Два заголовка</td><td>Ира</td><td>15 августа</td><td>10:04, 10:10, 10:11</td></tr>
<tr><td>Размеры в макете</td><td>Лена</td><td>Не указан</td><td>10:07</td></tr></tbody></table></figure>
<p>Запуск 20 августа — общее решение. По нему нельзя определить, к какому дню Лена обещала закончить проверку. Для неё срок остаётся открытым.</p>
<h2>Что можно отправить команде</h2>
<blockquote>Страницу запускаем 20 августа. Ира подготовит два заголовка к 15 августа. Лена проверит размеры в макете. Лена, когда будут размеры? Кто возьмёт отрисовку баннеров?</blockquote>
<details><summary>Как проверить, что Claude учитывает последнюю реплику?</summary><p>Удалите 10:11 и повторите задание в новом чате. Теперь Ира предложила перенести срок, а ответа Олега нет. Попросите отметить, что согласование новой даты в записи отсутствует.</p></details>
<p class="source">В <a href="${minutes}">примере Claude Academy</a> показано, как сверять задачи с расшифровкой и затем переносить их в трекер. Для нашего упражнения достаточно текста в чате.</p>`
  },
  en:{
   label:'Meeting notes',
   title:'Turn meeting notes into action items with Claude',
   description:'Copy a meeting minutes prompt, verify owners and deadlines against timestamps, then draft a short team update that keeps open questions visible.',
   lead:'“Could Lena update the banners?” An hour later the minutes say she agreed to design them. Catch that extra assignment before it lands in the team’s task list.',
   lesson:`
<h2>Keep speakers and timestamps together</h2>
<p>A timestamp makes it easy to check when a deadline moved or a suggestion was accepted. Try these six fictional lines in a chat. For a real meeting, use notes you can share and remove personal information and private links.</p>
<pre>Draft minutes from these August 12 meeting notes. Use only the lines below. Do not send a message or create any tasks in a tracker.

10:02 Ollie — We’ve decided to launch the page on August 20.
10:04 Iris — I’ll write two headlines by August 14.
10:06 Ollie — Could Lena update the banners?
10:07 Lena — I’ll check the dimensions in the mockup. We still need someone to design the banners.
10:10 Iris — I need to move the headlines to August 15. Ollie, does that work?
10:11 Ollie — Yes, August 15 works. We’ll keep the launch date.

List decisions first. Then give me a table with the deliverable, owner, due date and supporting quote with timestamp. If a date changed, cite the confirmation and keep only the current date in the due date column. For a missing deadline write “unspecified”. Put suggestions nobody accepted under open questions.

Finish with a short message for the team asking for the missing information.</pre>
<h2>Check where each commitment ends</h2>
<p>At 10:07 Lena agreed to check the dimensions. If Claude assigns her the design work as well, ask for the exact words she used to accept it. You won’t find them in this transcript.</p>
<figure><figcaption>Two tasks with confirmed owners</figcaption><table>
<thead><tr><th>Task</th><th>Owner</th><th>Due</th><th>Check</th></tr></thead>
<tbody><tr><td>Two headlines</td><td>Iris</td><td>Aug 15</td><td>10:04, 10:10, 10:11</td></tr>
<tr><td>Check dimensions</td><td>Lena</td><td>Unspecified</td><td>10:07</td></tr></tbody></table></figure>
<p>The team chose August 20 for launch. That tells us when the page goes live. Lena’s deadline for checking dimensions is still open.</p>
<h2>A message you can review and send</h2>
<blockquote>The page goes live August 20. Iris will have two headlines ready by August 15. Lena will check the mockup dimensions. Lena, when can you share them? Who can take on banner design?</blockquote>
<details><summary>Did Claude use the last line?</summary><p>Remove the 10:11 line and repeat the exercise in a fresh chat. Iris has proposed a later deadline, but Ollie hasn’t answered. Check that the summary flags the missing confirmation.</p></details>
<p class="source"><a href="${minutes}">Claude Academy’s transcript example</a> covers checking tasks against the original notes and working with a tracker. You can do this exercise in a plain chat.</p>`
  }
 },
 {
  key:'adMetrics',path:'/guides/claude-excel-ads',related:['tables','meeting'],
  ru:{
   label:'Excel и реклама',
   title:'Как проверить рекламный отчёт Excel в Claude',
   description:'Пересчитайте CTR, CPC, конверсию из клика в покупку и стоимость заказа в двух кампаниях. Учебный CSV, промпт для Claude и формулы Excel.',
   lead:'У второй кампании CTR втрое выше и конверсия вдвое лучше. При этом один заказ обходится в те же 10 долларов. Проверим, куда делся выигрыш.',
   lesson:`
<h2>Начните с исходных показателей</h2>
<p>Для примера возьмём две кампании за одну неделю. Расходы в долларах. Покупкой считаем оплаченный заказ, отнесённый к одному рекламному клику. В обеих строках используется одно и то же окно атрибуции.</p>
<p>Вставьте запрос с данными в Claude. Если работаете со своей выгрузкой, оставьте названия кампаний и четыре числовых столбца. Строку «Всего» вынесите отдельно, иначе расходы удвоятся. Для загрузки XLSX в Claude нужно включить выполнение кода и создание файлов. Этот пример можно скопировать как текст.</p>
<pre>Проверь отчёт за неделю. Расход в USD, purchase — оплаченный заказ. Вот CSV.

campaign,impressions,clicks,spend,purchase
A,9000,180,90,9
B,1000,60,60,6

Сначала сложи показы, клики, расход и покупки. Для A, B и итога рассчитай CTR = клики / показы, CPC = расход / клики, конверсию = покупки / клики, CPA = расход / покупки. Покажи числитель и знаменатель. Итоговые коэффициенты рассчитай из сумм. При делении на ноль поставь прочерк и объясни причину. Округляй только при выводе, CPC покажи до тысячных доллара.

В сводке указан общий CTR 4%. Проверь его и объясни, какой расчёт мог дать такое число. Почему у B выше конверсия, но стоимость заказа та же?</pre>
<h2>Сверьте ответ по четырём суммам</h2>
<p>Две кампании вместе дали 9 000 + 1 000 = 10 000 показов, 180 + 60 = 240 кликов и 9 + 6 = 15 покупок. Расход составил 90 + 60 = 150 долларов.</p>
<figure><figcaption>CPC и CPA в долларах, конверсия из клика в покупку</figcaption><table>
<thead><tr><th>Кампания</th><th>CTR</th><th>CPC</th><th>Конверсия</th><th>CPA</th></tr></thead>
<tbody><tr><td>A</td><td>2%</td><td>0,500</td><td>5%</td><td>10</td></tr>
<tr><td>B</td><td>6%</td><td>1,000</td><td>10%</td><td>10</td></tr>
<tr><th>Итого</th><td>2,4%</td><td>0,625</td><td>6,25%</td><td>10</td></tr></tbody></table></figure>
<p>Если дать кампаниям одинаковый вес, получится (2% + 6%) / 2 = 4%. Но на A пришлось девять из десяти показов. Общий CTR равен <strong>240 / 10 000 = 2,4%</strong>.</p>
<p>В A на покупку уходит в среднем 180 / 9 = 20 кликов по 0,50 доллара. В B достаточно 60 / 6 = 10 кликов, но каждый стоит доллар. Поэтому обе кампании дают заказ за 10 долларов. Для сравнения прибыли понадобятся ещё суммы продаж и затраты на исполнение заказов.</p>
<h2>Повторите расчёт в Excel</h2>
<p>Оставьте столбцы A–E в порядке из CSV. В строке 4 сложите строки 2 и 3. В B4 введите <code>=B2+B3</code> и протяните до E4. Справа от сумм вставьте формулы.</p>
<ul><li>F4, CTR — <code>=C4/B4</code></li><li>G4, CPC — <code>=D4/C4</code></li><li>H4, конверсия — <code>=E4/C4</code></li><li>I4, CPA — <code>=D4/E4</code></li></ul>
<p>Для F4 и H4 выберите процентный формат. В этих формулах знаменатели положительные. Если в вашей строке нет покупок, оставьте CPA пустым и отметьте причину.</p>
<details><summary>Как проверить, что расходы без покупок учтены?</summary><p>Замените 6 покупок в B на 0. Расход в этой строке остаётся 60 долларов, а CPA самой B определить нельзя. Общий CPA вырастет до 150 / 9 ≈ 16,67 доллара. Если получилось 10, проверьте, не пропала ли из итога вся строка B.</p></details>
<p class="source"><a href="${uploads}">Как загрузить Excel в Claude</a> · <a href="${campaign}">Разбор рекламных кампаний в Claude Academy</a>.</p>`
  },
  en:{
   label:'Excel and ad spend',
   title:'How to check an Excel ad report with Claude',
   description:'Audit CTR, cost per click, click-to-purchase conversion and cost per order. Use the sample CSV, copy the Claude prompt and verify the totals in Excel.',
   lead:'Campaign B gets triple the click-through rate and twice the conversion rate. Each order still costs $10. Follow the clicks to see where the advantage disappears.',
   lesson:`
<h2>Start with the raw counts</h2>
<p>These fictional campaigns ran for the same week. Spend is in US dollars. A purchase means a paid order attributed to one ad click. Both rows use the same attribution window.</p>
<p>Copy the prompt and data into a chat. For your own export, keep campaign labels and the four numeric columns. Set the grand total aside so you don’t count the same costs twice. Uploading an XLSX file to Claude requires code execution and file creation to be enabled. You can paste this sample as text.</p>
<pre>Audit a weekly ad report. Spend is in USD and a purchase is a paid order. Here is the CSV.

campaign,impressions,clicks,spend,purchase
A,9000,180,90,9
B,1000,60,60,6

Add up impressions, clicks, spend and purchases first. For A, B and the combined total calculate CTR = clicks / impressions, CPC = spend / clicks, conversion = purchases / clicks, CPA = spend / purchases. Show the numerator and denominator. Derive the overall rates from the totals. If a denominator is zero, show a dash and explain why. Round only for display and give CPC to three decimal places.

The dashboard reports 4% overall CTR. Check it and explain how someone might have got that figure. Why does B convert better yet cost the same per order?</pre>
<h2>Check four totals before reading the rates</h2>
<p>There were 9,000 + 1,000 = 10,000 impressions, 180 + 60 = 240 clicks and 9 + 6 = 15 purchases. Total spend was $90 + $60 = $150.</p>
<figure><figcaption>CPC and CPA in USD. Conversion measures purchases per click.</figcaption><table>
<thead><tr><th>Campaign</th><th>CTR</th><th>CPC</th><th>Conversion</th><th>CPA</th></tr></thead>
<tbody><tr><td>A</td><td>2%</td><td>0.500</td><td>5%</td><td>10</td></tr>
<tr><td>B</td><td>6%</td><td>1.000</td><td>10%</td><td>10</td></tr>
<tr><th>Total</th><td>2.4%</td><td>0.625</td><td>6.25%</td><td>10</td></tr></tbody></table></figure>
<p>A simple average gives (2% + 6%) / 2 = 4%. That gives each campaign equal weight, even though A accounts for nine of every ten impressions. The combined CTR is <strong>240 / 10,000 = 2.4%</strong>.</p>
<p>Campaign A takes 180 / 9 = 20 clicks at $0.50 per click to produce an order. B needs just 60 / 6 = 10 clicks, but each costs $1. Both routes cost $10 per order. To compare profits, you’d also need revenue and fulfilment costs.</p>
<h2>Rebuild the totals in Excel</h2>
<p>Keep columns A–E in CSV order and put the totals in row 4. Enter <code>=B2+B3</code> in B4 and fill right through E4. Add the four ratios beside the totals.</p>
<ul><li>F4, CTR — <code>=C4/B4</code></li><li>G4, CPC — <code>=D4/C4</code></li><li>H4, conversion — <code>=E4/C4</code></li><li>I4, CPA — <code>=D4/E4</code></li></ul>
<p>Format F4 and H4 as percentages. The sample has positive denominators throughout. If your row has zero purchases, leave its CPA blank and explain why.</p>
<details><summary>Did the report keep spend from campaigns with no orders?</summary><p>Change B’s purchase count from 6 to 0. B still spent $60. Leave its CPA blank. The combined CPA rises to $150 / 9 ≈ $16.67. If you got $10, check whether you dropped the entire row for B.</p></details>
<p class="source"><a href="${uploads}">Uploading Excel files to Claude</a> · <a href="${campaign}">Campaign analysis in Claude Academy</a>.</p>`
  }
 }
];
