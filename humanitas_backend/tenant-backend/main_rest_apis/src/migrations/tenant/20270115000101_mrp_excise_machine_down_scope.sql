-- Branch-scope trigger for mrp_machine_down_events (child of equipment)

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inherit_company_branch_mrp_machine_down_events') THEN
    CREATE OR REPLACE FUNCTION trg_inherit_company_branch_mrp_machine_down_events_fn()
    RETURNS TRIGGER AS $fn$
    DECLARE
      p_company_id UUID; p_branch_id UUID;
      col_company_type TEXT; col_branch_type TEXT;
    BEGIN
      SELECT format_type(a.atttypid, a.atttypmod) INTO col_company_type
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       WHERE c.relname = 'mrp_machine_down_events' AND a.attname = 'company_id';
      SELECT format_type(a.atttypid, a.atttypmod) INTO col_branch_type
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       WHERE c.relname = 'mrp_machine_down_events' AND a.attname = 'branch_id';

      SELECT company_id, branch_id INTO p_company_id, p_branch_id
        FROM mrp_equipment WHERE id = NEW.equipment_id;

      EXECUTE format('SELECT $1::%s', col_company_type) INTO NEW.company_id USING p_company_id;
      EXECUTE format('SELECT $1::%s', col_branch_type)  INTO NEW.branch_id  USING p_branch_id;
      RETURN NEW;
    END; $fn$ LANGUAGE plpgsql;

    CREATE TRIGGER trg_inherit_company_branch_mrp_machine_down_events
      BEFORE INSERT ON mrp_machine_down_events
      FOR EACH ROW WHEN (NEW.company_id IS NULL)
      EXECUTE FUNCTION trg_inherit_company_branch_mrp_machine_down_events_fn();
  END IF;
END $$;
