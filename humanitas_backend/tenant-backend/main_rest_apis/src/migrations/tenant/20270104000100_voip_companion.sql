-- ==============================================================================
-- VoIP v2 Stage 1: Phone Companion pairing, call-recorder import & upload prefs
-- Idempotent migration (20270104000100).
-- ==============================================================================

CREATE TABLE IF NOT EXISTS voip_companion_pairings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid,
    branch_id uuid,
    user_id uuid NOT NULL,
    pairing_code varchar(64) NOT NULL,
    device_name varchar(120),
    platform varchar(24) NOT NULL DEFAULT 'android',
    device_token text,
    wifi_only_upload boolean NOT NULL DEFAULT false,
    battery_saver_upload boolean NOT NULL DEFAULT false,
    default_phone_app boolean NOT NULL DEFAULT false,
    auto_import_recordings boolean NOT NULL DEFAULT false,
    paired_at timestamptz,
    expires_at timestamptz NOT NULL,
    last_seen_at timestamptz,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_voip_companion_pairings_code
    ON voip_companion_pairings (pairing_code);
CREATE INDEX IF NOT EXISTS idx_voip_companion_pairings_user
    ON voip_companion_pairings (user_id, is_active);

ALTER TABLE voip_recordings ADD COLUMN IF NOT EXISTS source varchar(32) NOT NULL DEFAULT 'voip';
ALTER TABLE voip_calls ADD COLUMN IF NOT EXISTS device_id uuid;
