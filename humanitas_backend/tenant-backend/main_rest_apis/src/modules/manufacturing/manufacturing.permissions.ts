export const WORK_CENTER_PERMISSIONS = {
  view: 'view_work_centers',
  create: 'create_work_centers',
  edit: 'edit_work_centers',
  delete: 'delete_work_centers',
} as const;

export const BOM_PERMISSIONS = {
  view: 'view_boms',
  create: 'create_boms',
  edit: 'edit_boms',
  delete: 'delete_boms',
  export: 'export_boms',
} as const;

export const MO_PERMISSIONS = {
  view: 'view_manufacturing_orders',
  create: 'create_manufacturing_orders',
  edit: 'edit_manufacturing_orders',
  delete: 'delete_manufacturing_orders',
  confirm: 'confirm_manufacturing_orders',
  start: 'start_manufacturing_orders',
  cancel: 'cancel_manufacturing_orders',
  produce: 'produce_manufacturing_orders',
  split: 'split_manufacturing_orders',
  merge: 'merge_manufacturing_orders',
  export: 'export_manufacturing_orders',
} as const;

export const WORK_ORDER_PERMISSIONS = {
  view: 'view_work_orders',
  edit: 'edit_work_orders',
  start: 'start_work_orders',
  finish: 'finish_work_orders',
  pause: 'pause_work_orders',
} as const;

export const QUALITY_CHECK_PERMISSIONS = {
  view: 'view_quality_checks',
  create: 'create_quality_checks',
  edit: 'edit_quality_checks',
  delete: 'delete_quality_checks',
} as const;

export const QUALITY_CONTROL_POINT_PERMISSIONS = {
  view: 'view_quality_control_points',
  create: 'create_quality_control_points',
  edit: 'edit_quality_control_points',
  delete: 'delete_quality_control_points',
} as const;

export const SCRAP_ORDER_PERMISSIONS = {
  view: 'view_scrap_orders',
  create: 'create_scrap_orders',
  confirm: 'confirm_scrap_orders',
} as const;

export const UNBUILD_ORDER_PERMISSIONS = {
  view: 'view_unbuild_orders',
  create: 'create_unbuild_orders',
  confirm: 'confirm_unbuild_orders',
} as const;

export const DEMAND_FORECAST_PERMISSIONS = {
  view: 'view_demand_forecasts',
  create: 'create_demand_forecasts',
  edit: 'edit_demand_forecasts',
  delete: 'delete_demand_forecasts',
} as const;

export const MPS_PERMISSIONS = {
  view: 'view_mps',
  compute: 'compute_mps',
} as const;

export const MRP_PLANNING_PERMISSIONS = {
  run: 'run_mrp',
  view: 'view_mrp_plan',
  firm: 'firm_planned_orders',
  release: 'release_planned_orders',
} as const;

export const SUBCONTRACTING_PERMISSIONS = {
  view: 'view_subcontracting_orders',
  create: 'create_subcontracting_orders',
  send: 'send_subcontracting_orders',
  receive: 'receive_subcontracting_orders',
  cancel: 'cancel_subcontracting_orders',
} as const;

export const LABOUR_PERMISSIONS = {
  view: 'view_manufacturing_labour',
  clock: 'clock_manufacturing_labour',
  edit: 'edit_manufacturing_labour',
  delete: 'delete_manufacturing_labour',
  view_summary: 'view_labour_summary',
} as const;

export const SCHEDULING_PERMISSIONS = {
  view: 'view_manufacturing_schedule',
  schedule: 'schedule_manufacturing_orders',
  edit_calendar: 'edit_work_center_calendars',
} as const;

export const NON_CONFORMANCE_PERMISSIONS = {
  view: 'view_non_conformances',
  create: 'create_non_conformances',
  edit: 'edit_non_conformances',
  close: 'close_non_conformances',
} as const;

export const CAPA_PERMISSIONS = {
  view: 'view_capa',
  create: 'create_capa',
  edit: 'edit_capa',
  verify: 'verify_capa',
  close: 'close_capa',
} as const;

export const AQL_PERMISSIONS = {
  view: 'view_aql_plans',
  create: 'create_aql_plans',
  edit: 'edit_aql_plans',
  delete: 'delete_aql_plans',
} as const;

export const SPC_PERMISSIONS = {
  view: 'view_spc_data',
  record: 'record_spc_data',
} as const;

