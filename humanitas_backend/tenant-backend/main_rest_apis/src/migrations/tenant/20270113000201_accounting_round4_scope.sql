-- Company/branch scope for the round-4 Accounting tables (AGENTS.md rule 16). Idempotent.
-- account_fleet_bridge_mappings is a catalog/set-up table (NULL = shared by every company/branch).
DO $$
DECLARE
    t text;
    catalog text[] := ARRAY['account_fleet_bridge_mappings'];
BEGIN
    FOREACH t IN ARRAY catalog LOOP
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
    END LOOP;
END $$;
