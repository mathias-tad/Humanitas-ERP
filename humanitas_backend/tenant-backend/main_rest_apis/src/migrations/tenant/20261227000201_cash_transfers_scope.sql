-- ==============================================================================
-- Company/branch scope for internal transfers and petty cash expenses (AGENTS.md rule 16): the
-- company of the accounts' chart (set by the service), else the creator's. Listed in
-- branch-scope-ordering.spec.ts and branch-scope-coverage.spec.ts. Idempotent.
-- ==============================================================================
DO $$
BEGIN
    IF to_regclass('public.account_cash_moves') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_account_cash_moves_company_id ON account_cash_moves (company_id);
        CREATE INDEX IF NOT EXISTS idx_account_cash_moves_branch_id ON account_cash_moves (branch_id);
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_comp_branch_account_cash_moves') THEN
            CREATE TRIGGER trg_comp_branch_account_cash_moves BEFORE INSERT ON account_cash_moves
                FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch();
        END IF;
    END IF;
END $$;
