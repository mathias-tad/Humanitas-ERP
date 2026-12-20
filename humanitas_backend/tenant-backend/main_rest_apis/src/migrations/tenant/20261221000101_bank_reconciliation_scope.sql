-- ==============================================================================
-- Company/branch scope for bank reconciliation (AGENTS.md rule 16). Runs after
-- 20261221000100_bank_reconciliation.sql and is listed in branch-scope-ordering.spec.ts and
-- branch-scope-coverage.spec.ts.
--
--   Statements: the company and branch of the user who creates them (else the tenant defaults),
--   unless the service sets them (the journal's company).
--   Lines take their statement's; matches take their line's.
-- Idempotent.
-- ==============================================================================
DO $$
BEGIN
    IF to_regclass('public.bank_statements') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_bank_statements_company_id ON bank_statements (company_id);
        CREATE INDEX IF NOT EXISTS idx_bank_statements_branch_id ON bank_statements (branch_id);
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_comp_branch_bank_statements') THEN
            CREATE TRIGGER trg_comp_branch_bank_statements BEFORE INSERT ON bank_statements
                FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch();
        END IF;
    END IF;

    IF to_regclass('public.bank_statement_lines') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_bank_statement_lines_company_id ON bank_statement_lines (company_id);
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inherit_scope_bank_statement_lines') THEN
            CREATE TRIGGER trg_inherit_scope_bank_statement_lines BEFORE INSERT ON bank_statement_lines
                FOR EACH ROW EXECUTE FUNCTION trg_inherit_company_branch('bank_statements', 'statement_id');
        END IF;
    END IF;

    IF to_regclass('public.bank_reconciliations') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_bank_reconciliations_company_id ON bank_reconciliations (company_id);
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inherit_scope_bank_reconciliations') THEN
            CREATE TRIGGER trg_inherit_scope_bank_reconciliations BEFORE INSERT ON bank_reconciliations
                FOR EACH ROW EXECUTE FUNCTION trg_inherit_company_branch('bank_statement_lines', 'line_id');
        END IF;
    END IF;
END $$;
