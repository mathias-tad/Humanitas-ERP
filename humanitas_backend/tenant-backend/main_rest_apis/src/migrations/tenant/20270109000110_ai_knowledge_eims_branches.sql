-- AI knowledge base (AGENTS.md rule 20): e-invoicing settings per company and per branch (featureslist §39). Idempotent.
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'einvoicing', 'E-invoicing per company and branch', '/settings/e-invoicing', NULL, NULL, 'web',
  'E-invoicing settings belong to one company: switch the company at the top to set up another. A company only ever uses its own settings (its TIN, legal name, VAT number, MoR credentials, certificate and system number); a second company without settings sends nothing to MoR until it is set up. E-invoicing settings -> Branches lists the company''s branches: a branch may have its own sub-TIN, trade name, address (region, city, zone, sub-city, wereda, kebele, house number, locality), phone, email, tax center and POS auto-send; anything left empty is the company''s. A branch''s invoices and receipts send its details to MoR as the seller''s. Reset puts a branch back on the company''s details. Every change is in the e-invoicing audit log. Done on the web; the app uses them automatically.',
  $kb$["view_einvoicing", "manage_einvoicing"]$kb$::jsonb,
  $kb$[{"label": "Branches", "location": "Tab of E-invoicing settings"}, {"label": "Edit (pencil)", "location": "End of each branch's row"}, {"label": "Reset", "location": "Next to Edit, for a branch with its own details"}]$kb$::jsonb,
  $kb$["manage_einvoicing"]$kb$::jsonb,
  $kb${"web": ["Choose the company at the top of the screen.", "Open Settings -> E-invoicing and the Branches tab.", "Click the pencil on a branch and fill in only what differs from the company (for example its city and phone, or a sub-TIN).", "Choose whether that branch's POS sales are sent to MoR at once.", "Click Save; Reset brings the branch back to the company's details."], "mobile": ["Branch e-invoicing details are set on the web app: Settings -> E-invoicing -> Branches. Sales from the app use them automatically."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
