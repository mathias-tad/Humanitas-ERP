-- Stage 12: AI OCR for vendor bills and receipts — scan results and draft bills
-- Idempotent — safe to run twice.

-- OCR scan results (before user confirms and creates the actual bill)
CREATE TABLE IF NOT EXISTS account_ocr_scans (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  file_name        VARCHAR(300) NOT NULL,
  file_path        VARCHAR(500),
  file_size        INTEGER,
  mime_type        VARCHAR(100),
  status           VARCHAR(20) NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending','processing','completed','failed','confirmed')),
  -- Extracted fields
  vendor_name      VARCHAR(300),
  vendor_tin       VARCHAR(20),
  invoice_number   VARCHAR(100),
  invoice_date     DATE,
  due_date         DATE,
  currency_code    VARCHAR(10),
  subtotal         NUMERIC(20,2),
  tax_amount       NUMERIC(20,2),
  total_amount     NUMERIC(20,2),
  -- Raw OCR data for review
  raw_text         TEXT,
  extracted_lines  JSONB DEFAULT '[]'::jsonb,
  confidence       NUMERIC(5,2),
  -- Link to created bill
  bill_id          UUID,
  error_message    TEXT,
  -- Scope
  company_id       UUID,
  branch_id        UUID,
  created_by       UUID,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- OCR extracted line items
CREATE TABLE IF NOT EXISTS account_ocr_lines (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scan_id     UUID NOT NULL REFERENCES account_ocr_scans(id) ON DELETE CASCADE,
  description VARCHAR(500),
  quantity    NUMERIC(20,4) DEFAULT 1,
  unit_price  NUMERIC(20,2),
  amount      NUMERIC(20,2),
  tax_code    VARCHAR(20),
  account_id  UUID,
  sequence    SMALLINT NOT NULL DEFAULT 0,
  company_id  UUID,
  branch_id   UUID,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $idx$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relname = 'idx_ocr_scans_status') THEN
    CREATE INDEX idx_ocr_scans_status ON account_ocr_scans(status);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relname = 'idx_ocr_lines_scan') THEN
    CREATE INDEX idx_ocr_lines_scan ON account_ocr_lines(scan_id);
  END IF;
END $idx$;