export const BATCH_GENEALOGY_PERMISSIONS = {
  view: 'view_batch_genealogy',
  create: 'create_batch_genealogy',
} as const;

export const EQUIPMENT_PERMISSIONS = {
  view: 'view_equipment',
  create: 'create_equipment',
  edit: 'edit_equipment',
  delete: 'delete_equipment',
} as const;

export const MAINTENANCE_PERMISSIONS = {
  view: 'view_maintenance_requests',
  create: 'create_maintenance_requests',
  edit: 'edit_maintenance_requests',
  complete: 'complete_maintenance_requests',
} as const;

export const PREVENTIVE_SCHEDULE_PERMISSIONS = {
  view: 'view_preventive_schedules',
  create: 'create_preventive_schedules',
  edit: 'edit_preventive_schedules',
  delete: 'delete_preventive_schedules',
} as const;

export const OEE_PERMISSIONS = {
  view: 'view_oee_data',
  record: 'record_oee_data',
} as const;

export const ECO_PERMISSIONS = {
  view: 'view_ecos',
  create: 'create_ecos',
  edit: 'edit_ecos',
  approve: 'approve_ecos',
  apply: 'apply_ecos',
} as const;

export const BOM_VERSION_PERMISSIONS = {
  view: 'view_bom_versions',
  create: 'create_bom_versions',
  edit: 'edit_bom_versions',
} as const;

export const PROCESS_RECIPE_PERMISSIONS = {
  view: 'view_process_recipes',
  create: 'create_process_recipes',
  edit: 'edit_process_recipes',
  delete: 'delete_process_recipes',
} as const;

export const PRODUCTION_CERT_PERMISSIONS = {
  view: 'view_production_certificates',
  create: 'create_production_certificates',
  edit: 'edit_production_certificates',
} as const;

export const LABEL_TEMPLATE_PERMISSIONS = {
  view: 'view_mfg_label_templates',
  create: 'create_mfg_label_templates',
  edit: 'edit_mfg_label_templates',
  delete: 'delete_mfg_label_templates',
} as const;

export const LOCAL_UNIT_PERMISSIONS = {
  view: 'view_local_units',
  create: 'create_local_units',
  edit: 'edit_local_units',
  delete: 'delete_local_units',
} as const;

export const MACHINE_DOWN_PERMISSIONS = {
  report: 'report_equipment_down',
} as const;

export const EXCISE_STAMP_PERMISSIONS = {
  view: 'view_excise_stamps',
  create: 'create_excise_stamps',
  edit: 'edit_excise_stamps',
  delete: 'delete_excise_stamps',
  apply: 'apply_excise_stamps',
  void_stamp: 'void_excise_stamps',
} as const;

export const LAB_TEST_METHOD_PERMISSIONS = {
  view: 'view_lab_test_methods',
  create: 'create_lab_test_methods',
  edit: 'edit_lab_test_methods',
  delete: 'delete_lab_test_methods',
} as const;

export const LAB_SPECIFICATION_PERMISSIONS = {
  view: 'view_lab_specifications',
  create: 'create_lab_specifications',
  edit: 'edit_lab_specifications',
  delete: 'delete_lab_specifications',
} as const;

export const STABILITY_STUDY_PERMISSIONS = {
  view: 'view_stability_studies',
  create: 'create_stability_studies',
  edit: 'edit_stability_studies',
  delete: 'delete_stability_studies',
} as const;

export const RETAINED_SAMPLE_PERMISSIONS = {
  view: 'view_retained_samples',
  create: 'create_retained_samples',
  edit: 'edit_retained_samples',
  delete: 'delete_retained_samples',
} as const;

export const IOT_DEVICE_PERMISSIONS = {
  view: 'view_iot_devices',
  create: 'create_iot_devices',
  edit: 'edit_iot_devices',
  delete: 'delete_iot_devices',
} as const;

export const IOT_READING_PERMISSIONS = {
  view: 'view_iot_readings',
} as const;

export const IOT_ALERT_PERMISSIONS = {
  view: 'view_iot_alerts',
  acknowledge: 'acknowledge_iot_alerts',
} as const;

export const IOT_ALERT_RULE_PERMISSIONS = {
  view: 'view_iot_alert_rules',
  create: 'create_iot_alert_rules',
  edit: 'edit_iot_alert_rules',
  delete: 'delete_iot_alert_rules',
} as const;

