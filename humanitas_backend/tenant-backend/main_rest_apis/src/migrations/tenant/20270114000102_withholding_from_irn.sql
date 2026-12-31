-- ==============================================================================
-- Withholding receipts from the supplier's IRN (featureslist §39): the certificate keeps what MoR
-- returned for the supplier's invoice (/v1/verify) and when, its number, date and total. A
-- certificate no longer needs a vendor bill (the bill is linked when one is found). Idempotent;
-- nothing is removed.
-- ==============================================================================
ALTER TABLE withholding_certificates ADD COLUMN IF NOT EXISTS mor_invoice JSONB;
ALTER TABLE withholding_certificates ADD COLUMN IF NOT EXISTS invoice_verified_at TIMESTAMPTZ;
ALTER TABLE withholding_certificates ADD COLUMN IF NOT EXISTS invoice_document_number VARCHAR(50);
ALTER TABLE withholding_certificates ADD COLUMN IF NOT EXISTS invoice_document_date VARCHAR(40);
ALTER TABLE withholding_certificates ADD COLUMN IF NOT EXISTS invoice_total NUMERIC(20, 2);
CREATE INDEX IF NOT EXISTS idx_withholding_certificates_irn ON withholding_certificates (invoice_irn);
CREATE INDEX IF NOT EXISTS idx_vendor_bills_vendor_invoice_irn ON vendor_bills (vendor_invoice_irn);
