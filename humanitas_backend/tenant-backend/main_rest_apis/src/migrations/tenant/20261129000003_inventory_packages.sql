-- ==============================================================================
-- Packages and pallets (featureslist §2; Odoo Inventory -> Packages). A package is a box,
-- pallet, crate or bag that holds stock: its contents are the quants that carry its id, so on-hand
-- figures, valuation and lots stay exactly as they are and a package simply groups them.
--  * Packing puts loose stock of a location into a package; unpacking puts it back loose.
--  * Moving a package moves everything in it; a transfer line can take a whole package
--    (package_id) and can put what it moves into one (result_package_id, "Put in pack").
--  * Stock taken out without naming a package uses loose stock first, then packed stock.
-- Rule 16: inventory_packages is wired for company/branch scope by 20261129000004_inventory_packages_scope.sql,
-- which sorts after this file (branch-scope-ordering.spec.ts). Idempotent.
-- ==============================================================================
CREATE TABLE IF NOT EXISTS inventory_packages (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name          VARCHAR(64)   NOT NULL,
    package_type  VARCHAR(20)   NOT NULL DEFAULT 'box'
                  CHECK (package_type IN ('box', 'pallet', 'crate', 'bag', 'container', 'other')),
    -- Where the package is (all its contents are in this one location); NULL while empty.
    location_id   UUID          REFERENCES inventory_locations(id) ON DELETE SET NULL,
    max_weight_kg NUMERIC(12,3) CHECK (max_weight_kg IS NULL OR max_weight_kg > 0),
    notes         TEXT,
    is_active     BOOLEAN       NOT NULL DEFAULT true,
    company_id    UUID,
    branch_id     UUID,
    created_by    UUID,
    updated_by    UUID,
    created_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_inventory_packages_name ON inventory_packages (lower(name));
CREATE INDEX IF NOT EXISTS idx_inventory_packages_location ON inventory_packages (location_id);
CREATE INDEX IF NOT EXISTS idx_inventory_packages_company  ON inventory_packages (company_id);
CREATE INDEX IF NOT EXISTS idx_inventory_packages_branch   ON inventory_packages (branch_id);

ALTER TABLE inventory_quants ADD COLUMN IF NOT EXISTS package_id UUID REFERENCES inventory_packages(id) ON DELETE SET NULL;
ALTER TABLE inventory_moves  ADD COLUMN IF NOT EXISTS package_id UUID REFERENCES inventory_packages(id) ON DELETE SET NULL;
ALTER TABLE inventory_moves  ADD COLUMN IF NOT EXISTS result_package_id UUID REFERENCES inventory_packages(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_inventory_quants_package ON inventory_quants (package_id) WHERE package_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_inventory_moves_package ON inventory_moves (package_id) WHERE package_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_inventory_moves_result_package ON inventory_moves (result_package_id) WHERE result_package_id IS NOT NULL;

-- A quant is one product, lot and package in one location (loose stock: no package).
DROP INDEX IF EXISTS uq_inventory_quants_product_location_lot;
DROP INDEX IF EXISTS uq_inventory_quants_product_location_nolot;
CREATE UNIQUE INDEX IF NOT EXISTS uq_inventory_quants_product_location_lot_pkg
    ON inventory_quants (product_id, location_id, lot_id, COALESCE(package_id, '00000000-0000-0000-0000-000000000000'::uuid))
    WHERE lot_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_inventory_quants_product_location_nolot_pkg
    ON inventory_quants (product_id, location_id, COALESCE(package_id, '00000000-0000-0000-0000-000000000000'::uuid))
    WHERE lot_id IS NULL;

INSERT INTO inventory_sequences (kind, prefix, next_number) VALUES ('package', 'PACK', 1) ON CONFLICT DO NOTHING;

-- The live stock view shows which package a quant is in (columns appended; the rest unchanged).
CREATE OR REPLACE VIEW inventory_stock_on_hand AS
SELECT q.id,
       q.product_id,
       p.name AS product_name,
       p.sku,
       q.lot_id,
       l.name AS lot_name,
       l.expiry_date,
       q.location_id,
       loc.code AS location_code,
       loc.usage,
       w.id   AS warehouse_id,
       w.name AS warehouse_name,
       q.quantity,
       q.reserved_quantity,
       (q.quantity - q.reserved_quantity) AS free_quantity,
       q.unit_cost,
       (q.quantity * q.unit_cost) AS stock_value,
       q.company_id,
       q.branch_id,
       q.package_id,
       pk.name AS package_name
  FROM inventory_quants q
  JOIN products p ON p.id = q.product_id
  LEFT JOIN inventory_lots l ON l.id = q.lot_id
  JOIN inventory_locations loc ON loc.id = q.location_id
  LEFT JOIN inventory_warehouses w ON w.id = loc.warehouse_id
  LEFT JOIN inventory_packages pk ON pk.id = q.package_id;


INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'inventory', 'Packages and Pallets', '/inventory/packages', 'PackagesScreen', 'Home -> Quick Actions -> Packages', 'both',
  'Packages are boxes, pallets, crates, bags or containers that hold stock (numbered PACK00001...). Pack puts loose stock of a location into a package; Unpack puts it back loose; Move moves the whole package (everything in it) to another location in one go. On a transfer, Put in pack puts every open line into a new package, and Add package adds a line for each product in a package so the whole package is received, moved or shipped together. Each package shows where it is, what it holds (products, lots, quantities) and its history. Stock taken out without naming a package uses loose stock first, then packed stock, so nothing is stuck. Search or scan a package number on web or mobile.',
  $kb$["view_packages", "create_packages", "edit_packages", "pack", "unpack", "move_package", "put_in_pack", "add_package_to_transfer"]$kb$::jsonb,
  $kb$[{"label": "New package", "location": "Top-right of Inventory -> Packages"}, {"label": "Pack / Unpack / Move", "location": "Package details"}, {"label": "Put in pack / Add package", "location": "Transfer lines"}, {"label": "Packages", "location": "Mobile Home -> Quick Actions"}]$kb$::jsonb,
  $kb$["view_packages", "create_packages", "edit_packages", "edit_transfers"]$kb$::jsonb,
  $kb${"web": ["Go to Inventory -> Packages (/inventory/packages).", "Click New package, choose its type (box, pallet...), then Pack: choose the location and the products and quantities to put in it.", "Open a package to see its contents; use Move to send all of it to another location, or Unpack to put it back loose.", "On a transfer, Put in pack puts the open lines into a new package; Add package brings a whole package onto the transfer."], "mobile": ["Open Home -> Quick Actions -> Packages.", "Scan or type a package number to see what it holds and where it is.", "Tap Move to put the whole package in another location, or Unpack."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
