-- ==============================================================================
-- Fleet Management: vehicles, drivers, groups, documents, fuel logs, EV charging,
-- maintenance plans, service logs, costs, alerts, incidents, meter readings and settings.
--
-- Depends on Contacts (module map, rule 30). Company/branch scope: 20261214000103_fleet_scope.sql.
-- Idempotent.
-- ==============================================================================

-- ── Vehicle Types ────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_vehicle_category') THEN
    CREATE TYPE fleet_vehicle_category AS ENUM ('vehicle','construction','agriculture','other');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS fleet_vehicle_types (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        VARCHAR(100) NOT NULL,
    icon        VARCHAR(100),
    category    fleet_vehicle_category NOT NULL DEFAULT 'vehicle',
    is_custom   BOOLEAN NOT NULL DEFAULT false,
    is_active   BOOLEAN NOT NULL DEFAULT true,
    company_id  UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id   UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Seed standard vehicle types (shared: company_id NULL)
INSERT INTO fleet_vehicle_types (name, icon, category, is_custom) VALUES
  ('Sedan',       'car',           'vehicle',       false),
  ('SUV',         'suv',           'vehicle',       false),
  ('Pickup',      'pickup',        'vehicle',       false),
  ('Van',         'van',           'vehicle',       false),
  ('Minibus',     'minibus',       'vehicle',       false),
  ('Bus',         'bus',           'vehicle',       false),
  ('Truck',       'truck',         'vehicle',       false),
  ('Motorcycle',  'motorcycle',    'vehicle',       false),
  ('Excavator',   'excavator',     'construction',  false),
  ('Loader',      'loader',        'construction',  false),
  ('Bulldozer',   'bulldozer',     'construction',  false),
  ('Crane',       'crane',         'construction',  false),
  ('Grader',      'grader',        'construction',  false),
  ('Roller',      'roller',        'construction',  false),
  ('Tractor',     'tractor',       'agriculture',   false),
  ('Harvester',   'harvester',     'agriculture',   false),
  ('Trailer',     'trailer',       'other',         false),
  ('Generator',   'generator',     'other',         false)
ON CONFLICT DO NOTHING;

-- ── Vehicle Groups ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fleet_groups (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        VARCHAR(100) NOT NULL,
    description TEXT,
    company_id  UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id   UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Vehicles ─────────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_powertrain') THEN
    CREATE TYPE fleet_powertrain AS ENUM ('petrol','diesel','electric','hybrid','plugin_hybrid','cng_lpg');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_meter_type') THEN
    CREATE TYPE fleet_meter_type AS ENUM ('odometer','engine_hours','both');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_vehicle_status') THEN
    CREATE TYPE fleet_vehicle_status AS ENUM ('active','archived');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS fleet_vehicles (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type_id                 UUID REFERENCES fleet_vehicle_types(id) ON DELETE SET NULL,
    group_id                UUID REFERENCES fleet_groups(id) ON DELETE SET NULL,
    plate                   VARCHAR(30),
    vin                     VARCHAR(17),
    engine_number           VARCHAR(50),
    make                    VARCHAR(100),
    model                   VARCHAR(100),
    year                    INTEGER CHECK (year IS NULL OR year BETWEEN 1900 AND 2100),
    color                   VARCHAR(50),
    seats                   INTEGER CHECK (seats IS NULL OR seats >= 0),
    payload_kg              NUMERIC(12,2) CHECK (payload_kg IS NULL OR payload_kg >= 0),
    powertrain              fleet_powertrain,
    tank_capacity_litres    NUMERIC(10,2) CHECK (tank_capacity_litres IS NULL OR tank_capacity_litres >= 0),
    battery_capacity_kwh    NUMERIC(10,2) CHECK (battery_capacity_kwh IS NULL OR battery_capacity_kwh >= 0),
    tyre_size               VARCHAR(30),
    meter_type              fleet_meter_type NOT NULL DEFAULT 'odometer',
    current_odometer_km     NUMERIC(12,2) NOT NULL DEFAULT 0,
    current_engine_hours    NUMERIC(12,2) NOT NULL DEFAULT 0,
    purchase_date           DATE,
    purchase_price          NUMERIC(20,2) CHECK (purchase_price IS NULL OR purchase_price >= 0),
    status                  fleet_vehicle_status NOT NULL DEFAULT 'active',
    archive_reason          TEXT,
    driver_id               UUID,
    department              TEXT,
    company_id              UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id               UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by              UUID,
    updated_by              UUID,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_fleet_vehicles_vin
    ON fleet_vehicles (vin, company_id) WHERE vin IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_fleet_vehicles_engine
    ON fleet_vehicles (engine_number, company_id) WHERE engine_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fleet_vehicles_status ON fleet_vehicles (status);
CREATE INDEX IF NOT EXISTS idx_fleet_vehicles_type ON fleet_vehicles (type_id);
CREATE INDEX IF NOT EXISTS idx_fleet_vehicles_group ON fleet_vehicles (group_id);

-- ── Driver Assignments ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fleet_driver_assignments (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id      UUID NOT NULL REFERENCES fleet_vehicles(id) ON DELETE CASCADE,
    driver_id       UUID NOT NULL,
    assigned_from   TIMESTAMPTZ NOT NULL DEFAULT now(),
    assigned_to     TIMESTAMPTZ,
    assigned_by     UUID,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fleet_driver_assignments_vehicle ON fleet_driver_assignments (vehicle_id);
CREATE INDEX IF NOT EXISTS idx_fleet_driver_assignments_driver ON fleet_driver_assignments (driver_id);

-- ── Drivers ──────────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_driver_status') THEN
    CREATE TYPE fleet_driver_status AS ENUM ('active','suspended','inactive');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS fleet_drivers (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id      UUID,
    employee_id     UUID,
    licence_number  VARCHAR(50),
    licence_classes TEXT[],
    licence_expiry  DATE,
    safety_score    INTEGER NOT NULL DEFAULT 50 CHECK (safety_score BETWEEN 0 AND 100),
    status          fleet_driver_status NOT NULL DEFAULT 'active',
    notes           TEXT,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID,
    updated_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_fleet_drivers_licence
    ON fleet_drivers (licence_number, company_id) WHERE licence_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fleet_drivers_contact ON fleet_drivers (contact_id);
CREATE INDEX IF NOT EXISTS idx_fleet_drivers_employee ON fleet_drivers (employee_id);

-- ── Documents ────────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_document_type') THEN
    CREATE TYPE fleet_document_type AS ENUM ('registration','insurance','inspection','road_fund','operating_licence','permit','other');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_document_status') THEN
    CREATE TYPE fleet_document_status AS ENUM ('valid','expiring_soon','expired','missing');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS fleet_documents (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id          UUID REFERENCES fleet_vehicles(id) ON DELETE CASCADE,
    driver_id           UUID,
    document_type       fleet_document_type NOT NULL DEFAULT 'other',
    name                VARCHAR(255) NOT NULL,
    expiry_date         DATE,
    file_url            TEXT,
    file_name           VARCHAR(255),
    file_size           INTEGER CHECK (file_size IS NULL OR file_size >= 0),
    alert_days_before   INTEGER NOT NULL DEFAULT 30,
    status              fleet_document_status NOT NULL DEFAULT 'valid',
    notes               TEXT,
    company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id           UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by          UUID,
    updated_by          UUID,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fleet_documents_vehicle ON fleet_documents (vehicle_id);
CREATE INDEX IF NOT EXISTS idx_fleet_documents_expiry ON fleet_documents (expiry_date);

-- ── Meter Readings ───────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_reading_type') THEN
    CREATE TYPE fleet_reading_type AS ENUM ('odometer','engine_hours');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_reading_source') THEN
    CREATE TYPE fleet_reading_source AS ENUM ('manual','gps','can');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS fleet_meter_readings (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id      UUID NOT NULL REFERENCES fleet_vehicles(id) ON DELETE CASCADE,
    reading_type    fleet_reading_type NOT NULL,
    value           NUMERIC(12,2) NOT NULL CHECK (value >= 0),
    source          fleet_reading_source NOT NULL DEFAULT 'manual',
    recorded_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    recorded_by     UUID,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fleet_meter_readings_vehicle ON fleet_meter_readings (vehicle_id, recorded_at DESC);

-- ── Fuel Logs ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fleet_fuel_logs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id      UUID NOT NULL REFERENCES fleet_vehicles(id) ON DELETE CASCADE,
    driver_id       UUID,
    litres          NUMERIC(10,2) NOT NULL CHECK (litres > 0),
    price_per_litre NUMERIC(10,4),
    total_cost      NUMERIC(14,2),
    station         VARCHAR(255),
    odometer_km     NUMERIC(12,2),
    engine_hours    NUMERIC(12,2),
    receipt_url     TEXT,
    receipt_file_name TEXT,
    notes           TEXT,
    logged_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    logged_by       UUID,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fleet_fuel_logs_vehicle ON fleet_fuel_logs (vehicle_id, logged_at DESC);

-- ── EV Charging Sessions ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fleet_ev_charging_sessions (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id  UUID NOT NULL REFERENCES fleet_vehicles(id) ON DELETE CASCADE,
    start_soc   NUMERIC(5,2) CHECK (start_soc IS NULL OR start_soc BETWEEN 0 AND 100),
    end_soc     NUMERIC(5,2) CHECK (end_soc IS NULL OR end_soc BETWEEN 0 AND 100),
    kwh         NUMERIC(10,2) CHECK (kwh IS NULL OR kwh >= 0),
    cost        NUMERIC(14,2) CHECK (cost IS NULL OR cost >= 0),
    location    VARCHAR(255),
    started_at  TIMESTAMPTZ,
    ended_at    TIMESTAMPTZ,
    company_id  UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id   UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fleet_ev_charging_vehicle ON fleet_ev_charging_sessions (vehicle_id);

-- ── Maintenance Plans ────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_maintenance_status') THEN
    CREATE TYPE fleet_maintenance_status AS ENUM ('overdue','due_today','due_soon','on_track','never_serviced');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS fleet_maintenance_plans (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id          UUID NOT NULL REFERENCES fleet_vehicles(id) ON DELETE CASCADE,
    name                VARCHAR(255) NOT NULL,
    trigger_days        INTEGER CHECK (trigger_days IS NULL OR trigger_days > 0),
    trigger_km          NUMERIC(12,2) CHECK (trigger_km IS NULL OR trigger_km > 0),
    trigger_hours       NUMERIC(12,2) CHECK (trigger_hours IS NULL OR trigger_hours > 0),
    last_service_date   DATE,
    last_service_km     NUMERIC(12,2),
    last_service_hours  NUMERIC(12,2),
    status              fleet_maintenance_status NOT NULL DEFAULT 'never_serviced',
    company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id           UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by          UUID,
    updated_by          UUID,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fleet_maintenance_plans_vehicle ON fleet_maintenance_plans (vehicle_id);

-- ── Service Logs ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fleet_service_logs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id      UUID NOT NULL REFERENCES fleet_vehicles(id) ON DELETE CASCADE,
    plan_id         UUID REFERENCES fleet_maintenance_plans(id) ON DELETE SET NULL,
    service_date    DATE NOT NULL,
    odometer_km     NUMERIC(12,2),
    engine_hours    NUMERIC(12,2),
    cost            NUMERIC(14,2) CHECK (cost IS NULL OR cost >= 0),
    workshop        VARCHAR(255),
    technician      VARCHAR(255),
    parts_description TEXT,
    notes           TEXT,
    logged_by       UUID,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fleet_service_logs_vehicle ON fleet_service_logs (vehicle_id, service_date DESC);

-- ── Costs ────────────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_cost_type') THEN
    CREATE TYPE fleet_cost_type AS ENUM ('fuel','maintenance','insurance','fines','toll','parking','other');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS fleet_costs (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id  UUID NOT NULL REFERENCES fleet_vehicles(id) ON DELETE CASCADE,
    cost_type   fleet_cost_type NOT NULL DEFAULT 'other',
    amount      NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
    description TEXT,
    date        DATE NOT NULL DEFAULT CURRENT_DATE,
    logged_by   UUID,
    company_id  UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id   UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fleet_costs_vehicle ON fleet_costs (vehicle_id, date DESC);

-- ── Alerts ───────────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_alert_severity') THEN
    CREATE TYPE fleet_alert_severity AS ENUM ('critical','high','medium','low','info');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS fleet_alerts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id      UUID REFERENCES fleet_vehicles(id) ON DELETE CASCADE,
    driver_id       UUID,
    alert_type      VARCHAR(100) NOT NULL,
    severity        fleet_alert_severity NOT NULL DEFAULT 'medium',
    message         TEXT NOT NULL,
    data            JSONB,
    acknowledged_at TIMESTAMPTZ,
    acknowledged_by UUID,
    resolved_at     TIMESTAMPTZ,
    resolved_by     UUID,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fleet_alerts_vehicle ON fleet_alerts (vehicle_id);
CREATE INDEX IF NOT EXISTS idx_fleet_alerts_unresolved ON fleet_alerts (resolved_at) WHERE resolved_at IS NULL;

-- ── Settings ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fleet_settings (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id   TEXT,
    company_id  UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id   UUID REFERENCES branches(id) ON DELETE SET NULL,
    key         VARCHAR(100) NOT NULL,
    value       JSONB,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_fleet_settings_key
    ON fleet_settings (tenant_id, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), key);

-- ── Incidents ────────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_incident_type') THEN
    CREATE TYPE fleet_incident_type AS ENUM ('accident','fine','violation','complaint','other');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_incident_status') THEN
    CREATE TYPE fleet_incident_status AS ENUM ('open','investigating','resolved','closed');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS fleet_incidents (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id      UUID REFERENCES fleet_vehicles(id) ON DELETE CASCADE,
    driver_id       UUID,
    incident_type   fleet_incident_type NOT NULL DEFAULT 'other',
    description     TEXT,
    date            DATE NOT NULL DEFAULT CURRENT_DATE,
    cost            NUMERIC(14,2) CHECK (cost IS NULL OR cost >= 0),
    status          fleet_incident_status NOT NULL DEFAULT 'open',
    notes           TEXT,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID,
    updated_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fleet_incidents_vehicle ON fleet_incidents (vehicle_id);
