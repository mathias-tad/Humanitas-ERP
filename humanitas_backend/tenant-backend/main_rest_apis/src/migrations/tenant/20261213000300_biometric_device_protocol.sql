-- ==============================================================================
-- Biometric devices show the protocol they really speak.
-- A device that registered itself talks ZKTeco ADMS (it calls our server over HTTP): PUSH 2.x on
-- attendance firmware, Security PUSH 3.x on access-control firmware. They were saved as "zkteco",
-- which here means the other way: our server calling the device on TCP port 4370.
-- Idempotent.
-- ==============================================================================
ALTER TABLE biometric_devices ADD COLUMN IF NOT EXISTS push_version VARCHAR(20);
ALTER TABLE biometric_devices ADD COLUMN IF NOT EXISTS push_device_type VARCHAR(10);

-- Devices that registered themselves or check in (only ADMS devices do) are ADMS devices.
UPDATE biometric_devices
SET protocol = 'adms'
WHERE protocol = 'zkteco' AND (pending_since IS NOT NULL OR last_heartbeat_at IS NOT NULL);

-- The protocols the service seeds when the table is empty, so adding "adms" here does not stop
-- that seed on a new company.
INSERT INTO device_protocols (protocol_name, display_name, description, connection_params_schema, capabilities, default_port)
VALUES
  ('zkteco', 'ZKTeco TCP (server connects to port 4370)', 'Integration with ZKTeco devices via Push ADMS / TCP', '{"type":"object","properties":{"ip_address":{"type":"string"},"port":{"type":"integer"}}}', '{"fingerprint":true,"face":true,"card":true}', 4370),
  ('anviz', 'Anviz C3 Protocol', 'Anviz biometric devices via TCP/IP', '{"type":"object","properties":{"ip_address":{"type":"string"},"port":{"type":"integer"},"device_id":{"type":"integer"}}}', '{"fingerprint":true,"face":true,"card":true}', 5010)
ON CONFLICT (protocol_name) DO NOTHING;

INSERT INTO device_protocols (protocol_name, display_name, description, connection_params_schema, capabilities, default_port)
VALUES (
  'adms', 'ZKTeco ADMS (Push over HTTP)',
  'The device calls the server over HTTP (Cloud/ADMS server setting): PUSH 2.x on attendance firmware, Security PUSH 3.x on access-control firmware. Works behind any router.',
  '{"type":"object","properties":{}}', '{"fingerprint":true,"face":true,"palm":true,"card":true}', 80
)
ON CONFLICT (protocol_name) DO NOTHING;

UPDATE device_protocols
SET display_name = 'ZKTeco TCP (server connects to port 4370)'
WHERE protocol_name = 'zkteco' AND display_name = 'ZKTeco ADMS & Standalone';
