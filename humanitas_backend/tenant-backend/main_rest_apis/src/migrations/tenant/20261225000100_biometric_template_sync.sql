-- ==============================================================================
-- Biometric templates shared between terminals: enroll once, punch on every terminal.
--   biometric_templates: what another terminal needs to load a template (ZKTeco biodata type,
--     algorithm version, format, index) and the kind of terminal it was enrolled on.
--   biometric_template_deliveries: one row per template and terminal it was sent to: the
--     command, and the terminal's answer (done / failed with its return code), or why it was not
--     sent (skipped: a face or palm enrolled on another kind of terminal).
-- Idempotent.
-- ==============================================================================
DO $$
BEGIN
    IF to_regclass('public.biometric_templates') IS NOT NULL THEN
        ALTER TABLE biometric_templates ADD COLUMN IF NOT EXISTS biodata_type INTEGER;
        ALTER TABLE biometric_templates ADD COLUMN IF NOT EXISTS major_ver VARCHAR(10);
        ALTER TABLE biometric_templates ADD COLUMN IF NOT EXISTS minor_ver VARCHAR(10);
        ALTER TABLE biometric_templates ADD COLUMN IF NOT EXISTS template_format VARCHAR(10);
        ALTER TABLE biometric_templates ADD COLUMN IF NOT EXISTS template_index INTEGER;
        ALTER TABLE biometric_templates ADD COLUMN IF NOT EXISTS source_device_type VARCHAR(10);
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS biometric_template_deliveries (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    template_id          UUID NOT NULL REFERENCES biometric_templates(id) ON DELETE CASCADE,
    device_id            UUID NOT NULL REFERENCES biometric_devices(id) ON DELETE CASCADE,
    user_id              UUID,
    status               VARCHAR(10) NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'done', 'failed', 'skipped')),
    cmd_id               INTEGER,
    return_code          INTEGER,
    reason               TEXT,
    template_updated_at  TIMESTAMP,
    company_id           UUID,
    branch_id            UUID,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_template_delivery UNIQUE (template_id, device_id)
);
CREATE INDEX IF NOT EXISTS idx_template_deliveries_device_cmd ON biometric_template_deliveries (device_id, cmd_id);
CREATE INDEX IF NOT EXISTS idx_template_deliveries_user ON biometric_template_deliveries (user_id);
CREATE INDEX IF NOT EXISTS idx_template_deliveries_company_id ON biometric_template_deliveries (company_id);
