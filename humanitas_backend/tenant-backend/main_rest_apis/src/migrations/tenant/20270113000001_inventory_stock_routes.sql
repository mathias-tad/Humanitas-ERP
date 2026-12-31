-- ==============================================================================
-- Migration: 20270113000001_inventory_stock_routes.sql
-- Stock routes: make-to-order, dropship, consignment (featureslist §2 Odoo-Parity).
--
-- inventory_stock_routes: per-product procurement route configuration. A product can
-- have several routes (buy, make_to_order, dropship); each keeps its preferred vendor
-- and source warehouse. Routes determine what happens when stock is needed.
--
-- Consignment: vendor-owned stock in the warehouse. The owner_id on quants tracks who
-- owns each piece; consignment quants are excluded from the company's valuation until
-- consumed (sold or used in production). A consumption transfer records ownership change.
--
-- Idempotent and safe to run twice. No destructive statements.
-- ==============================================================================

-- ── Stock routes per product ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS inventory_stock_routes (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id            UUID          NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    warehouse_id          UUID          REFERENCES inventory_warehouses(id) ON DELETE CASCADE,
    route_type            VARCHAR(20)   NOT NULL
                          CHECK (route_type IN ('buy', 'make_to_order', 'dropship', 'consignment')),
    vendor_contact_id     UUID,
    vendor_name           VARCHAR(255),
    source_warehouse_id   UUID          REFERENCES inventory_warehouses(id) ON DELETE SET NULL,
    lead_days             INTEGER       CHECK (lead_days IS NULL OR lead_days >= 0),
    notes                 TEXT,
    is_active             BOOLEAN       NOT NULL DEFAULT true,
    company_id            UUID          REFERENCES companies(id) ON DELETE SET NULL,
    branch_id             UUID          REFERENCES branches(id) ON DELETE SET NULL,
    created_by            UUID,
    updated_by            UUID,
    created_at            TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_inventory_stock_routes_product_wh_type
    ON inventory_stock_routes (product_id, COALESCE(warehouse_id, '00000000-0000-0000-0000-000000000000'::uuid), route_type);
CREATE INDEX IF NOT EXISTS idx_inventory_stock_routes_product   ON inventory_stock_routes (product_id);
CREATE INDEX IF NOT EXISTS idx_inventory_stock_routes_warehouse ON inventory_stock_routes (warehouse_id);
CREATE INDEX IF NOT EXISTS idx_inventory_stock_routes_company   ON inventory_stock_routes (company_id);
CREATE INDEX IF NOT EXISTS idx_inventory_stock_routes_branch    ON inventory_stock_routes (branch_id);

-- ── Consignment: who owns each quant ────────────────────────────────────────────
-- NULL = company-owned (the default); a contact id = vendor-owned (consignment).
ALTER TABLE inventory_quants ADD COLUMN IF NOT EXISTS owner_id UUID;
CREATE INDEX IF NOT EXISTS idx_inventory_quants_owner ON inventory_quants (owner_id) WHERE owner_id IS NOT NULL;

-- Rebuild the unique indexes to include BOTH package_id (from 20261129000003) AND owner_id,
-- so the same product in the same location can have company-owned, consignment and packed
-- quants side by side. The live indexes are the _pkg versions; drop exactly those and
-- recreate atomically (no window without a unique constraint).
DO $$ BEGIN
  -- Create the new indexes first (IF NOT EXISTS) so the unique constraint is in place
  -- before we drop the old ones. If both old and new exist, that's fine — the wider index
  -- covers the same uniqueness. The DO block keeps the whole thing atomic.
  EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS uq_inventory_quants_product_location_lot_pkg_owner
    ON inventory_quants (product_id, location_id, lot_id,
      COALESCE(package_id, ''00000000-0000-0000-0000-000000000000''::uuid),
      COALESCE(owner_id, ''00000000-0000-0000-0000-000000000000''::uuid))
    WHERE lot_id IS NOT NULL';
  EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS uq_inventory_quants_product_location_nolot_pkg_owner
    ON inventory_quants (product_id, location_id,
      COALESCE(package_id, ''00000000-0000-0000-0000-000000000000''::uuid),
      COALESCE(owner_id, ''00000000-0000-0000-0000-000000000000''::uuid))
    WHERE lot_id IS NULL';
  -- Now safe to drop the old _pkg indexes (they existed before this migration).
  EXECUTE 'DROP INDEX IF EXISTS uq_inventory_quants_product_location_lot_pkg';
  EXECUTE 'DROP INDEX IF EXISTS uq_inventory_quants_product_location_nolot_pkg';
  -- Also drop the even older non-pkg indexes and the first attempt _owner indexes
  -- (from an earlier version of this migration), in case any survive.
  EXECUTE 'DROP INDEX IF EXISTS uq_inventory_quants_product_location_lot';
  EXECUTE 'DROP INDEX IF EXISTS uq_inventory_quants_product_location_nolot';
  EXECUTE 'DROP INDEX IF EXISTS uq_inventory_quants_product_location_lot_owner';
  EXECUTE 'DROP INDEX IF EXISTS uq_inventory_quants_product_location_nolot_owner';
END $$;

-- ── Extend orderpoints route to include new values ──────────────────────────────
-- Drop the old CHECK and add a wider one (idempotent).
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_inventory_orderpoints_route') THEN
    ALTER TABLE inventory_orderpoints DROP CONSTRAINT chk_inventory_orderpoints_route;
  END IF;
  ALTER TABLE inventory_orderpoints ADD CONSTRAINT chk_inventory_orderpoints_route
    CHECK (route IN ('buy', 'resupply', 'make_to_order', 'dropship'));
END $$;

-- ── Consignment consumption log ─────────────────────────────────────────────────
-- Records when consignment stock is consumed (ownership transfers from vendor to company).
CREATE TABLE IF NOT EXISTS inventory_consignment_consumptions (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id        UUID          NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    lot_id            UUID          REFERENCES inventory_lots(id) ON DELETE SET NULL,
    warehouse_id      UUID          REFERENCES inventory_warehouses(id) ON DELETE SET NULL,
    location_id       UUID          REFERENCES inventory_locations(id) ON DELETE SET NULL,
    owner_id          UUID          NOT NULL,
    owner_name        VARCHAR(255),
    quantity          NUMERIC(18,4) NOT NULL CHECK (quantity > 0),
    unit_cost         NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
    reason            VARCHAR(20)   NOT NULL DEFAULT 'sold'
                      CHECK (reason IN ('sold', 'used', 'manual')),
    source_document   VARCHAR(255),
    notes             TEXT,
    company_id        UUID          REFERENCES companies(id) ON DELETE SET NULL,
    branch_id         UUID          REFERENCES branches(id) ON DELETE SET NULL,
    created_by        UUID,
    created_at        TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_consignment_consumptions_product ON inventory_consignment_consumptions (product_id);
CREATE INDEX IF NOT EXISTS idx_consignment_consumptions_owner   ON inventory_consignment_consumptions (owner_id);
CREATE INDEX IF NOT EXISTS idx_consignment_consumptions_company ON inventory_consignment_consumptions (company_id);
CREATE INDEX IF NOT EXISTS idx_consignment_consumptions_branch  ON inventory_consignment_consumptions (branch_id);

-- ── Dropship sequence (a document number series for dropship transfers) ─────────
INSERT INTO inventory_sequences (kind, prefix, next_number) VALUES ('dropship', 'DS/', 1) ON CONFLICT DO NOTHING;

-- ── Extend transfer_type CHECK to include 'dropship' ──────────────────────────
-- A dropship transfer goes from a supplier location straight to the customer; no warehouse.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_transfers_transfer_type_check') THEN
    ALTER TABLE inventory_transfers DROP CONSTRAINT inventory_transfers_transfer_type_check;
  END IF;
  ALTER TABLE inventory_transfers ADD CONSTRAINT inventory_transfers_transfer_type_check
    CHECK (transfer_type IN ('receipt', 'delivery', 'internal', 'return_in', 'return_out', 'dropship'));
END $$;
