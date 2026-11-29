-- ==============================================================================
-- Sales invoicing (featureslist §4): what Sales keeps about the invoices made from its orders.
-- Sales builds on Invoicing (module map, rule 30): the invoices themselves live in
-- 20261129000009_invoicing.sql and name their order in source_model = 'sale_order'.
--
--   * invoice_policy: bill what was ordered (services, prepaid goods) or only what was delivered
--     (Odoo "Invoicing policy"). Sales Settings gives the default; each order keeps the policy it
--     was created with, and it can be changed on the order.
--   * sales_order_lines.qty_invoiced (from 20261129000005_sales.sql) is kept up to date by Sales
--     from the invoices and credit notes that are not cancelled. The order's invoice status
--     (Nothing to invoice / To invoice / Fully invoiced) and its invoiced and paid amounts are
--     read from them, never stored twice.
-- Idempotent.
-- ==============================================================================
ALTER TABLE sales_settings ADD COLUMN IF NOT EXISTS invoice_policy VARCHAR(8) NOT NULL DEFAULT 'order';
ALTER TABLE sales_orders   ADD COLUMN IF NOT EXISTS invoice_policy VARCHAR(8) NOT NULL DEFAULT 'order';

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_sales_settings_invoice_policy') THEN
        ALTER TABLE sales_settings ADD CONSTRAINT chk_sales_settings_invoice_policy CHECK (invoice_policy IN ('order', 'delivery'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_sales_orders_invoice_policy') THEN
        ALTER TABLE sales_orders ADD CONSTRAINT chk_sales_orders_invoice_policy CHECK (invoice_policy IN ('order', 'delivery'));
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_sales_order_lines_to_invoice ON sales_order_lines (order_id) WHERE display_type IS NULL AND qty_invoiced < quantity;
