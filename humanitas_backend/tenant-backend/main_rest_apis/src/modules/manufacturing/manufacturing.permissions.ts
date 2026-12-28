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

export const MRP_PLANNING_PERMISSIONS = {
  run: 'run_mrp',
  view: 'view_mrp_plan',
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
  ...values(MRP_PLANNING_PERMISSIONS),
  ...values(MRP_REPORT_PERMISSIONS),
  ...values(MRP_SETTINGS_PERMISSIONS),
];

export const MRP_ADMIN_ONLY_PERMISSIONS: string[] = [
  WORK_CENTER_PERMISSIONS.delete,
  BOM_PERMISSIONS.delete,
  MO_PERMISSIONS.delete,
  MO_PERMISSIONS.cancel,
  QUALITY_CHECK_PERMISSIONS.delete,
  QUALITY_CONTROL_POINT_PERMISSIONS.delete,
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
  MRP_REPORT_PERMISSIONS.view,
];
