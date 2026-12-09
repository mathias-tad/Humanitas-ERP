-- ==============================================================================
-- Batch and wave picking (featureslist §2; Odoo Inventory -> Batch Transfers and Wave Transfers).
--  * A batch groups several open transfers of one kind (same warehouse, type and step) so one
--    picker does them in one round: one pick list for all of them, sorted by location, and one
--    Mark done that validates every transfer in it.
--  * A wave is a batch made for you: the oldest ready transfers of a warehouse (and step), up to
--    the number asked.
--  * A transfer is in at most one open batch; cancelling a batch frees its transfers (they are
--    not cancelled); done transfers stay linked to their batch for the record.
-- Company/branch (rule 16): a batch is a root document; the trigger fills what the insert leaves
-- empty. Idempotent.
-- ==============================================================================
CREATE TABLE IF NOT EXISTS inventory_batches (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                 VARCHAR(30)  NOT NULL,
    kind                 VARCHAR(10)  NOT NULL DEFAULT 'batch' CHECK (kind IN ('batch', 'wave')),
    state                VARCHAR(20)  NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'in_progress', 'done', 'cancelled')),
    warehouse_id         UUID REFERENCES inventory_warehouses(id) ON DELETE SET NULL,
    transfer_type        VARCHAR(20),
    step                 VARCHAR(20),
    responsible_user_id  UUID,
    scheduled_date       DATE,
    notes                TEXT,
    done_at              TIMESTAMPTZ,
    company_id           UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id            UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by           UUID,
    updated_by           UUID,
    created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_inventory_batches_name
    ON inventory_batches (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), name);
CREATE INDEX IF NOT EXISTS idx_inventory_batches_state ON inventory_batches (state);
CREATE INDEX IF NOT EXISTS idx_inventory_batches_company_id ON inventory_batches (company_id);
CREATE INDEX IF NOT EXISTS idx_inventory_batches_branch_id ON inventory_batches (branch_id);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_comp_branch_inventory_batches') THEN
    CREATE TRIGGER trg_comp_branch_inventory_batches BEFORE INSERT ON inventory_batches FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch();
  END IF;
END $$;

ALTER TABLE inventory_transfers ADD COLUMN IF NOT EXISTS batch_id UUID REFERENCES inventory_batches(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_inventory_transfers_batch ON inventory_transfers (batch_id) WHERE batch_id IS NOT NULL;

-- Numbering (Inventory -> Settings -> Numbering): BATCH/00001 and WAVE/00001.
INSERT INTO inventory_sequences (kind, prefix, next_number) VALUES
    ('batch', 'BATCH/', 1),
    ('wave',  'WAVE/',  1)
ON CONFLICT DO NOTHING;

-- AI knowledge base (AGENTS.md rule 20).
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'inventory', 'Batch and wave picking', '/inventory/batch-transfers', 'BatchesScreen', 'Home -> Quick Actions -> Batches', 'both',
  'A batch groups several open transfers of the same warehouse, type and step (for example five deliveries, or five Pick steps) so one picker does them in one round. The batch shows one pick list for all of them, sorted by location, with the total of each product per location and which transfers it is for; it can be printed. Start marks every transfer as being processed; Mark done validates every transfer in the batch one after the other and says which ones could not be done and why (for example one still waiting for its pick), so the rest are not held up. A wave is a batch made for you: choose a warehouse (and a step or type) and how many transfers, and the oldest ready ones that are not in a batch yet are put in it. A transfer is in one open batch at most; Remove takes it out; Cancel batch frees all its transfers without cancelling them. Batches are numbered BATCH/00001 and waves WAVE/00001 (Inventory -> Settings -> Numbering).',
  $kb$["view_batch_transfers", "create_batch_transfers", "edit_batch_transfers", "validate_batch_transfers", "cancel_batch_transfers", "make_wave", "print_batch_pick_list"]$kb$::jsonb,
  $kb$[{"label": "New batch", "location": "Top-right of Inventory -> Batch Transfers (/inventory/batch-transfers): choose the open transfers to put together"}, {"label": "Make a wave", "location": "Top-right of Inventory -> Batch Transfers"}, {"label": "Start / Mark done / Cancel batch", "location": "Batch details"}, {"label": "Print pick list", "location": "Batch details"}, {"label": "Remove", "location": "Each transfer row in the batch details"}, {"label": "Batches", "location": "Mobile: Home -> Quick Actions -> Batches"}]$kb$::jsonb,
  $kb$["view_batch_transfers", "create_batch_transfers", "edit_batch_transfers", "validate_batch_transfers", "cancel_batch_transfers"]$kb$::jsonb,
  $kb${"web": ["Go to Inventory -> Batch Transfers (/inventory/batch-transfers).", "Click New batch, pick the warehouse, type and step, tick the open transfers to do together and save; or click Make a wave to take the oldest ready ones.", "Open the batch: the pick list shows every product per location for all its transfers; print it if you pick on paper.", "Click Start, pick everything, then Mark done: every transfer is validated; any that could not be are listed with the reason."], "mobile": ["Open Home -> Quick Actions -> Batches.", "Tap a batch to see the pick list by location and its transfers.", "Tap Mark done when everything is picked; the app says which transfers could not be done and why."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
