-- ==============================================================================
-- Company/branch scope for Fleet Management (AGENTS.md rule 16).
-- A scope migration only wires tables that already exist, so this runs after
-- 20261214000100_fleet.sql, 20261214000101_fleet_gps.sql and 20261214000102_fleet_rental.sql,
-- and is listed in branch-scope-ordering.spec.ts and branch-scope-coverage.spec.ts.
--
--   1. Root (owned) records: take their creator's company and branch.
--   2. Child rows: copy their parent's company and branch on insert and when it moves.
--   3. Set-up/catalog: keep NULL (shared) until someone limits them; no trigger.
-- Scope values are compared and copied as text, cast to the column's own type (rule 24.29).
-- Idempotent.
-- ==============================================================================
DO $$
DECLARE
    def_comp uuid;
    def_branch uuid;
    t text;
    spec text[];
    owned text[] := ARRAY[
        'fleet_vehicles', 'fleet_drivers', 'fleet_groups',
        'fleet_gps_devices', 'fleet_geofences',
        'fleet_rental_classes', 'fleet_rental_price_lists',
        'fleet_maintenance_plans', 'fleet_settings'
    ];
    children text[][] := ARRAY[
        ARRAY['fleet_driver_assignments',       'fleet_vehicles',          'vehicle_id'],
        ARRAY['fleet_documents',                'fleet_vehicles',          'vehicle_id'],
        ARRAY['fleet_meter_readings',           'fleet_vehicles',          'vehicle_id'],
        ARRAY['fleet_fuel_logs',                'fleet_vehicles',          'vehicle_id'],
        ARRAY['fleet_ev_charging_sessions',     'fleet_vehicles',          'vehicle_id'],
        ARRAY['fleet_service_logs',             'fleet_vehicles',          'vehicle_id'],
        ARRAY['fleet_costs',                    'fleet_vehicles',          'vehicle_id'],
        ARRAY['fleet_alerts',                   'fleet_vehicles',          'vehicle_id'],
        ARRAY['fleet_incidents',                'fleet_vehicles',          'vehicle_id'],
        ARRAY['fleet_trips',                    'fleet_vehicles',          'vehicle_id'],
        ARRAY['fleet_vehicle_state',            'fleet_vehicles',          'vehicle_id'],
        ARRAY['fleet_geofence_events',          'fleet_geofences',         'geofence_id'],
        ARRAY['fleet_rental_bookings',          'fleet_rental_classes',    'class_id'],
        ARRAY['fleet_rental_contracts',         'fleet_rental_bookings',   'booking_id'],
        ARRAY['fleet_rental_inspections',       'fleet_rental_bookings',   'booking_id'],
        ARRAY['fleet_rental_charges',           'fleet_rental_bookings',   'booking_id'],
        ARRAY['fleet_rental_timesheets',        'fleet_rental_bookings',   'booking_id']
    ];
    -- Catalog tables keep NULL (shared) until someone limits them: no trigger.
    catalog text[] := ARRAY['fleet_vehicle_types'];
BEGIN
    SELECT id INTO def_comp FROM companies WHERE is_default = true LIMIT 1;
    SELECT id INTO def_branch FROM branches WHERE is_default = true LIMIT 1;

    -- Catalog tables: index only.
    FOREACH t IN ARRAY catalog LOOP
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
    END LOOP;

    -- 1. Root documents.
    FOREACH t IN ARRAY owned LOOP
        IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (branch_id)', 'idx_' || t || '_branch_id', t);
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

    -- 2. Child rows follow their parent.
    FOREACH spec SLICE 1 IN ARRAY children LOOP
        t := spec[1];
        IF to_regclass(format('public.%I', t)) IS NULL OR to_regclass(format('public.%I', spec[2])) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
        -- fleet_positions is partitioned and has no FK column to cascade on; skip cascade for it.
        IF t = 'fleet_positions' THEN CONTINUE; END IF;
        EXECUTE format(
            'UPDATE %I c SET company_id = COALESCE(c.company_id::text, p.company_id::text)::uuid, branch_id = COALESCE(c.branch_id::text, p.branch_id::text)::uuid
               FROM %I p WHERE p.id::text = c.%I::text AND (c.company_id IS NULL OR c.branch_id IS NULL)', t, spec[2], spec[3]);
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
