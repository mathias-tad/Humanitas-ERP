-- E-invoicing: separate MoR source systems per branch, POS terminal or device (featureslist §39).
-- The system number in E-invoicing settings stays the company's main system; a document from a
-- branch or POS terminal that has its own registered system goes out under that system's number,
-- with its own invoice and receipt counters (eims_chain_state is already kept per system number).

CREATE TABLE IF NOT EXISTS eims_source_systems (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id     UUID REFERENCES companies(id) ON DELETE SET NULL,
    name           VARCHAR(100) NOT NULL,
    system_type    VARCHAR(10)  NOT NULL DEFAULT 'POS' CHECK (system_type IN ('ERP', 'POS', 'SPOS', 'CRM')),
    system_number  VARCHAR(10)  NOT NULL CHECK (system_number ~ '^[A-Za-z0-9]{1,10}$'),
    branch_id      UUID REFERENCES branches(id) ON DELETE SET NULL,
    pos_config_id  UUID REFERENCES pos_config(id) ON DELETE SET NULL,
    is_active      BOOLEAN      NOT NULL DEFAULT true,
    created_by     UUID,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_eims_source_systems_number
    ON eims_source_systems (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), upper(system_number));
-- One active system per POS terminal, and one per branch for its other documents.
CREATE UNIQUE INDEX IF NOT EXISTS uq_eims_source_systems_terminal
    ON eims_source_systems (pos_config_id) WHERE is_active AND pos_config_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_eims_source_systems_branch
    ON eims_source_systems (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), branch_id)
    WHERE is_active AND branch_id IS NOT NULL AND pos_config_id IS NULL;

-- A system number is registered with MoR and carries a counter chain: it never changes.
CREATE OR REPLACE FUNCTION eims_source_systems_keep_number() RETURNS trigger AS $$
BEGIN
    IF NEW.system_number IS DISTINCT FROM OLD.system_number OR NEW.company_id IS DISTINCT FROM OLD.company_id THEN
        RAISE EXCEPTION 'A MoR system number cannot be changed once added; switch it off and add the new one'
            USING ERRCODE = '23514';
    END IF;
    NEW.updated_at := now();
    RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_eims_source_systems_keep_number ON eims_source_systems;
CREATE TRIGGER trg_eims_source_systems_keep_number BEFORE UPDATE ON eims_source_systems
    FOR EACH ROW EXECUTE FUNCTION eims_source_systems_keep_number();

-- Queued documents remember the system they were numbered under, so a re-send uses its sign-in.
ALTER TABLE eims_outbox ADD COLUMN IF NOT EXISTS system_number VARCHAR(10);
ALTER TABLE invoice_payments ADD COLUMN IF NOT EXISTS eims_system_number VARCHAR(10);
