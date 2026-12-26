-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): E-invoicing (MoR EIMS) as its own module, sending
-- invoices posted before e-invoicing was on, and MoR's QR image. Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'invoicing', 'E-invoicing module and sending earlier invoices', '/settings/e-invoicing', 'InvoiceDetailScreen', 'Invoicing -> Invoices -> open an invoice', 'both',
  'E-invoicing (MoR EIMS) is its own module on top of Invoicing. Without it Sales, POS and Accounting work normally and nothing is sent to MoR: the E-invoicing menus, the Waiting for MoR tab, bulk sending and Send to MoR on withholding certificates are hidden, and prints show only the internal reference. The platform administrator adds the module to the subscription; a company that had set e-invoicing up before keeps it. With the module, e-invoicing is on for a company once onboarding is locked and the E-invoicing switch is on (Settings -> E-invoicing); then every posted invoice, credit note, debit note and receipt can be sent to MoR. An invoice posted while e-invoicing was off shows "Not sent to MoR" with a link to the settings, and once e-invoicing is on it shows Send to MoR like any other. After registration the invoice shows the IRN and MoR''s own QR image exactly as MoR issued it, on screen, on the print, on the customer''s link and on the POS receipt.',
  $kb$["view_einvoicing", "manage_einvoicing", "send_einvoices", "view_invoices"]$kb$::jsonb,
  $kb$[{"label": "Lock onboarding", "location": "Seller tab of Settings -> E-invoicing"}, {"label": "E-invoicing switch", "location": "Top right of Settings -> E-invoicing, after onboarding is locked"}, {"label": "Send to MoR", "location": "Header of a posted invoice, credit or debit note"}, {"label": "Open E-invoicing settings", "location": "Note on an invoice that was not sent to MoR"}]$kb$::jsonb,
  $kb$["view_einvoicing", "manage_einvoicing", "send_einvoices"]$kb$::jsonb,
  $kb${"web": ["Ask the platform administrator to add the E-invoicing (MoR EIMS) module if Settings -> E-invoicing is missing.", "Go to Settings -> E-invoicing, enter the seller identity and MoR credentials, upload the private key and the INSA certificate, and click Test connection.", "On the Seller tab click Lock onboarding (the line under the button lists anything missing).", "Switch E-invoicing on at the top right of the page.", "Open a posted invoice and click Send to MoR; an invoice posted before e-invoicing was on is sent the same way.", "After MoR registers it, the invoice shows the IRN and MoR's QR image; print it or send it to the customer."], "mobile": ["Open Invoicing -> Invoices and tap a posted invoice.", "Tap Send to MoR (shown once e-invoicing is on, also for invoices posted before).", "After registration the e-invoice card shows the IRN and MoR's QR image."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
