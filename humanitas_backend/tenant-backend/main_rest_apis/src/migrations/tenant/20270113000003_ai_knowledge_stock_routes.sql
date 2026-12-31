-- AI knowledge base (AGENTS.md rule 20): stock routes and consignment stock (featureslist §2).
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'inventory', 'Stock Routes', '/inventory/stock-routes', 'StockRoutesScreen', 'Home -> Quick Actions -> Warehouse -> Stock Routes', 'both',
  'Configure how each product is procured. A stock route links a product (optionally in a specific warehouse) to one of four procurement strategies: Buy (purchase from a vendor), Make to Order (triggered by demand, procured just in time), Dropship (vendor ships directly to the customer, stock never enters the warehouse) or Consignment (vendor-owned stock kept in the warehouse and excluded from valuation until consumed). Each route can record the supplier name, source warehouse, lead time and notes. Routes are used by the replenishment engine: reorder rules can reference make_to_order and dropship in addition to buy and resupply.',
  $kb$["view_stock_routes", "create_stock_route", "edit_stock_route", "delete_stock_route", "filter_by_type", "filter_by_warehouse"]$kb$::jsonb,
  $kb$[{"label": "New route", "location": "Top-right of Inventory -> Stock Routes (create_stock_routes)"}, {"label": "Edit", "location": "Each row's edit button (edit_stock_routes)"}, {"label": "Delete", "location": "Each row's delete button (delete_stock_routes)"}]$kb$::jsonb,
  $kb$["view_stock_routes", "create_stock_routes", "edit_stock_routes", "delete_stock_routes"]$kb$::jsonb,
  $kb${"web": ["Go to Inventory -> Stock Routes (/inventory/stock-routes). The list shows all configured routes with their product, type, warehouse, supplier/source and lead time.", "Click New route: choose the product, the route type (Buy, Make to Order, Dropship or Consignment), optionally a warehouse (or All warehouses), the supplier name or source warehouse, the lead time in days, and notes.", "Use the filter chips at the top to narrow by warehouse or route type. Use Edit or Delete on each row.", "Stock routes feed into replenishment: when a reorder rule uses Make to Order or Dropship, the Order button creates the appropriate draft transfer."], "mobile": ["In the app open Home -> Quick Actions -> Warehouse -> Stock Routes.", "The list shows all routes with type badges. Use the chip filters at the top for route type.", "Long-press a route to delete it."]}$kb$::jsonb
),
(
  'inventory', 'Consignment Stock', '/inventory/consignment', 'ConsignmentScreen', 'Home -> Quick Actions -> Warehouse -> Consignment Stock', 'both',
  'View and manage vendor-owned (consignment) stock in your warehouses. Consignment goods are physically present but owned by the vendor — they are excluded from your inventory valuation until consumed. When goods are sold, used in production or manually adjusted, use the Consume action to transfer ownership from the vendor to your company. The consumption is logged with the reason, quantity, source document and notes. The consignment list can be exported to CSV.',
  $kb$["view_consignment_stock", "consume_consignment", "export_consignment_csv", "filter_by_warehouse"]$kb$::jsonb,
  $kb$[{"label": "Consume", "location": "Each row with stock > 0 (consume_consignment_stock)"}, {"label": "Export CSV", "location": "Top-right of Inventory -> Consignment Stock (export_consignment_stock)"}]$kb$::jsonb,
  $kb$["view_consignment_stock", "consume_consignment_stock", "export_consignment_stock"]$kb$::jsonb,
  $kb${"web": ["Go to Inventory -> Consignment Stock (/inventory/consignment). The list shows vendor-owned quants: product, lot, warehouse, location, owner (vendor), on-hand quantity and unit cost.", "Click Consume on a row: enter the quantity, choose the reason (Sold, Used in production, Manual), optionally a source document (SO number etc.) and notes, then confirm. The ownership transfers to your company.", "Use the warehouse filter and search to narrow the list. Click Export CSV to download."], "mobile": ["In the app open Home -> Quick Actions -> Warehouse -> Consignment Stock.", "The list shows vendor-owned stock with quantities. Tap a row to open the consume bottom sheet.", "Enter the quantity and reason, then tap Consume."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
