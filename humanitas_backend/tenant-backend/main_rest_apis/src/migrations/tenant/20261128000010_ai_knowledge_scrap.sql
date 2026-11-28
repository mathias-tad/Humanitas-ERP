-- AI knowledge base (AGENTS.md rule 20): scrap (featureslist §2).
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'inventory', 'Scrap', '/inventory/scrap', 'ScrapScreen', 'Home -> Quick Actions -> Scrap', 'both',
  'Take damaged, expired, defective, contaminated, obsolete or lost stock out of a storage location. The stock moves into the warehouse''s scrap location (made the first time it is needed), with the reason, a note, who did it and when, numbered WH/SP/00001. Its value is the quantity at the cost of the stock it came from (else the product cost), and the valuation engine follows. A tracked product needs its lot or serial number; nothing below what is there can be scrapped. Scrap expired scraps every expired lot held in a warehouse in one go. A scrap can be undone (the stock goes back where it came from), once, with a reason. The Report tab totals the scrap value by reason, product and month (undone scraps left out). The list exports to CSV.',
  $kb$["view_scrap", "scrap_stock", "scrap_expired_lots", "undo_scrap", "scrap_value_report", "export_scrap"]$kb$::jsonb,
  $kb$[{"label": "Scrap", "location": "Top-right of Inventory -> Scrap, a product's Stock tab (each location) and a lot's page (create_scrap)"}, {"label": "Scrap expired", "location": "Top of Inventory -> Scrap (create_scrap)"}, {"label": "Undo", "location": "Each scrap line (reverse_scrap)"}, {"label": "Report", "location": "Tab on Inventory -> Scrap (view_scrap)"}, {"label": "Export", "location": "Top of Inventory -> Scrap (export_scrap)"}]$kb$::jsonb,
  $kb$["view_scrap", "create_scrap", "reverse_scrap", "export_scrap"]$kb$::jsonb,
  $kb${"web": ["Go to Inventory -> Scrap (/inventory/scrap) and click Scrap: the product, the location it is taken from, its lot or serial if it is tracked, how many and why (a note is needed for Other).", "Or open a product's Stock tab and click Scrap on the location's line.", "Click Scrap expired and choose a warehouse to scrap every expired lot held there at once.", "Open the Report tab for the scrap value by reason, product and month. To undo a scrap, click Undo on its line and say why."], "mobile": ["In the app open Home -> Quick Actions -> Scrap to see recent scraps and their value by reason.", "To scrap, open Lots, tap the lot, then tap the location it is in and choose Scrap: how many and why."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
