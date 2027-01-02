-- Company/branch scope indexes for inventory_landed_cost_adjustments (rule 16).
-- The table and its trigger come from Purchasing round 3; this migration adds an
-- index the stock-account bridge uses. Index-only, no trigger. Idempotent.
DO $$
DECLARE
    t text;
    idx_tables text[] := ARRAY['inventory_landed_cost_adjustments'];
BEGIN
    FOREACH t IN ARRAY idx_tables LOOP
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
    END LOOP;
END $$;
