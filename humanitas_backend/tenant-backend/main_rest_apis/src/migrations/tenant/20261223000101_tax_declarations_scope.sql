-- ==============================================================================
-- Company/branch scope for tax declarations (AGENTS.md rule 16): the company of the user who
-- makes it unless the service sets it. Listed in branch-scope-ordering.spec.ts and
-- branch-scope-coverage.spec.ts. Idempotent.
-- ==============================================================================
DO $$
BEGIN
    IF to_regclass('public.tax_declarations') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_tax_declarations_company_id ON tax_declarations (company_id);
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_comp_branch_tax_declarations') THEN
            CREATE TRIGGER trg_comp_branch_tax_declarations BEFORE INSERT ON tax_declarations
                FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch();
        END IF;
    END IF;
END $$;
