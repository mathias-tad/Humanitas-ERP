-- ==============================================================================
-- VoIP & Contact Center core schema (featureslist §32, AGENTS.md rules 16, 28, 30).
-- Idempotent migration (20270102000100).
-- ==============================================================================

CREATE TABLE IF NOT EXISTS voip_settings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid,
    branch_id uuid,
    enabled boolean NOT NULL DEFAULT false,
    provider varchar(32) NOT NULL DEFAULT 'sip_webrtc',
    wss_url text,
    sip_domain varchar(255),
    outbound_proxy text,
    ice_servers jsonb NOT NULL DEFAULT '[]'::jsonb,
    account_sid varchar(255),
    api_key_enc text,
    api_secret_enc text,
    webhook_secret_enc text,
    default_caller_id varchar(64),
    caller_id_rules jsonb NOT NULL DEFAULT '[]'::jsonb,
    recording_policy varchar(24) NOT NULL DEFAULT 'off',
    consent_announcement boolean NOT NULL DEFAULT true,
    consent_audio_url text,
    recording_retention_days integer NOT NULL DEFAULT 90,
    business_hours jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS voip_queues (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid,
    branch_id uuid,
    name varchar(120) NOT NULL,
    extension varchar(32),
    strategy varchar(24) NOT NULL DEFAULT 'longest_idle',
    max_wait_seconds integer NOT NULL DEFAULT 300,
    sla_target_seconds integer NOT NULL DEFAULT 20,
    wrap_up_seconds integer NOT NULL DEFAULT 15,
    member_user_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS voip_numbers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid,
    branch_id uuid,
    phone_number varchar(64) NOT NULL,
    normalized_number varchar(64) NOT NULL,
    label varchar(120),
    provider varchar(32) NOT NULL DEFAULT 'sip_webrtc',
    queue_id uuid REFERENCES voip_queues(id) ON DELETE SET NULL,
    assigned_user_id uuid,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS voip_extensions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid,
    branch_id uuid,
    user_id uuid NOT NULL,
    extension varchar(32) NOT NULL,
    display_name varchar(120),
    sip_username varchar(120) NOT NULL,
    sip_password_enc text,
    caller_id varchar(64),
    dnd boolean NOT NULL DEFAULT false,
    forward_to_number varchar(64),
    phone_companion_enabled boolean NOT NULL DEFAULT false,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS voip_ring_groups (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid,
    branch_id uuid,
    name varchar(120) NOT NULL,
    extension varchar(32),
    strategy varchar(24) NOT NULL DEFAULT 'simultaneous',
    ring_timeout_seconds integer NOT NULL DEFAULT 25,
    member_user_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS voip_agent_states (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid,
    branch_id uuid,
    user_id uuid NOT NULL,
    state varchar(24) NOT NULL DEFAULT 'offline',
    current_call_id uuid,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS voip_calls (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid,
    branch_id uuid,
    direction varchar(16) NOT NULL,
    from_number varchar(64) NOT NULL,
    to_number varchar(64) NOT NULL,
    normalized_from varchar(64),
    normalized_to varchar(64),
    contact_id uuid,
    user_id uuid,
    queue_id uuid REFERENCES voip_queues(id) ON DELETE SET NULL,
    source_model varchar(64),
    source_id uuid,
    channel varchar(32) NOT NULL DEFAULT 'voip',
    status varchar(24) NOT NULL DEFAULT 'ringing',
    outcome varchar(48),
    started_at timestamptz NOT NULL DEFAULT now(),
    answered_at timestamptz,
    ended_at timestamptz,
    wait_seconds integer NOT NULL DEFAULT 0,
    duration_seconds integer NOT NULL DEFAULT 0,
    notes text,
    recording_id uuid,
    recording_consent boolean NOT NULL DEFAULT false,
    provider varchar(32),
    provider_call_id varchar(160),
    client_ref varchar(160),
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS voip_recordings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid,
    branch_id uuid,
    call_id uuid NOT NULL REFERENCES voip_calls(id) ON DELETE CASCADE,
    storage_key text NOT NULL,
    mime_type varchar(64) NOT NULL DEFAULT 'audio/webm',
    size_bytes bigint NOT NULL DEFAULT 0,
    duration_seconds integer NOT NULL DEFAULT 0,
    encrypted boolean NOT NULL DEFAULT true,
    encryption_iv text,
    encryption_tag text,
    expires_at timestamptz,
    deleted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS voip_callbacks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid,
    branch_id uuid,
    call_id uuid REFERENCES voip_calls(id) ON DELETE SET NULL,
    contact_id uuid,
    phone_number varchar(64) NOT NULL,
    assigned_user_id uuid,
    queue_id uuid REFERENCES voip_queues(id) ON DELETE SET NULL,
    scheduled_for timestamptz NOT NULL,
    status varchar(24) NOT NULL DEFAULT 'pending',
    notes text,
    completed_at timestamptz,
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_voip_extensions_user ON voip_extensions (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_voip_agent_states_user ON voip_agent_states (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_voip_calls_client_ref ON voip_calls (client_ref) WHERE client_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_voip_calls_started_at ON voip_calls (started_at DESC);
CREATE INDEX IF NOT EXISTS idx_voip_calls_contact_id ON voip_calls (contact_id);
CREATE INDEX IF NOT EXISTS idx_voip_calls_user_id ON voip_calls (user_id);
CREATE INDEX IF NOT EXISTS idx_voip_calls_provider_call_id ON voip_calls (provider_call_id);
CREATE INDEX IF NOT EXISTS idx_voip_numbers_normalized ON voip_numbers (normalized_number);
CREATE INDEX IF NOT EXISTS idx_voip_callbacks_scheduled ON voip_callbacks (status, scheduled_for);
