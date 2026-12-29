-- ==============================================================================
-- Company/branch scope for VoIP v2 tables (AGENTS.md rule 16).
-- Listed in branch-scope-ordering.spec.ts and branch-scope-coverage.spec.ts.
-- Idempotent.
-- ==============================================================================
DO $$
DECLARE
    def_comp uuid;
    def_branch uuid;
    t text;
    spec text[];
    owned text[] := ARRAY[
        'voip_companion_pairings',
        'voip_ivrs',
        'voip_voicemails',
        'voip_lcr_routes',
        'voip_wrap_up_codes',
        'voip_dnc_list',
        'voip_campaigns'
    ];
    children text[][] := ARRAY[
        ARRAY['voip_campaign_leads', 'voip_campaigns', 'campaign_id']
    ];
BEGIN
    IF to_regclass('public.companies') IS NOT NULL THEN
        SELECT id INTO def_comp FROM companies WHERE is_default = true LIMIT 1;
    END IF;
    IF to_regclass('public.branches') IS NOT NULL THEN
        SELECT id INTO def_branch FROM branches WHERE is_default = true LIMIT 1;
    END IF;

    FOREACH t IN ARRAY owned LOOP
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (branch_id)', 'idx_' || t || '_branch_id', t);
        IF def_comp IS NOT NULL THEN
            EXECUTE format('UPDATE %I SET company_id = %L WHERE company_id IS NULL', t, def_comp);
        END IF;
        IF def_branch IS NOT NULL THEN
            EXECUTE format(
                'UPDATE %I x SET branch_id = COALESCE(
                    (SELECT b.id FROM branches b WHERE b.company_id::text = x.company_id::text ORDER BY b.is_default DESC NULLS LAST, b.created_at LIMIT 1),
                    %L
                ) WHERE x.branch_id IS NULL',
                t, def_branch
            );
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_comp_branch_' || t) THEN
            EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch()', 'trg_comp_branch_' || t, t);
        END IF;
    END LOOP;

    IF array_length(children, 1) IS NOT NULL THEN
        FOREACH spec SLICE 1 IN ARRAY children LOOP
            t := spec[1];
            IF to_regclass(format('public.%I', t)) IS NULL OR to_regclass(format('public.%I', spec[2])) IS NULL THEN CONTINUE; END IF;
            EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
            EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (branch_id)', 'idx_' || t || '_branch_id', t);
            EXECUTE format(
                'UPDATE %I c SET company_id = p.company_id::text::uuid, branch_id = p.branch_id::text::uuid
                 FROM %I p WHERE p.id::text = c.%I::text AND (c.company_id IS NULL OR c.branch_id IS NULL)',
                t, spec[2], spec[3]
            );
            IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inherit_scope_' || t) THEN
                EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION trg_inherit_company_branch(%L, %L)',
                    'trg_inherit_scope_' || t, t, spec[2], spec[3]);
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_cascade_scope_' || spec[2] || '_' || t) THEN
                EXECUTE format('CREATE TRIGGER %I AFTER UPDATE OF company_id, branch_id ON %I FOR EACH ROW EXECUTE FUNCTION trg_cascade_company_branch(%L, %L)',
                    'trg_cascade_scope_' || spec[2] || '_' || t, spec[2], t, spec[3]);
            END IF;
        END LOOP;
    END IF;
END $$;
