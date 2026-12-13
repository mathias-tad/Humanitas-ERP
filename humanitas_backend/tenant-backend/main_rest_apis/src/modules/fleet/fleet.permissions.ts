/**
 * Fleet permissions — one permission per action per resource (AGENTS.md rule 27). Registered in
 * roles.service.ts (role defaults) and permission-catalog.ts (the Access Control page).
 */
export const VEHICLE_PERMISSIONS = {
  view: 'view_vehicles',
  create: 'create_vehicles',
  edit: 'edit_vehicles',
  delete: 'delete_vehicles',
  archive: 'archive_vehicles',
  export: 'export_vehicles',
} as const;

export const DRIVER_PERMISSIONS = {
  view: 'view_drivers',
  create: 'create_drivers',
  edit: 'edit_drivers',
  delete: 'delete_drivers',
} as const;

export const FLEET_DOCUMENT_PERMISSIONS = {
  view: 'view_fleet_documents',
  create: 'create_fleet_documents',
  edit: 'edit_fleet_documents',
  delete: 'delete_fleet_documents',
} as const;

export const GPS_DEVICE_PERMISSIONS = {
  view: 'view_gps_devices',
  create: 'create_gps_devices',
  authorize: 'authorize_gps_devices',
  /** Bind a device to a vehicle, unbind it, rename it. */
  edit: 'edit_gps_devices',
  delete: 'delete_gps_devices',
} as const;

export const FUEL_LOG_PERMISSIONS = {
  view: 'view_fuel_logs',
  create: 'create_fuel_logs',
  edit: 'edit_fuel_logs',
  delete: 'delete_fuel_logs',
} as const;

export const EV_CHARGING_PERMISSIONS = {
  view: 'view_ev_charging',
  create: 'create_ev_charging',
  edit: 'edit_ev_charging',
} as const;

export const MAINTENANCE_PERMISSIONS = {
  view: 'view_maintenance',
  create: 'create_maintenance',
  edit: 'edit_maintenance',
} as const;

export const FLEET_COST_PERMISSIONS = {
  view: 'view_fleet_costs',
  create: 'create_fleet_costs',
  edit: 'edit_fleet_costs',
  delete: 'delete_fleet_costs',
} as const;

export const FLEET_ALERT_PERMISSIONS = {
  view: 'view_fleet_alerts',
  acknowledge: 'acknowledge_fleet_alerts',
  resolve: 'resolve_fleet_alerts',
} as const;

export const FLEET_REPORT_PERMISSIONS = {
  view: 'view_fleet_reports',
  export: 'export_fleet_reports',
} as const;

export const GEOFENCE_PERMISSIONS = {
  view: 'view_geofences',
  create: 'create_geofences',
  edit: 'edit_geofences',
  delete: 'delete_geofences',
} as const;

export const LIVE_MAP_PERMISSIONS = {
  view: 'view_live_map',
} as const;

export const TRIP_PERMISSIONS = {
  view: 'view_trips',
  export: 'export_trips',
} as const;

export const FLEET_SETTINGS_PERMISSIONS = {
  view: 'view_fleet_settings',
  edit: 'edit_fleet_settings',
} as const;

export const RENTAL_PERMISSIONS = {
  view: 'view_rentals',
  create: 'create_rentals',
  edit: 'edit_rentals',
  delete: 'delete_rentals',
} as const;

export const RENTAL_CONTRACT_PERMISSIONS = {
  view: 'view_rental_contracts',
  create: 'create_rental_contracts',
} as const;

export const RENTAL_INSPECTION_PERMISSIONS = {
  view: 'view_rental_inspections',
  create: 'create_rental_inspections',
} as const;

export const RENTAL_TIMESHEET_PERMISSIONS = {
  view: 'view_rental_timesheets',
  create: 'create_rental_timesheets',
  approve: 'approve_rental_timesheets',
} as const;

export const FLEET_DASHBOARD_PERMISSIONS = {
  view: 'view_fleet_dashboard',
} as const;

export const SIMULATE_FLEET = 'simulate_fleet';

const values = <T extends Record<string, string>>(o: T) => Object.values(o) as T[keyof T][];

