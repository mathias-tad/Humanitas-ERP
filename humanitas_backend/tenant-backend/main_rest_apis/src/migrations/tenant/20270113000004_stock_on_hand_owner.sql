-- ==============================================================================
-- Add owner_id to the inventory_stock_on_hand view for consignment stock support.
-- Consignment quants (owner_id IS NOT NULL) are vendor-owned; the view now exposes
-- the owner so that on-hand and valuation queries can filter by ownership.
-- Idempotent: CREATE OR REPLACE VIEW appends the column.
-- ==============================================================================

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
       loc.is_staging,
       q.owner_id
  FROM inventory_quants q
  JOIN products p ON p.id = q.product_id
  LEFT JOIN inventory_lots l ON l.id = q.lot_id
  JOIN inventory_locations loc ON loc.id = q.location_id
  LEFT JOIN inventory_warehouses w ON w.id = loc.warehouse_id
  LEFT JOIN inventory_packages pk ON pk.id = q.package_id;
