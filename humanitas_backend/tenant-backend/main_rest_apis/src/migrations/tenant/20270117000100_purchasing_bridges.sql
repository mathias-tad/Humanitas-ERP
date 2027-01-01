-- MTO → RFQ bridge columns and consignment → vendor bill bridge columns (featureslist §3).
-- Idempotent: safe to run twice.

-- 1. Link an RFQ line to the sale order line that triggered it (MTO).
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'purchase_order_lines' AND column_name = 'sale_line_id') THEN
    ALTER TABLE purchase_order_lines ADD COLUMN sale_line_id uuid;
  END IF;
END $$;

-- 2. Link an RFQ line to the MTO receipt that confirming the PO feeds.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'purchase_order_lines' AND column_name = 'mto_transfer_id') THEN
    ALTER TABLE purchase_order_lines ADD COLUMN mto_transfer_id uuid;
  END IF;
END $$;

-- 3. One RFQ line per sale line (idempotency: the hook must never double-create).
CREATE UNIQUE INDEX IF NOT EXISTS uq_pol_sale_line
  ON purchase_order_lines (sale_line_id) WHERE sale_line_id IS NOT NULL;

-- 4. Track whether a consignment consumption was reversed.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'inventory_consignment_consumptions' AND column_name = 'reversed') THEN
    ALTER TABLE inventory_consignment_consumptions ADD COLUMN reversed boolean NOT NULL DEFAULT false;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'inventory_consignment_consumptions' AND column_name = 'reversed_at') THEN
    ALTER TABLE inventory_consignment_consumptions ADD COLUMN reversed_at timestamptz;
  END IF;
END $$;

-- 5. Link a consumption to the vendor bill line that bills it.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'inventory_consignment_consumptions' AND column_name = 'bill_line_id') THEN
    ALTER TABLE inventory_consignment_consumptions ADD COLUMN bill_line_id uuid;
  END IF;
END $$;

-- 6. Fast lookup for unbilled consignment consumptions per owner (the billing bridge query).
CREATE INDEX IF NOT EXISTS idx_consignment_unbilled
  ON inventory_consignment_consumptions (owner_id, company_id, branch_id)
  WHERE NOT reversed AND bill_line_id IS NULL;
