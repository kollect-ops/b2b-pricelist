-- Products with no price on the supplier sheet (shown as "Ask") can be ordered. Their lines are saved
-- with price_on_request = 1 and 0 in the price columns, and are left out of the order total.
ALTER TABLE order_items ADD COLUMN price_on_request INTEGER NOT NULL DEFAULT 0;
-- Number of such lines in the order, so staff and automations can find orders that need a quote.
ALTER TABLE orders ADD COLUMN price_on_request_items INTEGER NOT NULL DEFAULT 0;
