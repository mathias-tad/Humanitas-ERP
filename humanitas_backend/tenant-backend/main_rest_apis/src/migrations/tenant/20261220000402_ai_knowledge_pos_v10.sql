-- ==============================================================================
-- AI knowledge (rule 20): POS v10 features — receipt printing, denomination counter,
-- blind close, CSV export, Z-report printing, quick create customer.
-- Idempotent (upsert).
-- ==============================================================================

-- Receipt printing
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'pos', 'POS Receipt Printing', '/pos', 'PosTerminalScreen', 'Home -> POS -> Terminal', 'both',
  'Print a receipt after completing a POS order. The web terminal uses the browser print dialog with a thermal-receipt layout (80mm or 58mm width, set per terminal in POS Settings). The receipt shows the company name, TIN, address, order number, date, line items, taxes, total, payment methods, change, and MoR IRN/QR code when available. On mobile the receipt is generated as a PDF and shared.',
  $kb$["print_receipt", "share_receipt_pdf"]$kb$::jsonb,
  $kb$[{"label": "Print Receipt", "location": "POS Terminal -> order completion dialog"}, {"label": "Share Receipt", "location": "POS Terminal (mobile) -> order completion dialog"}]$kb$::jsonb,
  $kb$["create_pos_orders"]$kb$::jsonb,
  $kb${"web": ["Complete a sale in the POS terminal.", "In the receipt dialog that appears, click Print Receipt.", "The browser print dialog opens with the thermal receipt layout.", "Select your receipt printer and print."], "mobile": ["Complete a sale in the POS terminal.", "In the order completion dialog, tap Share Receipt.", "A PDF receipt is generated and the system share sheet opens.", "Send it via Bluetooth printer app, messaging, or save."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;

-- Denomination counter
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'pos', 'POS Denomination Counter', '/pos/sessions', 'PosSessionsScreen', 'Home -> POS -> Sessions', 'both',
  'Count cash by denomination when opening or closing a POS session. A grid shows each denomination (notes and coins for the configured currency, e.g. ETB 200, 100, 50, 10, 5, 1, 0.50, 0.25, 0.10, 0.05) with a count field and subtotal. The grand total auto-fills the opening or closing balance. Denomination counts are stored on the session for audit.',
  $kb$["count_denominations", "open_session_with_count", "close_session_with_count"]$kb$::jsonb,
  $kb$[{"label": "Denomination counter", "location": "POS -> Open Session dialog"}, {"label": "Denomination counter", "location": "POS -> Close Session dialog"}]$kb$::jsonb,
  $kb$["create_pos_sessions", "close_pos_sessions"]$kb$::jsonb,
  $kb${"web": ["Open a POS session (POS -> Sessions -> Open Session or from the terminal).", "In the denomination counter, enter the count for each note/coin.", "The total updates automatically and fills the opening balance.", "Click Open Session."], "mobile": ["Open a POS session (Home -> POS -> Sessions -> Open Session).", "Enter the count for each denomination in the grid.", "The total fills the opening balance automatically.", "Tap Open Session."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;

-- Blind close
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'pos', 'POS Blind Close', '/pos/settings', 'PosSettingsScreen', 'Home -> POS -> Settings', 'both',
  'When blind close is enabled on a POS terminal, the cashier counts cash without seeing the expected balance. The variance (difference between counted and expected) is visible only to users with the view_pos_reports permission. This prevents cashiers from adjusting their count to match the expected amount.',
  $kb$["enable_blind_close", "close_session_blind"]$kb$::jsonb,
  $kb$[{"label": "Blind close toggle", "location": "POS Settings -> Terminal edit dialog"}]$kb$::jsonb,
  $kb$["edit_pos_config", "view_pos_reports"]$kb$::jsonb,
  $kb${"web": ["Go to POS -> Settings -> Terminals.", "Edit a terminal and enable Blind close.", "When a cashier closes a session on that terminal, they enter the counted cash without seeing the expected balance.", "Users with view_pos_reports can see the variance."], "mobile": ["Same as web — the setting is managed through POS Settings."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;

-- CSV export for POS reports
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'pos', 'POS CSV Export', '/pos/reports', 'PosReportsScreen', 'Home -> POS -> Reports', 'both',
  'Export POS data to CSV from three pages: Transactions (order-level export), Z-Reports (session close summaries), and Reports (sales analytics). Each CSV includes scope-filtered data respecting the user''s company and branch access. The export requires the export_pos_reports permission.',
  $kb$["export_transactions_csv", "export_z_reports_csv", "export_reports_csv"]$kb$::jsonb,
  $kb$[{"label": "Export CSV", "location": "POS -> Transactions -> top right"}, {"label": "Export CSV", "location": "POS -> Z-Reports -> top right"}, {"label": "Export CSV", "location": "POS -> Reports -> top right"}]$kb$::jsonb,
  $kb$["export_pos_reports"]$kb$::jsonb,
  $kb${"web": ["Go to POS -> Transactions, Z-Reports, or Reports.", "Set date range and terminal filters as needed.", "Click the Export CSV button in the top right.", "The CSV file downloads with the filtered data."], "mobile": ["Go to Home -> POS -> Reports.", "The export function is available through the web interface."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;

-- Quick create customer in POS
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'pos', 'POS Quick Create Customer', '/pos', 'PosTerminalScreen', 'Home -> POS -> Terminal', 'both',
  'Create a new customer directly from the POS terminal without leaving the sale. Uses the shared customer field that Sales and Invoicing use, with inline creation and completion of buyer details (name, TIN, phone). Supports B2C (Guest) and B2B transaction types.',
  $kb$["search_customer", "create_customer", "clear_customer"]$kb$::jsonb,
  $kb$[{"label": "Customer field", "location": "POS Terminal -> order panel"}, {"label": "Create Customer", "location": "POS Terminal -> customer picker -> Create"}]$kb$::jsonb,
  $kb$["create_pos_orders", "create_customers_while_selling"]$kb$::jsonb,
  $kb${"web": ["In the POS terminal, click the customer field in the order panel.", "Search for an existing customer or click Create to add a new one.", "Fill in name, TIN (for B2B), and phone.", "The customer is attached to the current order."], "mobile": ["In the POS terminal, tap the customer area.", "Search for an existing customer or tap Create Customer.", "Fill in the customer details.", "The customer is attached to the current order."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;

-- Withholding rate on vendor bills
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'invoicing', 'Vendor Bill Withholding Rate', '/invoicing/vendor-bills/:id', 'VendorBillDetailScreen', 'Home -> Invoicing -> Vendor Bills -> Detail', 'both',
  'Select a withholding tax rate on a vendor bill instead of typing the amount by hand. The server computes the withholding amount from the rate and the bill lines (goods and services thresholds apply). A manual override is available for cases where the computed amount needs adjustment. The withholding certificate button uses the bill''s actual rate in its tooltip.',
  $kb$["select_withholding_rate", "set_withholding_by_hand", "clear_withholding", "create_withholding_certificate"]$kb$::jsonb,
  $kb$[{"label": "Withholding rate select", "location": "Vendor Bill -> header form"}, {"label": "Set amount by hand", "location": "Vendor Bill -> header form, below rate select"}, {"label": "Withholding Certificate", "location": "Vendor Bill -> action bar (when posted)"}]$kb$::jsonb,
  $kb$["view_vendor_bills", "view_withholding_certificates"]$kb$::jsonb,
  $kb${"web": ["Open a vendor bill (Invoicing -> Vendor Bills -> select a bill).", "In the header form, find the Withholding rate dropdown.", "Select a rate — the server computes the withholding amount from the bill lines.", "Or select Set amount by hand to type a custom amount.", "Select None to clear withholding.", "When the bill is posted, the Withholding Certificate button shows the bill''s rate."], "mobile": ["Open a vendor bill (Home -> Invoicing -> Vendor Bills -> tap a bill).", "Tap Edit Header.", "Select a withholding rate from the dropdown.", "The amount is computed automatically, or choose Set amount by hand."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
