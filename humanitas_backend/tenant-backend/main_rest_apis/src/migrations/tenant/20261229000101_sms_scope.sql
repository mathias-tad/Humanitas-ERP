-- ==============================================================================
-- Company/branch scope for SMS (AGENTS.md rule 16): the gateway is set once for the tenant
-- (company_id NULL); messages carry the company and branch of what they were sent for, set by the
-- API, so no trigger. Listed in branch-scope-ordering.spec.ts and branch-scope-coverage.spec.ts.
-- Idempotent.
-- ==============================================================================
DO $$
DECLARE
    t text;
    catalog text[] := ARRAY['sms_settings', 'sms_messages'];
BEGIN
    FOREACH t IN ARRAY catalog LOOP
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
    END LOOP;
END $$;
