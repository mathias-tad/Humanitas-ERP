-- ==============================================================================
-- Employees deleted on a biometric terminal are sent again: the server asks access-control
-- terminals for their user list (command CHECK_USERS: on reconnect, every 6 hours, or "Check
-- device"); the PINs the terminal answers are kept on that command (reported_pins) and the number
-- of synced employees it no longer had is recorded (missing_count). Idempotent.
-- ==============================================================================
ALTER TABLE device_commands ADD COLUMN IF NOT EXISTS reported_pins TEXT[];
ALTER TABLE device_commands ADD COLUMN IF NOT EXISTS missing_count INTEGER;
CREATE INDEX IF NOT EXISTS idx_device_commands_device_type_created
  ON device_commands (device_id, command_type, created_at DESC);
