-- ==============================================================================
-- Inventory routes and putaway rules (featureslist §2; Odoo Inventory -> Warehouses -> routes,
-- Configuration -> Putaway Rules). Idempotent.
--  * A warehouse receives in one step (into Stock), two (Input -> Stock) or three
--    (Input -> Quality -> Stock), and delivers in one step (from Stock), two (Pick to Output, then
--    Ship) or three (Pick to Packing, Pack to Output, then Ship).
--  * Each step is an internal transfer chained to the one before (previous/next) so the goods
--    and their lots follow on, and a delivery waits until its pick (and pack) is done.
--  * Putaway rules send what arrives in a location to a better one (a product or a category, or
--    anything), with an optional capacity so a full bin hands over to the next rule.
-- ==============================================================================
ALTER TABLE inventory_warehouses ADD COLUMN IF NOT EXISTS reception_steps VARCHAR(20) NOT NULL DEFAULT 'one_step';
ALTER TABLE inventory_warehouses ADD COLUMN IF NOT EXISTS delivery_steps  VARCHAR(20) NOT NULL DEFAULT 'ship_only';
ALTER TABLE inventory_warehouses ADD COLUMN IF NOT EXISTS quality_location_id UUID;
ALTER TABLE inventory_warehouses ADD COLUMN IF NOT EXISTS pack_location_id UUID;
DO $$ BEGIN
  ALTER TABLE inventory_warehouses ADD CONSTRAINT chk_inventory_warehouses_reception_steps
    CHECK (reception_steps IN ('one_step', 'two_steps', 'three_steps'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE inventory_warehouses ADD CONSTRAINT chk_inventory_warehouses_delivery_steps
    CHECK (delivery_steps IN ('ship_only', 'pick_ship', 'pick_pack_ship'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE inventory_transfers ADD COLUMN IF NOT EXISTS step VARCHAR(20);
ALTER TABLE inventory_transfers ADD COLUMN IF NOT EXISTS previous_transfer_id UUID REFERENCES inventory_transfers(id) ON DELETE SET NULL;
ALTER TABLE inventory_transfers ADD COLUMN IF NOT EXISTS next_transfer_id UUID REFERENCES inventory_transfers(id) ON DELETE SET NULL;
ALTER TABLE inventory_transfers ADD COLUMN IF NOT EXISTS chain_id UUID;
DO $$ BEGIN
  ALTER TABLE inventory_transfers ADD CONSTRAINT chk_inventory_transfers_step
    CHECK (step IS NULL OR step IN ('receive', 'quality', 'store', 'pick', 'pack', 'ship'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS idx_inventory_transfers_chain ON inventory_transfers (chain_id) WHERE chain_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_inventory_transfers_step  ON inventory_transfers (step) WHERE step IS NOT NULL;

-- inventory_putaway_rules already exists (20261123000001_inventory_core.sql: product/category ->
-- location_id). Putaway now says where goods ARRIVE (location_in_id) and where they are STORED
-- (location_out_id, the old location_id), with an optional limit; old rules arrive in their
-- warehouse's stock location.
ALTER TABLE inventory_putaway_rules ADD COLUMN IF NOT EXISTS location_in_id UUID REFERENCES inventory_locations(id) ON DELETE CASCADE;
ALTER TABLE inventory_putaway_rules ADD COLUMN IF NOT EXISTS location_out_id UUID REFERENCES inventory_locations(id) ON DELETE CASCADE;
ALTER TABLE inventory_putaway_rules ADD COLUMN IF NOT EXISTS max_quantity NUMERIC(18,4);
ALTER TABLE inventory_putaway_rules ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE inventory_putaway_rules ALTER COLUMN location_id DROP NOT NULL;
UPDATE inventory_putaway_rules SET location_out_id = location_id WHERE location_out_id IS NULL AND location_id IS NOT NULL;
UPDATE inventory_putaway_rules r SET location_in_id = w.stock_location_id
  FROM inventory_warehouses w
 WHERE r.location_in_id IS NULL AND w.id = r.warehouse_id AND w.stock_location_id IS NOT NULL
   AND w.stock_location_id <> r.location_out_id;
-- A rule still without both ends cannot work: switch it off rather than guess.
UPDATE inventory_putaway_rules SET is_active = false WHERE location_in_id IS NULL OR location_out_id IS NULL;
DO $$ BEGIN
  ALTER TABLE inventory_putaway_rules ADD CONSTRAINT chk_inventory_putaway_max CHECK (max_quantity IS NULL OR max_quantity > 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE inventory_putaway_rules ADD CONSTRAINT chk_inventory_putaway_ends CHECK (location_in_id IS NULL OR location_in_id <> location_out_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE inventory_putaway_rules ADD CONSTRAINT chk_inventory_putaway_one_scope CHECK (product_id IS NULL OR category_id IS NULL);
EXCEPTION WHEN duplicate_object OR check_violation THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS idx_inventory_putaway_in ON inventory_putaway_rules (location_in_id) WHERE is_active;

INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'inventory', 'Warehouse Routes (multi-step receipts and deliveries)', '/inventory/warehouses', 'OperationsScreen', 'Home -> Quick Actions -> To do', 'both',
  'How each warehouse receives and delivers. Receipts: one step (straight into Stock), two steps (into Input, then a Store transfer to Stock) or three steps (into Input, a Quality check transfer to Quality, then Store to Stock). Deliveries: one step (ship from Stock), two steps (a Pick transfer from Stock to Output, then the delivery ships from Output) or three steps (Pick to Packing, Pack to Output, then Ship). The next step is created when the previous one is done, with the same products, quantities and lots; a delivery waits until its pick (and pack) is done, and cancelling any step cancels the open steps of that chain. Putaway rules apply when goods reach Stock. The transfer page shows the whole chain. On mobile, To do lists the steps ready to do so a picker can do them on the phone.',
  $kb$["edit_warehouses", "reception_steps", "delivery_steps", "pick", "pack", "ship", "quality_check", "store", "validate_transfers"]$kb$::jsonb,
  $kb$[{"label": "Routes", "location": "Warehouse form (edit a warehouse) -> Receipts / Deliveries"}, {"label": "Steps bar", "location": "Top of a transfer that is part of a chain"}, {"label": "To do", "location": "Mobile Home -> Quick Actions"}]$kb$::jsonb,
  $kb$["edit_warehouses", "view_transfers", "validate_transfers"]$kb$::jsonb,
  $kb${"web": ["Go to Inventory -> Warehouses and edit the warehouse.", "Under Routes choose how it receives (1, 2 or 3 steps) and delivers (1, 2 or 3 steps), then save; missing Input, Quality, Packing or Output locations are created.", "Validate a receipt: the next step (Store or Quality check) is created ready to do.", "Mark a delivery as To do or validate it: a Pick (and Pack) transfer is created and the delivery waits; when they are done it is ready to ship."], "mobile": ["Open Home -> Quick Actions -> To do.", "Pick a step (Pick, Pack, Store, Quality check...), check the lines and tap Validate."]}$kb$::jsonb
),
(
  'inventory', 'Putaway Rules', '/inventory/putaway', NULL, NULL, 'web',
  'Putaway rules decide where arriving goods are stored: when a product (or any product of a category, or anything) arrives in a location, it is put in another one instead, for example "Milk arriving in WH/Stock goes to WH/Stock/Cold". The most specific rule wins (product, then category, then any), then the lowest sequence. Beyond Odoo, a rule can say the most the target may hold; when it is full the next rule is used. Rules apply when a transfer is validated, so the lines show where the goods really went. A tester shows where a product and quantity would go.',
  $kb$["view_putaway_rules", "create_putaway_rules", "edit_putaway_rules", "delete_putaway_rules", "putaway_preview"]$kb$::jsonb,
  $kb$[{"label": "New rule", "location": "Top-right of Inventory -> Putaway Rules"}, {"label": "Where would it go?", "location": "Tester at the top of the page"}]$kb$::jsonb,
  $kb$["view_putaway_rules", "create_putaway_rules", "edit_putaway_rules", "delete_putaway_rules"]$kb$::jsonb,
  $kb${"web": ["Go to Inventory -> Putaway Rules (/inventory/putaway).", "Click New rule: choose where goods arrive, the product or category (or leave both empty for anything), where to put them, and optionally the most that location may hold.", "Use Where would it go? to try a product and quantity."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
