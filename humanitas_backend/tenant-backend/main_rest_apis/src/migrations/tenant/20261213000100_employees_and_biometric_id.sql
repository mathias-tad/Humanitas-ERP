-- ==============================================================================
-- Employees and the employee Biometric ID.
--
-- Users and employees are not the same: a user is a login account; an employee is a person HR
-- manages (attendance, leave, payroll, biometric terminals), which needs the HRMS module.
--   * users.is_employee marks employees. In a company with HRMS every existing user becomes an
--     employee once, when the API first opens the database after this migration
--     (setup_employees_once, called with the company's subscription); without HRMS nobody does.
--   * users.login_enabled: an employee may have no login (no email, no password), e.g. a worker
--     who only punches on a terminal. Such a person cannot sign in.
--   * users.biometric_pin: the employee's Biometric ID, the number on every terminal. Given when
--     someone becomes an employee (next free number, never reused), unique. Before, "Sync Users"
--     gave each user its position in the list, so a later employee could get a number in use.
--     A number set by hand (HR types the number an employee already has on a terminal) moves the
--     counter past it. Existing duplicates keep the oldest holder.
-- Idempotent.
-- ==============================================================================

ALTER TABLE users ADD COLUMN IF NOT EXISTS is_employee BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS login_enabled BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
CREATE INDEX IF NOT EXISTS idx_users_is_employee ON users (is_employee) WHERE is_employee = true;

ALTER TABLE users ADD COLUMN IF NOT EXISTS biometric_pin VARCHAR(50);

CREATE SEQUENCE IF NOT EXISTS employee_biometric_id_seq START WITH 1 MINVALUE 1;

-- Blank values are "no number".
UPDATE users SET biometric_pin = NULL WHERE biometric_pin IS NOT NULL AND btrim(biometric_pin) = '';
UPDATE users SET biometric_pin = btrim(biometric_pin) WHERE biometric_pin IS NOT NULL AND biometric_pin <> btrim(biometric_pin);

-- Start the counter after the highest numeric ID in use.
SELECT setval(
  'employee_biometric_id_seq',
  GREATEST(
    COALESCE((SELECT MAX(biometric_pin::bigint) FROM users WHERE biometric_pin ~ '^[0-9]{1,15}$'), 0),
    COALESCE((SELECT last_value FROM employee_biometric_id_seq), 0),
    1
  ),
  EXISTS (SELECT 1 FROM users WHERE biometric_pin ~ '^[0-9]{1,15}$')
    OR (SELECT is_called FROM employee_biometric_id_seq)
);

-- Next free number (skips numbers typed by hand that are already taken).
CREATE OR REPLACE FUNCTION next_employee_biometric_id() RETURNS VARCHAR AS $$
DECLARE
  candidate VARCHAR;
BEGIN
  LOOP
    candidate := nextval('employee_biometric_id_seq')::text;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM users WHERE biometric_pin = candidate);
  END LOOP;
  RETURN candidate;
END;
$$ LANGUAGE plpgsql;

-- Duplicates: the oldest holder keeps the number, the others get new ones.
WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY biometric_pin ORDER BY created_at ASC NULLS LAST, id) AS rn
  FROM users
  WHERE biometric_pin IS NOT NULL
)
UPDATE users u SET biometric_pin = NULL
FROM ranked r
WHERE u.id = r.id AND r.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS users_biometric_pin_unique ON users (biometric_pin) WHERE biometric_pin IS NOT NULL;

-- Employees get a number when they become employees; a number set by hand moves the counter past it.
CREATE OR REPLACE FUNCTION users_assign_biometric_id() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.biometric_pin IS NOT NULL THEN
    NEW.biometric_pin := NULLIF(btrim(NEW.biometric_pin), '');
  END IF;
  IF NEW.biometric_pin IS NULL THEN
    IF TG_OP = 'UPDATE' AND OLD.biometric_pin IS NOT NULL THEN
      -- A number once given stays with the person: clearing it keeps the old one.
      NEW.biometric_pin := OLD.biometric_pin;
    ELSIF NEW.is_employee THEN
      NEW.biometric_pin := next_employee_biometric_id();
    END IF;
  ELSIF NEW.biometric_pin ~ '^[0-9]{1,15}$'
     AND NEW.biometric_pin::bigint > (SELECT last_value FROM employee_biometric_id_seq) THEN
    PERFORM setval('employee_biometric_id_seq', NEW.biometric_pin::bigint, true);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_users_assign_biometric_id ON users;
CREATE TRIGGER trg_users_assign_biometric_id
  BEFORE INSERT OR UPDATE OF biometric_pin, is_employee ON users
  FOR EACH ROW EXECUTE FUNCTION users_assign_biometric_id();

-- Every user becomes an employee, oldest first (so Biometric IDs follow seniority).
CREATE OR REPLACE FUNCTION mark_all_users_employees() RETURNS INTEGER AS $$
DECLARE
  r RECORD;
  n INTEGER := 0;
BEGIN
  FOR r IN SELECT id FROM users WHERE NOT is_employee ORDER BY created_at ASC NULLS LAST, id LOOP
    UPDATE users SET is_employee = true WHERE id = r.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$$ LANGUAGE plpgsql;

-- Employees already marked (a re-run) without a number get one, oldest first.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN SELECT id FROM users WHERE is_employee AND biometric_pin IS NULL ORDER BY created_at ASC NULLS LAST, id LOOP
    UPDATE users SET biometric_pin = next_employee_biometric_id() WHERE id = r.id;
  END LOOP;
END $$;

-- One-time setup, run by the API with the company's subscription (it is in the master database).
CREATE TABLE IF NOT EXISTS employee_setup_state (
  id INTEGER PRIMARY KEY,
  done BOOLEAN NOT NULL DEFAULT false,
  had_hrms BOOLEAN,
  done_at TIMESTAMP
);
INSERT INTO employee_setup_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION setup_employees_once(has_hrms BOOLEAN) RETURNS BOOLEAN AS $$
BEGIN
  UPDATE employee_setup_state SET done = true, had_hrms = has_hrms, done_at = CURRENT_TIMESTAMP
  WHERE id = 1 AND done = false;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF has_hrms THEN
    PERFORM mark_all_users_employees();
    -- People added by other paths (imports, sign-up) are employees too, as before.
    EXECUTE 'ALTER TABLE users ALTER COLUMN is_employee SET DEFAULT true';
  END IF;
  RETURN true;
END;
$$ LANGUAGE plpgsql;

-- Device mappings follow the employee's number (they were written from it by "Sync Users").
UPDATE device_users du
SET enrollment_number = u.biometric_pin,
    device_user_id = u.biometric_pin,
    sync_status = 'pending',
    updated_at = CURRENT_TIMESTAMP
FROM users u
WHERE du.user_id = u.id
  AND (du.enrollment_number IS DISTINCT FROM u.biometric_pin OR du.device_user_id IS DISTINCT FROM u.biometric_pin);
