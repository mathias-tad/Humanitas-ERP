-- Stage 10: Extend tax declarations with TOT, excise and annual profit tax kinds.
-- Idempotent — safe to run twice.

-- Drop the old check and re-create with the full set.
-- Using pg_constraint check: only alter if the new values are not yet accepted.
DO $ck$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'tax_declarations_kind_check'
       AND pg_get_constraintdef(oid) LIKE '%profit_tax%'
  ) THEN
    -- Remove the old constraint if it exists
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tax_declarations_kind_check') THEN
      ALTER TABLE tax_declarations DROP CONSTRAINT tax_declarations_kind_check;
    END IF;
    -- The kind column may also carry a plain CHECK from the CREATE TABLE
    IF EXISTS (SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
               WHERE c.conrelid = 'tax_declarations'::regclass AND c.contype = 'c' AND a.attname = 'kind') THEN
      EXECUTE format(
        'ALTER TABLE tax_declarations DROP CONSTRAINT %I',
        (SELECT c.conname FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
          WHERE c.conrelid = 'tax_declarations'::regclass AND c.contype = 'c' AND a.attname = 'kind' LIMIT 1)
      );
    END IF;
    ALTER TABLE tax_declarations ADD CONSTRAINT tax_declarations_kind_check
      CHECK (kind IN ('vat', 'withholding', 'tot', 'excise', 'profit_tax'));
  END IF;
END $ck$;
