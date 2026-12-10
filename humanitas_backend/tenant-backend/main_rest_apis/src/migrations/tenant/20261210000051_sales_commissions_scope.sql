-- ==============================================================================
-- Company/branch scope for Sales Commissions (AGENTS.md rule 16).
-- Runs after 20261210000050_sales_commissions.sql and is listed in
-- branch-scope-ordering.spec.ts and branch-scope-coverage.spec.ts in both repos.
-- Idempotent.
-- ==============================================================================
DO $$
DECLARE
    def_comp uuid;
    def_branch uuid;
    t text;
    spec text[];
    owned text[] := ARRAY['sales_commission_plans', 'sales_commission_periods'];
    children text[][] := ARRAY[
        ARRAY['sales_commission_assignments',    'sales_commission_plans',   'plan_id'],
        ARRAY['sales_order_commission_splits',   'sales_orders',             'order_id'],
        ARRAY['sales_commission_lines',          'sales_commission_periods', 'period_id'],
        ARRAY['sales_commission_payouts',        'sales_commission_periods', 'period_id']
    ];
BEGIN
    SELECT id INTO def_comp FROM companies WHERE is_default = true LIMIT 1;
    SELECT id INTO def_branch FROM branches WHERE is_default = true LIMIT 1;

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

    FOREACH spec SLICE 1 IN ARRAY children LOOP
        t := spec[1];
        IF to_regclass(format('public.%I', t)) IS NULL OR to_regclass(format('public.%I', spec[2])) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
        EXECUTE format(
            'UPDATE %I c SET company_id = COALESCE(c.company_id::text, p.company_id::text)::uuid, branch_id = COALESCE(c.branch_id::text, p.branch_id::text)::uuid
             FROM %I p WHERE p.id = c.%I AND (c.company_id IS NULL OR c.branch_id IS NULL)',
            t, spec[2], spec[3]
        );
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inh_cb_' || t) THEN
            EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION trg_inherit_company_branch(%L, %L)', 'trg_inh_cb_' || t, t, spec[2], spec[3]);
        END IF;
    END LOOP;
END $$;
