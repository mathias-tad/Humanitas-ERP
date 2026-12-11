-- ==============================================================================
-- AI Knowledge Base entries for Subscriptions & MRR (rule 20). Idempotent.
-- ==============================================================================

-- Subscriptions list
INSERT INTO ai_knowledge_entries (module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions)
VALUES (
  'sales', 'Subscriptions', '/sales/subscriptions', 'SubscriptionsScreen', 'Home -> Sales -> Subscriptions', 'both',
  'List and manage recurring subscription contracts with customers. Filter by state (draft, active, paused, to renew, closed), search by name or customer, and export to CSV.',
  $kb$["View subscriptions list", "Create new subscription", "Filter by state", "Search by name or customer", "Export to CSV", "Open subscription detail"]$kb$::jsonb,
  $kb$["New button top-right", "Export CSV button in toolbar", "Filter tabs at top", "Search input in toolbar"]$kb$::jsonb,
  $kb$["view_subscriptions", "export_subscriptions"]$kb$::jsonb,
  $kb${"web": ["Navigate to Sales → Subscriptions", "Use the tabs to filter by state (All, Active, Paused, To Renew, Closed)", "Click New to create a subscription", "Click a row to open the detail", "Use Export CSV to download the list"], "mobile": ["Open Sales from the bottom nav or app launcher", "Tap Subscriptions", "Use the state filter chips", "Tap + to create", "Tap a row for detail"]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name,
  mobile_nav_path = EXCLUDED.mobile_nav_path, platform = EXCLUDED.platform,
  page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = now();

-- Subscription detail / form
INSERT INTO ai_knowledge_entries (module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions)
VALUES (
  'sales', 'Subscription Detail', '/sales/subscriptions/:id', 'SubscriptionDetailScreen', 'Home -> Sales -> Subscriptions -> Detail', 'both',
  'View and manage a single subscription: edit lines and dates, generate invoices, pause/resume, renew, close, and view the activity timeline.',
  $kb$["Edit subscription", "Generate invoice now", "Pause subscription", "Resume subscription", "Close subscription", "Renew subscription", "View timeline", "View generated invoices"]$kb$::jsonb,
  $kb$["Generate Invoice button in header", "Pause/Resume button in header", "Close button in header actions menu", "Renew button appears when state is to_renew", "Timeline tab at bottom"]$kb$::jsonb,
  $kb$["view_subscriptions", "edit_subscriptions", "invoice_subscriptions", "close_subscriptions"]$kb$::jsonb,
  $kb${"web": ["Open a subscription from the list", "Edit customer, plan, dates and product lines", "Click Generate Invoice to bill now", "Use Pause to suspend billing", "Click Close and choose a reason to end the subscription"], "mobile": ["Tap a subscription in the list", "View details and lines", "Tap Generate Invoice in the action bar", "Use the menu for Pause/Resume/Close"]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name,
  mobile_nav_path = EXCLUDED.mobile_nav_path, platform = EXCLUDED.platform,
  page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = now();

-- Subscription plans (settings)
INSERT INTO ai_knowledge_entries (module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions)
VALUES (
  'sales', 'Subscription Plans', '/sales/settings', 'SalesSettingsScreen', 'Home -> Sales -> Settings -> Subscription Plans', 'both',
  'Manage subscription plan templates: set recurrence (weekly, monthly, quarterly, semi-annual, annual), billing mode (advance/arrears), minimum term, auto-renewal, and invoice mode.',
  $kb$["Create plan", "Edit plan", "Deactivate plan"]$kb$::jsonb,
  $kb$["Add Plan button in the Subscription Plans section of Sales Settings", "Edit/Deactivate inline on each plan row"]$kb$::jsonb,
  $kb$["view_sales_settings", "edit_sales_settings"]$kb$::jsonb,
  $kb${"web": ["Go to Sales → Settings", "Scroll to Subscription Plans", "Click Add Plan", "Set the recurrence, billing mode, minimum term and renewal days", "Save"], "mobile": ["Open Sales Settings", "Scroll to Subscription Plans", "Tap Add", "Configure and save"]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name,
  mobile_nav_path = EXCLUDED.mobile_nav_path, platform = EXCLUDED.platform,
  page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = now();

-- MRR Dashboard
INSERT INTO ai_knowledge_entries (module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions)
VALUES (
  'sales', 'MRR Dashboard', '/sales/subscriptions?tab=mrr', 'SubscriptionsMrrScreen', 'Home -> Sales -> Subscriptions -> MRR tab', 'both',
  'Monthly Recurring Revenue dashboard showing MRR, ARR, new MRR, expansion, contraction and churn over time, with a breakdown by subscription.',
  $kb$["View MRR chart", "View ARR", "Filter by date range", "View movement breakdown"]$kb$::jsonb,
  $kb$["MRR tab on the Subscriptions page"]$kb$::jsonb,
  $kb$["view_subscriptions", "view_sales_reports"]$kb$::jsonb,
  $kb${"web": ["Navigate to Sales → Subscriptions", "Click the MRR tab", "View the MRR/ARR chart and movement breakdown", "Filter by date range if needed"], "mobile": ["Open Subscriptions", "Tap the MRR tab", "View the summary card with MRR, ARR and movements"]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name,
  mobile_nav_path = EXCLUDED.mobile_nav_path, platform = EXCLUDED.platform,
  page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = now();
