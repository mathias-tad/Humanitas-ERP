-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): mobile barcode scanning in To do
-- operations and batch pick lists (featureslist §2). Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'inventory', 'Mobile barcode scanning for To do and batches', '/inventory/operations', 'OperationDetailScreen', 'Home -> Quick Actions -> To do -> Open operation -> Scan barcode', 'mobile',
  'Lets warehouse staff scan barcodes with the device camera or a Bluetooth/USB keyboard-wedge scanner on To do operations (receiving, picking, packing, shipping, transfers) and Batch pick lists. Scanning a location scopes subsequent product scans; scanning a product/SKU ticks 1 unit (showing picked / planned); scanning a lot/serial picks or assigns it; scanning a package picks the whole package; over-scans ask for confirmation; Mark done saves picked quantities and validates.',
  $kb$["scan_operation_barcode", "scan_batch_pick_list", "set_move_picked_quantity"]$kb$::jsonb,
  $kb$[{"label": "Scan barcode", "location": "Top-right AppBar scanner icon on OperationDetailScreen and BatchDetailScreen"}, {"label": "Hardware scanner input", "location": "Top of OperationDetailScreen and BatchDetailScreen when Bluetooth / USB scanner mode is enabled in Scanner settings"}]$kb$::jsonb,
  $kb$["view_transfers", "edit_transfers", "validate_transfers", "view_batch_transfers"]$kb$::jsonb,
  $kb${"mobile": ["Open Home -> Quick Actions -> To do (or Batches) and tap an open transfer or batch.", "Tap the Scan barcode icon in the AppBar (or scan directly with a paired Bluetooth/USB scanner when hardware mode is enabled).", "Optionally scan a source location barcode first to lock scanning to that location, then scan product, lot/serial, or package barcodes and tap Mark done."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
