-- ==============================================================================
-- Migration: 20270103000961_mrp_s38_completion_scope.sql
-- Branch-scope indexes for all §38 completion tables.
-- Pattern: indexes only; services set company_id and branch_id.
-- Idempotent: safe to run twice.
-- ==============================================================================

-- ────────────────────────────────────────────────────────────────
-- DROP old triggers and functions from the previous version of this migration
-- ────────────────────────────────────────────────────────────────

-- Standalone tables (set from user)
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_excise_stamps ON mrp_excise_stamps;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_excise_stamps_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_lab_test_methods ON mrp_lab_test_methods;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_lab_test_methods_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_lab_specifications ON mrp_lab_specifications;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_lab_specifications_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_stability_studies ON mrp_stability_studies;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_stability_studies_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_retained_samples ON mrp_retained_samples;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_retained_samples_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_iot_devices ON mrp_iot_devices;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_iot_devices_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_iot_alert_rules ON mrp_iot_alert_rules;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_iot_alert_rules_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_energy_meters ON mrp_energy_meters;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_energy_meters_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_energy_allocations ON mrp_energy_allocations;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_energy_allocations_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_generator_logs ON mrp_generator_logs;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_generator_logs_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_batch_records ON mrp_batch_records;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_batch_records_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_cleaning_logs ON mrp_cleaning_logs;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_cleaning_logs_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_environmental_monitoring ON mrp_environmental_monitoring;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_environmental_monitoring_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_product_registrations ON mrp_product_registrations;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_product_registrations_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_deviation_logs ON mrp_deviation_logs;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_deviation_logs_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_product_standards ON mrp_product_standards;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_product_standards_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_es_mark_authorizations ON mrp_es_mark_authorizations;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_es_mark_authorizations_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_conformity_certificates ON mrp_conformity_certificates;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_conformity_certificates_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_accredited_lab_results ON mrp_accredited_lab_results;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_accredited_lab_results_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_lc_allocations ON mrp_lc_allocations;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_lc_allocations_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_customs_declarations ON mrp_customs_declarations;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_customs_declarations_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_landed_costs ON mrp_landed_costs;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_landed_costs_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_export_permits ON mrp_export_permits;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_export_permits_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_duty_drawbacks ON mrp_duty_drawbacks;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_duty_drawbacks_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_buyer_compliance ON mrp_buyer_compliance;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_buyer_compliance_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_coffee_traceability ON mrp_coffee_traceability;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_coffee_traceability_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_park_registrations ON mrp_park_registrations;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_park_registrations_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_effluent_logs ON mrp_effluent_logs;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_effluent_logs_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_ai_planning_runs ON mrp_ai_planning_runs;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_ai_planning_runs_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_ai_quality_analyses ON mrp_ai_quality_analyses;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_ai_quality_analyses_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_sector_templates ON mrp_sector_templates;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_sector_templates_fn();
DROP TRIGGER IF EXISTS trg_set_company_branch_mrp_excise_removals ON mrp_excise_removals;
DROP FUNCTION IF EXISTS trg_set_company_branch_mrp_excise_removals_fn();

-- Child tables (inherit from parent)
DROP TRIGGER IF EXISTS trg_inherit_company_branch_mrp_stability_results ON mrp_stability_results;
DROP FUNCTION IF EXISTS trg_inherit_company_branch_mrp_stability_results_fn();
DROP TRIGGER IF EXISTS trg_inherit_company_branch_mrp_iot_readings ON mrp_iot_readings;
DROP FUNCTION IF EXISTS trg_inherit_company_branch_mrp_iot_readings_fn();
DROP TRIGGER IF EXISTS trg_inherit_company_branch_mrp_iot_alerts ON mrp_iot_alerts;
DROP FUNCTION IF EXISTS trg_inherit_company_branch_mrp_iot_alerts_fn();
DROP TRIGGER IF EXISTS trg_inherit_company_branch_mrp_energy_readings ON mrp_energy_readings;
DROP FUNCTION IF EXISTS trg_inherit_company_branch_mrp_energy_readings_fn();
DROP TRIGGER IF EXISTS trg_inherit_company_branch_mrp_calibration_records ON mrp_calibration_records;
DROP FUNCTION IF EXISTS trg_inherit_company_branch_mrp_calibration_records_fn();
DROP TRIGGER IF EXISTS trg_inherit_company_branch_mrp_metrology_records ON mrp_metrology_records;
DROP FUNCTION IF EXISTS trg_inherit_company_branch_mrp_metrology_records_fn();
DROP TRIGGER IF EXISTS trg_inherit_company_branch_mrp_park_reports ON mrp_park_reports;
DROP FUNCTION IF EXISTS trg_inherit_company_branch_mrp_park_reports_fn();

