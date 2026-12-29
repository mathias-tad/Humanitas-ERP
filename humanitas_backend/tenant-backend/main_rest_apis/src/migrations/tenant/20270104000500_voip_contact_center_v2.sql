-- ==============================================================================
-- VoIP v2 Stage 5: Contact center wallboard, campaigns, DNC list, wrap-up codes
-- Idempotent migration (20270104000500).
-- ==============================================================================

CREATE TABLE IF NOT EXISTS voip_wrap_up_codes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid,
    branch_id uuid,
    code varchar(48) NOT NULL,
    label varchar(120) NOT NULL,
    category varchar(48) NOT NULL DEFAULT 'general',
    requires_callback boolean NOT NULL DEFAULT false,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS voip_dnc_list (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid,
    branch_id uuid,
    phone_number varchar(64) NOT NULL,
    normalized_number varchar(64) NOT NULL,
    reason text,
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS voip_campaigns (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid,
    branch_id uuid,
    name varchar(160) NOT NULL,
    mode varchar(24) NOT NULL DEFAULT 'preview',
    status varchar(24) NOT NULL DEFAULT 'draft',
    queue_id uuid REFERENCES voip_queues(id) ON DELETE SET NULL,
    script text,
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS voip_campaign_leads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid,
    branch_id uuid,
    campaign_id uuid NOT NULL REFERENCES voip_campaigns(id) ON DELETE CASCADE,
    contact_id uuid,
    phone_number varchar(64) NOT NULL,
    normalized_number varchar(64) NOT NULL,
    contact_name varchar(160),
    status varchar(24) NOT NULL DEFAULT 'pending',
    call_id uuid REFERENCES voip_calls(id) ON DELETE SET NULL,
    wrap_up_code varchar(48),
    attempts integer NOT NULL DEFAULT 0,
    last_attempt_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE voip_calls ADD COLUMN IF NOT EXISTS wrap_up_code varchar(48);

CREATE UNIQUE INDEX IF NOT EXISTS idx_voip_dnc_normalized ON voip_dnc_list (normalized_number);
CREATE INDEX IF NOT EXISTS idx_voip_campaign_leads_campaign ON voip_campaign_leads (campaign_id, status);
