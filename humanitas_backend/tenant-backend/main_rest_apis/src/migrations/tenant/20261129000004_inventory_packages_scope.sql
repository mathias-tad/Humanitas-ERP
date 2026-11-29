-- ==============================================================================
-- Company/branch scope for packages (rule 16). A scope migration only wires tables that already
-- exist, so this runs after 20261129000003_inventory_packages.sql creates inventory_packages, and
-- is listed in branch-scope-ordering.spec.ts. A package is a root document like a transfer: it
-- takes its creator's company and branch. Idempotent.
-- ==============================================================================
-- Company/branch scope (rule 16): a package is a root document like a transfer.
DO $$
DECLARE
    def_comp uuid;
    def_branch uuid;
    t text;
    owned text[] := ARRAY['inventory_packages'];
BEGIN
    SELECT id INTO def_comp FROM companies WHERE is_default = true LIMIT 1;
    SELECT id INTO def_branch FROM branches WHERE is_default = true LIMIT 1;
    FOREACH t IN ARRAY owned LOOP
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS company_id UUID REFERENCES companies(id) ON DELETE SET NULL', t);
        EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES branches(id) ON DELETE SET NULL', t);
        IF def_comp IS NOT NULL THEN
            EXECUTE format('UPDATE %I SET company_id = %L WHERE company_id IS NULL', t, def_comp);
        END IF;
        IF def_branch IS NOT NULL THEN
            EXECUTE format('UPDATE %I x SET branch_id = COALESCE(
                  (SELECT b.id FROM branches b WHERE b.company_id = x.company_id ORDER BY b.is_default DESC NULLS LAST, b.created_at LIMIT 1), %L)
                WHERE x.branch_id IS NULL', t, def_branch);
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_comp_branch_' || t) THEN
            EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch()', 'trg_comp_branch_' || t, t);
        END IF;
    END LOOP;
END $$;
