import {createUsdtFlow,usdtCSS} from './usdt-checkout.mjs';
import {paymentCompare,comparisonCSS} from './comparison.mjs';
import {claudeCSS} from './claude-pages.mjs';
import {storeHeader,storeDialogs,menuLinks} from './store-shell.mjs';
import {seoLinks,railStyle} from './seo-nav.mjs';
import {quoteCalculatorHTML,quoteCalculatorJS,quoteCalculatorCSS} from './quote-calculator.mjs';
import {offers,offerSections,combineOffers,protection,quoteOnly,productArt,artCSS,tierTable} from './offers.mjs';
import {storeCSS,firstCards,activePlans} from './store-pages.mjs';
import {studyStrip,studyCSS,studyLinks} from './guides.mjs';
import {HEARD,entrySignal} from './visits.mjs';
import {visitFunnel} from './visit-funnel.mjs';
import {legalPages} from './legal.mjs';
import {replayFiles} from './replay.mjs';
import {productList,sectionList,fileList,productOf} from './catalog.mjs';

// Serve only through server.mjs which authenticates sessions and constructs both identity headers.
function murrPrincipal(request) {
  const uid = request.headers.get("oai-authenticated-user-id")?.trim();
  const email = request.headers.get("oai-authenticated-user-email")?.trim();
  if (!uid || uid.length > 512 || /[\s,]/.test(uid) || !email || email.length > 254 ||
      !/^[^\s,;<>@]+@[^\s,;<>@]+$/.test(email)) return null;
  return { uid, email };
}

function isOwner(request, env) {
  const principal = murrPrincipal(request);
  const configured = env?.MURR_OWNER_EMAIL;
  return !!principal && typeof configured === "string" && !!configured.trim() &&
    principal.email.toLowerCase() === configured.trim().toLowerCase();
}

async function cabinet(request, env) {
  const { pathname, origin } = new URL(request.url);
  const h = request.headers;
  const reply = (data, status = 200, extra = {}) => Response.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
      ...extra
    }
  });
  const fail = (status, error, extra) => reply({ error }, status, extra);
  const allowed = {
    "/api/me": "GET",
    "/api/favorites": "PUT",
    "/api/orders": "POST",
    "/api/cancel": "POST",
    "/api/admin": "GET",
    "/api/admin/plan": "POST",
    "/api/admin/order": "POST",
    "/api/admin/delete": "POST"
  }[pathname];
  if (!allowed) return fail(404, "Страница не найдена.");
  if (request.method !== allowed) return fail(405, "Метод не поддерживается.", { Allow: allowed });
  const principal = murrPrincipal(request);
  if (!principal) return fail(401, "Войдите в аккаунт, чтобы открыть личный кабинет.");
  const { uid, email } = principal;
  // server.mjs passes the account login and the visitor's regional currency. Neither comes from the browser.
  const login = (request.headers.get("x-murr-login") || "").trim();
  const fx = typeof env?.FX === "function" ? env.FX() : { rates: { USD: 1 }, updated: null };
  const regional = request.headers.get("x-murr-currency");
  const auto = regional && Object.hasOwn(fx.rates, regional) ? regional : "USD";
  // Prices are kept in USDT cents. A buyer sees whole rubles, euro cents, or dollars one to one.
  const convert = (cents, currency) => currency === "RUB" ? Math.round(cents * fx.rates.RUB / 100) * 100
    : currency === "EUR" ? Math.round(cents * fx.rates.EUR) : cents;
  const admin = isOwner(request, env);
  const manage = pathname.startsWith("/api/admin");
  if (manage && !admin) return fail(403, "У вас нет доступа к управлению магазином.");
  const write = allowed !== "GET";
  const source = h.get("Origin");
  const site = h.get("Sec-Fetch-Site");
  if (((write || source !== null) && source !== origin) ||
      (site !== null && site !== "same-origin" && !(site === "none" && !write))) {
    return fail(403, "Выполните запрос со страницы магазина.");
  }
  if (!env?.DB) return fail(503, "Не удалось открыть кабинет. Обновите страницу.");

  let body;
  if (write) {
    if (h.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      return fail(415, "Отправьте данные в формате JSON.");
    }
    const maxBytes = 16384;
    if (Number(h.get("Content-Length")) > maxBytes) return fail(413, "Слишком большой запрос.");
    if (!request.body) return fail(400, "Нет данных для сохранения.");
    const reader = request.body.getReader();
    try {
      const buf = new Uint8Array(maxBytes);
      let offset = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (offset + value.byteLength > maxBytes) {
          await reader.cancel();
          return fail(413, "Слишком большой запрос.");
        }
        buf.set(value, offset);
        offset += value.byteLength;
      }
      body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buf.subarray(0, offset)));
    } catch {
      return fail(400, "Не удалось прочитать данные запроса.");
    } finally {
      reader.releaseLock();
    }
  }

  const exact = (obj, fields) => !!obj && typeof obj === "object" && !Array.isArray(obj) &&
    Object.keys(obj).length === fields.length && fields.every(key => Object.hasOwn(obj, key));
  const uuid = value => typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
  const money = n => Number.isFinite(n) && n > 0 && n === Number(n.toFixed(2)) && Number.isSafeInteger(Math.round(n * 100));
  const iso = s => typeof s === "string" && s.length === 24 && Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString() === s;
  // Plain notices only. No markup, addresses, tokens, file names or credentials.
  const plain = (s, limit) => {
    if (typeof s !== "string" || s.length > limit) return false;
    const t = s.normalize("NFKC");
    return !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>@]/u.test(t) &&
      !/(?:https?:|www\.|\S+\.(?:ru|by|com|net|org|io|me|ai|app)\b|(?:пароль|логин|токен|password|token|username|login)\s*[:=]|[a-zA-Z0-9_-]{35,})/iu.test(t);
  };
  const db = env.DB;
  const sql = (q, ...args) => args.length ? db.prepare(q).bind(...args) : db.prepare(q);
  const products = () => sql(productList);
  // A buyer with an account has a balance in USDT cents: the sum of the ledger. Orders are paid from it.
  const buyerId = uid.startsWith("user-") ? uid.slice(5) : "";
  const balanceOf = "(SELECT CAST(COALESCE(SUM(amount_cents),0) AS BIGINT) FROM murr_ledger WHERE user_id=?)";
  // Money goes back to the balance once, when a paid order ends up cancelled.
  const refund = id => sql(
    "INSERT INTO murr_ledger (user_id,amount_cents,kind,order_id,note,created) " +
    "SELECT substr(user_id,6),paid_cents,'refund',id,'',? FROM cabinet_orders WHERE id=? AND paid_cents>0 AND status='cancelled' " +
    "ON CONFLICT DO NOTHING", new Date().toISOString(), id);
  // The same statements run on SQLite and on PostgreSQL. Only the JSON, clock and row order fragments differ.
  const pg = db.dialect === "postgres";
  // Version 0000 held no customer e-mail and no cancellation timestamp.
  // Read legacy entries without a backfill. Preserve the unknown time as null.
  const current = "(CASE WHEN status='cancelled' THEN 'cancelled' ELSE progress END)";
  const version = "COALESCE(NULLIF(updated,''),created)";
  const timeline = pg
    ? "(CASE WHEN history!='[]' THEN history WHEN status='cancelled' THEN " +
      "jsonb_build_array(jsonb_build_object('status','new','at',created),jsonb_build_object('status','cancelled','at',NULL))::text " +
      "ELSE jsonb_build_array(jsonb_build_object('status','new','at',created))::text END)"
    : "(CASE WHEN history!='[]' THEN history WHEN status='cancelled' THEN " +
      "json_array(json_object('status','new','at',created),json_object('status','cancelled','at',NULL)) " +
      "ELSE json_array(json_object('status','new','at',created)) END)";
  // Append one history entry. Both arguments are SQL expressions or placeholders.
  const append = (status, at) => pg
    ? "(" + timeline + "::jsonb || jsonb_build_array(jsonb_build_object('status',CAST(" + status + " AS text),'at',CAST(" + at + " AS text))))::text"
    : "json_insert(" + timeline + ",'$[#]',json_object('status'," + status + ",'at'," + at + "))";
  const newest = "ORDER BY created DESC," + (pg ? "seq" : "rowid") + " DESC";
  const statements = [];
  let requested = null;
  let cancelling = null;
  let editing = null;
  let before = null;
  let removing = -1;
  let charge = 0;
  const latest = "Обновите страницу. Заявка уже изменилась.";
  const openLimit = 10;
  const priceChanged = "Цена или доступность товара изменилась. Обновите корзину.";
  try {
    // Requests that name products are checked against the catalog as it is now.
    const base = new Map();
    const attached = new Map();
    if (["/api/favorites","/api/orders","/api/admin/plan"].includes(pathname)) {
      const [listed, files] = await db.batch([products(), sql(fileList)]);
      for (const row of listed.results) if(!env.publicStore||!quoteOnly(row))base.set(row.id, { ...productOf(row), gift: row.gift, updated: row.updated });
      for (const row of files.results) attached.set(row.product, [...(attached.get(row.product) || []), { id: row.id, name: row.name, size: Number(row.size) }]);
    }
    if (pathname === "/api/favorites") {
      if (!exact(body, ["favorites"]) || !Array.isArray(body.favorites) || body.favorites.length > 200) {
        return fail(400, "Проверьте список избранного.");
      }
      statements.push(sql(
        "INSERT INTO cabinet_favorites (user_id, favorites) VALUES (?, ?) " +
        "ON CONFLICT(user_id) DO UPDATE SET favorites = excluded.favorites",
        uid, JSON.stringify([...new Set(body.favorites)].filter(id => base.has(id)||offers.some(p=>p.id===id)))));
    }

    if (pathname === "/api/admin/plan") {
      if (!exact(body, ["id","price","available"]) || !base.has(body.id) || !money(body.price) ||
          body.price > 99999.99 || typeof body.available !== "boolean") {
        return fail(400, "Проверьте товар, доступность и цену от 0,01 до 99 999,99 USDT.");
      }
      statements.push(sql("UPDATE murr_products SET price_cents=?, available=?, updated=? WHERE id=?",
        Math.round(body.price * 100), Number(body.available), new Date().toISOString(), body.id));
    }

    if (pathname === "/api/orders") {
      const given = body && typeof body === "object" && !Array.isArray(body) ? Object.keys(body) : null;
      const priced = !!given && (given.includes("currency") || given.includes("shown"));
      const shaped = !!given && ["requestId","items","method","total"].every(key => given.includes(key)) &&
        given.every(key => ["requestId","items","method","total","currency","shown","renews"].includes(key)) &&
        (!priced || (given.includes("currency") && given.includes("shown")));
      if (!shaped || !uuid(body.requestId) || !["sbp","card"].includes(body.method) || !money(body.total) ||
          (body.renews !== undefined && !uuid(body.renews))) {
        return fail(400, "Проверьте номер запроса, сумму и способ оплаты.");
      }
      if (!admin && !buyerId) return fail(403, "Чтобы оформить заказ, войдите в аккаунт или создайте его в профиле.");
      if (priced && (typeof body.currency !== "string" || !Object.hasOwn(fx.rates, body.currency) || !money(body.shown))) {
        return fail(409, "Курс валюты изменился. Обновите страницу.");
      }
      if (!Array.isArray(body.items) || !body.items.length || body.items.length > 30) {
        return fail(400, "Проверьте состав корзины.");
      }
      const seen = new Set();
      for (const row of body.items) {
        if (!exact(row, ["id","qty"]) || !base.has(row.id) || seen.has(row.id)) {
          return fail(400, "В заказе есть неизвестный или повторяющийся товар. Обновите корзину.");
        }
        const { id, qty } = row;
        seen.add(id);
        const plan = base.get(id);
        if (!Number.isSafeInteger(qty) || qty < plan.min || qty > plan.max) {
          return fail(400, "Проверьте количество в заказе: " + plan.name + ", от " + plan.min + " до " + plan.max + ".");
        }
      }
      requested = body.requestId.toLowerCase();
      const currency = priced ? body.currency : "USD";
      // Files are handed over at once and everything else waits for the shop, so one cart may become two orders.
      const manual = { auto: false, items: [], cents: 0, shown: 0 };
      const instant = { auto: true, items: [], cents: 0, shown: 0 };
      const guards = [];
      const params = [];
      for (const { id, qty } of body.items) {
        const plan = base.get(id);
        const unit = Math.round(plan.price * 100);
        const part = plan.auto ? instant : manual;
        part.cents += unit * qty;
        part.shown += convert(unit, currency) * qty;
        // The order keeps its own list of files and its own text, so a later edit of the product does not change what was bought.
        part.items.push({ id, qty, name: plan.name, price: plan.price, shown: convert(unit, currency) / 100,
          ...(plan.auto ? { auto: true, files: attached.get(id) || [], gift: plan.gift } : {}) });
        // Recheck each live price, switch and quantity in the INSERT itself. A product may
        // change between reading the catalog and writing the complete snapshot.
        guards.push("EXISTS (SELECT 1 FROM murr_products WHERE id=? AND available=1 AND price_cents=? AND min_qty<=? AND max_qty>=? AND delivery=?" + (plan.auto ? " AND updated=?" : "") + ")");
        params.push(id, unit, qty, qty, plan.auto ? "auto" : "manual", ...(plan.auto ? [plan.updated] : []));
      }
      const parts = [manual, instant].filter(part => part.items.length);
      const cents = manual.cents + instant.cents;
      const shown = manual.shown + instant.shown;
      // The buyer confirms the amount they saw. A changed rate asks them to look again.
      if (priced && Math.round(body.shown * 100) !== shown) return fail(409, "Курс валюты изменился. Обновите страницу.");
      const at = new Date().toISOString();
      const renews = typeof body.renews === "string" ? body.renews.toLowerCase() : "";
      // The owner's trial orders from the admin page are not charged. A buyer's order is paid in full at once.
      charge = admin ? 0 : cents;
      const columns = "INSERT INTO cabinet_orders (id,user_id,request_id,items,total_cents,created,method,customer,updated,history,currency,shown_cents,paid_cents,renews,progress,message) " +
        "SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ";
      const entry = part => [part.id, uid, part.request, JSON.stringify(part.items), part.cents, at, body.method,
        admin ? 'Администратор' : login || 'Гость ' + uid.slice(-6), at,
        JSON.stringify([{ status: "new", at }, ...(part.auto ? [{ status: "issued", at }] : [])]), currency, part.shown, admin ? 0 : part.cents,
        part.auto ? "" : renews, part.auto ? "issued" : "new", part.auto ? "Файлы и материалы лежат в этом заказе." : ""];
      parts.forEach((part, index) => { part.id = crypto.randomUUID(); part.request = requested + (index ? "+" : ""); });
      statements.push(sql(
        columns + "?=? AND " + guards.join(" AND ") +
        // A buyer may hold ten orders that are not yet issued or cancelled.
        " AND (SELECT COUNT(*) FROM cabinet_orders held WHERE held.user_id=? AND " +
        "(CASE WHEN held.status='cancelled' THEN 'cancelled' ELSE held.progress END) IN ('new','working'))<?" +
        // The balance must cover the order.
        " AND " + balanceOf + ">=?" +
        // A renewal points at the buyer's own earlier order.
        " AND (?='' OR EXISTS (SELECT 1 FROM cabinet_orders prior WHERE prior.id=? AND prior.user_id=?))" +
        " ON CONFLICT(user_id,request_id) DO NOTHING",
        ...entry(parts[0]), cents, Math.round(body.total * 100), ...params,
        uid, admin || !manual.items.length ? 1000000 : openLimit, buyerId, charge, renews, renews, uid));
      // The checks above cover the whole cart. The second order is stored only together with the first.
      if (parts[1]) statements.push(sql(columns + "EXISTS (SELECT 1 FROM cabinet_orders WHERE id=?) ON CONFLICT(user_id,request_id) DO NOTHING",
        ...entry(parts[1]), parts[0].id));
      for (const part of parts) {
        // The charge is written only if its order was stored, and only once.
        if (charge) statements.push(sql(
          "INSERT INTO murr_ledger (user_id,amount_cents,kind,order_id,note,created) " +
          "SELECT ?,?,'order',?,?,? WHERE EXISTS (SELECT 1 FROM cabinet_orders WHERE id=?) ON CONFLICT DO NOTHING",
          buyerId, -part.cents, part.id, renews && !part.auto ? "Продление" : "", at, part.id));
        const files = part.items.flatMap(item => item.files || []).map(file => file.id);
        if (files.length) statements.push(sql(
          "INSERT INTO murr_grants (order_id,file_id) SELECT o.id,f.id FROM cabinet_orders o CROSS JOIN murr_files f WHERE o.id=? AND f.id IN (" +
          files.map(() => "?").join(",") + ")", part.id, ...files));
      }
    }

    if (pathname === "/api/admin/order") {
      if (!exact(body, ["id","status","note","message","updated"]) || !uuid(body.id) || !iso(body.updated) ||
          !["new","working","issued","cancelled"].includes(body.status)) {
        return fail(400, "Проверьте номер заявки, статус и время изменения.");
      }
      if (!plain(body.note, 1000) || !plain(body.message, 500)) {
        return fail(400, "Введите обычный текст без ссылок, файлов или данных для входа. До 500 знаков в сообщении и 1000 в заметке.");
      }
      if (body.status === "issued" && !body.message.trim()) {
        return fail(400, "Добавьте сообщение о выдаче заказа.");
      }
      editing = body.id.toLowerCase();
      const [earlier] = await db.batch([sql("SELECT user_id,message FROM cabinet_orders WHERE id=?", editing)]);
      before = earlier.results[0];
      const next = new Date(Math.max(Date.now(), Date.parse(body.updated) + 1)).toISOString();
      const status = body.status;
      statements.push(sql(
        "UPDATE cabinet_orders SET progress=?, status=?, note=?, message=?, updated=?, " +
        "history=CASE WHEN " + current + "=? THEN " + timeline + " ELSE " + append("?", "?") + " END " +
        "WHERE id=? AND " + version + "=? AND (" + current + " IN ('new','working') OR " + current + "=?)",
        status, status === "cancelled" ? "cancelled" : "demo", body.note.trim(), body.message.trim(),
        next, status, status, next, editing, body.updated, status));
      if (status === "cancelled") statements.push(refund(editing));
    }

    if (pathname === "/api/admin/delete") {
      // Removal is permanent: the orders leave the admin list and the buyers' cabinets. Up to 200 per request.
      if (!exact(body, ["ids"]) || !Array.isArray(body.ids) || !body.ids.length || body.ids.length > 200 ||
          body.ids.some(id => !uuid(id))) {
        return fail(400, "Проверьте список заявок для удаления.");
      }
      const ids = [...new Set(body.ids.map(id => id.toLowerCase()))];
      const marks = ids.map(() => "?").join(",");
      // A paid order that was never issued gives its money back before it disappears.
      statements.push(sql(
        "INSERT INTO murr_ledger (user_id,amount_cents,kind,order_id,note,created) " +
        "SELECT substr(user_id,6),paid_cents,'refund',id,'Заявка удалена',? FROM cabinet_orders WHERE id IN (" + marks + ") AND paid_cents>0 AND " +
        current + " IN ('new','working') ON CONFLICT DO NOTHING", new Date().toISOString(), ...ids));
      removing = statements.length;
      statements.push(sql("DELETE FROM cabinet_orders WHERE id IN (" + marks + ")", ...ids),
        sql("DELETE FROM murr_grants WHERE order_id IN (" + marks + ")", ...ids));
    }

    if (pathname === "/api/cancel") {
      if (!exact(body, ["id"]) || !uuid(body.id)) return fail(400, "Неверный номер заказа.");
      cancelling = body.id.toLowerCase();
      const tick = pg
        ? "to_char(GREATEST(date_trunc('milliseconds',now()),CAST(" + version + " AS timestamptz)+interval '1 millisecond') " +
          "AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"')"
        : "max(strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ'," + version + ",'+0.001 seconds' ))";
      statements.push(sql(
        "UPDATE cabinet_orders SET progress='cancelled', status='cancelled', updated=" + tick + ", " +
        "history=" + append("'cancelled'", tick) + " " +
        "WHERE user_id=? AND id=? AND " + current + " IN ('new','working')",
        uid, cancelling));
      statements.push(refund(cancelling));
    }

    // One transaction for the write and the resulting view. Do not select
    // private notes or other buyers' details in the customer query.
    const fields = "id,items,total_cents,created,method," + current + " AS progress,message," + version +
      " AS updated,currency,shown_cents,paid_cents,renews," + timeline + " AS history";
    const extra = { files: -1, account: -1, inbox: -1, unread: -1, saved: -1, balance: -1, ledger: -1 };
    if (!manage) {
      if (uid.startsWith("user-")) {
        extra.account = statements.length;
        statements.push(sql("SELECT login,name,contact,telegram,source,campaign,heard FROM murr_users WHERE id=?", uid.slice(5)));
      }
      if (buyerId) {
        extra.inbox = statements.length;
        statements.push(sql("SELECT COUNT(*) AS n FROM murr_messages WHERE thread=? AND author='staff' AND seen=0", "direct-" + buyerId));
        extra.balance = statements.length;
        statements.push(sql("SELECT " + balanceOf + " AS cents", buyerId));
        extra.ledger = statements.length;
        statements.push(sql("SELECT amount_cents,kind,order_id,note,created FROM murr_ledger WHERE user_id=? ORDER BY seq DESC LIMIT 30", buyerId));
      }
      extra.unread = statements.length;
      statements.push(sql("SELECT COUNT(*) AS n FROM murr_messages WHERE thread=? AND author='staff' AND seen=0", uid));
      extra.saved = statements.length;
      statements.push(sql("SELECT favorites FROM cabinet_favorites WHERE user_id=?", uid));
    }
    if (manage) {
      extra.files = statements.length;
      statements.push(sql(fileList));
    }
    statements.push(sql(sectionList), products(), manage
      ? sql("SELECT " + fields + ",customer,note,(SELECT contact FROM murr_users WHERE 'user-'||murr_users.id=cabinet_orders.user_id) AS contact," +
            "(SELECT source FROM murr_users WHERE 'user-'||murr_users.id=cabinet_orders.user_id) AS source,(SELECT campaign FROM murr_users WHERE 'user-'||murr_users.id=cabinet_orders.user_id) AS campaign,(SELECT heard FROM murr_users WHERE 'user-'||murr_users.id=cabinet_orders.user_id) AS heard " +
            "FROM cabinet_orders " + newest + " LIMIT 1000")
      : sql("SELECT " + fields + ",request_id FROM cabinet_orders WHERE user_id=? " + newest + " LIMIT 200", uid));
    const batch = await db.batch(statements);
    const rows = batch.at(-1).results;
    if (editing && batch[0].meta.changes !== 1) {
      const found = rows.find(r => r.id === editing);
      if (!found) return fail(404, "Заявка не найдена.");
      return fail(409, found.updated === body.updated ? "Нельзя изменить статус закрытой заявки." : latest);
    }
    if (editing && before?.user_id.startsWith("user-") && typeof env.onChange === "function") {
      const now = rows.find(row => row.id === editing);
      const moved = !!now && JSON.parse(now.history).at(-1).at === now.updated;
      const message = now && now.message !== before.message ? now.message : "";
      if (moved || message) try {
        env.onChange({ id: editing, user: before.user_id.slice(5), status: now.progress, moved, message, paid: Number(now.paid_cents || 0) > 0 });
      } catch {}
    }
    if (cancelling) {
      const found = rows.find(row => row.id === cancelling);
      if (!found) return fail(404, "Заказ не найден.");
      if (found.progress !== "cancelled") return fail(409, "Выданный заказ нельзя отменить.");
    }
    if (requested) {
      const stored = rows.filter(row => row.request_id === requested || row.request_id === requested + "+").reverse();
      const order = stored[0];
      if (!order) {
        const have = extra.balance < 0 ? 0 : Number(batch[extra.balance].results[0].cents);
        if (charge && have < charge) return fail(402, "На балансе не хватает средств. Пополните баланс и повторите заказ.");
        const waiting = rows.filter(row => row.progress === "new" || row.progress === "working").length;
        if (!admin && waiting >= openLimit) {
          return fail(429, "У вас уже " + openLimit + " открытых заявок. Дождитесь выдачи или отмените лишние.");
        }
        return fail(409, priceChanged);
      }
      const previous = stored.flatMap(row => JSON.parse(row.items));
      const qty = new Map(body.items.map(row => [row.id, row.qty]));
      if (order.method !== body.method || previous.length !== qty.size ||
          previous.some(row => qty.get(row.id) !== row.qty) || stored.reduce((sum, row) => sum + Number(row.total_cents), 0) !== Math.round(body.total * 100)) {
        return fail(409, "С этим номером уже оформлен другой заказ. Обновите корзину.");
      }
      // A newly stored order is announced to the shop's team. A repeated request is not.
      if (batch[0].meta.changes === 1 && typeof env.onOrder === "function") {
        const from = extra.account < 0 ? null : batch[extra.account].results[0];
        for (const row of stored) try {
          const items = JSON.parse(row.items);
          env.onOrder({ id: row.id, user: buyerId, auto: items[0].auto === true, customer: admin ? "Администратор" : login || "Гость " + uid.slice(-6), items,
            total: row.total_cents / 100, currency: row.currency, shown: (row.shown_cents || row.total_cents) / 100, method: row.method,
            paid: Number(row.paid_cents || 0) / 100, renews: row.renews || "",
            source: [from?.source, from?.campaign, from?.heard && from.heard !== from.source ? "со слов клиента: " + from.heard : ""].filter(Boolean).join(", ") });
        } catch {}
      }
    }
    const orders = rows.map(r => ({
      id: r.id, items: JSON.parse(r.items), total: r.total_cents / 100, created: r.created,
      method: r.method, status: r.progress, message: r.message, updated: r.updated,
      currency: r.currency, shown: (r.shown_cents || r.total_cents) / 100, history: JSON.parse(r.history),
      paid: Number(r.paid_cents || 0) / 100, renews: r.renews || "",
      ...(manage ? { customer: r.customer, note: r.note, contact: r.contact || "", source: r.source || "", campaign: r.campaign || "", heard: r.heard || "" } : {})
    }));
    // Hidden products are the owner's business. Only the admin page receives them.
    const files = manage ? batch[extra.files].results : [];
    const listed = batch.at(-2).results.map(row => manage ? { ...productOf(row), gift: row.gift,
      files: files.filter(file => file.product === row.id).map(file => ({ id: file.id, name: file.name, size: Number(file.size) })) } : productOf(row));
    const result = { email: admin ? 'Администратор' : login || 'Гость', plans: manage ? listed : listed.filter(p => p.available),
      sections: batch.at(-3).results.map(row => ({ id: row.id, name: row.name })), orders,
      fx: { currency: auto, rates: fx.rates, updated: fx.updated } };
    if(env.publicStore){
      const combined=combineOffers(listed);
      const extras=combined.filter(p=>p.inquiry);
      if(manage){result.inquiries=extras;result.plans=listed.filter(p=>!quoteOnly(p))}
      else {
        result.plans=combined.filter(p=>p.available);
        result.sections.push(...offerSections.filter(c=>result.plans.some(p=>p.section===c.id)&&!result.sections.some(t=>t.id===c.id)));
      }
    }
    if (removing >= 0) result.removed = batch[removing].meta.changes;
    if (!manage) {
      const saved = batch[extra.saved].results[0];
      const profile = extra.account < 0 ? null : batch[extra.account].results[0];
      result.account = profile ? { login: profile.login, name: profile.name, contact: profile.contact } : null;
      result.unread = Number(batch[extra.unread].results[0]?.n || 0);
      result.inbox = extra.inbox < 0 ? 0 : Number(batch[extra.inbox].results[0].n);
      result.balance = extra.balance < 0 ? 0 : Number(batch[extra.balance].results[0].cents) / 100;
      result.ledger = extra.ledger < 0 ? [] : batch[extra.ledger].results.map(row => ({
        amount: Number(row.amount_cents) / 100, kind: row.kind, order: row.order_id, note: row.note, created: row.created }));
      // How the shop can reach this buyer outside the site.
      const reach = typeof env.REACH === "function" ? env.REACH() : { key: "", bot: "" };
      result.reach = { ...reach, telegram: !!profile?.telegram };
      result.admin = admin;
      result.favorites = saved ? JSON.parse(saved.favorites).filter(id => result.plans.some(p => p.id === id)) : [];
    }
    return reply(result);
  } catch {
    return fail(503, "Не удалось обновить данные. Попробуйте ещё раз.");
  }
}


