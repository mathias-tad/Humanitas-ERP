-- ==============================================================================
-- Lots and serial numbers (featureslist §2; Odoo stock.lot + product_expiry, and more).
-- inventory_lots and inventory_product_config come from 20261123000001_inventory_core.sql.
--  * A lot keeps an internal reference, best-before and removal dates next to expiry and alert,
--    and notes; its quality state (available, quarantined, expired, recalled, rejected) records
--    who changed it, when and why.
--  * A product's tracking settings say how its dates are worked out: expiry = received + shelf
--    life; best before, removal and alert are that many days before expiry (Odoo's times).
--  * Lot numbers can be numbered per product (prefix + next number).
-- Idempotent.
-- ==============================================================================
ALTER TABLE inventory_lots ADD COLUMN IF NOT EXISTS ref VARCHAR(128);
ALTER TABLE inventory_lots ADD COLUMN IF NOT EXISTS best_before_date DATE;
ALTER TABLE inventory_lots ADD COLUMN IF NOT EXISTS removal_date DATE;
ALTER TABLE inventory_lots ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE inventory_lots ADD COLUMN IF NOT EXISTS quality_changed_by UUID;
ALTER TABLE inventory_lots ADD COLUMN IF NOT EXISTS quality_changed_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_inventory_lots_removal ON inventory_lots (removal_date) WHERE removal_date IS NOT NULL;

ALTER TABLE inventory_product_config ADD COLUMN IF NOT EXISTS best_before_days INTEGER CHECK (best_before_days IS NULL OR best_before_days >= 0);
ALTER TABLE inventory_product_config ADD COLUMN IF NOT EXISTS removal_days INTEGER CHECK (removal_days IS NULL OR removal_days >= 0);
ALTER TABLE inventory_product_config ADD COLUMN IF NOT EXISTS lot_prefix VARCHAR(16);
ALTER TABLE inventory_product_config ADD COLUMN IF NOT EXISTS lot_next_number INTEGER NOT NULL DEFAULT 1 CHECK (lot_next_number >= 1);

-- Lot numbering for lots created without a name (per company, like transfers).
INSERT INTO inventory_sequences (kind, prefix, next_number) VALUES ('lot', 'LOT/', 1) ON CONFLICT DO NOTHING;
