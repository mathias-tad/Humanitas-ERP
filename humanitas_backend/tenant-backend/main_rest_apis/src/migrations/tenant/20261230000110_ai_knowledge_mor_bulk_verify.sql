-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): bulk cancellation at MoR, Verify with MoR and sending
-- waiting documents from the app. Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'einvoicing', 'Cancel several documents at MoR', '/invoicing/invoices', NULL, NULL, 'web',
  'On the invoices list, tick registered documents without payments or credit notes and click Cancel at MoR: choose MoR''s reason (1 duplicate, 2 data entry mistake, 3 order cancelled, 4 other with a remark) and confirm. One request per company goes to MoR (/v1/bulkCancel); each document is cancelled here only when MoR confirms it, and the list says which were cancelled and which not with MoR''s reason (for example the cancellation period passed). A document MoR already had cancelled is cancelled here too. Documents with payments cannot be cancelled at MoR: issue a credit note. The same tick boxes also send documents waiting for MoR.',
  $kb$["cancel_einvoices", "send_einvoices"]$kb$::jsonb,
  $kb$[{"label": "Cancel at MoR (n)", "location": "Top of the invoices list when registered documents are ticked"}]$kb$::jsonb,
  $kb$["cancel_einvoices"]$kb$::jsonb,
  $kb${"web": ["Open Invoices (To pay or All).", "Tick the registered documents to cancel.", "Click Cancel at MoR, choose the reason (and a remark for 4) and confirm.", "Read the result: cancelled documents show Cancelled; others keep their state with MoR's reason."]}$kb$::jsonb
),
(
  'einvoicing', 'Verify a document with MoR', '/invoicing/invoices/:id', 'InvoiceDetailScreen', 'Invoices -> open a registered invoice -> E-invoice card', 'both',
  'On a registered invoice, credit or debit note, Verify with MoR (in the E-invoice section) asks MoR what it holds for the IRN (/v1/verify) and compares it with the document: MoR''s document number and date, transaction type, buyer TIN, total and VAT, and a table of every difference. Not registered at MoR shows MoR''s answer. The check is noted on the invoice''s history and in the e-invoicing log.',
  $kb$["verify_einvoices"]$kb$::jsonb,
  $kb$[{"label": "Verify with MoR", "location": "E-invoice section of a registered document"}]$kb$::jsonb,
  $kb$["verify_einvoices"]$kb$::jsonb,
  $kb${"web": ["Open a registered invoice.", "In the E-invoice section click Verify with MoR.", "Read what MoR holds and any differences."], "mobile": ["Open Invoices and tap a registered invoice.", "On the E-invoice card tap Verify with MoR.", "Read MoR's answer and any differences."]}$kb$::jsonb
),
(
  'einvoicing', 'Send waiting documents to MoR from the app', '/invoicing/invoices', 'InvoicesScreen', 'Invoices -> Send all', 'mobile',
  'When documents are posted but not sent to MoR (or MoR refused them), the app''s Invoices list shows how many with Send all. It sends them in posting order and stops at the first MoR refuses, naming it and MoR''s reason; fix that document and send again.',
  $kb$["send_einvoices"]$kb$::jsonb,
  $kb$[{"label": "Send all", "location": "Banner at the top of Invoices"}]$kb$::jsonb,
  $kb$["send_einvoices"]$kb$::jsonb,
  $kb${"mobile": ["Open Invoices.", "Tap Send all on the banner.", "If it stops, open the named document, fix it and send again."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
