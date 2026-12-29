// PostgreSQL storage for hosted deploys, selected by DATABASE_URL.
// The VPS install keeps SQLite and never loads this file or the pg package.
import pg from 'pg';

// BIGINT columns hold cents well below 2^53, so plain numbers are exact.
pg.types.setTypeParser(20,Number);

// JSON values stay in TEXT columns, exactly as in SQLite, so the worker reads the same strings from both.
const schema=[`
CREATE TABLE cabinet_favorites (
  user_id TEXT PRIMARY KEY,
  favorites TEXT NOT NULL CHECK (jsonb_typeof(favorites::jsonb) = 'array')
);
CREATE TABLE cabinet_orders (
  seq BIGINT GENERATED ALWAYS AS IDENTITY,
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  items TEXT NOT NULL CHECK (jsonb_typeof(items::jsonb) = 'array' AND items::jsonb <> '[]'::jsonb),
  total_cents BIGINT NOT NULL CHECK (total_cents >= 0),
  created TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'demo' CHECK (status IN ('demo','cancelled')),
  method TEXT NOT NULL CHECK (method IN ('sbp','card')),
  customer TEXT NOT NULL DEFAULT '',
  progress TEXT NOT NULL DEFAULT 'new' CHECK (progress IN ('new','working','issued','cancelled')),
  note TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  updated TEXT NOT NULL DEFAULT '',
  history TEXT NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(history::jsonb) = 'array'),
  UNIQUE (user_id, request_id)
);
CREATE INDEX cabinet_orders_by_owner ON cabinet_orders (user_id, created DESC);
CREATE INDEX murr_orders_by_date ON cabinet_orders (created DESC);
CREATE TABLE murr_plans (
  id TEXT PRIMARY KEY CHECK (id IN ('cp','cm','cu','ts','tp')),
  price_cents INTEGER NOT NULL CHECK (price_cents BETWEEN 1 AND 9999999),
  available INTEGER NOT NULL CHECK (available IN (0,1))
);
`,`
CREATE TABLE murr_users (
  id TEXT PRIMARY KEY,
  login TEXT NOT NULL UNIQUE,
  salt TEXT NOT NULL,
  hash TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  contact TEXT NOT NULL DEFAULT '',
  created TEXT NOT NULL
);
CREATE TABLE murr_sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires BIGINT NOT NULL
);
CREATE INDEX murr_sessions_by_user ON murr_sessions (user_id);
CREATE TABLE murr_messages (
  seq BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  thread TEXT NOT NULL,
  author TEXT NOT NULL CHECK (author IN ('user','staff')),
  label TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  created TEXT NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0 CHECK (seen IN (0,1))
);
CREATE INDEX murr_messages_by_thread ON murr_messages (thread, seq);
CREATE TABLE murr_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
ALTER TABLE cabinet_orders ADD COLUMN currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD','EUR','RUB'));
ALTER TABLE cabinet_orders ADD COLUMN shown_cents BIGINT NOT NULL DEFAULT 0;
`,`
ALTER TABLE murr_messages ADD COLUMN rating INTEGER NOT NULL DEFAULT 0 CHECK (rating IN (-1,0,1));
`,`
CREATE TABLE murr_ledger (
  seq BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id TEXT NOT NULL,
  amount_cents BIGINT NOT NULL CHECK (amount_cents <> 0),
  kind TEXT NOT NULL CHECK (kind IN ('topup','order','refund','adjust')),
  order_id TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created TEXT NOT NULL
);
CREATE INDEX murr_ledger_by_user ON murr_ledger (user_id, seq);
CREATE UNIQUE INDEX murr_ledger_once ON murr_ledger (order_id, kind) WHERE order_id <> '';
ALTER TABLE cabinet_orders ADD COLUMN paid_cents BIGINT NOT NULL DEFAULT 0;
ALTER TABLE cabinet_orders ADD COLUMN renews TEXT NOT NULL DEFAULT '';
`,`
CREATE TABLE murr_sections (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE murr_products (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  features TEXT NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(features::jsonb) = 'array'),
  price_cents INTEGER NOT NULL CHECK (price_cents BETWEEN 1 AND 9999999),
  available INTEGER NOT NULL DEFAULT 1 CHECK (available IN (0,1)),
  section TEXT NOT NULL DEFAULT '',
  period TEXT NOT NULL DEFAULT 'month' CHECK (period IN ('month','once')),
  min_qty INTEGER NOT NULL DEFAULT 1 CHECK (min_qty >= 1),
  max_qty INTEGER NOT NULL DEFAULT 1 CHECK (max_qty BETWEEN min_qty AND 1000),
  image TEXT NOT NULL DEFAULT '',
  brand TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  updated TEXT NOT NULL DEFAULT ''
);
CREATE TABLE murr_images (
  id TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL,
  created TEXT NOT NULL
);
INSERT INTO murr_sections (id,name,position) VALUES ('self','Для себя',1),('team','Для команды',2);
INSERT INTO murr_products (id,name,note,features,price_cents,available,section,min_qty,max_qty,brand,position) VALUES
('cp','Claude Pro','Для текстов, аналитики и кода','["Проекты и документы","Claude Code","Расширенный доступ к моделям Claude"]',
  COALESCE((SELECT price_cents FROM murr_plans WHERE id='cp'),2000),COALESCE((SELECT available FROM murr_plans WHERE id='cp'),1),'self',1,1,'claude',1),
('cm','Claude Max','Для ежедневной работы над крупными проектами','["Пятичасовой лимит в 5 раз выше Pro","Недельный лимит в 5 раз выше Pro","Включает возможности Pro"]',
  COALESCE((SELECT price_cents FROM murr_plans WHERE id='cm'),10000),COALESCE((SELECT available FROM murr_plans WHERE id='cm'),1),'self',1,1,'claude',2),
('cu','Claude Ultra','Для интенсивной работы с кодом','["Недельный лимит в 10 раз выше Pro","Включает Claude Code","Условия лимитов зависят от верификации"]',
  COALESCE((SELECT price_cents FROM murr_plans WHERE id='cu'),20000),COALESCE((SELECT available FROM murr_plans WHERE id='cu'),1),'self',1,1,'claude',3),
('ts','Claude Team Standard','Для совместной работы команды','["От 2 до 150 участников","Общее управление оплатой","Единый вход (SSO)"]',
  COALESCE((SELECT price_cents FROM murr_plans WHERE id='ts'),2500),COALESCE((SELECT available FROM murr_plans WHERE id='ts'),1),'team',2,150,'claude',4),
('tp','Claude Team Premium','Для команд с высокой нагрузкой','["От 2 до 150 участников","Лимит в 5 раз выше Standard","Общее управление оплатой и SSO"]',
  COALESCE((SELECT price_cents FROM murr_plans WHERE id='tp'),12500),COALESCE((SELECT available FROM murr_plans WHERE id='tp'),1),'team',2,150,'claude',5);
`,`
ALTER TABLE murr_products ADD COLUMN delivery TEXT NOT NULL DEFAULT 'manual' CHECK (delivery IN ('manual','auto'));
ALTER TABLE murr_products ADD COLUMN gift TEXT NOT NULL DEFAULT '';
CREATE TABLE murr_files (
  id TEXT PRIMARY KEY NOT NULL,
  product TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  size INTEGER NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created TEXT NOT NULL,
  data BYTEA NOT NULL
);
CREATE INDEX murr_files_by_product ON murr_files (product, position);
CREATE TABLE murr_grants (
  order_id TEXT NOT NULL,
  file_id TEXT NOT NULL,
  PRIMARY KEY (order_id, file_id)
);
CREATE INDEX murr_grants_by_file ON murr_grants (file_id);
CREATE TABLE murr_push (
  endpoint TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created TEXT NOT NULL
);
CREATE INDEX murr_push_by_user ON murr_push (user_id, created);
ALTER TABLE murr_users ADD COLUMN telegram TEXT NOT NULL DEFAULT '';
CREATE INDEX murr_users_by_telegram ON murr_users (telegram);
`,`
CREATE TABLE murr_visits (
  id TEXT PRIMARY KEY NOT NULL,
  visitor TEXT NOT NULL,
  user_id TEXT NOT NULL DEFAULT '',
  day TEXT NOT NULL,
  hour INTEGER NOT NULL,
  started BIGINT NOT NULL,
  last BIGINT NOT NULL,
  active BIGINT NOT NULL DEFAULT 0,
  fresh INTEGER NOT NULL DEFAULT 0,
  events INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT '',
  campaign TEXT NOT NULL DEFAULT '',
  referrer TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  zone TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT '',
  device TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  os TEXT NOT NULL DEFAULT '',
  browser TEXT NOT NULL DEFAULT '',
  screen TEXT NOT NULL DEFAULT ''
);
CREATE INDEX murr_visits_by_day ON murr_visits (day, started);
CREATE INDEX murr_visits_by_visitor ON murr_visits (visitor, last);
CREATE INDEX murr_visits_by_user ON murr_visits (user_id, last);
CREATE INDEX murr_visits_by_last ON murr_visits (last);
CREATE TABLE murr_visit_events (
  seq BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  visit TEXT NOT NULL,
  kind TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  at BIGINT NOT NULL
);
CREATE INDEX murr_visit_events_by_visit ON murr_visit_events (visit, seq);
`,`
UPDATE cabinet_orders SET message='Заказ выполнен.' WHERE message='Тестовая выдача оформлена. Списания и активации подписки не было.';
UPDATE murr_settings SET value=TRIM(REPLACE(value,'Магазин работает в тестовом режиме: оплата на сайте не списывается, подписка автоматически не активируется.','')) WHERE key='ai_notes';
`,`
ALTER TABLE murr_users ADD COLUMN source TEXT NOT NULL DEFAULT '';
ALTER TABLE murr_users ADD COLUMN campaign TEXT NOT NULL DEFAULT '';
UPDATE murr_visits SET source='Google, поиск' WHERE source='Google' AND referrer LIKE 'google.%';
UPDATE murr_visits SET source='Яндекс, поиск' WHERE source='Яндекс' AND (referrer LIKE 'yandex.%' OR referrer='ya.ru');
`,`
ALTER TABLE murr_users ADD COLUMN heard TEXT NOT NULL DEFAULT '';
`,`
-- NULL means this visit predates landing attribution. Empty engine means non-search.
ALTER TABLE murr_visits ADD COLUMN landing TEXT;
ALTER TABLE murr_visits ADD COLUMN search_engine TEXT;
`,`
-- Private Search Console & Webmaster cache. One complete snapshot per source and day.
CREATE TABLE murr_search_connections (
 provider TEXT NOT NULL PRIMARY KEY,
 secret TEXT NOT NULL,
 last_ok BIGINT NOT NULL DEFAULT 0,
 next_run BIGINT NOT NULL DEFAULT 0,
 blocked INTEGER NOT NULL DEFAULT 0,
 failure TEXT NOT NULL DEFAULT '',
 notes TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE murr_search_days (
 provider TEXT NOT NULL,
 day TEXT NOT NULL,
 report TEXT NOT NULL,
 PRIMARY KEY (provider, day)
);
`,`
CREATE TABLE murr_guide_products (
 slug TEXT NOT NULL PRIMARY KEY,
 product_id TEXT NOT NULL UNIQUE
);
CREATE TABLE murr_index_cache (
 provider TEXT NOT NULL PRIMARY KEY,
 report TEXT NOT NULL,
 next_run BIGINT NOT NULL DEFAULT 0
);
CREATE TABLE murr_seo_costs (
 product_id TEXT NOT NULL,
 since_day TEXT NOT NULL,
 unit_cents BIGINT NOT NULL CHECK (unit_cents BETWEEN 0 AND 999999999),
 PRIMARY KEY (product_id,since_day)
);
CREATE TABLE murr_seo_ranks (
 provider TEXT NOT NULL,
 market TEXT NOT NULL,
 phrase TEXT NOT NULL,
 day TEXT NOT NULL,
 snapshot TEXT NOT NULL,
 PRIMARY KEY(provider,market,phrase,day)
);
CREATE TABLE murr_seo_jobs (
 job TEXT NOT NULL PRIMARY KEY,
 config TEXT NOT NULL DEFAULT '{}',
 last_run TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT '',
 next_run BIGINT NOT NULL DEFAULT 0
);
`,`
CREATE TABLE murr_replays (
  visit TEXT NOT NULL,
  part TEXT NOT NULL,
  n INTEGER NOT NULL,
  at BIGINT NOT NULL,
  lasts INTEGER NOT NULL,
  taps INTEGER NOT NULL DEFAULT 0,
  size INTEGER NOT NULL,
  body BYTEA NOT NULL,
  PRIMARY KEY (visit, part, n)
);
CREATE INDEX murr_replays_by_time ON murr_replays (at);
`,`
CREATE TABLE murr_receipts (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  author TEXT NOT NULL CHECK (author IN ('user','shop')),
  name TEXT NOT NULL,
  size INTEGER NOT NULL,
  created TEXT NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0,
  data BYTEA NOT NULL
);
CREATE INDEX murr_receipts_by_user ON murr_receipts (user_id, created);
`];

