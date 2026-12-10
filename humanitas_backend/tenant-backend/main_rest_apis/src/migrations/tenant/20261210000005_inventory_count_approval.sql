-- ==============================================================================
-- Stocktake variance approval (featureslist §2 "Variance discrepancy reports with multi-level
-- approval workflows for stock adjustments").
--  - A reviewer can send a count back for counting with a reason and mark lines to count again.
--  - When the differences (gains plus losses) are worth at least inventory_settings.count_approval_value,
--    the first approval moves the count to 'approval' and a different person with
--    approve_large_stocktakes gives the second approval, which posts it.
-- Idempotent.
-- ==============================================================================
ALTER TABLE inventory_counts ADD COLUMN IF NOT EXISTS first_approved_by UUID;
ALTER TABLE inventory_counts ADD COLUMN IF NOT EXISTS first_approved_at TIMESTAMPTZ;
ALTER TABLE inventory_counts ADD COLUMN IF NOT EXISTS rejected_by UUID;
ALTER TABLE inventory_counts ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ;
ALTER TABLE inventory_counts ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

-- The state list gains 'approval'. The original CHECK was unnamed, so drop every CHECK on the table
-- that tests state (whatever its generated name) and add one named constraint.
DO $$
DECLARE c RECORD;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
     WHERE conrelid = 'inventory_counts'::regclass AND contype = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%state%'
  LOOP
    EXECUTE format('ALTER TABLE inventory_counts DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE inventory_counts ADD CONSTRAINT chk_inventory_counts_state
  CHECK (state IN ('draft', 'counting', 'review', 'approval', 'posted', 'cancelled'));

ALTER TABLE inventory_count_lines ADD COLUMN IF NOT EXISTS recount_requested BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE inventory_settings ADD COLUMN IF NOT EXISTS count_approval_value NUMERIC(18,2);
DO $$ BEGIN
  ALTER TABLE inventory_settings ADD CONSTRAINT chk_inventory_settings_count_approval_value
    CHECK (count_approval_value IS NULL OR count_approval_value >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'inventory', 'Stocktake approval and recounts', '/inventory/stocktakes', 'StocktakesScreen', 'Home -> Quick Actions -> Stocktakes', 'both',
  'Before a stocktake changes stock, someone who may approve stocktakes reviews the differences: each line shows what was expected, what was counted and what the difference is worth. The reviewer can approve it, or send it back for counting with a reason and tick the lines to count again (they show as Recount until counted). In Inventory -> Settings a company can set a value from which a second approval is needed: when the gains and losses of a count together are worth at least that much, the first approval only moves the stocktake to Waiting for second approval, and a different person who may give the second approval of large stocktakes approves it, which posts the differences. The first approver cannot give the second approval. A stocktake waiting for approval cannot be changed; it can still be sent back or cancelled.',
  $kb$["approve_stocktake", "approve_final_stocktake", "send_back_stocktake", "request_recount", "set_count_approval_value"]$kb$::jsonb,
  $kb$[{"label": "Approve / Approve & post", "location": "Stocktake page in review (/inventory/stocktakes)"}, {"label": "Send back", "location": "Stocktake page in review or waiting for second approval"}, {"label": "Second approval", "location": "Stocktake page waiting for second approval"}, {"label": "Second stocktake approval from", "location": "Inventory -> Settings"}, {"label": "Approve / Send back", "location": "Mobile: Home -> Quick Actions -> Stocktakes -> a stocktake"}]$kb$::jsonb,
  $kb$["approve_stocktakes", "approve_large_stocktakes", "edit_inventory_settings"]$kb$::jsonb,
  $kb${"web": ["Open Inventory -> Stocktakes and the stocktake in review; use the Differences filter to see what changed and its value.", "Click Approve & post, or Send back: write the reason and tick the lines to count again.", "If the page says a second approval is needed, your approval moves it to Waiting for second approval; a different person who may give the second approval opens it and clicks Second approval, which posts it.", "To set the value from which a second approval is needed, go to Inventory -> Settings -> Second stocktake approval from (leave empty for one approval)."], "mobile": ["Open Home -> Quick Actions -> Stocktakes and tap the stocktake.", "Tap Approve, or Send back with a reason and the lines to count again.", "A stocktake waiting for its second approval shows Second approval to people who may give it."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
