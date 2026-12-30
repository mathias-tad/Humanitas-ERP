-- ==============================================================================
-- FX revaluation auto-reversal and IAS 16 / IAS 36 revaluation model.
-- Idempotent. No data removed.
-- ==============================================================================

-- ── FX revaluation: store the automatic reversal entry ──────────────────────
ALTER TABLE account_fx_revaluations
  ADD COLUMN IF NOT EXISTS reversal_entry_id UUID REFERENCES journal_entries(id) ON DELETE SET NULL;

-- ── IAS 16 revaluation surplus tracking per asset ───────────────────────────
ALTER TABLE account_assets
  ADD COLUMN IF NOT EXISTS revaluation_surplus NUMERIC(20,2) NOT NULL DEFAULT 0;

-- ── IAS 16/36: split each revaluation between OCI and P&L ──────────────────
ALTER TABLE account_asset_revaluations
  ADD COLUMN IF NOT EXISTS surplus_delta  NUMERIC(20,2) NOT NULL DEFAULT 0;
ALTER TABLE account_asset_revaluations
  ADD COLUMN IF NOT EXISTS pnl_delta      NUMERIC(20,2) NOT NULL DEFAULT 0;
ALTER TABLE account_asset_revaluations
  ADD COLUMN IF NOT EXISTS recoverable_amount NUMERIC(20,2);
ALTER TABLE account_asset_revaluations
  ADD COLUMN IF NOT EXISTS carrying_amount    NUMERIC(20,2);

-- ── New chart accounts for IAS 16/36 ────────────────────────────────────────
-- Seed the accounts and defaults for every existing chart (shared and per-company).
DO $$
DECLARE
  chart_company uuid;
  acct_id uuid;
BEGIN
  -- For each chart (the shared chart has company_id IS NULL, plus any company with its own accounts).
  FOR chart_company IN
    SELECT DISTINCT company_id FROM account_accounts
    UNION SELECT NULL WHERE EXISTS (SELECT 1 FROM account_accounts WHERE company_id IS NULL)
  LOOP
    -- 3300 Revaluation surplus (equity)
    SELECT id INTO acct_id FROM account_accounts
      WHERE code = '3300' AND company_id IS NOT DISTINCT FROM chart_company;
    IF acct_id IS NULL THEN
      INSERT INTO account_accounts (code, name, account_type, reconcile, company_id)
        VALUES ('3300', 'Revaluation surplus', 'equity', false, chart_company)
        ON CONFLICT DO NOTHING
        RETURNING id INTO acct_id;
    END IF;
    IF acct_id IS NOT NULL THEN
      INSERT INTO account_defaults (key, account_id, company_id)
        VALUES ('revaluation_surplus', acct_id, chart_company)
        ON CONFLICT DO NOTHING;
    END IF;

    -- 6630 Impairment losses (expense)
    SELECT id INTO acct_id FROM account_accounts
      WHERE code = '6630' AND company_id IS NOT DISTINCT FROM chart_company;
    IF acct_id IS NULL THEN
      INSERT INTO account_accounts (code, name, account_type, reconcile, company_id)
        VALUES ('6630', 'Impairment losses', 'expense', false, chart_company)
        ON CONFLICT DO NOTHING
        RETURNING id INTO acct_id;
    END IF;
    IF acct_id IS NOT NULL THEN
      INSERT INTO account_defaults (key, account_id, company_id)
        VALUES ('impairment_loss', acct_id, chart_company)
        ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;
END $$;
