-- Fleet rentals: the booking money, the contract driver and the timesheet billing that the rental flow records.
-- Additive only; every statement is safe to run again.

ALTER TABLE fleet_rental_bookings ADD COLUMN IF NOT EXISTS deposit_amount NUMERIC(14,2) NOT NULL DEFAULT 0;
ALTER TABLE fleet_rental_bookings ADD COLUMN IF NOT EXISTS deposit_paid NUMERIC(14,2);
ALTER TABLE fleet_rental_bookings ADD COLUMN IF NOT EXISTS total_charges NUMERIC(14,2);
ALTER TABLE fleet_rental_bookings ADD COLUMN IF NOT EXISTS contract_id UUID;
ALTER TABLE fleet_rental_bookings ADD COLUMN IF NOT EXISTS invoice_id UUID;
ALTER TABLE fleet_rental_bookings ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20);
ALTER TABLE fleet_rental_bookings ADD COLUMN IF NOT EXISTS cancellation_reason TEXT;

ALTER TABLE fleet_rental_contracts ADD COLUMN IF NOT EXISTS driver_id UUID;
ALTER TABLE fleet_rental_contracts ADD COLUMN IF NOT EXISTS driver_licence_number TEXT;
ALTER TABLE fleet_rental_contracts ADD COLUMN IF NOT EXISTS driver_licence_classes JSONB;
ALTER TABLE fleet_rental_contracts ADD COLUMN IF NOT EXISTS driver_notes TEXT;
ALTER TABLE fleet_rental_contracts ADD COLUMN IF NOT EXISTS deposit_invoice_id UUID;
ALTER TABLE fleet_rental_contracts ADD COLUMN IF NOT EXISTS created_by UUID;

ALTER TABLE fleet_rental_inspections ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE fleet_rental_inspections ADD COLUMN IF NOT EXISTS needs_cleaning BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE fleet_rental_charges ADD COLUMN IF NOT EXISTS timesheet_id UUID;
ALTER TABLE fleet_rental_charges ADD COLUMN IF NOT EXISTS created_by UUID;

ALTER TABLE fleet_rental_timesheets ADD COLUMN IF NOT EXISTS billed BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE fleet_rental_timesheets ADD COLUMN IF NOT EXISTS created_by UUID;
ALTER TABLE fleet_rental_timesheets ADD COLUMN IF NOT EXISTS updated_by UUID;

-- Contract numbers run per company and year (RC-<year>-0001); the index keeps two contracts from sharing a number.
CREATE UNIQUE INDEX IF NOT EXISTS uq_fleet_rental_contracts_number
    ON fleet_rental_contracts ((COALESCE(company_id::text, '')), contract_number);
