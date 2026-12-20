-- Scope for 'pos_denomination' (set-up table: NULL = shared by every company / branch).
DO $$
DECLARE
    setup text[] := ARRAY['pos_denomination'];
    t text;
BEGIN
    FOREACH t IN ARRAY setup LOOP
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id) WHERE company_id IS NOT NULL', 'idx_' || t || '_scope_company', t);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (branch_id) WHERE branch_id IS NOT NULL', 'idx_' || t || '_scope_branch', t);
    END LOOP;
END $$;
