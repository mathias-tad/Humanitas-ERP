-- ==============================================================================
-- Fixed assets enhancements: units-of-production method, revaluations/impairment,
-- maintenance logs, asset register report support.
-- (featureslist §6 stage 4)
-- Idempotent. No data removed.
-- ==============================================================================

-- ── Units-of-production depreciation ────────────────────────────────────────
-- Extends the method CHECK to include 'units_of_production'. Also adds total_units
-- and units_used columns to track production-based depreciation.
DO $$ BEGIN
  ALTER TABLE account_asset_categories DROP CONSTRAINT IF EXISTS account_asset_categories_method_check;
  ALTER TABLE account_asset_categories ADD CONSTRAINT account_asset_categories_method_check
    CHECK (method IN ('linear', 'degressive', 'units_of_production'));
EXCEPTION WHEN OTHERS THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE account_assets DROP CONSTRAINT IF EXISTS account_assets_method_check;
  ALTER TABLE account_assets ADD CONSTRAINT account_assets_method_check
    CHECK (method IS NULL OR method IN ('linear', 'degressive', 'units_of_production'));
EXCEPTION WHEN OTHERS THEN NULL; END $$;

ALTER TABLE account_asset_categories ADD COLUMN IF NOT EXISTS total_units NUMERIC(20,4);
ALTER TABLE account_assets ADD COLUMN IF NOT EXISTS total_units NUMERIC(20,4);
ALTER TABLE account_assets ADD COLUMN IF NOT EXISTS units_used NUMERIC(20,4) NOT NULL DEFAULT 0;

-- ── Revaluations and impairment ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS account_asset_revaluations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id        UUID NOT NULL REFERENCES account_assets(id) ON DELETE CASCADE,
    date            DATE NOT NULL,
    old_cost        NUMERIC(20,2) NOT NULL,
    new_cost        NUMERIC(20,2) NOT NULL,
    old_salvage     NUMERIC(20,2) NOT NULL DEFAULT 0,
    new_salvage     NUMERIC(20,2) NOT NULL DEFAULT 0,
    reason          VARCHAR(500),
    -- 'revaluation' (IAS 16) or 'impairment' (IAS 36).
    kind            VARCHAR(20) NOT NULL DEFAULT 'revaluation' CHECK (kind IN ('revaluation', 'impairment')),
    entry_id        UUID REFERENCES journal_entries(id) ON DELETE SET NULL,
    company_id      UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_asset_revaluations_asset ON account_asset_revaluations (asset_id);

-- ── Maintenance logs ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS account_asset_maintenance (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id        UUID NOT NULL REFERENCES account_assets(id) ON DELETE CASCADE,
    date            DATE NOT NULL,
    description     VARCHAR(500) NOT NULL,
    cost            NUMERIC(20,2) NOT NULL DEFAULT 0,
    vendor          VARCHAR(200),
    -- 'preventive', 'corrective', 'upgrade'.
    kind            VARCHAR(20) NOT NULL DEFAULT 'corrective' CHECK (kind IN ('preventive', 'corrective', 'upgrade')),
    next_date       DATE,
    notes           VARCHAR(4000),
    company_id      UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_asset_maintenance_asset ON account_asset_maintenance (asset_id);
CREATE INDEX IF NOT EXISTS idx_asset_maintenance_next ON account_asset_maintenance (next_date) WHERE next_date IS NOT NULL;
