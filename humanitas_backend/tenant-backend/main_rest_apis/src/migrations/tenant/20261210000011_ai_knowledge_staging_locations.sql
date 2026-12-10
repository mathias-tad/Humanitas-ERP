-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): scrap and adjustment staging locations
-- (featureslist §2). Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'inventory', 'Scrap and adjustment staging locations', '/inventory/locations', 'StockScreen', 'Home -> Quick Actions -> Stock', 'both',
  'Each warehouse has a virtual Inventory adjustment location (usage=inventory) for stock adjustments, stocktake postings, and opening stock, plus a Damaged / Quarantine internal staging location (is_staging=true) that receipts and returns can land in without being picked by deliveries, Assign lots, removal strategies, or replenishment.',
  $kb$["rename_staging_location", "receive_into_staging", "scrap_or_return_from_staging"]$kb$::jsonb,
  $kb$[{"label": "Staging · Not pickable badge", "location": "/inventory/locations tree beside Damaged / Quarantine locations"}, {"label": "Rename", "location": "/inventory/settings -> Damaged / Quarantine staging locations"}, {"label": "Staging badge", "location": "Mobile: StockScreen line subtitle for stock held in a staging location"}]$kb$::jsonb,
  $kb$["view_inventory_locations", "edit_inventory_settings", "view_stock"]$kb$::jsonb,
  $kb${"web": ["Open Inventory -> Locations to view each warehouse's Virtual (Adjustment, Scrap, Transit) and Staging · Not pickable locations.", "When creating a receipt or customer return, choose the warehouse's Damaged / Quarantine (Staging) location as the destination if goods need inspection.", "Open Inventory -> Settings -> Damaged / Quarantine staging locations to rename any warehouse's staging location."], "mobile": ["Open Home -> Quick Actions -> Stock to see stock on hand; lines held in a staging location display a Staging badge."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