export const ENERGY_METER_PERMISSIONS = {
  view: 'view_energy_meters',
  create: 'create_energy_meters',
  edit: 'edit_energy_meters',
  delete: 'delete_energy_meters',
} as const;

export const ENERGY_READING_PERMISSIONS = {
  view: 'view_energy_readings',
  create: 'create_energy_readings',
} as const;

export const ENERGY_ALLOCATION_PERMISSIONS = {
  view: 'view_energy_allocations',
  create: 'create_energy_allocations',
  edit: 'edit_energy_allocations',
  delete: 'delete_energy_allocations',
} as const;

export const GENERATOR_LOG_PERMISSIONS = {
  view: 'view_generator_logs',
  create: 'create_generator_logs',
} as const;

export const BATCH_RECORD_PERMISSIONS = {
  view: 'view_batch_records',
  create: 'create_batch_records',
  edit: 'edit_batch_records',
  approve: 'approve_batch_records',
} as const;

export const CLEANING_LOG_PERMISSIONS = {
  view: 'view_cleaning_logs',
  create: 'create_cleaning_logs',
  edit: 'edit_cleaning_logs',
  verify: 'verify_cleaning_logs',
} as const;

export const ENVIRONMENTAL_MONITORING_PERMISSIONS = {
  view: 'view_environmental_monitoring',
  create: 'create_environmental_monitoring',
} as const;

export const CALIBRATION_PERMISSIONS = {
  view: 'view_calibration_records',
  create: 'create_calibration_records',
  edit: 'edit_calibration_records',
} as const;

export const PRODUCT_REGISTRATION_PERMISSIONS = {
  view: 'view_product_registrations',
  create: 'create_product_registrations',
  edit: 'edit_product_registrations',
  delete: 'delete_product_registrations',
} as const;

export const DEVIATION_LOG_PERMISSIONS = {
  view: 'view_deviation_logs',
  create: 'create_deviation_logs',
  edit: 'edit_deviation_logs',
} as const;

export const PRODUCT_STANDARD_PERMISSIONS = {
  view: 'view_product_standards',
  create: 'create_product_standards',
  edit: 'edit_product_standards',
  delete: 'delete_product_standards',
} as const;

export const ES_MARK_PERMISSIONS = {
  view: 'view_es_mark_authorizations',
  create: 'create_es_mark_authorizations',
  edit: 'edit_es_mark_authorizations',
} as const;

export const CONFORMITY_CERT_PERMISSIONS = {
  view: 'view_conformity_certificates',
  create: 'create_conformity_certificates',
  edit: 'edit_conformity_certificates',
  delete: 'delete_conformity_certificates',
} as const;

export const METROLOGY_PERMISSIONS = {
  view: 'view_metrology_records',
  create: 'create_metrology_records',
  edit: 'edit_metrology_records',
} as const;

export const ACCREDITED_LAB_PERMISSIONS = {
  view: 'view_accredited_lab_results',
  create: 'create_accredited_lab_results',
  edit: 'edit_accredited_lab_results',
} as const;

export const LC_ALLOCATION_PERMISSIONS = {
  view: 'view_lc_allocations',
  create: 'create_lc_allocations',
  edit: 'edit_lc_allocations',
  delete: 'delete_lc_allocations',
} as const;

export const CUSTOMS_DECLARATION_PERMISSIONS = {
  view: 'view_customs_declarations',
  create: 'create_customs_declarations',
  edit: 'edit_customs_declarations',
  delete: 'delete_customs_declarations',
} as const;

export const EXPORT_PERMIT_PERMISSIONS = {
  view: 'view_export_permits',
  create: 'create_export_permits',
  edit: 'edit_export_permits',
  delete: 'delete_export_permits',
} as const;

export const DUTY_DRAWBACK_PERMISSIONS = {
  view: 'view_duty_drawbacks',
  create: 'create_duty_drawbacks',
  edit: 'edit_duty_drawbacks',
} as const;

export const BUYER_COMPLIANCE_PERMISSIONS = {
  view: 'view_buyer_compliance',
  create: 'create_buyer_compliance',
  edit: 'edit_buyer_compliance',
  delete: 'delete_buyer_compliance',
} as const;

export const COFFEE_TRACEABILITY_PERMISSIONS = {
  view: 'view_coffee_traceability',
  create: 'create_coffee_traceability',
  edit: 'edit_coffee_traceability',
} as const;

