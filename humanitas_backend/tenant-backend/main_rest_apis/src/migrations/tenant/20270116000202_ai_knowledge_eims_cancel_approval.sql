-- AI knowledge base (AGENTS.md rule 20): cancellations at MoR with a second person's approval (featureslist §39). Idempotent.
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'invoicing', 'Cancellation at MoR with approval', '/settings/e-invoicing', 'EinvoiceCancelRequestsScreen', 'Invoicing -> E-invoice cancellations', 'both',
  'A company can require a second person to approve every cancellation at MoR (Settings -> E-invoicing -> Connection -> Cancellations at MoR need approval). Cancelling one document, or several from the invoice list, then creates a cancellation request (CXR/…) instead of cancelling: the documents stay registered and nothing goes to MoR. Someone else with "approve_einvoice_cancellations" approves it in the Cancellations tab (or on the mobile app), and the documents are cancelled at MoR in one call; MoR''s answer per document is kept on the request. They can also reject it; the person who asked can withdraw it. Approvers get a notification. Without the setting, "cancel_einvoices" cancels at once.',
  $kb$["cancel_einvoices", "approve_einvoice_cancellations"]$kb$::jsonb,
  $kb$[{"label": "Cancellations at MoR need approval", "location": "Settings -> E-invoicing -> Connection"}, {"label": "Cancellations", "location": "Tab on Settings -> E-invoicing"}, {"label": "Approve / Reject / Withdraw", "location": "Each pending request in the Cancellations tab"}]$kb$::jsonb,
  $kb$["approve_einvoice_cancellations"]$kb$::jsonb,
  $kb${"web": ["Open Settings -> E-invoicing -> Cancellations.", "Open a pending request and check its documents and the MoR reason.", "Click Approve to cancel them at MoR, or Reject with a note."], "mobile": ["Open Invoicing -> E-invoice cancellations.", "Tap a pending request.", "Tap Approve or Reject."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
