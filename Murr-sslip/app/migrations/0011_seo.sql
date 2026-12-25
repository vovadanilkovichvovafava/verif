-- NULL means this visit predates landing attribution. Empty engine means non-search.
ALTER TABLE murr_visits ADD COLUMN landing TEXT;
ALTER TABLE murr_visits ADD COLUMN search_engine TEXT;
