-- ==============================================================================
-- Company/branch scope for vendor payment batches (AGENTS.md rule 16): a batch takes the company
-- and branch of its bills (set by the service), else its creator's. Listed in
-- branch-scope-ordering.spec.ts and branch-scope-coverage.spec.ts. Idempotent.
-- ==============================================================================
DO $$
BEGIN
    IF to_regclass('public.vendor_payment_batches') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_vendor_payment_batches_company_id ON vendor_payment_batches (company_id);
        CREATE INDEX IF NOT EXISTS idx_vendor_payment_batches_branch_id ON vendor_payment_batches (branch_id);
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_comp_branch_vendor_payment_batches') THEN
            CREATE TRIGGER trg_comp_branch_vendor_payment_batches BEFORE INSERT ON vendor_payment_batches
                FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch();
        END IF;
    END IF;
END $$;
