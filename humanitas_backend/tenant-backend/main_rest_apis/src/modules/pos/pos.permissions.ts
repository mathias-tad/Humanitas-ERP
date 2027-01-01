/**
 * POS permissions — one permission per action per resource (AGENTS.md rule 27). Registered in
 * roles.service.ts (role defaults + migration for existing tenants) and permission-catalog.ts (the
 * Access Control page).
 */

export const POS_CONFIG_PERMISSIONS = {
  view: 'view_pos_config',
  create: 'create_pos_config',
  edit: 'edit_pos_config',
  delete: 'delete_pos_config',
} as const;

export const POS_PAYMENT_METHOD_PERMISSIONS = {
  view: 'view_pos_payment_methods',
  create: 'create_pos_payment_methods',
  edit: 'edit_pos_payment_methods',
  delete: 'delete_pos_payment_methods',
} as const;

export const POS_CATEGORY_PERMISSIONS = {
  view: 'view_pos_categories',
  create: 'create_pos_categories',
  edit: 'edit_pos_categories',
  delete: 'delete_pos_categories',
} as const;

export const POS_SESSION_PERMISSIONS = {
  view: 'view_pos_sessions',
  create: 'create_pos_sessions',
  close: 'close_pos_sessions',
  switchUser: 'switch_pos_user',
} as const;

export const POS_ORDER_PERMISSIONS = {
  view: 'view_pos_orders',
  create: 'create_pos_orders',
  edit: 'edit_pos_orders',
  delete: 'delete_pos_orders',
  export: 'export_pos_orders',
} as const;

export const POS_OVERRIDE_PERMISSIONS = {
  approveRefunds: 'approve_pos_refunds',
  approveDiscounts: 'approve_pos_discounts',
  approvePriceOverrides: 'approve_pos_price_overrides',
} as const;

export const POS_FLOOR_PERMISSIONS = {
  view: 'view_pos_floors',
  create: 'create_pos_floors',
  edit: 'edit_pos_floors',
  delete: 'delete_pos_floors',
} as const;

export const POS_REPORT_PERMISSIONS = {
  view: 'view_pos_reports',
  export: 'export_pos_reports',
} as const;

export const POS_SETTINGS_PERMISSIONS = {
  view: 'view_pos_settings',
  edit: 'edit_pos_settings',
} as const;

const values = <T extends Record<string, string>>(o: T) => Object.values(o) as T[keyof T][];

export const ALL_POS_PERMISSIONS: string[] = [
  ...values(POS_CONFIG_PERMISSIONS),
  ...values(POS_PAYMENT_METHOD_PERMISSIONS),
  ...values(POS_CATEGORY_PERMISSIONS),
  ...values(POS_SESSION_PERMISSIONS),
  ...values(POS_ORDER_PERMISSIONS),
  ...values(POS_OVERRIDE_PERMISSIONS),
  ...values(POS_FLOOR_PERMISSIONS),
  ...values(POS_REPORT_PERMISSIONS),
  ...values(POS_SETTINGS_PERMISSIONS),
];

/** Kept for POS Managers and Administrators by default. */
export const POS_ADMIN_ONLY_PERMISSIONS: string[] = [
  POS_CONFIG_PERMISSIONS.delete,
  POS_PAYMENT_METHOD_PERMISSIONS.delete,
  POS_CATEGORY_PERMISSIONS.delete,
  POS_OVERRIDE_PERMISSIONS.approveRefunds,
  POS_OVERRIDE_PERMISSIONS.approveDiscounts,
  POS_OVERRIDE_PERMISSIONS.approvePriceOverrides,
  POS_SETTINGS_PERMISSIONS.edit,
];

/** POS Managers: everything except high-level admin permissions. */
export const POS_MANAGER_PERMISSIONS: string[] = ALL_POS_PERMISSIONS.filter((p) => !POS_ADMIN_ONLY_PERMISSIONS.includes(p));

/** POS Cashiers: view config, create/close sessions, create/view orders, switch user. */
export const POS_CASHIER_PERMISSIONS: string[] = [
  POS_CONFIG_PERMISSIONS.view,
  POS_SESSION_PERMISSIONS.view,
  POS_SESSION_PERMISSIONS.create,
  POS_SESSION_PERMISSIONS.close,
  POS_SESSION_PERMISSIONS.switchUser,
  POS_ORDER_PERMISSIONS.view,
  POS_ORDER_PERMISSIONS.create,
  POS_FLOOR_PERMISSIONS.view,
];
