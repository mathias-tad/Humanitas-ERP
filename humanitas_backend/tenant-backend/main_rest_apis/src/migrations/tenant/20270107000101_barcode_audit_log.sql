-- Products §1 QR & Barcode: audit log of barcode and QR code generation (who generated what).
-- product_barcodes already stores barcodes; this table logs every generation event.

CREATE TABLE IF NOT EXISTS barcode_audit_log (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id      UUID         NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    barcode         VARCHAR(512) NOT NULL,
    barcode_type    VARCHAR(20)  NOT NULL CHECK (barcode_type IN ('ean13', 'ean8', 'upca', 'code128', 'qr')),
    generation_type VARCHAR(20)  NOT NULL DEFAULT 'manual' CHECK (generation_type IN ('manual', 'auto', 'qr_signed')),
    qr_payload      TEXT,
    qr_signature    VARCHAR(128),
    qr_key_version  INTEGER,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    generated_by    UUID,
    generated_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_barcode_audit_log_product ON barcode_audit_log (product_id);
CREATE INDEX IF NOT EXISTS idx_barcode_audit_log_generated ON barcode_audit_log (generated_at DESC);
CREATE INDEX IF NOT EXISTS idx_barcode_audit_log_company ON barcode_audit_log (company_id);
