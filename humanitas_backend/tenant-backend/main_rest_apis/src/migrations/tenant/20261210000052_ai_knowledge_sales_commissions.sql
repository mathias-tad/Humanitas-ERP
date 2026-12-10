-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): Sales Commission & Representative
-- Performance (featureslist §4). Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'sales', 'Sales Commission & Representative Performance', '/sales/commissions', 'MyCommissionsScreen', 'Home -> Quick Actions -> My commissions', 'both',
  'Manage multi-tier sales commission plans (on invoiced revenue, on payments received in the period, or on gross margin, with product-category accelerators and quotas), split an order''s commission across up to 5 people adding up to 100%, compute a period from posted invoices, credit and debit notes and payments, close it to freeze its lines, then mark each payout paid; see the leaderboard and quota attainment. Salespeople see their own commissions and quota only.',
  $kb$["view_commissions", "view_all_commissions", "edit_commission_plans", "edit_commission_splits", "approve_commissions", "export_commissions"]$kb$::jsonb,
  $kb$[{"label": "Commissions tabs (Plans / Periods & Payouts / Leaderboard)", "location": "Top tab bar on /sales/commissions"}, {"label": "Commission split", "location": "Commission Split section on /sales/orders/:id"}, {"label": "Close period / Mark paid", "location": "Periods & Payouts tab on /sales/commissions"}, {"label": "My commissions / Leaderboard", "location": "Tabs on MyCommissionsScreen in mobile app"}]$kb$::jsonb,
  $kb$["view_commissions", "view_all_commissions", "edit_commission_plans", "edit_commission_splits", "approve_commissions", "export_commissions"]$kb$::jsonb,
  $kb${"web": ["Open Sales -> Commissions (/sales/commissions) to configure commission plans, tiers, category accelerators, and salesperson quotas.", "On any Sales Order (/sales/orders/:id), edit the Commission Split section (up to 5 reps totaling 100%) if you have edit_commission_splits.", "Under Periods & Payouts, compute an open period from posted invoices/payments/credit notes, click Close Period to freeze lines, and mark payouts as Paid with date and reference.", "Check Leaderboard to compare revenue, margin, quota attainment %, commission earned, and rank."], "mobile": ["Open Home -> Quick Actions -> My commissions.", "View your current period commission earned, base revenue, quota attainment %, and rank on the My Commissions tab.", "Switch to the Leaderboard tab to view period rankings (filtered to your own row unless you have view_all_commissions)."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
