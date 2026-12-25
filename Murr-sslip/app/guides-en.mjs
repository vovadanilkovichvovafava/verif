// English summaries and exercises are written separately from the paid Russian files.
export const englishLessons={
 tables:{
  label:'Spreadsheets',
  title:'Find duplicate rows in a CSV with Claude',
  description:'Check a five-row sales export with Claude. Separate exact duplicates from conflicting order totals, then check both possible results by hand.',
  lead:'A bookshop exported three sales of $24 each. Is there $72 in the till? Two lines share an order number. Check what that number means before you add them up.',
  lesson:`
<h2>Start with the receipt number</h2>
<p>In this example, the till assigns an ID to each completed sale. Exporting the same sale twice produces identical rows. Two different receipts can still have the same total.</p>
<figure><figcaption>Bookshop sales · USD</figcaption><table>
<thead><tr><th>ID</th><th>Books</th><th>Unit price</th><th>Total</th></tr></thead>
<tbody><tr><td>A01</td><td>2</td><td>12</td><td>24</td></tr>
<tr><td>A03</td><td>3</td><td>8</td><td>24</td></tr>
<tr><td>A01</td><td>2</td><td>12</td><td>24</td></tr></tbody></table></figure>
<h2>Try this prompt in Claude</h2>
<pre>Each ID represents one completed sale. List exact duplicate rows. Separately, list IDs with conflicting details. Show which rows you would keep and why. Check quantity × unit price against total. Sum the original data and then sum it again with exact duplicates removed.

id,quantity,unit_price,total
A01,2,12,24
A03,3,8,24
A01,2,12,24</pre>
<details><summary>Check the answer</summary><p>The three totals add up to $72. A01 appears twice with the same details. Keep one copy of A01 and one of A03. The two receipts add up to <strong>2 × $12 + 3 × $8 = $48</strong>.</p></details>
<p>Deduplicating by total alone would leave just $24. If your own export has one line per item, a single order ID may belong to several rows. In that case, check item identifiers as well.</p>
<h2>What if the same receipt has two totals?</h2>
<p><a href="/examples/duplicates.csv" download="duplicates.csv">Download the five-row practice CSV</a>. It contains fictional transactions. The last two rows both refer to receipt B02. One lists one book for $10, the other lists two at $10 each.</p>
<p>The customer paid once. Run the same prompt with all five rows. Which figures can you confirm without seeing the original receipt?</p>
<details><summary>Compare both outcomes</summary><p>The raw sum is 3 × $24 + $10 + $20 = $102. Removing the extra copy of A01 leaves $78, which still counts B02 twice.</p><p>A01 and A03 account for $48. With one book on B02 the final total is $58. With two books it is $68. Find the original receipt before you choose a row.</p></details>`
 },
 code:{
  label:'Claude Code',
  title:'Your first Claude Code project: a searchable bookshelf',
  description:'Build a local HTML page in Claude Code. Test title search, author search and a reading status filter against a working three-book example.',
  lead:'Two books share an author, but only one is on your current reading list. That pair gives you a quick way to check whether your search and status filter work together.',
  lesson:`
<h2>Open a new project folder</h2>
<p>This exercise assumes you have Claude Code installed. See the <a href="https://code.claude.com/docs/en/quickstart">official quickstart</a> if this is your first session. In a macOS or Linux terminal, start Claude Code in an empty folder.</p>
<pre>mkdir murr-books
cd murr-books
claude</pre>
<h2>Give Claude Code a small set of test records</h2>
<pre>Create a single index.html file with no external libraries. It should open directly in the browser.

Show the title, author and reading status of these books.
1. Wind Map — Anna Grove — Reading
2. Northern Garden — Anna Grove — To read
3. The Long Way — Ilya Reed — Reading

Search for any part of a title or author name, ignoring case. Apply the reading status filter together with the search. Show a “Showing X of 3” counter and a reset button.</pre>
<p>Review the proposed changes. Once the file is in your folder, open it in a browser. All three books should appear.</p>
<h2>Try the filters in both orders</h2>
<ol><li>Select “Reading”. You should see Wind Map and The Long Way.</li><li>Type “gro”. Only Wind Map should remain.</li><li>Clear the search. The two books marked “Reading” should reappear.</li></ol>
<details><summary>Why is Northern Garden still visible?</summary><p>The author matches, but the book has a different status. Tell Claude Code which filters you applied and what appeared. Ask it to check both conditions before updating the counter.</p></details>
<p>Reset the page. Enter “GRO” first, then select “Reading”. You should get the same single book.</p>
<h2>Compare your page with the example</h2>
<p>Reset the controls before each test. Check both the book titles and the count. Two different results can have the same number of books.</p>
<section class="estimate bookshelf" id="bookshelf" aria-labelledby="book-title" hidden>
<h3 id="book-title">Bookshelf</h3>
<div class="seats">
<label>Title or author<input id="book-query" type="search" placeholder="Try gro" autocomplete="off"></label>
<label>Status<select id="book-status"><option value="">All books</option><option>Reading</option><option>To read</option></select></label>
</div>
<div class="book-tools"><output id="book-count" for="book-query book-status" aria-live="polite"></output><button type="button" id="book-clear">Reset</button></div>
<ul id="book-list">
<li><strong>Wind Map</strong> · <span>Anna Grove</span> <small>Reading</small></li>
<li><strong>Northern Garden</strong> · <span>Anna Grove</span> <small>To read</small></li>
<li><strong>The Long Way</strong> · <span>Ilya Reed</span> <small>Reading</small></li>
</ul>
<p id="book-empty" hidden>No matches. Try a different title or status.</p>
</section>
<script defer src="/books-demo.js"></script>
<figure><figcaption>Six bookshelf checks</figcaption>
<table class="book-tests"><thead><tr><th scope="col">Search</th><th scope="col">Status</th><th scope="col">Expected books</th></tr></thead>
<tbody>
<tr><td>Empty</td><td>All books</td><td>All three books</td></tr>
<tr><td>Empty</td><td>Reading</td><td>Wind Map and The Long Way</td></tr>
<tr><td>gro</td><td>All books</td><td>Wind Map and Northern Garden</td></tr>
<tr><td>GRO</td><td>Reading</td><td>Wind Map</td></tr>
<tr><td>garden</td><td>To read</td><td>Northern Garden</td></tr>
<tr><td>sea</td><td>All books</td><td>No books</td></tr>
</tbody></table></figure>
<p>After the last check, choose “Reset”. The search field should be empty, “All books” should be selected, and the counter should show all three books.</p>`
 },
 support:{
  label:'Sign-in help',
  title:'Claude sign-in email missing or the link sends you back?',
  description:'Check where you requested the Claude sign-in link, where you opened it and what to include in a support request if the form reappears.',
  lead:'You requested a sign-in link on your laptop. You opened the email on your phone. Before requesting another link, check the original browser window.',
  lesson:`
<h2>If the email never arrived</h2>
<p>Check your spam folder and search for messages from <strong>@mail.anthropic.com</strong>. If you use work email, ask your administrator to check quarantine. Wait a few minutes before requesting a fresh link.</p>
<p>Check the <a href="https://status.claude.com/">Claude service status</a>. If a sign-in incident is in progress, wait for the service to recover.</p>
<h2>If you opened the email on a different device</h2>
<p>Claude may show a code. Enter it only in the original Claude sign-in window on the device where you started. See <a href="https://support.claude.com/en/articles/13189465">Claude’s sign-in guide</a>.</p>
<p>If the form reappears on the same device, note the time, browser version and any error. Mention it if there was no error message.</p>
<h2>What to tell support</h2>
<p>Fill in the brackets and keep only the steps you took.</p>
<blockquote>Hi! On [date and time, including time zone] I requested a Claude sign-in link using [browser and version] on [device]. I opened the email on [device]. After clicking the link, I returned to the sign-in screen. [Exact error message, or “No error appeared.”] How can I complete sign-in?</blockquote>
<p>Use <a href="https://support.claude.com/en/articles/9015913-how-to-get-support">Claude’s official support instructions</a>. If you already have a support thread, add details there so the team can see the full sequence.</p>
<p>Keep the original email private. Remove sign-in links, codes, payment details and personal information from screenshots. Murr has no access to your Claude account.</p>`
 },
 plans:{
  label:'Personal plans',
  title:'Claude Free, Pro, Max and Ultra compared',
  description:'Compare Claude plans using a worked annual budget and a way to tell whether a session limit or a weekly limit interrupts your work.',
  lead:'When did you last have to stop working in Claude? The time you had to wait can tell you which limit matters for your next project.',
  lesson:`
<figure><figcaption>Individual plan comparison · USD before tax · 25 December 2026</figcaption>
<table><thead><tr><th>Plan</th><th>Monthly</th><th>Weekly usage</th></tr></thead>
<tbody><tr><td>Free</td><td>$0</td><td>Limited</td></tr>
<tr><td>Pro</td><td>$20</td><td>Baseline</td></tr>
<tr><td>Max</td><td>$100</td><td>5 × Pro</td></tr>
<tr><td>Ultra</td><td>$200</td><td>10 × Pro</td></tr></tbody></table></figure>
<p class="source">See <a href="https://claude.com/pricing">Anthropic’s pricing page</a> for current prices and limits. Check the figure shown in your own account before paying.</p>
<h2>Try a real task on Free</h2>
<p>Start with a short task such as <a href="/en/guides/claude-csv-duplicates">finding duplicate sales in a spreadsheet</a>. See whether you can complete your usual follow-up questions within the available allowance.</p>
<h2>Compare a year of Pro with monthly payments</h2>
<p>At $20 per month, twelve payments add up to $240. At $200 upfront for a year, the difference is $40. Ten monthly payments also cost $200, so the number of months you expect to use the plan matters.</p>
<h2>Identify the limit you reach</h2>
<p>Record the time your work stops and the reset time shown in your account. If access returns in a few hours, look at the session limit. If the reset is next week, compare the weekly allowances.</p>
<details><summary>How many messages can I send?</summary><p>Usage depends on the model, conversation length and size of your files. A series of short questions and a detailed document review can use different amounts.</p></details>
<details><summary>What if I also work in Claude Code?</summary><p>Include your Claude Code sessions when estimating how much of a shared plan allowance you need.</p></details>`
 },
 team:{
  label:'For teams',
  title:'Claude Team pricing and seat calculator',
  description:'Compare Standard and Premium seats in Claude Team. Calculate the cost of a mixed team of 2 to 150 people with monthly or annual billing.',
  lead:'Four Standard seats and one Premium seat cost $225 per month in this example. Change the mix to see its impact on a full year of spending.',
  lesson:`
<figure><figcaption>Monthly cost per seat · USD before tax</figcaption>
<table><thead><tr><th>Seat</th><th>Monthly billing</th><th>Annual billing</th></tr></thead>
<tbody><tr><td>Standard</td><td>$25</td><td>$20</td></tr>
<tr><td>Premium</td><td>$125</td><td>$100</td></tr></tbody></table></figure>
<p class="source">Pricing example dated 25 December 2026. Confirm current rates and team size limits on <a href="https://claude.com/pricing">Anthropic’s Team pricing page</a>.</p>
<h2>Check the total for five people</h2>
<p>With monthly billing, 4 × $25 + $125 = $225 per month, or $2,700 over twelve months. Paying annually for the same seats costs (4 × $20 + $100) × 12 = $2,160. The difference is $540.</p>
<section class="estimate" id="estimate" hidden aria-labelledby="est-title">
<h3 id="est-title">Enter your seat counts</h3>
<div class="seats"><label>Standard<input id="standard" type="number" min="0" max="150" step="1" value="4" inputmode="numeric"></label>
<label>Premium<input id="premium" type="number" min="0" max="150" step="1" value="1" inputmode="numeric"></label></div>
<output id="totals" for="standard premium" aria-live="polite"></output>
</section>
<h2>Who needs a Premium seat?</h2>
<p>A Premium seat adds $125 − $25 = $100 to the monthly bill when replacing a Standard seat. Check who regularly runs out of usage before changing the mix.</p>
<details><summary>What if only one person needs access?</summary><p>This calculator models teams of 2 to 150 people. For one person, compare <a href="/en/guides/claude-plans">individual Claude plans</a>.</p></details>
<details><summary>Why does the annual total look so much higher?</summary><p>The right column shows the monthly equivalent per seat. Multiply that figure by the number of seats and by twelve for an annual budget.</p></details>`
 },
 identity:{
  label:'Account security',
  title:'How to verify your own identity in Claude',
  description:'What to prepare for a Claude identity check, where to start in your account and what to tell official support if the process stops.',
  lead:'If you see a verification request, begin inside your own Claude account. Anthropic uses Persona for the check. Keep your ID and selfie within that official process.',
  lesson:`
<h2>What to have ready</h2>
<ul><li>Your own original, valid photo ID. The types of document accepted depend on the issuing country.</li><li>A phone with a camera if you are asked for a selfie.</li></ul>
<p>Use only your own information. Keep control of your account throughout the process. Do not send your documents to a seller or pay someone to verify on your behalf.</p>
<h2>Where to start</h2>
<ol><li>Sign in to your account at <a href="https://claude.ai/">claude.ai</a> and use the verification prompt if shown.</li><li>Follow the instructions for your original document and issuing country.</li><li>If a photo is required, include all four edges and check the text for glare.</li></ol>
<h2>What if the check stops?</h2>
<p>Record the step where it stopped. If the image was unreadable, check the lighting and expiry date. Only retry through the official interface if it offers that option.</p>
<details><summary>Can I use a scanned copy?</summary><p>Anthropic says scans, screenshots, photocopies and photos of another photo are not accepted for this process.</p></details>
<details><summary>Do I need to send anything to Murr?</summary><p>No. Murr has no role in the identity check. Keep your documents, face photos, sign-in links and codes private.</p></details>
<h2>Report an error to Claude support</h2>
<blockquote>Hi, my verification stopped at [step]. The message says [error without personal details]. This happened on [date, time and time zone] in [browser or app]. How can I continue?</blockquote>
<p>Review <a href="https://support.claude.com/en/articles/14328960-identity-verification-on-claude">Anthropic’s identity verification requirements</a>. Contact <a href="https://support.claude.com/en/articles/9015913-how-to-get-support">official Claude support</a> if you need help.</p>`
 }
};
export const englishMaterials={
 tables:{
  heading:'Check sales and refunds with Claude',kind:'Workbook',
  description:'A Russian-language PDF with a fictional bookshop export and three exercises on duplicate rows, arithmetic and net sales after refunds.',
  sections:['Copy the practice sales data into your own Claude conversation.','Find extra rows and check the arithmetic by hand.','Compare your end-of-day figure with the answer key.'],
  sample:'Try the three-row exercise in English first.',
  need:'You need your own access to Claude. The exercise uses fictional data.'
 },
 code:{
  heading:'Build a bookshelf with Claude Code',kind:'Workbook',
  description:'A Russian-language PDF for your first Claude Code project. Four prompts and six checks cover search, status filters and the result counter.',
  sections:['Describe a personal bookshelf and prepare a reading list.','Add title and author search with a reading status filter.','Check that changing one control preserves the other.'],
  sample:'Try the free three-book example in English first.',
  need:'You need a terminal and your own access to Claude Code.'
 },
 support:{
  heading:'Write to Claude support in Russian and English',kind:'Reference guide',
  description:'A Russian-language PDF with bilingual sample messages for sign-in issues, identity checks and locating a paid subscription.',
  sections:['Identify the step where the problem occurred.','Choose a sample and replace the placeholders.','Remove private details, links and codes before sending.'],
  sample:'See an English message about a repeating sign-in screen.',
  need:'You contact Claude support yourself. The guide cannot grant account access or guarantee an outcome.'
 }
};
