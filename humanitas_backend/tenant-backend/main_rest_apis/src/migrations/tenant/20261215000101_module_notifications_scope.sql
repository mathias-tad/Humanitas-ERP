-- ==============================================================================
-- Company/branch scope for module notifications (AGENTS.md rule 16).
-- Runs after 20261215000100_module_notification_log.sql and is listed in
-- branch-scope-ordering.spec.ts and branch-scope-coverage.spec.ts.
--
--   Set-up: module_notification_log only remembers which notifications went out (dedupe keys
--   for the whole tenant), so company and branch stay NULL (shared); no trigger.
-- Idempotent.
-- ==============================================================================
DO $$
DECLARE
    t text;
    catalog text[] := ARRAY['module_notification_log'];
BEGIN
    FOREACH t IN ARRAY catalog LOOP
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
    END LOOP;
END $$;
