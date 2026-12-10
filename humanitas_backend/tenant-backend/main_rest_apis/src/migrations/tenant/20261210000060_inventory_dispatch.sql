-- ==============================================================================
-- Delivery dispatch accuracy (featureslist §4 "Delivery Orders (DO) & Logistics Dispatch"):
--  * Inventory settings: deliveries leave only after every line was scanned in full.
--  * inventory_delivery_proofs: proof of delivery per transfer (recipient, signature, photos, place).
-- Picking lists and packing slips show weight, volume and whole packages from product packagings
-- (no schema change). Company/branch scope (rule 16): 20261210000061_inventory_delivery_proofs_scope.sql.
-- Idempotent.
-- ==============================================================================
ALTER TABLE inventory_settings ADD COLUMN IF NOT EXISTS dispatch_scan_required BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS inventory_delivery_proofs (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transfer_id      UUID          NOT NULL UNIQUE REFERENCES inventory_transfers(id) ON DELETE CASCADE,
    recipient_name   VARCHAR(150)  NOT NULL,
    recipient_phone  VARCHAR(30),
    notes            TEXT,
    signature_path   VARCHAR(500)  NOT NULL,
    photo_paths      JSONB         NOT NULL DEFAULT '[]'::jsonb,
    latitude         NUMERIC(9,6),
    longitude        NUMERIC(9,6),
    captured_by      UUID,
    captured_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    company_id       UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id        UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_inventory_delivery_proofs_company_id ON inventory_delivery_proofs (company_id);
CREATE INDEX IF NOT EXISTS idx_inventory_delivery_proofs_branch_id  ON inventory_delivery_proofs (branch_id);

INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'inventory', 'Dispatch: weights, scan verification and proof of delivery', '/inventory/transfers', 'OperationDetailScreen', 'Home -> Quick Actions -> To do -> a delivery', 'both',
  'Picking lists and packing slips show each line''s weight, volume and how it breaks into whole packages (for example 2 x Case of 12 + 3 units) from the product''s packaging levels, and the shipment totals. With Scan every item before deliveries leave turned on in Inventory -> Settings, a delivery (its Pack step, or the delivery itself when the warehouse does not pack) can be marked done only after every line was scanned in full on the phone; the message lists what is missing. When the goods reach the customer, the driver opens the delivery on the phone, taps Proof of delivery, writes who received it, lets them sign on the screen and takes up to three photos; the place is added when the phone allows it. The proof shows on the delivery on the web.',
  $kb$["print_picking_list", "print_packing_slip", "require_dispatch_scan", "capture_proof_of_delivery", "view_proof_of_delivery"]$kb$::jsonb,
  $kb$[{"label": "Print -> Picking list / Packing slip", "location": "A transfer on the web"}, {"label": "Scan every item before deliveries leave", "location": "Inventory -> Settings"}, {"label": "Proof of delivery", "location": "Mobile: a delivery in To do"}, {"label": "Proof of delivery", "location": "A delivery on the web (after it is taken)"}]$kb$::jsonb,
  $kb$["view_transfers", "validate_transfers", "edit_inventory_settings"]$kb$::jsonb,
  $kb${"web": ["Open a delivery and print the picking list or packing slip to see weights, volumes and packages.", "Turn on Scan every item before deliveries leave in Inventory -> Settings to make scanning required.", "Open a delivered transfer to see who received it, the signature and the photos."], "mobile": ["Open Home -> Quick Actions -> To do and the delivery; scan every item, then Mark done.", "At the customer, tap Proof of delivery, write the recipient's name, let them sign, take photos and save."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
