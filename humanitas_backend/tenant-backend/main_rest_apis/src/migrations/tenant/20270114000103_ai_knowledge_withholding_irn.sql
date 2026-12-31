-- AI knowledge base (AGENTS.md rule 20): withholding receipts from the supplier's IRN (featureslist §39). Idempotent.
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'invoicing', 'Withholding receipt from the supplier IRN', '/invoicing/withholding-certificates/new', 'NewWithholdingCertificateScreen', 'Accounting -> Withholding certificates -> +', 'both',
  'A withholding certificate is made from the IRN printed on the supplier''s invoice. Get from MoR asks MoR for that invoice and shows the seller, invoice number, lines, pre-tax value, VAT and total. MoR''s invoice must be issued to your company''s TIN by a seller with a 10-digit TIN, and be an invoice or debit note; one certificate per IRN. The pre-tax base comes from MoR (it can be lowered, never raised) and the rate is the default withholding rate. The vendor and the posted bill are found and linked. Create and send to MoR confirms it and registers the withholding receipt; MoR returns the RRN and QR. From Purchase, a purchase order''s Bills panel shows each bill''s certificate or a Withhold link.',
  $kb$["view_withholding_certificates", "create_withholding_certificates", "send_withholding_certificates"]$kb$::jsonb,
  $kb$[{"label": "Get from MoR", "location": "Next to the Seller's Invoice IRN field"}, {"label": "Create and send to MoR", "location": "Bottom bar of a new certificate"}, {"label": "Withhold", "location": "Next to each bill in a purchase order's Bills panel"}]$kb$::jsonb,
  $kb$["create_withholding_certificates"]$kb$::jsonb,
  $kb${"web": ["Open Accounting -> Withholding Certificates (or Purchase -> Withholding Certificates) and click New.", "Paste the IRN printed on the supplier's invoice and click Get from MoR.", "Check the seller and amounts MoR shows; adjust the rate or lower the base if only part is withheld.", "Click Create and send to MoR; the RRN and QR appear on the certificate."], "mobile": ["Open Withholding certificates and tap +.", "Paste the supplier's invoice IRN and tap Get from MoR.", "Check the seller and amounts, then tap Create and send to MoR."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
