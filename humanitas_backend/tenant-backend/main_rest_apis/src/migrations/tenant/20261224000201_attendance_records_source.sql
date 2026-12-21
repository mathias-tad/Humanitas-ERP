-- ==============================================================================
-- Attendance records: columns the terminal punch processing writes but no migration created
-- (source = how the record was made, e.g. 'biometric'; corrected_at = when an offline punch
-- corrected it). Every terminal punch failed with 'column "source" ... does not exist'.
-- Idempotent.
-- ==============================================================================
DO $$
BEGIN
    IF to_regclass('public.attendance_records') IS NOT NULL THEN
        ALTER TABLE attendance_records ADD COLUMN IF NOT EXISTS source VARCHAR(30);
        ALTER TABLE attendance_records ADD COLUMN IF NOT EXISTS corrected_at TIMESTAMPTZ;
    END IF;
END $$;
