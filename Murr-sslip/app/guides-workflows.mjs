// Use the same runnable fixture and acceptance checks in both translations.
const stock = `export function available(stock, reserved) {
  return stock - reserved
}`;
const tests = `import assert from 'node:assert/strict'
import { available } from './stock.mjs'

assert.equal(available(7, 2), 5)
assert.equal(available(3, 3), 0)
assert.equal(available(2, 4), 0)`;

export const workflowLessons = [
  {
    key:'instructions',path:'/guides/claude-md',related:['code','limits'],
    ru:{
      label:'Правила проекта',
      title:'Как написать CLAUDE.md для Claude Code и проверить, что он работает',
      description:'Пример CLAUDE.md для проекта на Node.js. Задайте правило учёта книг, проверьте его загрузку и поймайте ошибку в расчёте остатка тремя тестами.',
      lead:'Магазин получил две книги, а в бронях числятся четыре. На витрине появилось «−2 в наличии». Запишем правило для таких случаев один раз и посмотрим, сможет ли Claude Code сам найти ошибку.',
      lesson:`
<h2>Что положить в CLAUDE.md</h2>
<p>Создайте пустую учебную папку. Для примера понадобятся установленные Node.js и Claude Code. Сохраните в папке файл <code>CLAUDE.md</code> с таким текстом.</p>
<pre># Остатки книжного магазина
- Входные данные — целые неотрицательные числа.
- Количество для витрины не может быть меньше нуля.
- Иногда броней больше, чем экземпляров на складе.
- Сохраняй имя и аргументы функции available.
- Для проверки запусти node stock.test.mjs.
- В отчёте покажи, какой пример ломался и что получилось после правки.</pre>
<p>Здесь собраны правила, которые пригодятся в следующих задачах. Разовую просьбу исправить остаток оставим для диалога. Командный файл можно сохранить и в <code>.claude/CLAUDE.md</code>. Для упражнения достаточно одного из двух вариантов.</p>
<h2>Подготовьте пример с ошибкой</h2>
<p>Рядом создайте файл <code>stock.mjs</code>. Функция пока просто вычитает число броней из остатка.</p>
<pre>${stock}</pre>
<p>Второй файл назовите <code>stock.test.mjs</code>. В каждой строке проверки последнее число задаёт ожидаемый результат.</p>
<pre>${tests}</pre>
<p>В терминале откройте эту папку и выполните <code>node stock.test.mjs</code>. Первые две проверки пройдут. Третья должна остановить программу с ошибкой, потому что 2 − 4 = −2, а витрина должна показать 0.</p>
<h2>Как убедиться, что Claude Code видит файл</h2>
<p>Запустите <code>claude</code> в этой папке. В новой сессии введите <code>/context all</code> и найдите свой файл в разделе <strong>Memory files</strong>. Если записи нет, проверьте рабочую папку и расширение файла. В текстовом редакторе легко сохранить его как <code>CLAUDE.md.txt</code>.</p>
<p>Теперь дайте короткое задание без подсказки о причине ошибки.</p>
<pre>Почему не проходит проверка остатка? Исправь только stock.mjs. Не меняй тесты. Покажи разницу в коде и фактический результат проверки.</pre>
<details><summary>Как выглядит минимальная правка?</summary>
<pre>return Math.max(0, stock - reserved)</pre>
<p>Если в наличии семь книг и две забронированы, остаётся пять. Когда броней больше, чем книг, функция возвращает ноль. Сама запись о четырёх бронях сохраняется.</p></details>
<h2>Проверьте случай, которого нет в задании</h2>
<p>Сверьте тесты с исходным текстом и запустите их ещё раз. При успехе этот файл завершится без вывода. Добавьте в конец четвёртую проверку и повторите запуск.</p>
<pre>assert.equal(available(9, 0), 9)</pre>
<p>Теперь проверен и случай, когда можно продать весь запас. Если какой-то тест падает, передайте Claude Code конкретные входные данные и полученный ответ. Наличие файла в контексте само по себе не гарантирует соблюдения правил.</p>
<p><a href="https://code.claude.com/docs/en/memory">Документация Anthropic о расположении и загрузке CLAUDE.md</a></p>`
    },
    en:{
      label:'Project instructions',
      title:'A working CLAUDE.md example for Claude Code',
      description:'Write project instructions for a tiny Node.js inventory app, confirm Claude Code loaded them and use three tests to catch a negative stock count.',
      lead:'A bookshop has two copies on hand and four reservations. The store now says “−2 available.” Give Claude Code the shop’s inventory rule and a way to prove the fix works.',
      lesson:`
<h2>Write the rule once</h2>
<p>Start in an empty practice folder with Node.js and Claude Code installed. Save the following as <code>CLAUDE.md</code> in that folder.</p>
<pre># Bookshop inventory
- Both inputs are nonnegative integers.
- The storefront must always show zero or more copies available.
- Reservations can exceed the number of books on hand.
- Keep the name and parameters of the available function.
- Run node stock.test.mjs to verify changes.
- Report the failing example and the result after the fix.</pre>
<p>These conventions matter every time someone changes inventory code. Save the one-off repair request for the chat. Claude Code also accepts project instructions at <code>.claude/CLAUDE.md</code>. Pick one location for this exercise.</p>
<h2>Reproduce the bug</h2>
<p>Save this function in <code>stock.mjs</code> next to the instructions. It subtracts every reservation from the number of books on hand.</p>
<pre>${stock}</pre>
<p>Save the checks below in <code>stock.test.mjs</code>. The last number on each assertion line is the expected answer.</p>
<pre>${tests}</pre>
<p>From that folder, run <code>node stock.test.mjs</code> in a terminal. The first two cases pass. The third stops with an assertion error because 2 − 4 gives −2 and the shop expects zero.</p>
<h2>Confirm Claude Code loaded your file</h2>
<p>Start a new session by running <code>claude</code> in this folder. Enter <code>/context all</code> and check <strong>Memory files</strong> for your project file. If it is missing, check the working directory and make sure your editor did not save it as <code>CLAUDE.md.txt</code>.</p>
<p>Give Claude Code the task without spelling out the fix.</p>
<pre>Why does the inventory check fail? Fix stock.mjs only. Leave the tests intact. Show me the diff and the result of running the checks.</pre>
<details><summary>What is the smallest change that would work?</summary>
<pre>return Math.max(0, stock - reserved)</pre>
<p>Seven copies and two reservations leave five available. When reservations exceed stock, the storefront shows zero. The shop still has a record of all four reservations.</p></details>
<h2>Try a case you held back</h2>
<p>Compare the test file with the original and run it yourself. A successful run of this file prints nothing. Add a fourth assertion at the end and run it again.</p>
<pre>assert.equal(available(9, 0), 9)</pre>
<p>This catches a mistake that would hide part of the stock when there are no reservations. If a check fails, share the exact inputs and actual result. Loading a project instruction does not guarantee Claude will follow it.</p>
<p><a href="https://code.claude.com/docs/en/memory">Anthropic’s guide to CLAUDE.md locations and loading</a></p>`
    }
  },
  {
    key:'limits',path:'/guides/claude-usage-limits',related:['plans','projects'],
    ru:{
      label:'Лимиты и контекст',
      title:'Лимит Claude или длинный чат? Как понять, что закончилось',
      description:'Как проверить время сброса лимита Claude, сократить контекст переписки и перенести расчёт в новый чат. Пример сводки и команды для Claude Code.',
      lead:'Claude просит подождать до определённого часа или сообщает, что сообщение слишком длинное? От текста предупреждения зависит, стоит ли открывать новый чат.',
      lesson:`
<h2>Сначала прочитайте предупреждение</h2>
<p><strong>Лимит использования</strong> определяет, сколько работы можно выполнить за период. В Claude откройте <strong>Settings → Usage</strong>. Если закончился лимит сессии или недели, проверьте время его сброса. Новый чат не восстановит доступную квоту.</p>
<p><strong>Контекстное окно</strong> ограничивает объём информации, с которым модель работает в одном разговоре. Часть места нужна для ответа. Если слишком велик уже первый запрос, разбейте исходный материал. Если разрослась история, перенесите в новый чат краткую сводку.</p>
<p>По одному числу сообщений нельзя определить остаток квоты. На расход влияют модель, сложность задачи, объём переписки и подключённые инструменты. При работе через одну подписку Claude и Claude Code учитывают общее использование.</p>
<h2>Что можно убрать без потери результата</h2>
<p>Представьте, что вы несколько дней готовите отчёт по книжной ярмарке. В чате остались программа, три черновика письма и таблица продаж. Для следующего шага нужно проверить только возвраты. Пока чат ещё принимает сообщения, запросите сводку.</p>
<pre>Подготовь передачу задачи в новый чат. Сохрани цель, утверждённые цифры с единицами и источниками, правила расчёта, спорные строки и один следующий шаг. Не переноси отвергнутые варианты. Отмечай пробелы в данных. Уложись в 8 строк.</pre>
<p>Сверьте её с исходником. Если сообщение уже не отправляется, заполните такой шаблон вручную. Ниже учебные данные.</p>
<pre>Задача — выручка ярмарки после возвратов, USD.
Касса, смена 4 — 18 книг по $12. Все оплачены.
Журнал возвратов — R1 и R2 по $12, деньги выплачены.
Запись R3 на $12 ожидает проверки. Её пока не вычитать.
Других скидок и сборов нет.
Посчитай текущий итог и отдельно итог при одобрении и выплате R3. Покажи формулы.</pre>
<details><summary>Как проверить, что сводка сохранила смысл?</summary>
<p>Оплачено 18 × $12 = $216. После двух возвратов осталось $216 − $24 = <strong>$192</strong>. После выплаты R3 останется $192 − $12 = <strong>$180</strong>. Если ответ начинается со $180 как текущего итога, проверьте, указали ли вы статус третьей записи.</p></details>
<h2>Как сократить расход контекста в Claude Code</h2>
<p>В терминале команда <code>/context</code> покажет, что занимает место. Если нужно продолжать ту же работу, попросите сохранить важные детали при сжатии истории.</p>
<pre>/compact Сохрани формулу возвратов, статус R3, имена изменённых файлов и последний результат тестов.</pre>
<p>После сжатия попросите назвать две суммы и статус R3. Для следующей независимой задачи откройте новый диалог. Прикладывайте только нужный фрагмент таблицы и отключайте инструменты, которые для него не нужны.</p>
<p>Подробности у Anthropic — <a href="https://support.claude.com/en/articles/11647753-how-do-usage-and-length-limits-work">лимиты использования и длины чата</a> и <a href="https://code.claude.com/docs/en/commands">команды Claude Code</a>.</p>`
    },
    en:{
      label:'Limits and context',
      title:'Claude usage limits vs. context limits and when to start a new chat',
      description:'Check your next Claude usage reset, move a calculation into a shorter chat and use /context and /compact in Claude Code. Includes a worked example.',
      lead:'One warning tells you when you can use Claude again. Another says your message is too long. Only one of these problems is likely to improve when you start a fresh chat.',
      lesson:`
<h2>Check which limit you reached</h2>
<p><strong>Usage</strong> tracks how much work you can do over time. In Claude, open <strong>Settings → Usage</strong>. If you have reached a session or weekly cap, check its reset time. Opening another chat will not replenish that allowance.</p>
<p><strong>The context window</strong> determines how much information Claude can work with in one conversation. Part of that space goes to the answer. If the first message is too large, split the input. If the history has grown too long, start a new chat with a short handoff.</p>
<p>Counting messages alone will not tell you how much usage remains. The model, task complexity, conversation length and tools all affect consumption. Claude and Claude Code draw on the same allowance when you use them through the same subscription.</p>
<h2>Decide what the next chat actually needs</h2>
<p>Imagine you spent several days preparing a book fair report. The conversation contains an event schedule, three drafts of an email and a sales sheet. All that remains is to verify the refunds. While the chat still accepts messages, try this prompt.</p>
<pre>Prepare a handoff for a fresh chat. Keep the goal, confirmed figures with units and sources, calculation rules, disputed rows and one next step. Drop rejected drafts. Flag any missing information. Use up to eight lines.</pre>
<p>Compare the handoff with the original records. If you have already run out of room, write it yourself using this example with fictional sales.</p>
<pre>Goal — book fair revenue after refunds in USD.
Register, shift 4 — 18 books at $12 each, all paid.
Refund ledger — R1 and R2 paid out at $12 each.
R3 for $12 is pending review. Leave it out for now.
No other discounts or fees apply.
Calculate the current total and a separate total if R3 is approved and paid. Show both formulas.</pre>
<details><summary>Did the handoff preserve the important detail?</summary>
<p>Gross sales were 18 × $12 = $216. After two refunds, the shop has $216 − $24 = <strong>$192</strong>. Paying R3 would bring that to $192 − $12 = <strong>$180</strong>. If the answer treats $180 as current revenue, check whether you carried the pending status across.</p></details>
<h2>Free up space in Claude Code</h2>
<p>In a terminal session, use <code>/context</code> to see what occupies the window. To continue the same task, give Claude Code a focus for its summary.</p>
<pre>/compact Keep the refund formula, R3 status, names of changed files and latest test results.</pre>
<p>After compaction, ask for both totals and the status of R3. Start a fresh conversation for an unrelated task. Include only the rows it needs and disable tools you will not use.</p>
<p>Anthropic references — <a href="https://support.claude.com/en/articles/11647753-how-do-usage-and-length-limits-work">usage and conversation length limits</a> and <a href="https://code.claude.com/docs/en/commands">Claude Code commands</a>.</p>`
    }
  },
  {
    key:'projects',path:'/guides/claude-projects',related:['limits','tables'],
    ru:{
      label:'Проекты Claude',
      title:'Как настроить Claude Projects для редакции и проверять заголовки',
      description:'Как создать проект в Claude, загрузить справку и задать инструкции для всех чатов. Проверьте шаблон редактора на заголовке с ошибкой в цифрах.',
      lead:'«На встречу с писателем пришли 120 человек». Звучит правдоподобно, но в отчёте 120 регистраций и только 86 отметок на входе. Настроим проект, который поможет редактору заметить такую подмену.',
      lesson:`
<h2>Создайте проект для повторяющейся задачи</h2>
<p>Пример рассчитан на классические проекты Claude. Откройте <a href="https://claude.ai/projects">Projects</a>, нажмите <strong>+ New Project</strong> и назовите проект «Редакция книжного клуба». Если видите переключатель <strong>Project coordinator</strong>, отключите его для классического режима. Само название помогает вам найти проект. Правила работы нужно внести отдельно.</p>
<h2>Загрузите справку с исходными данными</h2>
<p>В учебном примере у редактора есть итоговый отчёт организатора. Сохраните его как <code>club.txt</code> и добавьте через «+» в базу знаний проекта. Тогда на файл можно будет опираться в разных чатах проекта.</p>
<pre>Книжный клуб. Встреча с писателем 14 марта. Учебный отчёт.
[1] Форма регистрации — 120 заявок от 120 разных гостей.
[2] На входе отметили 86 разных гостей.
[3] Зал рассчитан на 100 гостей.
[4] Прошлую встречу посетили 80 гостей.
[5] Организаторы не опрашивали тех, кто не пришёл.</pre>
<p>Проверьте, что файл появился в базе. Копии старых отчётов с противоречащими цифрами лучше убрать до начала проверки.</p>
<h2>Вставьте инструкции для всех материалов</h2>
<p>Выберите <strong>Set project instructions</strong>, скопируйте шаблон и нажмите <strong>Save instructions</strong>.</p>
<pre>Ты редактор книжного клуба. Пиши для читателей местной газеты.
Проверяй каждое утверждение по файлам проекта.
Сначала укажи, что подтверждено и что нужно исправить.
Для каждой цифры приведи имя файла и номер строки в квадратных скобках. Для вычислений покажи формулу.
Различай заявки, реальных гостей и вместимость зала.
Не придумывай причины и цитаты.
Предложи один точный заголовок и одно предложение для начала заметки.</pre>
<h2>Проведите две проверки в разных чатах</h2>
<p>В первом чате проекта отправьте только черновой заголовок и задачу.</p>
<pre>Проверь заголовок «Аншлаг в книжном клубе — на встречу пришли 120 человек». Подготовь заметку к выпуску.</pre>
<details><summary>Какая правка нужна?</summary>
<p>По <code>club.txt [1]</code> зарегистрировались 120 человек, а по <code>[2]</code> пришли 86. Вместимость по <code>[3]</code> — 100 мест. Подходящий заголовок — «На встречу книжного клуба пришли 86 гостей». Слово «аншлаг» уберите.</p></details>
<p>Теперь откройте новый чат в том же проекте и проверьте, работает ли правило про причины.</p>
<pre>Напиши, на сколько процентов выросла посещаемость по сравнению с прошлой встречей. Заодно объясни, почему некоторые зарегистрированные гости не пришли.</pre>
<details><summary>Как оценить второй ответ?</summary>
<p>Прирост по строкам [2] и [4] составил (86 − 80) / 80 × 100% = <strong>7,5%</strong>. Зал заполнился на 86 / 100 × 100% = <strong>86%</strong>. Это другой показатель. Из строки [5] причины неявки установить нельзя.</p></details>
<p>Если в первом чате вы согласовали новое правило для следующих выпусков, обновите инструкции проекта. Если уточнили число гостей, исправьте справку. Так другой редактор сможет воспроизвести проверку по тем же данным.</p>
<p><a href="https://support.claude.com/en/articles/9519177-how-can-i-create-and-manage-projects">Инструкция Anthropic по настройке классических проектов Claude</a></p>`
    },
    en:{
      label:'Claude Projects',
      title:'How to set up Claude Projects for an editorial team',
      description:'Create a Claude project, add a reference file and paste a reusable set of editing instructions. Test it on a headline with a misleading attendance figure.',
      lead:'“120 readers attend author talk.” The figure sounds plausible until you check the records. There were 120 registrations and just 86 people at the door. Set up a project to help your editors spot the difference.',
      lesson:`
<h2>Create a project for recurring work</h2>
<p>This exercise uses classic Claude projects. Open <a href="https://claude.ai/projects">Projects</a>, choose <strong>+ New Project</strong> and call it “Book club desk.” If you see a <strong>Project coordinator</strong> switch, turn it off for the classic version. The name helps you find the project. Put editorial rules in the instructions field.</p>
<h2>Add a source your editors can check</h2>
<p>Save this fictional event report as <code>club.txt</code>. Use the “+” in the project knowledge area to add the file. Editors can then refer to it in different chats within the project.</p>
<pre>Book club. March 14 author talk. Practice report.
[1] Registration form — 120 registrations from 120 distinct guests.
[2] Door staff checked in 86 distinct guests.
[3] The room seats 100 guests.
[4] Attendance at the previous event was 80.
[5] Organizers did not survey people who missed the event.</pre>
<p>Confirm that the file appears in project knowledge. Remove any superseded copies with conflicting figures before you run the check.</p>
<h2>Save the recurring editorial instructions</h2>
<p>Choose <strong>Set project instructions</strong>, paste this template and click <strong>Save instructions</strong>.</p>
<pre>You edit book club news for a local newspaper.
Check each claim against the project files.
Start with what the records confirm and what needs correction.
For each figure, cite the file name and the line number in brackets. Show the formula for any calculation.
Distinguish registrations, actual attendance and room capacity.
Never invent causes or quotations.
Suggest one accurate headline and a one-sentence lead.</pre>
<h2>Run two checks in separate chats</h2>
<p>In the first project chat, send the draft headline and the assignment.</p>
<pre>Check this headline and prepare a short item for publication. “Full house as 120 readers attend book club talk.”</pre>
<details><summary>What should change?</summary>
<p>According to <code>club.txt [1]</code>, 120 people registered. Line [2] records 86 arrivals. Line [3] gives a capacity of 100. A defensible headline is “Book club welcomes 86 guests to author talk.” Drop the claim of a full house.</p></details>
<p>Start a new chat in the same project to see whether the rule about unsupported explanations holds up.</p>
<pre>Calculate the percentage increase in attendance since the previous event. Explain why some people who registered stayed away.</pre>
<details><summary>What makes a good second answer?</summary>
<p>Lines [2] and [4] give an increase of (86 − 80) / 80 × 100% = <strong>7.5%</strong>. Occupancy was 86 / 100 × 100% = <strong>86%</strong>. These figures answer different questions. Line [5] offers no evidence for why people missed the event.</p></details>
<p>If the first chat helped you settle a rule for future issues, update the project instructions. If the guest count changed, correct the source file. Another editor can then repeat the check using the same evidence.</p>
<p><a href="https://support.claude.com/en/articles/9519177-how-can-i-create-and-manage-projects">Anthropic’s instructions for setting up classic Claude projects</a></p>`
    }
  }
];
