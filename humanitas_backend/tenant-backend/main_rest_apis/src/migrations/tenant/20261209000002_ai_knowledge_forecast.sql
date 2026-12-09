-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): product forecast view
-- (featureslist §2). Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'inventory', 'Product forecast view', '/inventory/forecast/:productId', 'ProductForecastScreen', 'Home -> Quick Actions -> Stock -> Forecast icon on a product line', 'both',
  'Shows a product''s on-hand, reserved (assigned outgoing), incoming, outgoing and forecasted stock per warehouse or across all warehouses, along with the reordering rule min/max, the first date stock runs out, and a chronological running-balance timeline of open transfers.',
  $kb$["view_product_forecast", "filter_forecast_by_warehouse"]$kb$::jsonb,
  $kb$[{"label": "Forecast", "location": "Row action on Inventory -> Stock (/inventory) and link on the product form's Stock tab"}, {"label": "Forecast", "location": "Timeline icon button on each stock line in StockScreen in the mobile app"}]$kb$::jsonb,
  $kb$["view_stock"]$kb$::jsonb,
  $kb${"web": ["Open Inventory -> Stock (or open a product and switch to its Stock tab).", "Click Forecast to open /inventory/forecast/:productId.", "Filter by warehouse to inspect On hand, Incoming, Outgoing, Forecast, the runs-out date, and click any transfer number in the timeline to open it."], "mobile": ["Open Home -> Quick Actions -> Stock.", "Tap the Forecast (timeline) icon on a product's stock line.", "Use the Warehouse picker to filter KPIs, the runs-out warning, and the running-balance timeline."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
