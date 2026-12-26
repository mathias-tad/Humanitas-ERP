-- E-invoicing (MoR EIMS) became its own module. A tenant that had already set it up keeps it: the
-- worker adds "einvoicing" to its subscription once, then marks the settings as handled here, so a
-- later removal by the platform admin is never undone.
ALTER TABLE eims_settings ADD COLUMN IF NOT EXISTS module_granted_at TIMESTAMPTZ;
