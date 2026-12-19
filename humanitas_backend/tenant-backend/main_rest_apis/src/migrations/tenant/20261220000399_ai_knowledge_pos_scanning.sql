-- ==============================================================================
-- AI knowledge (rule 20): scanning products into the POS terminal and the full-screen terminal.
-- Idempotent (upsert).
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'pos', 'POS Scanning and Full Screen', '/pos', 'PosTerminalScreen', 'Home -> POS -> Terminal', 'both',
  'Add products to the POS cart by scanning. A USB or Bluetooth barcode scanner works anywhere on the terminal screen, also while the search field has the focus; the camera button scans a barcode or QR code (web and mobile); a barcode, item code or SKU typed in the search followed by Enter adds the product. Weighed-item barcodes carry the quantity. The web terminal opens full screen without the ERP top bar and menus, and the full-screen button also hides the browser bars (kiosk).',
  $kb$["scan_with_hardware_scanner", "scan_with_camera", "add_by_typed_code", "toggle_full_screen"]$kb$::jsonb,
  $kb$[{"label": "Camera scan", "location": "POS Terminal -> right of the product search"}, {"label": "Full screen", "location": "POS Terminal -> top bar, right"}, {"label": "Scan (mobile)", "location": "POS Terminal app bar -> QR icon"}]$kb$::jsonb,
  $kb$["create_pos_orders"]$kb$::jsonb,
  $kb${"web": ["Open POS -> Register Terminal (it opens full screen).", "Scan the product with the barcode scanner, or click the camera icon next to the search and show the barcode or QR code to the camera.", "Or type the barcode, item code or SKU in the search and press Enter.", "Click the full-screen icon in the top bar to hide the browser bars; press Esc to leave."], "mobile": ["Open Home -> POS -> Terminal.", "Tap the QR icon in the top bar and point the camera at the product's barcode or QR code; the product is added to the cart."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
