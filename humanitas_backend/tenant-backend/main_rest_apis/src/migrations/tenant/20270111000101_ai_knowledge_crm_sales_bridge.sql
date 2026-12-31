-- AI knowledge base (AGENTS.md rule 20): CRM -> Sales quotation and the public web form page (featureslist §28). Idempotent.
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'crm', 'Quotation from a deal', '/crm/opportunities', 'DealDetailScreen', 'CRM -> Deals -> a deal', 'both',
  'On an open deal with a customer, Create quotation makes a Sales quotation for that customer, with the deal''s owner as salesperson and a note carrying the deal and its expected revenue; add the products on the quotation. The deal shows its quotation and the quotation shows its deal. When the quotation is confirmed the deal moves to Won and takes the order''s total as its revenue. A cancelled quotation lets the deal get a new one. Needs the Sales module and both the edit CRM opportunities and create sales orders permissions.',
  $kb$["edit_crm_opportunities", "create_sales_orders", "view_sales_orders"]$kb$::jsonb,
  $kb$[{"label": "Create quotation", "location": "Deal form header (web) and deal screen (mobile)"}]$kb$::jsonb,
  $kb$["edit_crm_opportunities", "create_sales_orders"]$kb$::jsonb,
  $kb${"web": ["Open CRM -> Deals and open an open deal with a customer.", "Click Create quotation.", "Open the quotation, add the products and send it.", "Confirm the quotation when the customer accepts: the deal is Won."], "mobile": ["Open the deal in CRM.", "Tap Create quotation.", "Add products to the quotation on the web app or in Sales."]}$kb$::jsonb
), (
  'crm', 'Public web form for the website', '/crm/web-forms', NULL, NULL, 'web',
  'Each CRM web form has a public page for website visitors (no sign-in) at /form/<tenant>/<token>. In CRM -> Web Forms, the link button copies its address and the code button copies an iframe to paste into your website. A visitor''s submission creates a lead (routing rules, lead score and SLA apply, and the owner is notified); the same email or phone on an open lead is added to that lead instead. Bots are kept out by rate limits, a hidden field and, when the form asks for it, Turnstile or reCAPTCHA (its secret must be set on the server).',
  $kb$["view_crm_web_forms", "edit_crm_web_forms"]$kb$::jsonb,
  $kb$[{"label": "Copy the public link", "location": "Link icon on each web form row"}, {"label": "Copy the embed code", "location": "Code icon on each web form row"}]$kb$::jsonb,
  $kb$["edit_crm_web_forms"]$kb$::jsonb,
  $kb${"web": ["Open CRM -> Web Forms and create or open a form.", "Click the code icon to copy the embed code.", "Paste it into a page of your website.", "New submissions appear as leads in CRM -> Leads."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