const files = {
  "/":["text/html", `<!doctype html>
<html lang="ru"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="theme-color" content="#f8f6f0"><title>Купить подписку Claude (Клод) — тарифы и оплата через СБП | Murr</title><meta name="description" content="Подписки Claude Pro, Max и ChatGPT в Murr. Можно оплатить свой аккаунт через СБП. Замена при блокировке — только при регулярных продлениях через Murr."><link rel="icon" href="/icon-192.png" type="image/png" sizes="192x192"><link rel="apple-touch-icon" href="/icon-192.png"><link rel="manifest" href="/manifest.webmanifest"><link rel="stylesheet" href="/style.css"></head>
<body>
${storeHeader('/')}
<main><section class="wrap hero">
<div class="intro">
<h1>Купить подписку<br><em>Claude</em></h1>
<p><button hidden id="quickPro" class="plainlink" data-a="quickpro" data-id="pay-claude"></button>Выберите свой аккаунт или новый. Оплата через СБП или в USDT. Цена указана в карточке.</p>
<div class="ctas"><a class="btn accent" href="#catalog"><i data-i="grid"></i>Выбрать подписку</a><button class="btn compare" data-a="compare"><i data-i="compare"></i>Сравнить</button></div></div>
<div class="scene"><svg class="etch" viewBox="0 0 640 428" aria-hidden="true" fill="none" xmlns="http://www.w3.org/2000/svg">
<defs>
<filter id="rough" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".36" numOctaves="3" seed="102" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.05" xChannelSelector="R" yChannelSelector="G"/></filter>
<pattern id="scratches" width="57" height="44" patternUnits="userSpaceOnUse"><path d="M5 9l2 -3m18 4l1 -2m2 32l3 -4m19 -13l2 -3m-38 7l3 -4m24 -8l2 -2m-5 15l4 -6M7 39l1 -1M22 18l1 -1" stroke="#fff9ee" stroke-opacity=".31" stroke-width="1"/></pattern>
<pattern id="paper" width="4" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(74)"><path d="M2 0V5" stroke="#343028" stroke-opacity=".48" stroke-width=".95"/></pattern>
<pattern id="wood" width="89" height="15" patternUnits="userSpaceOnUse" patternTransform="rotate(-5)"><path d="M4 3l70 1M-10 9l44 -1M57 9h43M19 13h8M45 14h37" stroke="#3b3426" stroke-opacity=".62" stroke-width=".85"/></pattern>
<path id="glint" fill="currentColor" d="M0 -18 Q2 -2 14 0 Q2 1 0 19 Q-3 1 -14 0 Q-3 -2 0 -18"/>
<path id="body" d="M290 173C313 140 363 123 403 147C437 167 463 201 467 252C471 287 464 303 447 312C420 324 381 323 355 321Q339 323 326 319C316 311 310 294 305 279L276 227Z"/>
<path id="face" d="M269 199C257 186 254 166 258 145L252 92Q253 85 260 88L301 111Q323 103 351 108L379 73Q385 63 388 79L398 136Q412 155 406 182C400 214 362 233 336 232Q303 228 269 199Z"/>
<path id="arm" d="M323 205Q282 205 253 187Q230 168 206 151C195 140 183 140 179 149Q172 144 166 151Q157 151 158 163Q158 180 190 204Q218 231 248 251Q289 278 319 266L337 238Z"/>
</defs>
<g stroke="#27251f" stroke-linecap="round" stroke-linejoin="round" color="#20211e">
<g class="orbit"><path d="M35 314C113 359 222 212 144 230C74 246 135 328 236 274M454 113C502 70 575 90 560 130C545 170 480 156 507 127C530 104 584 123 599 164" stroke-width="1.8" stroke-dasharray="7 7"/></g>
<g class="twinkle" fill="#222"><use href="#glint" transform="translate(78 169) rotate(-12) scale(.8)"/><use href="#glint" transform="translate(450 55) rotate(15) scale(1.05)"/><use href="#glint" transform="translate(590 266) rotate(12) scale(.5)"/><use href="#glint" transform="translate(247 48) scale(.46)"/><use href="#glint" transform="translate(122 358) scale(.68)"/></g>
<g class="twinkle t2" color="#d66440" stroke="none"><use href="#glint" transform="translate(310 64) rotate(7) scale(.7)"/><use href="#glint" transform="translate(501 199) rotate(-9) scale(.95)"/><use href="#glint" transform="translate(489 182) scale(.42)"/><use href="#glint" transform="translate(90 187) scale(.38)"/></g>
<path d="M205 383 Q115 389 183 398 Q272 416 473 391 L569 380Q604 372 489 371 L324 370Z" fill="url(#paper)" stroke="none" opacity=".58"/>
<g filter="url(#rough)" stroke-width="2.9">
<g class="books">
<path d="M233 342L484 318L536 343L537 378L296 405L224 380Q219 349 233 342" fill="#f3eddf"/>
<path d="M296 368L536 343Q523 355 535 377L299 402Z" fill="url(#wood)"/>
<path d="M223 341L463 319L538 341V346L299 371Q288 384 299 401L537 375L541 380L297 408L223 381Q207 360 223 341Z" fill="#20201d"/>
<path d="M224 344Q211 361 226 378L291 402Q282 384 293 368Z" fill="#292923" stroke-width="2"/>
<path d="M235 349Q226 362 236 381M240 351Q231 364 241 383M283 367Q274 380 283 398M278 366Q269 379 278 396" stroke="#fdf2d8" stroke-width="2"/>
<path d="M310 377l61 -7m22 -3l118 -14m-95 15l82 -7m-169 30l121 -13" stroke-width="1.2"/>
<path d="M451 346l-3 44 14 -11 14 7 3 -44" fill="#d76a46" stroke-width="2"/>
<path d="M176 319L401 296L497 320V345L263 377L176 350Q157 334 176 319Z" fill="#f9f5e9"/>
<path d="M177 320Q164 337 178 351L259 376Q249 358 261 342Z" fill="#e1d5bc"/>
<path d="M184 323Q173 337 184 351M249 341Q239 355 246 367M193 333L236 347M191 337L234 352M197 345L226 353" stroke-width="1.6"/>
<path d="M175 316L402 290L499 318L498 322L260 347Q249 356 263 373L500 342V348L261 378L175 351Q159 338 175 316Z"/>
<path d="M264 347L496 322Q487 333 496 342L264 373Z" fill="url(#wood)" stroke-width="1.3"/>
<path d="M268 355L347 348M350 352L456 340M446 334L483 330" stroke-width="1.2"/>
<path d="M202 284L429 262L523 290V324L292 354L199 326Q180 307 202 284Z" fill="#e07750"/>
<path d="M199 285L425 260L524 286L523 292L288 321L199 291ZM200 290Q184 308 199 326L291 355Q274 335 288 320Z" fill="#d76944"/>
<path d="M289 321L519 292Q508 306 522 320L290 349Q279 333 289 321Z" fill="#fff5dc"/>
<path d="M289 321L518 293L522 320L289 349Z" fill="url(#wood)" stroke-width="1"/>
<path d="M308 337L486 311M326 332L415 320M312 344L380 335" stroke-width="1.1"/>
<path d="M210 296Q199 308 209 324M217 298Q207 310 217 328M274 319Q263 332 275 345M268 316Q256 329 268 343" stroke-width="1.9"/>
<path d="M227 309L256 318M226 312L255 322M226 316L254 325M231 323L249 329" stroke-width="1.5" stroke="#fff2df"/>
<path d="M341 318L338 374L351 364L363 371L368 315Z" fill="#cc5a35" stroke-width="2"/>
<path d="M345 321l-3 43M364 320l-5 44" stroke-width="1.1"/>
</g>
<g class="tail"><path d="M419 273C526 326 577 233 555 211C530 188 536 259 505 266C481 273 451 255 425 236Z" fill="#20211f"/><path d="M466 264Q513 291 538 243M537 260Q520 284 490 286M551 217l-4 9m9 -4l-3 6m5 5l-3 6" stroke="#faf3e6" stroke-width="1.25"/></g>
<use href="#body" fill="#1e1f1d"/><use href="#body" fill="url(#scratches)" stroke="none"/>
<g class="paw"><use href="#arm" fill="#1e1f1d" stroke="none"/><use href="#arm" fill="url(#scratches)" stroke="none"/>
<path d="M161 159Q166 154 173 166M171 151Q178 149 185 157M180 190L199 206M197 200L210 211M239 237L245 241M227 218L239 225M280 255L295 257" stroke="#f6eee0" stroke-width="1.7"/></g>
<path d="M328 242Q336 253 331 283C306 281 288 285 292 305Q310 321 348 311Q368 296 359 264" fill="#1e1f1d" stroke="none"/>
<path d="M311 288Q293 296 299 307M318 291Q305 299 310 310M315 314Q354 323 358 293M319 263l-1 6M324 261l-2 12M333 249l-2 5M410 222C371 218 353 261 381 292M397 226Q372 235 373 254M395 294Q361 303 371 320M398 302Q382 307 386 321M439 200l8 13m-3 -2l6 12m-9 -5l4 9m-8 9l3 6" stroke="#faf1db" stroke-width="1.7"/>
<g class="headcat">
<use href="#face" fill="#1e1f1d"/><use href="#face" fill="url(#scratches)"/>
<path d="M260 99L264 133L285 114Z M380 87L361 110L389 122Z" fill="#d87856" stroke="none"/>
<path d="M259 104L265 128M267 102L268 122M381 93L385 115M375 99L377 112" stroke-width="1.5"/>
<g transform="rotate(-14 316 158)">
<ellipse cx="288" cy="152" rx="18.2" ry="23" fill="#fffae9" stroke="none"/>
<ellipse cx="344" cy="153" rx="21" ry="24.8" fill="#fffae9" stroke="none"/>
<g class="eyes" fill="#171817" stroke="none"><ellipse cx="283" cy="149" rx="9" ry="15.5"/><ellipse cx="338" cy="149" rx="10" ry="16.5"/><circle cx="280" cy="143" r="3" fill="#fffaf0"/><circle cx="335" cy="143" r="3.3" fill="#fffaf0"/></g>
<path d="M307 171Q314 167 322 172L314 179Z" fill="#f3936d" stroke="none"/>
<path d="M314 179Q312 190 302 185M314 179Q318 192 329 185" stroke-width="1.9" stroke="#fff4e3"/>
<path d="M287 180Q235 153 212 163M288 185L222 186M287 190Q240 195 224 206M350 181Q395 166 423 169M350 186Q407 186 426 197M348 192Q391 201 410 219" stroke-width="1.65"/>
<path d="M287 180L263 171M288 185L263 185M287 190L267 193M350 181L399 170M350 186L405 191M348 192L388 203" stroke-width="1.35" stroke="#f6f0dc"/>
</g>
<path d="M316 118l-6 10m13 -11l-5 10m11 -9l-3 6M349 202l-4 4m13 -6l-7 8M278 142l-3 6M288 134l-5 5" stroke-width="1.4" stroke="#f3ecda"/>
</g>
</g>
<g class="spark" transform="translate(146 89)"><g fill="#d86842" stroke="none" filter="url(#rough)"><path d="M-5 -11L-13 -60L-3 -64L4 -16L26 -57L36 -52L16 -9L55 -29L62 -18L17 1L64 10L63 21L15 12L45 45L33 52L6 18L4 64L-9 62L-6 18L-35 55L-46 48L-15 10L-59 26L-63 14L-18 1L-62 -14L-57 -25L-12 -7L-42 -46L-32 -54Z"/></g></g>
<path d="M114 172q-6 18 2 28M124 170l5 13M209 128l17 10M219 110l19 2" stroke-width="2.3"/>
</g></svg></div></section>
<section class="wrap catalog" id="catalog">
<div class="topline"><h2>Подписки и оплата</h2><div class="tools" data-nosnippet><button id="sbtn" class="round" data-a="search" aria-label="Поиск по каталогу"><i data-i="search"></i></button><button data-a="sort" id="sortbtn" class="round" aria-label="Сортировка" aria-expanded="false"><i data-i="sort"></i></button><div id="sortmenu" hidden></div></div></div>
<div class="filters" role="group" aria-label="Для кого нужна подписка"></div>
<div id="find" hidden><i data-i="search"></i><input id="query" type="search" aria-label="Искать по названию или функции" placeholder="Например, Claude Code или видео" autocomplete="off"><button data-a="clear" class="round" aria-label="Закрыть поиск"><i data-i="x"></i></button></div>
<div id="cards" class="grid" data-nosnippet><!--public-catalog--></div><div class="extra" data-nosnippet><button class="btn outline" data-a="more" id="more">Все тарифы</button></div>
</section>
<section class="wrap how" id="how">
<h2>Как купить Клод в Murr</h2>
<article><div><i data-i="compare"></i><h3>Сравните тарифы</h3><p>Откройте <a href="/prices">цены на подписки</a> и сравните тарифы. Для команды проверьте число мест и полную стоимость за месяц.</p></div>
<div><i data-i="user"></i><h3>Пополните баланс</h3><p>Войдите в Murr и внесите нужную сумму. В <a href="/payment">инструкции по оплате через СБП и в USDT</a> показан каждый шаг.</p></div>
<div><i data-i="bag"></i><h3>Оформите подписку</h3><p>Стоимость спишется с баланса. Статус и данные для входа появятся в кабинете. Если нужна помощь, <a href="/support">напишите нам</a>.</p></div>
</article></section>
${studyStrip}
<section class="wrap faq" id="faq"><h2>Частые вопросы</h2><div>
<details><summary>Что входит в стоимость?</summary><p>Для готовых аккаунтов Claude указана цена за месяц, для Claude Team за одно место в месяц. Цены для своего аккаунта указаны в карточке по каждому тарифу. Гайды и другие разовые товары оплачиваются один раз. Что входит, написано в карточке товара. Валюту можно сменить в шапке сайта.</p></details>
<details><summary>Как оплатить в USDT?</summary><p>Выберите тариф или перейдите к оформлению корзины. Войдите в Murr, укажите почту и ник Telegram в заявке на USDT. До перевода дождитесь подтверждения суммы, сети и адреса от оператора в чате Murr.</p></details>
<details><summary>Можно ли оплатить через СБП?</summary><p>Да, через СБП можно пополнить баланс аккаунта, а с него оплачиваются заказы. За один раз можно внести до 10 000 ₽. Если подписка стоит дороже, пополните баланс несколько раз: деньги накопятся, и стоимость спишется одной суммой.</p></details>
<details><summary>Сколько стоит оплата на своём аккаунте?</summary><p><a href="/prices#compare">Сравните разовую оплату и продления</a>. Цены по тарифам указаны в карточке. Местный налог зависит от страны выставления счёта: если он есть, сообщим сумму до оформления. Единоразовая оплата не включает замену аккаунта. При регулярной оплате продление дешевле первого платежа. Каждый платёж подтверждаете отдельно.</p></details>
<details><summary>Где посмотреть заказ?</summary><p>В кабинете, во вкладке «Заказы». Там видны статус, чек и сообщение магазина, а купленные файлы можно скачать прямо из заказа.</p></details>
<details><summary>Что делать, если аккаунт заблокировали?</summary><p>Покупка аккаунта, первый платёж или разовая оплата не дают права на замену. Мы бесплатно заменим заблокированный аккаунт, только если вы регулярно продлеваете подписку на нём через Murr. Для замены укажите в чате номер заказа из личного кабинета Murr. Замена аккаунта не восстанавливает прежние переписки.</p></details>
<details><summary>Как связаться с поддержкой?</summary><p>Откройте окно «Поддержка» в углу сайта и напишите нам, ответ придёт туда же. Можно написать и на почту <a class="plainlink" href="mailto:support@murr.ac">support@murr.ac</a>.</p></details>
<details><summary>Как продлить или отменить подписку?</summary><p>Чтобы продлевать по сниженной цене, выберите «Регулярная оплата» и напишите в поддержку до списания. Для товара с фиксированной ценой нажмите «Продлить» у выданного заказа в кабинете и подтвердите списание с баланса Murr. Пока заказ не выдан, его можно отменить там же, и деньги вернутся на баланс.</p></details>
<details><summary>Какой аккаунт нужен для покупки?</summary><p>Для заказа зарегистрируйтесь в Murr. Если важна история чатов, выберите оплату на своём аккаунте. Если начинаете с нуля, можно купить новый аккаунт. Для регулярных продлений по сниженной цене обратитесь в поддержку.</p></details>
</div></section>
</main>
<footer><div class="wrap"><a class="brand" href="#" aria-label="Murr, главная"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 46 44" width="40" height="38" aria-hidden="true"><path fill="#252421" d="M4 23 3 6Q3 2 7 5L16 11Q23 9 30 11L39 4Q43 1 43 7L42 23Q44 41 23 41Q2 41 4 23Z"/><g transform="rotate(-7 23 25)"><ellipse fill="#fff6e2" cx="16" cy="24" rx="5" ry="7"/><ellipse fill="#fff6e2" cx="30" cy="24" rx="5" ry="7"/><ellipse cx="17.4" cy="23" rx="2.4" ry="4.3"/><ellipse cx="31.4" cy="23" rx="2.4" ry="4.3"/><path fill="#e4774a" d="M20 30Q23 28 26 30L23 33Z"/></g><path fill="#d5633e" d="m22 0 1.8 4 4.2 1.4-4.2 1.3L22 11l-1.6-4.3-4.5-1.3L20.4 4Z"/></svg>Murr</a><button data-a="sources">О тарифах</button><button data-a="privacy">Данные и конфиденциальность</button><a class="mail" href="/terms">Пользовательское соглашение</a><a class="mail" href="/privacy">Политика конфиденциальности</a><a class="mail" href="mailto:support@murr.ac">support@murr.ac</a><form id="ownerout" method="post" action="/logout" style="margin:0" hidden><button style="cursor:pointer;font:inherit;font-size:14px;color:#625b50;border:0;background:transparent;padding:6px" type="submit">Выйти</button></form><span>© 2026 Murr</span><span>OPLAT</span></div></footer>
<script src="/recorder.js" defer></script>${storeDialogs}</body></html>`],
  "/style.css":["text/css", `*{box-sizing:border-box}
:root{--ink:#252420;--accent:#c85533;--paper:#f8f6f0;--line:#dedbd2;--muted:#615f57;--soft:#ece9e1;--serif:'Iowan Old Style','Palatino Linotype','Times New Roman',serif;color:var(--ink);background:var(--paper);font:16px/1.48 -apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif;scroll-behavior:smooth;-webkit-font-smoothing:antialiased}
body,h1,h2,h3,p{margin:0}body:has(dialog[open]){overflow:hidden}html{scrollbar-gutter:stable}a{color:inherit;text-decoration:none}button,input,select{font:inherit;color:inherit}button{border:none;background:none;cursor:pointer;padding:0;touch-action:manipulation}button:disabled{opacity:.55;cursor:progress}button,a,input,select{outline-offset:4px}button:focus-visible,a:focus-visible,summary:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--accent)}
${studyCSS}
${storeCSS}
${claudeCSS}
.how article a{color:#943e25;text-decoration:underline;text-underline-offset:.2em}.hero .intro p{max-width:min(95%,31em)}
[hidden]{display:none!important}.wrap{max-width:1220px;width:86%;margin:auto}
header{border-bottom:1px solid var(--line);position:relative;z-index:3}.bar,nav,.brand,.actions,.btn,.user,.ctas,.tools,.filters,.row,.foot,footer .wrap,.badges,.line,.tabs{display:flex;align-items:center}
.bar{height:82px;justify-content:space-between}.brand{gap:9px;font-size:1.9rem;font-weight:650;line-height:1;letter-spacing:-.06em}.brand svg{transition:transform .7s cubic-bezier(.2,.8,.2,1)}.brand:hover svg{transform:rotate(-14deg)}
nav{gap:clamp(20px,2.4vw,36px);margin-left:2%}
.bar nav a{white-space:nowrap;display:inline-flex;align-items:center;min-height:44px}
.bar nav a:after{bottom:6px}
.bar nav a[aria-current="page"]{color:#953d27}
.bar nav a[aria-current="page"]:after{transform:scaleX(1)}
.bar nav{gap:clamp(15px,1.8vw,30px);margin:0}
.bar nav a{gap:7px}
.nav-cat{display:block;width:28px;height:28px;flex:none;transition:transform .22s ease-out;transform-origin:50% 80%}
@media(hover:hover){.bar nav a:hover .nav-cat,.menu a:hover .nav-cat{transform:translateY(-2px) rotate(-5deg)}}
.bar .user [data-i="user"]{min-width:19px}
.bar .cur{min-width:82px}
.bar .cur[hidden]{display:flex!important;visibility:hidden}
nav a,footer button{font-size:.96rem;position:relative;font-weight:500;transition:color .2s}nav a:after,footer button:after{content:'';position:absolute;bottom:-4px;left:0;right:0;height:1.5px;background:var(--accent);transform:scaleX(0);transition:transform .24s;transform-origin:left}nav a:hover:after,footer button:hover:after{transform:scaleX(1)}
i{display:inline-flex;font-style:normal}svg{display:block;flex-shrink:0}.ico{height:21px;width:21px;flex-shrink:0}
.actions{gap:5px}.user{background:var(--ink);color:var(--paper);margin-left:14px;gap:8px;font-size:.96rem;font-weight:500;border-radius:999px;height:43px;padding:0 20px;transition:background .25s,transform .25s}.user .ico,.btn .ico{width:19px;height:19px}.user:hover,.dark:hover{background:#494640;transform:translateY(-2px)}
.round{position:relative;display:grid;place-items:center;min-width:42px;width:42px;aspect-ratio:1;border-radius:50%;transition:background .2s,transform .25s,color .2s}.round:hover,.compare:hover,.qty button:hover{background:var(--soft)}.actions .round:hover{transform:translateY(-2px)}.round b{font-size:12px;line-height:18px;position:absolute;min-width:18px;padding:0 3px;color:white;background:var(--accent);font-weight:550;top:0;right:0;border-radius:40px}.mobile{display:none}
.hero{display:grid;grid-template-columns:52% 48%;align-items:center;min-height:clamp(423px,36vw,534px);padding:24px 0 29px;position:relative}.intro{position:relative;z-index:1;animation:enter .72s both}
h1,h2,h3{font-family:var(--serif);font-weight:400}h1{font-size:clamp(3.55rem,5.65vw,5.5rem);letter-spacing:-.061em;line-height:.99;margin:0 0 22px}h1 em{font-weight:400;letter-spacing:-.055em;color:var(--accent)}.intro p{font-size:clamp(1.02rem,1.30vw,1.24rem);line-height:1.5;color:var(--muted);max-width:95%;letter-spacing:-.018em}.ctas{gap:12px;margin-top:30px}
.btn{justify-content:center;min-height:48px;line-height:1.2;padding:12px 23px;font-weight:520;font-size:1rem;gap:10px;border-radius:40px;transition:transform .25s,background .23s,color .23s,box-shadow .3s}.accent{color:#fffaf5;background:var(--accent)}.accent:hover{background:#b24a2d;box-shadow:0 7px 21px #b6482922;transform:translateY(-2px)}.compare{padding:12px 16px}.dark{background:var(--ink);color:#fff}.outline{border:1px solid #c7c3ba}.outline:hover{background:var(--soft);border-color:#b6b0a7}.full{width:100%}.btn:active,.round:active,.user:active{transform:scale(.965)}
.scene{display:grid;position:relative;place-items:center;animation:enter .9s .04s both}.etch{width:107%;max-width:680px;overflow:visible;transform:translate(var(--dx,0px),var(--dy,0px));transition:transform .42s ease-out}.spark>g,.headcat,.tail,.paw,.eyes,.twinkle{transform-box:fill-box;transform-origin:center}
.spark>g{animation:spin 44s linear infinite}.spark{cursor:grab}.spark:hover>g{animation-duration:6s}.headcat{transform-origin:53% 90%;animation:head 6.5s ease-in-out infinite}.eyes{transform:translate(var(--px,0px),var(--py,0px));transition:transform .28s}.paw{transform-origin:93% 80%;animation:reach 6.5s infinite}.tail{transform-origin:8% 72%;animation:swish 5.3s infinite ease-in-out}.orbit path{animation:trace 48s linear infinite}.twinkle{animation:bright 3s ease-in-out infinite}.t2{animation-delay:-1.6s}
@keyframes spin{to{transform:rotate(360deg)}}@keyframes trace{to{stroke-dashoffset:-280}}@keyframes head{0%,42%,76%,100%{transform:rotate(0)}54%,68%{transform:rotate(-6deg) translate(-2px,2px)}}@keyframes reach{0%,42%,76%,100%{transform:rotate(0deg)}56%,67%{transform:rotate(7deg) translate(-1px,-1px)}61%{transform:rotate(4deg)}}@keyframes swish{50%{transform:rotate(-9deg)}}@keyframes bright{0%,100%{opacity:1}50%{opacity:.55}}@keyframes enter{from{transform:translateY(14px);opacity:0}to{transform:none;opacity:1}}
h2{font-size:clamp(2rem,3.2vw,3rem);letter-spacing:-.05em;line-height:1.13}
.catalog,.how,.faq{border-top:1px solid var(--line);padding:38px 0 62px;scroll-margin-top:12px}.catalog{display:grid;grid-template-columns:auto 1fr auto;align-items:center;position:relative;gap:26px 28px}.topline{display:contents}.filters{justify-self:end;gap:4px;grid-area:1/2}.tools{gap:7px;position:relative;grid-area:1/3;z-index:2}.tools button.round,.panel-top .round{border:1px solid var(--line);background:transparent}.tools .round:hover,.panel-top .round:hover,.tools .round.on{background:#efebe2}
.filters button,.tabs button{padding:10px 17px;border-radius:999px;font-weight:500;font-size:.96rem;transition:background .2s,color .25s;white-space:nowrap;line-height:1.3}.filters button:hover,.tabs button:hover{background:var(--soft)}.filters .active,.filters .active:hover,.tabs .active{background:var(--ink);color:white}
#find,.grid,.extra{grid-column:1/-1}#find{display:flex;align-items:center;gap:12px;border:1px solid var(--line);border-radius:16px;padding:6px 12px 6px 20px;background:#fffdfa;animation:enter .23s both}#find input{border:0;outline:none;background:none;width:100%;min-width:0}#find:focus-within{border-color:var(--accent)}
#sortmenu{position:absolute;background:#fffefa;right:0;top:52px;padding:6px;border-radius:16px;box-shadow:0 13px 36px #4535261c;border:1px solid var(--line);width:225px;animation:enter .2s both}
#sortmenu button{padding:10px 12px;display:flex;width:100%;gap:8px;align-items:center;justify-content:space-between;font-size:.94rem;border-radius:12px}#sortmenu button:hover{background:var(--paper)}
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}.card{--tint:#d66642;position:relative;background:#fffefa;border:1px solid #dedbd4;border-radius:22px;padding:26px;min-width:0;display:flex;flex-direction:column;isolation:isolate;overflow:hidden;animation:enter .53s var(--delay,0s) backwards;transition:transform .36s ease,border-color .3s,box-shadow .4s}
.card.chatgpt,.card.pay-chatgpt{--tint:#176a57}.card.pay-claude{--tint:#ba5233}
.service-pay{display:grid;place-items:center;border-radius:14px;background:#fae3d8;color:#ad4328}.service-pay.gpt-pay{background:#dcefe5;color:#165643}.service-pay .ico{width:26px;height:26px}
.replacement{display:flex;align-items:flex-start;gap:10px;color:#214f3f;background:#eef6ee;border:1px solid #cadece;border-radius:14px;margin:6px 0 18px;padding:13px 14px;line-height:1.38;text-align:left;overflow-wrap:anywhere;letter-spacing:-.01em}
.replacement svg{flex:none;margin-top:1px}.replacement strong{display:block;color:#154635;font-weight:630;font-size:.96rem;line-height:1.27}.replacement span{display:block;font-size:.88rem;margin-top:5px}
.replacement.no-replacement{color:#73431d;background:#fff3df;border-color:#e8cda7}.replacement.no-replacement strong{color:#713808}
.price.by-request .first-payment{display:block;margin:4px 0 0;font-size:.78rem;line-height:1.3}.murr-tiers{width:100%;margin:16px 0;border-spacing:0;border-collapse:collapse;font-size:.94rem;line-height:1.32;font-variant-numeric:tabular-nums}
.murr-tiers th,.murr-tiers td{text-align:right;border-bottom:1px solid var(--line);padding:10px 0 10px 8px;vertical-align:middle}
.murr-tiers th:first-child{text-align:left;padding-left:0}.murr-tiers th{font-weight:500;overflow-wrap:anywhere}.murr-tiers td{font-weight:600;white-space:nowrap}
.murr-tiers thead{font-size:.84rem;color:var(--muted)}
@media(max-width:690px){dialog .compare-grid:has(.murr-tiers){grid-template-columns:minmax(0,1fr)}}
@media(max-width:520px){.murr-tiers{font-size:.84rem}.murr-tiers thead{font-size:.76rem}.murr-tiers th,.murr-tiers td{padding-left:4px}}
.card .replacement{margin-top:auto;margin-bottom:12px;padding:11px 12px}.card:has(.replacement) p{margin-bottom:15px}.card .replacement+.foot{margin-top:0}.card .replacement strong{font-size:.91rem}.card .replacement span{font-size:.825rem}
.price.by-request,.catalog .price.by-request{font-size:1.02rem;letter-spacing:-.015em;white-space:normal}
.foot:has(.by-request){gap:10px;flex-wrap:wrap}.foot:has(.by-request) .btn{flex:none}
.card.cm,.card.tp{--tint:#588171}.card.cu{--tint:#9674ae}.card:hover{border-color:color-mix(in srgb,var(--tint) 48%,var(--line));transform:translateY(-5px);box-shadow:0 14px 26px #4937210b}.card:before{content:'';position:absolute;inset:0;background:radial-gradient(ellipse at 98% -9%,color-mix(in srgb,var(--tint) 11%,transparent),transparent 58%);z-index:-1}
.waves{position:absolute;right:-4px;top:-3px;width:62%;height:auto;color:var(--tint);opacity:.59;pointer-events:none;z-index:-1;transition:transform .8s cubic-bezier(.23,.9,.29,1);transform-origin:top right}.card:hover .waves{transform:scale(1.13) rotate(-5deg)}
.mark{width:48px;height:48px;flex:none;transition:transform .45s}.card:hover .mark{transform:scale(1.06) rotate(-7deg)}
.like{z-index:1;position:absolute;right:17px;top:17px;min-width:38px;width:38px;border:1px solid #211b151a;background:#fffefbf2}.like .ico{width:19px;height:19px}.like[aria-pressed=true],.like:hover{color:var(--accent);background:#fffaf5}.like[aria-pressed=true] .ico{fill:currentColor;animation:pop .27s}
@keyframes pop{50%{transform:scale(1.26)}}
.card h3{margin:20px 0 5px;font-weight:550;font-size:clamp(1.38rem,1.85vw,1.7rem);font-family:inherit;line-height:1.22;letter-spacing:-.043em}.card h3 button{font:inherit;text-align:left;letter-spacing:inherit}.card h3 button:after{content:'';position:absolute;inset:0;z-index:0}.card p,.hint,.faq p,.how p,.text{color:var(--muted);line-height:1.5;letter-spacing:-.011em}.card p{margin:0 0 24px}.card .foot{margin-top:auto;padding-top:18px;border-top:1px solid #ebe8e1;justify-content:space-between;gap:8px;align-items:center}
.price{font-size:1.54rem;letter-spacing:-.04em;font-weight:570;white-space:nowrap;line-height:1.2}.price small,.hint,small{font-size:.9rem;font-weight:400;color:var(--muted);letter-spacing:0}.price small{margin-left:5px}.foot .btn{min-height:39px;font-size:.94rem;padding:10px 18px;position:relative;z-index:1;background:var(--soft);gap:7px}.foot .btn:hover,.foot .incart{background:var(--ink);color:#fff}.foot .btn .ico{width:17px;height:17px}.extra{justify-self:center}
.how,.faq{padding:54px 0 76px}.how article{display:grid;grid-template-columns:repeat(3,1fr);gap:5%;margin-top:42px}.how .ico{width:28px;height:28px;color:var(--accent)}.how h3,.panel-body h3,.empty h3{font:560 1.21rem/1.28 -apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif;letter-spacing:-.03em;margin:14px 0 9px}.faq{display:grid;grid-template-columns:37% 1fr}.faq details{border-bottom:1px solid var(--line)}.faq summary{list-style:none;padding:17px 0;cursor:pointer;font-size:1.11rem;line-height:1.45;display:flex;justify-content:space-between;gap:18px;align-items:center}.faq summary::-webkit-details-marker{display:none}.faq summary:after{content:'+';font-size:1.65rem;line-height:1;transition:transform .3s}.faq details[open] summary:after{transform:rotate(45deg);color:var(--accent)}.faq details[open] p{padding:0 36px 22px 0;animation:enter .3s both}
footer{border-top:1px solid var(--line)}footer .wrap{padding:32px 0;gap:32px;flex-wrap:wrap;row-gap:14px;color:var(--muted);font-size:.9rem}footer .brand{color:var(--ink);font-size:1.45rem;margin-right:auto}footer .brand svg{width:30px}footer button{font-size:.9rem}
dialog{width:min(524px,calc(100% - 24px));max-width:none;max-height:92dvh;background:#fdfbf6;color:var(--ink);border:0;border-radius:26px;padding:0;overscroll-behavior:contain;box-shadow:0 12px 80px #23160623}dialog:focus{outline:none}dialog[open]{animation:enter .29s cubic-bezier(.15,.83,.3,1) both}dialog::backdrop{background:#24221c61;backdrop-filter:blur(5px)}dialog.big{width:min(780px,calc(100% - 24px))}dialog.side{width:min(480px,100%);height:100dvh;max-height:100dvh;border-radius:24px 0 0 24px;margin:0 0 0 auto;animation:slide .32s cubic-bezier(.16,.76,.35,1)}@keyframes slide{from{transform:translateX(100%)}}
.panel-top,.pair,.total{display:flex;align-items:center;justify-content:space-between;gap:14px}.panel-top{padding:24px 26px 18px;position:sticky;top:0;background:#fdfbf6f7;z-index:3;backdrop-filter:blur(10px)}.panel-top h2{font-size:2.08rem}.panel-body{padding:2px 27px 30px}.panel-body .text{margin:12px 0 22px}.panel-body .text a,.plainlink{text-decoration:underline;text-underline-offset:4px;color:#a74125}.panel-body .mark{width:44px;height:44px}.panel-body .like{position:static}.panel-body .btn+.btn{margin-top:10px}.panel-body .pair.pricebox{margin:12px 0 16px}.panel-body .text span{color:var(--ink)}.panel-body p+.row{margin-top:12px}
.features{margin:14px 0 22px;padding:0;list-style:none;border-top:1px solid var(--line);border-bottom:1px solid var(--line);padding:10px 0}.features li{padding:6px 0;display:flex;gap:10px}.features .ico{color:var(--accent);width:18px;margin-top:1px}.note{font-size:.92rem;padding:13px 15px;border-radius:12px;color:#664331;background:#f5eadd;margin:18px 0}.row{display:flex;gap:14px;padding:17px 0;border-bottom:1px solid var(--line);text-align:left;width:100%}.row .mark{width:34px;height:34px}.row .sp{flex:1;min-width:0}.row .sp b{display:block;letter-spacing:-.02em;overflow-wrap:anywhere;font-weight:560}.row strong{white-space:nowrap}.row small{display:block;margin:3px 0}.total{margin:22px 0;font-weight:580;font-size:1.15rem}.total b{font-size:1.4rem}.qty{display:inline-flex;align-items:center;border:1px solid var(--line);border-radius:8px;overflow:hidden;gap:8px;margin-top:6px}.qty button{width:30px;height:32px}.qty span{min-width:20px;text-align:center}.qty button:disabled{cursor:default}
.empty{text-align:center;display:grid;place-items:center;align-content:center;padding:46px 8px;grid-column:1/-1;color:var(--muted)}.empty h3{margin:18px 0 8px;color:var(--ink)}.empty .btn{margin-top:22px}.empty>.ico{width:36px;height:36px;color:var(--accent)}.choice{display:flex;cursor:pointer;align-items:center;gap:10px;padding:14px;border:1px solid var(--line);border-radius:13px;margin:10px 0}.choice:has(:checked){background:#f9eee5;border-color:#cf7c61}.choice input{margin-left:auto;accent-color:var(--accent);width:18px;height:18px}.tabs{gap:4px;margin:20px 0 10px}.tabs button{font-size:.92rem;padding:9px 14px}.tabs button:not(.active){border:1px solid var(--line)}
.order{border-top:1px solid var(--line);padding:14px 0}.order .row{padding:10px 0;border:0}.order .row .mark{width:24px;height:24px}.order .pair b{font-weight:550}.cur{display:flex;align-items:center;height:42px;padding:0 6px 0 12px;margin-right:4px;border:1px solid var(--line);border-radius:999px}
.cur[hidden],.help[hidden],#ownerout[hidden]{display:none}
.filters{flex-wrap:wrap}
.cover{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:14px;background:var(--soft)}
.cover.big{margin-bottom:14px}
${artCSS}
.hero-cover{position:relative}.hero-cover .like{position:absolute;top:10px;right:10px}
.mark.murr-art{width:64px;height:36px;border-radius:9px}
.row .mark.murr-art,.p-info .mark.murr-art,.line-item .mark.murr-art{height:auto;align-self:center}
.compare-grid .mark.murr-art,.compare-grid .mark.pic{width:100%;height:auto;aspect-ratio:16/9;border-radius:10px;margin-bottom:12px}
.card:has(.cover) .like{top:12px;right:12px}
.card.pay-chatgpt-regular{--tint:#176a57}
.card h3{overflow-wrap:anywhere;text-wrap:balance}
.card:has(.by-request) .foot .btn{background:var(--ink);color:var(--paper)}
.card:has(.by-request) .foot .btn:hover{background:#a34325}
.recommend{margin:0 0 16px;padding:14px 16px;border-radius:14px;background:#f5ebdf;color:#523c2a;line-height:1.45;font-size:.95rem}
.recommend .plainlink{display:block;color:#8f391f;text-decoration:underline;text-underline-offset:3px;margin-top:8px}
.panel-body .hero-cover+.text{margin-top:0}
.mark.pic{object-fit:cover;border-radius:28%;background:var(--soft)}
.text.long{white-space:pre-wrap;overflow-wrap:anywhere;color:var(--ink)}
.card h3,.card p{overflow-wrap:anywhere}
.funds{border:1px solid var(--line);border-radius:14px;padding:12px 15px;margin:16px 0 12px;background:#fffefa}
.funds .pair{padding:4px 0}
.funds .pair span{color:var(--muted)}
.user{position:relative}.user b{position:absolute;top:-4px;right:-2px;min-width:19px;padding:0 4px;font-size:12px;line-height:19px;font-weight:550;text-align:center;color:#fff;background:var(--accent);border-radius:40px}
.tabs{flex-wrap:wrap}
.goods{display:grid;gap:8px;margin:2px 0 12px}
.goods .btn{justify-content:flex-start;text-align:left;padding:10px 16px;border-radius:14px;font-size:.94rem;min-width:0}
.goods .btn span{min-width:0;overflow-wrap:anywhere}
.goods .btn small{display:block;font-size:.83rem}
.goods p{padding:13px 15px;border-radius:14px;background:#edf1e9;color:#305142;font-size:.95rem;overflow-wrap:anywhere;white-space:pre-wrap}
.empty .goods{width:100%;margin-top:18px}.empty .goods .btn{margin-top:0}
.ways .row{gap:12px;padding:12px 0}.ways .sp small{display:block}
.ways .btn{min-height:40px;padding:9px 16px;font-size:.92rem;text-align:center}
.tglink.full{margin:4px 0 16px}
.tglink:not([href]){opacity:.55;pointer-events:none}
#alarm{width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;border-radius:0;background:var(--ink);color:var(--paper);box-shadow:none}
html:has(#alarm[open]){scrollbar-gutter:auto}
#alarm[open]{display:grid;place-items:center;overflow:auto}
.alarm{width:min(880px,100%);padding:max(28px,env(safe-area-inset-top)) 24px max(28px,env(safe-area-inset-bottom));display:grid;justify-items:center;text-align:center}
.alarm .mark{width:clamp(58px,11vw,92px);height:auto;margin-bottom:26px}
.alarm h2{font:750 clamp(1.72rem,6.4vw,3.7rem)/1.08 -apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif;letter-spacing:-.03em;text-wrap:balance;margin:0 0 20px}
.alarm p{max-width:560px;color:#d9d4c8;font-size:1.05rem;margin-bottom:12px}
.alarm .btn{width:min(400px,100%);margin-top:12px}
.alarm .light{background:var(--paper);color:var(--ink)}
.alarm .later{color:#d9d4c8;min-height:44px;font-weight:450}
.alarm .error{margin-top:14px}
.wallet{margin-left:auto;padding:7px 13px;border-radius:999px;background:var(--soft);font-weight:560;font-size:.92rem;white-space:nowrap}
.wallet:hover{background:#e2ded4}
.ledger{margin:14px 0 6px}
.ledger summary{cursor:pointer;font-weight:520;padding:6px 0}
.ledger .row{padding:9px 0;border-top:1px solid var(--line);gap:12px}
.ledger .sp small{display:block;color:var(--muted);font-size:.86rem}
.ledger .plus{color:#306447}
footer .mail{color:var(--ink);font-weight:500;text-decoration:underline;text-underline-offset:4px}
.hint .plainlink,.sub .plainlink{white-space:nowrap}
.panel-body .btn+.hint,.panel-body .hint+.hint{margin:12px 0 0}
.cur select{border:0;background:transparent;font-size:.9rem;font-weight:500;cursor:pointer;padding-right:2px}
.help{position:fixed;right:22px;bottom:22px;z-index:5;display:flex;align-items:center;gap:9px;height:50px;padding:0 20px 0 16px;border-radius:999px;background:var(--ink);color:var(--paper);font-weight:500;font-size:.96rem;box-shadow:0 10px 26px #23160633;transition:transform .25s,background .25s}
.help:hover{background:#494640;transform:translateY(-2px)}
.help .ico{width:21px;height:21px}
.hello{position:fixed;right:22px;bottom:86px;z-index:5;width:310px;max-width:calc(100vw - 28px);background:#fffefb;color:var(--ink);border:1px solid #e4dfd3;border-radius:20px 20px 6px 20px;box-shadow:0 14px 34px #23160629;animation:hello .32s ease-out}
.hello[hidden]{display:none}
.hello.bye{opacity:0;transform:translateY(12px);transition:opacity .3s,transform .3s}
.hello-text{display:flex;gap:12px;align-items:flex-start;width:100%;padding:16px 24px 16px 16px;text-align:left;border-radius:inherit}
.hello-text svg{flex:none;width:38px;height:38px;padding:5px;border-radius:50%;background:#f9e4d8}
.hello-text b{display:block;font-size:.84rem;font-weight:560;color:var(--muted);margin-bottom:3px}
.hello-text span span{display:block;font-size:.96rem;line-height:1.42}
.hello-text span span+span{margin-top:5px}
.hello-x{position:absolute;top:4px;right:4px;width:44px;height:44px;display:grid;place-items:center;border-radius:50%;color:var(--muted)}
.hello-x:hover{color:var(--ink)}
.hello-x .ico{width:17px;height:17px}
@keyframes hello{from{opacity:0;transform:translateY(12px)}}
.help b{position:absolute;top:-4px;right:-2px;min-width:20px;padding:0 5px;font-size:12px;line-height:20px;border-radius:40px;background:var(--accent);color:#fff;text-align:center}
.fld{display:block;margin:14px 0}
.fld span{display:block;font-size:.9rem;color:var(--muted);margin-bottom:6px}
.fld input,.fld textarea{display:block;width:100%;border:1px solid var(--line);border-radius:12px;padding:12px 14px;background:#fff;font:inherit;color:inherit;resize:vertical}
.fld select{display:block;width:100%;border:1px solid var(--line);border-radius:12px;padding:12px 38px 12px 14px;background:#fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23625b50' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m7 10 5 5 5-5'/%3E%3C/svg%3E") no-repeat right 12px center/18px;font:inherit;color:inherit;appearance:none;cursor:pointer}.fld.ask{margin-top:24px}
.fld input:disabled{background:var(--soft);color:var(--muted)}
.fld input:focus-visible,.fld textarea:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.panel-body .fld+.btn,.panel-body .btn.full+.btn.full{margin-top:10px}
.error.fine{color:#305142;background:#edf1e9}
.steps{list-style:none;display:flex;gap:6px;margin:12px 0 6px;padding:0}
.steps li{flex:1;min-width:0;padding-top:12px;border-top:3px solid var(--line);font-size:.86rem;line-height:1.3;color:var(--muted)}
.steps li span{display:block;font-weight:520}
.steps li small{display:block;font-size:.78rem;margin-top:2px}
.steps li.done{border-color:#7fae8d;color:var(--ink)}
.steps li.done.cancelled{border-color:#c9a59a}
.order-actions{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.order-actions .btn{min-height:40px;min-width:88px;padding:9px 16px;font-size:.92rem}
.receipt .shop{font:600 1.5rem/1 var(--serif);letter-spacing:-.03em}
.receipt dl{margin:16px 0 8px}
.receipt dl div{display:flex;justify-content:space-between;gap:16px;padding:6px 0;font-size:.94rem}
.receipt dt{color:var(--muted)}
.receipt dd{margin:0;text-align:right;overflow-wrap:anywhere}
.receipt .row{padding:12px 0;border-top:1px solid var(--line);gap:12px}
.receipt .sp small{display:block;color:var(--muted);font-size:.88rem}
.receipt .total{margin-top:2px}
.receipt .sub{font-size:.9rem;color:var(--muted);margin-top:6px}
.chat{display:flex;flex-direction:column;gap:8px;min-height:160px;max-height:46dvh;overflow-y:auto;padding:4px 2px 10px;overscroll-behavior:contain}
.msg{max-width:84%;padding:10px 14px;border-radius:16px;background:var(--soft);align-self:flex-start}
.msg.mine{align-self:flex-end;background:#f9e4d8}
.msg.old p{opacity:.55}
.msg .bot{display:block;font-size:.74rem;font-weight:560;color:var(--muted);margin-bottom:3px}
#typing{margin:0 2px 6px;font-style:italic}
.msg p{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
.msg time{display:block;font-size:.75rem;color:var(--muted);margin-top:3px}
@media(max-width:780px){.cur{height:38px;padding:0 2px 0 8px}.hello{right:14px;bottom:74px}.help{right:14px;bottom:14px;width:50px;padding:0;justify-content:center}.help span{display:none}}
@media print{header,main,footer,.toast,.help,.hello,.noprint,.panel-top .round{display:none!important}dialog#modal{position:static;width:auto;max-height:none;margin:0;box-shadow:none;border-radius:0;animation:none;background:#fff}dialog::backdrop{display:none}}
.pill{font-size:.83rem;padding:5px 9px;border-radius:10px;background:var(--soft)}.order .btn{font-size:.94rem;min-height:40px;padding:10px 14px}.compare-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:20px;row-gap:14px}.compare-grid section{display:grid;grid-row:span 6;grid-template-rows:subgrid;align-items:start;padding:16px;border:1px solid var(--line);background:#fffdfa;border-radius:18px}.compare-grid .features{margin:0;border-bottom:0}.compare-grid .btn{font-size:.95rem;align-self:end;margin:0;padding:12px 6px}.compare-grid .hint{display:block}.compare-grid .price{white-space:normal}.selectBox{position:relative}.selectBox select{font-size:1rem;font-weight:550;letter-spacing:-.025em;background:var(--soft);border:0;border-radius:10px;padding:12px 31px 12px 9px;appearance:none;width:100%;cursor:pointer;text-overflow:ellipsis}.selectBox .ico{pointer-events:none;position:absolute;right:9px;top:50%;transform:translateY(-50%);width:17px}
.toast{position:fixed;left:50%;bottom:28px;max-width:90vw;width:max-content;background:var(--ink);color:white;padding:13px 23px;font-size:.96rem;border-radius:16px;box-shadow:0 10px 22px #1112;opacity:0;pointer-events:none;transform:translate(-50%,18px);transition:opacity .2s,transform .28s;z-index:8}.toast.show{opacity:1;transform:translate(-50%,0)}.error{color:#8f2f25;background:#fff0e8;padding:12px;margin:14px 0;border-radius:8px}.menu a,.menu button{display:flex;gap:14px;align-items:center;padding:14px 0;border-bottom:1px solid var(--line);width:100%;font-size:1.1rem}
@media(min-width:1450px){.hero{min-height:526px}}
@media(max-width:1180px){.wrap{width:90%}.catalog{column-gap:18px}.filters button{padding:10px 13px}.grid{gap:16px}.card{padding:22px}.foot .btn{padding:10px 14px}.hero{min-height:396px}.bar{height:76px}.ctas{margin-top:24px}.faq{grid-template-columns:34% 1fr}.price{font-size:1.35rem}.price small{font-size:.85rem}}
@media(max-width:1000px){.hero{grid-template-columns:54% 46%;min-height:362px}h1{font-size:clamp(3.2rem,6.1vw,3.8rem)}.wide{display:none}.ctas .btn{padding:11px 16px;font-size:.94rem}.ctas .compare{padding:11px}.ctas{gap:8px}.grid{grid-template-columns:repeat(2,minmax(0,1fr))}.bar nav{gap:20px;margin-left:12px}.catalog{row-gap:18px;grid-template-columns:auto 1fr auto}.card .mark{width:42px;height:42px}.waves{max-width:220px}.intro p{max-width:96%}footer .wrap{gap:20px;flex-wrap:wrap}.filters{grid-area:2/1/3/4;justify-self:start}.catalog #find{grid-row:3}.filters button{padding:9px 17px}.filters button:not(.active){border:1px solid var(--line)}.filters{gap:8px}.faq{grid-template-columns:1fr;gap:14px}.how article{gap:3%}}

@media(max-width:780px){.bar{height:70px}.brand{font-size:1.62rem;gap:7px}.brand svg{width:32px}.actions{gap:2px}.user{margin:0 2px;padding:0 14px;height:39px}.ctas .btn{font-size:.9rem}.ctas .compare{padding:10px}.hero{grid-template-columns:56% 44%}.scene .etch{width:111%;transform:translateX(-1%)}h1{font-size:5.95vw}.hero{min-height:334px}.intro p{font-size:1rem}.hero .ctas{margin-top:20px;gap:3px}.how article{grid-template-columns:1fr;gap:25px;margin-top:24px}.how h3{margin:4px 0}.how article>div{display:grid;grid-template-columns:40px 1fr;gap:2px}.how article i{grid-row:span 2;align-self:start;margin-top:4px}.how article p{grid-column:2}.faq,.how{padding:36px 0 42px}.card .foot{flex-wrap:wrap}.catalog{padding:28px 0 40px}.card{padding:18px}}
@media(max-width:670px){html{scrollbar-gutter:auto}.hero{display:flex;flex-direction:column;text-align:center;gap:10px;padding:42px 0 16px}.intro{width:100%}h1{font-size:clamp(2rem,10.8vw,4.1rem);letter-spacing:-.052em;line-height:1.01;margin-bottom:16px}.intro p{max-width:340px;margin:auto;font-size:1rem;line-height:1.44}.ctas{justify-content:center}.hero .ctas{gap:8px;margin-top:22px}.ctas .btn{gap:7px;min-height:45px;padding:10px 14px}.scene{width:min(95%,370px);margin:2px auto 0}.scene .etch{width:100%;transform:none}.grid{grid-template-columns:1fr;gap:14px}.card{padding:21px 22px}.card h3{margin-top:16px}.card p{margin-bottom:20px}.card .foot{padding-top:15px}.card .foot .btn{padding:10px 18px}.filters{gap:5px;width:100%;justify-content:space-between}.filters button{font-size:.89rem;padding:9px 0;flex:1 1 auto}.catalog{gap:18px 0}.catalog h2{font-size:clamp(1.54rem,6.8vw,2rem)}.tools{gap:6px}.tools button.round{width:36px;min-width:36px}.tools .ico{width:18px}.how,.faq{font-size:1rem}.faq summary{font-size:1rem}.faq h2,.how h2{font-size:1.88rem}.panel-body{padding:0 18px 24px}.panel-top{padding:18px}.panel-top h2{font-size:1.72rem}.panel-top .round{min-width:36px;width:36px}.compare-grid{column-gap:8px}.compare-grid section{padding:12px 8px}.compare-grid .features{font-size:.92rem;overflow-wrap:anywhere}.compare-grid .features li{gap:5px}.compare-grid .features .ico{display:none}.compare-grid .price small{display:block;margin-left:0}.compare-grid .selectBox select{font-size:.92rem}.compare-grid .mark{width:34px;height:34px}.panel-body .row{gap:10px}.compare-grid .btn{font-size:.9rem}dialog.side{border-radius:0}footer .wrap{flex-direction:column;align-items:flex-start;gap:15px}footer .brand{margin:0}.row{flex-wrap:wrap}.row .sp{min-width:86px}.row .round{width:35px;min-width:35px}}
@media(max-width:375px){.user span{display:none}.user{width:38px;justify-content:center;padding:0}.hero .ctas{gap:4px}.ctas .btn{font-size:.87rem;padding:10px 12px}.ctas .btn .ico{width:16px}.compare .ico{display:none}.hero{padding-top:32px}.hero .intro p{font-size:.94rem}.card{padding:18px}.filters button{font-size:.83rem}.catalog h2{font-size:1.42rem}}
@media(prefers-reduced-motion:reduce){*,*:after,*:before{transition:none!important;animation:none!important;scroll-behavior:auto!important}}
.fleck{position:fixed;z-index:9;width:4px;height:7px;pointer-events:none;border-radius:4px}.price-table .row{padding:9px 0}.price-table .row:hover{background:#f4efe5}.price-table .row strong{font-variant-numeric:tabular-nums}.price-table small{margin-top:0}footer .wrap{flex-wrap:wrap}
@media(min-width:1001px) and (max-width:1180px){.catalog .foot .btn{font-size:.875rem;padding:9px 12px}.catalog .price{font-size:1.23rem}}@media(max-width:470px){.compare-grid .selectBox select{font-size:.875rem;padding-right:24px}.compare-grid .selectBox .ico{right:4px}.compare-grid{gap:9px}.compare-grid section{padding:12px 9px}.compare-grid .features li,.compare-grid .hint{font-size:.9rem}.compare-grid .price{font-size:1.24rem}}

.manage-link{margin-bottom:20px}.delivery{padding:14px 15px;background:#edf1e9;color:#305142;border-radius:14px;margin:12px 0;font-size:.95rem;overflow-wrap:anywhere;white-space:pre-wrap}.delivery p{margin:4px 0}.pill.issued{background:#e2eee2;color:#306447}.pill.working{background:#e8eaf8;color:#47527a}.pill.new{background:#fbe2d2;color:#994022}
.filters{gap:4px}.filters button{padding-inline:13px;font-size:.94rem}
@media(min-width:1001px) and (max-width:1070px){nav{gap:19px;margin-left:12px}.bar .actions{gap:0}.user{margin-left:5px}}

@media(max-width:430px){.user{padding:0 10px}.actions .round{min-width:36px;width:36px}.filters button{padding-inline:6px;font-size:.875rem}}
@media(max-width:375px){.filters button{font-size:.84rem}.brand{gap:4px}.actions .round{min-width:34px;width:34px}.bar .actions{gap:0}.actions .user{padding:0}.manage-link{font-size:.92rem}}
@media(max-width:550px){
 .bar{width:calc(100% - 24px)}
 .bar .user{width:38px;justify-content:center;padding:0}
 .bar .user span{display:none}
 .bar .cur{margin-right:0}
}
@media(min-width:1101px) and (max-width:1270px){
 .bar nav{gap:14px}.bar nav a{font-size:.92rem;gap:5px}.bar .nav-cat{width:24px;height:24px}
 .bar .actions{gap:0}.bar .user{padding:0 15px;margin-left:5px}
}
@media(max-width:1100px){
 .wrap.bar{height:auto;flex-wrap:wrap;padding-top:12px}
 .bar nav{order:3;flex:0 0 100%;min-width:0;gap:clamp(12px,calc(10vw - 52px),36px);margin:3px 0 0;justify-content:center}
 .bar nav a{font-size:.93rem;min-height:44px}.bar nav a:after{bottom:0}
 .bar .mobile{display:grid}
}
@media(max-width:680px){
 .bar nav{justify-content:space-between;gap:5px;margin-top:8px}
 .bar nav a{flex-direction:column;justify-content:center;gap:3px;padding:2px 0 8px;line-height:1.28;min-width:42px}
 .bar .nav-cat{width:26px;height:26px}
}
@media(max-width:550px){
 .bar nav a{font-size:clamp(.75rem,3.55vw,.93rem)}
 .bar .actions{gap:0}.bar .cur{min-width:74px}.bar .cur select{font-size:.86rem}
 .bar:has(#manage:not([hidden])) .brand span{display:none}
}
@media(max-width:395px){.bar .actions .fav-header{display:none}.bar .actions .round{min-width:34px;width:34px}}
@media(max-width:345px){.bar nav a{font-size:.72rem}}
@media(max-width:365px){.bar .brand span{display:none}}
${comparisonCSS}
${usdtCSS}
#quickPro:not([hidden]){display:block;color:#9b4229;line-height:1.35;margin:0 0 8px;text-align:inherit;font-weight:600;white-space:normal}
.replacement.purchase-only{background:#f5f2eb;color:#584f46;border-color:#e2dacf}
.replacement.purchase-only strong{color:#44382f}
.replacement>div,.card .foot>*,.panel-body .pricebox>*,.card h3 button{min-width:0;max-width:100%;overflow-wrap:anywhere}
.card .foot,.panel-body .pricebox{flex-wrap:wrap}
.card h3,.panel-top h2,.panel-body .hint,.panel-body .features li{overflow-wrap:anywhere;min-width:0}
.panel-top .round{flex:none}
.panel-body .murr-tiers,.rate .murr-tiers{table-layout:auto}
@media(max-width:420px){
 .panel-body .murr-tiers td,.rate .murr-tiers td{font-size:.8rem}
 .murr-tiers th:first-child{width:37%}
 dialog .panel-body .pricebox small{white-space:normal}
}
.card .plan-link{display:block;color:#913f26;text-decoration:underline;text-underline-offset:3px;font-size:.92rem;margin:0 0 14px}


`],
  // Installed to an iPhone's home screen, the site may send notifications there too.
  "/manifest.webmanifest":["application/manifest+json", JSON.stringify({name:'Murr',short_name:'Murr',lang:'ru',start_url:'/',display:'standalone',background_color:'#f8f6f0',theme_color:'#f8f6f0',
    icons:[192,512].map(size=>({src:'/icon-'+size+'.png',sizes:size+'x'+size,type:'image/png'}))})],
  // The service worker only shows notifications. It keeps no copies of pages.
  "/sw.js":["text/javascript", `self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('push',e=>{
 let m={};try{m=e.data.json()}catch{}
 e.waitUntil(self.registration.showNotification(m.title||'Murr',{body:m.body||'Откройте кабинет, чтобы посмотреть.',icon:'/icon-192.png',data:{path:m.path||'orders'}}))
});
self.addEventListener('notificationclick',e=>{
 e.notification.close();const path=e.notification.data?.path||'orders';
 e.waitUntil((async()=>{
  const pages=await self.clients.matchAll({type:'window',includeUncontrolled:true}),page=pages.find(c=>new URL(c.url).pathname==='/');
  if(page){await page.focus();page.postMessage({open:path})}else await self.clients.openWindow('/#'+path)
 })())
});
`],
  "/icon.svg":["image/svg+xml", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><g fill="#e4774a"><path d="M32 31c-9.5 0-17.5 7.4-17.5 15.6 0 6.2 4.9 9.9 10.6 9.9 3 0 4.9-1.6 6.9-1.6s3.9 1.6 6.9 1.6c5.7 0 10.6-3.7 10.6-9.9C49.5 38.4 41.5 31 32 31Z"/><ellipse cx="11.5" cy="29.5" rx="5.6" ry="7.4" transform="rotate(-24 11.5 29.5)"/><ellipse cx="23.8" cy="16" rx="6.2" ry="8.4" transform="rotate(-8 23.8 16)"/><ellipse cx="40.2" cy="16" rx="6.2" ry="8.4" transform="rotate(8 40.2 16)"/><ellipse cx="52.5" cy="29.5" rx="5.6" ry="7.4" transform="rotate(24 52.5 29.5)"/></g></svg>`],
  "/app.js":["text/javascript", `const companies={claude:{label:'Claude',site:'https://claude.com/pricing',vendor:'Anthropic'},chatgpt:{label:'ChatGPT',site:'https://chatgpt.com/pricing/',vendor:'OpenAI'}};
${protection.toString()}
${tierTable.toString()}
${paymentCompare.toString()}
${productArt.toString()}
let plans=[],sections=[];
const $=q=>document.querySelector(q), $$=q=>Array.from(document.querySelectorAll(q));
const paths={load:'M12 3v12m-5-5 5 5 5-5M4 20h16',chat:'M4 5h16v11H9l-5 4V5Zm4 4.5h8M8 13h5',manage:'M4 3h7v8H4zM15 3h5v5h-5zM4 15h7v6H4zM15 12h5v9h-5z',heart:'M20.9 5.6a5.6 5.6 0 0 0-7.9 0l-1 1-1-1a5.6 5.6 0 0 0-7.9 7.9L12 22l8.9-8.5a5.6 5.6 0 0 0 0-7.9Z',bag:'M4 7h16l1.2 12.5a2 2 0 0 1-2 2.2H4.8a2 2 0 0 1-2-2.2L4 7Zm4 2V6a4 4 0 1 1 8 0v3',user:'M19.5 21v-1a5.5 5.5 0 0 0-5.5-5.5h-4A5.5 5.5 0 0 0 4.5 20v1M16.2 7a4.2 4.2 0 1 1-8.4 0a4.2 4.2 0 1 1 8.4 0Z',search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5.5 5.5',menu:'M3 6h18M3 12h18M3 18h18',grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',compare:'M3 5.5h6.5v13H3Zm11.5-3H21v19h-6.5Z',sort:'M4 7h9m4 0h3m-16 10h3m4 0h9M17 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM11 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',x:'M5 5l14 14M5 19 19 5',tick:'M4 12l5 5L20 6',down:'M6 9l6 6 6-6',plus:'M4 12h16M12 4v16',trash:'M3 6h18M5.5 6l1 15h11l1-15M9 6V3h6v3m-5 5v6m4-6v6',card:'M3 5h18v14H3zM3 10h18M7 15h3',qr:'M3 3h7v7H3Zm11 0h7v7h-7zM3 14h7v7H3Zm11 0v3h3v4m4-7v3m0 4v.1',receipt:'M5 3l2 1.5L9 3l3 1.5L15 3l2 1.5L19 3v18l-3-1.5-4 1.5-4-1.5L5 21V3Zm4 6h6m-6 5h4'};
const ic=k=>\`<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="\${paths[k]}"/></svg>\`;
$$('[data-i]').forEach(x=>x.innerHTML=ic(x.dataset.i));

// A removed item in an older order still gets the shop's paw.
const paw='<svg aria-hidden="true" class="mark" viewBox="0 0 64 64"><g fill="#e4774a"><path d="M32 31c-9.5 0-17.5 7.4-17.5 15.6 0 6.2 4.9 9.9 10.6 9.9 3 0 4.9-1.6 6.9-1.6s3.9 1.6 6.9 1.6c5.7 0 10.6-3.7 10.6-9.9C49.5 38.4 41.5 31 32 31Z"/><ellipse cx="11.5" cy="29.5" rx="5.6" ry="7.4" transform="rotate(-24 11.5 29.5)"/><ellipse cx="23.8" cy="16" rx="6.2" ry="8.4" transform="rotate(-8 23.8 16)"/><ellipse cx="40.2" cy="16" rx="6.2" ry="8.4" transform="rotate(8 40.2 16)"/><ellipse cx="52.5" cy="29.5" rx="5.6" ry="7.4" transform="rotate(24 52.5 29.5)"/></g></svg>';
const mark=p=>p?.image?'<img class="mark pic" src="'+esc(p.image)+'" alt="'+esc(p.name||'')+'">':p?productArt(p,'mark'):paw;
const term=p=>p.period==='once'?'Разовая покупка':'1 месяц';
const d=$('#modal'), box=$('#panel'), show=(v,c)=>c==='RUB'?v.toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽':(c==='EUR'?'€':'$')+v.toLocaleString('ru-RU',{minimumFractionDigits:v%1?2:0,maximumFractionDigits:2}), cur=()=>chosen&&fx.rates[chosen]?chosen:fx.currency, unit=(n,c=cur())=>{const cents=Math.round(n*100);return (c==='RUB'?Math.round(cents*fx.rates.RUB/100)*100:c==='EUR'?Math.round(cents*fx.rates.EUR):cents)/100}, fmt=(n,q=1)=>show(Math.round(unit(n)*100)*q/100,cur()), shownSum=arr=>arr.reduce((s,j)=>s+Math.round(unit(get(j.id).price)*100)*j.qty,0)/100, esc=s=>String(s).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c])), get=id=>plans.find(p=>p.id===id), sum=arr=>arr.reduce((s,j)=>s+Math.round(get(j.id).price*100)*j.qty,0)/100;
let fx={currency:'USD',rates:{USD:1}},chosen='',chat={messages:[],unread:0},mail={messages:[]},after='',idle=0,awaited=0,extend=null;
try{chosen=localStorage.getItem('murr-currency')||''}catch{}
let me=null,branch='all',sort=0,expanded=false,mode='',itemId='',duo=[],pay='sbp',working=false,pending='',fbusy=false,toastTimer,ref=null;
let cart=[];
const storefront=!!$('#cards');
const textsort=['По умолчанию','Сначала дешевле','Сначала дороже'];
async function api(url,data){const res=await fetch('/api/'+url,{method:data?(url==='favorites'?'PUT':'POST'):'GET',headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined,cache:'no-store'});if(res.status===401){location.replace('/login?next=shop');throw Error('Войдите в Murr ещё раз.')} let info;try{info=await res.json()}catch{throw Error('Не удалось загрузить данные. Обновите страницу.')}if(!res.ok)throw Object.assign(Error(info.error||'Повторите попытку.'),{status:res.status});
 const prev=JSON.stringify([plans,sections,fx.rates,cur()]);me=info;if(info.fx)fx=info.fx;sections=info.sections||[];
 if(info.plans){plans=info.plans.filter(p=>p.available!==false);cart=cart.filter(it=>get(it.id)&&!get(it.id).inquiry).map(it=>({id:it.id,qty:Math.min(get(it.id).max,Math.max(get(it.id).min,it.qty))}));if(prev!==JSON.stringify([plans,sections,fx.rates,cur()]))catalog()}
 currencies();helpBadge(info.unread||0);mailBadge(info.inbox||0);
 const manage=$('#manage'),logout=$('#ownerout');
 manage.hidden=!info.admin;if(info.admin)manage.href='/admin';else if(manage.hasAttribute?.('href'))manage.removeAttribute('href');
 if(logout)logout.hidden=!info.admin;return info}
async function ask(url,data){const res=await fetch('/api/'+url,{method:data?'POST':'GET',headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined,cache:'no-store'});let info;try{info=await res.json()}catch{throw Error('Не удалось загрузить данные. Обновите страницу.')}if(!res.ok)throw Object.assign(Error(info.error||'Повторите попытку.'),{status:res.status});return info}
function currencies(){const el=$('#currency'),list=Object.keys(fx.rates);el.parentElement.hidden=list.length<2;el.innerHTML=list.map(c=>'<option value="'+c+'"'+(c===cur()?' selected':'')+'>'+({USD:'$ USD',EUR:'€ EUR',RUB:'₽ RUB'})[c]+'</option>').join('')}
function helpBadge(n){n=n||(memory('murr-hello')==='new'&&me&&!me.admin?1:0);const el=$('#nhelp');el.hidden=!n;el.textContent=n;$('#help').hidden=!me||me.admin}
function mailBadge(n){if(me)me.inbox=n;const el=$('#nmail');el.hidden=!n;el.textContent=n;$('.user').setAttribute('aria-label','Личный кабинет'+(n?', новых сообщений: '+n:''))}
function flash(text){const el=$('#msg');if(!d.open||!el)return notify(text);el.hidden=false;el.textContent=text;el.classList.add('fine');el.scrollIntoView({block:'nearest'})}
const storageKey=()=>me?'murr-bag-'+me.email:null;
function state(){
 if(me){try{sessionStorage.setItem(storageKey(),JSON.stringify(cart))}catch{}}
 for(const [el,n] of [[$('#nbag'),cart.length],[$('#nfav'),me?.favorites?.filter(get).length||0]]){el.hidden=n===0;el.textContent=n}
}
const param=(key,id)=>\`data-a="\${key}" data-id="\${esc(id)}"\`;
function like(id){const active=me?.favorites.includes(id)||false;return \`<button class="round like" \${param('like',id)} aria-pressed="\${active}" aria-label="\${active?'Убрать из избранного':'В избранное'} · \${esc(get(id).name)}">\${ic('heart')}</button>\`}
function ad(p,small=false){if(p.inquiry)return \`<button class="btn \${small?'':'dark full'}" \${param('payplan',p.id)} aria-label="Купить · \${esc(p.name)}">Купить</button>\`;const inside=cart.some(it=>it.id===p.id);return \`<button class="btn \${inside?'incart ':''}\${small?'':'dark full'}" \${param('add',p.id)} aria-label="\${inside?'В корзине':'Купить'} · \${esc(p.name)}">\${inside?ic('tick'):small?'':ic('bag')}\${inside?'В корзине':'Купить'}</button>\`}
const firstPrice=p=>p.inquiry?p.tiers[0].amount:p.price;
const quotePrice=p=>p.tiers[0].name+(p.regular?' · продление ':' · ')+fmt(firstPrice(p));
const price=p=>p.inquiry?'<div class="price by-request">'+quotePrice(p)+(p.regular?'<small class="first-payment">Первый платёж '+fmt(p.tiers[0].first)+'</small>':'')+'</div>':\`<div class="price">\${fmt(p.price)}<small>\${p.period==='once'?(p.max>1?'за штуку':''):p.max>1?'за место':'/ мес.'}</small></div>\`;
const details=p=>\`\${p.features.length?\`<ul class="features">\${p.features.map(x=>\`<li>\${ic('tick')}\${esc(x)}</li>\`).join('')}</ul>\`:''}\`;
const empty=(icon,title,sub,button='К каталогу',action='back')=>\`<section class="empty">\${ic(icon)}<h3>\${title}</h3><span>\${sub}</span><button class="btn outline" data-a="\${action}">\${button}</button></section>\`;
function planLink(p){
 const slug={cp:'pro',cm:'max',cu:'ultra'}[p.id];
 return p.brand==='claude'&&p.period==='month'&&p.min===1&&typeof slug==='string'?'<a class="plan-link" href="/claude/'+slug+'">Обзор тарифа</a>':'';
}
function searchAliases(p){
 const names=p.brand?.includes('chatgpt')?['chatgpt','чатгпт','чат гпт','gpt','гпт']:p.brand?.includes('claude')?['claude','клод','клауд']:[];
 return names.map(name=>p.service?'оплата '+name+' оплата подписки '+name:name).join(' ');
}
const comparePrices=selected=>paymentCompare(plans,fmt,esc,selected,n=>unit(n),n=>show(n,cur()));
let chosenTier='';
function catalog(){
 if(!storefront){
  const host=$('#compare');
  if(host&&plans.length)host.innerHTML=comparePrices(chosenTier||host.dataset?.planName);
  // Price-list fallback is USD. Use the same per-item conversion as checkout.
  for(const node of $$('.store-page [data-usd]'))node.textContent=fmt(Number(node.dataset.usd),Number(node.dataset.qty||1));
  return;
 }
 const proButton=$('#quickPro'),pro=get('pay-claude')?.tiers?.find(t=>t.name==='Pro');
 if(proButton){proButton.hidden=!pro;proButton.textContent=pro?'Claude Pro на своём аккаунте — '+fmt(pro.amount)+' за месяц ↗':''}
 const q=$('#query').value.trim().toLowerCase().replace(/\\s+/g,' ');
 const shown=sections.filter(c=>plans.some(p=>p.section===c.id));
 if(branch!=='all'&&!shown.some(c=>c.id===branch))branch='all';
 $('.filters').innerHTML=shown.length?[{id:'all',name:'Все'},...shown].map(c=>\`<button \${param('filter',c.id)} class="\${c.id===branch?'active':''}" aria-pressed="\${c.id===branch}">\${esc(c.name)}</button>\`).join(''):'';
 $('#catalog h2').textContent=plans.length&&plans.every(p=>p.brand==='claude')?'Тарифы Claude':plans.some(p=>p.inquiry)?'Подписки и оплата':'Каталог';
 let data=plans.filter(p=>(branch==='all'||p.section===branch)&&[p.name,p.note,p.body,companies[p.brand]?.label||'',companies[p.brand]?.vendor||'',searchAliases(p),...p.features].join(' ').toLowerCase().includes(q));
 if(sort)data.sort((a,b)=>(firstPrice(a)-firstPrice(b))*(sort===1?1:-1));
 $('#cards').innerHTML=data.slice(0,expanded||q?data.length:9).map((p,i)=>\`<article class="card \${esc(p.id)}" style="--delay:\${Math.min(.24,i*.05)}s">\${p.image?\`<img class="cover" src="\${esc(p.image)}" alt="\${esc(p.name)}" loading="lazy">\`:productArt(p)}\${like(p.id)}<h3><button \${param('detail',p.id)}>\${esc(p.name)}</button></h3><p>\${esc(p.note)}</p>\${planLink(p)}\${protection(p)}<div class="foot">\${price(p)}\${ad(p,true)}</div></article>\`).join('')||empty('search','Ничего не нашлось','Попробуйте другое название или снимите фильтры.','Сбросить фильтры','reset');
 if(!plans.length)$('#cards').innerHTML=empty('bag','В каталоге пока пусто','Загляните позже.','Обновить','reload');
 $('[data-a="compare"]').hidden=plans.length<2;
 $('.extra').hidden=data.length<=9||!!q;
 $('#more').innerHTML=(expanded?'Свернуть':'Показать все ('+data.length+')')+ic('down');
 $('#sortbtn').classList.toggle('on',sort>0);$('#sortmenu').innerHTML=textsort.map((v,i)=>\`<button \${param('order',i)}>\${v}\${sort===i?ic('tick'):''}</button>\`).join('');
}
function refresh(){state();if(!storefront)return;$$('#cards .card').forEach(el=>{const p=get(el.querySelector('h3 button').dataset.id);el.querySelector('.like').outerHTML=like(p.id);el.querySelector('.foot button').outerHTML=ad(p,true)})}
function notify(text){if(alarm.open){const e=$('#almsg');e.hidden=false;e.textContent=text;return}const t=$('.toast');if(d.open){let e=$('#msg');if(e){e.hidden=false;e.textContent=text;e.scrollIntoView({block:'nearest'});return}}t.textContent=text;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),3000)}
const link=(address,label,cls='plainlink')=>\`<a href="\${address}" target="_blank" rel="noopener noreferrer" class="\${cls}">\${label}</a>\`;
function panel(which,title,html,size=''){
 if(!d.open)ref=document.activeElement;
 const top=d.scrollTop,same=mode===which&&d.open;
 mode=which;d.className=size;box.innerHTML=\`<div class="panel-top"><h2 id="dtitle">\${title}</h2><button class="round" data-a="close" aria-label="Закрыть" autofocus>\${ic('x')}</button></div><div class="panel-body">\${html}<div id="msg" class="error" role="alert" hidden></div></div>\`;
 if(!d.open)d.showModal();
 d.scrollTop=same?top:0;
}
function detail(id){
 const p=get(id);if(!p){if(d.open)d.close();return notify('Этот товар больше недоступен')}
 itemId=id;const maker=companies[p.brand];
 const alt=p.service&&plans.find(v=>v.service===p.service&&v.regular!==p.regular);
 const recommend=p.service?\`<p class="recommend">\${p.regular?'Продление дешевле первого месяца. Деньги списываются только после вашего подтверждения.':'Планируете продлевать подписку? Сравните цены на три месяца и условия замены.'}\${alt?\` <button class="plainlink" \${param('detail',alt.id)}>\${p.regular?'Посмотреть разовую оплату':'Посмотреть регулярную оплату'} ↗</button>\`:''}</p>\`:'';
 panel('detail',esc(p.name),\`<div class="hero-cover">\${p.image?\`<img class="cover big" src="\${esc(p.image)}" alt="">\`:productArt(p,'cover big')}\${like(p.id)}</div>\${p.note?\`<p class="text">\${esc(p.note)}</p>\`:''}\${protection(p,true)}\${protection(p)&&comparePrices(p.id)?'<button class="btn outline full" '+param('howcompare',p.id)+'>Сравнить способы оплаты</button>':''}<div class="pair pricebox">\${price(p)}<small>\${p.inquiry?'В чате Murr':p.period==='once'?'Разовая покупка':p.max>1?'В месяц'+(p.min>1?', от '+p.min+' мест':', за место'):'Один месяц'}</small></div>\${tierTable(p,fmt,esc)}\${p.inquiry?ad(p):""}\${p.body?\`<p class="text long">\${esc(p.body)}</p>\`:''}\${details(p)}\${recommend}\${p.auto?\`<p class="note">\${me?.orders.some(o=>o.status==='issued'&&o.items.some(i=>i.auto&&i.id===p.id))?'Вы уже купили этот товар. Он лежит в кабинете, в разделе «Заказы».':'Откроется в кабинете сразу после оплаты, ждать оператора не нужно.'}</p>\`:''}\${p.inquiry?"":ad(p)}\${maker?link(maker.site,'Тарифы на сайте '+maker.label,'btn outline full'):''}<button class="btn full" \${plans.length<2?'hidden':''} \${param('vs',p.id)}>\${ic('compare')}Сравнить с другим</button><p class="hint">\${p.inquiry?'Выберите СБП или заявку в USDT. Перед переводом оператор подтвердит итог в чате Murr.':'Заказ оплачивается с баланса аккаунта Murr.'}\${maker?' Цена на сайте '+maker.vendor+' может отличаться.':''}</p>\`)
}
function compareMenu(pay){
 if(!comparePrices(chosenTier))return '';
 return '<div class="compare-nav"><button data-a="howcompare" aria-pressed="'+pay+'">Способы оплаты</button><button data-a="products" aria-pressed="'+(!pay)+'">Товары</button></div>';
}
function paymentPanel(selected){
 const html=comparePrices(selected);
 if(!html)return comparison();
 track('compare');
 panel('paycompare','Сравнение',compareMenu(true)+html,'big');
 chosenTier=box.querySelector?.('[data-pay-tier]')?.value||selected;
}
function alternatives(product){
 const other=plans.filter(p=>p.id!==product.id);
 return other.find(p=>product.service&&product.service===p.service&&p.regular!==product.regular)
  ||other.find(p=>product.brand==='chatgpt'&&p.service==='ChatGPT'&&p.regular)
  ||other.find(p=>p.brand===product.brand&&p.period===product.period)
  ||other.find(p=>p.period===product.period)||other[0];
}
function comparison(){
 if(plans.length<2)return notify('Для сравнения нужны два товара.');
 track('compare');
 if(!get(duo[0])||!get(duo[1])||duo[0]===duo[1]){
  const first=get('cp')||plans.find(p=>p.period==='month')||plans[0];
  duo=[first.id,alternatives(first).id];
 }
 let html=duo.map((id,i)=>{const p=get(id);return \`<section>\${mark(p)}<div class="selectBox"><select aria-label="Тариф \${i+1}" data-side="\${i}">\${plans.map(v=>\`<option value="\${v.id}" \${v.id===id?'selected':''} \${v.id===duo[1-i]?'disabled':''}>\${esc(v.name)}</option>\`).join('')}</select>\${ic('down')}</div><h3>\${esc(p.name)}</h3>\${price(p)}<div>\${protection(p)}</div><p class="hint">\${esc(p.note)}</p><div>\${tierTable(p,fmt,esc)}\${details(p)}</div><button class="btn dark" \${param('detail',p.id)}>Подробнее</button></section>\`}).join('');
 panel('compare','Сравнение',compareMenu(false)+\`<p class="hint" style="margin-bottom:20px">Выберите два товара. В карточках можно посмотреть все условия.</p><div class="compare-grid">\${html}</div>\`,'big')
}
function rows(edit){return cart.map(it=>{const p=get(it.id);return \`<div class="row">\${mark(p)}<div class="sp"><b>\${esc(p.name)}</b><small>\${p.max>1?it.qty+' × '+fmt(p.price):term(p)}</small>\${edit&&p.max>1?\`<div class="qty"><button \${param('minus',p.id)} \${it.qty<=p.min?'disabled':''} aria-label="Уменьшить количество">−</button><span>\${it.qty}</span><button aria-label="Увеличить количество" \${param('plus',p.id)} \${it.qty>=p.max?'disabled':''}>+</button></div>\`:''}</div><strong>\${fmt(p.price,it.qty)}</strong>\${edit?\`<button class="round" \${param('remove',p.id)} aria-label="Удалить \${esc(p.name)}">\${ic('trash')}</button>\`:''}</div>\`}).join('')+\`<div class="total">\${cart.every(it=>get(it.id).period==='month')?'За месяц':'Итого'}<b>\${show(shownSum(cart),cur())}</b></div>\`}
function bag(){
 panel('cart','Корзина',cart.length?rows(true)+\`<p class="note">\${me&&!me.account&&!me.admin?'Для покупки нужна регистрация. ':''}Заказ оплачивается с баланса Murr. Пополнить его можно через СБП или в USDT.</p><button class="btn accent full" data-a="checkout">К оформлению</button><button class="btn full" data-a="close">Продолжить выбор</button>\${[...new Set(cart.map(i=>get(i.id).brand))].filter(k=>companies[k]).map(k=>link(companies[k].site,'Тарифы на сайте '+companies[k].label,'btn outline full')).join('')}\`:empty('bag','Корзина пока пуста','Добавьте подписку, чтобы рассчитать сумму за месяц.'),'side');
}
const usdt=n=>n.toLocaleString('ru-RU',{minimumFractionDigits:n%1?2:0,maximumFractionDigits:2})+' USDT';
const cents=n=>Math.round(n*100);
${createUsdtFlow.toString()}
const usdtFlow=createUsdtFlow();
const legal=\`<p class="hint">Оформляя заказ, вы принимаете <a class="plainlink" href="/terms" target="_blank" rel="noopener">Пользовательское соглашение</a> и <a class="plainlink" href="/privacy" target="_blank" rel="noopener">Политику конфиденциальности</a>.</p>\`;
// What the order takes from the balance and what is there now. Short of money, the buyer is sent to support.
function funds(total,from='cart'){
 const lack=cents(total)-cents(me.balance);
 return \`<div class="funds"><div class="pair"><span>К списанию с баланса</span><b>\${usdt(total)}</b></div><div class="pair"><span>На балансе</span><b>\${usdt(me.balance)}</b></div></div>\${lack>0?\`<div class="note">Не хватает \${usdt(lack/100)}. После пополнения подтвердите заказ.</div>\${usdtFlow.rub(1)?'<button class="btn accent full" '+param('topup',from)+'>Оплатить '+usdtFlow.roubles(usdtFlow.rub(lack/100))+'</button>':'<button class="btn accent full" '+param('sbpquote',from)+'>СБП через поддержку</button>'}<button class="btn outline full" \${param("usdt",from)}>Запросить оплату в USDT</button>\`:''}\`
}
function checkout(){
 if(!me)return noauth();
 if(!cart.length)return bag();
 track('checkout');
 if(!me.account&&!me.admin)return panel('checkout','Оформление',rows(false)+\`<div class="note">Для оплаты через СБП или в USDT нужен аккаунт Murr. После входа вы вернётесь к этой корзине и увидите сумму к пополнению.</div><button class="btn accent full" data-a="join">Войти или создать аккаунт</button><button class="btn full" data-a="cart">Вернуться в корзину</button>\`,'side');
 const total=sum(cart),enough=me.admin||cents(me.balance)>=cents(total);
 panel('checkout','Оформление',rows(false)+(me.admin?\`<div class="note">Вы вошли как администратор. Заявка создаётся без списания с баланса.</div>\`:funds(total))+(enough?\`<button class="btn accent full" data-a="submit">\${me.admin?'Создать заявку':'Оплатить с баланса'}</button>\${legal}\`:'')+\`<button class="btn full" data-a="cart">Вернуться в корзину</button>\`,'side')
}
// An old ChatGPT payment reused the ID now reserved for a new subscription.
// Only the follow-up action uses today's product. Retain the original receipt.
function currentProduct(it){
 return get(it.id==='chatgpt'&&/оплат/i.test(it.name)?'pay-chatgpt':it.id);
}
function reorderItems(o,monthly=false){
 const items=[];
 for(const it of o.items){
  const p=currentProduct(it);
  if(!p||p.inquiry||monthly&&p.period!=='month')continue;
  items.push({id:p.id,qty:Math.min(p.max,Math.max(p.min,it.qty))});
 }
 return items;
}
function orderActions(o){
 const button=(action,id,label)=>'<button class="btn outline" '+param(action,id)+'>'+esc(label)+'</button>';
 if(o.status==='new'||o.status==='working')return button('cancel',o.id,'Отменить');
 if(o.items[0].auto)return '';
 const products=o.items.map(currentProduct).filter(Boolean);
 const quotes=[...new Set(products.filter(p=>p.inquiry))];
 const priced=products.filter(p=>!p.inquiry);
 const renew=o.status==='issued'&&me.account&&priced.some(p=>p.period==='month');
 return (priced.length?(renew?button('renew',o.id,'Продлить'):button('repeat',o.id,'В корзину')):'')+
   quotes.map(p=>button('quote',p.id,products.length>1?'Уточнить цену · '+p.name:'Уточнить цену')).join('');
}
// Renewal: the same plans at today's prices, paid from the balance and linked to the order they continue.
function renew(id){
 const o=me.orders.find(x=>x.id===id);if(!o)return;
 const items=reorderItems(o,true);
 if(!items.length)return notify('Этот товар больше недоступен.');
 const total=sum(items),enough=cents(me.balance)>=cents(total);
 extend={id,items};pending='';
 const regular=get('pay-claude-regular');
 const byId={cp:'Pro',cm:'Max',cu:'Ultra',ts:'Team Standard',tp:'Team Premium'};
 const tiers=items.map(it=>regular?.tiers?.find(t=>t.name.split(' · ')[0]===byId[it.id]));
 const rates=tiers.every(Boolean)?'<div class="replacement"><div><b>Регулярное продление через поддержку</b><p>'+tiers.map((t,i)=>esc(t.name.split(' · ')[0])+' — '+fmt(t.amount,items[i].qty)+' в месяц'+(items[i].qty>1?' за '+items[i].qty+' мест':'')).join('<br>')+'</p>Бесплатная замена при блокировке действует только при регулярных продлениях этого аккаунта через Murr. Уточните условия и сумму у поддержки до оплаты.</div></div><button class="btn accent full" '+param('renewchat',regular.id)+'>Обсудить продление</button>'+(tiers.length===1?'<button class="btn outline full" '+param('usdtRenew',regular.id)+'>Продление через USDT</button>':'')+'<p class="hint">Или продлите с баланса по полной цене. Один платёж не даёт права на замену.</p>':'';
 if(rates)chosenTier=tiers.length===1?'Claude '+tiers[0].name.split(' · ')[0]:'';
 panel('renew','Продление подписки',rates+items.map(it=>{const p=get(it.id);return \`<div class="row">\${mark(p)}<div class="sp"><b>\${esc(p.name)}</b><small>\${p.max>1?it.qty+' × '+fmt(p.price):term(p)}</small></div><strong>\${fmt(p.price,it.qty)}</strong></div>\`}).join('')+funds(total,'extend')+(enough?\`<button class="btn accent full" data-a="renewgo">Продлить за \${usdt(total)}</button>\${legal}\`:'')+\`<button class="btn full" data-a="user">К заказам</button>\`,'side')
}
function noauth(){panel('err','Кабинет',empty('user','Нет связи с кабинетом','Проверьте соединение и повторите вход.','Обновить','retry'),'side')}
const statusName={new:'Новая заявка',working:'В работе',issued:'Выдано',cancelled:'Отменено'};
const num=o=>o.id.slice(0,8).toUpperCase();
const when=t=>t?new Date(t).toLocaleString('ru-RU',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}):'Время не указано';
const paid=(o,it)=>show(Math.round((it.shown??it.price)*100)*it.qty/100,o.currency||'USD');
function steps(o){
 const done=new Map(o.history.map(h=>[h.status,h.at]));
 const path=o.status==='cancelled'?['new',...(done.has('working')?['working']:[]),'cancelled']:['new','working','issued'];
 return \`<ol class="steps">\${path.map(k=>\`<li class="\${done.has(k)?'done':''} \${k}"><i></i><span>\${statusName[k]}</span><small>\${done.has(k)?when(done.get(k)):'Ожидается'}</small></li>\`).join('')}</ol>\`
}
// Asked once, at sign-up, in the profile and in the account window.
const heardField=\`<label class="fld ask"><span>Впервые у нас? Расскажите, откуда о нас узнали (необязательно)</span><select id="aheard"><option value="">Выберите вариант</option>${Object.entries(HEARD).map(([key,[title]])=>`<option value="${key}">${title}</option>`).join("")}</select></label>\`;
function profile(){
 const acc=me.account;
 if(me.admin)return \`<p class="text">Вы вошли как администратор магазина. Аккаунт покупателя для этого не нужен.</p>\`;
 if(!acc)return \`<p class="text">Покупать можно только с аккаунтом. Он сохраняет заказы, чеки и переписку с магазином и открывает их с любого устройства. Придумайте логин и пароль или войдите.</p><label class="fld"><span>Логин</span><input id="alogin" autocomplete="username" maxlength="32" autocapitalize="none" spellcheck="false" placeholder="Латиница и цифры, от 3 знаков"></label><label class="fld"><span>Пароль</span><input id="apass" type="password" autocomplete="current-password" maxlength="128" placeholder="От 8 знаков"></label><button class="btn accent full" data-a="signin">Войти</button>\${heardField}<button class="btn outline full" data-a="signup">Создать аккаунт</button><p class="hint">Создавая аккаунт, вы принимаете <a class="plainlink" href="/terms" target="_blank" rel="noopener">Пользовательское соглашение</a> и <a class="plainlink" href="/privacy" target="_blank" rel="noopener">Политику конфиденциальности</a>.</p><p class="hint">Если забудете пароль, напишите в поддержку или на почту <a class="plainlink" href="mailto:support@murr.ac">support@murr.ac</a>, и мы выдадим новый.</p>\`;
 const kinds={topup:'Пополнение',order:'Оплата заказа',refund:'Возврат',adjust:'Корректировка'};
 const wallet=\`<div class="funds"><div class="pair"><span>Баланс</span><b>\${usdt(me.balance)}</b></div>\${cur()==='USD'?'':\`<div class="pair"><span>По текущему курсу</span><span>≈ \${fmt(me.balance)}</span></div>\`}</div>\${usdtFlow.rub(1)?'<button class="btn accent full" '+param('topup','profile')+'>Пополнить по СБП</button><p class="hint">До 10 000 ₽ за один раз. Чтобы пополнить на большую сумму, пополните ещё раз.</p>':''}<button class="btn outline full" data-a="support">Пополнить через поддержку</button><details class="ledger" data-private><summary>История баланса · \${me.ledger.length}</summary>\${me.ledger.map(l=>\`<div class="row"><div class="sp">\${kinds[l.kind]}\${l.note?' · '+esc(l.note):''}<small>\${when(l.created)}\${l.order?' · № '+l.order.slice(0,8).toUpperCase():''}</small></div><b class="\${l.amount>0?'plus':''}">\${l.amount>0?'+':'−'}\${usdt(Math.abs(l.amount))}</b></div>\`).join('')||'<p class="hint">Операций пока нет.</p>'}</details><h3>Профиль</h3>\`;
 return wallet+\`<div id="vibeFolio" class="note" data-private hidden></div><label class="fld"><span>Логин</span><input value="\${esc(acc.login)}" disabled></label><label class="fld"><span>Имя</span><input id="pname" maxlength="60" value="\${esc(acc.name)}" placeholder="Как к вам обращаться"></label><label class="fld"><span>Контакт для связи</span><input id="pcontact" maxlength="80" value="\${esc(acc.contact)}" placeholder="Telegram или почта"></label><button class="btn dark full" data-a="saveprofile">Сохранить профиль</button><h3>Чеки об оплате</h3><div id="slips" class="goods" data-private></div><button class="btn outline full" data-a="slippick">\${ic('plus')}<span id="sliptext">Загрузить чек в PDF</span></button><input type="file" id="slipfile" accept="application/pdf,.pdf" multiple hidden><p class="hint">PDF до 5 МБ. Чеки видите только вы и магазин. Номер карты целиком и документы присылать не нужно.</p><h3>Уведомления</h3>\${ways()}<h3>Смена пароля</h3><label class="fld"><span>Текущий пароль</span><input id="pold" type="password" autocomplete="current-password" maxlength="128"></label><label class="fld"><span>Новый пароль</span><input id="pnew" type="password" autocomplete="new-password" maxlength="128" placeholder="От 8 знаков"></label><button class="btn outline full" data-a="newpass">Изменить пароль</button><button class="btn full" data-a="signout">Выйти из аккаунта</button>\`
}
function account(view='user'){
 if(!me)return noauth();
 const acc=me.account,who=acc?acc.name||acc.login:me.admin?'Администратор':'Гость';
 const tab=\`\${me.admin?'<a class="btn outline manage-link" href="/admin">'+ic('manage')+'Управление магазином</a>':''}<div class="row" style="padding-top:2px">\${ic('user')}<div class="sp" data-private><b>\${esc(who)}</b><small>\${acc?'Логин '+esc(acc.login):me.admin?'Владелец магазина':'Без аккаунта'}</small></div>\${acc?\`<button class="wallet" data-a="profile" aria-label="Баланс">\${usdt(me.balance)}</button>\`:''}</div><div class="tabs"><button class="\${view==='user'?'active':''}" data-a="user">Заказы · \${me.orders.length}</button>\${acc?\`<button class="\${view==='messages'?'active':''}" data-a="messages">Сообщения\${me.inbox?' · '+me.inbox:''}</button>\`:''}<button class="\${view==='saved'?'active':''}" data-a="saved">Избранное · \${me.favorites.filter(get).length}</button><button class="\${view==='profile'?'active':''}" data-a="profile">Профиль</button></div>\`;
 const invite=!acc&&!me.admin&&view!=='profile'?'<button class="btn accent full" data-a="newaccount">Создать аккаунт</button><button class="btn outline full" data-a="oldaccount">Войти</button>':'';
 const entries=view==='messages'?letters():view==='profile'?profile():view==='saved'?me.favorites.map(id=>get(id)).filter(Boolean).map(p=>\`<div class="row">\${mark(p)}<button class="sp" style="text-align:left" \${param('detail',p.id)}><b>\${esc(p.name)}</b><small>\${p.inquiry?quotePrice(p):fmt(p.price)+(p.period==='once'?'':' в месяц')}</small></button>\${like(p.id)}</div>\`).join('')||empty('heart','Список пока пуст','Сохраняйте товары сердечком на карточке.'):(!acc&&!me.admin&&me.orders.length?\`<div class="note">Заказы привязаны к этому браузеру. <button class="plainlink" data-a="profile">Создайте аккаунт</button>, чтобы видеть их с любого устройства.</div>\`:'')+(acc&&me.orders.length&&!me.reach.telegram&&me.reach.bot?\`<a class="btn outline full tglink" target="_blank" rel="noopener">\${ic('chat')}Следить за заказом в Telegram</a>\`:'')+me.orders.map(o=>\`<article class="order"><div class="pair"><b>№ \${num(o)}</b><span class="pill \${o.status}">\${statusName[o.status]}</span></div><small>\${new Date(o.created).toLocaleDateString('ru-RU')}\${o.paid?' · Оплачено с баланса':''}\${o.renews?' · Продление':''}</small>\${o.items.map(it=>\`<div class="row">\${mark(get(it.id))}<div class="sp">\${esc(it.name)}\${it.qty>1?' × '+it.qty:''}</div><b>\${paid(o,it)}</b></div>\${goods(it)}\`).join('')}\${o.items[0].auto?'':steps(o)}\${o.message&&o.message!=='Файлы и материалы лежат в этом заказе.'?\`<div class="delivery"><strong>Сообщение магазина</strong><p data-private>\${esc(o.message)}</p></div>\`:''}<div class="pair"><b>\${show(o.shown??o.total,o.currency||'USD')}</b><span class="order-actions"><button class="btn outline" \${param('receipt',o.id)}>Чек</button>\${orderActions(o)}</span></div></article>\`).join('')||empty('receipt','Заказов пока нет','Здесь появятся ваши заказы.');
 panel(view,'Личный кабинет',tab+invite+entries,'side');fillTelegram();if(view==='profile'&&acc)ask('receipts').then(out=>slipList(out.receipts)).catch(()=>{});
 const folio=view==='profile'&&acc&&$('#vibeFolio');
 if(folio)fetch('/api/vibe',{cache:'no-store',credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(info=>{
   if(folio.isConnected&&info?.registered&&/^[1-9][0-9]{5}$/.test(info.number)){
     folio.textContent='Талон вайбкодера · ВК-'+info.number;folio.hidden=false;
   }
 }).catch(()=>{});
 if(view==='profile'&&!acc&&!me.admin)track('auth')
}
// What an instant product hands over: files to download and the shop's own text. Links in the text open in a new tab.
const weight=n=>n<1048576?Math.max(1,Math.round(n/1024))+' КБ':(n/1048576).toLocaleString('ru-RU',{maximumFractionDigits:1})+' МБ';
// Payment receipts. Only this list is redrawn, so an unsaved name or contact stays in its field.
function slipList(list){
 const host=$('#slips');if(!host)return;
 host.innerHTML=list.map(r=>\`<a class="btn outline full" href="/api/receipts/\${r.id}" download>\${ic('receipt')}<span>\${esc(r.name)}<small>\${when(r.created)} · \${weight(r.size)}\${r.author==='shop'?' · добавил магазин':''}</small></span></a>\`).join('')
}
async function sendSlips(files){
 if(!files.length)return;
 let done=0;actionsBusy(true);
 try{
  for(const file of files){
   if(file.size>5*1048576)throw Error('Файл «'+file.name+'» больше 5 МБ.');
   if(!/\\.pdf$/i.test(file.name)&&file.type!=='application/pdf')throw Error('Файл «'+file.name+'» не PDF. Сохраните чек в банке как PDF.');
   $('#sliptext').textContent='Загружаем…';
   const res=await fetch('/api/receipts?name='+encodeURIComponent(file.name),{method:'POST',headers:{'Content-Type':'application/pdf'},body:file});
   const out=await res.json().catch(()=>({}));if(!res.ok)throw Error(out.error||'Не удалось загрузить чек. Попробуйте ещё раз.');
   done++;slipList(out.receipts)
  }
  notify(done>1?'Чеки загружены.':'Чек загружен.')
 }catch(e){notify(e.message)}
 finally{actionsBusy(false);if($('#slipfile')){$('#slipfile').value='';$('#sliptext').textContent='Загрузить чек в PDF'}}
}
const linked=t=>esc(t).replace(/https?:\\/\\/[^\\s<]+[^\\s<.,;:!?)]/g,u=>\`<a class="plainlink" href="\${u}" target="_blank" rel="noopener noreferrer">\${u}</a>\`);
const goods=it=>it.auto?\`<div class="goods" data-private>\${it.files.map(f=>\`<a class="btn outline full" href="/api/file/\${f.id}" download>\${ic('load')}<span>\${esc(f.name)}<small>\${weight(f.size)}</small></span></a>\`).join('')}\${it.gift?\`<p>\${linked(it.gift)}</p>\`:''}</div>\`:'';
function receipt(id){
 const o=me.orders.find(x=>x.id===id);if(!o)return;
 const c=o.currency||'USD';
 panel('receipt','Чек № '+num(o),\`<div class="receipt"><div class="pair"><b class="shop">Murr</b><span class="pill \${o.status}">\${statusName[o.status]}</span></div><dl><div><dt>Дата заказа</dt><dd>\${when(o.created)}</dd></div><div><dt>Покупатель</dt><dd data-private>\${esc(me.account?me.account.login:me.email)}</dd></div><div><dt>Способ оплаты</dt><dd>\${o.paid?'С баланса аккаунта':'Без списания с баланса'}</dd></div></dl>\${o.items.map(it=>\`<div class="row"><div class="sp"><b>\${esc(it.name)}</b><small>\${it.qty} × \${show(it.shown??it.price,c)}</small></div><b>\${paid(o,it)}</b></div>\`).join('')}<div class="total">Итого<b>\${show(o.shown??o.total,c)}</b></div><div class="pair sub"><span>В расчётной валюте</span><span>\${o.total.toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2})} USDT</span></div><h3>Выдача</h3>\${steps(o)}\${o.message?\`<div class="delivery"><strong>Сообщение магазина</strong><p data-private>\${esc(o.message)}</p></div>\`:''}<div class="pair sub"><span>Вопросы по заказу</span><a class="plainlink" href="mailto:support@murr.ac">support@murr.ac</a></div>\${o.paid?\`<p class="note">Оплачено с баланса: \${usdt(o.paid)}.</p>\`:''}</div><button class="btn dark full noprint" data-a="print">Распечатать или сохранить в PDF</button><button class="btn full noprint" data-a="user">К заказам</button>\`,'side')
}
const thread=()=>talking().messages.map(m=>\`<div class="msg \${m.author==='user'?'mine':'theirs'}\${m.corrected?' old':''}">\${m.bot?'<span class="bot">Автоматический помощник'+(m.corrected?' · уточнено оператором ниже':'')+'</span>':''}<p>\${esc(m.body)}</p><time>\${when(m.created)}</time></div>\`).join('')||(mode==='messages'?'<p class="hint">Сообщений пока нет. Когда по заказу понадобится верификация или уточнение, мы напишем сюда.</p>':'');
// The assistant's first words. They live in the page only: a visitor who never writes leaves no conversation in the shop's list.
const HELLO=['Здравствуйте! Рады видеть вас в Murr.','Здесь можно задать любой вопрос о тарифах, оплате или заказе, и мы ответим.'];
const greeting=()=>'<div class="msg theirs"><span class="bot">Автоматический помощник</span><p>'+HELLO.join(' ')+'</p></div>';
// Kept in this browser: nothing yet, then "new" while the greeting waits to be read, then "read".
function vanish(){const el=$('#hello');if(el.contains(document.activeElement))$('#help').focus({preventScroll:true});el.hidden=true;el.innerHTML='';el.classList.remove('bye')}
function hushed(){vanish();memory('murr-hello','read')}
function welcome(){
 if(!me||me.admin||memory('murr-hello'))return;
 if(me.account||me.orders.length)return memory('murr-hello','read');
 if(document.hidden||d.open||alarm.open||mode)return void setTimeout(welcome,3000);
 const el=$('#hello');memory('murr-hello','new');helpBadge(me.unread);
 el.hidden=false;el.innerHTML='<button class="hello-text" data-a="support">'+paw+'<span><b>Помощник Murr</b>'+HELLO.map(t=>'<span>'+t+'</span>').join('')+'</span></button><button class="hello-x" data-a="hushed" aria-label="Закрыть приветствие">'+ic('x')+'</button>';
 // It always leaves after six seconds, even under the pointer or a finger; the mark on the button stays.
 setTimeout(()=>{el.classList.add('bye');setTimeout(vanish,300)},6000)
}
// Two conversations share the same view: support, and the shop's messages in the account.
const talking=()=>mode==='messages'?mail:chat;
const letters=()=>\`\${usdtFlow.canReturn()?'<button class="btn outline full" data-a="checkfunds">Проверить баланс и продолжить</button>':''}<div class="chat" id="chat" data-private></div><label class="fld"><span>Сообщение магазину</span><textarea id="chatbox" rows="3" maxlength="1000" placeholder="Напишите ответ"></textarea></label><button class="btn accent full" data-a="sendmail">Отправить</button><p class="hint">Здесь магазин пишет вам по заказам и верификации. Отвечает человек, без автоматического помощника.</p>\${reachable()?'':'<p class="hint">Чтобы не пропустить сообщение, <button class="plainlink" data-a="alarm">включите уведомления</button>.</p>'}\`;
async function messages(){mail=await ask('messages?open=1');mailBadge(0);account('messages');redraw()}
function redraw(){const list=$('#chat');if(list){list.innerHTML=(mode==='support'?greeting():'')+thread();list.scrollTop=list.scrollHeight}}
async function support(){
 chat=await ask('support?open=1');hushed();helpBadge(0);track('support');
 panel('support','Поддержка',\`<div class="chat" id="chat" data-private></div><p class="hint" id="typing" hidden>Помощник печатает…</p><label class="fld"><span>Сообщение</span><textarea id="chatbox" rows="3" maxlength="1000" placeholder="Опишите вопрос"></textarea></label><button class="btn accent full" data-a="sendmsg">Отправить</button><p class="hint">Можно написать и на почту <a class="plainlink" href="mailto:support@murr.ac">support@murr.ac</a>.</p>\${chat.assistant?'<p class="hint">Сначала отвечает автоматический помощник. Сложные вопросы он передаёт оператору.</p>':''}\${me.account||me.admin?'':'<p class="hint">Переписка привязана к этому браузеру. Создайте аккаунт в профиле, чтобы не потерять её.</p>'}\`,'side');
 redraw()
}
async function say(){const el=$('#chatbox'),body=el.value.trim();if(!body)return;chat=await ask('support',{body});el.value='';redraw();if(chat.assistant)expectReply()}
// After a buyer writes, the assistant needs a few seconds. Look for its reply often, then fall back to the slow poll.
async function expectReply(){
 const mine=++awaited,had=chat.messages.length,line=()=>$('#typing');
 if(line())line().hidden=false;
 for(let i=0;i<12&&mine===awaited&&d.open&&mode==='support';i++){
  await new Promise(resolve=>setTimeout(resolve,2500));
  try{const fresh=await ask('support?open=1');if(fresh.messages.length>had){chat=fresh;redraw();break}}catch{}
 }
 if(mine===awaited&&line())line().hidden=true
}
setInterval(async()=>{
 if(document.hidden||!me||me.admin||working)return;
 const open=d.open&&mode==='support',reading=d.open&&mode==='messages';
 if(!open&&!reading&&++idle%4)return;
 if(reading){try{const fresh=await ask('messages?open=1');if(d.open&&mode==='messages'&&fresh.messages.at(-1)?.id!==mail.messages.at(-1)?.id){mail=fresh;redraw()}}catch{}return}
 try{const fresh=await ask('support'+(open?'?open=1':''));if(open){const mark=list=>JSON.stringify(list.map(m=>[m.id,m.body,m.corrected]));if(mark(fresh.messages)!==mark(chat.messages)){chat=fresh;redraw()}}else helpBadge(fresh.unread);mailBadge(fresh.inbox)}catch{}
},15000);
// ---- notifications: this browser through its push service, or the shop's bot in Telegram
const alarm=$('#alarm'),canPush='serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
const apple=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
let listening=false,tgUrl='',tgUntil=0;
const reachable=()=>listening||!!me?.reach?.telegram;
const memory=(key,value)=>{try{if(value===undefined)return localStorage.getItem(key)||'';localStorage.setItem(key,value)}catch{}return ''};
const pushable=()=>canPush&&!!me?.reach?.key&&Notification.permission!=='denied';
async function subscribe(hello){
 await navigator.serviceWorker.register('/sw.js');const reg=await navigator.serviceWorker.ready;
 const key=Uint8Array.from(atob(me.reach.key.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
 let sub=await reg.pushManager.getSubscription();
 const held=sub?.options?.applicationServerKey;
 if(held&&String(new Uint8Array(held))!==String(key)){await sub.unsubscribe();sub=null}
 if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
 const {endpoint,keys}=sub.toJSON();
 try{await ask('reach',{subscribe:{endpoint,keys},...(hello?{hello:true}:{})})}catch(e){if(e.status===400)await sub.unsubscribe();throw e}
 listening=true;memory('murr-push','on')
}
// A browser that already gave its permission signs up again by itself, for example after a new sign-in.
async function resume(){
 listening=false;
 if(me?.account&&pushable()&&Notification.permission==='granted'&&memory('murr-push')!=='off')try{await subscribe(false)}catch{}
}
async function silence(){
 listening=false;if(!canPush)return;
 const reg=await navigator.serviceWorker.getRegistration(),sub=await reg?.pushManager.getSubscription();
 if(sub){await ask('reach',{unsubscribe:sub.endpoint});return sub}
}
// The Telegram link holds a one-time code, so it is asked for when a button that needs it is on the screen.
async function fillTelegram(){
 const show=()=>$$('.tglink').forEach(a=>a.href=tgUrl);
 if(!$('.tglink'))return;
 if(tgUrl&&tgUntil>Date.now())return show();
 try{tgUrl=(await ask('reach',{telegram:true})).url;tgUntil=Date.now()+600000;show()}catch{$$('.tglink').forEach(a=>a.hidden=true)}
}
const ways=()=>\`<div class="ways"><div class="row"><div class="sp"><b>Этот браузер</b><small>\${listening?'Уведомления включены':!canPush?apple?'Добавьте сайт на экран «Домой», чтобы получать уведомления на iPhone':'Браузер не поддерживает уведомления':Notification.permission==='denied'?'Запрещены в настройках браузера':'Уведомления выключены'}</small></div>\${listening?'<button class="btn outline" data-a="pushoff">Выключить</button>':pushable()?'<button class="btn outline" data-a="pushon">Включить</button>':''}</div>\${me.reach.bot||me.reach.telegram?\`<div class="row"><div class="sp"><b>Telegram</b><small>\${me.reach.telegram?'Подключён, статусы заказов приходят в чат':'Бот пришлёт статус заказа и сообщения магазина'}</small></div>\${me.reach.telegram?'<button class="btn outline" data-a="tgoff">Отключить</button>':'<a class="btn outline tglink" target="_blank" rel="noopener">Следить в Telegram</a>'}</div>\`:''}</div>\`;
// The full-screen request. It is skipped once any channel works, and "not now" hides it for a day.
function remind(force=false){
 if(!me?.account||reachable()||(!force&&Number(memory('murr-later'))>Date.now()))return;
 const push=pushable(),bot=!!me.reach.bot;if(!push&&!bot)return;
 const denied=canPush&&Notification.permission==='denied';
 alarm.innerHTML=\`<div class="alarm">\${paw}<h2 id="altitle">ВКЛЮЧИ УВЕДОМЛЕНИЯ, ЧТОБ МЫ МОГЛИ СВЯЗАТЬСЯ С ТОБОЙ ПО АККАУНТУ</h2><p>Напишем, если по заказу нужна верификация, и сразу скажем, когда всё готово.</p>\${push?'<button class="btn accent" data-a="pushon">Включить уведомления</button>':\`<p>\${denied?'Уведомления этого сайта запрещены в настройках браузера. Подключите Telegram: бот пришлёт статус заказа туда.':apple?'На iPhone сайт не может присылать уведомления, пока его не добавили на экран «Домой». Проще следить за заказом в Telegram.':'Этот браузер не показывает уведомления сайтов. Следите за заказом в Telegram.'}</p>\`}\${bot?\`<a class="btn \${push?'light':'accent'} tglink" target="_blank" rel="noopener">Следить за заказом в Telegram</a>\`:''}<button class="btn later" data-a="later">Не сейчас</button><div id="almsg" class="error" role="alert" hidden></div></div>\`;
 if(!alarm.open)alarm.showModal();fillTelegram()
}
alarm.addEventListener('close',()=>{if(!reachable())memory('murr-later',String(Date.now()+86400000))});
function linkedUp(){if(me?.reach?.telegram&&alarm.open){alarm.close();flash('Telegram подключён. Статусы заказов придут в чат с ботом.')}}
// Opens the part of the cabinet a notification or a link from Telegram points at.
async function go(part){
 await initial;if(!me||!['orders','messages','profile','support'].includes(part))return;
 await api('me');if(alarm.open)alarm.close();
 if(part==='support')await support();else if(!me.account&&!me.admin)account('profile');
 else if(part==='messages'&&me.account)await messages();else account(part==='profile'?'profile':'user')
}
const studyLinks=${JSON.stringify(studyLinks)};
function follow(){
 const part=location.hash.slice(1);
 const [hash,productId,...rest]=part.split('/');
 if(me&&['vibe-register','vibe-login'].includes(part)){
   history.replaceState(null,'',location.pathname+location.search);
   if(me.admin)return notify('Для привязки талона нужен аккаунт покупателя.');
   if(!me.account)return usdtFlow.auth('vibe',part==='vibe-register');
   location.assign('/vibe?return=account');return
 }
 if(hash==='plan'&&!rest.length&&productId&&me){
   history.replaceState(null,'',location.pathname+location.search);
   const p=plans.find(p=>p.id===productId&&p.available!==false);
   if(!p)return notify('Этот тариф сейчас недоступен.');
   detail(p.id);if(d.open&&mode==='detail')track('product',p.id);return;
 }
 const guide=!rest.length&&studyLinks.find(s=>s.hash===hash);
 if(guide){
   if(!me)return;
   const p=plans.find(p=>p.period==='once'&&p.min===1&&p.max===1&&p.available&&(productId?p.id===productId:p.name===guide.name&&p.note===guide.note));
   history.replaceState(null,'',location.pathname+location.search);
   if(p)detail(p.id);else notify('Этот учебный PDF сейчас недоступен.');
   return;
 }
 if(!['orders','messages','profile','support'].includes(part))return;history.replaceState(null,'',location.pathname);go(part).catch(e=>notify(e.message))}
if(canPush)navigator.serviceWorker.addEventListener('message',e=>{if(e.data?.open)go(e.data.open).catch(err=>notify(err.message))});
window.addEventListener('hashchange',follow);
// ---- visits: tells the shop which steps are taken here. Nothing the visitor types is sent.
let reports=Promise.resolve(),lastStep='',lively=Date.now();
const tell=data=>fetch('/api/visit',{method:'POST',referrerPolicy:'origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),keepalive:true}).then(r=>r.ok?r.json():{});
${entrySignal.toString()}
async function arrival(restart=false){
 const entry=entrySignal(restart),read=make=>{try{return make()||''}catch{return ''}};
 let model='';try{model=(await navigator.userAgentData?.getHighEntropyValues(['model']))?.model||''}catch{}
 return {...entry,
  zone:read(()=>Intl.DateTimeFormat().resolvedOptions().timeZone),language:navigator.language||'',screen:screen.width+'×'+screen.height,touch:navigator.maxTouchPoints||0,model}
}
// One report at a time, so the steps keep their order. A session that has ended is opened again first.
function track(kind,detail=''){
 if(!me||me.admin||(kind!=='ping'&&kind+detail===lastStep))return;
 if(kind!=='ping')lastStep=kind+detail;
 if(['product','cart','checkout'].includes(kind))window.murrGoal?.(kind);
 reports=reports.then(async()=>{
  if(kind==='open')return tell(await arrival());
  if((await tell({kind,detail})).again){await tell(await arrival(true));if(kind!=='ping')await tell({kind,detail})}
 }).catch(()=>{})
}
// The screen recording belongs to the same session. Elements marked data-private and everything typed are hidden in it.
function film(){
 if(!me||me.admin||!window.murrRecorder)return;
 murrRecorder.start({ready:()=>reports,reopen:()=>reports=reports.then(async()=>tell(await arrival(true))).catch(()=>{})})
}
for(const sign of ['pointerdown','keydown','scroll'])addEventListener(sign,()=>{lively=Date.now()},{passive:true,capture:true});
setInterval(()=>{if(storefront&&!document.hidden&&Date.now()-lively<180000)track('ping')},30000);
document.addEventListener('visibilitychange',()=>{lively=Date.now();if(storefront)track('ping')});
function removeFilters(){branch='all';sort=0;expanded=false;$('#query').value='';$('#find').hidden=true;catalog()}
function closeSort(){if(!storefront)return;$('#sortmenu').hidden=true;$('#sortbtn').setAttribute('aria-expanded','false')}
function actionsBusy(b){working=b;$$('#panel button,#panel input,#panel textarea,#panel select').forEach(it=>it.disabled=b)}
function animateBag(){if(!matchMedia('(prefers-reduced-motion: reduce)').matches)$('.cart-header').animate([{transform:'scale(1)'},{transform:'scale(1.3) rotate(6deg)'},{transform:'scale(1)'}],{duration:380})}
async function run(btn){
 const {a,id}=btn.dataset;
 if(working)return;
 const change=()=>{pending='';refresh();bag()};
 switch(a){
 case 'menu':panel('menu','Меню','<div class="menu">'+${JSON.stringify(menuLinks)}+'<a href="/#catalog">Каталог</a><button data-a="saved">Избранное</button><button data-a="compare">Сравнение</button><button data-a="user">Личный кабинет</button>'+(me?.account?'<button data-a="messages">Сообщения'+(me.inbox?' · '+me.inbox:'')+'</button>':'')+'<button data-a="support">Поддержка</button></div>','side');break;
 case 'reload':location.reload();break;
 case 'user':case 'saved':case 'profile':await initial;await api('me');account(a);break;
 case 'messages':await initial;await api('me');if(me.account)await messages();else account('profile');break;
 case 'sendmail':{
  const body=$('#chatbox').value.trim();if(!body)break;
  actionsBusy(true);try{mail=await ask('messages',{body});$('#chatbox').value='';redraw()}finally{actionsBusy(false);$('#chatbox')?.focus()}break
 }
 case 'back':d.close();if(!storefront){location.assign('/#catalog');break}removeFilters();$('#catalog').scrollIntoView();break;
 case 'retry':try{await loadMe();account()}catch{notify('Не удалось подключиться. Попробуйте позже.')}break;
 case 'close':d.close();break;
 case 'detail':detail(id);if(d.open&&mode==='detail')track('product',id);break;
 case 'compare':case 'howcompare':await initial;paymentPanel(id||chosenTier);break;
 case 'products':comparison();break;
 case 'vs':if(!get(id))return;duo=[id,alternatives(get(id))?.id];comparison();break;
 case 'filter':branch=id;expanded=false;catalog();break;
 case 'reset':removeFilters();break;
 case 'search':$('#find').hidden=!$('#find').hidden;if(!$('#find').hidden)$('#query').focus();else{$('#query').value='';catalog()}break;
 case 'clear':$('#find').hidden=true;$('#query').value='';catalog();break;
 case 'order':sort=Number(id);catalog();break;
 case 'sort':$('#sortmenu').hidden=!$('#sortmenu').hidden;btn.setAttribute('aria-expanded',!$('#sortmenu').hidden);break;
 case 'more':expanded=!expanded;catalog();if(!expanded)$('#catalog').scrollIntoView();break;
 case 'like':{
  if(fbusy)return;
  await initial;if(!me)return noauth();fbusy=true;
  const fav=me.favorites.includes(id);if(!fav)burst(btn);
  try{await api('favorites',{favorites:fav?me.favorites.filter(k=>k!==id):[...me.favorites,id]});refresh();if(d.open&&mode==='saved')account('saved');else if(d.open&&mode==='detail')detail(itemId);else notify(fav?'Удалено из избранного':'Сохранено в избранном')}finally{fbusy=false}break
 }
 case 'renewchat':case 'quote':{
   const p=get(id);if(!p?.inquiry)return notify('Обновите каталог, условия изменились.');
   await support();
   if(mode==='support'){
     const field=$('#chatbox');
     const service=p.service||(p.brand==='chatgpt'?'ChatGPT':'');
     const tier=p.tiers?.find(t=>chosenTier===service+' '+t.name.split(' · ')[0])?.name.split(' · ')[0];
     if(!field.value)field.value=a==='renewchat'?'Здравствуйте! Хочу согласовать регулярное продление Claude '+(tier||'')+' на моём аккаунте. Подскажите полную сумму и порядок оплаты.':p.service?'Здравствуйте! Интересует «'+p.name+'». Подскажите полную сумму и порядок оплаты. '+(tier?'Тариф — '+tier+'. ':'')+'Понимаю, что для расчёта нужна страна выставления счёта.':'Здравствуйте! Хочу оформить «'+p.name+'»'+(tier?' ('+tier+')':'')+'. Подтвердите стоимость и подскажите, что нужно для оформления.';
     field.focus();
   }
   break
 }
 case 'add':await initial;if(get(id)?.inquiry)return detail(id);if(!get(id))return notify('Этот товар больше недоступен');if(!cart.some(i=>i.id===id)){cart.push({id,qty:get(id).min});pending='';track('cart',id)}animateBag();refresh();bag();break;
 case 'cart':await initial;bag();break;
 case 'remove':cart=cart.filter(it=>it.id!==id);change();break;
 case 'plus':case 'minus':{let it=cart.find(x=>x.id===id);it.qty=Math.min(get(id).max,Math.max(get(id).min,it.qty+(a==='plus'?1:-1)));change();break}
 case 'checkout':await api('me');checkout();break;
 case 'submit':{
  if(!cart.length||!me)return;
  if(!pending)pending=crypto.randomUUID();
  actionsBusy(true);
  try{await api('orders',{requestId:pending,items:cart,method:pay,total:sum(cart),currency:cur(),shown:shownSum(cart)});if(!me.admin)window.murrGoal?.('order');const quick=cart.some(it=>get(it.id).auto),slow=cart.some(it=>!get(it.id).auto),got=quick?me.orders.find(o=>o.items[0].auto):null;cart=[];pending='';refresh();panel('success','Заказ сохранён',\`<div class="empty">\${ic('tick')}<h3>Заказ оформлен</h3><span>\${me.admin?'Заявка создана без списания с баланса.':'Стоимость списана с баланса. '+(quick?'Покупка уже открыта, она останется в кабинете, в разделе «Заказы». ':'')+(slow?'Статус '+(quick?'второго ':'')+'заказа виден в кабинете. Если понадобится верификация или уточнение, мы напишем в «Сообщения».':'')}</span>\${got?got.items.map(goods).join(''):''}<button class="btn accent" data-a="user">Мои заказы</button><button class="btn" data-a="back">Вернуться в каталог</button></div>\`);remind(true)}
  catch(e){if(e.status===402){pending='';await api('me');checkout();notify(e.message)}else if(e.status===409){pending='';await api('me');refresh();bag();notify('Условия заказа изменились. Проверьте сумму в корзине.')}else throw e}
  finally{actionsBusy(false)}break
 }
 case 'cancel':actionsBusy(true);try{await api('cancel',{id});account()}finally{actionsBusy(false)}break;
 case 'repeat':{
  const o=me.orders.find(o=>o.id===id);if(!o)return;
  const items=reorderItems(o);
  if(!items.length)return account();
  for(const item of items)if(!cart.some(i=>i.id===item.id))cart.push(item);
  change();break
 }

 case 'renew':await api('me');renew(id);break;
 case 'renewgo':{
  if(!extend)return;
  if(!pending)pending=crypto.randomUUID();
  actionsBusy(true);
  try{await api('orders',{requestId:pending,items:extend.items,method:'sbp',total:sum(extend.items),currency:cur(),shown:shownSum(extend.items),renews:extend.id});pending='';extend=null;account('user');flash('Продление оформлено. Стоимость списана с баланса.')}
  catch(e){if(e.status===402||e.status===409){pending='';await api('me');renew(extend.id);notify(e.status===402?e.message:'Цена изменилась. Проверьте сумму и повторите.')}else throw e}
  finally{actionsBusy(false)}break
 }
 case 'receipt':receipt(id);break;
 case 'print':window.print();break;
 case 'alarm':remind(true);if(!alarm.open)account('profile');break;
 case 'later':alarm.close();break;
 case 'pushon':{
  const words=btn.textContent;btn.disabled=true;btn.textContent='Включаем…';
  try{
   if(await Notification.requestPermission()!=='granted'){if(alarm.open)remind(true);notify('Браузер не разрешил уведомления. Включить их можно в настройках сайта рядом с адресной строкой.');break}
   await subscribe(true);if(alarm.open)alarm.close();if(d.open&&mode==='profile')account('profile');flash('Уведомления включены.')
  }catch(e){throw e.status?e:Error('Не удалось включить уведомления в этом браузере.'+(me.reach.bot?' Подключите Telegram.':''))}
  finally{btn.disabled=false;btn.textContent=words}break
 }
 case 'pushoff':{const sub=await silence();await sub?.unsubscribe();memory('murr-push','off');account('profile');flash('Уведомления в этом браузере выключены.');break}
 case 'tgoff':await ask('reach',{telegram:false});tgUrl='';await api('me');account('profile');flash('Telegram отключён.');break;
 case 'hushed':hushed();helpBadge(me?.unread||0);break;
 case 'support':await initial;if(!me)return noauth();await support();break;
 case 'sendmsg':actionsBusy(true);try{await say()}finally{actionsBusy(false);$('#chatbox')?.focus()}break;
 case 'join':usdtFlow.auth('checkout');break;
 case 'newaccount':case 'oldaccount':usdtFlow.auth('',a==='newaccount');break;
 case 'paylogin':case 'payregister':usdtFlow.auth(after,a==='payregister');break;
 case 'quickpro':case 'payplan':case 'usdtRenew':{
  await initial;if(!me)return noauth();
  if(a==='quickpro')chosenTier='Claude Pro';
  if(mode!=='detail'&&get(id)?.inquiry)track('product',id);
  usdtFlow.open(id,a==='usdtRenew');break
 }
 case 'sbpquote':await usdtFlow.sbp(id);break;
 case 'topup':await usdtFlow.topup(id);break;
 case 'paysbp':usdtFlow.paysbp();break;
 case 'backtopup':await usdtFlow.payin();break;
 case 'paychat':await usdtFlow.write();break;
 case 'usdt':usdtFlow.begin(id);break;
 case 'sendusdt':await usdtFlow.send();break;
 case 'backpay':usdtFlow.back();break;
 case 'checkfunds':await api('me');refresh();usdtFlow.back();break;
 case 'signin':case 'signup':{
  const login=$('#alogin').value.trim(),password=$('#apass').value;
  if(!login||!password)return notify('Введите логин и пароль.');
  actionsBusy(true);
  try{await ask('account/'+(a==='signin'?'login':'register'),a==='signin'?{login,password}:{login,password,heard:$('#aheard')?.value||''});await api('me');await resume();refresh();const next=after;after='';if(next==='vibe')location.assign('/vibe?return=account');else if(next==='crypto')usdtFlow.form();else if(next==='topup')await usdtFlow.payin();else if(next==='checkout'&&cart.length)checkout();else{account('user');flash(a==='signin'?'Вы вошли в аккаунт.':'Аккаунт создан. Заказы и переписка теперь сохранены в нём.');remind(true)}}finally{actionsBusy(false)}break
 }
 case 'signout':actionsBusy(true);try{await silence().catch(()=>{});tgUrl='';await ask('account/logout',{});await api('me');refresh();account('profile')}finally{actionsBusy(false)}break;
 case 'slippick':$('#slipfile').click();break;
 case 'saveprofile':{
  const name=$('#pname').value,contact=$('#pcontact').value;
  actionsBusy(true);try{await ask('account/profile',{name,contact});await api('me');account('profile');flash('Профиль сохранён.')}finally{actionsBusy(false)}break
 }
 case 'newpass':{
  const current=$('#pold').value,next=$('#pnew').value;
  actionsBusy(true);try{await ask('account/password',{current,next});await resume();account('profile');flash('Пароль изменён. На других устройствах нужно войти заново.')}finally{actionsBusy(false)}break
 }
 case 'sources':panel(a,'О тарифах',\`<p class="text">Murr — независимый магазин подписок Claude и ChatGPT. Стоимость оплаты на своём аккаунте уточняйте в чате. Поддержка даст все инструкции.</p>\${link(companies.claude.site,'Тарифы на сайте Anthropic','btn dark full')}\`);break;
 case 'privacy':panel(a,'Данные и конфиденциальность',\`<p class="text">Данные хранятся на сервере магазина. Без аккаунта кабинет привязан к этому браузеру через cookie. К кабинету относятся избранные товары, заказы с составом, суммой, валютой, датой, статусом и способом оплаты, а также переписка с поддержкой и сообщения магазина в кабинете. На сообщения в чате поддержки может отвечать автоматический помощник. Для этого текст переписки и сведения о ваших заказах передаются внешнему сервису обработки текста. Новые заявки, обращения и ваши сообщения сотрудники магазина получают в рабочем чате в мессенджере. Если вы включили уведомления, магазин хранит адрес вашего браузера в службе уведомлений или номер чата с ботом в Telegram.</p><p class="text">Магазин ведёт учёт посещений: откуда пришли, страна, устройство, браузер и действия на витрине. IP-адрес и введённый текст в него не попадают, сторонних счётчиков нет, сведения хранятся 180 дней. К посещению относится запись экрана этого сайта: страницы, курсор, нажатия и прокрутка. Пароли, введённый текст, переписка и купленные материалы заменяются в ней точками ещё в вашем браузере. Запись хранится 30 дней. Источник первого перехода и ваш ответ о том, откуда вы о нас узнали, сохраняются в аккаунте.</p><p class="text">В заявке на USDT почта и ник Telegram нужны для связи с оператором. Они хранятся отдельно от текста для автоматического помощника.</p><p class="text">Если вы создали аккаунт, магазин хранит логин, имя и контакт из профиля. Пароль хранится только в виде хеша. Валюта цен определяется по стране, из которой открыт сайт, и её можно сменить в шапке.</p><p class="text">Полные условия: <a class="plainlink" href="/terms" target="_blank" rel="noopener">Пользовательское соглашение</a> и <a class="plainlink" href="/privacy" target="_blank" rel="noopener">Политика конфиденциальности</a>.</p><p class="text">По вопросам о данных и заказах пишите на <a class="plainlink" href="mailto:support@murr.ac">support@murr.ac</a>.</p><p class="text">Содержимое корзины хранится в текущей вкладке. Позиции удаляются в корзине, а заказ, который ещё не выдан, можно отменить в кабинете. Отменённые заказы остаются в истории.</p><p class="text">В свой аккаунт Claude или ChatGPT вы входите сами на сайте или в приложении сервиса. Банковские данные вводите только в платёжной форме.</p>\`);break;
 }
}
document.addEventListener('click',e=>{
 if(!e.target.closest('#sortbtn'))closeSort();
 if(e.target===d){const r=d.getBoundingClientRect();if(!working&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))d.close();return}
 if(e.target.closest('.menu a'))d.close();
 const product=e.target.closest('.store-page a[href^="/#plan/"],a[data-compare-id]');
 if(product&&me&&!e.defaultPrevented&&e.button===0&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.shiftKey){
  const id=product.getAttribute('href').slice(7);
  if(get(id)){e.preventDefault();if(product.dataset.compareId){chosenTier=product.closest('.pay-compare').querySelector('[data-pay-tier]').value;usdtFlow.open(id)}else detail(id);track('product',id);return}
 }
 const target=e.target.closest('button[data-a]');if(!target)return;
 run(target).catch(err=>notify(err instanceof TypeError?'Не удалось связаться с сервером. Повторите попытку.':err.message));
});
if(storefront)$('#query').addEventListener('input',catalog);
document.addEventListener('input',e=>{if(e.target.id==='paySeats')usdtFlow.change(e.target);if(e.target.id==='topSum'||e.target.id==='topEmail')usdtFlow.typed(e.target)});
document.addEventListener('change',e=>{const t=e.target;if(t.id==='slipfile'){sendSlips([...t.files]);return}
 if(mode==='payplan')usdtFlow.change(t);
 if(t.matches?.('[data-pay-tier]')){
  chosenTier=t.value;
  const root=t.closest('.pay-compare');
  root.outerHTML=comparePrices(chosenTier);
  (d.open?box:document).querySelector('[data-pay-tier]')?.focus({preventScroll:true});track('compare');return;
 }
 if(t.id==='currency'){chosen=t.value;try{localStorage.setItem('murr-currency',chosen)}catch{}pending='';if(d.open)d.close();catalog();refresh();return}if(t.name==='pay'){pending='';pay=t.value}if(t.dataset.side!==undefined){duo[+t.dataset.side]=t.value;comparison();$('select[data-side="'+t.dataset.side+'"]').focus()}});
d.addEventListener('cancel',e=>{if(working)e.preventDefault()});
document.addEventListener('keydown',e=>{if(e.key!=='Enter'||e.isComposing)return;if(e.target.id==='apass'||e.target.id==='alogin'){e.preventDefault();(mode==='paylogin'?$('#panel .btn.accent'):$('[data-a=signin]')).click()}if(e.target.id==='chatbox'&&!e.shiftKey){e.preventDefault();$('[data-a=sendmsg],[data-a=sendmail]').click()}});
d.addEventListener('close',()=>{if(d.open)return;if(mode==='payform'||mode==='paylogin'||mode==='topup')box.innerHTML='';usdtFlow.reset();mode='';after='';if(ref?.isConnected)ref.focus({preventScroll:true})});
if(storefront)document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeSort();if(!d.open&&!$('#find').hidden)$('#find button').click()}if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&!d.open){e.preventDefault();$('#catalog').scrollIntoView();$('#find').hidden=false;$('#query').focus()}});
if(storefront&&matchMedia('(pointer:fine) and (prefers-reduced-motion:no-preference)').matches){
 const scene=$('.etch');
 document.addEventListener('pointermove',ev=>{
 const x=(ev.clientX/innerWidth-.5)*2,y=(ev.clientY/innerHeight-.5)*2;
 scene.style.setProperty('--dx',5*x+'px');scene.style.setProperty('--dy',5*y+'px');scene.style.setProperty('--px',3.3*x+'px');scene.style.setProperty('--py',4*y+'px')
 },{passive:true});
 scene.addEventListener('click',()=>{$('.paw').animate([{transform:'rotate(0)'},{transform:'rotate(12deg)'},{transform:'rotate(0)'}],{duration:480});$('.spark>g').animate([{transform:'rotate(0)'},{transform:'rotate(200deg)'}],{duration:760,easing:'ease-out'})})
}
async function loadMe(){await api('me');try{let stored=JSON.parse(sessionStorage.getItem(storageKey())||'[]');if(Array.isArray(stored))cart=stored.filter(j=>{const p=get(j?.id);return p&&!p.inquiry&&Number.isInteger(j.qty)&&j.qty>=p.min&&j.qty<=p.max}).map(j=>({id:j.id,qty:j.qty}))}catch{}refresh()}
// The reading script already reports one page view on articles and store pages.
const initial=loadMe().then(catalog).then(async()=>{
 if(!storefront){follow();return}
 track('open');film();await resume();follow();if(!d.open)remind();setTimeout(welcome,2500)
}).catch(()=>{
 me=null;
 if(storefront&&!$('#cards').children.length)$('#cards').innerHTML=empty('bag','Не удалось загрузить каталог','Проверьте соединение и обновите страницу.','Обновить','reload');
});
window.addEventListener('pageshow',e=>{
 if(!e.persisted||working)return;
 try{chosen=localStorage.getItem('murr-currency')||''}catch{}
 loadMe().then(catalog).catch(()=>{});
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!working&&me){api('me').then(()=>{linkedUp();refresh();if(d.open&&['user','saved','profile'].includes(mode)&&!['pname','pcontact','pold','pnew','alogin','apass'].includes(document.activeElement?.id))account(mode);else if(d.open&&mode==='checkout')checkout();else if(d.open&&mode==='cart')bag()}).catch(()=>{})}});









function burst(el){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const b=el.getBoundingClientRect();if(!b.width)return;
 const layer=d.open?box:document.body;
 for(let i=0;i<11;i++){
 const a=i/11*Math.PI*2,dist=26+Math.random()*23,f=document.createElement('span');
 f.className='fleck';f.style.cssText='top:'+(b.top+b.height/2)+'px;left:'+(b.left+b.width/2)+'px;transform:rotate('+i+'rad);background:'+['#cb603c','#1b211b','#dd9456'][i%3];
 layer.append(f);f.animate([{translate:'0px 0px',opacity:1,scale:.4},{opacity:1,scale:1,offset:.36},{translate:Math.cos(a)*dist+'px '+Math.sin(a)*dist+'px',opacity:0,scale:.25}],{duration:480+Math.random()*220,easing:'ease-out'}).onfinish=()=>f.remove()
 }
}
if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
 const ob=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.animate([{opacity:.15,transform:'translateY(17px)'},{opacity:1,transform:'translateY(0px)'}],{duration:550,easing:'ease-out'});ob.unobserve(e.target)}}),{threshold:.12});
 $$('.how article>div, .faq details').forEach(e=>ob.observe(e))
}`],
  "/admin":["text/html", `<!doctype html>
<html lang="ru"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Murr · Управление</title><link rel="icon" href="/icon-192.png" type="image/png" sizes="192x192"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/admin.css"><link rel="stylesheet" href="/admin-player.css">
</head><body class="desk">
<aside><div class="as-head"><a href="/admin" class="brand"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 46 44" width="40" height="38" aria-hidden="true"><path fill="#252421" d="M4 23 3 6Q3 2 7 5L16 11Q23 9 30 11L39 4Q43 1 43 7L42 23Q44 41 23 41Q2 41 4 23Z"/><g transform="rotate(-7 23 25)"><ellipse fill="#fff6e2" cx="16" cy="24" rx="5" ry="7"/><ellipse fill="#fff6e2" cx="30" cy="24" rx="5" ry="7"/><ellipse cx="17.4" cy="23" rx="2.4" ry="4.3"/><ellipse cx="31.4" cy="23" rx="2.4" ry="4.3"/><path fill="#e4774a" d="M20 30Q23 28 26 30L23 33Z"/></g><path fill="#d5633e" d="m22 0 1.8 4 4.2 1.4-4.2 1.3L22 11l-1.6-4.3-4.5-1.3L20.4 4Z"/></svg>Murr</a><a href="/" class="to-shop"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10v11h16V10M2 9l2-6h16l2 6a3.3 3.3 0 0 1-6.7 0 3.3 3.3 0 0 1-6.6 0A3.3 3.3 0 0 1 2 9Zm7 12v-6h6v6"/></svg>Витрина</a></div>
<div class="side-label">Магазин</div>
<nav id="menu"><a href="#orders"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 13 6 4h12l3 9v7H3v-7Zm0 0h5l2 3h4l2-3h5"/></svg><span>Заявки</span><b id="newcount" hidden></b></a>
<a href="#plans"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3h10l9 9-10 10-9-9ZM10 8a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z"/></svg><span>Каталог</span></a>
<a href="#analytics"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 21V10h3v11zm7 0V3h3v18zm7 0v-7h3v7Z"/></svg><span>Сводка</span></a>
<a href="#visits"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"/></svg><span>Посещения</span></a>
<a href="#journal"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5v5h5m-5 0a9 9 0 1 1 1 7m8-10v6l3 2"/></svg><span>История</span></a>
<a href="#support"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4V5Zm4 4.5h8M8 13h5"/></svg><span>Поддержка</span><b id="helpcount" hidden></b></a>
<a href="#users"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21a7 6 0 0 1 14 0M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z"/></svg><span>Покупатели</span></a></nav>
${seoLinks()}
<div class="side-foot"><a class="shop-link" href="/"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10v11h16V10M2 9l2-6h16l2 6a3.3 3.3 0 0 1-6.7 0 3.3 3.3 0 0 1-6.6 0A3.3 3.3 0 0 1 2 9Zm7 12v-6h6v6"/></svg>На витрину</a>
<div class="owner"><span class="avatar"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21a7 6 0 0 1 14 0M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z"/></svg></span><div><b>Администратор</b><span id="who"></span></div></div></div></aside>
<main><div class="main-inner"><div class="heading"><div><div class="signed"><form method="post" action="/logout" style="margin:0"><button style="cursor:pointer;font:inherit;font-size:14px;color:#625b50;border:0;background:transparent;padding:6px 0" type="submit">Выйти</button></form></div><h1 id="page-title">Заявки</h1></div>
<div class="commands"><button data-op="refresh" class="round" title="Обновить" aria-label="Обновить"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 3v6h-6M4 21v-6h6M4 9a8.6 8.6 0 0 1 16-1M20 15a8.6 8.6 0 0 1-16 1"/></svg></button>
<button class="btn dark" data-op="create" aria-label="Новая заявка"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h16M12 4v16"/></svg><span>Новая заявка</span></button></div></div>
<div id="dash"><div class="loading">Загрузка магазина…</div></div>
</div></main>
<dialog id="drawer" class="side" aria-labelledby="modal-heading"><div id="dcontent"></div></dialog>
<div id="ticker" class="toast" role="status" aria-live="polite"></div>
<script src="/admin-player.js" defer></script><script src="/admin.js" defer></script></body></html>
`],
  "/admin.css":["text/css", `${quoteCalculatorCSS}
body.desk{--warm:#f0ede6;--ink:#252421;--thin:#e5e1d8;--muted:#6d6a61;--sheet:#fffefa;background:#f8f6f1;display:grid;grid-template-columns:clamp(215px,18vw,276px) minmax(0,1fr);margin:0;min-height:100dvh;font-size:1rem}
.desk .ico{width:20px;height:20px;stroke-width:1.75}.desk .btn{min-height:43px;padding:12px 19px;font-size:.95rem;line-height:1.25;gap:8px}.desk .btn .ico{width:18px;height:18px}
aside{background:#f0eee7;border-right:1px solid #e0ddd3;position:sticky;top:0;height:100dvh;display:flex;flex-direction:column;padding:31px 18px 22px}.as-head{display:flex;align-items:center;justify-content:space-between;margin-left:10px}.brand{font-size:2rem}.side-label{margin:50px 13px 10px;color:var(--muted);font-size:.91rem}
#menu{margin:0;display:grid;gap:5px}#menu a,.shop-link,.to-shop{display:flex;gap:13px;border-radius:12px;padding:13px;color:#56554e;align-items:center;transition:background .22s;color:var(--ink);font-weight:460;font-size:1rem;line-height:1.22}.to-shop{display:none}#menu a:after{display:none}#menu a:hover,.shop-link:hover{background:#e8e4da}#menu a.active{background:#fefdf9;color:var(--ink);box-shadow:0 1px 3px #44240512;font-weight:550}#menu a.active .ico{color:var(--accent)}
#newcount,#helpcount{margin-left:auto;border-radius:10px;min-width:21px;padding:3px 6px;font-size:.81rem;text-align:center;background:#f9ddc9;color:#a33f22;font-weight:610}
.side-foot{margin-top:auto}.owner{display:flex;align-items:center;gap:10px;border-top:1px solid #dcd8ce;margin-top:12px;padding:20px 4px 0}.owner>div{min-width:0}.owner b{font-weight:540;font-size:.91rem}.avatar{display:grid;place-items:center;flex:none;width:36px;height:36px;background:#282722;border-radius:50%;color:#fffaf0}.avatar .ico{width:17px}#who{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:.84rem;color:var(--muted);max-width:100%}
.main-inner{max-width:1540px;padding:clamp(30px,3.8vw,60px) clamp(27px,4vw,82px);margin:auto}main{min-width:0}.heading,.commands,.heading>div:first-child,.signed,.tools-admin,.box-title,.p-head,.p-actions,.p-info,.stat-small,.stepper,.line-item,.modal-foot,.log,.period{display:flex;align-items:center;gap:12px}.heading{justify-content:space-between;align-items:flex-end;margin-bottom:32px}.heading>div:first-child{flex-direction:column;align-items:flex-start;gap:10px}.heading h1{font-size:clamp(2.65rem,4vw,4.2rem);line-height:1.03;letter-spacing:-.05em;margin:0}
.signed{color:var(--muted);font-size:.89rem}.commands .round,.ops,.tools-admin input,.tools-admin select,.tools-admin button{border:1px solid #dedbd1;background:var(--sheet)}.commands .round:hover,.tools-admin button:hover{background:var(--warm)}.commands .round.spinning .ico{animation:spin 1s linear infinite}
#dash{animation:enter .37s ease-out both}.loading{color:var(--muted);padding:30px 0}
.statset{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-bottom:25px}.statbox{position:relative;display:flex;align-items:center;justify-content:space-between;overflow:hidden;isolation:isolate;border-radius:21px;background:var(--bg);border:1px solid var(--t);padding:21px clamp(17px,1.8vw,30px);text-align:left;transition:transform .26s,box-shadow .3s}.statbox:hover{transform:translateY(-3px);box-shadow:0 7px 17px #5944340e}.statbox.selected{box-shadow:inset 0 0 0 1px var(--mark)}.statbox span{font-size:.98rem;display:block;font-weight:510;color:#443d35;white-space:nowrap}.statbox strong{font-family:var(--serif);font-size:clamp(2.7rem,3.55vw,4rem);line-height:.98;font-weight:400;display:block;letter-spacing:-.05em;margin-top:12px}.statbox .tile{width:clamp(68px,7.1vw,110px);height:auto;max-width:48%;color:var(--mark);transition:transform .45s cubic-bezier(.2,.8,.2,1)}.statbox:hover .tile{transform:rotate(-6deg) scale(1.08)}
.new{--bg:#f8e3d6;--t:#efcfbb;--mark:#c55a30;--text:#983d1c}.working{--bg:#f3ebd1;--t:#e9dfbc;--mark:#c89521;--text:#77530d}.issued{--bg:#e3ecdf;--t:#d4dfca;--mark:#63885b;--text:#396033}.cancelled{--bg:#eeece7;--t:#ddd9d2;--mark:#938b80;--text:#57504a}
.box{background:var(--sheet);border:1px solid var(--thin);border-radius:20px;margin-bottom:19px;overflow:hidden;box-shadow:0 2px 4px #5a392303}.box-title{justify-content:space-between;flex-wrap:wrap;padding:22px 24px;gap:16px}.box h2{font-size:1.43rem;font-family:inherit;font-weight:565;letter-spacing:-.035em}.box-sub{font-size:.95rem;color:var(--muted);margin:6px 0 0}.tools-admin{gap:9px;justify-content:space-between;padding:18px 21px;flex-wrap:wrap}.tools-admin>div{display:flex;align-items:center;gap:9px}.tools-admin input,.tools-admin select,.tools-admin button,.field input,.field select,textarea,.edit-price{border-radius:11px;padding:10px 12px;font-size:.93rem;min-height:43px;line-height:1.3}.tools-admin input{padding-left:39px;width:100%;min-width:0}.tools-admin .search{position:relative;flex:1;max-width:340px;min-width:190px}.search>.ico{position:absolute;left:13px;top:12px;width:18px;color:var(--muted)}input::placeholder,textarea::placeholder{color:#827d72}.tools-admin button{display:inline-flex;align-items:center;gap:6px}.tools-admin .ico,.box-title .ico{width:17px;height:17px}.tools-admin .pick{max-width:190px}.pick{position:relative;display:block}.pick select{appearance:none;display:block;max-width:100%;padding-right:33px;text-overflow:ellipsis;cursor:pointer}.pick .ico{position:absolute;pointer-events:none;right:10px;top:50%;transform:translateY(-50%);width:16px}
.chip{display:inline-flex;align-items:center;gap:6px;border-radius:30px;font-size:.84rem;white-space:nowrap;font-weight:530;line-height:1.22;color:var(--text);background:var(--bg);padding:7px 11px}.chip i{border-radius:50%;width:7px;height:7px;background:var(--mark)}
.sheet{width:100%;border-collapse:collapse;table-layout:fixed}.sheet th,.sheet td{border-block:1px solid var(--thin);text-align:left;padding:16px 12px;font-size:.932rem;overflow-wrap:anywhere;vertical-align:middle}.sheet th{font-weight:500;line-height:1.3;color:#656156;background:#f6f4ee;padding-block:12px;font-size:.884rem}.sheet th:first-child,.sheet td:first-child{padding-left:23px;width:18%}.sheet th:nth-child(2){width:29%}.sheet th:nth-child(3){width:23%}.sheet th:nth-child(4){width:13%}.sheet tr:last-child td{border-bottom:0}.sheet td:last-child{padding-right:19px}.sheet td button{font-weight:580;letter-spacing:.002em;font-variant-numeric:tabular-nums}.sheet td small,.log small,.field small,.date,.footnote{font-size:.863rem;color:var(--muted);display:block;margin-top:4px}.sheet td small{line-height:1.3}.sheet tbody tr{cursor:pointer;transition:background .2s}.sheet tbody tr:hover{background:#fbf4eb}.sheet tr:hover td button{color:var(--accent)}.sheet thead button{display:flex;align-items:center;gap:5px}.sheet .ico{width:14px;height:14px}.sheet td.money{font-weight:600;white-space:nowrap}.sheet .customer{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.flip{transform:rotate(180deg)}.sheet-foot{padding:16px 22px;display:flex;align-items:center;justify-content:space-between;gap:9px;border-top:1px solid var(--thin);font-size:.9rem;color:var(--muted)}.sheet-foot button{padding:5px 12px;border-radius:9px;border:1px solid var(--line);margin-left:6px}.sheet-foot button:hover{color:var(--ink);background:var(--warm)}
.blank{text-align:center;padding:clamp(27px,3vw,54px) 20px;display:grid;place-items:center;border-top:1px solid var(--thin)}.blank.noline{border:none}.blank svg.envelope{width:196px;max-width:70%;margin-bottom:13px;animation:bob 5s ease-in-out infinite}.blank h2{font:400 1.94rem/1.26 var(--serif);letter-spacing:-.035em;margin:0 0 8px}.blank p{max-width:420px;color:var(--muted);margin-bottom:20px}.blank .btn{min-height:41px;font-size:.94rem}.blank>.ico{width:28px;height:28px;margin-bottom:18px;color:var(--muted)}
@keyframes bob{50%{transform:translateY(-4px) rotate(1deg)}}
.list-plan{padding:0 24px}.price-row{display:flex;align-items:center;gap:16px;justify-content:space-between;border-top:1px solid var(--line);padding:23px 0}.p-info{flex:1}.p-info .mark{width:40px;height:40px}.p-info b,.line-item b,.log b{font-size:1rem;font-weight:570;letter-spacing:-.02em}.p-info small{display:block;margin-top:3px}.edit-price{width:111px;display:flex;gap:3px;border:1px solid #d4d0c6;background:white;align-items:center;color:var(--muted)}.edit-price input{border:0;min-width:0;width:100%;background:transparent;color:var(--ink);outline:none;font-size:1rem;font-variant-numeric:tabular-nums}.edit-price:focus-within{border-color:var(--accent)}.p-actions{gap:23px}.switch{display:flex;gap:8px;align-items:center;cursor:pointer;font-size:.92rem;min-width:123px}.switch input{appearance:none;cursor:pointer;display:block;width:40px;height:24px;padding:3px;margin:0;border-radius:20px;background:#c9c5bc;transition:background .23s}.switch input:checked{background:#48735b}.switch input:before{content:'';display:block;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px #0001;transition:transform .23s}.switch input:checked:before{transform:translateX(16px)}.p-actions .btn{min-height:40px;font-size:.88rem;padding:10px 15px}.desk button:disabled{opacity:.52;cursor:default}.price-row:has(.error){flex-wrap:wrap}.price-row .error{flex:0 0 100%;margin:0}.desk .footnote{margin:12px 5px}


.log{gap:17px;padding:18px 24px;border-top:1px solid var(--thin);width:100%;text-align:left}.log:hover{background:#fbf4eb}.log div{flex:1;min-width:0;overflow-wrap:anywhere}.log time{font-size:.875rem;flex-shrink:0;color:var(--muted)}.log .chip{justify-content:center;min-width:100px}
.metrics{display:grid;grid-template-columns:repeat(3,1fr);padding:24px;gap:12px;border-top:1px solid var(--thin)}.metrics strong{display:block;font:400 clamp(1.75rem,3vw,2.52rem)/1.2 var(--serif);letter-spacing:-.05em}.metrics span,.legend{color:var(--muted);font-size:.92rem}.period{gap:4px;padding:4px;background:var(--warm);border-radius:24px}.period button{padding:7px 12px;border-radius:20px;font-size:.88rem}.period button.active{background:white;box-shadow:0 1px 3px #33282012}.chart{display:flex;gap:8px;align-items:flex-end;justify-content:space-between;margin:0 25px 24px}.column{display:flex;gap:6px;flex-direction:column;align-items:center;font-size:.83rem;color:var(--muted);flex:1}.column span{color:var(--ink)}.column i{width:63%;max-width:60px;border-radius:6px;background:#d57550;transition:height .3s}.column:hover i{background:var(--accent)}.rank{display:grid;align-items:center;gap:18px;grid-template-columns:minmax(160px,24%) 1fr 50px 90px;padding:15px 25px;border-top:1px solid var(--thin);font-size:.94rem}.track{overflow:hidden;background:var(--warm);height:8px;border-radius:5px}.track div{background:#cf7858;height:100%;border-radius:5px}.rank b,.rank strong{text-align:right;font-weight:540}.rank .muted{color:var(--muted)}
#drawer{width:min(510px,100%);background:var(--paper)}#drawer .panel-top{background:#f8f6f0fa;padding:23px 24px 18px}#drawer .panel-top h2{font-size:1.9rem}
#drawer .panel-body{padding:0 24px 28px}.info{background:var(--sheet);border:1px solid var(--thin);border-radius:15px;margin:17px 0;padding:16px}.line-item{border-top:1px solid var(--thin);padding:13px 0;gap:12px}.line-item .mark{width:31px;height:31px}.line-item>div{flex:1}.line-item small{display:block}.info .total{margin:0;padding:13px 0 0;border-top:1px solid var(--thin);font-size:1rem}.info .total b{font-size:1.16rem}.info .p-head{margin-bottom:13px;overflow-wrap:anywhere}.info .p-head .ico{flex:none}.info .p-head span{min-width:0;margin-right:auto}.info .p-head button{padding:4px;display:grid;place-items:center}
.field{display:block;margin:20px 0 12px}.field>span:first-child{display:flex;align-items:center;justify-content:space-between;gap:4px;padding-bottom:7px;font-size:.95rem;font-weight:555}.field input,.field select,textarea{width:100%;font-size:1rem;background:#fffefa;border:1px solid #d6d2c8}.field select{padding-right:34px}.field .selectBox{display:block}textarea{font:400 1rem/1.4 -apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif;resize:vertical;min-height:84px;display:block;color:var(--ink);outline-offset:3px}.field .plainlink{font-size:.87rem;font-weight:450}.activity{margin:19px 0 12px}.activity summary{font-size:.96rem;cursor:pointer;padding:9px 0}.activity .step{margin:0 0 0 4px;position:relative;padding:6px 6px 6px 18px;font-size:.92rem;display:flex;justify-content:space-between}.step:before{content:'';position:absolute;left:1px;width:7px;height:7px;border-radius:8px;background:var(--mark);top:13px}.modal-foot{flex-wrap:wrap;justify-content:stretch;margin-top:18px;gap:8px}.modal-foot .btn{flex:auto;min-height:45px;padding-inline:12px}.modal-foot .btn.outline{font-size:.91rem}.desk .btn.bad{color:#973b23;background:#fae3d8}.desk .subtle{font-size:.9rem;color:var(--muted);padding:10px 0}.desk .subtle:hover{color:var(--accent)}.desk .note{margin:12px 0;color:#7a422d}.desk .error{font-size:.9rem}.desk .hint{font-size:.91rem}.desk .note strong{font-weight:550}
@media(min-width:1500px){.main-inner{padding-inline:6%}.box-title,.tools-admin{padding:24px 30px}.statbox{padding-block:27px}}
@media(max-width:1140px){body.desk{grid-template-columns:198px minmax(0,1fr)}aside{padding-inline:12px}.main-inner{padding-inline:23px}.statset{gap:10px}.statbox{padding:18px 15px}.statbox svg.tile{max-width:42%}.owner{gap:6px}.owner b{font-size:.86rem}.tools-admin{padding:15px;gap:8px}.tools-admin input,.tools-admin select,.tools-admin button{font-size:.87rem}.tools-admin .pick{max-width:143px}.sheet th,.sheet td{padding:15px 8px;font-size:.89rem}.sheet th:first-child,.sheet td:first-child{padding-left:15px}.sheet th:nth-child(2){width:25%}.sheet th:nth-child(3){width:25%}.sheet th:nth-child(4){width:13%}.sheet td:last-child{padding-right:12px}.sheet td small{font-size:.81rem}.price-row{gap:9px}.p-actions{gap:10px}.list-plan{padding-inline:18px}.p-info{gap:8px}.p-info .mark{width:34px;height:34px}}
@media(max-width:940px){body.desk{display:block}aside{height:auto;position:static;border:0;border-bottom:1px solid var(--thin);padding:12px 4vw 0}.side-label,.side-foot{display:none}.as-head{margin:0}.brand{font-size:1.63rem}.brand svg{width:34px}.to-shop{display:flex;padding:10px 0;gap:8px;font-size:.92rem}#menu{margin:11px 0 12px;display:flex;justify-content:flex-start;gap:4px}#menu a{padding:11px 14px;gap:9px;font-size:.96rem}.main-inner{padding:24px 4vw}.heading{margin-bottom:24px}.heading h1{font-size:2.55rem}.heading>div:first-child{gap:7px}.commands{gap:8px}.statset{margin-bottom:18px}.chip{padding:6px 8px}.tools-admin .pick{max-width:150px}.sheet thead th:last-child{width:111px}.price-row{padding-block:18px}.desk .btn{font-size:.914rem}.stats h2{font-size:1.23rem}}
@media(max-width:720px){.statbox{padding:15px;border-radius:16px;flex-direction:column;align-items:flex-start}.statbox svg.tile{position:absolute;right:9px;bottom:11px;width:42%;max-height:50px}.statbox strong{font-size:2.15rem;position:relative;z-index:1}.statbox span{font-size:.91rem}.tools-admin{display:grid;grid-template-columns:1fr;padding:14px}.tools-admin .search{max-width:none}.tools-admin .pick{min-width:0;max-width:none;flex:1}.tools-admin select{width:100%}.sheet,.sheet tbody{display:block}.sheet thead{display:none}.sheet tbody tr{display:grid;border-top:1px solid var(--line);position:relative;grid-template-columns:1fr auto;text-align:left;gap:5px 12px;padding:16px}.sheet tbody tr td,.sheet tbody tr td:first-child,.sheet tbody tr td:last-child{border:0;padding:0;width:100%;font-size:.95rem}.sheet td:nth-child(2){grid-column:1/3;min-width:0}.sheet td:first-child{display:flex;gap:10px;align-items:center}.sheet td:first-child small{margin:0}.sheet td:nth-child(5){grid-area:1/2}.sheet td:nth-child(3){grid-area:3/1}.sheet td:nth-child(4){grid-area:3/2;text-align:right}.sheet td:last-child{text-align:right}.box-title{padding:20px 16px}.list-plan{padding:0 16px}.price-row{flex-direction:column;align-items:stretch;gap:13px}.p-actions{justify-content:space-between;max-width:460px}.switch{min-width:0}.p-actions .btn{padding-inline:12px}.rank{grid-template-columns:1fr 42px 78px;gap:8px;padding:12px 15px}.rank .track{display:none}.metrics{padding:16px;gap:10px}.metrics span{font-size:.85rem}.metrics strong{font-size:1.42rem}.metrics>div{min-width:0;overflow-wrap:anywhere}.log{flex-wrap:wrap;padding:16px;gap:6px 12px}.log time{width:100%;font-size:.82rem}.log .chip{min-width:90px}.chart{gap:4px;margin:0 15px 15px}.column{font-size:.76rem}.column:nth-child(even) time{visibility:hidden}.chart .column i{width:78%}.legend{font-size:.88rem}.box{border-radius:16px}}
@media(max-width:570px){#menu{justify-content:space-between;gap:2px}#menu a{padding:10px 8px;font-size:.91rem;gap:5px}#menu a .ico{display:none}#newcount,#helpcount{font-size:.75rem;min-width:17px;padding:1px 4px}.heading h1{font-size:2.1rem}.commands .btn{font-size:.89rem;padding:10px 14px;min-height:40px;gap:5px}.commands .round{min-width:39px;width:39px}.commands{gap:6px}.statbox{padding:12px}.statbox span{font-size:.85rem}.statset{gap:7px}.statbox svg.tile{width:32%;right:5px;bottom:12px}.statbox strong{font-size:1.95rem}.blank{padding:28px 17px}.blank p{font-size:.94rem}.blank h2{font-size:1.69rem}.tools-admin>div{gap:6px}.tools-admin .export{font-size:0;gap:0}.tools-admin .export .ico{height:19px}.tools-admin select{padding-left:9px;padding-right:24px}.tools-admin .pick .ico{right:6px}.edit-price{width:90px;padding:10px 8px}.p-actions{gap:8px}.p-actions .btn{font-size:.87rem}.switch{font-size:.84rem;gap:5px}.switch input{width:35px;height:21px}.switch input:before{width:15px;height:15px}.switch input:checked:before{transform:translateX(14px)}.log time{min-width:0}.box-title h2{font-size:1.23rem}.main-inner{padding-top:22px}#drawer .panel-body{padding-inline:16px}#drawer .panel-top{padding:18px 16px}#drawer .panel-top h2{font-size:1.65rem}.metrics{grid-template-columns:1fr 1fr}.metrics>div:last-child{grid-column:span 2}.period button{font-size:.82rem}.blank svg.envelope{width:163px}.drawer{border-radius:0}}
@media(max-width:390px){.commands .btn{font-size:0;gap:0;padding:0;min-width:40px;min-height:40px}#menu a{font-size:.835rem;padding:10px 6px}.statbox{padding:11px 8px}.statbox svg.tile{width:29%}.statbox span{font-size:.795rem}.statset{gap:6px}.p-actions{flex-wrap:wrap}.list-plan{padding:0 12px}.p-actions .btn{font-size:.81rem;padding:8px 10px}.switch{font-size:.8rem}#newcount,#helpcount{display:none}}


.desk .modal-foot .btn+.btn{margin-top:0}
.edit-price{width:158px}
.sheet td small{display:block;color:var(--muted);font-size:.84rem;margin-top:2px}
.sheet.people td .btn{min-height:38px;padding:8px 14px;font-size:.88rem}
.fx-grid{display:grid;grid-template-columns:1fr 1fr 1.2fr;gap:20px;padding:0 24px 10px;align-items:end}
.fx-grid span{display:block;font-size:.863rem;color:var(--muted);margin-bottom:5px}
.fx-grid b{display:block;font-weight:560;font-variant-numeric:tabular-nums;line-height:1.55}
.fx-grid form{display:flex;gap:10px;align-items:end}
.fx-grid .field{margin:0;flex:1}
.fx-grid .field input{width:100%;border:1px solid #d4d0c6;background:#fff}
.fx-grid .btn{min-height:43px;padding:10px 16px;font-size:.9rem}
#fxerr{margin:10px 24px}
.box .fx-note{margin:6px 24px 20px}
.temp{font:600 1.15rem/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;user-select:all;overflow-wrap:anywhere}
#drawer .chat{max-height:44dvh;margin:14px 0 4px}
@media(max-width:900px){.fx-grid{grid-template-columns:1fr}}
.ai-form{padding:0 24px 20px}
.ai-form .field{margin:0 0 12px}
.ai-form textarea{width:100%;border:1px solid #d4d0c6;background:#fff;resize:vertical}
.ai-foot{display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.ai-foot .btn{min-height:43px;padding:10px 18px;font-size:.9rem}
.ai-foot .footnote{margin:0;flex:1;min-width:220px}
.tg-actions{display:flex;gap:8px;flex-wrap:wrap}
.tg-actions .btn,.tg-pick .btn{min-height:40px;padding:9px 16px;font-size:.9rem}
.tg-pick{display:flex;gap:10px;flex-wrap:wrap;align-items:center;padding:0 24px 8px}
.tg-error{margin:0 24px 20px}
#drawer .field input{width:100%;border:1px solid #d4d0c6;background:#fff}
.wallet-sum{border:0!important;padding:0!important}
.wallet-title{font:560 1.05rem/1.3 -apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif;margin:22px 0 6px}
#drawer .line-item{padding:10px 0;border-top:1px solid var(--thin)}
#drawer .line-item>div{flex:1;min-width:0}
.sheet.people .acts{display:flex;gap:6px;flex-wrap:wrap}
.line-item>div{min-width:0}.line-item .plainlink{overflow-wrap:anywhere}.line-item .btn{flex:none}
.sheet.people .acts em{margin-left:5px;padding:2px 7px;border-radius:9px;background:var(--accent);color:#fff;font-size:.75rem;font-style:normal}
@media(max-width:720px){.sheet.people tbody tr{display:block;cursor:default}.sheet.people tbody tr td,.sheet.people tbody tr td:first-child,.sheet.people tbody tr td:last-child{display:block;position:static;text-align:left;margin:0 0 5px}.sheet.people tbody tr td:last-child{display:flex;margin:12px 0 0}.sheet.people td:nth-child(3):before{content:"Контакт: "}.sheet.people td:nth-child(4):before{content:"Баланс: "}.sheet.people td:nth-child(5):before{content:"Заказы: "}.sheet.people td:nth-child(6):before{content:"Создан: "}.sheet.people td:nth-child(2):before{content:"Откуда: "}.sheet.people td:before{color:var(--muted);font-weight:400}}
@media(min-width:721px){.sheet.people th:nth-child(1){width:16%}.sheet.people th:nth-child(2){width:13%}.sheet.people th:nth-child(3){width:13%}.sheet.people th:nth-child(4){width:12%}.sheet.people th:nth-child(5){width:10%}.sheet.people th:nth-child(6){width:11%}.sheet.people th:nth-child(7){width:25%}.sheet.people td,.sheet.people th{padding-inline:10px}.sheet.people td:first-child,.sheet.people th:first-child{padding-left:23px}}
.cat-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.cat-actions .btn{min-height:40px;padding:9px 16px;font-size:.9rem}
.cat-actions [hidden]{display:none}
#drawer .cat-actions .btn{margin:0}
.cat-empty{padding:18px 0 24px}
.sec-row{display:flex;align-items:center;gap:16px;border-top:1px solid var(--line);padding:16px 0}
.mover{display:grid;gap:4px;flex:none}
.nudge{width:30px;height:24px;border:1px solid var(--thin);border-radius:8px;background:#fff;display:grid;place-items:center;cursor:pointer}
.nudge:before{content:'';width:7px;height:7px;border:solid var(--ink);border-width:0 1.6px 1.6px 0;transform:translateY(-2px) rotate(45deg)}
.nudge.up:before{transform:translateY(2px) rotate(225deg)}
.nudge:disabled{opacity:.3;cursor:default}
.nudge:not(:disabled):hover{background:var(--soft)}
.p-info .edit{font-size:.88rem;padding:4px 0 0;cursor:pointer}
.p-info b{overflow-wrap:anywhere}
#drawer .field>small{display:block;margin-top:5px}
#drawer .field .pick{max-width:none}
#drawer .field .pick select{width:100%}
.pair-fields{display:grid;grid-template-columns:1fr 1fr;gap:14px}
#drawer .subtle+.subtle{margin-left:18px}
.handover{border:1px solid var(--thin);background:var(--sheet);border-radius:15px;padding:16px;margin:20px 0 4px}
.handover .hint{margin-top:8px}
#drawer .switch.field{display:flex}
#drawer .switch.field input{width:40px;padding:3px;border:0;background:#c9c5bc}
#drawer .switch.field input:checked{background:#48735b}
.handover .line-item{display:flex;align-items:center;gap:12px}
#drawer .handover .field:last-child{margin-bottom:0}
.shot{display:grid;place-items:center;aspect-ratio:16/9;border:1px dashed #d4d0c6;border-radius:14px;overflow:hidden;background:#fff;margin:6px 0 10px;text-align:center;color:var(--muted);font-size:.9rem}
.shot span{padding:16px;font-weight:400}
.shot img{width:100%;height:100%;object-fit:cover}
${railStyle}
@media(max-width:940px){#menu{overflow-x:auto;scrollbar-width:none;margin-inline:-4vw;padding-inline:4vw}#menu a{flex:none}}
.metrics.four{grid-template-columns:repeat(4,1fr)}
.box-sub em,.log em,.hint em{font-style:normal}
.log em{margin-left:8px;font-size:.84rem;color:var(--muted)}
em.live{color:#396033!important;font-weight:540}
em.live:before{content:'';display:inline-block;width:8px;height:8px;margin-right:6px;border-radius:50%;background:#63885b}
.flow{padding:6px 24px 22px}
.flow-top{border-bottom:1px dashed var(--thin);font-size:.8rem;color:var(--muted);line-height:1.6;font-variant-numeric:tabular-nums}
.flow-bars{display:flex;gap:2px;height:132px;border-bottom:1px solid #d4d0c6}
.slot{position:relative;flex:1;min-width:0;display:flex;align-items:flex-end;justify-content:center;outline:none;border-radius:4px 4px 0 0}
.slot i{width:100%;max-width:44px;border-radius:4px 4px 0 0;background:#cf7858}
.slot:hover,.slot:focus-visible{background:#f3efe7}
.slot:hover i,.slot:focus-visible i{background:var(--accent)}
.slot:hover:after,.slot:focus:after{content:attr(data-tip);position:absolute;z-index:3;bottom:calc(100% - 26px);left:50%;transform:translateX(-50%);white-space:nowrap;pointer-events:none;background:#252421;color:#fffaf0;border-radius:8px;padding:6px 10px;font-size:.82rem}
.slot.left:hover:after,.slot.left:focus:after{left:0;transform:none}
.slot.right:hover:after,.slot.right:focus:after{left:auto;right:0;transform:none}
.flow-days{display:flex;gap:2px;margin-top:7px;font-size:.8rem;color:var(--muted)}
.flow-days span{flex:1;min-width:0;display:flex;justify-content:center;white-space:nowrap}
.splits{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 19px;align-items:start}
.split{padding:22px 24px 18px}.split h2{margin-bottom:12px}.split .footnote{margin:12px 0 0}
.split-row{display:grid;grid-template-columns:minmax(0,1fr) auto 46px;gap:5px 10px;align-items:baseline;width:calc(100% + 20px);margin:0 -10px;padding:8px 10px;border-radius:10px;text-align:left;font-size:.95rem}
.split-row span{overflow-wrap:anywhere}.split-row b{font-weight:560;font-variant-numeric:tabular-nums}.split-row small{text-align:right;color:var(--muted);font-size:.86rem;font-variant-numeric:tabular-nums}
.split-row .track{grid-column:1/-1;display:block;height:6px}.split-row .track u{display:block;height:100%;border-radius:5px;background:#cf7858}
button.split-row:hover{background:#fbf4eb}button.split-row[aria-pressed=true]{background:#f8e3d6}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.92em;overflow-wrap:anywhere;user-select:all}
.origins{width:100%;border-collapse:collapse;font-size:.95rem;font-variant-numeric:tabular-nums}.origins th,.origins td{padding:11px 10px;text-align:right;border-top:1px solid var(--thin)}.origins th{font-weight:500;font-size:.88rem;color:#656156;background:#f6f4ee}.origins th:first-child,.origins td:first-child{text-align:left;padding-left:24px;overflow-wrap:anywhere}.origins th:last-child,.origins td:last-child{padding-right:24px}.origins td:first-child button{text-align:left;font-weight:560}.origins td:first-child button:hover,.origins td button[aria-pressed=true]{color:var(--accent)}.origins tbody tr:hover{background:#fbf4eb}
.promo{padding:18px 24px 22px;border-top:1px solid var(--thin)}.promo h3{margin:0 0 5px;font-family:inherit;font-weight:600;font-size:1rem;letter-spacing:0}.promo p{margin:0 0 12px;color:var(--muted);font-size:.9rem}.promo div{display:flex;flex-wrap:wrap;gap:7px}.promo .tag{color:var(--ink);background:#f3efe7}.promo .tag:hover{background:#f8e3d6}.promo .mono{margin:12px 0 0}.footnote.pad{padding:0 24px 18px}.came{margin:6px 0 13px;color:var(--muted);font-size:.9rem}
.tags{display:flex;gap:7px;flex-wrap:wrap}.tag{display:inline-flex;align-items:center;gap:7px;border-radius:20px;padding:7px 12px;font-size:.88rem;background:#f8e3d6;color:#983d1c}.tag .ico{width:12px;height:12px}
.log .chip{flex:none}#visitlist .log .chip{min-width:140px}
.facts{margin:14px 0 18px;padding:4px 16px;background:var(--sheet);border:1px solid var(--thin);border-radius:15px}
.facts div{display:flex;justify-content:space-between;gap:16px;padding:9px 0;border-top:1px solid var(--thin);font-size:.94rem}.facts div:first-child{border:0}
.facts dt{color:var(--muted);flex:none}.facts dd{margin:0;text-align:right;overflow-wrap:anywhere}
.trail{list-style:none;margin:0;padding:0}
.filmed{white-space:nowrap;color:#983d1c}.filmed .ico{width:12px;height:12px;margin-right:4px;vertical-align:-1px;fill:currentColor}
.trail li{position:relative;display:flex;justify-content:space-between;gap:14px;padding:7px 0 7px 20px;font-size:.94rem}
.trail li:before{content:'';position:absolute;left:3px;top:14px;width:8px;height:8px;border-radius:50%;background:#cfcabf}
.trail li:not(:last-child):after{content:'';position:absolute;left:6.5px;top:24px;bottom:-12px;width:1px;background:var(--thin)}
.trail li.good:before{background:#63885b}.trail time{flex:none;color:var(--muted);font-size:.86rem;font-variant-numeric:tabular-nums}.trail .plainlink{font-size:inherit}
.others .log{padding:12px 0}
.origins.links{table-layout:fixed}.origins.links th:first-child{width:56%}.origins.links th:not(:first-child){width:22%}
.origins.links button,.trail span,.tags .tag{min-width:0;max-width:100%;overflow-wrap:anywhere}
.origins.links small,.trail small{display:block;color:var(--muted);font-weight:400;font-size:.86rem;margin-top:3px}
.origins.links th{overflow-wrap:anywhere}
@media(max-width:900px){.splits{grid-template-columns:1fr}}
@media(max-width:720px){.origins{font-size:.88rem;table-layout:fixed}.origins th{font-size:.7rem;font-weight:500;vertical-align:bottom}.origins th:first-child{width:33%}.origins th:nth-child(3){width:18%}.origins th:last-child{width:22%}.origins th,.origins td{padding:10px 5px}.origins th:first-child,.origins td:first-child{padding-left:16px}.origins th:last-child,.origins td:last-child{padding-right:16px}.promo{padding-inline:16px}.metrics.four{grid-template-columns:1fr 1fr}.metrics.four>div{grid-column:auto}.flow{padding-inline:16px}.period button{padding:7px 9px}#visitlist .log{flex-wrap:wrap;gap:8px 12px}#visitlist .log div{order:3;flex:1 0 100%}#visitlist .log time{margin-left:auto}#visitlist .log .chip{min-width:0}}
@media(max-width:670px){.price-row{position:relative}.price-row .mover{position:absolute;right:0;top:18px}.price-row .p-info{padding-right:44px}.sec-row{flex-wrap:wrap}.sec-row .p-info{flex:1 1 60%}}
`],
  "/admin.js":["text/javascript", `'use strict';
${quoteCalculatorJS}
${productArt.toString()}
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const escapeHTML=v=>String(v??'').replace(/[<>"'&]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>n.toLocaleString('ru-RU',{minimumFractionDigits:n%1?2:0,maximumFractionDigits:2})+' USDT';
const buyer=o=>o.currency==='RUB'?o.shown.toLocaleString('ru-RU')+' ₽':(o.currency==='EUR'?'€':'$')+o.shown.toLocaleString('ru-RU',{minimumFractionDigits:o.shown%1?2:0,maximumFractionDigits:2});
const rate=(v,digits=2)=>v.toLocaleString('ru-RU',{minimumFractionDigits:digits,maximumFractionDigits:digits});
const stamp=t=>t?new Date(t).toLocaleString('ru-RU',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}):'Архив';
const label={new:'Новая',working:'В работе',issued:'Выдано',cancelled:'Отменена'};
const noun={new:'Новые',working:'В работе',issued:'Выдано',cancelled:'Отменены'};
const views={orders:'Заявки',plans:'Каталог',analytics:'Сводка',visits:'Посещения',journal:'История',support:'Поддержка',users:'Покупатели'};
const short=o=>'№ '+o.id.substring(0,8).toUpperCase();
const iconPath={play:'M7 4.5v15l12-7.5Z',eye:'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',load:'M12 3v12m-5-5 5 5 5-5M4 20h16',inbox:'M3 13 6 4h12l3 9v7H3v-7Zm0 0h5l2 3h4l2-3h5',shop:'M4 10v11h16V10M2 9l2-6h16l2 6a3.3 3.3 0 0 1-6.7 0 3.3 3.3 0 0 1-6.6 0A3.3 3.3 0 0 1 2 9Zm7 12v-6h6v6',stats:'M4 21V10h3v11zm7 0V3h3v18zm7 0v-7h3v7Z',time:'M3 5v5h5m-5 0a9 9 0 1 1 1 7m8-10v6l3 2',user:'M5 21a7 6 0 0 1 14 0M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',plus:'M4 12h16M12 4v16',tag:'M3 3h10l9 9-10 10-9-9ZM10 8a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',refresh:'M20 3v6h-6M4 21v-6h6M4 9a8.6 8.6 0 0 1 16-1M20 15a8.6 8.6 0 0 1-16 1',search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5.5 5.5',down:'M6 9l6 6 6-6',file:'M5 2h10l4 4v16H5ZM14 2v5h5M8 12h8M8 16h6',close:'M5 5l14 14M5 19 19 5',copy:'M8 8h13v13H8zM15 5V2H3v13h2',check:'M4 12l5 5 11-11',pen:'M4 16 17 3l4 4-13 13-5 1Z M14 6l4 4',package:'M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5M12 12v10m-5-17 9 5'};
const ic=k=>\`<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="\${iconPath[k]}"/></svg>\`;
function logo(b){

 const svg=\`<path fill="#cf603f" d="M8.66 31.52l9.45-5.32.16-.46-.16-.26h-.46L16.07 25l-5.39-.7-5.15-.92-4.97-.85L0 21.82l.05-1.56.85-.92 1.24.07 3.32.25 4.98.35 3.6.27 5.34.55h.84l.13-.34-.28-.2-.23-.18-5.15-3.49-5.57-3.69-2.92-2.12-.42-1.48.82-1.05 1.56.11.48.13 2.96 2.21 4.78 3.51 2.56 1.85 3.81 2.83.33-.23.05-.22-.17-.38-1.91-3.46-2.06-4.13-1.44-3.23-.43-1.54-.1-1.55 1.7-.98 1.71.43.85 1.97 1.29 3.7 2.02 5.04.45 1.5.72 1.4.53-.1.09-.44.21-2.43.41-5.09.34-4.84.05-1.37.66-1.64L29.84 0l1.25.71.48 1.39-.26.9-.58 4.66-.94 5.78-.61 3.87.35.09.39-.39 1.56-2.06 2.58-3.37 3.84-4.86 1.78-1.9 1.52.09 1.2 1.66-.55 1.72-1.39 1.77-2.73 3.54-3.79 4.94-.3.8.33.29.55-.25 3.64-1.55 3.59-1.49 3.14-1.05 1.85-.11 1.02 1.34-.18 1.63-2.25 1.56-3.95 1.54-5.24 2.16-.28.26.14.32 2.6.52 3.37.61 2.81.71 1.73.73.36 1.52-.69 1.35-1.27.26-2.33-.5-3.74-.94-4.67-1.3-.51.09.02.42 2.09 2.33 3.84 4.65 2.32 3.1.12 1.59-1.16 1.18-1.81-.35-2.09-2.24-3.43-4.71-2.2-2.74-.34.14.04.46.98 4.98.82 5.33.33 2.85-.73 1.62-1.83.33-1.22-1.02-.57-2.84-.68-4.5-.84-5.13-.27-.87-.42.04-.38.81-1.93 5.3-1.93 4.92-1.65 3.07-1.82.71-1.59-1.04-.33-1.64 1.71-3.34 2.45-5.32 1.56-3.97-.26-.3-.58.27-3.13 3.73-3.94 4.65-3.01 3.19-2.12.28-1.3-1.47.55-1.8 2.92-3.1 3.65-3.94 2.75-3.52-.19-.35-.46.07-5.45 3.22-4.86 2.8-2.54 1.34-1.79-.32-1.07-1.56.54-1.61Z"/>\`;
 return \`<svg aria-hidden="true" class="mark" viewBox="0 0 48 48">\${svg}</svg>\`
}

const illus={
new:'<path d="M22 17h51v59H22z" fill="#ffffec" transform="rotate(-15 45 45)"/><g transform="rotate(8 53 51)"><path fill="#fffdf3" d="M27 17h49v60H27Z"/><path d="M35 42h32M35 50h32M35 58h22M35 66h27"/><path fill="currentColor" d="M35 25h18v9H35z"/></g><circle cx="73" cy="21" r="13" fill="currentColor"/><path stroke="#fff9ee" d="M73 15v12m-6-6h12"/><path d="m9 52-5-1m83 8 6-3M35 9l-3-7"/>',
working:'<g transform="rotate(14 48 44)"><path fill="#fffdf3" d="M26 14q0 17 17 29-19 15-17 34h44q0-20-17-34 18-12 17-29Z"/><path fill="currentColor" stroke="none" d="M32 25h32q-6 10-16 15-11-6-16-15M30 74q2-9 18-15 14 5 18 15Z"/><path d="M48 40v9m0 4v2M24 13H72M24 78H72" stroke-width="3"/><path d="M29 66q2-7 9-13m26-33-2 2" stroke-width="1.25"/></g><path d="M9 33H3m14-11-5-5m64 40 7 3M85 47h8"/><path d="M77 12q0 10 8 10-8 0-8 10 0-10-8-10 8 0 8-10" fill="#282722"/>',
issued:'<path fill="#fffdf3" d="M14 30 47 15l34 15v37L47 82 14 67Z"/><path fill="currentColor" d="M14 30l33 15v37L14 67ZM30 23l32 15 7-3-33-15Z"/><path d="M47 45l34-15m-19 8v14l7-3V35M21 57l10 5m-10 0 6 3"/><circle cx="75" cy="22" r="15" fill="currentColor"/><path d="m68 22 5 5 9-10" stroke="#fffdf0" stroke-width="3"/><path d="M15 18 9 12m14 1-1-8M8 25l-6-1"/>'
};
const tile=k=>\`<svg class="tile" viewBox="0 0 96 88" aria-hidden="true" fill="none" stroke="#29271f" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">\${illus[k]}</svg>\`;
const letter=\`<svg viewBox="0 0 242 150" class="envelope" aria-hidden="true" stroke="#252520" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none">
<ellipse fill="#252520" opacity=".11" stroke="none" cx="123" cy="136" rx="82" ry="5"/>
<g transform="rotate(-5 120 90)">
<path d="M57 64 115 20q4-3 10 0l61 45-64 56Z" fill="#f3c5a5"/>
<path d="M76 84q-1-17 7-29l-3-35q1-5 6-1l21 13q17-4 29 1l21-16q4-3 4 3l-2 34q12 18 6 35l-45 26Z" fill="#242420"/>
<g fill="#fff9e9" stroke="none"><ellipse cx="104" cy="60" rx="11" ry="14"/><ellipse cx="140" cy="60" rx="11" ry="14"/></g>
<g fill="#22221e"><ellipse cx="107" cy="57" rx="4" ry="8"/><ellipse cx="143" cy="57" rx="4" ry="8"/></g>
<path d="M116 71q5-2 11 0l-5 5Z" fill="#ef855d" stroke="none"/><path d="M114 80q7 1 8-4 3 6 8 4M96 78 82 75m15 7-16 1m68-6 12-4m-11 9 12 1" stroke="#fff7df" stroke-width="1.4"/>
<path d="M56 64v65l131 1V64l-66 37Z" fill="#ed9364"/><path d="M57 127l57-34q7-4 14 0l59 37H56Z" fill="#f7ad7d"/>
<path d="M78 77q-3-10 8-9 13 1 14 15 0 10-10 6-12-5-12-12M163 79q6-10-5-10-12-1-15 14-1 10 8 6 11-4 12-10" fill="#242420"/>
<path stroke="#f8f2dd" stroke-width="1.4" d="M85 78q-3 2-1 6m6-4q-3 2-1 7m62-6q1 0 0 5m5-7q1 1 0 5"/>
<path d="M68 120l3-2m2 3 5-4m2 2 4-2m73 4 9 2" stroke-width="1.2"/></g>
<g fill="#d46842" stroke="none"><path d="M42 25q0 13 12 14-11 3-12 15-1-12-12-14 11-2 12-15M204 63q0 13 12 14-11 3-12 15-1-12-12-14 11-2 12-15"/></g>
<path d="m43 72-9-5m5 17-15-1m18 13-9 5M177 38l4-13m5 20 9-8m-3 17 13-1"/>
</svg>\`;
const badge=k=>\`<span class="chip \${k}"><i></i>\${label[k]}</span>\`;
const opts=(arr,v)=>arr.map(([k,n])=>\`<option value="\${k}" \${k===v?'selected':''}>\${escapeHTML(n)}</option>\`).join('');
const pick=(id,name,values,selected)=>\`<label class="pick"><select id="\${id}" aria-label="\${name}">\${opts(values,selected)}</select>\${ic('down')}</label>\`;
const button=(op,title,style='btn outline',other='')=>\`<button data-op="\${op}" class="\${style}" \${other}>\${title}</button>\`;
const field=(name,id,v,limit,extra='')=>\`<label class="field"><span>\${name}</span><textarea rows="3" maxlength="\${limit}" id="\${id}">\${escapeHTML(v)}</textarea>\${extra}</label>\`;
const actionBtn=(name,id,desc,icon)=>button(name,ic(icon),'round',\`data-id="\${id}" aria-label="\${desc}" title="\${desc}"\`);
const root=$('#dash'),drawer=$('#drawer');
let data={orders:[],plans:[],sections:[]},view='orders',q='',status='all',plan='all',reverse=false,page=1,period=7,orderId='',saving=false,refreshing=false,ack='',toastHandle,newKey='',ready=false;
const planBy=id=>data.plans.find(p=>p.id===id),ticket=id=>data.orders.find(o=>o.id===id);
const fmtItems=o=>o.items.map(i=>i.name+(i.qty>1?' × '+i.qty:'')).join(', ');
const toast=t=>{const el=$('#ticker');el.textContent=t;clearTimeout(toastHandle);el.classList.add('show');toastHandle=setTimeout(()=>el.classList.remove('show'),3100)};
const resetList=()=>{q='';status=plan='all';page=1;reverse=false};
const pickView=()=>Object.hasOwn(views,location.hash.slice(1))?location.hash.slice(1):'orders';
async function query(path='admin',body){
 const res=await fetch('/api/'+path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,cache:'no-store'});
 if(res.status===401){location.replace('/login?next=admin');throw Error('Войдите в Murr ещё раз.')} const out=await res.json().catch(()=>({}));
 if(!res.ok||!Array.isArray(out.orders))throw Object.assign(Error(out.error||'Не удалось получить ответ сервера. Попробуйте снова.'),{status:res.status});
 return out
}
function showError(e){
 const msg=e instanceof TypeError?'Не удалось связаться с магазином. Попробуйте снова.':e.message;
 if(drawer.open){let el=$('#problem');el.hidden=false;el.textContent=msg;if(e.status===409)el.insertAdjacentHTML('beforeend',button('resolve','Загрузить новые данные','btn outline'));el.scrollIntoView({block:'nearest'})}
 else if(!ready)root.innerHTML=\`<div class="box"><div class="blank noline"><h2>Кабинет недоступен</h2><p>\${escapeHTML(msg)}</p><a class="btn outline" href="/">Вернуться в магазин</a></div></div>\`;
 else toast(msg)
}
function updateCounter(){
 const n=data.orders.filter(o=>o.status==='new').length;
 $('#newcount').hidden=!n;$('#newcount').textContent=n;$('#who').textContent=data.email;$('#who').title=data.email
}
async function reload(manual=false){
 if(refreshing||saving)return;
 refreshing=true;const el=$('[data-op=refresh]');el.classList.add('spinning');
 try{
  const fresh=await query();const changed=JSON.stringify(data)!==JSON.stringify(fresh);
  if(!manual&&(drawer.open||saving||$('.murr-quote[open]')||$$('.price-row.dirty').length))return;
  data=fresh;ready=true;updateCounter();if(changed||manual)render();if(manual)toast('Данные обновлены')
 }catch(e){if(manual||!ready)showError(e)}finally{el.classList.remove('spinning');refreshing=false}
}
function render(){
 view=pickView();$('#page-title').textContent=views[view];document.title=views[view]+' · Murr';
 $$('#menu a').forEach(el=>{el.classList.toggle('active',el.hash==='#'+view);if(el.hash==='#'+view)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current')});
 if(!ready)return;
 const focused=document.activeElement?.id==='search',caret=focused?$('#search').selectionStart:0;
 if(view==='orders')inbox();else if(view==='plans')prices();else if(view==='journal')journal();else if(view==='support'){desk();loadThreads()}else if(view==='users'){people();loadUsers()}else if(view==='visits'){visitors();loadVisits()}else analytics();
 if(focused&&$('#search')){$('#search').focus();$('#search').setSelectionRange(caret,caret)}
}
function inbox(){
 root.innerHTML=\`<div class="statset">\${['new','working','issued'].map(k=>\`<button class="statbox \${k} \${status===k?'selected':''}" data-op="filter" data-id="\${k}" aria-pressed="\${k===status}"><div><span>\${noun[k]}</span><strong>\${data.orders.filter(o=>o.status===k).length}</strong></div>\${tile(k)}</button>\`).join('')}</div>
 <div class="box"><div class="tools-admin"><label class="search">\${ic('search')}<input id="search" type="search" aria-label="Поиск по номеру или пользователю" placeholder="Номер или пользователь" value="\${escapeHTML(q)}"></label><div>\${pick('status','Статус',[['all','Все статусы'],...Object.entries(noun)],status)}\${pick('plan','Тариф',[['all','Все тарифы'],...data.plans.map(p=>[p.id,p.name])],plan)}\${button('csv',ic('file')+'CSV','export','aria-label="Скачать CSV" title="Скачать CSV"')}\${button('wipe','Удалить','export wipe','aria-label="Удалить заявки из списка" title="Удалить заявки из списка"')}</div></div><div id="rows"></div></div>\`;
 renderRows()
}
function filtered(){
 const query=q.trim().toLowerCase().replace(/^№\\s*/,'');
 const a=data.orders.filter(o=>(status==='all'||o.status===status)&&(plan==='all'||o.items.some(t=>t.id===plan))&&(!query||[o.id,o.customer,fmtItems(o)].some(s=>(s||'').toLowerCase().includes(query))));
 return reverse?a.reverse():a
}
function renderRows(){
 const list=filtered(),pages=Math.ceil(list.length/12);page=Math.max(1,Math.min(pages,page));
 let block='';
 if(!list.length){const empty=data.orders.length===0;
 block=\`<div class="blank">\${empty?letter:ic('search')}<h2>\${empty?'Заявок пока нет':'Ничего не найдено'}</h2><p>\${empty?'Здесь появятся заказы с витрины.':'Измените запрос или выберите другой статус.'}</p>\${empty?button('create','Создать заявку','btn accent'):button('clear','Сбросить фильтры')}</div>\`}
 else block=\`<table class="sheet"><thead><tr><th><button data-op="sort" aria-label="Поменять порядок по дате">Заявка <i class="\${reverse?'flip':''}">\${ic('down')}</i></button></th><th>Клиент</th><th>Тариф</th><th>Сумма</th><th>Статус</th></tr></thead><tbody>\${list.slice((page-1)*12,page*12).map(o=>\`<tr data-op="open" data-id="\${o.id}"><td><button title="Открыть заявку">\${short(o)}</button><small>\${stamp(o.created)}</small></td><td class="customer" title="\${escapeHTML(o.customer)}">\${escapeHTML(o.customer||'Не указан')}</td><td>\${escapeHTML(fmtItems(o))}</td><td class="money">\${money(o.total)}\${o.currency!=='USD'?'<small>'+buyer(o)+'</small>':''}</td><td>\${badge(o.status)}</td></tr>\`).join('')}</tbody></table>
 <div class="sheet-foot"><span>Заявок в списке · \${list.length}</span>\${pages>1?\`<span>\${page} из \${pages} \${button('prev','Назад','',page===1?'disabled':'')}\${button('next','Далее','',page===pages?'disabled':'')}</span>\`:''}</div>\`;
 $('#rows').innerHTML=block;$('.export').disabled=!list.length;$('.wipe').disabled=!list.length;
}

const paw='<svg aria-hidden="true" class="mark" viewBox="0 0 64 64"><g fill="#e4774a"><path d="M32 31c-9.5 0-17.5 7.4-17.5 15.6 0 6.2 4.9 9.9 10.6 9.9 3 0 4.9-1.6 6.9-1.6s3.9 1.6 6.9 1.6c5.7 0 10.6-3.7 10.6-9.9C49.5 38.4 41.5 31 32 31Z"/><ellipse cx="11.5" cy="29.5" rx="5.6" ry="7.4" transform="rotate(-24 11.5 29.5)"/><ellipse cx="23.8" cy="16" rx="6.2" ry="8.4" transform="rotate(-8 23.8 16)"/><ellipse cx="40.2" cy="16" rx="6.2" ry="8.4" transform="rotate(8 40.2 16)"/><ellipse cx="52.5" cy="29.5" rx="5.6" ry="7.4" transform="rotate(24 52.5 29.5)"/></g></svg>';
const thumb=p=>p?.image?'<img class="mark pic" src="'+escapeHTML(p.image)+'" alt="'+escapeHTML(p.name||'')+'">':p?productArt(p,'mark'):paw;
const sectionName=id=>data.sections.find(c=>c.id===id)?.name||'Без раздела';
const terms=p=>sectionName(p.section)+' · '+(p.period==='once'?'разово':'за месяц')+(p.max>1?' · от '+p.min+' до '+p.max+' шт.':'')+(p.auto?' · автовыдача'+(p.files.length?', файлов: '+p.files.length:''):'');
const mover=(kind,id,i,n,name)=>\`<span class="mover">\${button('up','','nudge up',\`type="button" data-kind="\${kind}" data-id="\${escapeHTML(id)}" \${i?'':'disabled'} aria-label="Поднять · \${name}" title="Поднять"\`)}\${button('down','','nudge',\`type="button" data-kind="\${kind}" data-id="\${escapeHTML(id)}" \${i<n-1?'':'disabled'} aria-label="Опустить · \${name}" title="Опустить"\`)}</span>\`;
function prices(){
 const list=data.plans,parts=data.sections;
 const quotePanel=${JSON.stringify(quoteCalculatorHTML)};
 const inquiries=(data.inquiries||[]).map(p=>\`<div class="sec-row"><div class="p-info">\${thumb(p)}<div><b>\${escapeHTML(p.name)}</b><small>\${escapeHTML(p.note)}</small></div></div><div class="cat-actions"><a class="btn outline" href="/#plan/\${escapeHTML(p.id)}" target="_blank" rel="noopener">На витрине ↗</a>\${p.quoteOnly?'':button('priceoffer','Указать цену','btn dark',\`data-id="\${escapeHTML(p.id)}"\`)}</div></div>\`).join('');
 root.innerHTML=\`\${quotePanel}<div class="box"><div class="box-title"><div><h2>Товары</h2><p class="box-sub">Цены в USDT, это единая валюта расчёта. Услуги с расчётом в чате показаны отдельно.</p></div><div class="cat-actions"><a class="btn outline" href="/">Витрина</a>\${button('prodnew','Добавить товар','btn accent')}</div></div>
 <div class="list-plan">\${list.map((p,i)=>{const n=escapeHTML(p.name);return \`<form class="price-row" data-id="\${escapeHTML(p.id)}">\${mover('products',p.id,i,list.length,n)}<div class="p-info">\${thumb(p)}<div><b>\${n}</b><small>\${escapeHTML(terms(p))}</small>\${button('prodedit','Изменить','plainlink edit',\`type="button" data-id="\${escapeHTML(p.id)}" aria-label="Изменить · \${n}"\`)}</div></div><div class="p-actions"><label class="edit-price"><input inputmode="decimal" autocomplete="off" name="price" aria-label="Цена \${n}" value="\${p.price.toFixed(2).replace('.',',')}">USDT</label><label class="switch"><input type="checkbox" name="available" aria-label="Показывать \${n}" \${p.available?'checked':''}><span>\${p.available?'На витрине':'Скрыт'}</span></label><button class="btn dark save" disabled>Сохранить</button></div><div role="alert" class="error" hidden></div></form>\`}).join('')||'<p class="hint cat-empty">Товаров пока нет. Добавьте первый, и он появится на витрине.</p>'}</div></div>
 \${inquiries?\`<div class="box"><div class="box-title"><div><h2>Тарифы с подтверждением</h2><p class="box-sub">Для оплаты на своём аккаунте уточните тариф и страну выставления счёта. Назовите покупателю полную сумму до перевода.</p></div></div><div class="list-plan">\${inquiries}</div></div>\`:''}
 <div class="box"><div class="box-title"><div><h2>Разделы</h2><p class="box-sub">Кнопки над каталогом на витрине. Раздел без видимых товаров покупателям не показывается.</p></div>\${button('secnew','Добавить раздел','btn dark')}</div>
 <div class="list-plan">\${parts.map((c,i)=>{const n=escapeHTML(c.name),count=list.filter(p=>p.section===c.id).length;return \`<div class="sec-row">\${mover('sections',c.id,i,parts.length,n)}<div class="p-info"><div><b>\${n}</b><small>Товаров: \${count}</small></div></div><div class="cat-actions">\${button('secedit','Переименовать','btn outline',\`data-id="\${escapeHTML(c.id)}"\`)}\${button('secdrop','Удалить','btn outline',\`data-id="\${escapeHTML(c.id)}"\`)}</div></div>\`}).join('')||'<p class="hint cat-empty">Разделов пока нет. Без них витрина показывает все товары подряд.</p>'}</div></div>
 <p class="footnote">Изменения действуют с момента сохранения. В уже оформленных заявках название и цена останутся прежними.</p><div class="box" id="fxbox"></div>\`;
 fxBox();loadFx()
}
// ---- product editor
let draft=null;
const entry=(name,id,v,limit,extra='',attrs='')=>\`<label class="field"><span>\${name}</span><input id="\${id}" maxlength="\${limit}" autocomplete="off" value="\${escapeHTML(v)}" \${attrs}>\${extra?\`<small>\${extra}</small>\`:''}</label>\`;
const area=(name,id,v,limit,rows,extra='')=>\`<label class="field"><span>\${name}</span><textarea id="\${id}" rows="\${rows}" maxlength="\${limit}">\${escapeHTML(v)}</textarea>\${extra?\`<small>\${extra}</small>\`:''}</label>\`;
const shot=()=>draft.image?\`<img src="\${escapeHTML(draft.image)}" alt="Картинка товара">\`:'<span>Картинки нет, на витрине будет значок.</span>';
function editProduct(id,offer){
 const p=id?planBy(id):offer?{...offer,section:'',files:[],gift:''}:{name:'',note:'',body:'',features:[],price:0,available:true,section:'',period:'month',min:1,max:1,image:'',auto:false,gift:'',files:[]};if(!p)return;
 draft={id,offer:offer?.id,image:p.image,files:[...p.files]};
 pop(id?'Изменить товар':'Новый товар',\`\${entry('Название','pname',p.name,80)}
 <label class="field"><span>Раздел</span>\${pick('psection','Раздел',[['','Без раздела'],...data.sections.map(c=>[c.id,c.name])],p.section)}</label>
 <div class="field"><span>Картинка</span><div class="shot" id="pshot">\${shot()}</div><div class="cat-actions">\${button('picpick','Загрузить картинку','btn outline')}\${button('picdrop','Убрать','btn outline','id="picdrop" '+(p.image?'':'hidden'))}</div><input type="file" id="pfile" accept="image/png,image/jpeg,image/webp" hidden><small>PNG, JPG или WebP. Лучше горизонтальная, 16 на 9: на карточке края обрезаются.</small></div>
 \${entry('Короткое описание','pnote',p.note,160,'Одна строка под названием на карточке.')}
 \${area('Полное описание','pbody',p.body,3000,6,'Видно, когда покупатель открывает товар.')}
 \${area('Что входит','pfeatures',p.features.join('\\n'),3700,4,'Каждый пункт с новой строки, до 12 пунктов по 300 знаков.')}
 <div class="pair-fields">\${entry('Цена, USDT','pprice',p.price?p.price.toFixed(2).replace('.',','):'',9,'','inputmode="decimal" placeholder="20"')}<label class="field perunit"><span>Оплата</span>\${pick('pperiod','Оплата',[['month','За месяц'],['once','Разовая']],p.period)}</label></div>
 <div class="pair-fields perunit">\${entry('Минимум в заказе','pmin',p.min,4,'','inputmode="numeric"')}\${entry('Максимум в заказе','pmax',p.max,4,'','inputmode="numeric"')}</div>
 <div class="handover"><label class="switch"><input type="checkbox" id="pauto" \${p.auto?'checked':''}><span>Выдавать автоматически после оплаты</span></label><p class="hint">Для гайдов, PDF и других файлов. Покупатель получит их в кабинете сразу, заказ закроется без вашего участия. Такой товар продаётся разово, по одной штуке.</p>
 <div id="pgoods"><div class="field"><span>Файлы для покупателя</span><div id="pfiles">\${fileRows()}</div><div class="cat-actions">\${button('filepick','Добавить файлы','btn outline','type="button"')}</div><input type="file" id="pattach" accept="\${KINDS}" multiple hidden><small>PDF, EPUB, ZIP, документы, картинки, MP3 или MP4. До 10 файлов, каждый до 20 МБ. Кто уже купил, сохранит прежние файлы.</small></div>
 \${area('Текст после оплаты','pgift',p.gift,2000,4,'Необязательно. Инструкция или ссылка, например на большой файл или закрытый канал. До оплаты текст никому не виден.')}</div></div>
 <label class="switch field"><input type="checkbox" id="pavailable" \${p.available?'checked':''}><span>Показывать на витрине</span></label>
 <div class="modal-foot">\${button('prodsave',id?'Сохранить':'Добавить товар','btn accent')}</div>\${id?button('proddrop','Удалить товар','subtle','data-id="'+escapeHTML(id)+'"'):''}\`);handover()
}
const KINDS='.pdf,.epub,.zip,.txt,.md,.csv,.docx,.xlsx,.pptx,.png,.jpg,.jpeg,.webp,.mp3,.mp4';
const weight=n=>n<1048576?Math.max(1,Math.round(n/1024))+' КБ':(n/1048576).toLocaleString('ru-RU',{maximumFractionDigits:1})+' МБ';
const fileRows=()=>draft.files.map((f,i)=>\`<div class="line-item"><div><a class="plainlink" href="/api/file/\${f.id}" download>\${escapeHTML(f.name)}</a><small>\${weight(f.size)}</small></div>\${button('filedrop','Убрать','btn outline',\`type="button" data-id="\${f.id}" aria-label="Убрать · \${escapeHTML(f.name)}"\`)}</div>\`).join('')||'<p class="hint">Файлов пока нет.</p>';
function handover(){const auto=$('#pauto').checked;$('#pgoods').hidden=!auto;$$('.perunit').forEach(el=>el.hidden=auto)}
async function attach(list){
 if(!list.length||!draft)return;const mine=draft,btn=$('[data-op=filepick]');btn.disabled=true;
 try{
  for(const file of list){
   if(mine.files.length>=10)throw Error('К товару можно приложить до 10 файлов.');
   if(file.size>20*1048576)throw Error('Файл «'+file.name+'» больше 20 МБ. Загрузите его в облако и дайте ссылку в тексте после оплаты.');
   btn.textContent='Загружаем «'+file.name.slice(0,40)+'»…';
   const res=await fetch('/api/admin/file?name='+encodeURIComponent(file.name),{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});
   const out=await res.json().catch(()=>({}));if(!res.ok)throw Error(out.error||'Не удалось загрузить файл «'+file.name+'». Попробуйте ещё раз.');
   mine.files.push(out);if(draft===mine&&$('#pfiles'))$('#pfiles').innerHTML=fileRows()
  }
 }finally{if(btn.isConnected){btn.disabled=false;btn.textContent='Добавить файлы';$('#pattach').value=''}}
}
// Pictures are scaled down and re-encoded here, which also strips camera data such as the place a photo was taken.
async function shrink(file){
 let bitmap;try{bitmap=await createImageBitmap(file)}catch{throw Error('Не удалось открыть картинку. Подойдут PNG, JPG или WebP.')}
 const encode=(side,type,quality)=>new Promise(resolve=>{
  const k=Math.min(1,side/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*k));canvas.height=Math.max(1,Math.round(bitmap.height*k));
  const pen=canvas.getContext('2d');if(type==='image/jpeg'){pen.fillStyle='#fffefa';pen.fillRect(0,0,canvas.width,canvas.height)}
  pen.imageSmoothingQuality='high';pen.drawImage(bitmap,0,0,canvas.width,canvas.height);canvas.toBlob(resolve,type,quality)
 });
 for(const side of [1200,800]){
  let blob=await encode(side,'image/webp',.86);if(blob?.type!=='image/webp')blob=await encode(side,'image/jpeg',.86);
  if(blob&&blob.size<=1400000)return blob
 }
 throw Error('Картинка слишком большая. Попробуйте другую.')
}
async function usePicture(file){
 if(!file||!draft)return;const mine=draft,btn=$('[data-op=picpick]');btn.disabled=true;btn.textContent='Загружаем…';
 try{
  const blob=await shrink(file),res=await fetch('/api/admin/image',{method:'POST',headers:{'Content-Type':blob.type},body:blob});
  const out=await res.json().catch(()=>({}));if(!res.ok)throw Error(out.error||'Не удалось загрузить картинку. Попробуйте ещё раз.');
  if(draft!==mine||!$('#pshot'))return;
  draft.image=out.image;$('#pshot').innerHTML=shot();$('#picdrop').hidden=false
 }finally{if(btn.isConnected){btn.disabled=false;btn.textContent='Загрузить картинку';$('#pfile').value=''}}
}
async function saveProduct(){
 const auto=$('#pauto').checked,price=parseUSD($('#pprice').value),min=auto?1:Number($('#pmin').value),max=auto?1:Number($('#pmax').value),wrong=(id,text)=>{$(id).focus();throw Error(text)};
 if(!$('#pname').value.trim())wrong('#pname','Укажите название товара.');
 if(!(price>=.01))wrong('#pprice','Укажите цену от 0,01 до 99 999,99 USDT.');
 if(!Number.isInteger(min)||min<1)wrong('#pmin','Минимум в заказе: целое число от 1.');
 if(!Number.isInteger(max)||max<min||max>1000)wrong('#pmax','Максимум в заказе: целое число от минимума до 1000.');
 if($('[data-op=filepick]').disabled)throw Error('Дождитесь, пока загрузятся файлы.');
 if(auto&&!draft.files.length&&!$('#pgift').value.trim())wrong('#pgift','Добавьте файл или текст, который получит покупатель.');
 const features=$('#pfeatures').value.split('\\n').map(x=>x.trim()).filter(Boolean);
 if(features.length>12||features.some(x=>x.length>300))wrong('#pfeatures','«Что входит»: до 12 пунктов, каждый до 300 знаков.');
 await ask('admin/product',{...(draft.id?{id:draft.id}:{}),...(draft.offer?{offer:draft.offer}:{}),name:$('#pname').value,note:$('#pnote').value,body:$('#pbody').value,features,price,available:$('#pavailable').checked,section:$('#psection').value,period:auto?'once':$('#pperiod').value,min,max,image:draft.image,auto,gift:$('#pgift').value,files:draft.files.map(f=>f.id)});
 await settled(draft.id?'Товар сохранён':'Товар добавлен')
}
function editSection(id){
 const c=id?data.sections.find(x=>x.id===id):{name:''};if(!c)return;draft={id};
 pop(id?'Переименовать раздел':'Новый раздел',entry('Название','sname',c.name,40,'Например, «Нейросети» или «Для команды».')+\`<div class="modal-foot">\${button('secsave',id?'Сохранить':'Добавить раздел','btn accent')}</div>\`);$('#sname').focus()
}
async function settled(text){data=await query();draft=null;drawer.close();updateCounter();render();toast(text)}
async function move(kind,id,step){
 const list=data[kind==='products'?'plans':'sections'],ids=list.map(x=>x.id),at=ids.indexOf(id);if(at<0||!ids[at+step])return;
 [ids[at],ids[at+step]]=[ids[at+step],ids[at]];await ask('admin/arrange',{kind,ids});data=await query();render();
 const same=$$('.nudge[data-kind="'+kind+'"]').filter(x=>x.dataset.id===id);(same.find(x=>x.dataset.op===(step<0?'up':'down')&&!x.disabled)||same.find(x=>!x.disabled))?.focus()
}
let fxInfo=null,threads=[],talk=null,buyers=[];
async function ask(path,body){
 const res=await fetch('/api/'+path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,cache:'no-store'});
 if(res.status===401){location.replace('/login?next=admin');throw Error('Войдите в Murr ещё раз.')} const out=await res.json().catch(()=>({}));
 if(!res.ok)throw Object.assign(Error(out.error||'Не удалось получить ответ сервера. Попробуйте снова.'),{status:res.status});
 return out
}
function fxBox(){
 const el=$('#fxbox');if(!el)return;const f=fxInfo;
 if(!f){el.innerHTML=\`<div class="box-title"><div><h2>Курс валют</h2><p class="box-sub">Загружаем курс…</p></div></div>\`;return}
 el.innerHTML=\`<div class="box-title"><div><h2>Курс валют</h2><p class="box-sub">\${f.market?\`Источник \${escapeHTML(f.source)}\${f.updated?' · обновлён '+stamp(f.updated):''}. \${f.pinned?'Курс задан переменной MURR_FX_FIXED.':'Обновляется раз в час.'}\`:'Курс пока не получен. Все цены показываются в долларах.'}</p></div>\${f.pinned?'':button('fxrefresh','Обновить курс')}</div>\${f.market?\`<div class="fx-grid"><div><span>Рынок</span><b>1 USDT = \${rate(f.market.RUB)} ₽</b><b>1 USDT = \${rate(f.market.EUR,4)} €</b></div><div><span>На витрине с наценкой</span><b>1 USDT = \${rate(f.rates.RUB)} ₽</b><b>1 USDT = \${rate(f.rates.EUR,4)} €</b></div><form id="fxform"><label class="field"><span>Наценка на курс, %</span><input id="markup" inputmode="decimal" autocomplete="off" value="\${String(f.markup).replace('.',',')}"></label><button class="btn dark">Сохранить</button></form></div><div class="error" id="fxerr" role="alert" hidden></div>\`:''}<p class="footnote fx-note">Доллар считается один к одному с USDT. Европа видит цены в евро, страны СНГ в рублях, Беларусь и остальные в долларах. Покупатель может сменить валюту сам.</p>\`
}
async function loadFx(){try{fxInfo=await ask('admin/fx');fxBox()}catch(e){const el=$('#fxbox .box-sub');if(el)el.textContent=e.message}}
async function saveFx(){
 const raw=$('#markup').value.trim().replace(',','.'),value=Number(raw),err=$('#fxerr');err.hidden=true;
 if(!/^\\d{1,3}(\\.\\d)?$/.test(raw)||value>100){err.textContent='Наценка: от 0 до 100 процентов, с шагом 0,1.';err.hidden=false;return}
 fxInfo=await ask('admin/fx',{markup:value});fxBox();toast('Наценка сохранена')
}
function supportCount(){const n=threads.reduce((sum,t)=>sum+t.unread,0),el=$('#helpcount');el.hidden=!n;el.textContent=n}
async function loadThreads(){
 try{
  threads=(await ask('admin/support')).threads;supportCount();
  if(view==='support'&&!drawer.open)desk();
  if(drawer.open&&$('#talk')&&talk){const fresh=await ask('admin/support?thread='+encodeURIComponent(talk.thread));if(fresh.messages.length!==talk.messages.length&&$('#talk')){talk=fresh;$('#talk').innerHTML=talkBody();$('#talk').scrollTop=$('#talk').scrollHeight}}
 }catch(e){if(view==='support'&&!drawer.open&&ready)toast(e.message)}
}
let aiInfo=null,tgInfo=null,wallet=null;
const kinds={topup:'Пополнение',order:'Оплата заказа',refund:'Возврат',adjust:'Корректировка'};
function walletBox(stay){
 const w=wallet;
 pop('Баланс · '+escapeHTML(w.login),\`<div class="info"><div class="total wallet-sum"><span>На балансе</span><b>\${money(w.balance)}</b></div></div><label class="field"><span>Сумма, USDT</span><input id="wamount" inputmode="decimal" autocomplete="off" placeholder="Например, 20"></label><label class="field"><span>Комментарий</span><input id="wnote" maxlength="200" autocomplete="off" placeholder="Например, СБП, 1 800 ₽"></label><div class="modal-foot">\${button('wadd','Начислить','btn accent')}\${button('wtake','Списать','btn outline')}</div><p class="hint">Начисляйте после того, как получили оплату. Списание нужно, чтобы исправить ошибку.</p><h3 class="wallet-title">История</h3>\${w.history.map(h=>\`<div class="line-item"><div><b>\${kinds[h.kind]}\${h.note?' · '+escapeHTML(h.note):''}</b><small>\${stamp(h.created)}\${h.order?' · № '+h.order.substring(0,8).toUpperCase():''}</small></div><strong>\${h.amount>0?'+':'−'}\${money(Math.abs(h.amount))}</strong></div>\`).join('')||'<p class="hint">Операций пока нет.</p>'}\`,stay)
}
// Payment receipts of one buyer. The buyer uploads them in the profile, the shop adds those sent in person.
let slips=null;
function slipBox(){
 pop('Чеки · '+escapeHTML(slips.login),\`\${slips.list.map(r=>\`<div class="line-item"><div><a class="plainlink" href="/api/receipts/\${r.id}" download>\${escapeHTML(r.name)}</a><small>\${stamp(r.created)} · \${weight(r.size)} · \${r.author==='shop'?'добавили вы':'загрузил покупатель'}\${r.fresh?' · новый':''}</small></div>\${button('slipdrop','Удалить','btn outline','data-id="'+r.id+'" aria-label="Удалить · '+escapeHTML(r.name)+'"')}</div>\`).join('')||'<p class="hint">Чеков пока нет.</p>'}<div class="modal-foot">\${button('slippick','Добавить чек','btn accent')}</div><input type="file" id="slipfile" accept="application/pdf,.pdf" multiple hidden><p class="hint">Добавьте PDF до 5 МБ, если покупатель прислал чек лично. Он увидит его в своём профиле с пометкой «добавил магазин».</p>\`,true);
 const u=buyers.find(b=>b.login===slips.login);if(u){u.receipts=slips.list.length;u.fresh=0;if(view==='users')people()}
}
async function addSlips(files){
 if(!files.length||!slips)return;
 const mine=slips,btn=$('[data-op=slippick]');btn.disabled=true;
 try{
  for(const file of files){
   if(file.size>5*1048576)throw Error('Файл «'+file.name+'» больше 5 МБ.');
   if(slips===mine&&btn.isConnected)btn.textContent='Загружаем «'+file.name.slice(0,40)+'»…';
   const res=await fetch('/api/admin/receipts?'+new URLSearchParams({login:mine.login,name:file.name}),{method:'POST',headers:{'Content-Type':'application/pdf'},body:file});
   const out=await res.json().catch(()=>({}));if(!res.ok)throw Error(out.error||'Не удалось загрузить чек «'+file.name+'». Попробуйте ещё раз.');
   mine.list=out.receipts
  }
  toast(files.length>1?'Чеки добавлены':'Чек добавлен')
 }finally{if(slips===mine&&$('#slipfile'))slipBox()}
}
function tgBox(){
 const el=$('#tgbox');if(!el)return;const t=tgInfo;
 if(!t){el.innerHTML=\`<div class="box-title"><div><h2>Беседа в Telegram</h2><p class="box-sub">Загружаем настройки…</p></div></div>\`;return}
 const sub=!t.configured?'Бот не подключён. Заявки и обращения видны только в админке.':t.chat?\`Уведомления приходят в беседу «\${escapeHTML(t.chat.title||t.chat.id)}». Список заказов в работе приходит в \${t.hour}:00, часовой пояс \${escapeHTML(t.zone)}.\`:\`Бот \${t.name?'@'+escapeHTML(t.name)+' ':''}подключён, беседа не выбрана.\`;
 const tail=!t.configured?\`<p class="footnote fx-note">Создайте бота у @BotFather, задайте на платформе переменную TELEGRAM_BOT_TOKEN и перезапустите приложение.</p>\`
  :t.chat?\`<p class="footnote fx-note">Под заявкой в беседе есть кнопки «В работе», «Готово» и «Отказ», под ответом помощника оценки. Чтобы уточнить ответ помощника, ответьте на его сообщение в беседе: покупатель получит ваш текст отдельным сообщением. Нажимать кнопки может любой участник беседы.</p>\`
  :\`<div class="tg-pick">\${t.found.length?t.found.map(c=>button('tgpick',escapeHTML(c.title),'btn outline','data-id="'+escapeHTML(c.id)+'"')).join(''):''}\${button('tgfind','Обновить список')}</div><p class="footnote fx-note">\${t.found.length?'Нажмите на название беседы, чтобы выбрать её.':\`Беседа появится здесь, когда бот получит из неё событие. Напишите в беседе /start@\${t.name?escapeHTML(t.name):'имя_бота'} или удалите бота из беседы и добавьте снова, затем нажмите «Обновить список».\`}</p>\${t.trouble?\`<div class="error tg-error" role="alert">Telegram не отдаёт события: \${escapeHTML(t.trouble)}. Так бывает, если этим ботом пользуется другая программа или у него настроен webhook.</div>\`:''}\`;
 el.innerHTML=\`<div class="box-title"><div><h2>Беседа в Telegram</h2><p class="box-sub">\${sub}</p></div>\${t.configured&&t.chat?\`<div class="tg-actions">\${button('tgtest','Проверить')}\${button('tgdigest','Список сейчас')}\${t.pinned?'':button('tgoff','Отключить')}</div>\`:''}</div>\${tail}\`
}
async function loadTg(){try{tgInfo=await ask('admin/telegram');tgBox()}catch(e){const el=$('#tgbox .box-sub');if(el)el.textContent=e.message}}
function aiBox(){
 const el=$('#aibox');if(!el)return;const a=aiInfo;
 if(!a){el.innerHTML=\`<div class="box-title"><div><h2>Автоответчик</h2><p class="box-sub">Загружаем настройки…</p></div></div>\`;return}
 el.innerHTML=\`<div class="box-title"><div><h2>Автоответчик</h2><p class="box-sub">\${a.configured?\`Модель \${escapeHTML(a.model)}. Ответов за сутки: \${a.today} из \${a.dailyLimit}. Оценки за 30 дней: 👍 \${a.liked} · 👎 \${a.disliked}.\`:'Ключ OpenRouter не задан. На обращения отвечаете только вы.'}</p></div>\${a.configured?\`<label class="switch"><input type="checkbox" id="aion" aria-label="Автоответчик" \${a.enabled?'checked':''}><span>\${a.enabled?'Включён':'Выключен'}</span></label>\`:''}</div>\${a.configured?\`<form id="aiform" class="ai-form"><label class="field"><span>Сведения для помощника</span><textarea id="ainotes" rows="5" maxlength="4000">\${escapeHTML(a.notes)}</textarea><small>Условия, сроки, способы оплаты и всё, что покупателю можно сообщать. На вопросы, которых здесь нет, помощник не отвечает сам и передаёт их вам.</small></label><div class="ai-foot"><button class="btn dark">Сохранить</button><span class="footnote">Помощник отвечает первым. Когда вы пишете в переписке, он полчаса в неё не вмешивается.</span></div></form>\`:\`<p class="footnote fx-note">Чтобы включить, задайте на платформе переменную OPENROUTER_API_KEY и перезапустите приложение.</p>\`}\`
}
async function loadAi(){try{aiInfo=await ask('admin/assistant');aiBox()}catch(e){const el=$('#aibox .box-sub');if(el)el.textContent=e.message}}
const isDirect=t=>t.thread.startsWith('direct-');
function desk(){
 if(!$('#threadbox')){root.innerHTML=\`<div class="box" id="aibox"></div><div class="box" id="tgbox"></div><div id="threadbox"></div>\`;aiBox();loadAi();tgBox();loadTg()}
 $('#threadbox').innerHTML=\`<div class="box"><div class="box-title"><div><h2>Переписка</h2><p class="box-sub">Окно поддержки на витрине и вкладка «Сообщения» в кабинетах покупателей. Последние идут первыми. Написать первым можно из раздела «Покупатели» или из заявки.</p></div></div>\${threads.map(t=>\`<button class="log" data-op="thread" data-id="\${escapeHTML(t.thread)}"><span class="chip \${t.unread?'new':t.author==='staff'?'issued':'working'}"><i></i>\${t.unread?'Новое · '+t.unread:t.bot?'Автоответ':t.author==='staff'?isDirect(t)?'Отправлено':'Отвечено':'Прочитано'}</span><div><b>\${escapeHTML(t.label)}</b><small>\${isDirect(t)?'Сообщения':'Поддержка'} · \${escapeHTML(t.last.slice(0,140))}</small></div><time>\${stamp(t.created)}</time></button>\`).join('')||\`<div class="blank">\${letter}<h2>Обращений пока нет</h2><p>Здесь появятся сообщения покупателей из окна поддержки.</p></div>\`}</div>\`
}
const talkBody=()=>talk.messages.map(m=>\`<div class="msg \${m.author==='staff'?'mine':'theirs'}">\${m.bot?'<span class="bot">Автоответ'+(m.rating>0?' · 👍':m.rating<0?' · 👎':'')+(m.corrected?' · уточнён':'')+'</span>':''}<p>\${escapeHTML(m.body)}</p><time>\${stamp(m.created)}</time></div>\`).join('');
function openThread(stay){
 const b=talk.buyer,name=b?b.login:threads.find(t=>t.thread===talk.thread)?.label||'Покупатель';
 pop(escapeHTML(name),\`\${b?\`<div class="info"><div class="p-head">\${ic('user')}<span>\${escapeHTML(b.name||b.login)}\${b.contact?' · '+escapeHTML(b.contact):''}</span></div></div>\`:'<p class="hint">Гость без аккаунта. Ответ он увидит в том же браузере, с которого писал.</p>'}\${isDirect(talk)?'<p class="hint">Покупатель видит эту переписку в кабинете, во вкладке «Сообщения». Автоответчик в ней не участвует. </p><p class="hint">'+(b?.telegram||b?.browsers?'Уведомление придёт покупателю: '+[b.telegram?'в Telegram':'',b.browsers?'в браузер':''].filter(Boolean).join(' и ')+'.':'Уведомления покупатель не включил. Новое сообщение он увидит, когда зайдёт на сайт.')+'</p>':''}<div class="chat" id="talk">\${talkBody()||'<p class="hint">Сообщений пока нет. Напишите первым.</p>'}</div>\${field(isDirect(talk)?'Сообщение':'Ответ','reply','',1000)}\${button('reply','Отправить','btn accent full')}\`,stay);
 const el=$('#talk');el.scrollTop=el.scrollHeight
}
async function loadUsers(){try{buyers=(await ask('admin/users')).users;if(view==='users'&&!drawer.open)people()}catch(e){if(ready)toast(e.message)}}
function people(){
 root.innerHTML=\`<div class="box"><div class="box-title"><div><h2>Покупатели</h2><p class="box-sub">Аккаунты, созданные на витрине. Откуда пришёл покупатель, запоминается при регистрации.</p></div></div>\${buyers.length?\`<table class="sheet people"><thead><tr><th>Логин</th><th>Откуда</th><th>Контакт</th><th>Баланс</th><th>Заказы</th><th>Создан</th><th></th></tr></thead><tbody>\${buyers.map(u=>\`<tr><td><b>\${escapeHTML(u.login)}</b>\${u.name?'<small>'+escapeHTML(u.name)+'</small>':''}</td><td>\${escapeHTML(u.source||'Нет данных')}\${u.campaign?'<small>'+escapeHTML(u.campaign)+'</small>':''}\${u.heard&&u.heard!==u.source?'<small>Со слов: '+escapeHTML(u.heard)+'</small>':''}</td><td>\${escapeHTML(u.contact||'Не указан')}</td><td class="money">\${money(u.balance)}</td><td>\${u.orders}</td><td>\${stamp(u.created)}</td><td class="acts">\${button('write','Написать','btn dark','data-id="'+escapeHTML(u.login)+'"')}\${button('wallet','Баланс','btn outline','data-id="'+escapeHTML(u.login)+'"')}\${button('slips','Чеки'+(u.receipts?' · '+u.receipts:'')+(u.fresh?' <em>новый</em>':''),'btn outline','data-id="'+escapeHTML(u.login)+'"')}\${button('newpass','Новый пароль','btn outline','data-id="'+escapeHTML(u.login)+'"')}</td></tr>\`).join('')}</tbody></table>\`:\`<div class="blank">\${letter}<h2>Аккаунтов пока нет</h2><p>Покупатель создаёт аккаунт сам, в профиле на витрине.</p></div>\`}</div><p class="footnote">Пароли хранятся в виде хеша, увидеть их нельзя. Если покупатель забыл пароль, выдайте новый и передайте его лично.</p>\`
}
const parseUSD=t=>/^\\d{1,5}([.,]\\d{1,2})?$/.test(t.trim())?Number(t.trim().replace(',','.')):NaN;
function dirty(row){
 const p=planBy(row.dataset.id),visible=row.elements.available.checked;
 row.querySelector('.switch span').textContent=visible?'На витрине':'Скрыт';
 const changed=parseUSD(row.elements.price.value)!==p.price||visible!==p.available;
 row.classList.toggle('dirty',changed);row.querySelector('.save').disabled=!changed;row.querySelector('.error').hidden=true
}
async function savePrice(row){
 if(saving||!row.classList.contains('dirty'))return;
 const id=row.dataset.id,price=parseUSD(row.elements.price.value),available=row.elements.available.checked;
 const err=row.querySelector('.error'),btn=row.querySelector('.save');
 if(!Number.isFinite(price)||price<.01||price>99999.99){err.textContent='Укажите цену от 0,01 до 99 999,99 USDT с точностью до цента.';err.hidden=false;return}
 saving=true;row.elements.price.disabled=row.elements.available.disabled=btn.disabled=true;btn.textContent='Сохраняем…';
 try{
  const fresh=await query('admin/plan',{id,price,available});data=fresh;updateCounter();row.elements.price.value=price.toFixed(2).replace('.',',');dirty(row);
  toast(planBy(id).name+(available?' · '+money(price):' скрыт с витрины'))
 }catch(e){err.textContent=e.message;err.hidden=false;btn.disabled=false}
 finally{saving=false;row.elements.price.disabled=row.elements.available.disabled=false;btn.textContent='Сохранить'}
}
function journal(){
 const events=data.orders.flatMap(o=>o.history.map(a=>({...a,order:o}))).sort((a,b)=>(b.at||'').localeCompare(a.at||''));
 root.innerHTML=\`<div class="box"><div class="box-title"><div><h2>Движение заявок</h2><p class="box-sub">Последние изменения статусов идут первыми.</p></div></div>\${events.map(e=>\`<button class="log" data-op="open" data-id="\${e.order.id}">\${badge(e.status)}<div><b>\${short(e.order)} · \${escapeHTML(fmtItems(e.order))}</b><small>\${escapeHTML(e.order.customer)}</small></div><time>\${stamp(e.at)}</time></button>\`).join('')||\`<div class="blank">\${letter}<h2>Пока нет событий</h2>\${button('create','Создать заявку','btn accent')}</div>\`}</div>\`;
}
function analytics(){
 const start=new Date();start.setHours(0,0,0,0);start.setDate(start.getDate()-(period-1));
 const selected=data.orders.filter(o=>new Date(o.created)>=start),filled=selected.filter(o=>o.status==='issued');
 const totals=arr=>money(arr.reduce((s,o)=>s+Math.round(o.total*100),0)/100);
 const counts=Array.from({length:period},(_,i)=>{const a=new Date(start);a.setDate(a.getDate()+i);const b=new Date(a);b.setDate(b.getDate()+1);return {count:selected.filter(o=>new Date(o.created)>=a&&new Date(o.created)<b).length,day:a.toLocaleDateString('ru-RU',{day:'2-digit',month:'2-digit'})}});
 const max=Math.max(1,...counts.map(c=>c.count));
 const planRows=data.plans.map(p=>{const it=selected.filter(o=>o.status!=='cancelled').flatMap(o=>o.items.filter(i=>i.id===p.id));return {p,count:it.length,total:it.reduce((s,i)=>s+i.qty*Math.round(i.price*100),0)/100}}).sort((a,b)=>b.count-a.count);
 root.innerHTML=\`<section class="box"><div class="box-title"><h2>Заявки по дням</h2><div class="period">\${[7,14].map(n=>button('period',n+' дней',period===n?'active':'','data-id="'+n+'"')).join('')}</div></div>
 <div class="metrics"><div><span>Получено</span><strong>\${selected.length}</strong></div><div><span>Выдано</span><strong>\${filled.length}</strong></div><div><span>Сумма выданных</span><strong>\${totals(filled)}</strong></div></div><div class="chart">\${counts.map(c=>\`<div class="column" title="\${c.day} · \${c.count}"><span>\${c.count}</span><i style="height:\${c.count?Math.round(115*c.count/max):2}px"></i><time>\${c.day}</time></div>\`).join('')}</div></section>
 <div class="box"><div class="box-title"><div><h2>Спрос по тарифам</h2><p class="box-sub">Количество заявок и сумма без отменённых заказов.</p></div></div>\${planRows.map(r=>\`<div class="rank"><span>\${escapeHTML(r.p.name)}</span><div class="track"><div style="width:\${100*r.count/(planRows[0].count||1)}%"></div></div><b>\${r.count}</b><strong>\${money(r.total)}</strong></div>\`).join('')}</div>
 <p class="footnote">Период определяется по дате создания заявки в вашем часовом поясе.</p>\`
}
// ---- visits: sessions on the storefront, their sources, devices and steps
let traffic=null,span=7,qualityMode='clean',narrow={},leaf=1,linkPage=1,asked=0,visit=null;
const stepName={open:'Открыл страницу',external:'Вернулся из другого источника',product:'Открыл товар',cart:'Добавил в корзину',checkout:'Перешёл к оформлению',compare:'Сравнивал товары',auth:'Открыл форму входа',signup:'Создал аккаунт',signin:'Вошёл в аккаунт',order:'Оформил заказ',support:'Открыл поддержку',message:'Написал магазину',payform:'Открыл форму оплаты в USDT',payrequest:'Отправил заявку на оплату в USDT'};
const landName=(()=>{let names;try{names=new Intl.DisplayNames(['ru'],{type:'region'})}catch{}return code=>{if(!code)return 'Не определена';if(code==='T1')return 'Сеть Tor';try{return names?.of(code)||code}catch{return code}}})();
const groupTitle={source:'Откуда пришли',country:'Страны',device:'Устройства',os:'Системы',browser:'Браузеры',campaign:'Кампании'};
const linkTitle=r=>[r.source,r.campaign].filter(Boolean).join(' · ');
function valueName(by,v){
 if(by==='link'){const item=JSON.parse(v);return 'Ссылка · '+linkTitle(item)+' · '+item.landing}
 return by==='country'?landName(v):v||'Без метки'
}
const plural=(n,one,few,many)=>{const a=n%100,b=n%10;return n.toLocaleString('ru-RU')+' '+(a>10&&a<20?many:b===1?one:b>1&&b<5?few:many)};
const spent=ms=>{const sec=Math.round(ms/1000);return sec<60?sec+' с':sec<3600?Math.floor(sec/60)+' мин'+(sec<600&&sec%60?' '+sec%60+' с':''):Math.floor(sec/3600)+' ч '+Math.floor(sec%3600/60)+' мин'};
const share=(n,all)=>all?(n&&n/all<.01?'<1':Math.round(100*n/all))+'%':'0%';
const visitName=v=>v.login||'Гость '+v.visitor;
const place=v=>[landName(v.country),v.city].filter(Boolean).join(', ');
const gadget=v=>[v.model||v.device,v.os,v.browser].filter(Boolean).join(', ');
const far=v=>{const k=v.reached,[cls,text]=k.includes('order')?['issued','Заказ']:k.includes('payrequest')?['working','Заявка USDT']:k.includes('payform')?['working','Форма USDT']:k.includes('checkout')?['working','Оформление']:k.includes('cart')?['working','Корзина']:k.includes('signup')?['working','Регистрация']:k.includes('signin')?['working','Вход']:k.includes('product')?['new','Смотрел товар']:['cancelled','Зашёл'];return '<span class="chip '+cls+'"><i></i>'+text+'</span>'};
async function loadVisits(){
 const turn=++asked,want=new URLSearchParams({days:span,page:leaf,linkPage,quality:qualityMode,...narrow});
 try{const fresh=await ask('admin/visits?'+want);if(turn!==asked)return;traffic=fresh;leaf=Math.min(leaf,fresh.pages);linkPage=Math.min(linkPage,fresh.tracked?.pages||1);if(view==='visits'&&!drawer.open)visitors()}catch(e){if(view==='visits'&&turn===asked){if(traffic)toast(e.message);else root.innerHTML=\`<div class="box"><div class="blank noline">\${ic('eye')}<h2>Нет данных</h2><p>\${escapeHTML(e.message)}</p></div></div>\`}}
}
function split(by,rows,all,hint=''){
 const top=rows.slice(0,8),rest=rows.slice(8).reduce((sum,r)=>sum+r.n,0),max=Math.max(1,...rows.map(r=>r.n));
 const line=(name,n,attr)=>\`<\${attr?'button data-op="vpick" '+attr:'div'} class="split-row"><span>\${escapeHTML(name)}</span><b>\${n.toLocaleString('ru-RU')}</b><small>\${share(n,all)}</small><i class="track"><u style="width:\${100*n/max}%"></u></i></\${attr?'button':'div'}>\`;
 return \`<section class="box split"><h2>\${by==='product'?'Какие товары смотрели':groupTitle[by]}</h2>\${top.map(r=>line(by==='product'?r.name||'Удалённый товар':valueName(by,r.name),r.n,\`data-by="\${by}" data-id="\${escapeHTML(by==='product'?r.id:r.name)}" aria-pressed="\${narrow[by]===(by==='product'?r.id:r.name)}"\`)).join('')||'<p class="footnote">Пока нет данных.</p>'}\${rest?line('Остальные',rest,''):''}\${hint?\`<p class="footnote">\${hint}</p>\`:''}</section>\`
}
const tape=v=>{const sum=k=>v.recordings.reduce((n,r)=>n+r[k],0);return button('film',ic('play')+'<span>Смотреть запись экрана<small>'+spent(sum('length'))+' · '+plural(sum('taps'),'нажатие','нажатия','нажатий')+'</small></span>','btn dark full film')};
const visitRow=v=>\`<button class="log" data-op="visit" data-id="\${v.id}">\${v.reached?far(v):''}<div><b>\${escapeHTML(visitName(v))}</b>\${v.quality==='test'?'<em>тест</em>':v.quality==='suspect'?'<em>подозрительная</em>':''}\${v.live?'<em class="live">сейчас на сайте</em>':v.fresh?'<em>впервые</em>':''}<small>\${escapeHTML([v.source,place(v),gadget(v)].join(' · '))}</small><small>\${spent(v.active)} на сайте · \${plural(v.events,'действие','действия','действий')}\${v.filmed?' · <span class="filmed">'+ic('play')+'есть запись</span>':''}</small></div><time>\${stamp(v.started)}</time></button>\`;
const promo=[['instagram','Instagram'],['threads','Threads'],['x','X (Twitter)'],['telegram','Telegram'],['tiktok','TikTok'],['youtube','YouTube'],['vk','ВКонтакте']];
function origins(t){
 const top=t.origins.slice(0,12),rest=t.origins.slice(12),count=n=>n.toLocaleString('ru-RU');
 if(rest.length)top.push(rest.reduce((sum,r)=>({...sum,sessions:sum.sessions+r.sessions,clients:sum.clients+r.clients,orders:sum.orders+r.orders,paid:sum.paid+r.paid}),{name:'Остальные',rest:true,sessions:0,clients:0,orders:0,paid:0}));
 const name=r=>r.rest||!r.sessions?\`<span>\${escapeHTML(r.name||'Нет данных')}</span>\`:button('vpick',escapeHTML(r.name),'',\`data-by="source" data-id="\${escapeHTML(r.name)}" aria-pressed="\${narrow.source===r.name}"\`);
 return \`<section class="box"><div class="box-title"><div><h2>Откуда приходят клиенты</h2><p class="box-sub">Аккаунты и оплаченные заказы за выбранный период. Заказ относится к источнику, с которого покупатель пришёл впервые. Если сайт его не определил, берём ответ клиента при регистрации.</p></div></div>\${top.length?\`<table class="origins"><thead><tr><th>Источник</th><th>Сессии</th><th>Аккаунты</th><th>Заказы</th><th>Оплачено, USDT</th></tr></thead><tbody>\${top.map(r=>\`<tr><td>\${name(r)}</td><td>\${count(r.sessions)}</td><td>\${count(r.clients)}</td><td>\${count(r.orders)}</td><td>\${count(r.paid)}</td></tr>\`).join('')}</tbody></table>\`:'<p class="footnote pad">Пока нет данных.</p>'}
 <div class="promo"><h3>Ссылки для соцсетей</h3><p>Поставьте в профиль и посты ссылку с меткой: приложения часто не сообщают, откуда человек пришёл. Google и Яндекс определяются сами.</p><div>\${promo.map(([id,title])=>button('promo',ic('copy')+title,'tag',\`data-id="\${id}" aria-label="Скопировать ссылку для \${title}"\`)).join('')}</div><p class="mono" id="promolink">\${escapeHTML(location.origin)}/?utm_source=instagram</p></div></section>\`
}
function trackedLinks(t){
 if(!t)return '';
 const intro=(t.total?plural(t.total,'открытие','открытия','открытий')+' с учётом повторов и обновлений страницы. Нажмите на строку, чтобы увидеть сессии.':'Пока нет открытий с UTM-метками.')+' Визиты администратора не учитываются. Для проверки откройте ссылку в другом браузере без входа в админку.';
 const row=r=>\`<tr><td>\${button('vpick',escapeHTML(linkTitle(r))+'<small>'+escapeHTML(r.landing)+'</small><small>'+escapeHTML(stamp(r.latest))+'</small>','',\`data-by="link" data-id="\${escapeHTML(r.key)}" aria-pressed="\${narrow.link===r.key}"\`)}</td><td>\${r.opens.toLocaleString('ru-RU')}</td><td>\${r.sessions.toLocaleString('ru-RU')}</td></tr>\`;
 return \`<section class="box"><div class="box-title"><div><h2>Открытия трек-ссылок</h2><p class="box-sub">\${intro}</p></div></div>
 \${t.rows.length?\`<table class="origins links"><thead><tr><th>Источник, кампания и последнее открытие</th><th>Открытия</th><th>Сессии</th></tr></thead><tbody>\${t.rows.map(row).join('')}</tbody></table>\`:''}
 \${t.pages>1?\`<div class="sheet-foot"><span>\${t.page} из \${t.pages}</span><span>\${button('linkprev','Назад','',t.page===1?'disabled':'')}\${button('linknext','Далее','',t.page===t.pages?'disabled':'')}</span></div>\`:''}</section>\`
}
function qualityControl(q){
 if(!q)return '';
 const size=q.total-q.tests-q.suspicious;
 const tabs=[['clean','С фильтром · '+size],['all','Все · '+q.total]];
 return '<div class="box-title"><div><h3>Качество трафика</h3><p class="box-sub">Тестовые сессии — '+q.tests+' · Подозрительные — '+q.suspicious+'</p>'+
 '<details class="box-sub"><summary>Как работает фильтр</summary><p>Тестовые сессии — гостевые визиты с кампанией qa_murr_. Тестовые открытия ссылок скрываются и в обычных сессиях.</p>'+
 '<p>Подозрительные — прямые заходы из США с Nexus 5X, Android и Chrome, одним открытием и 0 секунд на сайте. Это предположение. Если гость продолжит работу, сессия вернётся в отчёт.</p>'+
 '<p>Фильтр пересчитывает график, воронку, источники и список сессий. Аккаунты, заказы и суммы сохраняются в обоих режимах.</p></details></div>'+
 '<div class="period" role="group" aria-label="Фильтр посещений">'+tabs.map(([key,title])=>button('vquality',title,q.mode===key?'active':'','data-id="'+key+'" aria-pressed="'+(q.mode===key)+'"')).join('')+'</div></div>'
}
${visitFunnel.toString()}
function visitors(){
 const t=traffic;
 if(!t){root.innerHTML='<div class="loading">Загружаем посещения…</div>';return}
 const max=Math.max(1,...t.line.map(c=>c.sessions)),hours=t.days===1;
 const name=c=>hours?c.slot.padStart(2,'0')+':00':c.slot.slice(8)+'.'+c.slot.slice(5,7),every=hours?4:t.days>60?14:t.days>14?5:1;
 const first=t.sessions,steps=[{kind:'open',n:first},...t.steps];
 const word={open:'Зашли на сайт',product:'Открыли товар',compare:'Сравнивали товары',cart:'Добавили в корзину',checkout:'Перешли к оформлению',
  auth:'Открыли форму входа',signup:'Создали аккаунт',signin:'Вошли в аккаунт',support:'Открыли поддержку',message:'Написали магазину',
  payform:'Открыли форму оплаты в USDT',payrequest:'Отправили заявку на оплату в USDT',order:'Оформили заказ'};
 const order=Object.keys(word);
 const tags=Object.entries(narrow).map(([by,v])=>button('vdrop',escapeHTML(by==='step'?word[v]:by==='product'?t.products.find(p=>p.id===v)?.name||'Товар':valueName(by,v))+ic('close'),'tag',\`data-by="\${by}" aria-label="Убрать условие"\`)).join('');
 root.innerHTML=\`<section class="box"><div class="box-title"><div><h2>Сессии</h2><p class="box-sub">\${t.live?\`<em class="live">Сейчас на сайте: \${t.live}</em>\`:'Сейчас на сайте никого нет.'}</p></div><div class="period">\${[[1,'Сегодня'],[7,'7 дней'],[30,'30 дней'],[90,'90 дней']].map(([n,label])=>button('vspan',label,span===n?'active':'',\`data-id="\${n}" aria-pressed="\${span===n}"\`)).join('')}</div></div>
 \${qualityControl(t.quality)}
 <div class="metrics four"><div><span>Сессии</span><strong>\${t.sessions.toLocaleString('ru-RU')}</strong></div><div><span>Посетители</span><strong>\${t.visitors.toLocaleString('ru-RU')}</strong></div><div><span>Из них впервые</span><strong>\${t.fresh.toLocaleString('ru-RU')}</strong></div><div><span>Среднее время</span><strong>\${spent(t.average)}</strong></div></div>
 <div class="flow" role="group" aria-label="Сессии \${hours?'по часам':'по дням'}"><div class="flow-top"><span>\${max.toLocaleString('ru-RU')}</span></div><div class="flow-bars">\${t.line.map((c,i)=>\`<div class="slot\${i<t.line.length*.25?' left':i>t.line.length*.75?' right':''}" tabindex="0" aria-label="\${name(c)}: \${plural(c.sessions,'сессия','сессии','сессий')}, \${plural(c.visitors,'посетитель','посетителя','посетителей')}" data-tip="\${name(c)} · \${plural(c.sessions,'сессия','сессии','сессий')} · \${plural(c.visitors,'посетитель','посетителя','посетителей')}"><i style="height:\${c.sessions?Math.max(2,100*c.sessions/max):0}%"></i></div>\`).join('')}</div><div class="flow-days">\${t.line.map((c,i)=>\`<span>\${(hours?i:t.line.length-1-i)%every===0?name(c):''}</span>\`).join('')}</div></div></section>
 <section class="box split wide"><h2>Путь к покупке</h2><p class="box-sub">Доля всех сессий, в которых было это действие. Одна сессия может попасть в несколько строк. Порядок действий здесь не учитывается.</p>\${order.map(kind=>{const n=steps.find(x=>x.kind===kind)?.n||0,tagName=kind==='open'?'div':'button';return \`<\${tagName} \${kind==='open'?'':\`data-op="vpick" data-by="step" data-id="\${kind}" aria-pressed="\${narrow.step===kind}"\`} class="split-row"><span>\${word[kind]}</span><b>\${n.toLocaleString('ru-RU')}</b><small>\${share(n,first)}</small><i class="track"><u style="width:\${first?100*n/first:0}%"></u></i></\${tagName}>\`}).join('')}</section>
 \${visitFunnel(t)}
 \${origins(t)}
 \${trackedLinks(t.tracked)}
 <div class="splits">\${split('country',t.groups.country,first)}\${split('device',t.groups.device,first)}\${split('os',t.groups.os,first)}\${split('browser',t.groups.browser,first)}\${split('product',t.products,first)}\${t.groups.campaign.some(r=>r.name)?split('campaign',t.groups.campaign,first):''}</div>
 <section class="box" id="visitlist"><div class="box-title"><div><h2>Список сессий</h2><p class="box-sub">\${tags?\`Подходит: \${t.found.toLocaleString('ru-RU')}\`:'Нажмите на строку в разделах выше, чтобы отобрать сессии.'}</p></div>\${tags?\`<div class="tags">\${tags}</div>\`:''}</div>\${t.list.map(visitRow).join('')||\`<div class="blank">\${ic('eye')}<h2>\${tags?'Ничего не найдено':'Посещений пока нет'}</h2><p>\${tags?'Уберите одно из условий.':'Они появятся, когда кто-нибудь откроет витрину. Ваши заходы под паролем администратора не считаются.'}</p></div>\`}\${t.pages>1?\`<div class="sheet-foot"><span>\${t.page} из \${t.pages}</span><span>\${button('vprev','Назад','',t.page===1?'disabled':'')}\${button('vnext','Далее','',t.page===t.pages?'disabled':'')}</span></div>\`:''}</section>
 <p class="footnote">Сессия заканчивается после 30 минут без действий. Посетитель считается по браузеру: один человек с телефона и компьютера даёт двух. Дни идут по часовому поясу \${escapeHTML(t.zone)}, данные хранятся \${t.keep} дней, записи экрана 30 дней.</p>\`
}
function openVisit(){
 const v=visit,rows=[['Первая страница',v.landing],['Источник',v.source],['Сайт-источник',v.referrer],['Кампания',v.campaign],['Страна',place(v)],['Часовой пояс',v.zone],['Язык',v.language],['Устройство',[v.device,v.model].filter(Boolean).join(', ')],['Система',v.os],['Браузер',v.browser],['Экран',v.screen],['Начало',stamp(v.started)],['Время на сайте',spent(v.active)]];
 const action=s=>s.link?'Открыл трек-ссылку · '+escapeHTML(linkTitle(s.link))+'<small>'+escapeHTML(s.link.landing)+'</small>':stepName[s.kind]||escapeHTML(s.kind);
 const clockTime=t=>new Date(t).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
 pop(escapeHTML(visitName(v)),\`<p class="hint">\${v.live?'<em class="live">Сейчас на сайте</em>':v.fresh?'Первое посещение с этого браузера.':'Посетитель уже бывал на сайте.'}</p>\${v.recordings.length?tape(v):''}<dl class="facts">\${rows.filter(r=>r[1]).map(r=>\`<div><dt>\${r[0]}</dt><dd>\${escapeHTML(r[1])}</dd></div>\`).join('')}</dl>\${v.login?button('write','Написать покупателю','btn dark full',\`data-id="\${escapeHTML(v.login)}"\`):''}
 <h3 class="wallet-title">Действия</h3><ol class="trail">\${v.steps.map(s=>\`<li class="\${s.kind==='order'?'good':''}"><span>\${action(s)}\${['product','cart'].includes(s.kind)&&s.detail?': '+escapeHTML(s.name||'удалённый товар'):''}\${s.kind==='order'&&ticket(s.detail)?' '+button('open',short(ticket(s.detail)),'plainlink',\`data-id="\${s.detail}"\`):''}</span><time>\${clockTime(s.at)}</time></li>\`).join('')}</ol>
 \${v.others.length?\`<h3 class="wallet-title">Другие посещения</h3><div class="others">\${v.others.map(visitRow).join('')}</div>\`:''}\`)
}
function pop(title,body,stay=false){
 const prev=stay?drawer.scrollTop:0;
 $('#dcontent').innerHTML=\`<div class="panel-top"><h2 id="modal-heading">\${title}</h2>\${actionBtn('close','','Закрыть','close')}</div><div class="panel-body">\${body}<div class="error" id="problem" role="alert" hidden></div></div>\`;
 if(!drawer.open)drawer.showModal();drawer.scrollTop=prev
}
const deliveryText='Заказ выполнен. Спасибо за покупку!';
const timeline=o=>\`<details class="activity"><summary>История статусов · \${o.history.length}</summary>\${o.history.map(h=>\`<div class="step \${h.status}">\${label[h.status]}<small>\${stamp(h.at)}</small></div>\`).join('')}</details>\`;
const lines=o=>\`<div class="info"><div class="p-head">\${ic('user')}<span>\${escapeHTML(o.customer||'Не указан')}\${o.contact?' · '+escapeHTML(o.contact):''}</span>\${o.customer?actionBtn('copy',o.id,'Скопировать имя','copy'):''}</div>\${o.source||o.heard?\`<p class="came">Откуда пришёл: \${escapeHTML([o.source,o.campaign,o.heard&&o.heard!==o.source?'со слов клиента: '+o.heard:''].filter(Boolean).join(', '))}</p>\`:''}\${o.items.map(i=>\`<div class="line-item">\${thumb(planBy(i.id))}<div><b>\${escapeHTML(i.name)}</b><small>\${i.qty>1?i.qty+' × '+money(i.price):i.auto?'Автовыдача'+(i.files.length?': '+escapeHTML(i.files.map(f=>f.name).join(', ')):''):planBy(i.id)?.period==='once'?'Разовая покупка':'1 месяц'}</small></div><strong>\${money(i.price*i.qty)}</strong></div>\`).join('')}<div class="total"><small>\${o.paid?'Оплачено с баланса':'Без списания'}\${o.renews?' · продление № '+o.renews.substring(0,8).toUpperCase():''}\${o.currency!=='USD'?' · покупатель видел '+buyer(o):''}</small><b>\${money(o.total)}</b></div></div>\`;
function openOrder(id){
 const o=ticket(id);if(!o)return;
 orderId=id;ack='';const active=['new','working'].includes(o.status);
 pop('Заявка '+short(o),\`<div class="pair">\${badge(o.status)}<span class="date">\${stamp(o.created)}</span></div>\${lines(o)}
 \${field('Заметка для себя','private',o.note,1000,'<small>Видна только администратору.</small>')}
 \${field('Сообщение клиенту','public',o.message,500,'<small>Появится в кабинете после сохранения.</small>')}
 \${timeline(o)}
 <div class="modal-foot">\${o.status==='new'?button('start','Взять в работу','btn dark'):''}\${active?button('issue',ic('package')+'Оформить выдачу','btn accent'):''}
 \${button('save','Сохранить изменения',active?'btn outline':'btn dark')}</div>
 \${/^[a-z0-9][a-z0-9._-]{2,31}$/.test(o.customer)?button('write','Написать покупателю','subtle','data-id="'+escapeHTML(o.customer)+'"'):''}\${active?button('cancel','Отменить заявку','subtle'):''}\${button('remove','Удалить заявку','subtle')}
 <div id="confirm" hidden></div>\`)
}
function confirmOrder(which){
 const issue=which==='issued',area=$('#confirm');ack=which;
 if(issue&&!$('#public').value.trim())$('#public').value=deliveryText;
 area.hidden=false;area.innerHTML=\`<div class="note"><strong>\${issue?'Отметить заказ выданным?':'Отменить заявку?'}</strong><p>\${issue?'Клиент увидит статус «Выдано» и сообщение в кабинете. Вернуть заявку в работу будет нельзя.':'Статус изменится на «Отменена». Вернуть заявку в работу будет нельзя.'}</p></div><div class="modal-foot">\${button('hide','Назад','btn outline')}\${button('confirm',issue?'Подтвердить выдачу':'Подтвердить отмену',issue?'btn accent':'btn bad')}</div>\`;
 $('.modal-foot').hidden=true;$$('.subtle').forEach(el=>el.hidden=true);area.scrollIntoView({block:'end'})
}
async function saveOrder(next){
 const o=ticket(orderId);if(!o)return;const message=$('#public').value.trim(),note=$('#private').value.trim();
 if(next==='issued'&&!message){$('#public').focus();throw Error('Введите сообщение о выдаче.')}
 data=await query('admin/order',{id:o.id,updated:o.updated,status:next,note,message});
 updateCounter();drawer.close();render();toast(next!==o.status?short(o)+' · '+label[next]:'Изменения сохранены')
}
function createOrder(){
 const options=data.plans.filter(p=>p.available);
 if(!options.length){pop('Новая заявка',\`<p class="text">Все товары скрыты. Включите хотя бы один в каталоге.</p><a class="btn dark" href="#plans" data-op="close">Открыть каталог</a>\`);return}
 newKey=crypto.randomUUID();
 pop('Новая заявка',\`<p class="hint">Заявка появится в вашем кабинете и в списке заявок магазина.</p>
 <div class="info"><div class="p-head" style="margin-bottom:0">\${ic('user')}<span>\${escapeHTML(data.email)}</span></div></div>
 <label class="field"><span>Тариф</span>\${pick('newPlan','Тариф',options.map(p=>[p.id,p.name]),options[0].id)}</label>
 <label class="field" id="qtyField"><span>Количество мест</span><input id="seats" inputmode="numeric" type="number" step="1" value="1" min="1" max="150"></label>
 <label class="field"><span>Способ оплаты</span>\${pick('method','Способ оплаты',[['sbp','СБП'],['card','Банковская карта']],'sbp')}</label>
 <div class="total">За месяц<b id="newTotal"></b></div><p class="note">Заявка администратора создаётся без списания с баланса.</p>\${button('sendOrder','Создать заявку','btn accent full')}\`);updateNew(true)
}
function updateNew(change){
 const p=planBy($('#newPlan').value);if(change){$('#seats').min=p.min;$('#seats').max=p.max;$('#seats').value=p.min;$('#qtyField').hidden=p.max===1}
 const n=Number($('#seats').value),ok=n>=p.min&&n<=p.max&&Number.isInteger(n);
 $('#newTotal').textContent=ok?money(n*p.price):'—';$('[data-op=sendOrder]').disabled=!ok
}
async function sendOrder(){
 const id=$('#newPlan').value,qty=Number($('#seats').value),method=$('#method').value;
 const out=await query('orders',{requestId:newKey,items:[{id,qty}],method,total:Number((planBy(id).price*qty).toFixed(2))});
 const order=out.orders[0];drawer.close();resetList();history.replaceState(null,'','#orders');data=await query();render();updateCounter();if(order&&ticket(order.id))openOrder(order.id);else toast('Заявка создана')
}


function download(){
 const safe=v=>{let s=String(v??'');if(/^\\s*[=+\\-@]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
 const table=[['Номер','Дата UTC','Клиент','Контакт','Тариф','Сумма USDT','Валюта покупателя','Сумма покупателя','Статус','Тип','Источник','Кампания','Со слов клиента'],...filtered().map(o=>[o.id,o.created,o.customer,o.contact,fmtItems(o),o.total.toFixed(2),o.currency,o.shown.toFixed(2),label[o.status],o.paid?'Оплачено с баланса':'Без списания с баланса',o.source,o.campaign,o.heard])];
 const file=URL.createObjectURL(new Blob(['\\uFEFF'+table.map(row=>row.map(safe).join(';')).join('\\r\\n')],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=file;a.download='murr-orders-'+new Date().toISOString().slice(0,10)+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(file),2500)
}
async function run(b){
 if(saving)return;const {op,id}=b.dataset;
 if(!ready&&!['refresh','close'].includes(op))return;
 if(drawer.open&&$('#problem'))$('#problem').hidden=true;
 switch(op){
 case 'create':createOrder();break;
 case 'prodnew':editProduct();break;
 case 'priceoffer':{const item=data.inquiries?.find(p=>p.id===id);if(item&&!item.quoteOnly)editProduct(undefined,item);break}
 case 'prodedit':editProduct(id);break;
 case 'secnew':editSection();break;
 case 'secedit':editSection(id);break;
 case 'filepick':$('#pattach').click();break;
 case 'filedrop':draft.files=draft.files.filter(f=>f.id!==id);$('#pfiles').innerHTML=fileRows();break;
 case 'picpick':$('#pfile').click();break;
 case 'picdrop':draft.image='';$('#pshot').innerHTML=shot();b.hidden=true;break;
 case 'proddrop':{const p=planBy(id);pop('Удалить товар',\`<div class="note"><strong>Удалить «\${escapeHTML(p.name)}»?</strong><p>Он исчезнет с витрины, вернуть его будет нельзя. Прошлые заявки сохранят название, цену и купленные файлы. Чтобы убрать товар на время, выключите «Показывать на витрине».</p></div><div class="modal-foot">\${button('prodedit','Назад','btn outline','data-id="'+escapeHTML(id)+'"')}\${button('proddropgo','Удалить товар','btn bad','data-id="'+escapeHTML(id)+'"')}</div>\`);break}
 case 'secdrop':{const c=data.sections.find(x=>x.id===id),n=data.plans.filter(p=>p.section===id).length;pop('Удалить раздел',\`<div class="note"><strong>Удалить раздел «\${escapeHTML(c.name)}»?</strong><p>\${n?'Товаров в нём: '+n+'. Они останутся в каталоге без раздела.':'В нём нет товаров.'}</p></div><div class="modal-foot">\${button('close','Отмена','btn outline')}\${button('secdropgo','Удалить раздел','btn bad','data-id="'+escapeHTML(id)+'"')}</div>\`);break}
 case 'up':case 'down':case 'prodsave':case 'secsave':case 'proddropgo':case 'secdropgo':{
  if((op==='up'||op==='down')&&$$('.price-row.dirty').length)return toast('Сначала сохраните изменённые цены.');
  saving=true;b.disabled=true;
  try{
   if(op==='up'||op==='down')await move(b.dataset.kind,id,op==='up'?-1:1);
   else if(op==='prodsave')await saveProduct();
   else if(op==='proddropgo'){await ask('admin/product/delete',{id});await settled('Товар удалён')}
   else if(op==='secdropgo'){await ask('admin/section/delete',{id});await settled('Раздел удалён')}
   else{const name=$('#sname').value.trim();if(!name){$('#sname').focus();throw Error('Укажите название раздела.')}await ask('admin/section',{...(draft.id?{id:draft.id}:{}),name});await settled(draft?.id?'Раздел переименован':'Раздел сохранён')}
  }finally{saving=false;b.disabled=false}break
 }
 case 'slips':slips={login:id,list:(await ask('admin/receipts?login='+encodeURIComponent(id))).receipts};slipBox();break;
 case 'slippick':$('#slipfile').click();break;
 case 'slipback':slipBox();break;
 case 'slipdrop':{const r=slips.list.find(item=>item.id===id);if(!r)break;pop('Удалить чек',\`<div class="note"><strong>Удалить «\${escapeHTML(r.name)}»?</strong><p>Чек исчезнет и у вас, и в профиле покупателя. Вернуть его будет нельзя.</p></div><div class="modal-foot">\${button('slipback','Назад')}\${button('slipdropgo','Удалить чек','btn bad','data-id="'+r.id+'"')}</div>\`);break}
 case 'slipdropgo':slips.list=(await ask('admin/receipts/delete',{id})).receipts;slipBox();toast('Чек удалён');break;
 case 'wallet':wallet=await ask('admin/balance?login='+encodeURIComponent(id));walletBox();break;
 case 'wadd':case 'wtake':{
  const raw=$('#wamount').value.trim().replace(',','.'),value=Number(raw);
  if(!/^\\d{1,6}(\\.\\d{1,2})?$/.test(raw)||!value){$('#wamount').focus();throw Error('Укажите сумму в USDT, например 20 или 19,99.')}
  b.disabled=true;
  try{wallet=await ask('admin/balance',{login:wallet.login,amount:op==='wadd'?value:-value,note:$('#wnote').value.trim()});walletBox(true);loadUsers();toast(op==='wadd'?'Начислено '+money(value):'Списано '+money(value))}
  finally{b.disabled=false}break
 }
 case 'remove':{
  const area=$('#confirm');ack='';area.hidden=false;
  area.innerHTML=\`<div class="note"><strong>Удалить заявку?</strong><p>Она исчезнет из админки и из кабинета покупателя вместе с купленными файлами. Вернуть её будет нельзя.</p></div><div class="modal-foot">\${button('hide','Назад','btn outline')}\${button('removego','Удалить заявку','btn bad')}</div>\`;
  $('.modal-foot').hidden=true;$$('.subtle').forEach(el=>el.hidden=true);area.scrollIntoView({block:'end'});break
 }
 case 'wipe':{
  const list=filtered(),all=list.length===data.orders.length;if(!list.length)break;
  pop('Удаление заявок',\`<div class="note"><strong>\${all?'Удалить все заявки':'Удалить заявки из списка'}: \${list.length}?</strong><p>Они исчезнут из админки и из кабинетов покупателей вместе с купленными файлами. Вернуть их будет нельзя. Если нужна копия, сначала скачайте CSV.</p></div>\${all?'':'<p class="hint">Удаляются только заявки, которые сейчас показаны в списке с учётом поиска и фильтров.</p>'}<div class="modal-foot">\${button('close','Отмена','btn outline')}\${button('wipego','Удалить заявки: '+list.length,'btn bad')}</div>\`);break
 }
 case 'removego':case 'wipego':{
  const ids=op==='removego'?[orderId]:filtered().map(o=>o.id);
  saving=true;b.disabled=true;
  try{
   let gone=0;
   for(let i=0;i<ids.length;i+=200){const out=await query('admin/delete',{ids:ids.slice(i,i+200)});data=out;gone+=out.removed||0}
   updateCounter();drawer.close();if(op==='wipego')resetList();render();toast(gone===1?'Заявка удалена':'Удалено заявок: '+gone)
  }finally{saving=false;b.disabled=false}break
 }
 case 'tgfind':await loadTg();break;
 case 'tgpick':b.disabled=true;try{tgInfo=await ask('admin/telegram',{chat:id});tgBox();toast('Беседа подключена, в неё отправлено сообщение')}finally{b.disabled=false}break;
 case 'tgtest':b.disabled=true;try{tgInfo=await ask('admin/telegram',{test:true});toast('Проверочное сообщение отправлено')}finally{b.disabled=false}break;
 case 'tgdigest':b.disabled=true;try{tgInfo=await ask('admin/telegram',{digest:true});toast('Список заказов отправлен в беседу')}finally{b.disabled=false}break;
 case 'tgoff':tgInfo=await ask('admin/telegram',{chat:null});tgBox();toast('Беседа отключена');break;
 case 'fxrefresh':b.disabled=true;try{fxInfo=await ask('admin/fx',{refresh:true});fxBox();toast('Курс обновлён')}finally{b.disabled=false}break;
 case 'thread':talk=await ask('admin/support?thread='+encodeURIComponent(id));openThread();loadThreads();break;
 case 'write':talk=await ask('admin/support?login='+encodeURIComponent(id));openThread();$('#reply').focus();loadThreads();break;
 case 'reply':{
  const body=$('#reply').value.trim();if(!body){$('#reply').focus();break}
  b.disabled=true;try{talk=await ask('admin/support',{thread:talk.thread,body});openThread(true);loadThreads()}finally{b.disabled=false}break
 }
 case 'newpass':pop('Новый пароль',\`<p class="text">Выдать новый пароль для <b>\${escapeHTML(id)}</b>? Старый перестанет работать, и покупатель выйдет из аккаунта на всех устройствах.</p>\${button('newpassgo','Выдать пароль','btn accent full','data-id="'+escapeHTML(id)+'"')}\${button('close','Отмена','btn full')}\`);break;
 case 'newpassgo':{
  b.disabled=true;
  try{const out=await ask('admin/users',{login:id});pop('Новый пароль',\`<p class="text">Пароль для <b>\${escapeHTML(out.login)}</b>. Он показывается один раз.</p><div class="info"><div class="p-head"><span class="temp">\${escapeHTML(out.password)}</span></div></div><p class="hint">Передайте его покупателю и попросите сменить в профиле.</p>\${button('close','Готово','btn dark full')}\`)}finally{b.disabled=false}break
 }
 case 'refresh':if($$('.price-row.dirty').length)return toast('Сохраните изменения цен перед обновлением.');await reload(true);break;
 case 'open':openOrder(id);break;
 case 'close':drawer.close();break;
 case 'copy':{const email=ticket(id).customer;try{await navigator.clipboard.writeText(email);b.innerHTML=ic('check');setTimeout(()=>b.innerHTML=ic('copy'),1600)}catch{const r=document.createRange();r.selectNodeContents(b.previousElementSibling);const s=window.getSelection();s.removeAllRanges();s.addRange(r)}break}
 case 'filter':status=status===id?'all':id;page=1;inbox();break;
 case 'clear':resetList();inbox();break;
 case 'period':period=Number(id);analytics();break;
 case 'vquality':qualityMode=id==='all'?'all':'clean';narrow={};leaf=linkPage=1;await loadVisits();break;
 case 'vspan':span=Number(id);leaf=linkPage=1;await loadVisits();break;
 case 'linkprev':case 'linknext':linkPage+=op==='linknext'?1:-1;await loadVisits();break;
 case 'vpick':{const by=b.dataset.by;if(narrow[by]===id)delete narrow[by];else narrow[by]=id;leaf=1;await loadVisits();$('#visitlist')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});break}
 case 'promo':{const url=location.origin+'/?utm_source='+id;$('#promolink').textContent=url;try{await navigator.clipboard.writeText(url);toast('Ссылка скопирована')}catch{const r=document.createRange();r.selectNodeContents($('#promolink'));const s=getSelection();s.removeAllRanges();s.addRange(r)}break}
 case 'vdrop':delete narrow[b.dataset.by];leaf=1;await loadVisits();break;
 case 'vprev':case 'vnext':leaf+=op==='vnext'?1:-1;await loadVisits();$('#visitlist')?.scrollIntoView({block:'start'});break;
 case 'visit':visit=await ask('admin/visits?id='+encodeURIComponent(id));openVisit();break;
 case 'film':murrPlayer.open({visit:visit.id,parts:visit.recordings,title:visitName(visit),note:[stamp(visit.started),visit.country?place(visit):'',gadget(visit),visit.screen].filter(Boolean).join(' · ')});break;
 case 'sort':reverse=!reverse;page=1;renderRows();break;
 case 'prev':page--;renderRows();break;
 case 'next':page++;renderRows();break;
 case 'csv':download();break;
 case 'issue':confirmOrder('issued');break;
 case 'cancel':confirmOrder('cancelled');break;
 case 'hide':$('#confirm').hidden=true;$('.modal-foot').hidden=false;$$('.subtle').forEach(el=>el.hidden=false);if(ack==='issued'&&$('#public').value===deliveryText)$('#public').value=ticket(orderId).message;ack='';break;
 case 'resolve':drawer.close();await reload(true);if(ticket(orderId))openOrder(orderId);break;
 case 'confirm':case 'save':case 'start':case 'sendOrder':{
  saving=true;b.disabled=true;
  try{if(op==='sendOrder')await sendOrder();else await saveOrder(op==='confirm'?ack:op==='start'?'working':ticket(orderId).status)}
  finally{saving=false;b.disabled=false}break
 }
 }
}
document.addEventListener('click',e=>{
 if(e.target===drawer&&!saving&&!$('#pname')){const r=drawer.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)drawer.close();return}
 const btn=e.target.closest('[data-op]');if(btn)run(btn).catch(showError)
});
document.addEventListener('input',e=>{const el=e.target;
 if(el.id==='search'){q=el.value;page=1;renderRows()}
 if(el.closest('.price-row'))dirty(el.closest('.price-row'));
 if(el.id==='seats')updateNew(false)
});
document.addEventListener('change',e=>{const el=e.target;if(el.id==='pfile'){usePicture(el.files[0]).catch(showError);return}if(el.id==='pattach'){attach([...el.files]).catch(showError);return}if(el.id==='slipfile'){addSlips([...el.files]).catch(showError);return}if(el.id==='pauto'){handover();return}if(el.id==='aion'){ask('admin/assistant',{enabled:el.checked}).then(out=>{aiInfo=out;aiBox();toast(out.enabled?'Автоответчик включён':'Автоответчик выключен')}).catch(err=>{showError(err);aiBox()});return}if(el.id==='status'||el.id==='plan'){status=$('#status').value;plan=$('#plan').value;page=1;inbox()}if(el.id==='newPlan')updateNew(true)});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='sname'){e.preventDefault();$('[data-op=secsave]').click()}});
document.addEventListener('submit',e=>{if(e.target.matches('.price-row')){e.preventDefault();savePrice(e.target).catch(showError)}if(e.target.id==='fxform'){e.preventDefault();saveFx().catch(err=>{const el=$('#fxerr');if(el){el.textContent=err.message;el.hidden=false}})}if(e.target.id==='aiform'){e.preventDefault();ask('admin/assistant',{notes:$('#ainotes').value}).then(out=>{aiInfo=out;aiBox();toast('Сведения сохранены')}).catch(showError)}});
drawer.addEventListener('cancel',e=>{if(saving)e.preventDefault()});
window.addEventListener('hashchange',()=>{if(drawer.open)drawer.close();render();window.scrollTo(0,0)});
const poll=()=>{if(document.hidden)return;if(ready)loadThreads();if(ready&&view==='visits'&&!drawer.open&&!document.activeElement?.closest('.flow'))loadVisits();if(!drawer.open&&!saving&&!$('.murr-quote[open]')&&!$$('.price-row.dirty').length&&document.activeElement?.id!=='markup')reload()};
document.addEventListener('visibilitychange',poll);setInterval(poll,25000);
render();reload().then(loadThreads).then(async()=>{
 if(view!=='support'||drawer.open)return;
 const seq=new URLSearchParams(location.search).get('message');
 if(!/^[1-9][0-9]{0,15}$/.test(seq||''))return;
 const result=await ask('admin/support?message='+seq);
 if(view!=='support'||drawer.open)return;
 talk=result;openThread();history.replaceState(null,'',location.pathname+'#support');
}).catch(showError);

`]
};

