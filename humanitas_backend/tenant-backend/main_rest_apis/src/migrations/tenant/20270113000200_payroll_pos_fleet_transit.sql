-- Round 4: payroll-account, pos-account, fleet-account bridges, goods-in-transit account,
-- journal entry attachment service support, PAY/POS journals.
-- Idempotent: every statement uses IF NOT EXISTS / ON CONFLICT DO NOTHING.

-- ─── 1. New chart account: 1220 Goods in transit (every existing chart) ────────
DO $b$
DECLARE chart_company uuid;
BEGIN
  IF to_regclass('public.account_accounts') IS NULL THEN RETURN; END IF;
  FOR chart_company IN
    SELECT DISTINCT company_id FROM account_accounts
    UNION SELECT NULL WHERE EXISTS (SELECT 1 FROM account_accounts WHERE company_id IS NULL)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM account_accounts WHERE code = '1220' AND company_id IS NOT DISTINCT FROM chart_company) THEN
      INSERT INTO account_accounts (code, name, account_type, reconcile, company_id)
        VALUES ('1220', 'Goods in transit', 'asset_current', false, chart_company)
        ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;
END $b$;

-- ─── 2. New default account keys ────────────────────────────────────────────
DO $b$
BEGIN
  IF to_regclass('public.account_defaults') IS NOT NULL THEN
    -- goods_in_transit → 1220
    INSERT INTO account_defaults (key, account_id, company_id)
    SELECT 'goods_in_transit', a.id, a.company_id
      FROM account_accounts a
     WHERE a.code = '1220'
       AND NOT EXISTS (
         SELECT 1 FROM account_defaults d
          WHERE d.key = 'goods_in_transit' AND d.company_id IS NOT DISTINCT FROM a.company_id
       )
    ON CONFLICT DO NOTHING;

    -- fleet_expense → 6500
    INSERT INTO account_defaults (key, account_id, company_id)
    SELECT 'fleet_expense', a.id, a.company_id
      FROM account_accounts a
     WHERE a.code = '6500'
       AND NOT EXISTS (
         SELECT 1 FROM account_defaults d
          WHERE d.key = 'fleet_expense' AND d.company_id IS NOT DISTINCT FROM a.company_id
       )
    ON CONFLICT DO NOTHING;

    -- salary_expense → 6200
    INSERT INTO account_defaults (key, account_id, company_id)
    SELECT 'salary_expense', a.id, a.company_id
      FROM account_accounts a
     WHERE a.code = '6200'
       AND NOT EXISTS (
         SELECT 1 FROM account_defaults d
          WHERE d.key = 'salary_expense' AND d.company_id IS NOT DISTINCT FROM a.company_id
       )
    ON CONFLICT DO NOTHING;

    -- salary_payable → 2300
    INSERT INTO account_defaults (key, account_id, company_id)
    SELECT 'salary_payable', a.id, a.company_id
      FROM account_accounts a
     WHERE a.code = '2300'
       AND NOT EXISTS (
         SELECT 1 FROM account_defaults d
          WHERE d.key = 'salary_payable' AND d.company_id IS NOT DISTINCT FROM a.company_id
       )
    ON CONFLICT DO NOTHING;

    -- pension_payable → 2310
    INSERT INTO account_defaults (key, account_id, company_id)
    SELECT 'pension_payable', a.id, a.company_id
      FROM account_accounts a
     WHERE a.code = '2310'
       AND NOT EXISTS (
         SELECT 1 FROM account_defaults d
          WHERE d.key = 'pension_payable' AND d.company_id IS NOT DISTINCT FROM a.company_id
       )
    ON CONFLICT DO NOTHING;

    -- employee_tax_payable → 2320
    INSERT INTO account_defaults (key, account_id, company_id)
    SELECT 'employee_tax_payable', a.id, a.company_id
      FROM account_accounts a
     WHERE a.code = '2320'
       AND NOT EXISTS (
         SELECT 1 FROM account_defaults d
          WHERE d.key = 'employee_tax_payable' AND d.company_id IS NOT DISTINCT FROM a.company_id
       )
    ON CONFLICT DO NOTHING;

    -- pension_employer_expense → 6210
    INSERT INTO account_defaults (key, account_id, company_id)
    SELECT 'pension_employer_expense', a.id, a.company_id
      FROM account_accounts a
     WHERE a.code = '6210'
       AND NOT EXISTS (
         SELECT 1 FROM account_defaults d
          WHERE d.key = 'pension_employer_expense' AND d.company_id IS NOT DISTINCT FROM a.company_id
       )
    ON CONFLICT DO NOTHING;
  END IF;
END $b$;

-- ─── 3. PAY, POS and FLT journals (every company that has journals) ─────────
DO $b$
DECLARE jc text; jn text; co uuid;
BEGIN
  IF to_regclass('public.account_journals') IS NULL THEN RETURN; END IF;
  FOR jc, jn IN VALUES ('PAY', 'Payroll'), ('POS', 'Point of Sale'), ('FLT', 'Fleet expenses') LOOP
    FOR co IN
      SELECT DISTINCT company_id FROM account_journals
      UNION SELECT NULL WHERE EXISTS (SELECT 1 FROM account_journals WHERE company_id IS NULL)
    LOOP
      IF NOT EXISTS (SELECT 1 FROM account_journals WHERE code = jc AND company_id IS NOT DISTINCT FROM co) THEN
        INSERT INTO account_journals (code, name, journal_type, company_id) VALUES (jc, jn, 'general', co) ON CONFLICT DO NOTHING;
      END IF;
    END LOOP;
  END LOOP;
END $b$;

-- ─── 4. Fleet bridge mappings (same pattern as account_payroll_bridge_mappings) ─
CREATE TABLE IF NOT EXISTS account_fleet_bridge_mappings (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cost_type     VARCHAR(60)  NOT NULL,
  cost_label    VARCHAR(200) NOT NULL DEFAULT '',
  debit_account_id  UUID REFERENCES account_accounts(id),
  credit_account_id UUID REFERENCES account_accounts(id),
  journal_code  VARCHAR(10)  NOT NULL DEFAULT 'FLT',
  is_active     BOOLEAN      NOT NULL DEFAULT true,
  company_id    UUID,
  branch_id     UUID,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE(company_id, cost_type)
);

-- ─── 5. Tracking columns on source tables (guarded) ────────────────────────
DO $b$
BEGIN
  -- payroll_runs: track which journal entry was posted for the run
  IF to_regclass('public.payroll_runs') IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'payroll_runs' AND column_name = 'accounting_entry_id') THEN
      ALTER TABLE payroll_runs ADD COLUMN accounting_entry_id UUID;
    END IF;
  END IF;

  -- fleet_costs: track posting
  IF to_regclass('public.fleet_costs') IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'fleet_costs' AND column_name = 'accounting_entry_id') THEN
      ALTER TABLE fleet_costs ADD COLUMN accounting_entry_id UUID;
    END IF;
  END IF;

  -- fleet_fuel_logs: track posting
  IF to_regclass('public.fleet_fuel_logs') IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'fleet_fuel_logs' AND column_name = 'accounting_entry_id') THEN
      ALTER TABLE fleet_fuel_logs ADD COLUMN accounting_entry_id UUID;
    END IF;
  END IF;

  -- fleet_service_logs: track posting
  IF to_regclass('public.fleet_service_logs') IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'fleet_service_logs' AND column_name = 'accounting_entry_id') THEN
      ALTER TABLE fleet_service_logs ADD COLUMN accounting_entry_id UUID;
    END IF;
  END IF;
END $b$;
