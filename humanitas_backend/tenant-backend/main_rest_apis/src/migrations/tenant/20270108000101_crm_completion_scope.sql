-- Branch scope triggers for the new CRM tables (rule 16, rule 24.29).
-- Owned tables: crm_routing_rules, crm_web_forms, crm_teams, crm_territories,
--   crm_targets, crm_commission_rates, crm_complaints, crm_settings, crm_automations.
-- Child tables: crm_team_members, crm_deal_splits, crm_stage_history, crm_web_form_submissions.

-- ── Owned: set company_id/branch_id from the creating user ────────────────────
DO $$ BEGIN
IF to_regclass('crm_routing_rules') IS NOT NULL THEN
  -- The scope triggers copy the pattern from existing scope migrations.
  -- They use format_type to cast to the column's own type (rule 24.29).

  CREATE OR REPLACE FUNCTION trg_set_company_branch_crm_routing_rules() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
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
  DROP TRIGGER IF EXISTS trg_set_company_branch ON crm_routing_rules;
  CREATE TRIGGER trg_set_company_branch BEFORE INSERT ON crm_routing_rules
    FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch_crm_routing_rules();
END IF;
END $$;

DO $$ BEGIN
IF to_regclass('crm_web_forms') IS NOT NULL THEN
  CREATE OR REPLACE FUNCTION trg_set_company_branch_crm_web_forms() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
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
  DROP TRIGGER IF EXISTS trg_set_company_branch ON crm_web_forms;
  CREATE TRIGGER trg_set_company_branch BEFORE INSERT ON crm_web_forms
    FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch_crm_web_forms();
END IF;
END $$;

DO $$ BEGIN
IF to_regclass('crm_teams') IS NOT NULL THEN
  CREATE OR REPLACE FUNCTION trg_set_company_branch_crm_teams() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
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
  DROP TRIGGER IF EXISTS trg_set_company_branch ON crm_teams;
  CREATE TRIGGER trg_set_company_branch BEFORE INSERT ON crm_teams
    FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch_crm_teams();
END IF;
END $$;

DO $$ BEGIN
IF to_regclass('crm_territories') IS NOT NULL THEN
  CREATE OR REPLACE FUNCTION trg_set_company_branch_crm_territories() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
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
  DROP TRIGGER IF EXISTS trg_set_company_branch ON crm_territories;
  CREATE TRIGGER trg_set_company_branch BEFORE INSERT ON crm_territories
    FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch_crm_territories();
END IF;
END $$;

DO $$ BEGIN
IF to_regclass('crm_targets') IS NOT NULL THEN
  CREATE OR REPLACE FUNCTION trg_set_company_branch_crm_targets() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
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
  DROP TRIGGER IF EXISTS trg_set_company_branch ON crm_targets;
  CREATE TRIGGER trg_set_company_branch BEFORE INSERT ON crm_targets
    FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch_crm_targets();
END IF;
END $$;

DO $$ BEGIN
IF to_regclass('crm_complaints') IS NOT NULL THEN
  CREATE OR REPLACE FUNCTION trg_set_company_branch_crm_complaints() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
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
  DROP TRIGGER IF EXISTS trg_set_company_branch ON crm_complaints;
  CREATE TRIGGER trg_set_company_branch BEFORE INSERT ON crm_complaints
    FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch_crm_complaints();
END IF;
END $$;

DO $$ BEGIN
IF to_regclass('crm_settings') IS NOT NULL THEN
  CREATE OR REPLACE FUNCTION trg_set_company_branch_crm_settings() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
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
  DROP TRIGGER IF EXISTS trg_set_company_branch ON crm_settings;
  CREATE TRIGGER trg_set_company_branch BEFORE INSERT ON crm_settings
    FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch_crm_settings();
END IF;
END $$;

DO $$ BEGIN
IF to_regclass('crm_automations') IS NOT NULL THEN
  CREATE OR REPLACE FUNCTION trg_set_company_branch_crm_automations() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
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
  DROP TRIGGER IF EXISTS trg_set_company_branch ON crm_automations;
  CREATE TRIGGER trg_set_company_branch BEFORE INSERT ON crm_automations
    FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch_crm_automations();
END IF;
END $$;

-- ── Child: inherit company_id/branch_id from parent ───────────────────────────
DO $$ BEGIN
IF to_regclass('crm_team_members') IS NOT NULL THEN
  CREATE OR REPLACE FUNCTION trg_inherit_company_branch_crm_team_members() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
  BEGIN
    SELECT company_id, branch_id INTO NEW.company_id, NEW.branch_id FROM crm_teams WHERE id = NEW.team_id;
    RETURN NEW;
  END;
  $fn$;
  DROP TRIGGER IF EXISTS trg_inherit_company_branch ON crm_team_members;
  CREATE TRIGGER trg_inherit_company_branch BEFORE INSERT ON crm_team_members
    FOR EACH ROW EXECUTE FUNCTION trg_inherit_company_branch_crm_team_members();
END IF;
END $$;

DO $$ BEGIN
IF to_regclass('crm_deal_splits') IS NOT NULL THEN
  CREATE OR REPLACE FUNCTION trg_inherit_company_branch_crm_deal_splits() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
  BEGIN
    SELECT company_id, branch_id INTO NEW.company_id, NEW.branch_id FROM crm_opportunities WHERE id = NEW.opportunity_id;
    RETURN NEW;
  END;
  $fn$;
  DROP TRIGGER IF EXISTS trg_inherit_company_branch ON crm_deal_splits;
  CREATE TRIGGER trg_inherit_company_branch BEFORE INSERT ON crm_deal_splits
    FOR EACH ROW EXECUTE FUNCTION trg_inherit_company_branch_crm_deal_splits();
END IF;
END $$;

DO $$ BEGIN
IF to_regclass('crm_stage_history') IS NOT NULL THEN
  CREATE OR REPLACE FUNCTION trg_inherit_company_branch_crm_stage_history() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
  BEGIN
    SELECT company_id, branch_id INTO NEW.company_id, NEW.branch_id FROM crm_opportunities WHERE id = NEW.opportunity_id;
    RETURN NEW;
  END;
  $fn$;
  DROP TRIGGER IF EXISTS trg_inherit_company_branch ON crm_stage_history;
  CREATE TRIGGER trg_inherit_company_branch BEFORE INSERT ON crm_stage_history
    FOR EACH ROW EXECUTE FUNCTION trg_inherit_company_branch_crm_stage_history();
END IF;
END $$;

-- Commission rates: owned by company/branch of the person.
DO $$ BEGIN
IF to_regclass('crm_commission_rates') IS NOT NULL THEN
  CREATE OR REPLACE FUNCTION trg_set_company_branch_crm_commission_rates() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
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
  DROP TRIGGER IF EXISTS trg_set_company_branch ON crm_commission_rates;
  CREATE TRIGGER trg_set_company_branch BEFORE INSERT ON crm_commission_rates
    FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch_crm_commission_rates();
END IF;
END $$;

-- Web-form submissions take the company and branch of their form.
DO $$
BEGIN
  IF to_regclass('crm_web_form_submissions') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inherit_scope_crm_web_form_submissions') THEN
    CREATE TRIGGER trg_inherit_scope_crm_web_form_submissions BEFORE INSERT ON crm_web_form_submissions
      FOR EACH ROW EXECUTE FUNCTION trg_inherit_company_branch('crm_web_forms', 'form_id');
  END IF;
END $$;
