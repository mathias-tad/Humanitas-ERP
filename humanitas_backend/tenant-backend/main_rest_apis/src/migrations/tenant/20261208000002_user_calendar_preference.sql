-- ==============================================================================
-- Per-user calendar (featureslist §26): dates are shown and picked in the user's calendar first
-- (Gregorian or Ethiopian) with the other one beside it. Shared by HR and ERP. Idempotent.
-- ==============================================================================
ALTER TABLE users ADD COLUMN IF NOT EXISTS calendar_preference VARCHAR(10) NOT NULL DEFAULT 'gregorian';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_users_calendar_preference') THEN
    ALTER TABLE users ADD CONSTRAINT chk_users_calendar_preference CHECK (calendar_preference IN ('gregorian', 'ethiopian'));
  END IF;
END $$;
