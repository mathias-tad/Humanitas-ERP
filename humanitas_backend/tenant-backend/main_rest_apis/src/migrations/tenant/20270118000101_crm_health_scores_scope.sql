-- Company/branch scope for crm_customer_health_scores (AGENTS.md rule 16). Index-only: the
-- service sets company_id and branch_id from the customer when it saves a score. Idempotent.
DO $$
DECLARE
    t text;
    owned text[] := ARRAY['crm_customer_health_scores'];
BEGIN
    FOREACH t IN ARRAY owned LOOP
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (branch_id)', 'idx_' || t || '_branch_id', t);
    END LOOP;
END $$;
