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
  MRP_REPORT_PERMISSIONS.view,
];
