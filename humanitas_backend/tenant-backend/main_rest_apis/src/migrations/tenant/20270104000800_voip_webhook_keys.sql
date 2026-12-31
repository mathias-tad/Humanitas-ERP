-- ==============================================================================
-- VoIP webhook verification keys (Telnyx Ed25519 public key). Idempotent.
-- ==============================================================================
ALTER TABLE voip_settings ADD COLUMN IF NOT EXISTS telnyx_public_key text;
