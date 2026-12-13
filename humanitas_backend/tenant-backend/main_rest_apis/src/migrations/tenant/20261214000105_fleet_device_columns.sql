-- ==============================================================================
-- Fleet GPS devices: the columns the telematics code reads and writes that 20261214000101 did not
-- create (last IP, firmware version, a display name, notes, SIM ICCID and provider, phone number,
-- the per-device token for the generic HTTP push). Idempotent.
-- ==============================================================================
ALTER TABLE fleet_gps_devices ADD COLUMN IF NOT EXISTS last_ip VARCHAR(45);
ALTER TABLE fleet_gps_devices ADD COLUMN IF NOT EXISTS firmware_version TEXT;
ALTER TABLE fleet_gps_devices ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE fleet_gps_devices ADD COLUMN IF NOT EXISTS serial_number TEXT;
ALTER TABLE fleet_gps_devices ADD COLUMN IF NOT EXISTS sim_iccid TEXT;
ALTER TABLE fleet_gps_devices ADD COLUMN IF NOT EXISTS sim_provider TEXT;
ALTER TABLE fleet_gps_devices ADD COLUMN IF NOT EXISTS phone_number TEXT;
ALTER TABLE fleet_gps_devices ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE fleet_gps_devices ADD COLUMN IF NOT EXISTS api_token TEXT;

-- Live state and trips: what the position processing keeps between two positions.
ALTER TABLE fleet_vehicle_state ADD COLUMN IF NOT EXISTS device_id UUID;
ALTER TABLE fleet_vehicle_state ADD COLUMN IF NOT EXISTS altitude NUMERIC;
ALTER TABLE fleet_vehicle_state ADD COLUMN IF NOT EXISTS satellites INTEGER;
ALTER TABLE fleet_vehicle_state ADD COLUMN IF NOT EXISTS odometer_km NUMERIC;
ALTER TABLE fleet_vehicle_state ADD COLUMN IF NOT EXISTS idle_since TIMESTAMPTZ;
ALTER TABLE fleet_trips ADD COLUMN IF NOT EXISTS device_id UUID;
ALTER TABLE fleet_trips ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'completed';
CREATE INDEX IF NOT EXISTS idx_fleet_trips_active ON fleet_trips (vehicle_id) WHERE status = 'active';
-- Geofences the vehicle is inside, to detect enter and exit.
ALTER TABLE fleet_vehicle_state ADD COLUMN IF NOT EXISTS current_geofences JSONB NOT NULL DEFAULT '[]'::jsonb;
