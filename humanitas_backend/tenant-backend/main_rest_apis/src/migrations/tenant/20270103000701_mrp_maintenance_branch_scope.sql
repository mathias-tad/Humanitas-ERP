-- Branch-scope triggers for Stage 7 plant maintenance tables

-- ── Equipment: setup (shared or company-scoped, inherits from work center if set) ──
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inherit_company_branch_mrp_equipment') THEN
    CREATE OR REPLACE FUNCTION trg_inherit_company_branch_mrp_equipment_fn()
    RETURNS TRIGGER AS $fn$
    DECLARE
      p_company_id UUID; p_branch_id UUID;
      col_company_type TEXT; col_branch_type TEXT;
    BEGIN
      SELECT format_type(a.atttypid, a.atttypmod) INTO col_company_type
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       WHERE c.relname = 'mrp_equipment' AND a.attname = 'company_id';
      SELECT format_type(a.atttypid, a.atttypmod) INTO col_branch_type
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       WHERE c.relname = 'mrp_equipment' AND a.attname = 'branch_id';

      IF NEW.work_center_id IS NOT NULL THEN
        SELECT company_id, branch_id INTO p_company_id, p_branch_id
          FROM mrp_work_centers WHERE id = NEW.work_center_id;
      ELSE
        SELECT company_id, branch_id INTO p_company_id, p_branch_id
          FROM users WHERE id = NEW.created_by;
      END IF;

      EXECUTE format('SELECT $1::%s', col_company_type) INTO NEW.company_id USING p_company_id;
      EXECUTE format('SELECT $1::%s', col_branch_type)  INTO NEW.branch_id  USING p_branch_id;
      RETURN NEW;
    END; $fn$ LANGUAGE plpgsql;

    CREATE TRIGGER trg_inherit_company_branch_mrp_equipment
      BEFORE INSERT ON mrp_equipment
      FOR EACH ROW WHEN (NEW.company_id IS NULL)
      EXECUTE FUNCTION trg_inherit_company_branch_mrp_equipment_fn();
  END IF;
END $$;

-- ── Maintenance Requests: owned by reporter ─────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_set_company_branch_mrp_maintenance_requests') THEN
    CREATE OR REPLACE FUNCTION trg_set_company_branch_mrp_maintenance_requests_fn()
    RETURNS TRIGGER AS $fn$
    DECLARE
      p_company_id UUID; p_branch_id UUID;
      col_company_type TEXT; col_branch_type TEXT;
    BEGIN
      SELECT format_type(a.atttypid, a.atttypmod) INTO col_company_type
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       WHERE c.relname = 'mrp_maintenance_requests' AND a.attname = 'company_id';
      SELECT format_type(a.atttypid, a.atttypmod) INTO col_branch_type
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       WHERE c.relname = 'mrp_maintenance_requests' AND a.attname = 'branch_id';

      SELECT company_id, branch_id INTO p_company_id, p_branch_id
        FROM mrp_equipment WHERE id = NEW.equipment_id;

      EXECUTE format('SELECT $1::%s', col_company_type) INTO NEW.company_id USING p_company_id;
      EXECUTE format('SELECT $1::%s', col_branch_type)  INTO NEW.branch_id  USING p_branch_id;
      RETURN NEW;
    END; $fn$ LANGUAGE plpgsql;

    CREATE TRIGGER trg_set_company_branch_mrp_maintenance_requests
      BEFORE INSERT ON mrp_maintenance_requests
      FOR EACH ROW WHEN (NEW.company_id IS NULL)
      EXECUTE FUNCTION trg_set_company_branch_mrp_maintenance_requests_fn();
  END IF;
END $$;