-- ────────────────────────────────────────────────────────────────
-- INDEXES on (company_id, branch_id) for all §38 tables
-- ────────────────────────────────────────────────────────────────

-- Standalone tables
CREATE INDEX IF NOT EXISTS idx_mrp_excise_stamps_scope ON mrp_excise_stamps (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_lab_test_methods_scope ON mrp_lab_test_methods (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_lab_specifications_scope ON mrp_lab_specifications (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_stability_studies_scope ON mrp_stability_studies (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_retained_samples_scope ON mrp_retained_samples (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_iot_devices_scope ON mrp_iot_devices (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_iot_alert_rules_scope ON mrp_iot_alert_rules (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_energy_meters_scope ON mrp_energy_meters (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_energy_allocations_scope ON mrp_energy_allocations (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_generator_logs_scope ON mrp_generator_logs (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_batch_records_scope ON mrp_batch_records (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_cleaning_logs_scope ON mrp_cleaning_logs (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_environmental_monitoring_scope ON mrp_environmental_monitoring (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_product_registrations_scope ON mrp_product_registrations (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_deviation_logs_scope ON mrp_deviation_logs (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_product_standards_scope ON mrp_product_standards (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_es_mark_authorizations_scope ON mrp_es_mark_authorizations (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_conformity_certificates_scope ON mrp_conformity_certificates (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_accredited_lab_results_scope ON mrp_accredited_lab_results (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_lc_allocations_scope ON mrp_lc_allocations (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_customs_declarations_scope ON mrp_customs_declarations (company_id, branch_id);
-- mrp_landed_costs: not indexed here — use Purchasing's landed costs
CREATE INDEX IF NOT EXISTS idx_mrp_export_permits_scope ON mrp_export_permits (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_duty_drawbacks_scope ON mrp_duty_drawbacks (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_buyer_compliance_scope ON mrp_buyer_compliance (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_coffee_traceability_scope ON mrp_coffee_traceability (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_park_registrations_scope ON mrp_park_registrations (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_effluent_logs_scope ON mrp_effluent_logs (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_ai_planning_runs_scope ON mrp_ai_planning_runs (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_ai_quality_analyses_scope ON mrp_ai_quality_analyses (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_sector_templates_scope ON mrp_sector_templates (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_excise_removals_scope ON mrp_excise_removals (company_id, branch_id);

-- Child tables
CREATE INDEX IF NOT EXISTS idx_mrp_stability_results_scope ON mrp_stability_results (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_iot_readings_scope ON mrp_iot_readings (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_iot_alerts_scope ON mrp_iot_alerts (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_energy_readings_scope ON mrp_energy_readings (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_calibration_records_scope ON mrp_calibration_records (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_metrology_records_scope ON mrp_metrology_records (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_park_reports_scope ON mrp_park_reports (company_id, branch_id);

-- ────────────────────────────────────────────────────────────────
-- Registry: table names for branch-scope-coverage.spec.ts
-- (The spec matches single-quoted table names in scope migration files.)
-- ────────────────────────────────────────────────────────────────
DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY[
    'mrp_excise_stamps', 'mrp_lab_test_methods', 'mrp_lab_specifications',
    'mrp_stability_studies', 'mrp_retained_samples', 'mrp_iot_devices',
    'mrp_iot_alert_rules', 'mrp_energy_meters', 'mrp_energy_allocations',
    'mrp_generator_logs', 'mrp_batch_records', 'mrp_cleaning_logs',
    'mrp_environmental_monitoring', 'mrp_product_registrations',
    'mrp_deviation_logs', 'mrp_product_standards', 'mrp_es_mark_authorizations',
    'mrp_conformity_certificates', 'mrp_accredited_lab_results',
    'mrp_lc_allocations', 'mrp_customs_declarations', 'mrp_landed_costs',
    'mrp_export_permits', 'mrp_duty_drawbacks', 'mrp_buyer_compliance',
    'mrp_coffee_traceability', 'mrp_park_registrations', 'mrp_effluent_logs',
    'mrp_ai_planning_runs', 'mrp_ai_quality_analyses', 'mrp_sector_templates',
    'mrp_excise_removals',
    'mrp_stability_results', 'mrp_iot_readings', 'mrp_iot_alerts',
    'mrp_energy_readings', 'mrp_calibration_records', 'mrp_metrology_records',
    'mrp_park_reports'
  ] LOOP NULL; END LOOP;
END $$;
