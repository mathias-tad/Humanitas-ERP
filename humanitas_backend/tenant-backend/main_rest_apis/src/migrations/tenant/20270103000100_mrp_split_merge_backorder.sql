-- ==============================================================================
-- Migration: 20270103000100_mrp_split_merge_backorder.sql
-- Manufacturing (MRP): split, merge and backorder tracking on manufacturing orders.
-- Adds lineage columns so the UI and reports can trace an order back to its parent.
-- ==============================================================================

ALTER TABLE mrp_manufacturing_orders
  ADD COLUMN IF NOT EXISTS backorder_of UUID REFERENCES mrp_manufacturing_orders(id) ON DELETE SET NULL;

ALTER TABLE mrp_manufacturing_orders
  ADD COLUMN IF NOT EXISTS split_from UUID REFERENCES mrp_manufacturing_orders(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_mrp_mo_backorder_of ON mrp_manufacturing_orders (backorder_of) WHERE backorder_of IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_mrp_mo_split_from ON mrp_manufacturing_orders (split_from) WHERE split_from IS NOT NULL;
