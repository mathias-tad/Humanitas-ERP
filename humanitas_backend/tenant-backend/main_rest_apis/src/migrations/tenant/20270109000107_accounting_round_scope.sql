-- Company/branch scope for the Accounting round tables (AGENTS.md rule 16). The scope migrations of
-- that round only added empty triggers; this classifies every table the standard way. Idempotent.
ALTER TABLE account_analytic_distribution_lines ADD COLUMN IF NOT EXISTS company_id UUID REFERENCES companies(id) ON DELETE SET NULL;
ALTER TABLE account_analytic_distribution_lines ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES branches(id) ON DELETE SET NULL;
ALTER TABLE account_depreciation_schedule_log ADD COLUMN IF NOT EXISTS company_id UUID REFERENCES companies(id) ON DELETE SET NULL;
ALTER TABLE account_depreciation_schedule_log ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES branches(id) ON DELETE SET NULL;
DO $$
DECLARE
    def_comp uuid;
    def_branch uuid;
    t text;
    spec text[];
    owned text[] := ARRAY['account_fx_revaluations', 'account_recurring_entries', 'account_audit_log', 'account_ocr_scans', 'account_budgets'];
    children text[][] := ARRAY[
        ARRAY['account_recurring_lines', 'account_recurring_entries', 'recurring_id'],
        ARRAY['account_budget_lines', 'account_budgets', 'budget_id'],
        ARRAY['account_ocr_lines', 'account_ocr_scans', 'scan_id'],
        ARRAY['account_asset_maintenance', 'account_assets', 'asset_id'],
        ARRAY['account_asset_revaluations', 'account_assets', 'asset_id'],
        ARRAY['account_depreciation_schedule_log', 'account_assets', 'asset_id'],
        ARRAY['account_analytic_lines', 'journal_items', 'item_id'],
        ARRAY['account_analytic_distribution_lines', 'account_analytic_distributions', 'distribution_id'],
        ARRAY['account_entry_attachments', 'journal_entries', 'entry_id']
    ];
    catalog text[] := ARRAY['account_fiscal_periods', 'account_payment_terms', 'account_analytic_plans', 'account_analytic_accounts',
        'account_analytic_distributions', 'account_reporting_frameworks', 'account_statement_lines', 'account_statement_mappings',
        'account_reconciliation_rules', 'account_payroll_bridge_mappings', 'account_ifrs_notes'];
BEGIN
    SELECT id INTO def_comp FROM companies WHERE is_default = true LIMIT 1;
    SELECT id INTO def_branch FROM branches WHERE is_default = true LIMIT 1;

    -- Catalog/set-up tables (NULL = shared).
    FOREACH t IN ARRAY catalog LOOP
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
    END LOOP;

    -- Root documents (owned).
    FOREACH t IN ARRAY owned LOOP
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (branch_id)', 'idx_' || t || '_branch_id', t);
        IF def_comp IS NOT NULL THEN
            EXECUTE format('UPDATE %I SET company_id = %L WHERE company_id IS NULL', t, def_comp);
        END IF;
        IF def_branch IS NOT NULL THEN
            EXECUTE format('UPDATE %I x SET branch_id = COALESCE(
                  (SELECT b.id FROM branches b WHERE b.company_id = x.company_id ORDER BY b.is_default DESC NULLS LAST, b.created_at LIMIT 1), %L)
                WHERE x.branch_id IS NULL', t, def_branch);
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_comp_branch_' || t) THEN
            EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch()', 'trg_comp_branch_' || t, t);
        END IF;
    END LOOP;

    -- Child rows follow their parent.
    FOREACH spec SLICE 1 IN ARRAY children LOOP
        t := spec[1];
        IF to_regclass(format('public.%I', t)) IS NULL OR to_regclass(format('public.%I', spec[2])) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
        EXECUTE format(
            'UPDATE %I c SET company_id = COALESCE(c.company_id::text, p.company_id::text)::uuid, branch_id = COALESCE(c.branch_id::text, p.branch_id::text)::uuid
               FROM %I p WHERE p.id::text = c.%I::text AND (c.company_id IS NULL OR c.branch_id IS NULL)', t, spec[2], spec[3]);
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inherit_scope_' || t) THEN
            EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION trg_inherit_company_branch(%L, %L)',
                'trg_inherit_scope_' || t, t, spec[2], spec[3]);
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_cascade_scope_' || t) THEN
            EXECUTE format('CREATE TRIGGER %I AFTER UPDATE OF company_id, branch_id ON %I FOR EACH ROW EXECUTE FUNCTION trg_cascade_company_branch(%L, %L)',
                'trg_cascade_scope_' || t, spec[2], t, spec[3]);
        END IF;
    END LOOP;
END $$;
