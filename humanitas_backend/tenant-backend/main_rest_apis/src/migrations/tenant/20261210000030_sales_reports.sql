-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20) & role permissions backfill for
-- Sales Intelligence & Executive Reports (featureslist §4). Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'sales', 'Sales Intelligence & Executive Reports', '/sales/reports', 'SalesReportsScreen', 'Home -> Quick Actions -> Sales reports', 'both',
  'Executive Sales analytics across four tabs: Revenue Trends (current vs previous period with growth %), Quotation-to-Order Funnel (created, sent, confirmed, invoiced, paid with drop-off % and median days), Aged Receivables (posted unpaid customer invoices grouped into Current, 1-30, 31-60, 61-90, and 90+ days overdue), and Top Performers (top customers, top products with margin when cost is known, and revenue by customer region/city), with period, granularity, and branch filters plus CSV export.',
  $kb$["view_sales_reports", "export_sales_reports", "filter_by_branch", "switch_report_tab"]$kb$::jsonb,
  $kb$[{"label": "Trends / Funnel / Aged Receivables / Top & Regions tabs", "location": "Tab bar at the top of /sales/reports (web) and AppBar TabBar on SalesReportsScreen (mobile)"}, {"label": "Export CSV", "location": "Top-right toolbar button on /sales/reports"}, {"label": "Branch & Period filters", "location": "Filter bar below header on /sales/reports"}]$kb$::jsonb,
  $kb$["view_sales_reports", "export_sales_reports"]$kb$::jsonb,
  $kb${"web": ["Open Sales -> Sales Reports (/sales/reports).", "Select From/To dates, optional Branch filter, and tab (Trends, Funnel, Aged Receivables, or Top & Regions).", "Click Export CSV in the top-right toolbar to download the active report as CSV."], "mobile": ["Open Home -> Quick Actions -> Sales reports.", "Swipe or tap between the Trends, Funnel, Aging, and Top tabs.", "Pull down to refresh or tap the filter bar to adjust date range or granularity."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
