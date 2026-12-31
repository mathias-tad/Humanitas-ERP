-- ==============================================================================
-- Migration: 20270115000100_mrp_excise_machine_down.sql
-- Excise tax at production/removal (Proclamation 1186/2020), and machine-down
-- alerts to maintenance on duty by app notification and SMS.
-- ==============================================================================

-- ── Excise on produce lines ─────────────────────────────────────────────────
ALTER TABLE mrp_produce_lines
  ADD COLUMN IF NOT EXISTS excise_rate   NUMERIC(7,4),
  ADD COLUMN IF NOT EXISTS excise_amount NUMERIC(14,2) NOT NULL DEFAULT 0;

-- ── Excise totals on the manufacturing order ────────────────────────────────
ALTER TABLE mrp_manufacturing_orders
  ADD COLUMN IF NOT EXISTS excise_amount NUMERIC(14,2) NOT NULL DEFAULT 0;

-- ── Excise accounts: Dr 5190 Excise tax on production / Cr 2220 Excise tax payable ──
-- 2220 is already a default (excise_payable). 5190 is added to every existing chart with its
-- default (excise_expense); the mrp_account bridge books each production step's excise.
DO $$
DECLARE
  chart_company uuid;
  acct_id uuid;
BEGIN
  IF to_regclass('public.account_accounts') IS NULL OR to_regclass('public.account_defaults') IS NULL THEN RETURN; END IF;
  FOR chart_company IN
    SELECT DISTINCT company_id FROM account_accounts
    UNION SELECT NULL WHERE EXISTS (SELECT 1 FROM account_accounts WHERE company_id IS NULL)
  LOOP
    SELECT id INTO acct_id FROM account_accounts WHERE code = '5190' AND company_id IS NOT DISTINCT FROM chart_company;
    IF acct_id IS NULL THEN
      INSERT INTO account_accounts (code, name, account_type, reconcile, company_id)
        VALUES ('5190', 'Excise tax on production', 'expense_direct_cost', false, chart_company)
        ON CONFLICT DO NOTHING
        RETURNING id INTO acct_id;
    END IF;
    IF acct_id IS NOT NULL THEN
      INSERT INTO account_defaults (key, account_id, company_id)
        VALUES ('excise_expense', acct_id, chart_company)
        ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;
END $$;

-- ── On-duty maintenance contact per work center ─────────────────────────────
ALTER TABLE mrp_work_centers
  ADD COLUMN IF NOT EXISTS maintenance_contact_id UUID;

-- ── Machine-down tracking on equipment ──────────────────────────────────────
ALTER TABLE mrp_equipment
  ADD COLUMN IF NOT EXISTS breakdown_reported_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS breakdown_reported_by UUID;

-- ── Machine-down events (for the notification detector) ─────────────────────
CREATE TABLE IF NOT EXISTS mrp_machine_down_events (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    equipment_id     UUID NOT NULL REFERENCES mrp_equipment(id),
    work_center_id   UUID REFERENCES mrp_work_centers(id),
    maintenance_request_id UUID REFERENCES mrp_maintenance_requests(id),
    reported_by      UUID NOT NULL,
    description      TEXT NOT NULL,
    notified_user_id UUID,
    sms_sent         BOOLEAN NOT NULL DEFAULT false,
    company_id       UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id        UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_machine_down_equipment ON mrp_machine_down_events (equipment_id);
CREATE INDEX IF NOT EXISTS idx_mrp_machine_down_created ON mrp_machine_down_events (created_at);
CREATE INDEX IF NOT EXISTS idx_mrp_machine_down_company ON mrp_machine_down_events (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_machine_down_branch ON mrp_machine_down_events (branch_id);
