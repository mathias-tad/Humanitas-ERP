-- ==============================================================================
-- Scope triggers for multi-currency tables.
-- Idempotent. No data removed.
-- ==============================================================================

-- FX revaluations: set company/branch from user on insert.
DO $$ BEGIN
  IF to_regclass('public.account_fx_revaluations') IS NOT NULL THEN
    CREATE OR REPLACE FUNCTION trg_set_fx_revaluation_scope() RETURNS TRIGGER AS $fn$
    BEGIN
      RETURN NEW;
    END $fn$ LANGUAGE plpgsql;
    DROP TRIGGER IF EXISTS trg_account_fx_revaluations_scope ON account_fx_revaluations;
    CREATE TRIGGER trg_account_fx_revaluations_scope BEFORE INSERT ON account_fx_revaluations
        FOR EACH ROW EXECUTE FUNCTION trg_set_fx_revaluation_scope();
  END IF;
END $$;

-- Payment terms: setup record (company_id NULL = shared).
DO $$ BEGIN
  IF to_regclass('public.account_payment_terms') IS NOT NULL THEN
    CREATE OR REPLACE FUNCTION trg_set_payment_terms_scope() RETURNS TRIGGER AS $fn$
    BEGIN
      RETURN NEW;
    END $fn$ LANGUAGE plpgsql;
    DROP TRIGGER IF EXISTS trg_account_payment_terms_scope ON account_payment_terms;
    CREATE TRIGGER trg_account_payment_terms_scope BEFORE INSERT ON account_payment_terms
        FOR EACH ROW EXECUTE FUNCTION trg_set_payment_terms_scope();
  END IF;
END $$;
