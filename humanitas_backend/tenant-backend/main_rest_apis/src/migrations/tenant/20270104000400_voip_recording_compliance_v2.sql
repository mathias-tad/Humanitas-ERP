-- ==============================================================================
-- VoIP v2 Stage 4: Per-queue & per-user recording rules, payment pause audit
-- Idempotent migration (20270104000400).
-- ==============================================================================

ALTER TABLE voip_queues ADD COLUMN IF NOT EXISTS recording_policy varchar(24) NOT NULL DEFAULT 'inherit';
ALTER TABLE voip_extensions ADD COLUMN IF NOT EXISTS recording_policy varchar(24) NOT NULL DEFAULT 'inherit';
ALTER TABLE voip_calls ADD COLUMN IF NOT EXISTS recording_paused_for_payment boolean NOT NULL DEFAULT false;
ALTER TABLE voip_recordings ADD COLUMN IF NOT EXISTS payment_pause_count integer NOT NULL DEFAULT 0;
