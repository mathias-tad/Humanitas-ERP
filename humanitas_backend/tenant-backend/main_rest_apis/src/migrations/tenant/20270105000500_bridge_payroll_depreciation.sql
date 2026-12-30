-- ==============================================================================
-- Bridge tables: payroll journal bridge configuration, depreciation auto-post
-- scheduling, goods-in-transit accounting triggers.
-- (featureslist §6 stage 3)
-- Idempotent. No data removed. Guards other modules' tables with to_regclass.
-- ==============================================================================

-- ── Payroll journal bridge configuration (maps payroll components to GL accounts) ──
CREATE TABLE IF NOT EXISTS account_payroll_bridge_mappings (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    component_key   VARCHAR(60) NOT NULL,
    component_label VARCHAR(200) NOT NULL,
    debit_account_id  UUID NOT NULL REFERENCES account_accounts(id) ON DELETE RESTRICT,
    credit_account_id UUID NOT NULL REFERENCES account_accounts(id) ON DELETE RESTRICT,
    journal_code    VARCHAR(10) NOT NULL DEFAULT 'MISC',
    is_active       BOOLEAN NOT NULL DEFAULT true,
    company_id      UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_payroll_bridge_mapping
    ON account_payroll_bridge_mappings (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), component_key);

-- ── Depreciation auto-post log (tracks which months have been auto-posted) ──
CREATE TABLE IF NOT EXISTS account_depreciation_schedule_log (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id        UUID NOT NULL REFERENCES account_assets(id) ON DELETE CASCADE,
    period_start    DATE NOT NULL,
    period_end      DATE NOT NULL,
    entry_id        UUID REFERENCES journal_entries(id) ON DELETE SET NULL,
    amount          NUMERIC(20,2) NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_depreciation_log_asset_period
    ON account_depreciation_schedule_log (asset_id, period_start);
CREATE INDEX IF NOT EXISTS idx_depreciation_log_asset ON account_depreciation_schedule_log (asset_id);

-- ── Goods-in-transit accounting: add journal fields to stock moves if the table exists ──
DO $$ BEGIN
  IF to_regclass('public.stock_moves') IS NOT NULL THEN
    ALTER TABLE stock_moves ADD COLUMN IF NOT EXISTS accounting_entry_id UUID
        REFERENCES journal_entries(id) ON DELETE SET NULL;
    ALTER TABLE stock_moves ADD COLUMN IF NOT EXISTS transit_entry_id UUID
        REFERENCES journal_entries(id) ON DELETE SET NULL;
  END IF;
END $$;
