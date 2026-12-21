-- ==============================================================================
-- Company/branch scope for payment follow-up levels and actions (AGENTS.md rule 16): the
-- company of the user who makes them unless the service sets it. Listed in
-- branch-scope-ordering.spec.ts and branch-scope-coverage.spec.ts. Idempotent.
-- ==============================================================================
DO $$
BEGIN
    IF to_regclass('public.account_followup_levels') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_account_followup_levels_company_id ON account_followup_levels (company_id);
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_comp_branch_account_followup_levels') THEN
            CREATE TRIGGER trg_comp_branch_account_followup_levels BEFORE INSERT ON account_followup_levels
                FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch();
        END IF;
    END IF;
    IF to_regclass('public.account_followup_actions') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_account_followup_actions_company_id ON account_followup_actions (company_id);
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_comp_branch_account_followup_actions') THEN
            CREATE TRIGGER trg_comp_branch_account_followup_actions BEFORE INSERT ON account_followup_actions
                FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch();
        END IF;
    END IF;
END $$;
