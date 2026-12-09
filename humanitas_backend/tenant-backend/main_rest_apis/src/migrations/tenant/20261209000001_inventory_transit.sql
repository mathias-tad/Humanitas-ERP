-- ==============================================================================
-- Inter-warehouse transit (featureslist §2; Odoo resupply between warehouses through transit).
--  * An internal transfer between two warehouses ships into the source warehouse's Transit
--    location (step 'dispatch') and is received at the other warehouse by a second transfer
--    created when the shipment is done (step 'arrival'). Goods in transit stay valued (the move
--    is location to location) but are on hand in no warehouse.
--  * Per company: whether transfers between warehouses go through transit (on by default), and
--    after how many days goods on the road are flagged.
-- Idempotent.
-- ==============================================================================
ALTER TABLE inventory_settings ADD COLUMN IF NOT EXISTS transit_between_warehouses BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE inventory_settings ADD COLUMN IF NOT EXISTS transit_alert_days INTEGER NOT NULL DEFAULT 7;
DO $$ BEGIN
  ALTER TABLE inventory_settings ADD CONSTRAINT chk_inventory_settings_transit_alert_days CHECK (transit_alert_days BETWEEN 0 AND 365);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE inventory_transfers DROP CONSTRAINT IF EXISTS chk_inventory_transfers_step;
ALTER TABLE inventory_transfers ADD CONSTRAINT chk_inventory_transfers_step
  CHECK (step IS NULL OR step IN ('receive', 'quality', 'store', 'pick', 'pack', 'ship', 'dispatch', 'arrival'));

CREATE INDEX IF NOT EXISTS idx_inventory_transfers_open_arrivals
  ON inventory_transfers (to_warehouse_id) WHERE step = 'arrival' AND state NOT IN ('done', 'cancelled');

-- AI knowledge base (AGENTS.md rule 20).
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'inventory', 'Transfers between warehouses and goods in transit', '/inventory/transit', 'InTransitScreen', 'Home -> Quick Actions -> In transit', 'both',
  'An internal transfer from one warehouse to another is done in two steps when the company sends such transfers through transit (Inventory -> Settings, on by default). Mark done on the transfer ships the goods: they leave the source warehouse into its Transit location (still the company''s and still valued, but on hand in no warehouse) and a Receive from transit transfer is created at the other warehouse, ready to do, with exactly what was shipped (lots and packages kept). Validating that receipt puts the goods in the destination warehouse (putaway rules apply). If less arrived, change the quantities before validating: the rest stays in transit and shows as not expected by any receipt on the In transit page, where it can be scrapped. A receipt from transit cannot be cancelled because the goods have already left. The In transit page lists every shipment still to receive with where it comes from and goes to, the day it was shipped, how many days it has been on the road (flagged after the alert days set in Inventory settings), lines, quantity and value, and what each Transit location holds. With Transit off, a transfer between warehouses moves the stock in one step as before.',
  $kb$["ship_to_warehouse", "receive_from_transit", "view_in_transit", "transit_between_warehouses", "transit_alert_days", "view_transfers", "validate_transfers"]$kb$::jsonb,
  $kb$[{"label": "Mark done", "location": "Transfer form footer on /inventory/transfers (ships an inter-warehouse transfer into transit)"}, {"label": "Steps bar", "location": "Top of the transfer: Ship to warehouse -> Receive from transit"}, {"label": "In transit", "location": "Inventory menu -> In transit (/inventory/transit)"}, {"label": "Receive", "location": "Each shipment row on /inventory/transit opens its Receive from transit transfer"}, {"label": "Transfers between warehouses go through transit", "location": "Inventory -> Settings"}, {"label": "In transit", "location": "Mobile: Home -> Quick Actions -> In transit"}]$kb$::jsonb,
  $kb$["view_transfers", "validate_transfers", "edit_inventory_settings"]$kb$::jsonb,
  $kb${"web": ["Create an internal transfer with a source and a different destination warehouse, add the lines and click Mark done: the goods are shipped into transit.", "Open Inventory -> In transit to see every shipment on the road, how long it has been travelling and its value.", "When the goods arrive, open the shipment (or the Receive from transit transfer in Transfers), change any quantity that did not arrive and click Mark done.", "To move stock in one step instead, turn off Transfers between warehouses go through transit in Inventory -> Settings."], "mobile": ["Open Home -> Quick Actions -> In transit to see what is on the road.", "Tap a shipment to open its Receive from transit step, check the lines and tap Validate; it is also in To do."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