// The worker writes SQLite placeholders. Number them, leaving quoted text alone.
const numbered=sql=>{let n=0;return sql.replace(/'(?:[^']|'')*'|\?/g,part=>part==='?'?'$'+(++n):part)};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
// Still starting, restarting or not reachable yet. Anything else is a real fault and is not retried.
const waiting=err=>['ECONNREFUSED','ECONNRESET','ENOTFOUND','EAI_AGAIN','ETIMEDOUT','EHOSTUNREACH','57P03','57P01','53300'].includes(err.code)
  ||String(err.code).startsWith('08')||/timeout|terminated/i.test(err.message);

// A checked-out client reports a lost connection as an 'error' event as well as a rejected query.
// Without a listener that event would end the process, so it is absorbed here and the query error is handled.
const quiet=()=>{};

async function migrate(pool){
  const client=await pool.connect();
  client.on('error',quiet);
  let fault;
  try{
    await client.query('BEGIN');
    // Two containers may start during a rolling update. Only one may change the schema at a time.
    await client.query('SELECT pg_advisory_xact_lock(77866877)');
    await client.query('CREATE TABLE IF NOT EXISTS murr_schema (version INTEGER NOT NULL)');
    const found=(await client.query('SELECT version FROM murr_schema')).rows[0];
    const version=found?found.version:0;
    if(version>schema.length)throw Error('Schema is newer than this version');
    for(let i=version;i<schema.length;i++)await client.query(schema[i]);
    if(!found)await client.query('INSERT INTO murr_schema (version) VALUES ($1)',[schema.length]);
    else if(version<schema.length)await client.query('UPDATE murr_schema SET version=$1',[schema.length]);
    await client.query('COMMIT');
  }catch(err){
    fault=err;
    try{await client.query('ROLLBACK')}catch{}
    throw err;
  }finally{client.removeListener('error',quiet);client.release(fault)}
}

