-- ==============================================================================
-- Biometric terminals: a command the terminal took but never answered is sent again.
--   sent_at        when the terminal last took the command (GET /iclock/getrequest)
--   send_attempts  how many times it took it; after 3 unanswered tries the command fails
-- A terminal may lose an answer (network, or an error on our side): without this the employee
-- stays "pending" for ever. Sending a DATA UPDATE again is harmless. Idempotent.
-- ==============================================================================
DO $$
BEGIN
    IF to_regclass('public.device_commands') IS NOT NULL THEN
        ALTER TABLE device_commands ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ;
        ALTER TABLE device_commands ADD COLUMN IF NOT EXISTS send_attempts INTEGER NOT NULL DEFAULT 0;
    END IF;
END $$;
