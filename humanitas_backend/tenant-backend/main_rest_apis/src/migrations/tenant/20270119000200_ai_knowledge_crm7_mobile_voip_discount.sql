-- AI knowledge base (AGENTS.md rule 20): CRM round 7 — mobile VoIP calling, discount on quotation lines. Idempotent.
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'crm', 'Mobile Click-to-Call (VoIP Slot)', '/crm/customers/:id', 'CustomerDetailScreen', 'CRM -> Customers -> Detail', 'mobile',
  'On the mobile customer card, the Call button launches the native dialer through the VoIP module''s phone.actions slot (AGENTS.md rule 30: CRM never imports VoIP). After the call ends, a dialog offers to log the call with notes, outcome and duration. The log is saved through VoipRepository.logCall and appears on the customer''s activity timeline.',
  $kb$["view_crm_customers"]$kb$::jsonb,
  $kb$[{"label": "Call button", "location": "Customer detail action bar"}, {"label": "Log call dialog", "location": "After call ends"}]$kb$::jsonb,
  $kb$["view_crm_customers"]$kb$::jsonb,
  $kb${"mobile": ["Open a customer in CRM -> Customers.", "Tap the phone icon (Call button).", "The native dialer opens with the customer''s number.", "After the call, a dialog asks whether to log it.", "Enter notes, outcome and duration, then tap Save.", "The call appears on the customer''s activity timeline."]}$kb$::jsonb
), (
  'crm', 'Discount Applied to Quotation Lines', '/crm/deals/:id', 'OpportunityDetailScreen', 'CRM -> Deals -> Detail', 'both',
  'When an approved CRM discount is applied to a deal, the discount percentage is written onto each product line of the linked draft quotation (sales_order_lines.discount_percent) and the order is marked totals_stale so the tax calculator recalculates totals on the next confirm or send. If the quotation is already confirmed, lines are not changed.',
  $kb$["edit_crm_deals", "request_crm_discount_approval"]$kb$::jsonb,
  $kb$[{"label": "Apply Discount button", "location": "Deal detail, after discount is approved"}]$kb$::jsonb,
  $kb$["edit_crm_deals", "request_crm_discount_approval"]$kb$::jsonb,
  $kb${"web": ["Open a deal with a pending discount approval.", "Once the approval is granted, click Apply Discount.", "The discount percentage is written onto the draft quotation lines.", "The quotation totals are recalculated automatically."], "mobile": ["Open a deal with an approved discount.", "Tap Apply Discount.", "The discount is written onto the quotation lines."]}$kb$::jsonb
)
ON CONFLICT DO NOTHING;
