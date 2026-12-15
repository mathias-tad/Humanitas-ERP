-- ==============================================================================
-- Company/branch scope for vendor bills (AGENTS.md rule 16). Runs after
-- 20261213000600_vendor_bills.sql and is listed in branch-scope-ordering.spec.ts and
-- branch-scope-coverage.spec.ts in both repos.
--
--   1. Root documents: a bill takes its creator's company and branch, else the tenant defaults
--      (a bill made from a purchase order is given the order's).
--   2. Child rows: a bill line and a payment take their bill's company and branch, on insert and
--      whenever the bill moves. Scope values are compared and copied as text, cast to uuid (rule 24.29).
-- Bill numbers use invoice_sequences, already scoped. Idempotent.
-- ==============================================================================
DO $$
DECLARE
    def_comp uuid;
    def_branch uuid;
    t text;
    spec text[];
    owned text[] := ARRAY['vendor_bills'];
    children text[][] := ARRAY[
        ARRAY['vendor_bill_lines',    'vendor_bills', 'bill_id'],
        ARRAY['vendor_bill_payments', 'vendor_bills', 'bill_id']
    ];
    -- Set-up lists keep NULL (shared) until someone limits them: no trigger.
    catalog text[] := ARRAY[]::text[];
BEGIN
    SELECT id INTO def_comp FROM companies WHERE is_default = true LIMIT 1;
    SELECT id INTO def_branch FROM branches WHERE is_default = true LIMIT 1;

    FOREACH t IN ARRAY catalog LOOP
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
    END LOOP;

    -- 1. Root documents.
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

    -- 2. Child rows follow their order.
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