// The user agreement and the privacy policy are ordinary pages of the site.
Object.assign(files,legalPages);
// The screen recorder of the storefront and its player in the admin.
Object.assign(files,replayFiles);

export default {async fetch(request,env){
 const path=new URL(request.url).pathname.replace(/^\/admin\/$/, '/admin');
 if(path.startsWith('/api/')) return cabinet(request,env);
 if(!Object.hasOwn(files,path))return new Response('Не найдено',{status:404});
 if(path.startsWith('/admin')&&!isOwner(request,env))return new Response('Раздел доступен только владельцу магазина.',{status:403,headers:{'content-type':'text/plain; charset=utf-8','cache-control':'private, no-store'}});
 const [mime,content]=files[path];
 // Public property verification tags belong only on the canonical Murr homepage.
 let body=path==='/'&&new URL(request.url).origin==='https://murr.ac'
  ?content.replace('</head>','<link rel="canonical" href="https://murr.ac/"><meta property="og:url" content="https://murr.ac/"><meta property="og:site_name" content="Murr"><script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite","name":"Murr","url":"https://murr.ac/"}</script><meta property="og:title" content="Подписки Claude в Murr — цены и оплата через СБП"><meta property="og:description" content="Сравните тарифы и выберите подписку для себя или команды."><meta name="robots" content="max-image-preview:large"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="https://murr.ac/visual/store.png"><meta property="og:type" content="website"><meta property="og:image" content="https://murr.ac/visual/store.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Кот Murr сравнивает тарифы Claude Pro и Max"><script type="application/ld+json">{"@context":"https://schema.org","@type":"OnlineStore","name":"Murr","url":"https://murr.ac/","logo":"https://murr.ac/icon-512.png","image":"https://murr.ac/visual/store.png","contactPoint":{"@type":"ContactPoint","contactType":"customer support","url":"https://murr.ac/support"}}</script><meta name="google-site-verification" content="9gI5JB-yTOqkYeo2Juah834SYsg0WxsidbqbJr4GkKM"><meta name="yandex-verification" content="889dd538f9a0bee2"></head>')
  :content;
 if(path==='/'&&env?.publicStore&&request.method==='GET'){
  const plans=await activePlans(env.DB).catch(()=>[]);
  body=body.replace('<!--public-catalog-->',()=>firstCards(plans));
 }
 return new Response(request.method==='HEAD'?null:body,{headers:{
 'content-type':mime+'; charset=utf-8','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','cache-control':'private, no-store',
 'content-security-policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
 }})
}};
