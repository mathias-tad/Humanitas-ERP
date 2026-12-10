-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): QR scan receiving at the destination
-- warehouse (featureslist §2). Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'inventory', 'QR scan receiving at destination warehouse', '/inventory/transit', 'InTransitScreen / OperationsScreen', 'Home -> Quick Actions -> In transit (or To do) -> Scan transfer QR', 'both',
  'Lets destination warehouse staff scan the HTR:<id> QR code printed on a delivery slip, picking list, or packing slip (or enter a plain transfer reference like WH/INT/00012) to jump straight to the arrival transfer, confirm received lines, and Mark done.',
  $kb$["lookup_transfer_by_qr", "scan_transfer_qr", "receive_arrival_transfer"]$kb$::jsonb,
  $kb$[{"label": "Scan or type reference", "location": "Toolbar input and Receive button on /inventory/transit"}, {"label": "Scan transfer QR", "location": "AppBar QR icon button (and hardware scanner field when enabled) on InTransitScreen and OperationsScreen in the mobile app"}]$kb$::jsonb,
  $kb$["view_transfers", "edit_transfers", "validate_transfers"]$kb$::jsonb,
  $kb${"web": ["Open Inventory -> In Transit.", "Scan the HTR QR code from the printed slip or type the transfer reference (e.g. WH/INT/00012) into 'Scan or type reference' and press Enter or click Receive.", "The arrival transfer opens in the drawer; adjust received quantities if short and click Mark done."], "mobile": ["Open Home -> Quick Actions -> In transit (or To do).", "Tap 'Scan transfer QR' in the top bar (or scan into the hardware-scanner field).", "The arrival operation opens; scan each product/lot/package to confirm quantities, then tap Mark done."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
