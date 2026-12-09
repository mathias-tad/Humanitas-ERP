-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): printable delivery slips, picking
-- lists and packing slips (featureslist §2 and §41). Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'inventory', 'Printable delivery slips, picking lists and packing slips', '/inventory/transfers/:id/print', 'OperationDetailScreen', 'Home -> Quick Actions -> To do -> Open operation -> Print / Share PDF', 'both',
  'Opens an A4 printable Delivery Slip (የዕቃ ማስረከቢያ / Delivery Slip), Picking List (የዕቃ ማውጫ ዝርዝር / Picking List, sorted by source location with a Picked checkbox column), or Packing Slip (የማሸጊያ ዝርዝር / Packing Slip, one page per package) with Gregorian and Ethiopian dates, CANCELLED/DRAFT banners when applicable, backorder notice on short deliveries, signature lines, and a "This is not a tax invoice." footer.',
  $kb$["print_delivery_slip", "print_picking_list", "print_packing_slip"]$kb$::jsonb,
  $kb$[{"label": "Print", "location": "Row menu and Transfer form footer on /inventory/transfers"}, {"label": "Print or save as PDF", "location": "Top toolbar of /inventory/transfers/:id/print"}, {"label": "Print / Share PDF", "location": "Top-right AppBar printer menu on OperationDetailScreen in the mobile app"}]$kb$::jsonb,
  $kb$["view_transfers"]$kb$::jsonb,
  $kb${"web": ["Open Inventory -> Transfers.", "Click the Print icon on a transfer row or open the transfer and click Print in the footer.", "Choose Delivery slip (for outgoing transfers), Picking list, or Packing slip (when packaged) to open the A4 print preview and print or save as PDF."], "mobile": ["Open Home -> Quick Actions -> To do and tap an operation.", "Tap the Print / Share PDF icon in the top-right AppBar.", "Choose Delivery slip, Picking list, or Packing slip to print or share the generated A4 PDF."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
