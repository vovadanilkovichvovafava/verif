CREATE TABLE murr_sections (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE murr_products (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  features TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(features) AND json_type(features) = 'array'),
  price_cents INTEGER NOT NULL CHECK (typeof(price_cents) = 'integer' AND price_cents BETWEEN 1 AND 9999999),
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
--> statement-breakpoint
CREATE TABLE murr_images (
  id TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL,
  created TEXT NOT NULL
);
--> statement-breakpoint
INSERT INTO murr_sections (id,name,position) VALUES ('self','Для себя',1),('team','Для команды',2);
--> statement-breakpoint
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
