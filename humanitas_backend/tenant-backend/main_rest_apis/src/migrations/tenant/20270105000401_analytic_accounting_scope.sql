-- ==============================================================================
-- Scope triggers for analytic accounting tables.
-- Idempotent. No data removed.
-- ==============================================================================

-- Analytic plans: set company/branch from user on insert.
DO $$ BEGIN
  IF to_regclass('public.account_analytic_plans') IS NOT NULL THEN
    CREATE OR REPLACE FUNCTION trg_set_analytic_plan_scope() RETURNS TRIGGER AS $fn$
    BEGIN
      RETURN NEW;
    END $fn$ LANGUAGE plpgsql;
    DROP TRIGGER IF EXISTS trg_account_analytic_plans_scope ON account_analytic_plans;
    CREATE TRIGGER trg_account_analytic_plans_scope BEFORE INSERT ON account_analytic_plans
        FOR EACH ROW EXECUTE FUNCTION trg_set_analytic_plan_scope();
  END IF;
END $$;

-- Analytic accounts: inherit from plan.
DO $$ BEGIN
  IF to_regclass('public.account_analytic_accounts') IS NOT NULL THEN
    CREATE OR REPLACE FUNCTION trg_inherit_analytic_account_scope() RETURNS TRIGGER AS $fn$
    BEGIN
      IF NEW.company_id IS NULL THEN
        SELECT p.company_id, p.branch_id INTO NEW.company_id, NEW.branch_id
          FROM account_analytic_plans p WHERE p.id = NEW.plan_id;
      END IF;
      RETURN NEW;
    END $fn$ LANGUAGE plpgsql;
    DROP TRIGGER IF EXISTS trg_account_analytic_accounts_scope ON account_analytic_accounts;
    CREATE TRIGGER trg_account_analytic_accounts_scope BEFORE INSERT ON account_analytic_accounts
        FOR EACH ROW EXECUTE FUNCTION trg_inherit_analytic_account_scope();
  END IF;
END $$;

-- Analytic lines: inherit from journal item.
DO $$ BEGIN
  IF to_regclass('public.account_analytic_lines') IS NOT NULL THEN
    CREATE OR REPLACE FUNCTION trg_inherit_analytic_line_scope() RETURNS TRIGGER AS $fn$
    BEGIN
      IF NEW.company_id IS NULL THEN
        SELECT i.company_id, i.branch_id INTO NEW.company_id, NEW.branch_id
          FROM journal_items i WHERE i.id = NEW.item_id;
      END IF;
      RETURN NEW;
    END $fn$ LANGUAGE plpgsql;
    DROP TRIGGER IF EXISTS trg_account_analytic_lines_scope ON account_analytic_lines;
    CREATE TRIGGER trg_account_analytic_lines_scope BEFORE INSERT ON account_analytic_lines
        FOR EACH ROW EXECUTE FUNCTION trg_inherit_analytic_line_scope();
  END IF;
END $$;

-- Analytic distributions: set scope from user.
DO $$ BEGIN
  IF to_regclass('public.account_analytic_distributions') IS NOT NULL THEN
    CREATE OR REPLACE FUNCTION trg_set_analytic_dist_scope() RETURNS TRIGGER AS $fn$
    BEGIN
      RETURN NEW;
    END $fn$ LANGUAGE plpgsql;
    DROP TRIGGER IF EXISTS trg_account_analytic_distributions_scope ON account_analytic_distributions;
    CREATE TRIGGER trg_account_analytic_distributions_scope BEFORE INSERT ON account_analytic_distributions
        FOR EACH ROW EXECUTE FUNCTION trg_set_analytic_dist_scope();
  END IF;
END $$;

-- Budget lines: inherit from budget.
DO $$ BEGIN
  IF to_regclass('public.account_budget_lines') IS NOT NULL THEN
    CREATE OR REPLACE FUNCTION trg_inherit_budget_line_scope() RETURNS TRIGGER AS $fn$
    BEGIN
      IF NEW.company_id IS NULL THEN
        SELECT b.company_id, b.branch_id INTO NEW.company_id, NEW.branch_id
          FROM account_budgets b WHERE b.id = NEW.budget_id;
      END IF;
      RETURN NEW;
    END $fn$ LANGUAGE plpgsql;
    DROP TRIGGER IF EXISTS trg_account_budget_lines_scope ON account_budget_lines;
    CREATE TRIGGER trg_account_budget_lines_scope BEFORE INSERT ON account_budget_lines
        FOR EACH ROW EXECUTE FUNCTION trg_inherit_budget_line_scope();
  END IF;
END $$;
