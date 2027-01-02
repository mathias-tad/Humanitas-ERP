-- E-invoicing round 6: exchange-rate check and retention period in the settings.
-- Idempotent; only adds columns.

-- How far (in %) an invoice's exchange rate may be from the recorded rate before it is held back
-- instead of being sent to MoR, which would refuse it (7030).
ALTER TABLE eims_settings ADD COLUMN IF NOT EXISTS fx_max_deviation_pct NUMERIC(6,3) NOT NULL DEFAULT 2;

-- Years the registered documents and the MoR exchange log are kept unchanged (the longer of the
-- Commercial Code period and five years after the tax declaration; 10 by default). Nothing is ever
-- deleted by the system; the database already refuses to delete registered documents and log rows.
ALTER TABLE eims_settings ADD COLUMN IF NOT EXISTS retention_years INTEGER NOT NULL DEFAULT 10;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_eims_settings_retention') THEN
    ALTER TABLE eims_settings ADD CONSTRAINT chk_eims_settings_retention CHECK (retention_years BETWEEN 5 AND 30);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_eims_settings_fx_deviation') THEN
    ALTER TABLE eims_settings ADD CONSTRAINT chk_eims_settings_fx_deviation CHECK (fx_max_deviation_pct > 0 AND fx_max_deviation_pct <= 20);
  END IF;
END $$;