export async function connect(url,{attempts=45,pause=2000}={}){
  // One connection serializes transactions, as the single SQLite writer did.
  // A statement that runs longer than 15 seconds is cancelled, so one slow query cannot hold the connection.
  const pool=new pg.Pool({connectionString:url,max:1,connectionTimeoutMillis:8000,statement_timeout:15000});
  pool.on('error',err=>console.error('PostgreSQL: '+err.message));
  for(let attempt=1;;attempt++){
    try{await migrate(pool);break}catch(err){
      if(attempt>=attempts||!waiting(err)){await pool.end().catch(()=>{});throw err}
      if(attempt===1)console.error('PostgreSQL пока не отвечает ('+(err.code||err.message)+'). Жду запуска базы.');
      await sleep(pause);
    }
  }
  const DB={
    dialect:'postgres',
    prepare(sql){return {sql,args:[],bind(...args){return {sql,args}}}},
    async batch(stmts){
      const client=await pool.connect();
      client.on('error',quiet);
      let fault;
      try{
        await client.query('BEGIN');
        const out=[];
        for(const {sql,args} of stmts){
          const done=await client.query(numbered(sql),args);
          out.push(done.command==='SELECT'?{results:done.rows,meta:{changes:0}}:{results:[],meta:{changes:done.rowCount??0}});
        }
        await client.query('COMMIT');
        return out;
      }catch(err){
        fault=err;
        console.error('PostgreSQL: '+err.message);
        try{await client.query('ROLLBACK')}catch{}
        throw err;
      }finally{client.removeListener('error',quiet);client.release(fault)} // a failed connection is discarded, the next request opens a new one
    }
  };
  return {DB,close:()=>pool.end()};
}
