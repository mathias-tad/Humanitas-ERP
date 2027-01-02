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

/** Purchase requisitions (internal requests that go through the approval workflow). */
export const REQUISITION_PERMISSIONS = {
  view: 'view_purchase_requisitions',
  create: 'create_purchase_requisitions',
  edit: 'edit_purchase_requisitions',
  delete: 'delete_purchase_requisitions',
  approve: 'approve_purchase_requisitions',
  convert: 'convert_purchase_requisitions',
  export: 'export_purchase_requisitions',
} as const;

/** Landed costs spread across receipts. */
export const LANDED_COST_PERMISSIONS = {
  view: 'view_landed_costs',
  create: 'create_landed_costs',
  edit: 'edit_landed_costs',
  delete: 'delete_landed_costs',
  post: 'post_landed_costs',
  export: 'export_landed_costs',
} as const;

/** Vendor debit and credit notes (on the vendor bills table). */
export const VENDOR_NOTE_PERMISSIONS = {
  create_debit: 'create_vendor_debit_notes',
  create_credit: 'create_vendor_credit_notes',
} as const;

/** Purchase agreements (blanket orders and calls for tender). */
export const AGREEMENT_PERMISSIONS = {
  view: 'view_purchase_agreements',
  create: 'create_purchase_agreements',
  edit: 'edit_purchase_agreements',
  delete: 'delete_purchase_agreements',
  confirm: 'confirm_purchase_agreements',
  cancel: 'cancel_purchase_agreements',
  export: 'export_purchase_agreements',
} as const;

/** Vendor scorecards and directory. */
export const VENDOR_SCORECARD_PERMISSIONS = {
  view: 'view_vendor_scorecards',
  calculate: 'calculate_vendor_scorecards',
  export: 'export_vendor_scorecards',
} as const;

/** Purchasing reports. */
export const PURCHASE_REPORTS_PERMISSIONS = {
  view: 'view_purchase_reports',
  export: 'export_purchase_reports',
} as const;

/** Purchase returns (full workflow with reasons, inspection, and credit note). */
export const PURCHASE_RETURN_PERMISSIONS = {
  view: 'view_purchase_returns',
  create: 'create_purchase_returns',
  edit: 'edit_purchase_returns',
  delete: 'delete_purchase_returns',
  approve: 'approve_purchase_returns',
  inspect: 'inspect_purchase_returns',
  export: 'export_purchase_returns',
} as const;

const values = <T extends Record<string, string>>(o: T) => Object.values(o) as T[keyof T][];

export const ALL_PURCHASE_PERMISSIONS: string[] = [
  ...values(PURCHASE_PERMISSIONS),
  VIEW_ALL_PURCHASE_ORDERS,
  ...values(VENDOR_PRICE_PERMISSIONS),
  ...values(PURCHASE_SETTINGS_PERMISSIONS),
  ...values(REQUISITION_PERMISSIONS),
  ...values(LANDED_COST_PERMISSIONS),
  ...values(VENDOR_NOTE_PERMISSIONS),
  ...values(AGREEMENT_PERMISSIONS),
  ...values(VENDOR_SCORECARD_PERMISSIONS),
  ...values(PURCHASE_REPORTS_PERMISSIONS),
  ...values(PURCHASE_RETURN_PERMISSIONS),
];

/** Kept for Administrators by default. */
export const PURCHASE_ADMIN_ONLY_PERMISSIONS: string[] = [
  PURCHASE_PERMISSIONS.delete,
  PURCHASE_SETTINGS_PERMISSIONS.edit,
  REQUISITION_PERMISSIONS.delete,
  LANDED_COST_PERMISSIONS.delete,
  AGREEMENT_PERMISSIONS.delete,
  PURCHASE_RETURN_PERMISSIONS.delete,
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
  REQUISITION_PERMISSIONS.view,
  REQUISITION_PERMISSIONS.create,
  REQUISITION_PERMISSIONS.edit,
  REQUISITION_PERMISSIONS.export,
  LANDED_COST_PERMISSIONS.view,
  AGREEMENT_PERMISSIONS.view,
  AGREEMENT_PERMISSIONS.export,
  VENDOR_SCORECARD_PERMISSIONS.view,
  PURCHASE_REPORTS_PERMISSIONS.view,
  PURCHASE_RETURN_PERMISSIONS.view,
  PURCHASE_RETURN_PERMISSIONS.create,
  PURCHASE_RETURN_PERMISSIONS.edit,
  PURCHASE_RETURN_PERMISSIONS.export,
];
