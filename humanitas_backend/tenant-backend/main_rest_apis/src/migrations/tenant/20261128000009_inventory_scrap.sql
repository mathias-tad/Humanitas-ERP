-- ==============================================================================
-- Scrap (featureslist §2; Odoo Inventory -> Scrap). A scrap is a done move of move_type 'scrap'
-- and source 'scrap' from a storage location into the warehouse's scrap location (usage 'scrap',
-- made the first time it is needed), carrying its reason, note, cost and value. Undoing one is a
-- move of source 'scrap_reversal' that points at it (reversed_move_id). No new table, so the
-- company/branch scope of inventory_moves applies as it is (rule 16).
-- Idempotent.
-- ==============================================================================
INSERT INTO inventory_sequences (kind, prefix, next_number) VALUES ('scrap_order', 'WH/SP/', 1) ON CONFLICT DO NOTHING;
CREATE INDEX IF NOT EXISTS idx_inventory_moves_scrap ON inventory_moves (done_at DESC) WHERE source = 'scrap';
CREATE INDEX IF NOT EXISTS idx_inventory_moves_reversed ON inventory_moves (reversed_move_id) WHERE reversed_move_id IS NOT NULL;
