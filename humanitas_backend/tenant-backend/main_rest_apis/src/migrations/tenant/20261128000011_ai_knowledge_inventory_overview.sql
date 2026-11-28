-- AI knowledge base (AGENTS.md rule 20): the Inventory overview and Inventory settings (featureslist §2).
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'inventory', 'Inventory Overview', '/inventory/overview', 'InventoryOverviewScreen', 'Home -> Quick Actions -> Warehouse', 'both',
  'The warehouse at a glance, for one warehouse or all: a card per operation (receipts, deliveries, internal transfers, returns) with how many are to process, late (scheduled before now), waiting, in progress and done today; the late transfers; products and quantity in stock and, with view_stock_valuation, the stock value; reordering rules below their minimum; expiring, expired, quarantined and recalled lots that are still in stock; stocktakes being counted or waiting for approval; scrap of the last 30 days; and the moves in, out and between locations over the last 14 days. Each figure opens the page behind it.',
  $kb$["view_inventory_overview", "open_operation", "open_late_transfer", "filter_overview_by_warehouse"]$kb$::jsonb,
  $kb$[{"label": "Operation cards", "location": "Top of Inventory -> Overview; click To process to open those transfers (view_stock)"}, {"label": "Warehouse", "location": "Top-right of Inventory -> Overview (view_stock)"}]$kb$::jsonb,
  $kb$["view_stock"]$kb$::jsonb,
  $kb${"web": ["Go to Inventory -> Overview (/inventory/overview). Choose a warehouse at the top or leave All warehouses.", "Each operation card shows what is to process and what is late; click it to open those transfers.", "The figures below open the page behind them: To order opens Replenishment, Expiring and Expired open Lots, Stocktakes opens the counts, Scrap opens the scrap list."], "mobile": ["In the app open Home -> Quick Actions -> Warehouse.", "The cards show what is to process and late for each operation, and below them stock, lots, reordering, stocktakes and scrap.", "Pull down to refresh."]}$kb$::jsonb
),
(
  'inventory', 'Inventory Settings', '/inventory/settings', 'InventoryOverviewScreen', 'Home -> Quick Actions -> Warehouse (settings are changed on the web)', 'both',
  'Settings of the company picked in the switcher: the costing method new products start with (FIFO, AVCO or standard), the removal strategy deliveries pick by when a location sets none (first expiry first out, first in first out, last in first out), whether stock may go below zero, how many days before expiry a new product''s lots raise an alert, and whether the overview shows low-stock and expiry alerts. Numbering (Odoo operation types): the prefix and next number of receipts, deliveries, internal transfers, stocktakes, scrap, stock adjustments and lots, with how the next number will look and how many are open; a number already used cannot be handed out again.',
  $kb$["view_inventory_settings", "change_inventory_settings", "change_document_numbering"]$kb$::jsonb,
  $kb$[{"label": "Save", "location": "Bottom of each settings section (edit_inventory_settings)"}, {"label": "Edit numbering", "location": "Each line of Numbering (edit_inventory_settings)"}]$kb$::jsonb,
  $kb$["view_inventory_settings", "edit_inventory_settings"]$kb$::jsonb,
  $kb${"web": ["Pick the company in the switcher, then go to Inventory -> Inventory Settings (/inventory/settings).", "Change the default costing method, removal strategy, negative stock, expiry alert or low-stock alerts and click Save.", "Under Numbering, click Edit on a document to change its prefix or next number; the sample shows how the next one will look."], "mobile": ["Inventory settings are changed in the web app (Inventory -> Inventory Settings)."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
