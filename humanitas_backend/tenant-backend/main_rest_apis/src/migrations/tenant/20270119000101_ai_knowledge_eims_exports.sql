-- AI knowledge base (AGENTS.md rule 20): MoR auditor export, full data export, exchange-rate check
-- and retention period (featureslist §39). Idempotent.
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'invoicing', 'Export for MoR auditors', '/settings/e-invoicing?tab=exports', NULL, NULL, 'web',
  'Settings -> E-invoicing -> Exports -> Export for MoR auditors downloads one ZIP for a period (at most ten years): the registered invoices, credit and debit notes, receipts, POS orders and withholding certificates, every exchange with MoR (what was sent and what came back, one JSON object per line), cancellation requests, the counter chains and source systems, and manifest.json with each file''s SHA-256, the taxpayer TIN and the retention period. Secrets are never included. Each export is written to the e-invoicing audit log. Registered documents and the exchange log are kept unchanged for the retention period in the settings (10 years by default, at least 5) and the database refuses to delete them. The mobile app has no exports; use the web.',
  $kb$["export_einvoice_audit"]$kb$::jsonb,
  $kb$[{"label": "Download audit export", "location": "Settings -> E-invoicing -> Exports, after choosing From and To"}]$kb$::jsonb,
  $kb$["export_einvoice_audit"]$kb$::jsonb,
  $kb${"web": ["Open Settings -> E-invoicing.", "Open the Exports tab.", "Choose From and To.", "Click Download audit export."], "mobile": ["Exports are on the web: open Settings -> E-invoicing -> Exports in a browser."]}$kb$::jsonb
), (
  'invoicing', 'Export all company data', '/settings/e-invoicing?tab=exports', NULL, NULL, 'web',
  'Settings -> E-invoicing -> Exports -> Export all company data downloads every table of the account as CSV (UTF-8) in one ZIP, with manifest.json listing each file''s rows and SHA-256, so the taxpayer can keep a copy or move to another system. Passwords, PIN and code hashes, tokens, encrypted keys and other secrets are left out; uploaded files are not included. Only someone who sees every company and branch can run it, and each export is written to the e-invoicing audit log.',
  $kb$["export_taxpayer_data"]$kb$::jsonb,
  $kb$[{"label": "Download all data", "location": "Settings -> E-invoicing -> Exports"}]$kb$::jsonb,
  $kb$["export_taxpayer_data"]$kb$::jsonb,
  $kb${"web": ["Open Settings -> E-invoicing.", "Open the Exports tab.", "Click Download all data."], "mobile": ["The data export is on the web: open Settings -> E-invoicing -> Exports in a browser."]}$kb$::jsonb
), (
  'invoicing', 'Exchange rate check before MoR', '/settings/e-invoicing?tab=connection', NULL, NULL, 'both',
  'A foreign-currency invoice or note is checked before it is sent to MoR: when Accounting -> Currencies has a rate for its currency to ETB in the week up to the document date, the document''s exchange rate may differ from it by at most the percentage in Settings -> E-invoicing -> Connection (2% by default). Further away, the document is held back with a message giving both rates, since MoR would refuse it (7030). With no recorded rate, nothing is checked here and MoR decides.',
  $kb$["manage_einvoicing", "send_einvoices"]$kb$::jsonb,
  $kb$[{"label": "Exchange rate may differ by at most (%)", "location": "Settings -> E-invoicing -> Connection"}]$kb$::jsonb,
  $kb$["manage_einvoicing"]$kb$::jsonb,
  $kb${"web": ["Record the day's rate in Accounting -> Currencies.", "Set the allowed difference in Settings -> E-invoicing -> Connection and click Save."], "mobile": ["A document held back shows the message with both rates on its screen; fix the rate on the web and send it again."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
