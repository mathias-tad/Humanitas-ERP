-- ==============================================================================
-- VoIP v2 Stage 2: IVR builder, skills-based queues, voicemail & follow-me
-- Idempotent migration (20270104000200).
-- ==============================================================================

CREATE TABLE IF NOT EXISTS voip_ivrs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid,
    branch_id uuid,
    name varchar(120) NOT NULL,
    default_language varchar(16) NOT NULL DEFAULT 'am',
    prompts jsonb NOT NULL DEFAULT '{}'::jsonb,
    nodes jsonb NOT NULL DEFAULT '[]'::jsonb,
    business_hours jsonb NOT NULL DEFAULT '{}'::jsonb,
    respect_ethiopian_holidays boolean NOT NULL DEFAULT true,
    after_hours_action jsonb NOT NULL DEFAULT '{}'::jsonb,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS voip_voicemails (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid,
    branch_id uuid,
    call_id uuid REFERENCES voip_calls(id) ON DELETE SET NULL,
    user_id uuid,
    extension_id uuid REFERENCES voip_extensions(id) ON DELETE SET NULL,
    from_number varchar(64) NOT NULL,
    duration_seconds integer NOT NULL DEFAULT 0,
    recording_id uuid REFERENCES voip_recordings(id) ON DELETE SET NULL,
    transcript text,
    language varchar(16),
    is_read boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE voip_queues ADD COLUMN IF NOT EXISTS required_skills jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE voip_extensions ADD COLUMN IF NOT EXISTS skills jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE voip_extensions ADD COLUMN IF NOT EXISTS forward_mode varchar(24) NOT NULL DEFAULT 'off';
ALTER TABLE voip_extensions ADD COLUMN IF NOT EXISTS follow_me_numbers jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE voip_extensions ADD COLUMN IF NOT EXISTS ring_seconds integer NOT NULL DEFAULT 25;

CREATE INDEX IF NOT EXISTS idx_voip_voicemails_user ON voip_voicemails (user_id, is_read, created_at DESC);
