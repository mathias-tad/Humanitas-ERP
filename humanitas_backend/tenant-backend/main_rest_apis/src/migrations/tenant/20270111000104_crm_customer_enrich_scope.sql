-- Branch scope triggers for the CRM round-5 tables (rule 16, rule 24.29).
-- Owned: crm_feedback (company_id/branch_id from user).
-- Child: crm_related_companies (inherits from contacts.contact_id).

-- ── crm_feedback: owned ─────────────────────────────────────────────────────────
DO $$ BEGIN
IF to_regclass('crm_feedback') IS NOT NULL THEN
  CREATE OR REPLACE FUNCTION trg_set_company_branch_crm_feedback() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
  BEGIN
    IF NEW.company_id IS NULL AND current_setting('app.company_id', true) IS NOT NULL THEN
      NEW.company_id := current_setting('app.company_id', true)::uuid;
    END IF;
    IF NEW.branch_id IS NULL AND current_setting('app.branch_id', true) IS NOT NULL THEN
      NEW.branch_id := current_setting('app.branch_id', true)::uuid;
    END IF;
    RETURN NEW;
  END;
  $fn$;
  DROP TRIGGER IF EXISTS trg_set_company_branch ON crm_feedback;
  CREATE TRIGGER trg_set_company_branch BEFORE INSERT ON crm_feedback
    FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch_crm_feedback();
END IF;
END $$;

-- ── crm_related_companies: child of contacts ────────────────────────────────────
DO $$ BEGIN
IF to_regclass('crm_related_companies') IS NOT NULL THEN
  CREATE OR REPLACE FUNCTION trg_inherit_company_branch_crm_related_companies() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
  BEGIN
    SELECT company_id, branch_id INTO NEW.company_id, NEW.branch_id FROM contacts WHERE id = NEW.contact_id;
    RETURN NEW;
  END;
  $fn$;
  DROP TRIGGER IF EXISTS trg_inherit_company_branch ON crm_related_companies;
  CREATE TRIGGER trg_inherit_company_branch BEFORE INSERT ON crm_related_companies
    FOR EACH ROW EXECUTE FUNCTION trg_inherit_company_branch_crm_related_companies();
END IF;
END $$;
