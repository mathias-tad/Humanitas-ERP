/**
 * Purchasing permissions — one permission per action per resource (AGENTS.md rule 27). Registered in
 * roles.service.ts (role defaults) and permission-catalog.ts (the Access Control page).
 */
export const PURCHASE_PERMISSIONS = {
  view: 'view_purchase_orders',
  create: 'create_purchase_orders',
  edit: 'edit_purchase_orders',
  delete: 'delete_purchase_orders',
  /** Turn a request for quotation into a purchase order (this creates the receipt). */
  confirm: 'confirm_purchase_orders',
  /** Approve orders at or above the company's approval amount. */
  approve: 'approve_purchase_orders',
  cancel: 'cancel_purchase_orders',
  /** Lock a received order so nobody changes it, and unlock it. */
  lock: 'lock_purchase_orders',
  export: 'export_purchase_orders',
} as const;

/** See every buyer's requests and orders; without it, only your own. */
export const VIEW_ALL_PURCHASE_ORDERS = 'view_all_purchase_orders';

/** Vendor price lists per product (price, minimum quantity, lead time). */
export const VENDOR_PRICE_PERMISSIONS = {
  view: 'view_vendor_prices',
  edit: 'edit_vendor_prices',
} as const;

export const PURCHASE_SETTINGS_PERMISSIONS = {
  view: 'view_purchase_settings',
  edit: 'edit_purchase_settings',
} as const;

const values = <T extends Record<string, string>>(o: T) => Object.values(o) as T[keyof T][];

export const ALL_PURCHASE_PERMISSIONS: string[] = [
  ...values(PURCHASE_PERMISSIONS),
  VIEW_ALL_PURCHASE_ORDERS,
  ...values(VENDOR_PRICE_PERMISSIONS),
  ...values(PURCHASE_SETTINGS_PERMISSIONS),
];

/** Kept for Administrators by default. */
export const PURCHASE_ADMIN_ONLY_PERMISSIONS: string[] = [
  PURCHASE_PERMISSIONS.delete,
  PURCHASE_SETTINGS_PERMISSIONS.edit,
];

/** Purchasing managers: everything except the admin-only list. */
export const PURCHASE_MANAGER_PERMISSIONS: string[] = ALL_PURCHASE_PERMISSIONS.filter((p) => !PURCHASE_ADMIN_ONLY_PERMISSIONS.includes(p));

/** Buyers: their own requests and orders; approval stays with managers. */
export const PURCHASE_EMPLOYEE_PERMISSIONS: string[] = [
  PURCHASE_PERMISSIONS.view,
  PURCHASE_PERMISSIONS.create,
  PURCHASE_PERMISSIONS.edit,
  PURCHASE_PERMISSIONS.confirm,
  PURCHASE_PERMISSIONS.cancel,
  PURCHASE_PERMISSIONS.export,
  VENDOR_PRICE_PERMISSIONS.view,
  PURCHASE_SETTINGS_PERMISSIONS.view,
];
