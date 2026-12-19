-- Company/branch scope for withholding_tax_rates (AGENTS.md rule 16).
-- Set-up table: NULL = shared by every company / branch, same pattern as chart_of_accounts,
-- fiscal_years and journal_definitions in 20261219000101_accounting_scope.sql.
DO $$
DECLARE
    setup text[] := ARRAY['withholding_tax_rates'];
    t text;
BEGIN
    FOREACH t IN ARRAY setup LOOP
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id) WHERE company_id IS NOT NULL', 'idx_' || t || '_scope_company', t);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (branch_id) WHERE branch_id IS NOT NULL', 'idx_' || t || '_scope_branch', t);
    END LOOP;
END $$;
