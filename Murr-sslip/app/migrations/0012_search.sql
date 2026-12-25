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