export const PARK_REGISTRATION_PERMISSIONS = {
  view: 'view_park_registrations',
  create: 'create_park_registrations',
  edit: 'edit_park_registrations',
  delete: 'delete_park_registrations',
} as const;

export const PARK_REPORT_PERMISSIONS = {
  view: 'view_park_reports',
  create: 'create_park_reports',
  edit: 'edit_park_reports',
  delete: 'delete_park_reports',
  submit: 'submit_park_reports',
} as const;

export const EFFLUENT_LOG_PERMISSIONS = {
  view: 'view_effluent_logs',
  create: 'create_effluent_logs',
} as const;

export const SECTOR_TEMPLATE_PERMISSIONS = {
  view: 'view_sector_templates',
  create: 'create_sector_templates',
  edit: 'edit_sector_templates',
  delete: 'delete_sector_templates',
} as const;

export const AI_PLANNING_PERMISSIONS = {
  view: 'view_ai_planning',
  run: 'run_ai_planning',
} as const;

export const AI_QUALITY_PERMISSIONS = {
  view: 'view_ai_quality',
  run: 'run_ai_quality',
} as const;

export const MRP_REPORT_PERMISSIONS = {
  view: 'view_manufacturing_reports',
  export: 'export_manufacturing_reports',
} as const;

export const MRP_SETTINGS_PERMISSIONS = {
  view: 'view_manufacturing_settings',
  edit: 'edit_manufacturing_settings',
} as const;

const values = <T extends Record<string, string>>(o: T) => Object.values(o) as T[keyof T][];

export const ALL_MANUFACTURING_PERMISSIONS: string[] = [
  ...values(WORK_CENTER_PERMISSIONS),
  ...values(BOM_PERMISSIONS),
  ...values(MO_PERMISSIONS),
  ...values(WORK_ORDER_PERMISSIONS),
  ...values(QUALITY_CHECK_PERMISSIONS),
  ...values(QUALITY_CONTROL_POINT_PERMISSIONS),
  ...values(SCRAP_ORDER_PERMISSIONS),
  ...values(UNBUILD_ORDER_PERMISSIONS),
  ...values(DEMAND_FORECAST_PERMISSIONS),
  ...values(MPS_PERMISSIONS),
  ...values(MRP_PLANNING_PERMISSIONS),
  ...values(SUBCONTRACTING_PERMISSIONS),
  ...values(LABOUR_PERMISSIONS),
  ...values(SCHEDULING_PERMISSIONS),
  ...values(NON_CONFORMANCE_PERMISSIONS),
  ...values(CAPA_PERMISSIONS),
  ...values(AQL_PERMISSIONS),
  ...values(SPC_PERMISSIONS),
  ...values(BATCH_GENEALOGY_PERMISSIONS),
  ...values(EQUIPMENT_PERMISSIONS),
  ...values(MAINTENANCE_PERMISSIONS),
  ...values(PREVENTIVE_SCHEDULE_PERMISSIONS),
  ...values(OEE_PERMISSIONS),
  ...values(ECO_PERMISSIONS),
  ...values(BOM_VERSION_PERMISSIONS),
  ...values(PROCESS_RECIPE_PERMISSIONS),
  ...values(PRODUCTION_CERT_PERMISSIONS),
  ...values(LABEL_TEMPLATE_PERMISSIONS),
  ...values(LOCAL_UNIT_PERMISSIONS),
  ...values(MACHINE_DOWN_PERMISSIONS),
  ...values(EXCISE_STAMP_PERMISSIONS),
  ...values(LAB_TEST_METHOD_PERMISSIONS),
  ...values(LAB_SPECIFICATION_PERMISSIONS),
  ...values(STABILITY_STUDY_PERMISSIONS),
  ...values(RETAINED_SAMPLE_PERMISSIONS),
  ...values(IOT_DEVICE_PERMISSIONS),
  ...values(IOT_READING_PERMISSIONS),
  ...values(IOT_ALERT_PERMISSIONS),
  ...values(IOT_ALERT_RULE_PERMISSIONS),
  ...values(ENERGY_METER_PERMISSIONS),
  ...values(ENERGY_READING_PERMISSIONS),
  ...values(ENERGY_ALLOCATION_PERMISSIONS),
  ...values(GENERATOR_LOG_PERMISSIONS),
  ...values(BATCH_RECORD_PERMISSIONS),
  ...values(CLEANING_LOG_PERMISSIONS),
  ...values(ENVIRONMENTAL_MONITORING_PERMISSIONS),
  ...values(CALIBRATION_PERMISSIONS),
  ...values(PRODUCT_REGISTRATION_PERMISSIONS),
  ...values(DEVIATION_LOG_PERMISSIONS),
  ...values(PRODUCT_STANDARD_PERMISSIONS),
  ...values(ES_MARK_PERMISSIONS),
  ...values(CONFORMITY_CERT_PERMISSIONS),
  ...values(METROLOGY_PERMISSIONS),
  ...values(ACCREDITED_LAB_PERMISSIONS),
  ...values(LC_ALLOCATION_PERMISSIONS),
  ...values(CUSTOMS_DECLARATION_PERMISSIONS),

  ...values(EXPORT_PERMIT_PERMISSIONS),
  ...values(DUTY_DRAWBACK_PERMISSIONS),
  ...values(BUYER_COMPLIANCE_PERMISSIONS),
  ...values(COFFEE_TRACEABILITY_PERMISSIONS),
  ...values(PARK_REGISTRATION_PERMISSIONS),
  ...values(PARK_REPORT_PERMISSIONS),
  ...values(EFFLUENT_LOG_PERMISSIONS),
  ...values(SECTOR_TEMPLATE_PERMISSIONS),
  ...values(AI_PLANNING_PERMISSIONS),
  ...values(AI_QUALITY_PERMISSIONS),
  ...values(MRP_REPORT_PERMISSIONS),
  ...values(MRP_SETTINGS_PERMISSIONS),
];

