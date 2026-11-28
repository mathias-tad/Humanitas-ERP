-- ==============================================================================
-- Replenishment (featureslist §2; Odoo reordering rules and the Replenishment report, and more).
-- inventory_orderpoints comes from 20261123000001_inventory_core.sql (min, max, multiple).
--  * Each rule says how stock is brought back: bought from a supplier (a draft receipt) or
--    resupplied from another warehouse (a draft internal transfer), and after how many days it
--    arrives (its own lead time, else the product's).
--  * Automatic rules order by themselves when stock goes out; manual ones wait for Order.
--  * A rule can be snoozed until a date; the last order it made is kept.
-- Idempotent.
-- ==============================================================================
ALTER TABLE inventory_orderpoints ADD COLUMN IF NOT EXISTS trigger_mode VARCHAR(10) NOT NULL DEFAULT 'manual';
ALTER TABLE inventory_orderpoints ADD COLUMN IF NOT EXISTS route VARCHAR(12) NOT NULL DEFAULT 'buy';
ALTER TABLE inventory_orderpoints ADD COLUMN IF NOT EXISTS source_warehouse_id UUID REFERENCES inventory_warehouses(id) ON DELETE SET NULL;
ALTER TABLE inventory_orderpoints ADD COLUMN IF NOT EXISTS vendor_contact_id UUID;
ALTER TABLE inventory_orderpoints ADD COLUMN IF NOT EXISTS vendor_name VARCHAR(255);
ALTER TABLE inventory_orderpoints ADD COLUMN IF NOT EXISTS lead_days INTEGER CHECK (lead_days IS NULL OR lead_days >= 0);
ALTER TABLE inventory_orderpoints ADD COLUMN IF NOT EXISTS snoozed_until DATE;
ALTER TABLE inventory_orderpoints ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE inventory_orderpoints ADD COLUMN IF NOT EXISTS last_ordered_at TIMESTAMPTZ;
ALTER TABLE inventory_orderpoints ADD COLUMN IF NOT EXISTS last_transfer_id UUID REFERENCES inventory_transfers(id) ON DELETE SET NULL;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_inventory_orderpoints_trigger') THEN
    ALTER TABLE inventory_orderpoints ADD CONSTRAINT chk_inventory_orderpoints_trigger CHECK (trigger_mode IN ('auto', 'manual'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_inventory_orderpoints_route') THEN
    ALTER TABLE inventory_orderpoints ADD CONSTRAINT chk_inventory_orderpoints_route CHECK (route IN ('buy', 'resupply'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_inventory_orderpoints_product ON inventory_orderpoints (product_id);
CREATE INDEX IF NOT EXISTS idx_inventory_orderpoints_snoozed ON inventory_orderpoints (snoozed_until) WHERE snoozed_until IS NOT NULL;
-- Open transfers by warehouse feed the forecast (incoming and outgoing).
CREATE INDEX IF NOT EXISTS idx_inventory_transfers_open_to ON inventory_transfers (to_warehouse_id) WHERE state NOT IN ('done', 'cancelled');
CREATE INDEX IF NOT EXISTS idx_inventory_transfers_open_from ON inventory_transfers (from_warehouse_id) WHERE state NOT IN ('done', 'cancelled');
