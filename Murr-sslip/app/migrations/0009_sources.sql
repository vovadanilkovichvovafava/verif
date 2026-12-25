ALTER TABLE murr_users ADD COLUMN source TEXT NOT NULL DEFAULT '';
ALTER TABLE murr_users ADD COLUMN campaign TEXT NOT NULL DEFAULT '';
UPDATE murr_visits SET source='Google, поиск' WHERE source='Google' AND referrer LIKE 'google.%';
UPDATE murr_visits SET source='Яндекс, поиск' WHERE source='Яндекс' AND (referrer LIKE 'yandex.%' OR referrer='ya.ru');
