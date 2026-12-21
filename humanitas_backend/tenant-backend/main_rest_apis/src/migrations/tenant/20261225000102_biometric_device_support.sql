-- What each biometric terminal can store, so it only gets the fingerprints, faces and palms it can take.
-- bio_support: as the terminal reports it ({"types":[1,9],"versions":{"1":"12.0","9":"5.8"}}; ZKTeco
--   biodata types: 1 fingerprint, 2 face near-infrared, 9 face visible light, 6/8 palm).
-- bio_kinds: chosen by an administrator ('fingerprint', 'face', 'palm'); NULL = as the terminal reports it.
ALTER TABLE biometric_devices ADD COLUMN IF NOT EXISTS bio_support JSONB;
ALTER TABLE biometric_devices ADD COLUMN IF NOT EXISTS bio_kinds TEXT[];