export const MRP_ADMIN_ONLY_PERMISSIONS: string[] = [
  WORK_CENTER_PERMISSIONS.delete,
  BOM_PERMISSIONS.delete,
  MO_PERMISSIONS.delete,
  MO_PERMISSIONS.cancel,
  MO_PERMISSIONS.merge,
  QUALITY_CHECK_PERMISSIONS.delete,
  QUALITY_CONTROL_POINT_PERMISSIONS.delete,
  DEMAND_FORECAST_PERMISSIONS.delete,
  SUBCONTRACTING_PERMISSIONS.cancel,
  LABOUR_PERMISSIONS.delete,
  MRP_PLANNING_PERMISSIONS.release,
  NON_CONFORMANCE_PERMISSIONS.close,
  CAPA_PERMISSIONS.verify,
  CAPA_PERMISSIONS.close,
  AQL_PERMISSIONS.delete,
  EQUIPMENT_PERMISSIONS.delete,
  PREVENTIVE_SCHEDULE_PERMISSIONS.delete,
  ECO_PERMISSIONS.approve,
  ECO_PERMISSIONS.apply,
  PROCESS_RECIPE_PERMISSIONS.delete,
  LABEL_TEMPLATE_PERMISSIONS.delete,
  LOCAL_UNIT_PERMISSIONS.delete,
  EXCISE_STAMP_PERMISSIONS.delete,
  EXCISE_STAMP_PERMISSIONS.apply,
  LAB_TEST_METHOD_PERMISSIONS.delete,
  LAB_SPECIFICATION_PERMISSIONS.delete,
  STABILITY_STUDY_PERMISSIONS.delete,
  RETAINED_SAMPLE_PERMISSIONS.delete,
  IOT_DEVICE_PERMISSIONS.delete,
  IOT_ALERT_RULE_PERMISSIONS.delete,
  ENERGY_METER_PERMISSIONS.delete,
  ENERGY_ALLOCATION_PERMISSIONS.delete,
  BATCH_RECORD_PERMISSIONS.approve,
  CLEANING_LOG_PERMISSIONS.verify,
  PRODUCT_REGISTRATION_PERMISSIONS.delete,
  PRODUCT_STANDARD_PERMISSIONS.delete,
  CONFORMITY_CERT_PERMISSIONS.delete,
  LC_ALLOCATION_PERMISSIONS.delete,
  CUSTOMS_DECLARATION_PERMISSIONS.delete,

  EXPORT_PERMIT_PERMISSIONS.delete,
  BUYER_COMPLIANCE_PERMISSIONS.delete,
  PARK_REGISTRATION_PERMISSIONS.delete,
  PARK_REPORT_PERMISSIONS.submit,
  AI_PLANNING_PERMISSIONS.run,
  AI_QUALITY_PERMISSIONS.run,
  MRP_SETTINGS_PERMISSIONS.edit,
];

