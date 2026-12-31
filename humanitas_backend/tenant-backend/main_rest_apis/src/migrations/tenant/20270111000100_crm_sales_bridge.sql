-- CRM <-> Sales bridge: link opportunities to quotations, and public web-to-lead endpoint support.

-- Link between a CRM opportunity and the sales quotation created from it.
ALTER TABLE crm_opportunities ADD COLUMN IF NOT EXISTS sale_order_id UUID;
ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS crm_opportunity_id UUID;
CREATE INDEX IF NOT EXISTS idx_sales_orders_crm_opportunity_id ON sales_orders (crm_opportunity_id);

-- Web form: a unique token for the public submission URL (not the slug — slugs are human-readable
-- and guessable; the token is a random secret that proves the visitor followed a real link).
-- 64 random hex characters from two v4 UUIDs (core PostgreSQL; pgcrypto is not installed on tenants).
ALTER TABLE crm_web_forms ADD COLUMN IF NOT EXISTS form_token VARCHAR(64)
  DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
-- Backfill existing forms that have no token yet.
UPDATE crm_web_forms SET form_token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') WHERE form_token IS NULL;
ALTER TABLE crm_web_forms ALTER COLUMN form_token SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_crm_web_forms_form_token ON crm_web_forms (form_token);

-- Honeypot field name: bots fill every field, humans leave this hidden one blank.
ALTER TABLE crm_web_forms ADD COLUMN IF NOT EXISTS honeypot_field VARCHAR(80) DEFAULT 'website_url';
