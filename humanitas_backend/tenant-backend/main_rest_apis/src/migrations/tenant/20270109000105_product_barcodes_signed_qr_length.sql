-- A signed product QR code (payload|signature, about 200 characters) did not fit product_barcodes.barcode
-- VARCHAR(128), so generating one always failed. Widened to 512 like barcode_audit_log.barcode; no data changes.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_name = 'product_barcodes' AND column_name = 'barcode' AND character_maximum_length < 512) THEN
    ALTER TABLE product_barcodes ALTER COLUMN barcode TYPE VARCHAR(512);
  END IF;
END $$;
