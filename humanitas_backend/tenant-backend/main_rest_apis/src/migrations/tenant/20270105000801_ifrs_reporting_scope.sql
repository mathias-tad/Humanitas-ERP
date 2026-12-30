-- Stage 11 scope triggers for IFRS reporting tables.
-- Idempotent — safe to run twice.

-- reporting_frameworks: owned by company (set_company_branch)
DO $t1$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_set_company_branch_reporting_frameworks') THEN
    CREATE TRIGGER trg_set_company_branch_reporting_frameworks
      BEFORE INSERT ON account_reporting_frameworks
      FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch();
  END IF;
END $t1$;

-- statement_lines: catalog rows, use set_company_branch (NULL = shared)
DO $t2$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_set_company_branch_statement_lines') THEN
    CREATE TRIGGER trg_set_company_branch_statement_lines
      BEFORE INSERT ON account_statement_lines
      FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch();
  END IF;
END $t2$;

-- statement_mappings: set_company_branch (NULL = shared)
DO $t3$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_set_company_branch_statement_mappings') THEN
    CREATE TRIGGER trg_set_company_branch_statement_mappings
      BEFORE INSERT ON account_statement_mappings
      FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch();
  END IF;
END $t3$;

-- ifrs_notes: set_company_branch
DO $t4$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_set_company_branch_ifrs_notes') THEN
    CREATE TRIGGER trg_set_company_branch_ifrs_notes
      BEFORE INSERT ON account_ifrs_notes
      FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch();
  END IF;
END $t4$;
