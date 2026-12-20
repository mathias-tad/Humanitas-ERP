-- ==============================================================================
-- Company/branch scope for fixed assets (AGENTS.md rule 16). Runs after
-- 20261222000100_fixed_assets.sql and is listed in branch-scope-ordering.spec.ts and
-- branch-scope-coverage.spec.ts.
--
--   Categories (set-up rows: NULL = shared) and assets: the company and branch of the user who
--   creates them (else the tenant defaults), unless the service sets them.
--   Depreciation lines take their asset's.
-- Idempotent.
-- ==============================================================================
DO $$
DECLARE
    -- Set-up table: NULL = shared by every company (the shared chart's categories).
    setup text[] := ARRAY['account_asset_categories'];
BEGIN
    IF to_regclass('public.account_asset_categories') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_account_asset_categories_company_id ON account_asset_categories (company_id);
    END IF;

    IF to_regclass('public.account_assets') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_account_assets_company_id ON account_assets (company_id);
        CREATE INDEX IF NOT EXISTS idx_account_assets_branch_id ON account_assets (branch_id);
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_comp_branch_account_assets') THEN
            CREATE TRIGGER trg_comp_branch_account_assets BEFORE INSERT ON account_assets
                FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch();
        END IF;
    END IF;

    IF to_regclass('public.account_asset_lines') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_account_asset_lines_company_id ON account_asset_lines (company_id);
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inherit_scope_account_asset_lines') THEN
            CREATE TRIGGER trg_inherit_scope_account_asset_lines BEFORE INSERT ON account_asset_lines
                FOR EACH ROW EXECUTE FUNCTION trg_inherit_company_branch('account_assets', 'asset_id');
        END IF;
    END IF;
END $$;
