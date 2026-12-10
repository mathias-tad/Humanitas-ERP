-- ==============================================================================
-- Scrap and adjustment staging locations (featureslist §2).
--  1. Add is_staging flag on inventory_locations and expose it on
--     inventory_stock_on_hand: the view as 20261129000003_inventory_packages.sql left it (with the
--     package columns), plus is_staging appended last (CREATE OR REPLACE VIEW cannot drop or
--     reorder columns).
--  2. Backfill each warehouse's "Damaged / Quarantine" internal staging location
--     (usage = 'internal', is_staging = true) and "Inventory adjustment" virtual
--     location (usage = 'inventory').
-- Idempotent; no new tables.
-- ==============================================================================

ALTER TABLE inventory_locations ADD COLUMN IF NOT EXISTS is_staging BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_inventory_locations_staging
  ON inventory_locations (warehouse_id) WHERE is_staging = true;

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
       pk.name AS package_name,
       loc.is_staging
  FROM inventory_quants q
  JOIN products p ON p.id = q.product_id
  LEFT JOIN inventory_lots l ON l.id = q.lot_id
  JOIN inventory_locations loc ON loc.id = q.location_id
  LEFT JOIN inventory_warehouses w ON w.id = loc.warehouse_id
  LEFT JOIN inventory_packages pk ON pk.id = q.package_id;

-- Backfill "Damaged / Quarantine" staging location per warehouse
INSERT INTO inventory_locations (warehouse_id, parent_id, code, name, usage, is_staging, company_id, branch_id)
SELECT w.id, w.view_location_id, w.code || '/QUARANTINE', w.name || ' Damaged / Quarantine', 'internal', true, w.company_id, w.branch_id
  FROM inventory_warehouses w
 WHERE w.is_active
   AND NOT EXISTS (
     SELECT 1 FROM inventory_locations l
      WHERE l.warehouse_id = w.id AND l.is_staging = true AND l.is_active
   )
ON CONFLICT DO NOTHING;

-- Backfill "Inventory adjustment" virtual location per warehouse
INSERT INTO inventory_locations (warehouse_id, parent_id, code, name, usage, is_staging, company_id, branch_id)
SELECT w.id, w.view_location_id, w.code || '/ADJ', w.name || ' Inventory adjustment', 'inventory', false, w.company_id, w.branch_id
  FROM inventory_warehouses w
 WHERE w.is_active
   AND NOT EXISTS (
     SELECT 1 FROM inventory_locations l
      WHERE l.warehouse_id = w.id AND l.usage = 'inventory' AND l.is_active
   )
ON CONFLICT DO NOTHING;
