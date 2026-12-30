-- ==============================================================================
-- Scope triggers for fixed asset enhancements tables.
-- Idempotent. No data removed.
-- ==============================================================================

-- Revaluations: child of asset, inherits company/branch.
DO $$ BEGIN
  IF to_regclass('public.account_asset_revaluations') IS NOT NULL THEN
    CREATE OR REPLACE FUNCTION trg_inherit_asset_revaluation() RETURNS TRIGGER AS $fn$
    BEGIN
      SELECT company_id, branch_id INTO NEW.company_id, NEW.branch_id
        FROM account_assets WHERE id = NEW.asset_id;
      RETURN NEW;
    END $fn$ LANGUAGE plpgsql;
    DROP TRIGGER IF EXISTS trg_account_asset_revaluations_inherit ON account_asset_revaluations;
    CREATE TRIGGER trg_account_asset_revaluations_inherit BEFORE INSERT OR UPDATE ON account_asset_revaluations
        FOR EACH ROW EXECUTE FUNCTION trg_inherit_asset_revaluation();
  END IF;
END $$;

-- Maintenance: child of asset, inherits company/branch.
DO $$ BEGIN
  IF to_regclass('public.account_asset_maintenance') IS NOT NULL THEN
    CREATE OR REPLACE FUNCTION trg_inherit_asset_maintenance() RETURNS TRIGGER AS $fn$
    BEGIN
      SELECT company_id, branch_id INTO NEW.company_id, NEW.branch_id
        FROM account_assets WHERE id = NEW.asset_id;
      RETURN NEW;
    END $fn$ LANGUAGE plpgsql;
    DROP TRIGGER IF EXISTS trg_account_asset_maintenance_inherit ON account_asset_maintenance;
    CREATE TRIGGER trg_account_asset_maintenance_inherit BEFORE INSERT OR UPDATE ON account_asset_maintenance
        FOR EACH ROW EXECUTE FUNCTION trg_inherit_asset_maintenance();
  END IF;
END $$;