export const ALL_FLEET_PERMISSIONS: string[] = [
  ...values(VEHICLE_PERMISSIONS),
  ...values(DRIVER_PERMISSIONS),
  ...values(FLEET_DOCUMENT_PERMISSIONS),
  ...values(GPS_DEVICE_PERMISSIONS),
  ...values(FUEL_LOG_PERMISSIONS),
  ...values(EV_CHARGING_PERMISSIONS),
  ...values(MAINTENANCE_PERMISSIONS),
  ...values(FLEET_COST_PERMISSIONS),
  ...values(FLEET_ALERT_PERMISSIONS),
  ...values(FLEET_REPORT_PERMISSIONS),
  ...values(GEOFENCE_PERMISSIONS),
  ...values(LIVE_MAP_PERMISSIONS),
  ...values(TRIP_PERMISSIONS),
  ...values(FLEET_SETTINGS_PERMISSIONS),
  ...values(RENTAL_PERMISSIONS),
  ...values(RENTAL_CONTRACT_PERMISSIONS),
  ...values(RENTAL_INSPECTION_PERMISSIONS),
  ...values(RENTAL_TIMESHEET_PERMISSIONS),
  ...values(FLEET_DASHBOARD_PERMISSIONS),
  SIMULATE_FLEET,
];

/** Kept for Administrators by default. */
export const FLEET_ADMIN_ONLY_PERMISSIONS: string[] = [
  VEHICLE_PERMISSIONS.delete,
  DRIVER_PERMISSIONS.delete,
  FLEET_DOCUMENT_PERMISSIONS.delete,
  GPS_DEVICE_PERMISSIONS.delete,
  FUEL_LOG_PERMISSIONS.delete,
  FLEET_COST_PERMISSIONS.delete,
  GEOFENCE_PERMISSIONS.delete,
  RENTAL_PERMISSIONS.delete,
  FLEET_SETTINGS_PERMISSIONS.edit,
  SIMULATE_FLEET,
];

/** Fleet managers: everything except the admin-only list. */
export const FLEET_MANAGER_PERMISSIONS: string[] = ALL_FLEET_PERMISSIONS.filter(
  (p) => !FLEET_ADMIN_ONLY_PERMISSIONS.includes(p),
);

/** Fleet employees: view + basic create operations. */
export const FLEET_EMPLOYEE_PERMISSIONS: string[] = [
  VEHICLE_PERMISSIONS.view,
  DRIVER_PERMISSIONS.view,
  FLEET_DOCUMENT_PERMISSIONS.view,
  GPS_DEVICE_PERMISSIONS.view,
  FUEL_LOG_PERMISSIONS.view,
  FUEL_LOG_PERMISSIONS.create,
  EV_CHARGING_PERMISSIONS.view,
  MAINTENANCE_PERMISSIONS.view,
  FLEET_COST_PERMISSIONS.view,
  FLEET_ALERT_PERMISSIONS.view,
  FLEET_ALERT_PERMISSIONS.acknowledge,
  FLEET_REPORT_PERMISSIONS.view,
  LIVE_MAP_PERMISSIONS.view,
  TRIP_PERMISSIONS.view,
  FLEET_SETTINGS_PERMISSIONS.view,
  RENTAL_PERMISSIONS.view,
  RENTAL_CONTRACT_PERMISSIONS.view,
  RENTAL_INSPECTION_PERMISSIONS.view,
  RENTAL_TIMESHEET_PERMISSIONS.view,
  FLEET_DASHBOARD_PERMISSIONS.view,
];

/** Short aliases used by the controller (re-exported for convenience). */
export const DOCUMENT_PERMISSIONS = FLEET_DOCUMENT_PERMISSIONS;
export const COST_PERMISSIONS = FLEET_COST_PERMISSIONS;
export const ALERT_PERMISSIONS = FLEET_ALERT_PERMISSIONS;
export const SETTINGS_PERMISSIONS = FLEET_SETTINGS_PERMISSIONS;
export const DASHBOARD_PERMISSIONS = FLEET_DASHBOARD_PERMISSIONS;
