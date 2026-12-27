-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): the Customer payments list. Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'invoicing', 'Customer payments list', '/invoicing/payments', 'CustomerPaymentsScreen', 'Launcher -> Accounting or Sales -> Customer Payments', 'both',
  'Accounting -> Customers -> Payments lists every payment received from customers with the invoice it pays: the amount received for the filters and this month, tabs Received, Not sent to MoR (with the E-invoicing module) and Cancelled, search by payment number, invoice number, customer, transaction or cheque number and RRN, and filters by payment method, customer and dates. Per payment: print the receipt, send it to MoR (once the invoice has an IRN; store credit is never sent) and cancel it with a reason. A payment is cancelled only while MoR has no receipt for it: MoR has no way to cancel a registered receipt, so that is corrected with a credit note and a refund. Register payment on the list chooses the customer, then the invoice still to be paid, then the usual payment dialog. Clicking a row opens its invoice.',
  $kb$["view_invoices", "register_invoice_payments", "cancel_invoice_payments", "send_einvoices"]$kb$::jsonb,
  $kb$[{"label": "Payments", "location": "Accounting menu, Customers"}, {"label": "Register payment", "location": "Top right of Customer payments"}, {"label": "Print / Send to MoR / Cancel", "location": "Right of each payment"}]$kb$::jsonb,
  $kb$["view_invoices"]$kb$::jsonb,
  $kb${"web": ["Open Accounting -> Customers -> Payments (/invoicing/payments).", "Search or filter by method, customer or dates; the total received follows the filters.", "Click Register payment, choose the customer and the invoice, then fill in the amount, date and method.", "Use the buttons on a row to print, send to MoR or cancel a payment."], "mobile": ["Open the launcher, then Accounting or Sales -> Customer Payments.", "Search, or switch between Received, Not sent to MoR and Cancelled.", "Tap a payment to open its invoice, print the receipt, send it to MoR or cancel it."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
