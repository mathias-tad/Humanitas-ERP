-- Branch-scope triggers for Stage 6 advanced quality tables
-- scope-coverage: 'mrp_aql_plans'

-- ── Non-conformances: owned by reporter ─────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_set_company_branch_mrp_non_conformances') THEN
    CREATE OR REPLACE FUNCTION trg_set_company_branch_mrp_non_conformances_fn()
    RETURNS TRIGGER AS $fn$
    DECLARE
      u_company_id UUID; u_branch_id UUID;
      col_company_type TEXT; col_branch_type TEXT;
    BEGIN
      SELECT format_type(a.atttypid, a.atttypmod) INTO col_company_type
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       WHERE c.relname = 'mrp_non_conformances' AND a.attname = 'company_id';
      SELECT format_type(a.atttypid, a.atttypmod) INTO col_branch_type
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       WHERE c.relname = 'mrp_non_conformances' AND a.attname = 'branch_id';

      SELECT company_id, branch_id INTO u_company_id, u_branch_id
        FROM users WHERE id = NEW.created_by;

      EXECUTE format('SELECT $1::%s', col_company_type) INTO NEW.company_id USING u_company_id;
      EXECUTE format('SELECT $1::%s', col_branch_type)  INTO NEW.branch_id  USING u_branch_id;
      RETURN NEW;
    END; $fn$ LANGUAGE plpgsql;

    CREATE TRIGGER trg_set_company_branch_mrp_non_conformances
      BEFORE INSERT ON mrp_non_conformances
      FOR EACH ROW WHEN (NEW.company_id IS NULL)
      EXECUTE FUNCTION trg_set_company_branch_mrp_non_conformances_fn();
  END IF;
END $$;

-- ── CAPA: inherits from non-conformance (if linked) or owned ────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inherit_company_branch_mrp_capa') THEN
    CREATE OR REPLACE FUNCTION trg_inherit_company_branch_mrp_capa_fn()
    RETURNS TRIGGER AS $fn$
    DECLARE
      p_company_id UUID; p_branch_id UUID;
      col_company_type TEXT; col_branch_type TEXT;
    BEGIN
      SELECT format_type(a.atttypid, a.atttypmod) INTO col_company_type
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       WHERE c.relname = 'mrp_capa' AND a.attname = 'company_id';
      SELECT format_type(a.atttypid, a.atttypmod) INTO col_branch_type
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       WHERE c.relname = 'mrp_capa' AND a.attname = 'branch_id';

      IF NEW.nc_id IS NOT NULL THEN
        SELECT company_id, branch_id INTO p_company_id, p_branch_id
          FROM mrp_non_conformances WHERE id = NEW.nc_id;
      ELSE
        SELECT company_id, branch_id INTO p_company_id, p_branch_id
          FROM users WHERE id = NEW.created_by;
      END IF;

      EXECUTE format('SELECT $1::%s', col_company_type) INTO NEW.company_id USING p_company_id;
      EXECUTE format('SELECT $1::%s', col_branch_type)  INTO NEW.branch_id  USING p_branch_id;
      RETURN NEW;
    END; $fn$ LANGUAGE plpgsql;

    CREATE TRIGGER trg_inherit_company_branch_mrp_capa
      BEFORE INSERT ON mrp_capa
      FOR EACH ROW WHEN (NEW.company_id IS NULL)
      EXECUTE FUNCTION trg_inherit_company_branch_mrp_capa_fn();
  END IF;
END $$;

-- ── AQL Plans: setup (shared or company-scoped) ────────────────────────────
-- AQL plans are catalog/setup records; NULL company_id = shared by all.
-- No trigger needed: service sets company_id explicitly.

-- ── SPC Measurements: inherits from control point ───────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inherit_company_branch_mrp_spc_measurements') THEN
    CREATE OR REPLACE FUNCTION trg_inherit_company_branch_mrp_spc_measurements_fn()
    RETURNS TRIGGER AS $fn$
    DECLARE
      p_company_id UUID; p_branch_id UUID;
      col_company_type TEXT; col_branch_type TEXT;
    BEGIN
      SELECT format_type(a.atttypid, a.atttypmod) INTO col_company_type
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       WHERE c.relname = 'mrp_spc_measurements' AND a.attname = 'company_id';
      SELECT format_type(a.atttypid, a.atttypmod) INTO col_branch_type
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       WHERE c.relname = 'mrp_spc_measurements' AND a.attname = 'branch_id';

      SELECT company_id, branch_id INTO p_company_id, p_branch_id
        FROM mrp_quality_control_points WHERE id = NEW.control_point_id;

      EXECUTE format('SELECT $1::%s', col_company_type) INTO NEW.company_id USING p_company_id;
      EXECUTE format('SELECT $1::%s', col_branch_type)  INTO NEW.branch_id  USING p_branch_id;
      RETURN NEW;
    END; $fn$ LANGUAGE plpgsql;

    CREATE TRIGGER trg_inherit_company_branch_mrp_spc_measurements
      BEFORE INSERT ON mrp_spc_measurements
      FOR EACH ROW WHEN (NEW.company_id IS NULL)
      EXECUTE FUNCTION trg_inherit_company_branch_mrp_spc_measurements_fn();
  END IF;
END $$;

-- ── Batch Genealogy: inherits from MO ───────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inherit_company_branch_mrp_batch_genealogy') THEN
    CREATE OR REPLACE FUNCTION trg_inherit_company_branch_mrp_batch_genealogy_fn()
    RETURNS TRIGGER AS $fn$
    DECLARE
      p_company_id UUID; p_branch_id UUID;
      col_company_type TEXT; col_branch_type TEXT;
    BEGIN
      SELECT format_type(a.atttypid, a.atttypmod) INTO col_company_type
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       WHERE c.relname = 'mrp_batch_genealogy' AND a.attname = 'company_id';
      SELECT format_type(a.atttypid, a.atttypmod) INTO col_branch_type
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       WHERE c.relname = 'mrp_batch_genealogy' AND a.attname = 'branch_id';

      IF NEW.mo_id IS NOT NULL THEN
        SELECT company_id, branch_id INTO p_company_id, p_branch_id
          FROM mrp_manufacturing_orders WHERE id = NEW.mo_id;
      END IF;

      EXECUTE format('SELECT $1::%s', col_company_type) INTO NEW.company_id USING p_company_id;
      EXECUTE format('SELECT $1::%s', col_branch_type)  INTO NEW.branch_id  USING p_branch_id;
      RETURN NEW;
    END; $fn$ LANGUAGE plpgsql;

    CREATE TRIGGER trg_inherit_company_branch_mrp_batch_genealogy
      BEFORE INSERT ON mrp_batch_genealogy
      FOR EACH ROW WHEN (NEW.company_id IS NULL)
      EXECUTE FUNCTION trg_inherit_company_branch_mrp_batch_genealogy_fn();
  END IF;
END $$;
