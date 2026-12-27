-- Line discounts as a fixed amount: an invoicing setting chooses how discounts are typed (percent,
-- or a fixed amount with the percent shown). A fixed discount is kept as typed and given to the
-- tax engine as an amount, so the cents on the invoice and at MoR are exactly what was typed.
ALTER TABLE invoice_lines ADD COLUMN IF NOT EXISTS discount_fixed NUMERIC(18, 2);
ALTER TABLE invoicing_settings ADD COLUMN IF NOT EXISTS discount_entry VARCHAR(10) NOT NULL DEFAULT 'percent';
DO $$ BEGIN
  ALTER TABLE invoicing_settings ADD CONSTRAINT chk_invoicing_settings_discount_entry CHECK (discount_entry IN ('percent', 'amount'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
