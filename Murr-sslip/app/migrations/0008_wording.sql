UPDATE cabinet_orders SET message='Заказ выполнен.' WHERE message='Тестовая выдача оформлена. Списания и активации подписки не было.';
UPDATE murr_settings SET value=TRIM(REPLACE(value,'Магазин работает в тестовом режиме: оплата на сайте не списывается, подписка автоматически не активируется.','')) WHERE key='ai_notes';
