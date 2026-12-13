-- ==============================================================================
-- Alternative requests for quotation (featureslist §3; Odoo Purchase "Alternatives"): requests
-- for the same products from several vendors share alternative_group_id (the first request's id),
-- so they can be compared line by line and one chosen. Idempotent.
-- ==============================================================================
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS alternative_group_id UUID;
CREATE INDEX IF NOT EXISTS idx_purchase_orders_alternative_group
  ON purchase_orders (alternative_group_id) WHERE alternative_group_id IS NOT NULL;
