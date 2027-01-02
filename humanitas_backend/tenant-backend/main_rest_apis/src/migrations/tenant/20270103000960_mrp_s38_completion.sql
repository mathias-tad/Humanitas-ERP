-- ==============================================================================
-- Migration: 20270103000960_mrp_s38_completion.sql
-- Manufacturing §38 completion: all remaining features.
-- Idempotent (IF NOT EXISTS / ADD COLUMN IF NOT EXISTS).
-- ==============================================================================

-- ╔══════════════════════════════════════════════════════════════════════════════╗
-- ║ 1. EXCISE STAMPS / MARKING                                                ║
-- ╚══════════════════════════════════════════════════════════════════════════════╝

CREATE TABLE IF NOT EXISTS mrp_excise_stamps (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id      UUID NOT NULL REFERENCES products(id),
  mo_id           UUID REFERENCES mrp_manufacturing_orders(id),
  stamp_number    VARCHAR(100) NOT NULL UNIQUE,
  stamp_type      VARCHAR(50)  NOT NULL DEFAULT 'band'
                    CHECK (stamp_type IN ('band','seal','hologram','digital')),
  status          VARCHAR(20)  NOT NULL DEFAULT 'available'
                    CHECK (status IN ('available','applied','used','void','expired')),
  applied_at      TIMESTAMPTZ,
  applied_by      UUID,
  delivery_transfer_id UUID,
  batch_lot       VARCHAR(100),
  excise_amount   NUMERIC(14,2),
  delivery_id     UUID,
  void_reason     TEXT,
  voided_by       UUID,
  voided_at       TIMESTAMPTZ,
  company_id      UUID,
  branch_id       UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by      UUID,
  updated_by      UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_excise_stamps_product   ON mrp_excise_stamps (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_excise_stamps_mo        ON mrp_excise_stamps (mo_id);
CREATE INDEX IF NOT EXISTS idx_mrp_excise_stamps_status    ON mrp_excise_stamps (status);
CREATE INDEX IF NOT EXISTS idx_mrp_excise_stamps_company   ON mrp_excise_stamps (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_excise_stamps_branch    ON mrp_excise_stamps (branch_id);

-- ╔══════════════════════════════════════════════════════════════════════════════╗
-- ║ 2. LAB INFORMATION                                                         ║
-- ╚══════════════════════════════════════════════════════════════════════════════╝

CREATE TABLE IF NOT EXISTS mrp_lab_test_methods (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                VARCHAR(200) NOT NULL,
  code                VARCHAR(50),
  method_type         VARCHAR(50) CHECK (method_type IN ('chemical','physical','microbiological','sensory','environmental')),
  standard_reference  VARCHAR(200),
  description         TEXT,
  equipment_required  TEXT,
  sample_preparation  TEXT,
  procedure           TEXT,
  acceptance_criteria TEXT,
  unit_of_measure     VARCHAR(50),
  precision_value     NUMERIC(10,4),
  is_accredited       BOOLEAN NOT NULL DEFAULT false,
  accreditation_body  VARCHAR(200),
  active              BOOLEAN NOT NULL DEFAULT true,
  company_id          UUID,
  branch_id           UUID,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by          UUID,
  updated_by          UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_lab_test_methods_company ON mrp_lab_test_methods (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_lab_test_methods_branch  ON mrp_lab_test_methods (branch_id);

CREATE TABLE IF NOT EXISTS mrp_lab_specifications (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id      UUID REFERENCES products(id),
  name            VARCHAR(200) NOT NULL,
  spec_type       VARCHAR(50) CHECK (spec_type IN ('raw_material','in_process','finished','stability')),
  test_method_id  UUID REFERENCES mrp_lab_test_methods(id),
  parameter       VARCHAR(200) NOT NULL,
  min_value       NUMERIC(20,6),
  max_value       NUMERIC(20,6),
  target_value    NUMERIC(20,6),
  unit            VARCHAR(50),
  text_criteria   VARCHAR(500),
  is_critical     BOOLEAN NOT NULL DEFAULT false,
  effective_from  DATE,
  effective_to    DATE,
  approved_by     UUID,
  approved_at     TIMESTAMPTZ,
  company_id      UUID,
  branch_id       UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by      UUID,
  updated_by      UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_lab_specs_product ON mrp_lab_specifications (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_lab_specs_method  ON mrp_lab_specifications (test_method_id);
CREATE INDEX IF NOT EXISTS idx_mrp_lab_specs_company ON mrp_lab_specifications (company_id);

CREATE TABLE IF NOT EXISTS mrp_stability_studies (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id          UUID NOT NULL REFERENCES products(id),
  study_name          VARCHAR(200) NOT NULL,
  study_type          VARCHAR(50) CHECK (study_type IN ('long_term','accelerated','intermediate','in_use','photostability')),
  batch_number        VARCHAR(100),
  storage_condition   VARCHAR(200),
  start_date          DATE NOT NULL,
  end_date            DATE,
  status              VARCHAR(30) NOT NULL DEFAULT 'active'
                        CHECK (status IN ('active','completed','cancelled','on_hold')),
  protocol_reference  VARCHAR(200),
  next_test_date      DATE,
  company_id          UUID,
  branch_id           UUID,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by          UUID,
  updated_by          UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_stability_studies_product ON mrp_stability_studies (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_stability_studies_company ON mrp_stability_studies (company_id);

CREATE TABLE IF NOT EXISTS mrp_stability_results (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  study_id        UUID NOT NULL REFERENCES mrp_stability_studies(id),
  test_date       DATE NOT NULL,
  time_point      VARCHAR(50),
  test_method_id  UUID REFERENCES mrp_lab_test_methods(id),
  parameter       VARCHAR(200),
  result_value    NUMERIC(20,6),
  result_text     VARCHAR(500),
  unit            VARCHAR(50),
  passes          BOOLEAN,
  notes           TEXT,
  tested_by       UUID,
  company_id      UUID,
  branch_id       UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_mrp_stability_results_study ON mrp_stability_results (study_id);

CREATE TABLE IF NOT EXISTS mrp_retained_samples (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id            UUID NOT NULL REFERENCES products(id),
  batch_number          VARCHAR(100) NOT NULL,
  lot_number            VARCHAR(100),
  quantity              NUMERIC(14,4) NOT NULL,
  unit                  VARCHAR(50),
  storage_location      VARCHAR(200),
  storage_condition     VARCHAR(200),
  collection_date       DATE NOT NULL,
  expiry_date           DATE,
  retention_period_months INT,
  status                VARCHAR(30) NOT NULL DEFAULT 'stored'
                          CHECK (status IN ('stored','in_testing','consumed','disposed','expired')),
  disposed_date         DATE,
  disposed_by           UUID,
  disposal_reason       TEXT,
  company_id            UUID,
  branch_id             UUID,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by            UUID,
  updated_by            UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_retained_samples_product ON mrp_retained_samples (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_retained_samples_company ON mrp_retained_samples (company_id);

-- ╔══════════════════════════════════════════════════════════════════════════════╗
-- ║ 3. IOT / PLC DATA                                                          ║
-- ╚══════════════════════════════════════════════════════════════════════════════╝

CREATE TABLE IF NOT EXISTS mrp_iot_devices (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                    VARCHAR(200) NOT NULL,
  device_code             VARCHAR(100) UNIQUE,
  device_type             VARCHAR(50) CHECK (device_type IN ('sensor','plc','meter','gateway','actuator')),
  protocol                VARCHAR(30) CHECK (protocol IN ('mqtt','opcua','modbus','http','custom')),
  connection_string       TEXT,
  equipment_id            UUID REFERENCES mrp_equipment(id),
  work_center_id          UUID REFERENCES mrp_work_centers(id),
  location                VARCHAR(200),
  status                  VARCHAR(20) NOT NULL DEFAULT 'offline'
                            CHECK (status IN ('online','offline','error','maintenance')),
  last_seen_at            TIMESTAMPTZ,
  polling_interval_seconds INT NOT NULL DEFAULT 60,
  metadata                JSONB NOT NULL DEFAULT '{}',
  company_id              UUID,
  branch_id               UUID,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by              UUID,
  updated_by              UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_iot_devices_equipment ON mrp_iot_devices (equipment_id);
CREATE INDEX IF NOT EXISTS idx_mrp_iot_devices_wc        ON mrp_iot_devices (work_center_id);
CREATE INDEX IF NOT EXISTS idx_mrp_iot_devices_company   ON mrp_iot_devices (company_id);

CREATE TABLE IF NOT EXISTS mrp_iot_readings (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id     UUID NOT NULL REFERENCES mrp_iot_devices(id),
  metric        VARCHAR(100) NOT NULL,
  value         NUMERIC(20,6),
  unit          VARCHAR(50),
  string_value  VARCHAR(500),
  reading_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  company_id    UUID,
  branch_id     UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_iot_readings_device   ON mrp_iot_readings (device_id, reading_at DESC);
CREATE INDEX IF NOT EXISTS idx_mrp_iot_readings_company  ON mrp_iot_readings (company_id);

CREATE TABLE IF NOT EXISTS mrp_iot_alerts (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id         UUID NOT NULL REFERENCES mrp_iot_devices(id),
  alert_type        VARCHAR(50) CHECK (alert_type IN ('threshold_high','threshold_low','offline','error','anomaly')),
  metric            VARCHAR(100),
  threshold_value   NUMERIC(20,6),
  actual_value      NUMERIC(20,6),
  message           TEXT,
  severity          VARCHAR(20) CHECK (severity IN ('info','warning','critical')),
  acknowledged      BOOLEAN NOT NULL DEFAULT false,
  acknowledged_by   UUID,
  acknowledged_at   TIMESTAMPTZ,
  resolved          BOOLEAN NOT NULL DEFAULT false,
  resolved_at       TIMESTAMPTZ,
  company_id        UUID,
  branch_id         UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_mrp_iot_alerts_device  ON mrp_iot_alerts (device_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mrp_iot_alerts_company ON mrp_iot_alerts (company_id);

CREATE TABLE IF NOT EXISTS mrp_iot_alert_rules (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id     UUID REFERENCES mrp_iot_devices(id),
  metric        VARCHAR(100) NOT NULL,
  condition     VARCHAR(20) NOT NULL CHECK (condition IN ('gt','gte','lt','lte','eq','neq','offline')),
  threshold     NUMERIC(20,6),
  severity      VARCHAR(20) NOT NULL DEFAULT 'warning',
  notify_users  JSONB NOT NULL DEFAULT '[]',
  active        BOOLEAN NOT NULL DEFAULT true,
  company_id    UUID,
  branch_id     UUID,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by    UUID,
  updated_by    UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_iot_alert_rules_device ON mrp_iot_alert_rules (device_id);

-- ╔══════════════════════════════════════════════════════════════════════════════╗
-- ║ 4. ENERGY COST ALLOCATION                                                  ║
-- ╚══════════════════════════════════════════════════════════════════════════════╝

CREATE TABLE IF NOT EXISTS mrp_energy_meters (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name            VARCHAR(200) NOT NULL,
  meter_code      VARCHAR(100),
  meter_type      VARCHAR(50) NOT NULL
                    CHECK (meter_type IN ('electricity','water','steam','gas','fuel','compressed_air','other')),
  unit            VARCHAR(50) NOT NULL,
  work_center_id  UUID REFERENCES mrp_work_centers(id),
  location        VARCHAR(200),
  iot_device_id   UUID REFERENCES mrp_iot_devices(id),
  active          BOOLEAN NOT NULL DEFAULT true,
  company_id      UUID,
  branch_id       UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by      UUID,
  updated_by      UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_energy_meters_wc      ON mrp_energy_meters (work_center_id);
CREATE INDEX IF NOT EXISTS idx_mrp_energy_meters_company ON mrp_energy_meters (company_id);

CREATE TABLE IF NOT EXISTS mrp_energy_readings (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meter_id        UUID NOT NULL REFERENCES mrp_energy_meters(id),
  reading_date    DATE NOT NULL,
  reading_value   NUMERIC(20,4) NOT NULL,
  previous_value  NUMERIC(20,4),
  consumption     NUMERIC(20,4),
  cost_per_unit   NUMERIC(14,4),
  total_cost      NUMERIC(14,2),
  notes           TEXT,
  read_by         UUID,
  company_id      UUID,
  branch_id       UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_mrp_energy_readings_meter   ON mrp_energy_readings (meter_id, reading_date DESC);
CREATE INDEX IF NOT EXISTS idx_mrp_energy_readings_company ON mrp_energy_readings (company_id);

CREATE TABLE IF NOT EXISTS mrp_energy_allocations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  period_start        DATE NOT NULL,
  period_end          DATE NOT NULL,
  work_center_id      UUID NOT NULL REFERENCES mrp_work_centers(id),
  meter_id            UUID REFERENCES mrp_energy_meters(id),
  energy_type         VARCHAR(50) NOT NULL,
  consumption         NUMERIC(20,4),
  cost                NUMERIC(14,2),
  allocation_method   VARCHAR(30) NOT NULL DEFAULT 'direct'
                        CHECK (allocation_method IN ('direct','machine_hours','output_units','floor_area','headcount')),
  allocation_factor   NUMERIC(10,6) NOT NULL DEFAULT 1,
  company_id          UUID,
  branch_id           UUID,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by          UUID,
  updated_by          UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_energy_alloc_wc      ON mrp_energy_allocations (work_center_id);
CREATE INDEX IF NOT EXISTS idx_mrp_energy_alloc_company ON mrp_energy_allocations (company_id);

CREATE TABLE IF NOT EXISTS mrp_generator_logs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  generator_name  VARCHAR(200),
  work_center_id  UUID REFERENCES mrp_work_centers(id),
  event_type      VARCHAR(30) NOT NULL
                    CHECK (event_type IN ('start','stop','fuel_added','maintenance')),
  event_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  run_hours       NUMERIC(10,2),
  fuel_litres     NUMERIC(10,2),
  fuel_cost       NUMERIC(14,2),
  reason          VARCHAR(200),
  notes           TEXT,
  recorded_by     UUID,
  company_id      UUID,
  branch_id       UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_mrp_generator_logs_wc      ON mrp_generator_logs (work_center_id);
CREATE INDEX IF NOT EXISTS idx_mrp_generator_logs_company ON mrp_generator_logs (company_id);

-- ╔══════════════════════════════════════════════════════════════════════════════╗
-- ║ 5. EFDA COMPLIANCE (GMP / GDP / GSP)                                       ║
-- ╚══════════════════════════════════════════════════════════════════════════════╝

CREATE TABLE IF NOT EXISTS mrp_batch_records (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mo_id           UUID REFERENCES mrp_manufacturing_orders(id),
  batch_number    VARCHAR(100) NOT NULL,
  product_id      UUID REFERENCES products(id),
  record_type     VARCHAR(50) NOT NULL
                    CHECK (record_type IN ('production','packaging','cleaning','line_clearance')),
  status          VARCHAR(30) NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft','in_progress','review','approved','rejected')),
  started_at      TIMESTAMPTZ,
  completed_at    TIMESTAMPTZ,
  reviewed_by     UUID,
  reviewed_at     TIMESTAMPTZ,
  approved_by     UUID,
  approved_at     TIMESTAMPTZ,
  notes           TEXT,
  attachments     JSONB NOT NULL DEFAULT '[]',
  company_id      UUID,
  branch_id       UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by      UUID,
  updated_by      UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_batch_records_mo      ON mrp_batch_records (mo_id);
CREATE INDEX IF NOT EXISTS idx_mrp_batch_records_product ON mrp_batch_records (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_batch_records_company ON mrp_batch_records (company_id);

CREATE TABLE IF NOT EXISTS mrp_cleaning_logs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  equipment_id    UUID REFERENCES mrp_equipment(id),
  work_center_id  UUID REFERENCES mrp_work_centers(id),
  cleaning_type   VARCHAR(50) NOT NULL
                    CHECK (cleaning_type IN ('routine','deep','line_clearance','sanitization','sterilization')),
  product_before  VARCHAR(200),
  product_after   VARCHAR(200),
  started_at      TIMESTAMPTZ NOT NULL,
  completed_at    TIMESTAMPTZ,
  performed_by    UUID,
  verified_by     UUID,
  verified_at     TIMESTAMPTZ,
  status          VARCHAR(20) NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','in_progress','completed','verified','failed')),
  result          VARCHAR(20) CHECK (result IN ('pass','fail','conditional')),
  swab_result     VARCHAR(200),
  notes           TEXT,
  company_id      UUID,
  branch_id       UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by      UUID,
  updated_by      UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_cleaning_logs_equipment ON mrp_cleaning_logs (equipment_id);
CREATE INDEX IF NOT EXISTS idx_mrp_cleaning_logs_wc       ON mrp_cleaning_logs (work_center_id);
CREATE INDEX IF NOT EXISTS idx_mrp_cleaning_logs_company  ON mrp_cleaning_logs (company_id);

CREATE TABLE IF NOT EXISTS mrp_environmental_monitoring (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  location        VARCHAR(200) NOT NULL,
  monitoring_type VARCHAR(50) NOT NULL
                    CHECK (monitoring_type IN ('temperature','humidity','particulate','microbial','differential_pressure')),
  reading_value   NUMERIC(14,4),
  unit            VARCHAR(50),
  min_limit       NUMERIC(14,4),
  max_limit       NUMERIC(14,4),
  result          VARCHAR(20) CHECK (result IN ('within_limits','out_of_limits','alert')),
  reading_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_by         UUID,
  iot_device_id   UUID REFERENCES mrp_iot_devices(id),
  work_center_id  UUID REFERENCES mrp_work_centers(id),
  notes           TEXT,
  company_id      UUID,
  branch_id       UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_mrp_env_monitoring_wc      ON mrp_environmental_monitoring (work_center_id);
CREATE INDEX IF NOT EXISTS idx_mrp_env_monitoring_company ON mrp_environmental_monitoring (company_id);

CREATE TABLE IF NOT EXISTS mrp_calibration_records (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  equipment_id          UUID NOT NULL REFERENCES mrp_equipment(id),
  calibration_type      VARCHAR(50) NOT NULL
                          CHECK (calibration_type IN ('initial','periodic','after_repair','verification')),
  calibrated_at         DATE NOT NULL,
  next_calibration      DATE,
  performed_by          UUID,
  performed_by_external VARCHAR(200),
  certificate_number    VARCHAR(200),
  standard_used         VARCHAR(200),
  standard_traceable_to VARCHAR(200),
  result                VARCHAR(20) NOT NULL CHECK (result IN ('pass','fail','adjusted')),
  as_found              JSONB NOT NULL DEFAULT '{}',
  as_left               JSONB NOT NULL DEFAULT '{}',
  notes                 TEXT,
  attachments           JSONB NOT NULL DEFAULT '[]',
  company_id            UUID,
  branch_id             UUID,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by            UUID,
  updated_by            UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_calibration_equipment ON mrp_calibration_records (equipment_id);
CREATE INDEX IF NOT EXISTS idx_mrp_calibration_company   ON mrp_calibration_records (company_id);

CREATE TABLE IF NOT EXISTS mrp_product_registrations (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id              UUID NOT NULL REFERENCES products(id),
  registration_type       VARCHAR(50) NOT NULL
                            CHECK (registration_type IN ('food','drug','cosmetic','medical_device','supplement','traditional_medicine')),
  registration_number     VARCHAR(200),
  efda_reference          VARCHAR(200),
  status                  VARCHAR(30) NOT NULL DEFAULT 'pending'
                            CHECK (status IN ('pending','submitted','under_review','approved','rejected','suspended','expired','renewed')),
  submitted_at            DATE,
  approved_at             DATE,
  expires_at              DATE,
  renewal_due             DATE,
  marketing_authorization VARCHAR(200),
  conditions              TEXT,
  attachments             JSONB NOT NULL DEFAULT '[]',
  company_id              UUID,
  branch_id               UUID,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by              UUID,
  updated_by              UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_product_reg_product ON mrp_product_registrations (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_product_reg_company ON mrp_product_registrations (company_id);

CREATE TABLE IF NOT EXISTS mrp_deviation_logs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type       VARCHAR(50) CHECK (source_type IN ('batch_record','cleaning','environmental','calibration','process','material')),
  source_id         UUID,
  deviation_number  VARCHAR(100),
  description       TEXT NOT NULL,
  severity          VARCHAR(20) NOT NULL CHECK (severity IN ('minor','major','critical')),
  root_cause        TEXT,
  corrective_action TEXT,
  capa_id           UUID REFERENCES mrp_capa(id),
  status            VARCHAR(30) NOT NULL DEFAULT 'open'
                      CHECK (status IN ('open','investigating','resolved','closed')),
  reported_by       UUID,
  resolved_by       UUID,
  resolved_at       TIMESTAMPTZ,
  company_id        UUID,
  branch_id         UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_mrp_deviation_logs_capa    ON mrp_deviation_logs (capa_id);
CREATE INDEX IF NOT EXISTS idx_mrp_deviation_logs_company ON mrp_deviation_logs (company_id);

-- ╔══════════════════════════════════════════════════════════════════════════════╗
-- ║ 6. INSTITUTE OF ETHIOPIAN STANDARDS (IES)                                  ║
-- ╚══════════════════════════════════════════════════════════════════════════════╝

CREATE TABLE IF NOT EXISTS mrp_product_standards (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id      UUID REFERENCES products(id),
  category_id     UUID REFERENCES product_categories(id),
  standard_number VARCHAR(100) NOT NULL,
  standard_title  VARCHAR(500),
  ies_edition     VARCHAR(50),
  effective_date  DATE,
  status          VARCHAR(30) NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active','superseded','withdrawn')),
  notes           TEXT,
  company_id      UUID,
  branch_id       UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by      UUID,
  updated_by      UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_product_standards_product  ON mrp_product_standards (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_product_standards_category ON mrp_product_standards (category_id);
CREATE INDEX IF NOT EXISTS idx_mrp_product_standards_company  ON mrp_product_standards (company_id);

CREATE TABLE IF NOT EXISTS mrp_es_mark_authorizations (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id            UUID NOT NULL REFERENCES products(id),
  authorization_number  VARCHAR(200),
  authorized_at         DATE,
  expires_at            DATE,
  renewal_due           DATE,
  status                VARCHAR(30) NOT NULL DEFAULT 'active'
                          CHECK (status IN ('pending','active','suspended','expired','renewed','withdrawn')),
  scope_description     TEXT,
  conditions            TEXT,
  company_id            UUID,
  branch_id             UUID,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by            UUID,
  updated_by            UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_es_mark_product ON mrp_es_mark_authorizations (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_es_mark_company ON mrp_es_mark_authorizations (company_id);

CREATE TABLE IF NOT EXISTS mrp_conformity_certificates (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id        UUID REFERENCES products(id),
  certificate_number VARCHAR(200) NOT NULL,
  issuing_body      VARCHAR(200) NOT NULL DEFAULT 'ECAE',
  certificate_type  VARCHAR(50) NOT NULL
                      CHECK (certificate_type IN ('product','system','inspection')),
  issued_at         DATE NOT NULL,
  expires_at        DATE,
  status            VARCHAR(30) NOT NULL DEFAULT 'valid'
                      CHECK (status IN ('valid','expired','suspended','withdrawn')),
  scope_description TEXT,
  standard_id       UUID REFERENCES mrp_product_standards(id),
  attachments       JSONB NOT NULL DEFAULT '[]',
  company_id        UUID,
  branch_id         UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by        UUID,
  updated_by        UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_conformity_cert_product  ON mrp_conformity_certificates (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_conformity_cert_standard ON mrp_conformity_certificates (standard_id);
CREATE INDEX IF NOT EXISTS idx_mrp_conformity_cert_company  ON mrp_conformity_certificates (company_id);

CREATE TABLE IF NOT EXISTS mrp_metrology_records (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  equipment_id            UUID NOT NULL REFERENCES mrp_equipment(id),
  instrument_type         VARCHAR(200),
  serial_number           VARCHAR(200),
  calibration_certificate VARCHAR(200),
  calibrated_by           VARCHAR(200) NOT NULL DEFAULT 'Ethiopian Metrology Institute',
  calibrated_at           DATE NOT NULL,
  valid_until             DATE,
  traceable_to            VARCHAR(200),
  uncertainty             NUMERIC(20,8),
  unit                    VARCHAR(50),
  status                  VARCHAR(20) NOT NULL DEFAULT 'valid'
                            CHECK (status IN ('valid','expired','suspended')),
  company_id              UUID,
  branch_id               UUID,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by              UUID,
  updated_by              UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_metrology_equipment ON mrp_metrology_records (equipment_id);
CREATE INDEX IF NOT EXISTS idx_mrp_metrology_company   ON mrp_metrology_records (company_id);

CREATE TABLE IF NOT EXISTS mrp_accredited_lab_results (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id            UUID REFERENCES products(id),
  lab_name              VARCHAR(200) NOT NULL,
  accreditation_number  VARCHAR(200),
  test_report_number    VARCHAR(200),
  tested_at             DATE NOT NULL,
  parameters            JSONB NOT NULL DEFAULT '[]',
  overall_result        VARCHAR(20) CHECK (overall_result IN ('pass','fail','conditional')),
  notes                 TEXT,
  attachments           JSONB NOT NULL DEFAULT '[]',
  standard_id           UUID REFERENCES mrp_product_standards(id),
  company_id            UUID,
  branch_id             UUID,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by            UUID,
  updated_by            UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_accredited_lab_product  ON mrp_accredited_lab_results (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_accredited_lab_standard ON mrp_accredited_lab_results (standard_id);
CREATE INDEX IF NOT EXISTS idx_mrp_accredited_lab_company  ON mrp_accredited_lab_results (company_id);

-- ╔══════════════════════════════════════════════════════════════════════════════╗
-- ║ 7. IMPORTED RAW MATERIALS                                                  ║
-- ╚══════════════════════════════════════════════════════════════════════════════╝

CREATE TABLE IF NOT EXISTS mrp_lc_allocations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lc_number       VARCHAR(200) NOT NULL,
  opening_bank    VARCHAR(200),
  amount          NUMERIC(20,2),
  currency        VARCHAR(10) NOT NULL DEFAULT 'USD',
  forex_rate      NUMERIC(14,6),
  forex_allocated NUMERIC(20,2),
  allocated_date  DATE,
  product_id      UUID REFERENCES products(id),
  po_id           UUID,
  status          VARCHAR(30) NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','opened','partially_used','used','expired','cancelled')),
  expires_at      DATE,
  notes           TEXT,
  company_id      UUID,
  branch_id       UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by      UUID,
  updated_by      UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_lc_alloc_product ON mrp_lc_allocations (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_lc_alloc_company ON mrp_lc_allocations (company_id);

CREATE TABLE IF NOT EXISTS mrp_customs_declarations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  declaration_number  VARCHAR(200) NOT NULL,
  declaration_type    VARCHAR(50) NOT NULL
                        CHECK (declaration_type IN ('import','transit','warehouse','re_export','temporary')),
  customs_office      VARCHAR(200),
  filed_at            DATE,
  cleared_at          DATE,
  status              VARCHAR(30) NOT NULL DEFAULT 'filed'
                        CHECK (status IN ('filed','under_assessment','assessed','paid','cleared','released','disputed')),
  duty_amount         NUMERIC(14,2),
  vat_amount          NUMERIC(14,2),
  sur_tax             NUMERIC(14,2),
  excise_amount       NUMERIC(14,2),
  withholding         NUMERIC(14,2),
  total_tax           NUMERIC(14,2),
  hs_code             VARCHAR(20),
  origin_country      VARCHAR(100),
  po_id               UUID,
  lc_id               UUID REFERENCES mrp_lc_allocations(id),
  notes               TEXT,
  attachments         JSONB NOT NULL DEFAULT '[]',
  company_id          UUID,
  branch_id           UUID,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by          UUID,
  updated_by          UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_customs_decl_lc      ON mrp_customs_declarations (lc_id);
CREATE INDEX IF NOT EXISTS idx_mrp_customs_decl_company ON mrp_customs_declarations (company_id);

CREATE TABLE IF NOT EXISTS mrp_landed_costs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id        UUID NOT NULL REFERENCES products(id),
  declaration_id    UUID REFERENCES mrp_customs_declarations(id),
  cost_type         VARCHAR(50) NOT NULL
                      CHECK (cost_type IN ('duty','vat','freight','insurance','handling','clearing','storage','other')),
  amount            NUMERIC(14,2) NOT NULL,
  currency          VARCHAR(10) NOT NULL DEFAULT 'ETB',
  allocated         BOOLEAN NOT NULL DEFAULT false,
  allocated_to_cost BOOLEAN NOT NULL DEFAULT false,
  notes             TEXT,
  company_id        UUID,
  branch_id         UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by        UUID,
  updated_by        UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_landed_costs_product ON mrp_landed_costs (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_landed_costs_decl    ON mrp_landed_costs (declaration_id);
CREATE INDEX IF NOT EXISTS idx_mrp_landed_costs_company ON mrp_landed_costs (company_id);

-- ╔══════════════════════════════════════════════════════════════════════════════╗
-- ║ 8. EXPORT PRODUCTION                                                       ║
-- ╚══════════════════════════════════════════════════════════════════════════════╝

CREATE TABLE IF NOT EXISTS mrp_export_permits (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  permit_number       VARCHAR(200) NOT NULL,
  permit_type         VARCHAR(50) NOT NULL
                        CHECK (permit_type IN ('general','specific','temporary','re_export')),
  product_id          UUID REFERENCES products(id),
  destination_country VARCHAR(100),
  quantity            NUMERIC(20,4),
  unit                VARCHAR(50),
  value_fob           NUMERIC(20,2),
  currency            VARCHAR(10) NOT NULL DEFAULT 'USD',
  issued_at           DATE,
  expires_at          DATE,
  status              VARCHAR(30) NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending','issued','used','expired','cancelled')),
  issuing_authority   VARCHAR(200),
  notes               TEXT,
  company_id          UUID,
  branch_id           UUID,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by          UUID,
  updated_by          UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_export_permits_product ON mrp_export_permits (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_export_permits_company ON mrp_export_permits (company_id);

CREATE TABLE IF NOT EXISTS mrp_duty_drawbacks (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_number    VARCHAR(200),
  export_permit_id      UUID REFERENCES mrp_export_permits(id),
  mo_id                 UUID REFERENCES mrp_manufacturing_orders(id),
  product_id            UUID REFERENCES products(id),
  imported_material_id  UUID REFERENCES products(id),
  duty_paid             NUMERIC(14,2),
  drawback_amount       NUMERIC(14,2),
  voucher_number        VARCHAR(200),
  status                VARCHAR(30) NOT NULL DEFAULT 'pending'
                          CHECK (status IN ('pending','submitted','approved','paid','rejected')),
  submitted_at          DATE,
  approved_at           DATE,
  paid_at               DATE,
  notes                 TEXT,
  company_id            UUID,
  branch_id             UUID,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by            UUID,
  updated_by            UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_duty_drawbacks_permit  ON mrp_duty_drawbacks (export_permit_id);
CREATE INDEX IF NOT EXISTS idx_mrp_duty_drawbacks_mo      ON mrp_duty_drawbacks (mo_id);
CREATE INDEX IF NOT EXISTS idx_mrp_duty_drawbacks_company ON mrp_duty_drawbacks (company_id);

CREATE TABLE IF NOT EXISTS mrp_buyer_compliance (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_name          VARCHAR(200) NOT NULL,
  buyer_country       VARCHAR(100),
  compliance_type     VARCHAR(50) NOT NULL
                        CHECK (compliance_type IN ('eu_deforestation','organic','fairtrade','rainforest','utz','global_gap','other')),
  certificate_number  VARCHAR(200),
  valid_from          DATE,
  valid_until         DATE,
  status              VARCHAR(30) NOT NULL DEFAULT 'active'
                        CHECK (status IN ('active','expired','suspended','withdrawn')),
  audited_by          VARCHAR(200),
  last_audit_date     DATE,
  next_audit_date     DATE,
  documents           JSONB NOT NULL DEFAULT '[]',
  company_id          UUID,
  branch_id           UUID,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by          UUID,
  updated_by          UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_buyer_compliance_company ON mrp_buyer_compliance (company_id);

CREATE TABLE IF NOT EXISTS mrp_coffee_traceability (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id          UUID REFERENCES products(id),
  mo_id               UUID REFERENCES mrp_manufacturing_orders(id),
  ecx_grade           VARCHAR(50),
  washing_station     VARCHAR(200),
  farm_name           VARCHAR(200),
  farm_region         VARCHAR(200),
  farm_geolocation    VARCHAR(100),
  altitude_meters     INT,
  harvest_season      VARCHAR(50),
  processing_method   VARCHAR(50)
                        CHECK (processing_method IN ('washed','natural','honey','semi_washed')),
  certification       JSONB NOT NULL DEFAULT '[]',
  eu_ddr_compliant    BOOLEAN NOT NULL DEFAULT false,
  notes               TEXT,
  company_id          UUID,
  branch_id           UUID,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by          UUID,
  updated_by          UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_coffee_trace_product ON mrp_coffee_traceability (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_coffee_trace_mo      ON mrp_coffee_traceability (mo_id);
CREATE INDEX IF NOT EXISTS idx_mrp_coffee_trace_company ON mrp_coffee_traceability (company_id);

-- ╔══════════════════════════════════════════════════════════════════════════════╗
-- ║ 9. INDUSTRIAL-PARK OPERATIONS                                              ║
-- ╚══════════════════════════════════════════════════════════════════════════════╝

CREATE TABLE IF NOT EXISTS mrp_park_registrations (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  park_name                   VARCHAR(200) NOT NULL,
  park_type                   VARCHAR(50)
                                CHECK (park_type IN ('industrial','agro_processing','ict','textile','integrated')),
  tenant_registration_number  VARCHAR(200),
  shed_number                 VARCHAR(100),
  lease_start                 DATE,
  lease_end                   DATE,
  status                      VARCHAR(30) NOT NULL DEFAULT 'active'
                                CHECK (status IN ('active','suspended','terminated')),
  investment_permit_number    VARCHAR(200),
  sector                      VARCHAR(200),
  notes                       TEXT,
  company_id                  UUID,
  branch_id                   UUID,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by                  UUID,
  updated_by                  UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_park_reg_company ON mrp_park_registrations (company_id);

CREATE TABLE IF NOT EXISTS mrp_park_reports (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  park_id         UUID NOT NULL REFERENCES mrp_park_registrations(id),
  report_type     VARCHAR(50) NOT NULL
                    CHECK (report_type IN ('production','employment','export','utility','environmental','investment')),
  period_start    DATE NOT NULL,
  period_end      DATE NOT NULL,
  data            JSONB NOT NULL DEFAULT '{}',
  submitted       BOOLEAN NOT NULL DEFAULT false,
  submitted_at    TIMESTAMPTZ,
  status          VARCHAR(30) NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft','submitted','accepted','returned')),
  notes           TEXT,
  company_id      UUID,
  branch_id       UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by      UUID,
  updated_by      UUID
);
CREATE INDEX IF NOT EXISTS idx_mrp_park_reports_park    ON mrp_park_reports (park_id);
CREATE INDEX IF NOT EXISTS idx_mrp_park_reports_company ON mrp_park_reports (company_id);

CREATE TABLE IF NOT EXISTS mrp_effluent_logs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  park_id         UUID REFERENCES mrp_park_registrations(id),
  work_center_id  UUID REFERENCES mrp_work_centers(id),
  log_date        DATE NOT NULL,
  effluent_type   VARCHAR(50) NOT NULL
                    CHECK (effluent_type IN ('wastewater','air_emission','solid_waste','hazardous','noise')),
  parameter       VARCHAR(200),
  measured_value  NUMERIC(20,6),
  unit            VARCHAR(50),
  permitted_limit NUMERIC(20,6),
  compliant       BOOLEAN,
  monitored_by    UUID,
  notes           TEXT,
  company_id      UUID,
  branch_id       UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_mrp_effluent_logs_park    ON mrp_effluent_logs (park_id);
CREATE INDEX IF NOT EXISTS idx_mrp_effluent_logs_company ON mrp_effluent_logs (company_id);

-- ╔══════════════════════════════════════════════════════════════════════════════╗
-- ║ 10. SECTOR TEMPLATES (catalog — no company/branch)                         ║
-- ╚══════════════════════════════════════════════════════════════════════════════╝

CREATE TABLE IF NOT EXISTS mrp_sector_templates (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sector_key                VARCHAR(50) NOT NULL UNIQUE,
  sector_name               VARCHAR(200) NOT NULL,
  description               TEXT,
  default_work_center_types JSONB NOT NULL DEFAULT '[]',
  default_quality_parameters JSONB NOT NULL DEFAULT '[]',
  default_bom_structure     JSONB NOT NULL DEFAULT '{}',
  regulatory_requirements   JSONB NOT NULL DEFAULT '[]',
  common_equipment          JSONB NOT NULL DEFAULT '[]',
  active                    BOOLEAN NOT NULL DEFAULT true,
  company_id                UUID,
  branch_id                 UUID,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Seed the sector templates
INSERT INTO mrp_sector_templates (sector_key, sector_name, description) VALUES
  ('flour_feed',    'Flour & Feed Mills',            'Grain milling, feed production and blending'),
  ('edible_oil',    'Edible Oil',                    'Oilseed crushing, refining and packaging'),
  ('beverages',     'Beverages & Water Bottling',    'Soft drinks, water, beer, wine and spirits'),
  ('dairy',         'Dairy',                         'Milk processing, cheese, yoghurt, butter'),
  ('coffee_tea',    'Coffee & Tea Processing',       'Roasting, grinding, blending and packaging'),
  ('pharma',        'Pharmaceuticals',               'Drug manufacturing with GMP and EFDA compliance'),
  ('textile',       'Textile & Garment',             'Cut-make-trim with size-color bundles'),
  ('tannery',       'Tannery & Leather Goods',       'Tanning, finishing and leather product manufacturing'),
  ('cement',        'Cement & Blocks',               'Cement, concrete blocks, bricks and tiles'),
  ('plastics',      'Plastics & Packaging',          'Injection moulding, extrusion, blown film'),
  ('furniture',     'Furniture',                     'Wood, metal and upholstered furniture manufacturing')
ON CONFLICT (sector_key) DO NOTHING;

-- ╔══════════════════════════════════════════════════════════════════════════════╗
-- ║ 11. SETTINGS ADDITIONS (Ethiopian calendar, costing, sector)               ║
-- ╚══════════════════════════════════════════════════════════════════════════════╝

ALTER TABLE mrp_settings ADD COLUMN IF NOT EXISTS use_ethiopian_calendar BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE mrp_settings ADD COLUMN IF NOT EXISTS default_costing_currency VARCHAR(10) NOT NULL DEFAULT 'ETB';
ALTER TABLE mrp_settings ADD COLUMN IF NOT EXISTS sector_template_id UUID REFERENCES mrp_sector_templates(id);

-- ╔══════════════════════════════════════════════════════════════════════════════╗
-- ║ 12. AI PRODUCTION PLANNER                                                  ║
-- ╚══════════════════════════════════════════════════════════════════════════════╝

CREATE TABLE IF NOT EXISTS mrp_ai_planning_runs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_type        VARCHAR(50) NOT NULL
                    CHECK (run_type IN ('schedule_suggestion','capacity_analysis','material_forecast')),
  parameters      JSONB NOT NULL DEFAULT '{}',
  result          JSONB,
  status          VARCHAR(20) NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','running','completed','failed')),
  started_at      TIMESTAMPTZ,
  completed_at    TIMESTAMPTZ,
  requested_by    UUID,
  company_id      UUID,
  branch_id       UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_mrp_ai_planning_company ON mrp_ai_planning_runs (company_id);

-- ╔══════════════════════════════════════════════════════════════════════════════╗
-- ║ 13. AI QUALITY ASSISTANT                                                   ║
-- ╚══════════════════════════════════════════════════════════════════════════════╝

CREATE TABLE IF NOT EXISTS mrp_ai_quality_analyses (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  analysis_type   VARCHAR(50) NOT NULL
                    CHECK (analysis_type IN ('anomaly_detection','capa_draft','sop_qa','trend_analysis')),
  input_data      JSONB NOT NULL DEFAULT '{}',
  result          JSONB,
  status          VARCHAR(20) NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','running','completed','failed')),
  started_at      TIMESTAMPTZ,
  completed_at    TIMESTAMPTZ,
  requested_by    UUID,
  company_id      UUID,
  branch_id       UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_mrp_ai_quality_company ON mrp_ai_quality_analyses (company_id);

-- ── Excise removals (factory exit tracking) ─────────────────────────
CREATE TABLE IF NOT EXISTS mrp_excise_removals (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id      UUID,
  quantity        NUMERIC(20,4) NOT NULL DEFAULT 1,
  stamp_serial    VARCHAR(100),
  destination     VARCHAR(255),
  removal_date    DATE,
  company_id      UUID,
  branch_id       UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_mrp_excise_removals_company ON mrp_excise_removals (company_id);
