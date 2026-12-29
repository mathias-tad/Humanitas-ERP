-- ==============================================================================
-- VoIP v2 Stage 3: Number types (DID/toll-free/short code), LCR, failover, SMS/WhatsApp
-- Idempotent migration (20270104000300).
-- ==============================================================================

ALTER TABLE voip_numbers ADD COLUMN IF NOT EXISTS number_type varchar(24) NOT NULL DEFAULT 'did';
ALTER TABLE voip_numbers ADD COLUMN IF NOT EXISTS team_id uuid;
ALTER TABLE voip_numbers ADD COLUMN IF NOT EXISTS sms_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE voip_numbers ADD COLUMN IF NOT EXISTS whatsapp_enabled boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS voip_lcr_routes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid,
    branch_id uuid,
    name varchar(120) NOT NULL,
    destination_prefix varchar(32) NOT NULL DEFAULT '+',
    primary_provider varchar(32) NOT NULL,
    failover_providers jsonb NOT NULL DEFAULT '[]'::jsonb,
    cost_per_minute numeric(10,4) NOT NULL DEFAULT 0.0000,
    priority integer NOT NULL DEFAULT 10,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_voip_lcr_routes_prefix
    ON voip_lcr_routes (destination_prefix, cost_per_minute ASC, priority ASC);
