-- ==============================================================================
-- Migration: 20270101000101_manufacturing_branch_scope.sql
-- Branch scope triggers for Manufacturing (AGENTS.md rule 16, featureslist §38).
-- Runs after 20270101000100_manufacturing_core.sql creates the tables. Idempotent.
-- Uses the shared trigger functions from 20261127000003_branch_scope_runtime_tables.sql:
--   trg_set_company_branch        — owned records get the creator's company and branch
--   trg_inherit_company_branch    — child rows inherit their parent's scope
--   trg_cascade_company_branch    — child rows follow when the parent's scope changes
-- Compares as text and casts to the column's own type (rule 24.29).
-- ==============================================================================

DO $$
DECLARE
    def_comp uuid;
    def_branch uuid;
    t text;
    spec text[];
    ct text;
    bt text;
    owned text[][] := ARRAY[
        ARRAY['mrp_work_centers',           'created_by'],
        ARRAY['mrp_boms',                   'created_by'],
        ARRAY['mrp_manufacturing_orders',   'created_by'],
        ARRAY['mrp_scrap_orders',           'created_by'],
        ARRAY['mrp_unbuild_orders',         'created_by'],
        ARRAY['mrp_quality_control_points', 'created_by']
    ];
    children text[][] := ARRAY[
        ARRAY['mrp_bom_lines',              'mrp_boms',                     'bom_id'],
        ARRAY['mrp_bom_operations',          'mrp_boms',                     'bom_id'],
        ARRAY['mrp_consume_lines',           'mrp_manufacturing_orders',     'mo_id'],
        ARRAY['mrp_produce_lines',           'mrp_manufacturing_orders',     'mo_id'],
        ARRAY['mrp_work_orders',             'mrp_manufacturing_orders',     'mo_id'],
        ARRAY['mrp_work_order_time_logs',    'mrp_work_orders',              'work_order_id'],
        ARRAY['mrp_quality_checks',          'mrp_manufacturing_orders',     'mo_id'],
        ARRAY['mrp_purchase_suggestions',    'mrp_manufacturing_orders',     'mo_id']
    ];
    catalog text[] := ARRAY['mrp_settings'];
    all_tables text[];
BEGIN
    SELECT id INTO def_comp FROM companies WHERE is_default = true LIMIT 1;
    SELECT id INTO def_branch FROM branches WHERE is_default = true LIMIT 1;

    -- Ensure columns and indexes exist on every table.
    all_tables := catalog;
    FOREACH spec SLICE 1 IN ARRAY owned LOOP all_tables := all_tables || spec[1]; END LOOP;
    FOREACH spec SLICE 1 IN ARRAY children LOOP all_tables := all_tables || spec[1]; END LOOP;
    FOREACH t IN ARRAY all_tables LOOP
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS company_id UUID REFERENCES companies(id) ON DELETE SET NULL', t);
        EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES branches(id) ON DELETE SET NULL', t);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (branch_id)', 'idx_' || t || '_branch_id', t);
    END LOOP;

    -- 1. Owned records: creator's company and branch.
    FOREACH spec SLICE 1 IN ARRAY owned LOOP
        t := spec[1];
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        SELECT format_type(a.atttypid, a.atttypmod) INTO ct FROM pg_attribute a
         WHERE a.attrelid = to_regclass(format('public.%I', t)) AND a.attname = 'company_id' AND NOT a.attisdropped;
        SELECT format_type(a.atttypid, a.atttypmod) INTO bt FROM pg_attribute a
         WHERE a.attrelid = to_regclass(format('public.%I', t)) AND a.attname = 'branch_id' AND NOT a.attisdropped;
        IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = t AND column_name = spec[2]) THEN
            EXECUTE format(
                'UPDATE %I x SET company_id = COALESCE(x.company_id, u.company_id::%s),
                        branch_id = COALESCE(x.branch_id, CASE WHEN x.company_id IS NULL OR x.company_id::text IS NOT DISTINCT FROM u.company_id::text THEN u.branch_id::%s END)
                   FROM users u WHERE u.id::text = x.%I::text AND (x.company_id IS NULL OR x.branch_id IS NULL)', t, ct, bt, spec[2]);
        END IF;
        IF def_comp IS NOT NULL THEN EXECUTE format('UPDATE %I SET company_id = %L WHERE company_id IS NULL', t, def_comp); END IF;
        IF def_branch IS NOT NULL THEN
            EXECUTE format('UPDATE %I x SET branch_id = COALESCE(
                  (SELECT b.id::%s FROM branches b WHERE b.company_id::text = x.company_id::text ORDER BY b.is_default DESC NULLS LAST, b.created_at LIMIT 1), %L)
                WHERE x.branch_id IS NULL', t, bt, def_branch);
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_comp_branch_' || t) THEN
            EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch()', 'trg_comp_branch_' || t, t);
        END IF;
    END LOOP;

    -- 2. Child rows: inherit and cascade parent's scope.
    FOREACH spec SLICE 1 IN ARRAY children LOOP
        t := spec[1];
        IF to_regclass(format('public.%I', t)) IS NULL OR to_regclass(format('public.%I', spec[2])) IS NULL THEN CONTINUE; END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = spec[2] AND column_name = 'branch_id') THEN CONTINUE; END IF;
        SELECT format_type(a.atttypid, a.atttypmod) INTO ct FROM pg_attribute a
         WHERE a.attrelid = to_regclass(format('public.%I', t)) AND a.attname = 'company_id' AND NOT a.attisdropped;
        SELECT format_type(a.atttypid, a.atttypmod) INTO bt FROM pg_attribute a
         WHERE a.attrelid = to_regclass(format('public.%I', t)) AND a.attname = 'branch_id' AND NOT a.attisdropped;
        EXECUTE format(
            'UPDATE %I c SET company_id = COALESCE(c.company_id, p.company_id::%s), branch_id = COALESCE(c.branch_id, p.branch_id::%s)
               FROM %I p WHERE p.id::text = c.%I::text AND (c.company_id IS NULL OR c.branch_id IS NULL)', t, ct, bt, spec[2], spec[3]);
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inherit_scope_' || t) THEN
            EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION trg_inherit_company_branch(%L, %L)',
                'trg_inherit_scope_' || t, t, spec[2], spec[3]);
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_cascade_scope_' || t) THEN
            EXECUTE format('CREATE TRIGGER %I AFTER UPDATE OF company_id, branch_id ON %I FOR EACH ROW EXECUTE FUNCTION trg_cascade_company_branch(%L, %L)',
                'trg_cascade_scope_' || t, spec[2], t, spec[3]);
        END IF;
    END LOOP;
    -- 3. mrp_settings keeps NULL (shared) until someone limits it.
END $$;
