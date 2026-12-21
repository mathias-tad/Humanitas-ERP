-- Minutes late and minutes left early on each attendance day, measured against the shift the
-- employee had that day (schedule override, holiday, rotation pattern or the Standard schedule).
ALTER TABLE attendance_records ADD COLUMN IF NOT EXISTS late_minutes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE attendance_records ADD COLUMN IF NOT EXISTS early_leave_minutes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE attendance_records ADD COLUMN IF NOT EXISTS is_overnight BOOLEAN DEFAULT false;
