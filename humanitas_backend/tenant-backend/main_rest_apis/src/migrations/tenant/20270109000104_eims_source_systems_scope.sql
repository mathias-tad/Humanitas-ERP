-- ==============================================================================
-- Company/branch scope for MoR source systems (AGENTS.md rule 16): like eims_settings, set up per
-- company (NULL = the single company) by the API, so no trigger; branch_id says which branch the
-- system serves, not who sees it. Listed in branch-scope-ordering.spec.ts and
-- branch-scope-coverage.spec.ts. Idempotent.
-- ==============================================================================
DO $$
DECLARE
    t text;
    catalog text[] := ARRAY['eims_source_systems'];
BEGIN
    FOREACH t IN ARRAY catalog LOOP
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
    END LOOP;
END $$;
