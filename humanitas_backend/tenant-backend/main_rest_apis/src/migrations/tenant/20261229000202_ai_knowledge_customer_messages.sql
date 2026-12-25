-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): SMS settings, customer messages and public document
-- links, and POS SMS receipts. Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'settings', 'SMS Gateway', '/settings/sms', NULL, NULL, 'web',
  'Sets up SMS for the whole system: one gateway (AfroMessage, GeezSMS, Twilio or another HTTPS gateway) used by every module that texts people, such as customer messages from Invoicing and POS. The API token is stored encrypted and never shown again. A daily limit protects the SMS balance. Send test SMS checks the setup before switching it on. Every message sent, refused or skipped is listed with the reason.',
  $kb$["view_general_settings", "edit_general_settings"]$kb$::jsonb,
  $kb$[{"label": "Save", "location": "Bottom of the SMS settings card"}, {"label": "Send test SMS", "location": "Test card on the SMS settings page"}, {"label": "Messages sent", "location": "Table below the settings"}]$kb$::jsonb,
  $kb$["view_general_settings", "edit_general_settings"]$kb$::jsonb,
  $kb${"web": ["Go to Settings -> SMS (/settings/sms).", "Choose the provider (AfroMessage, GeezSMS, Twilio or Other HTTP gateway).", "Enter the API token from the provider's dashboard and the sender name (AfroMessage), short code id (GeezSMS) or From number (Twilio).", "Click Save, then type your own mobile number and click Send test SMS.", "When the test arrives, switch SMS on and click Save.", "The table below lists every SMS with its status; a failed one shows the provider's reason."]}$kb$::jsonb
),
(
  'invoicing', 'Customer Messages and Public Links', '/settings/customer-messages', 'InvoiceDetailScreen', 'Invoicing -> Invoices -> open an invoice -> Share', 'both',
  'Tells customers about their documents by email and SMS, each with a private link that opens the printed invoice, credit or debit note or receipt (with the MoR IRN and QR) without signing in. A customer with both an email address and a mobile number gets both. Per event (invoice, credit note, debit note, payment receipt, cancellation, payment reminder, POS sale) email and SMS can be switched on or off and the SMS wording edited with placeholders {company} {customer} {document} {number} {amount} {currency} {due} {date} {origin} {irn} {link}. With Send automatically on, each event is sent once per channel: documents once MoR registered them, receipts once registered, cancellations only for documents the customer received. Links can be withdrawn and expire after the set number of days; views are counted. At POS, typing the customer''s phone when paying texts one SMS with the invoice and receipt once MoR registered both (the invoice alone after 5 minutes if the receipt is held up, then the receipt). Sharing or sending needs the Send Invoices and Receipts to Customers permission.',
  $kb$["view_invoicing_settings", "edit_invoicing_settings", "view_invoices", "send_invoices_to_customers"]$kb$::jsonb,
  $kb$[{"label": "Send to customer", "location": "Header of a posted invoice, credit or debit note"}, {"label": "Copy link", "location": "Share panel of the document"}, {"label": "Withdraw", "location": "Next to each link in the Share panel"}, {"label": "Send receipt", "location": "Payments table of the invoice"}, {"label": "Customer phone (optional)", "location": "POS payment screen"}]$kb$::jsonb,
  $kb$["view_invoicing_settings", "edit_invoicing_settings", "view_invoices", "send_invoices_to_customers"]$kb$::jsonb,
  $kb${"web": ["Set up SMS in Settings -> SMS and email in Settings -> Email.", "Go to Settings -> Customer messages (/settings/customer-messages) and choose, per event, email and/or SMS; edit the SMS text if needed.", "Switch on Send automatically to send them on their own, or leave it off and send from each document.", "On a posted invoice, click Send to customer, check the email and phone, and click Send.", "Click Copy link to share the document's page yourself; click Withdraw to stop a link working.", "On the POS payment screen, type the customer's phone to text them the invoice and receipt."], "mobile": ["Open Invoicing -> Invoices and tap a posted invoice.", "Tap Share to see the link, copy it or send it.", "Tap Send to customer, choose email and/or SMS, and tap Send.", "Tap a payment to send its receipt."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
