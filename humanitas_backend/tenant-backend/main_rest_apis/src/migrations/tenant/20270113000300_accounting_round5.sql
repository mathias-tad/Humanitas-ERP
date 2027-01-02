-- ==============================================================================
-- Accounting round 5: salary bank payments, daily POS summaries, and
-- per-vehicle analytic accounts for fleet costs.
-- Idempotent. Prefix 20270113000300.
-- ==============================================================================

-- ── 1. Payroll salary bank payments ─────────────────────────────────────────
-- Track when the bank transfer for a payroll run is confirmed.
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS salary_payment_status VARCHAR(20) DEFAULT 'unpaid';
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS salary_payment_date DATE;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS salary_payment_bank_account_id UUID;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS salary_payment_confirmed_by UUID;

-- ── 2. POS daily summary tracking ──────────────────────────────────────────
-- The pos_account bridge can aggregate orders per day into one summary entry.
-- A setting controls whether to use daily summaries or per-order posting.
-- Defaults to false: existing tenants keep per-order posting until they opt in.
ALTER TABLE account_settings ADD COLUMN IF NOT EXISTS pos_daily_summary BOOLEAN NOT NULL DEFAULT false;

-- ── 3. Per-vehicle analytic accounts ────────────────────────────────────────
-- Link each fleet vehicle to an analytic account for cost tracking.
DO $$ BEGIN
  IF to_regclass('public.fleet_vehicles') IS NOT NULL THEN
    ALTER TABLE fleet_vehicles ADD COLUMN IF NOT EXISTS analytic_account_id UUID;
  END IF;
END $$;
