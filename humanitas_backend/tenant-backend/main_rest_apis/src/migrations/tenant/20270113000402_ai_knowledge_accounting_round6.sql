-- AI knowledge base (AGENTS.md rule 20): Accounting round 6 — early-payment discounts on customer
-- invoices. Web and mobile. Idempotent.
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'accounting', 'Early-payment discounts', '/invoicing/invoices', 'InvoiceDetailScreen', 'Home -> Invoicing -> Invoices -> an invoice -> Register payment', 'both',
  'A payment term can give a discount for paying early (Accounting -> Payment terms: due days, discount % and discount days, for example 2% within 10 days, net 30). An invoice with those payment days offers the discount on Register payment until invoice date + discount days: tick the discount and the amount becomes what is left to pay. The payment must settle all the rest; the invoice is then paid, the MoR receipt shows nothing left, and the accounting bridge books Dr Cash discount granted (6150) / Cr Receivable. The invoice and its VAT stay as they are. Cancelling the payment puts the whole amount back. Vendor bills have no early-payment discount yet.',
  $kb$["register_invoice_payments", "manage_payment_terms"]$kb$::jsonb,
  $kb$[{"label": "Early-payment discount", "location": "Register payment dialog on an invoice"}, {"label": "Payment terms", "location": "Accounting -> Configuration -> Payment terms"}]$kb$::jsonb,
  $kb$["register_invoice_payments"]$kb$::jsonb,
  $kb${"web": ["Set the discount on a payment term in Accounting -> Payment terms.", "Open a posted invoice with those payment days.", "Click Register payment.", "Tick Early-payment discount; the amount becomes what is left.", "Click Register."], "mobile": ["Open Home -> Invoicing -> Invoices and the invoice.", "Tap Register payment.", "Tick Early-payment discount; the amount becomes what is left.", "Tap Confirm payment."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions;
