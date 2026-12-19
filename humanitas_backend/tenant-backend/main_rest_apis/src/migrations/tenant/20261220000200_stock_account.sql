-- ==============================================================================
-- Inventory <-> Accounting (stock_account bridge, featureslist §6 and Part B).
--
--   account_settings.inventory_valuation: 'manual' (default: stock is not posted, vendor bills go to
--     expenses, as before) or 'perpetual' (each valued stock move posts to the inventory account from
--     inventory_valuation_start on; vendor bill lines of storable products go to "Goods received
--     not yet billed" instead of expenses).
--   Every chart that already exists gets the accounts, the STJ journal and the default accounts the
--     bridge uses, so the default-account check keeps passing for existing tenants.
-- Idempotent. No data is removed.
-- ==============================================================================
DO $$ BEGIN
    ALTER TABLE account_settings ADD COLUMN inventory_valuation VARCHAR(20) NOT NULL DEFAULT 'manual'
        CHECK (inventory_valuation IN ('manual', 'perpetual'));
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
ALTER TABLE account_settings ADD COLUMN IF NOT EXISTS inventory_valuation_start DATE;

DO $$
DECLARE
    c RECORD;
    acc RECORD;
BEGIN
    FOR c IN SELECT DISTINCT company_id FROM account_accounts LOOP
        FOR acc IN SELECT * FROM (VALUES
            ('1200', 'Inventory', 'asset_current', false),
            ('2150', 'Goods received not yet billed', 'liability_current', true),
            ('5100', 'Cost of goods sold', 'expense_direct_cost', false),
            ('5150', 'Inventory adjustments and scrap', 'expense_direct_cost', false),
            ('5160', 'Purchase price differences', 'expense_direct_cost', false)
        ) AS t(code, name, account_type, reconcile) LOOP
            INSERT INTO account_accounts (code, name, account_type, reconcile, company_id)
            VALUES (acc.code, acc.name, acc.account_type, acc.reconcile, c.company_id)
            ON CONFLICT DO NOTHING;
        END LOOP;

        INSERT INTO account_journals (code, name, journal_type, default_account_id, company_id)
        SELECT 'STJ', 'Inventory valuation', 'general', a.id, c.company_id
          FROM account_accounts a WHERE a.code = '1200' AND a.company_id IS NOT DISTINCT FROM c.company_id
        ON CONFLICT DO NOTHING;

        INSERT INTO account_defaults (key, account_id, company_id)
        SELECT k.key, a.id, c.company_id
          FROM (VALUES ('stock_valuation', '1200'), ('stock_input', '2150'), ('cogs', '5100'),
                       ('stock_adjustment', '5150'), ('price_difference', '5160')) AS k(key, code)
          JOIN account_accounts a ON a.code = k.code AND a.company_id IS NOT DISTINCT FROM c.company_id
        ON CONFLICT DO NOTHING;
    END LOOP;
END $$;

-- The bridge looks up the valuation rows of a move and the moves done since a date.
CREATE INDEX IF NOT EXISTS idx_inventory_valuation_layers_move ON inventory_valuation_layers (move_id);
CREATE INDEX IF NOT EXISTS idx_inventory_moves_done_at ON inventory_moves (done_at) WHERE state = 'done';
