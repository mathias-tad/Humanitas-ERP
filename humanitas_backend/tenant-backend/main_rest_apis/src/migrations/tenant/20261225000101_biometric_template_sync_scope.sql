-- ==============================================================================
-- Company/branch scope for template deliveries (AGENTS.md rule 16): a delivery takes the company
-- and branch of the terminal it goes to. Runs after 20261225000100_biometric_template_sync.sql and
-- is listed in branch-scope-ordering.spec.ts and branch-scope-coverage.spec.ts. Idempotent.
-- ==============================================================================
DO $$
BEGIN
    IF to_regclass('public.biometric_template_deliveries') IS NOT NULL THEN
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inherit_scope_biometric_template_deliveries') THEN
            CREATE TRIGGER trg_inherit_scope_biometric_template_deliveries BEFORE INSERT ON biometric_template_deliveries
                FOR EACH ROW EXECUTE FUNCTION trg_inherit_company_branch('biometric_devices', 'device_id');
        END IF;
    END IF;
END $$;
