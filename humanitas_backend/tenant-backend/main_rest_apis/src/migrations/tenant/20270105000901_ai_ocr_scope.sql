-- Stage 12 scope triggers for AI OCR tables.
-- Idempotent — safe to run twice.

-- ocr_scans: owned records (set_company_branch)
DO $t1$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_set_company_branch_ocr_scans') THEN
    CREATE TRIGGER trg_set_company_branch_ocr_scans
      BEFORE INSERT ON account_ocr_scans
      FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch();
  END IF;
END $t1$;

-- ocr_lines: child rows inherit from scan parent
DO $t2$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inherit_company_branch_ocr_lines') THEN
    CREATE TRIGGER trg_inherit_company_branch_ocr_lines
      BEFORE INSERT ON account_ocr_lines
      FOR EACH ROW EXECUTE FUNCTION trg_inherit_company_branch();
  END IF;
END $t2$;
