-- ==============================================================================
-- Company/branch scope for §31 call_guest_links and call_meetings (rule 16).
-- Listed in branch-scope-ordering.spec.ts and branch-scope-coverage.spec.ts.
-- Idempotent.
-- ==============================================================================
DO $$
DECLARE
    def_comp uuid;
    def_branch uuid;
    t text;
    owned text[] := ARRAY[
        'call_guest_links',
        'call_meetings'
    ];
BEGIN
    IF to_regclass('public.companies') IS NOT NULL THEN
        SELECT id INTO def_comp FROM companies WHERE is_default = true LIMIT 1;
    END IF;
    IF to_regclass('public.branches') IS NOT NULL THEN
        SELECT id INTO def_branch FROM branches WHERE is_default = true LIMIT 1;
    END IF;

    FOREACH t IN ARRAY owned LOOP
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (branch_id)', 'idx_' || t || '_branch_id', t);
        IF def_comp IS NOT NULL THEN
            EXECUTE format('UPDATE %I SET company_id = %L WHERE company_id IS NULL', t, def_comp);
        END IF;
        IF def_branch IS NOT NULL THEN
            EXECUTE format(
                'UPDATE %I x SET branch_id = COALESCE(
                    (SELECT b.id FROM branches b WHERE b.company_id::text = x.company_id::text ORDER BY b.is_default DESC NULLS LAST, b.created_at LIMIT 1),
                    %L
                ) WHERE x.branch_id IS NULL',
                t, def_branch
            );
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_comp_branch_' || t) THEN
            EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch()', 'trg_comp_branch_' || t, t);
        END IF;
    END LOOP;
END $$;
