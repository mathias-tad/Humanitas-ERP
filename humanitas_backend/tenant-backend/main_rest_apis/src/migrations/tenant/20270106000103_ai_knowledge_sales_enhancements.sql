-- ==============================================================================
-- AI knowledge base entries for Sales module enhancements (featureslist S4):
-- Down Payments, Smart Buttons, Customer Portal, Carriers, Tax Rules,
-- Phone Orders, and new report tabs. Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'sales', 'Sales Down Payments', '/sales/orders/:id', 'SalesOrderDetailScreen', 'Home -> Sales -> Order detail', 'both',
  'Create fixed-amount or percentage down-payment invoices on confirmed sales orders. Down payments are tracked and deducted automatically when creating the final invoice.',
  '["create_down_payments", "view_invoices"]'::jsonb,
  '[{"label": "Down payment button", "location": "Action bar on confirmed order detail page"}, {"label": "Deduct down payments checkbox", "location": "Create Invoice dialog on order detail"}]'::jsonb,
  '["create_down_payments"]'::jsonb,
  '{"web": ["Open a confirmed Sales Order.", "Click the Down payment button in the action bar.", "Choose Fixed amount or Percentage, enter the value, then click Create.", "When creating the final invoice, check Deduct down payments to subtract already-invoiced down payments."], "mobile": ["Open a confirmed Sales Order from the orders list.", "Tap the Down payment action in the bottom sheet.", "Select type and amount, then confirm."]}'::jsonb
),
(
  'sales', 'Sales Order Smart Buttons', '/sales/orders/:id', 'SalesOrderDetailScreen', 'Home -> Sales -> Order detail', 'both',
  'Quick-access badge buttons on confirmed sales orders showing counts of related records: Deliveries, Invoices, Credit Notes, Payments, and Down Payments.',
  '["view_sales_orders", "view_invoices"]'::jsonb,
  '[{"label": "Smart button badges", "location": "Below the action bar on confirmed order detail pages"}]'::jsonb,
  '["view_sales_orders"]'::jsonb,
  '{"web": ["Open a confirmed Sales Order.", "The smart buttons bar appears below the action buttons.", "Click any badge to navigate to the filtered list."], "mobile": ["Open a confirmed Sales Order.", "Smart button chips appear below the header.", "Tap any chip to see the related records."]}'::jsonb
),
(
  'sales', 'Customer Portal', '/sales/orders/:id', 'SalesOrderDetailScreen', 'Home -> Sales -> Order detail', 'both',
  'Generate secure tokenized links for customers to view, accept with digital signature, and pay quotations online.',
  '["view_customer_portal", "generate_sales_portal_link", "send_portal_link"]'::jsonb,
  '[{"label": "Portal Link button", "location": "Action bar on quotation detail page"}, {"label": "Send Portal Link", "location": "Action bar on quotation detail page"}]'::jsonb,
  '["generate_sales_portal_link", "send_portal_link"]'::jsonb,
  '{"web": ["Open a quotation.", "Click Portal Link to generate a tokenized customer link.", "Copy or Send Portal Link to email it to the customer."], "mobile": ["Open a quotation.", "Tap the Share / Portal action.", "Customer receives the link and can accept and pay."]}'::jsonb
),
(
  'sales', 'Sales Carriers', '/sales/carriers', 'SalesCarriersScreen', 'Home -> Sales -> Carriers', 'both',
  'Configure shipping carriers for sales deliveries. Supports local courier and manual types with tracking URL templates.',
  '["view_sales_carriers", "create_sales_carriers", "edit_sales_carriers", "delete_sales_carriers", "assign_sales_carrier"]'::jsonb,
  '[{"label": "New Carrier button", "location": "Top-right of /sales/carriers"}, {"label": "Edit/Delete", "location": "Each carrier row"}, {"label": "Assign Carrier", "location": "Delivery detail action bar"}]'::jsonb,
  '["view_sales_carriers", "create_sales_carriers", "edit_sales_carriers", "delete_sales_carriers", "assign_sales_carrier"]'::jsonb,
  '{"web": ["Go to Sales -> Carriers.", "Click New Carrier.", "Fill in name, code, type, tracking URL template.", "Save."], "mobile": ["Open Sales -> Carriers.", "Tap + to add.", "Fill in details and save."]}'::jsonb
),
(
  'sales', 'Sales Tax Rules', '/sales/tax-rules', 'SalesTaxRulesScreen', 'Home -> Sales -> Tax Rules', 'both',
  'Configure regional tax rules for non-Ethiopian markets: GST, state/provincial taxes, and compound tax groups.',
  '["view_tax_rules", "create_tax_rules", "edit_tax_rules", "delete_tax_rules"]'::jsonb,
  '[{"label": "New Tax Rule", "location": "Top-right of /sales/tax-rules"}, {"label": "Edit/Archive", "location": "Each tax rule row"}]'::jsonb,
  '["view_tax_rules", "create_tax_rules", "edit_tax_rules", "delete_tax_rules"]'::jsonb,
  '{"web": ["Go to Sales -> Tax Rules.", "Click New Tax Rule.", "Enter name, type, and add components with rates.", "Save."], "mobile": ["Open Sales -> Tax Rules.", "Tap + to create.", "Configure components and save."]}'::jsonb
),
(
  'sales', 'Sales Phone Orders', '/sales/phone-orders', 'SalesPhoneOrdersScreen', 'Home -> Sales -> Phone Orders', 'both',
  'Capture phone-based sales orders from VoIP calls. AI can draft quotations from call notes. Confirmed orders link to sales orders.',
  '["view_phone_orders", "create_phone_orders", "edit_phone_orders"]'::jsonb,
  '[{"label": "Link to SO", "location": "Confirmed phone order row"}, {"label": "AI Draft", "location": "Draft phone order row"}, {"label": "State filter", "location": "Filter bar"}]'::jsonb,
  '["view_phone_orders", "create_phone_orders", "edit_phone_orders"]'::jsonb,
  '{"web": ["Go to Sales -> Phone Orders.", "Filter by state.", "Click AI Draft for AI-generated quotation.", "Click Link to SO to connect to a sales order."], "mobile": ["Open Sales -> Phone Orders.", "Filter by state.", "Tap to view or link to SO."]}'::jsonb
),
(
  'sales', 'Quote Conversion Report', '/sales/reports', 'SalesReportsScreen', 'Home -> Sales -> Reports -> Quote Conversion', 'both',
  'Quote-to-order conversion rate with KPIs and salesperson breakdown.',
  '["view_sales_reports", "export_sales_reports"]'::jsonb,
  '[{"label": "Quote Conversion tab", "location": "Tab bar on /sales/reports"}]'::jsonb,
  '["view_sales_reports"]'::jsonb,
  '{"web": ["Open Sales -> Reports.", "Click Quote Conversion tab.", "View KPIs and salesperson table."], "mobile": ["Open Sales -> Reports.", "Swipe to Quote Conversion.", "View KPIs and breakdown."]}'::jsonb
),
(
  'sales', 'Order-to-Delivery Time Report', '/sales/reports', 'SalesReportsScreen', 'Home -> Sales -> Reports -> Order to Delivery', 'both',
  'Measures confirmation-to-delivery time with average, median, min, max, and monthly trends.',
  '["view_sales_reports", "export_sales_reports"]'::jsonb,
  '[{"label": "Order to Delivery tab", "location": "Tab bar on /sales/reports"}]'::jsonb,
  '["view_sales_reports"]'::jsonb,
  '{"web": ["Open Sales -> Reports.", "Click Order to Delivery tab.", "View delivery time KPIs and trend."], "mobile": ["Open Sales -> Reports.", "Swipe to Order to Delivery.", "View KPIs and trend."]}'::jsonb
),
(
  'sales', 'Order-to-Cash Time Report', '/sales/reports', 'SalesReportsScreen', 'Home -> Sales -> Reports -> Order to Cash', 'both',
  'Measures full order-to-cash cycle from confirmation to payment receipt.',
  '["view_sales_reports", "export_sales_reports"]'::jsonb,
  '[{"label": "Order to Cash tab", "location": "Tab bar on /sales/reports"}]'::jsonb,
  '["view_sales_reports"]'::jsonb,
  '{"web": ["Open Sales -> Reports.", "Click Order to Cash tab.", "View cash cycle KPIs and trend."], "mobile": ["Open Sales -> Reports.", "Swipe to Order to Cash.", "View KPIs and trend."]}'::jsonb
),
(
  'sales', 'Sales Exchange Rates', '/sales/exchange-rates', 'SalesExchangeRatesScreen', 'Home -> Sales -> Exchange Rates', 'both',
  'Manage currency exchange rates for multi-currency sales invoicing. Set from/to pairs with effective dates.',
  '["view_exchange_rates", "create_exchange_rates"]'::jsonb,
  '[{"label": "New Rate button", "location": "Top-right of /sales/exchange-rates"}]'::jsonb,
  '["view_exchange_rates", "create_exchange_rates"]'::jsonb,
  '{"web": ["Go to Sales -> Exchange Rates.", "Click New Rate.", "Enter from/to currencies, rate, and effective date.", "Save."], "mobile": ["Open Sales -> Exchange Rates.", "Tap + to add.", "Enter currencies and rate, then save."]}'::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
