-- ==============================================================================
-- Company/branch scope for Accounting (AGENTS.md rule 16). Runs after 20261219000100_accounting.sql
-- and is listed in branch-scope-ordering.spec.ts and branch-scope-coverage.spec.ts.
--
--   Set-up: the chart of accounts, journals, settings, default accounts and entry sequences stay
--   NULL (shared by every company) until a company gets its own chart; no trigger.
--   Entries: a journal entry carries the company and branch of the document it records (set by the
--   posting service); a manual entry takes its creator's, else the tenant defaults.
--   Items take their entry's company and branch on insert.
-- Idempotent.
-- ==============================================================================
DO $$
DECLARE
    t text;
    catalog text[] := ARRAY['account_accounts', 'account_journals', 'account_settings', 'account_defaults', 'account_sequences'];
BEGIN
    FOREACH t IN ARRAY catalog LOOP
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
    END LOOP;

    IF to_regclass('public.journal_entries') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_journal_entries_company_id ON journal_entries (company_id);
        CREATE INDEX IF NOT EXISTS idx_journal_entries_branch_id ON journal_entries (branch_id);
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_comp_branch_journal_entries') THEN
            CREATE TRIGGER trg_comp_branch_journal_entries BEFORE INSERT ON journal_entries
                FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch();
        END IF;
    END IF;

    IF to_regclass('public.journal_items') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_journal_items_company_id ON journal_items (company_id);
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inherit_scope_journal_items') THEN
            CREATE TRIGGER trg_inherit_scope_journal_items BEFORE INSERT ON journal_items
                FOR EACH ROW EXECUTE FUNCTION trg_inherit_company_branch('journal_entries', 'entry_id');
        END IF;
    END IF;
END $$;
