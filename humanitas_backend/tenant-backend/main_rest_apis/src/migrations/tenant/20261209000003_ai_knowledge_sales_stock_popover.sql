-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): in-context stock popover on Sales order
-- lines (featureslist §2). Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'inventory', 'Sales line stock popover', '/sales/orders/:id', 'SalesOrderDetailScreen', 'Home -> Quick Actions -> Sales orders -> Open order -> Check stock icon on line', 'both',
  'Shows an in-context stock availability popover (web) or bottom sheet (mobile) on each product line of a quotation or sales order when Inventory is enabled and the user has view_stock. Displays per-warehouse on-hand and forecasted quantities, highlights shortages ("Only X available, Y short"), and links directly to the product Forecast view.',
  $kb$["check_sales_line_stock", "open_forecast_from_sales_line"]$kb$::jsonb,
  $kb$[{"label": "Check stock", "location": "Package icon button beside the quantity on each product line in /sales/orders/:id"}, {"label": "Check stock", "location": "Inventory icon button on each product line in SalesOrderDetailScreen in the mobile app"}]$kb$::jsonb,
  $kb$["view_sales_orders", "view_stock"]$kb$::jsonb,
  $kb${"web": ["Open a quotation or sales order under Sales -> Quotations or Orders.", "Click the Check stock icon beside a product line's quantity to fetch per-warehouse on-hand and forecast stock.", "Review any shortage warning badge and click Forecast to open the full product forecast."], "mobile": ["Open a quotation or sales order from Home -> Quick Actions -> Sales orders.", "Tap the Check stock icon on a product line.", "View per-warehouse on-hand and forecast stock, shortage warning, and tap Forecast to open ProductForecastScreen."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
