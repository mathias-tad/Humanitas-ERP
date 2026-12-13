-- ==============================================================================
-- Fleet Management — Rental tables: classes, price lists, bookings, contracts,
-- inspections, charges and timesheets.
--
-- Runs after 20261214000100_fleet.sql. Company/branch scope: 20261214000103_fleet_scope.sql.
-- Idempotent.
-- ==============================================================================

-- ── Rental Classes ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fleet_rental_classes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(255) NOT NULL,
    description     TEXT,
    vehicle_type_id UUID REFERENCES fleet_vehicle_types(id) ON DELETE SET NULL,
    photo_urls      JSONB NOT NULL DEFAULT '[]'::jsonb,
    specs           JSONB,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Rental Price Lists ───────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_fuel_responsibility') THEN
    CREATE TYPE fleet_fuel_responsibility AS ENUM ('owner','customer');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS fleet_rental_price_lists (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    class_id                UUID NOT NULL REFERENCES fleet_rental_classes(id) ON DELETE CASCADE,
    customer_id             UUID,
    rate_hour               NUMERIC(14,2),
    rate_half_day           NUMERIC(14,2),
    rate_day                NUMERIC(14,2),
    rate_week               NUMERIC(14,2),
    rate_month              NUMERIC(14,2),
    rate_per_km             NUMERIC(10,4),
    included_km_per_day     NUMERIC(10,2),
    included_hours_per_day  NUMERIC(10,2),
    overage_rate_km         NUMERIC(10,4),
    overage_rate_hour       NUMERIC(10,4),
    weekend_surcharge_pct   NUMERIC(5,2) NOT NULL DEFAULT 0,
    with_operator           BOOLEAN NOT NULL DEFAULT false,
    standby_rate_hour       NUMERIC(14,2),
    mobilization_fee        NUMERIC(14,2),
    demobilization_fee      NUMERIC(14,2),
    fuel_responsibility     fleet_fuel_responsibility NOT NULL DEFAULT 'customer',
    minimum_hours_per_day   NUMERIC(10,2),
    valid_from              DATE,
    valid_to                DATE,
    company_id              UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id               UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fleet_rental_price_lists_class ON fleet_rental_price_lists (class_id);

-- ── Rental Bookings ──────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_booking_status') THEN
    CREATE TYPE fleet_booking_status AS ENUM ('draft','confirmed','checked_out','checked_in','completed','cancelled');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS fleet_rental_bookings (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id          UUID REFERENCES fleet_vehicles(id) ON DELETE SET NULL,
    class_id            UUID REFERENCES fleet_rental_classes(id) ON DELETE SET NULL,
    customer_id         UUID NOT NULL,
    branch_id_pickup    UUID REFERENCES branches(id) ON DELETE SET NULL,
    branch_id_return    UUID REFERENCES branches(id) ON DELETE SET NULL,
    start_date          TIMESTAMPTZ,
    end_date            TIMESTAMPTZ,
    actual_start        TIMESTAMPTZ,
    actual_end          TIMESTAMPTZ,
    status              fleet_booking_status NOT NULL DEFAULT 'draft',
    buffer_hours        INTEGER NOT NULL DEFAULT 2,
    notes               TEXT,
    company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id           UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by          UUID,
    updated_by          UUID,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fleet_rental_bookings_vehicle ON fleet_rental_bookings (vehicle_id);
CREATE INDEX IF NOT EXISTS idx_fleet_rental_bookings_customer ON fleet_rental_bookings (customer_id);
CREATE INDEX IF NOT EXISTS idx_fleet_rental_bookings_status ON fleet_rental_bookings (status);

-- ── Rental Contracts ─────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_deposit_status') THEN
    CREATE TYPE fleet_deposit_status AS ENUM ('pending','paid','partial_refund','refunded');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS fleet_rental_contracts (
    id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id                  UUID NOT NULL REFERENCES fleet_rental_bookings(id) ON DELETE CASCADE,
    customer_id                 UUID,
    contract_number             TEXT,
    terms                       TEXT,
    deposit_amount              NUMERIC(14,2),
    deposit_status              fleet_deposit_status NOT NULL DEFAULT 'pending',
    driver_licence_verified     BOOLEAN NOT NULL DEFAULT false,
    blacklisted                 BOOLEAN NOT NULL DEFAULT false,
    signed_at                   TIMESTAMPTZ,
    signed_by_customer          TEXT,
    signed_by_staff             UUID,
    company_id                  UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id                   UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fleet_rental_contracts_booking ON fleet_rental_contracts (booking_id);

-- ── Rental Inspections ───────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_inspection_type') THEN
    CREATE TYPE fleet_inspection_type AS ENUM ('check_out','check_in');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS fleet_rental_inspections (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id              UUID NOT NULL REFERENCES fleet_rental_bookings(id) ON DELETE CASCADE,
    inspection_type         fleet_inspection_type NOT NULL,
    odometer_km             NUMERIC(12,2),
    engine_hours            NUMERIC(12,2),
    fuel_level              NUMERIC(5,2),
    charge_level            NUMERIC(5,2),
    damage_notes            TEXT,
    photos                  JSONB NOT NULL DEFAULT '[]'::jsonb,
    accessories             JSONB NOT NULL DEFAULT '[]'::jsonb,
    customer_signature_url  TEXT,
    staff_signature_url     TEXT,
    inspected_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    inspected_by            UUID,
    company_id              UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id               UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fleet_rental_inspections_booking ON fleet_rental_inspections (booking_id);

-- ── Rental Charges ───────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fleet_charge_type') THEN
    CREATE TYPE fleet_charge_type AS ENUM ('rental','extra_km','extra_hours','late_return','fuel','damage','cleaning','fine','deposit','deposit_refund','other');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS fleet_rental_charges (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id      UUID NOT NULL REFERENCES fleet_rental_bookings(id) ON DELETE CASCADE,
    charge_type     fleet_charge_type NOT NULL,
    description     TEXT,
    amount          NUMERIC(14,2) NOT NULL DEFAULT 0,
    quantity        NUMERIC(10,2) NOT NULL DEFAULT 1,
    total           NUMERIC(14,2) NOT NULL DEFAULT 0,
    invoice_id      UUID,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fleet_rental_charges_booking ON fleet_rental_charges (booking_id);

-- ── Rental Timesheets ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fleet_rental_timesheets (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id              UUID NOT NULL REFERENCES fleet_rental_bookings(id) ON DELETE CASCADE,
    vehicle_id              UUID REFERENCES fleet_vehicles(id) ON DELETE SET NULL,
    operator_id             UUID,
    date                    DATE NOT NULL,
    hours                   NUMERIC(5,2) NOT NULL CHECK (hours >= 0),
    approved                BOOLEAN NOT NULL DEFAULT false,
    approved_by_customer    TEXT,
    customer_signature_url  TEXT,
    approved_at             TIMESTAMPTZ,
    notes                   TEXT,
    company_id              UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id               UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fleet_rental_timesheets_booking ON fleet_rental_timesheets (booking_id);
