-- ==============================================================================
-- Shifts: columns some tenant databases never got. Where the attendance runtime created "shifts"
-- first (before the scheduling module), the table was made without is_overnight and description,
-- and every biometric punch failed with "column s.is_overnight does not exist" (no attendance).
-- Adds every column the code reads or writes when missing. Idempotent.
-- ==============================================================================
DO $$
BEGIN
    IF to_regclass('public.shifts') IS NOT NULL THEN
        ALTER TABLE shifts ADD COLUMN IF NOT EXISTS is_overnight BOOLEAN DEFAULT false;
        ALTER TABLE shifts ADD COLUMN IF NOT EXISTS description TEXT;
        ALTER TABLE shifts ADD COLUMN IF NOT EXISTS color VARCHAR(50) DEFAULT '#3B82F6';
        ALTER TABLE shifts ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;
        ALTER TABLE shifts ADD COLUMN IF NOT EXISTS grace_minutes INTEGER DEFAULT 15;
        ALTER TABLE shifts ADD COLUMN IF NOT EXISTS wait_for_absent_minutes INTEGER DEFAULT NULL;
        -- A shift that ends before it starts runs past midnight.
        UPDATE shifts SET is_overnight = true WHERE is_overnight IS NOT TRUE AND end_time < start_time;
    END IF;
END $$;
