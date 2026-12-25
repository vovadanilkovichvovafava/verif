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
