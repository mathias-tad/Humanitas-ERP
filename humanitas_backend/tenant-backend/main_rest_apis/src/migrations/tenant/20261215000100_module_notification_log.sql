-- Module notifications (Fleet, Purchasing, Sales, Invoicing, Inventory, CRM): each event, digest and
-- daily bundle is sent once; the key remembers it (company and branch stay empty: keys are tenant-wide). seed:* keys mark detectors that already ran once.
CREATE TABLE IF NOT EXISTS module_notification_log (
    key             VARCHAR(300) PRIMARY KEY,
    notification_id UUID,
    count           INTEGER NOT NULL DEFAULT 1,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_module_notification_log_created ON module_notification_log (created_at);
