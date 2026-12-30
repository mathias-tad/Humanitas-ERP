-- ==============================================================================
-- Company/branch scope for the new accounting tables (AGENTS.md rule 16).
-- Runs after 20270105000100_accounting_coa_hierarchy.sql.
-- Set-up tables: fiscal periods, recurring entries use NULL = shared.
-- Child tables: recurring lines inherit from their parent; attachments from their entry.
-- Audit log: owned (set by trigger from user).
-- Idempotent.
-- ==============================================================================
DO $$
DECLARE
    t text;
    setup_tables text[] := ARRAY['account_fiscal_periods', 'account_recurring_entries'];
BEGIN
    FOREACH t IN ARRAY setup_tables LOOP
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
    END LOOP;

    -- Recurring lines inherit scope from their parent recurring entry.
    IF to_regclass('public.account_recurring_lines') IS NOT NULL THEN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'account_recurring_lines' AND column_name = 'company_id') THEN
            ALTER TABLE account_recurring_lines ADD COLUMN company_id UUID REFERENCES companies(id) ON DELETE CASCADE;
            ALTER TABLE account_recurring_lines ADD COLUMN branch_id UUID REFERENCES branches(id) ON DELETE SET NULL;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inherit_scope_recurring_lines') THEN
            CREATE TRIGGER trg_inherit_scope_recurring_lines BEFORE INSERT ON account_recurring_lines
                FOR EACH ROW EXECUTE FUNCTION trg_inherit_company_branch('account_recurring_entries', 'recurring_id');
        END IF;
    END IF;

    -- Entry attachments inherit scope from their journal entry.
    IF to_regclass('public.account_entry_attachments') IS NOT NULL THEN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'account_entry_attachments' AND column_name = 'company_id') THEN
            ALTER TABLE account_entry_attachments ADD COLUMN company_id UUID REFERENCES companies(id) ON DELETE CASCADE;
            ALTER TABLE account_entry_attachments ADD COLUMN branch_id UUID REFERENCES branches(id) ON DELETE SET NULL;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inherit_scope_entry_attachments') THEN
            CREATE TRIGGER trg_inherit_scope_entry_attachments BEFORE INSERT ON account_entry_attachments
                FOR EACH ROW EXECUTE FUNCTION trg_inherit_company_branch('journal_entries', 'entry_id');
        END IF;
    END IF;

    -- Audit log: owned records.
    IF to_regclass('public.account_audit_log') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_account_audit_log_company_id ON account_audit_log (company_id);
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_comp_branch_account_audit_log') THEN
            CREATE TRIGGER trg_comp_branch_account_audit_log BEFORE INSERT ON account_audit_log
                FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch();
        END IF;
    END IF;
END $$;
