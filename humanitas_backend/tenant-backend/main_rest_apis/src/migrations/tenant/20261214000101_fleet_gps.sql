-- ==============================================================================
-- Fleet Management — GPS/telematics tables: devices, positions (partitioned),
-- vehicle state, trips, geofences and geofence events.
--
-- Runs after 20261214000100_fleet.sql. Company/branch scope: 20261214000103_fleet_scope.sql.
-- Idempotent.
-- ==============================================================================

-- ── GPS Devices ──────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_device_status') THEN
    CREATE TYPE fleet_device_status AS ENUM ('pending','authorized','revoked');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS fleet_gps_devices (
    id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    imei                        TEXT UNIQUE NOT NULL,
    serial                      TEXT,
    model                       TEXT,
    protocol                    TEXT,
    firmware                    TEXT,
    sim_carrier                 TEXT,
    sim_number                  TEXT,
    sim_plan                    TEXT,
    install_date                DATE,
    vehicle_id                  UUID REFERENCES fleet_vehicles(id) ON DELETE SET NULL,
    status                      fleet_device_status NOT NULL DEFAULT 'pending',
    online                      BOOLEAN NOT NULL DEFAULT false,
    last_message_at             TIMESTAMPTZ,
    last_position               JSONB,
    reporting_interval_seconds  INTEGER NOT NULL DEFAULT 300,
    authorized_at               TIMESTAMPTZ,
    authorized_by               UUID,
    company_id                  UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id                   UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fleet_gps_devices_vehicle ON fleet_gps_devices (vehicle_id);
CREATE INDEX IF NOT EXISTS idx_fleet_gps_devices_status ON fleet_gps_devices (status);

-- ── Positions (partitioned by fix_time) ──────────────────────────────────────
DO $$ BEGIN
  IF to_regclass('public.fleet_positions') IS NULL THEN
    CREATE TABLE fleet_positions (
        id              BIGSERIAL,
        vehicle_id      UUID NOT NULL,
        device_id       UUID,
        fix_time        TIMESTAMPTZ NOT NULL,
        lat             NUMERIC(10,7),
        lon             NUMERIC(10,7),
        altitude        NUMERIC,
        speed           NUMERIC,
        bearing         NUMERIC,
        satellites      INTEGER,
        hdop            NUMERIC,
        ignition        BOOLEAN,
        fuel_level      NUMERIC,
        battery_level   NUMERIC,
        odometer_km     NUMERIC,
        engine_hours    NUMERIC,
        raw             JSONB,
        company_id      UUID,
        branch_id       UUID,
        PRIMARY KEY (id, fix_time)
    ) PARTITION BY RANGE (fix_time);
  END IF;
END $$;

-- Create partitions for the next few months
DO $$ BEGIN
  IF to_regclass('public.fleet_positions_2026_12') IS NULL THEN
    CREATE TABLE fleet_positions_2026_12 PARTITION OF fleet_positions
      FOR VALUES FROM ('2026-12-01') TO ('2027-01-01');
  END IF;
  IF to_regclass('public.fleet_positions_2027_01') IS NULL THEN
    CREATE TABLE fleet_positions_2027_01 PARTITION OF fleet_positions
      FOR VALUES FROM ('2027-01-01') TO ('2027-02-01');
  END IF;
  IF to_regclass('public.fleet_positions_2027_02') IS NULL THEN
    CREATE TABLE fleet_positions_2027_02 PARTITION OF fleet_positions
      FOR VALUES FROM ('2027-02-01') TO ('2027-03-01');
  END IF;
  IF to_regclass('public.fleet_positions_default') IS NULL THEN
    CREATE TABLE fleet_positions_default PARTITION OF fleet_positions DEFAULT;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_fleet_positions_vehicle_time ON fleet_positions (vehicle_id, fix_time DESC);

-- ── Vehicle State ────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_vehicle_live_status') THEN
    CREATE TYPE fleet_vehicle_live_status AS ENUM ('moving','idle','parked','offline');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS fleet_vehicle_state (
    vehicle_id          UUID PRIMARY KEY REFERENCES fleet_vehicles(id) ON DELETE CASCADE,
    lat                 NUMERIC(10,7),
    lon                 NUMERIC(10,7),
    speed               NUMERIC,
    bearing             NUMERIC,
    ignition            BOOLEAN,
    fuel_level          NUMERIC,
    battery_level       NUMERIC,
    status              fleet_vehicle_live_status NOT NULL DEFAULT 'offline',
    last_position_at    TIMESTAMPTZ,
    address             TEXT,
    current_trip_id     UUID,
    driver_name         TEXT,
    company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id           UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Trips ────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fleet_trips (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id      UUID NOT NULL REFERENCES fleet_vehicles(id) ON DELETE CASCADE,
    driver_id       UUID,
    start_time      TIMESTAMPTZ,
    end_time        TIMESTAMPTZ,
    start_lat       NUMERIC(10,7),
    start_lon       NUMERIC(10,7),
    end_lat         NUMERIC(10,7),
    end_lon         NUMERIC(10,7),
    start_address   TEXT,
    end_address     TEXT,
    distance_km     NUMERIC(12,2),
    duration_seconds INTEGER,
    max_speed       NUMERIC,
    avg_speed       NUMERIC,
    idle_seconds    INTEGER,
    stops           INTEGER,
    route           JSONB,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fleet_trips_vehicle ON fleet_trips (vehicle_id, start_time DESC);

-- ── Geofences ────────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_geofence_type') THEN
    CREATE TYPE fleet_geofence_type AS ENUM ('circle','polygon');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS fleet_geofences (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                VARCHAR(255) NOT NULL,
    type                fleet_geofence_type NOT NULL DEFAULT 'circle',
    geometry            JSONB,
    radius_meters       NUMERIC,
    speed_limit         NUMERIC,
    assigned_vehicles   UUID[],
    assigned_groups     UUID[],
    time_window         JSONB,
    is_active           BOOLEAN NOT NULL DEFAULT true,
    company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id           UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Geofence Events ──────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_geofence_event_type') THEN
    CREATE TYPE fleet_geofence_event_type AS ENUM ('enter','exit','dwell','speeding');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS fleet_geofence_events (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    geofence_id     UUID NOT NULL REFERENCES fleet_geofences(id) ON DELETE CASCADE,
    vehicle_id      UUID NOT NULL REFERENCES fleet_vehicles(id) ON DELETE CASCADE,
    event_type      fleet_geofence_event_type NOT NULL,
    occurred_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    lat             NUMERIC(10,7),
    lon             NUMERIC(10,7),
    speed           NUMERIC,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fleet_geofence_events_geofence ON fleet_geofence_events (geofence_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_fleet_geofence_events_vehicle ON fleet_geofence_events (vehicle_id, occurred_at DESC);
