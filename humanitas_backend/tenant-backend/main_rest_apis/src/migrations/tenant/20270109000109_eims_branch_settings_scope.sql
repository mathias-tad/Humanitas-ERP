-- ==============================================================================
-- Company/branch scope for per-branch e-invoicing settings (AGENTS.md rule 16): set up per company by
-- the API like eims_settings (no trigger); branch_id names the branch the settings are for. Listed in
-- branch-scope-ordering.spec.ts and branch-scope-coverage.spec.ts. Idempotent.
-- ==============================================================================
DO $$
DECLARE
    t text;
    catalog text[] := ARRAY['eims_branch_settings'];
BEGIN
    FOREACH t IN ARRAY catalog LOOP
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
    END LOOP;
END $$;
