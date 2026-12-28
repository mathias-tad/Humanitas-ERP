/**
 * VoIP & Contact Center permissions — one permission per action per resource (AGENTS.md rule 27).
 * Registered in roles.service.ts (role defaults) and permission-catalog.ts (Access Control).
 */
export const VOIP_CALL_PERMISSIONS = {
  view: 'view_calls',
  create: 'create_calls',
  edit: 'edit_calls',
  delete: 'delete_calls',
  export: 'export_calls',
} as const;

export const VOIP_RECORDING_PERMISSIONS = {
  view: 'view_call_recordings',
  delete: 'delete_call_recordings',
} as const;

export const VOIP_SETTINGS_PERMISSIONS = {
  view: 'view_voip_settings',
  edit: 'edit_voip_settings',
} as const;

export const VOIP_EXTENSION_PERMISSIONS = {
  view: 'view_voip_extensions',
  edit: 'edit_voip_extensions',
} as const;

export const VOIP_CONTACT_CENTER_PERMISSIONS = {
  view: 'view_contact_center',
  monitor: 'monitor_calls',
} as const;

export const VOIP_REPORT_PERMISSIONS = {
  view: 'view_voip_reports',
} as const;

export const ALL_VOIP_PERMISSIONS: string[] = [
  ...Object.values(VOIP_CALL_PERMISSIONS),
  ...Object.values(VOIP_RECORDING_PERMISSIONS),
  ...Object.values(VOIP_SETTINGS_PERMISSIONS),
  ...Object.values(VOIP_EXTENSION_PERMISSIONS),
  ...Object.values(VOIP_CONTACT_CENTER_PERMISSIONS),
  ...Object.values(VOIP_REPORT_PERMISSIONS),
];

export const VOIP_EMPLOYEE_PERMISSIONS: string[] = [
  VOIP_CALL_PERMISSIONS.view,
  VOIP_CALL_PERMISSIONS.create,
  VOIP_CALL_PERMISSIONS.edit,
  VOIP_EXTENSION_PERMISSIONS.view,
];

export const VOIP_MANAGER_PERMISSIONS: string[] = [
  VOIP_CALL_PERMISSIONS.view,
  VOIP_CALL_PERMISSIONS.create,
  VOIP_CALL_PERMISSIONS.edit,
  VOIP_CALL_PERMISSIONS.export,
  VOIP_RECORDING_PERMISSIONS.view,
  VOIP_SETTINGS_PERMISSIONS.view,
  VOIP_EXTENSION_PERMISSIONS.view,
  VOIP_EXTENSION_PERMISSIONS.edit,
  VOIP_CONTACT_CENTER_PERMISSIONS.view,
  VOIP_CONTACT_CENTER_PERMISSIONS.monitor,
  VOIP_REPORT_PERMISSIONS.view,
];
