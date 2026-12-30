-- AI knowledge entry for the low-stock products report (Products module, linked to Inventory).
-- Idempotent.

INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform,
  page_purpose,
  available_actions,
  button_locations,
  required_permissions,
  step_by_step_instructions
)
VALUES (
  'products',
  'Low-Stock Products Report',
  '/products/reports',
  'CatalogReportScreen',
  'Home -> Products -> Catalog report',
  'both',
  'Shows products whose on-hand stock in internal warehouse locations is at or below their reorder point. Requires the Inventory module to be subscribed. Each row shows the product, warehouse, on-hand quantity, reserved, reorder point and deficit. Available as a table on the web and a list on the mobile app, with CSV export on the web.',
  $kb$["view_low_stock", "export_low_stock_csv"]$kb$::jsonb,
  $kb$[{"label": "Export CSV", "location": "Top-right of the Low-stock products section (export_product_reports)"}, {"label": "Open product", "location": "Click a row to open the product drawer (view_products)"}]$kb$::jsonb,
  $kb$["view_product_reports", "export_product_reports"]$kb$::jsonb,
  $kb${"web": ["Go to Products -> Reports (/products/reports).", "Scroll down to the Low-stock products section (visible when Inventory is subscribed and products are below their reorder point).", "Click a row to open the product, or click CSV to export."], "mobile": ["Open Products -> Catalog report.", "Scroll down to the Low stock section.", "Tap a row to see the product."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
