-- ==============================================================================
-- Migration: 20270103000201_mrp_mps_branch_scope.sql
-- Branch scope triggers for MPS/MRP tables (Stage 2).
-- Runs after 20270103000200_mrp_mps_mrp.sql. Idempotent.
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
        ARRAY['mrp_demand_forecasts',  'created_by'],
        ARRAY['mrp_run_log',           'triggered_by']
    ];
    children text[][] := ARRAY[
        ARRAY['mrp_mps_lines',       'mrp_demand_forecasts', 'product_id'],
        ARRAY['mrp_planned_orders',  'mrp_run_log',          'run_id']
    ];
    all_tables text[];
BEGIN
    SELECT id INTO def_comp FROM companies WHERE is_default = true LIMIT 1;
    SELECT id INTO def_branch FROM branches WHERE is_default = true LIMIT 1;

    all_tables := ARRAY[]::text[];
    FOREACH spec SLICE 1 IN ARRAY owned LOOP all_tables := all_tables || spec[1]; END LOOP;
    FOREACH spec SLICE 1 IN ARRAY children LOOP all_tables := all_tables || spec[1]; END LOOP;
    FOREACH t IN ARRAY all_tables LOOP
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS company_id UUID REFERENCES companies(id) ON DELETE SET NULL', t);
        EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES branches(id) ON DELETE SET NULL', t);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (branch_id)', 'idx_' || t || '_branch_id', t);
    END LOOP;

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

    FOREACH spec SLICE 1 IN ARRAY children LOOP
        t := spec[1];
        IF to_regclass(format('public.%I', t)) IS NULL OR to_regclass(format('public.%I', spec[2])) IS NULL THEN CONTINUE; END IF;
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
END $$;