export const MRP_MANAGER_PERMISSIONS: string[] = ALL_MANUFACTURING_PERMISSIONS.filter(
  (p) => !MRP_ADMIN_ONLY_PERMISSIONS.includes(p),
);

export const MRP_EMPLOYEE_PERMISSIONS: string[] = [
  WORK_CENTER_PERMISSIONS.view,
  BOM_PERMISSIONS.view,
  MO_PERMISSIONS.view,
  MO_PERMISSIONS.produce,
  WORK_ORDER_PERMISSIONS.view,
  WORK_ORDER_PERMISSIONS.start,
  WORK_ORDER_PERMISSIONS.pause,
  WORK_ORDER_PERMISSIONS.finish,
  QUALITY_CHECK_PERMISSIONS.view,
  QUALITY_CHECK_PERMISSIONS.create,
  SCRAP_ORDER_PERMISSIONS.view,
  SCRAP_ORDER_PERMISSIONS.create,
  UNBUILD_ORDER_PERMISSIONS.view,
  LABOUR_PERMISSIONS.view,
  LABOUR_PERMISSIONS.clock,
  SCHEDULING_PERMISSIONS.view,
  NON_CONFORMANCE_PERMISSIONS.view,
  NON_CONFORMANCE_PERMISSIONS.create,
  CAPA_PERMISSIONS.view,
  SPC_PERMISSIONS.view,
  SPC_PERMISSIONS.record,
  BATCH_GENEALOGY_PERMISSIONS.view,
  EQUIPMENT_PERMISSIONS.view,
  MAINTENANCE_PERMISSIONS.view,
  MAINTENANCE_PERMISSIONS.create,
  MACHINE_DOWN_PERMISSIONS.report,
  PREVENTIVE_SCHEDULE_PERMISSIONS.view,
  OEE_PERMISSIONS.view,
  ECO_PERMISSIONS.view,
  BOM_VERSION_PERMISSIONS.view,
  PROCESS_RECIPE_PERMISSIONS.view,
  PRODUCTION_CERT_PERMISSIONS.view,
  LABEL_TEMPLATE_PERMISSIONS.view,
  LOCAL_UNIT_PERMISSIONS.view,
  EXCISE_STAMP_PERMISSIONS.view,
  LAB_TEST_METHOD_PERMISSIONS.view,
  LAB_SPECIFICATION_PERMISSIONS.view,
  STABILITY_STUDY_PERMISSIONS.view,
  RETAINED_SAMPLE_PERMISSIONS.view,
  IOT_DEVICE_PERMISSIONS.view,
  IOT_READING_PERMISSIONS.view,
  IOT_ALERT_PERMISSIONS.view,
  ENERGY_METER_PERMISSIONS.view,
  ENERGY_READING_PERMISSIONS.view,
  GENERATOR_LOG_PERMISSIONS.view,
  BATCH_RECORD_PERMISSIONS.view,
  CLEANING_LOG_PERMISSIONS.view,
  ENVIRONMENTAL_MONITORING_PERMISSIONS.view,
  ENVIRONMENTAL_MONITORING_PERMISSIONS.create,
  CALIBRATION_PERMISSIONS.view,
  PRODUCT_REGISTRATION_PERMISSIONS.view,
  DEVIATION_LOG_PERMISSIONS.view,
  DEVIATION_LOG_PERMISSIONS.create,
  PRODUCT_STANDARD_PERMISSIONS.view,
  ES_MARK_PERMISSIONS.view,
  CONFORMITY_CERT_PERMISSIONS.view,
  METROLOGY_PERMISSIONS.view,
  ACCREDITED_LAB_PERMISSIONS.view,
  LC_ALLOCATION_PERMISSIONS.view,
  CUSTOMS_DECLARATION_PERMISSIONS.view,

  EXPORT_PERMIT_PERMISSIONS.view,
  DUTY_DRAWBACK_PERMISSIONS.view,
  BUYER_COMPLIANCE_PERMISSIONS.view,
  COFFEE_TRACEABILITY_PERMISSIONS.view,
  PARK_REGISTRATION_PERMISSIONS.view,
  PARK_REPORT_PERMISSIONS.view,
  EFFLUENT_LOG_PERMISSIONS.view,
  SECTOR_TEMPLATE_PERMISSIONS.view,
  AI_PLANNING_PERMISSIONS.view,
  AI_QUALITY_PERMISSIONS.view,
  MRP_REPORT_PERMISSIONS.view,
];
