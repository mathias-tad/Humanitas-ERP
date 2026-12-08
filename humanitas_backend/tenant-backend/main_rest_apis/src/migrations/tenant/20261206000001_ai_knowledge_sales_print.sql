-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): printable quotations and sales orders
-- (featureslist §4 and §41). Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'sales', 'Printable quotations and sales orders', '/sales/orders/:id/print', 'SalesOrderDetailScreen', 'Home -> Quick Actions -> Sales orders -> Open order -> Print / Share PDF', 'both',
  'Opens an A4 printable quotation (ዋጋ ማቅረቢያ / Quotation) or sales order (የሽያጭ ትዕዛዝ / Sales Order) in the MoR layout with seller and customer details, both Gregorian and Ethiopian dates, product lines, sections and notes, per-tax-code totals, amount in words, payment terms, signature lines, and a "This is not a tax invoice." footer (no IRN or QR). Cancelled orders show a CANCELLED mark.',
  $kb$["print_quotation", "print_sales_order", "share_sales_order_pdf"]$kb$::jsonb,
  $kb$[{"label": "Print", "location": "Top action bar of a saved quotation or sales order on the web (/sales/orders/:id)"}, {"label": "Print or save as PDF", "location": "Top toolbar of the print preview page (/sales/orders/:id/print)"}, {"label": "Print / Share PDF", "location": "Top-right AppBar printer icon on SalesOrderDetailScreen in the mobile app"}]$kb$::jsonb,
  $kb$["view_sales_orders"]$kb$::jsonb,
  $kb${"web": ["Open a saved quotation or sales order under Sales -> Quotations or Sales -> Orders.", "Click Print in the header toolbar to open the A4 print preview in a new tab and launch the browser print dialog.", "Use Print or save as PDF in the preview toolbar if you want to print again or export a PDF."], "mobile": ["Open a quotation or sales order from Home -> Quick Actions -> Sales orders.", "Tap the Print / Share PDF icon in the top-right AppBar.", "Print or share the generated A4 PDF from the system print/share sheet."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
