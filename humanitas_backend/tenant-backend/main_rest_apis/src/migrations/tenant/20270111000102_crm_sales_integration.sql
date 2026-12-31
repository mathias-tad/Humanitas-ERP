-- CRM-Sales integration round 2: indexes for quotation tracking and customer purchase history,
-- and AI knowledge entries for the new bridge and report endpoints.

-- Fast lookup of all quotations linked to a CRM opportunity.
-- (sales_orders.crm_opportunity_id is indexed by 20270111000100.)

-- Customer purchase history queries: orders by customer + state.
CREATE INDEX IF NOT EXISTS idx_sales_orders_customer_state
    ON sales_orders (customer_id, state, order_date DESC);

-- AI knowledge entries for the new CRM-Sales bridge endpoints and CRM reports.
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform,
  page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'crm',
  'Quotation tracking on a CRM deal',
  '/crm/opportunities',
  'DealDetailScreen',
  'CRM tab > Deals > Deal detail > Quotations tab',
  'both',
  'Lists all sales quotations and orders linked to a CRM opportunity, showing their state (draft, sent, confirmed, locked, cancelled), total and dates. Used on the deal detail page to track quotation progress.',
  '["view_opportunity_quotations"]'::jsonb,
  '[]'::jsonb,
  '["view_crm_opportunities", "view_sales_orders"]'::jsonb,
  '{"web": ["Open a CRM opportunity from the pipeline or list view.", "Click the Quotations tab to see all linked sales quotations.", "Each row shows the quotation code, state, total and dates."], "mobile": ["Open a deal from the CRM tab.", "Swipe to the Quotations tab.", "Tap a quotation to view its details."]}'::jsonb
),
(
  'crm',
  'Sync deal value from quotation',
  '/crm/opportunities',
  'DealDetailScreen',
  'CRM tab > Deals > Deal detail',
  'both',
  'Updates the CRM opportunity expected revenue to match the linked sales quotation total. Called from the deal detail page when the quotation total changes.',
  '["sync_deal_value"]'::jsonb,
  '[{"label": "Sync value from quotation", "location": "Deal detail, next to the expected revenue field (edit_crm_opportunities + view_sales_orders)"}]'::jsonb,
  '["edit_crm_opportunities", "view_sales_orders"]'::jsonb,
  '{"web": ["Open a CRM opportunity that has a linked quotation.", "Click Sync value from quotation to update the expected revenue.", "The deal value is updated to match the quotation total."], "mobile": ["Open a deal with a linked quotation.", "Tap the sync button near expected revenue.", "The deal value updates to the quotation total."]}'::jsonb
),
(
  'crm',
  'Customer purchase history',
  '/crm/opportunities',
  'DealDetailScreen',
  'CRM tab > Deals > Deal detail > Purchases tab',
  'both',
  'Shows confirmed sales orders and posted invoices for a customer, with total revenue and last order date. Paged (page, limit query params). Used on customer detail and CRM opportunity pages.',
  '["view_purchase_history"]'::jsonb,
  '[]'::jsonb,
  '["view_crm_opportunities", "view_sales_orders"]'::jsonb,
  '{"web": ["Open a CRM opportunity or customer record.", "Click the Purchases tab to see confirmed orders and invoices.", "Shows order count, total revenue and last order date."], "mobile": ["Open a deal from the CRM tab.", "Swipe to the Purchases tab.", "View order history with totals and dates."]}'::jsonb
),
(
  'crm',
  'Customer analysis report',
  '/crm/reports',
  'CrmDashboardScreen',
  'CRM tab > Dashboard > Reports',
  'both',
  'Analyses customers by segment, region and revenue. Shows top customers ranked by order revenue, segment breakdown and regional distribution. Date range filtering.',
  '["view_customer_analysis", "export_report"]'::jsonb,
  '[]'::jsonb,
  '["view_crm_reports"]'::jsonb,
  '{"web": ["Open CRM from the module dock.", "Go to Reports > Customers tab.", "View segment breakdown, regional distribution and top customers.", "Use date filters to narrow the analysis period."], "mobile": ["Open the CRM tab.", "Scroll to the reports section on the dashboard.", "Customer analysis is shown in the dashboard widgets."]}'::jsonb
),
(
  'crm',
  'Sales team performance dashboard',
  '/crm',
  'CrmDashboardScreen',
  'CRM tab > Dashboard',
  'both',
  'Shows each CRM team deals won, revenue, pipeline value, open deals and activities completed. Date range filtering.',
  '["view_team_performance", "export_report"]'::jsonb,
  '[]'::jsonb,
  '["view_crm_reports"]'::jsonb,
  '{"web": ["Open CRM from the module dock.", "The team performance section is on the CRM dashboard.", "Each team shows won deals, revenue, pipeline value and activity counts.", "Use date filters to narrow the period."], "mobile": ["Open the CRM tab.", "Scroll to Team Performance on the dashboard.", "Each team shows won, revenue, pipeline and activities."]}'::jsonb
),
(
  'crm',
  'Customer activity dashboard',
  '/crm',
  'CrmDashboardScreen',
  'CRM tab > Dashboard',
  'both',
  'Shows activity breakdown by type (calls, meetings, tasks), monthly trend, overdue count and top reps by completed activities. Date range filtering.',
  '["view_customer_activity", "export_report"]'::jsonb,
  '[]'::jsonb,
  '["view_crm_reports"]'::jsonb,
  '{"web": ["Open CRM from the module dock.", "The customer activity section is on the CRM dashboard.", "View activity breakdown by type, monthly trends and top reps.", "Use date filters to narrow the period."], "mobile": ["Open the CRM tab.", "Scroll to Customer Activity on the dashboard.", "View activity counts by type and top reps."]}'::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