-- ── Preventive Schedules: inherits from equipment ───────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inherit_company_branch_mrp_preventive_schedules') THEN
    CREATE OR REPLACE FUNCTION trg_inherit_company_branch_mrp_preventive_schedules_fn()
    RETURNS TRIGGER AS $fn$
    DECLARE
      p_company_id UUID; p_branch_id UUID;
      col_company_type TEXT; col_branch_type TEXT;
    BEGIN
      SELECT format_type(a.atttypid, a.atttypmod) INTO col_company_type
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       WHERE c.relname = 'mrp_preventive_schedules' AND a.attname = 'company_id';
      SELECT format_type(a.atttypid, a.atttypmod) INTO col_branch_type
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       WHERE c.relname = 'mrp_preventive_schedules' AND a.attname = 'branch_id';

      SELECT company_id, branch_id INTO p_company_id, p_branch_id
        FROM mrp_equipment WHERE id = NEW.equipment_id;

      EXECUTE format('SELECT $1::%s', col_company_type) INTO NEW.company_id USING p_company_id;
      EXECUTE format('SELECT $1::%s', col_branch_type)  INTO NEW.branch_id  USING p_branch_id;
      RETURN NEW;
    END; $fn$ LANGUAGE plpgsql;

    CREATE TRIGGER trg_inherit_company_branch_mrp_preventive_schedules
      BEFORE INSERT ON mrp_preventive_schedules
      FOR EACH ROW WHEN (NEW.company_id IS NULL)
      EXECUTE FUNCTION trg_inherit_company_branch_mrp_preventive_schedules_fn();
  END IF;
END $$;

-- ── Spare Parts: inherits from equipment ────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inherit_company_branch_mrp_spare_parts') THEN
    CREATE OR REPLACE FUNCTION trg_inherit_company_branch_mrp_spare_parts_fn()
    RETURNS TRIGGER AS $fn$
    DECLARE
      p_company_id UUID; p_branch_id UUID;
      col_company_type TEXT; col_branch_type TEXT;
    BEGIN
      SELECT format_type(a.atttypid, a.atttypmod) INTO col_company_type
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       WHERE c.relname = 'mrp_spare_parts' AND a.attname = 'company_id';
      SELECT format_type(a.atttypid, a.atttypmod) INTO col_branch_type
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       WHERE c.relname = 'mrp_spare_parts' AND a.attname = 'branch_id';

      SELECT company_id, branch_id INTO p_company_id, p_branch_id
        FROM mrp_equipment WHERE id = NEW.equipment_id;

      EXECUTE format('SELECT $1::%s', col_company_type) INTO NEW.company_id USING p_company_id;
      EXECUTE format('SELECT $1::%s', col_branch_type)  INTO NEW.branch_id  USING p_branch_id;
      RETURN NEW;
    END; $fn$ LANGUAGE plpgsql;

    CREATE TRIGGER trg_inherit_company_branch_mrp_spare_parts
      BEFORE INSERT ON mrp_spare_parts
      FOR EACH ROW WHEN (NEW.company_id IS NULL)
      EXECUTE FUNCTION trg_inherit_company_branch_mrp_spare_parts_fn();
  END IF;
END $$;

-- ── OEE Snapshots: inherits from equipment ──────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inherit_company_branch_mrp_oee_snapshots') THEN
    CREATE OR REPLACE FUNCTION trg_inherit_company_branch_mrp_oee_snapshots_fn()
    RETURNS TRIGGER AS $fn$
    DECLARE
      p_company_id UUID; p_branch_id UUID;
      col_company_type TEXT; col_branch_type TEXT;
    BEGIN
      SELECT format_type(a.atttypid, a.atttypmod) INTO col_company_type
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       WHERE c.relname = 'mrp_oee_snapshots' AND a.attname = 'company_id';
      SELECT format_type(a.atttypid, a.atttypmod) INTO col_branch_type
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       WHERE c.relname = 'mrp_oee_snapshots' AND a.attname = 'branch_id';

      SELECT company_id, branch_id INTO p_company_id, p_branch_id
        FROM mrp_equipment WHERE id = NEW.equipment_id;

      EXECUTE format('SELECT $1::%s', col_company_type) INTO NEW.company_id USING p_company_id;
      EXECUTE format('SELECT $1::%s', col_branch_type)  INTO NEW.branch_id  USING p_branch_id;
      RETURN NEW;
    END; $fn$ LANGUAGE plpgsql;

    CREATE TRIGGER trg_inherit_company_branch_mrp_oee_snapshots
      BEFORE INSERT ON mrp_oee_snapshots
      FOR EACH ROW WHEN (NEW.company_id IS NULL)
      EXECUTE FUNCTION trg_inherit_company_branch_mrp_oee_snapshots_fn();
  END IF;
END $$;
