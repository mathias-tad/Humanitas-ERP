-- ==============================================================================
-- Company/branch scope for customer messages and document links (AGENTS.md rule 16): they take the
-- company and branch of their document, set by the API, so no trigger. Listed in
-- branch-scope-ordering.spec.ts and branch-scope-coverage.spec.ts. Idempotent.
-- ==============================================================================
DO $$
DECLARE
    t text;
    catalog text[] := ARRAY['document_links', 'customer_message_settings', 'customer_messages'];
BEGIN
    FOREACH t IN ARRAY catalog LOOP
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
    END LOOP;
END $$;
