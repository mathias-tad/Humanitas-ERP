-- ==============================================================================
-- Picked quantities (featureslist §2, mobile scanning): what a picker scanned on a line before
-- Mark done. NULL = nobody picked it (Mark done moves the full quantity); 0 = left out; less than
-- planned = Mark done moves what was picked and the Sales bridge backorders the rest. Idempotent.
-- ==============================================================================
ALTER TABLE inventory_moves ADD COLUMN IF NOT EXISTS picked_quantity NUMERIC(18,4);
DO $$ BEGIN
  ALTER TABLE inventory_moves ADD CONSTRAINT chk_inventory_moves_picked CHECK (picked_quantity IS NULL OR picked_quantity >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
