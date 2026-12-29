/**
 * Sales permissions — one permission per action per resource (AGENTS.md rule 27). Registered in
 * roles.service.ts (role defaults + migration for existing tenants) and permission-catalog.ts (the
 * Access Control page). Invoices, returns and commissions add theirs with their screens.
 */
export const ORDER_PERMISSIONS = {
  view: 'view_sales_orders',
  create: 'create_sales_orders',
  edit: 'edit_sales_orders',
  delete: 'delete_sales_orders',
  /** Turn a quotation into a sales order (this is what reserves stock and starts the delivery). */
  confirm: 'confirm_sales_orders',
  cancel: 'cancel_sales_orders',
  /** Lock a confirmed order so nobody changes it, and unlock it. */
  lock: 'lock_sales_orders',
  export: 'export_sales_orders',
  /** Type a price other than the price list's, or give a discount. */
  changePrices: 'change_sales_prices',
  /** Confirm an order that takes a customer over their credit limit when the company blocks it. */
  overrideCredit: 'override_sales_credit_limit',
  /** Ship an order's goods although the customer has overdue invoices and the company blocks it. */
  overrideOverdue: 'override_overdue_dispatch',
} as const;

/** See every salesperson's quotations and orders; without it, only your own. */
export const VIEW_ALL_SALES_ORDERS = 'view_all_sales_orders';

export const SALES_SETTINGS_PERMISSIONS = {
  view: 'view_sales_settings',
  edit: 'edit_sales_settings',
} as const;

export const SALES_REPORTS_PERMISSIONS = {
  view: 'view_sales_reports',
  export: 'export_sales_reports',
} as const;

/** Quotation templates (create, change, archive); using a template only needs create_sales_orders. */
export const QUOTATION_TEMPLATE_PERMISSIONS = {
  manage: 'manage_quotation_templates',
} as const;

/** See the cost, margin and margin % of quotation and order lines. */
export const VIEW_SALES_MARGINS = 'view_sales_margins';

export const COMMISSION_PERMISSIONS = {
  view: 'view_commissions',
  viewAll: 'view_all_commissions',
  editPlans: 'edit_commission_plans',
  editSplits: 'edit_commission_splits',
  approve: 'approve_commissions',
  export: 'export_commissions',
} as const;

export const SUBSCRIPTION_PERMISSIONS = {
  view: 'view_subscriptions',
  edit: 'edit_subscriptions',
  close: 'close_subscriptions',
  invoice: 'invoice_subscriptions',
  export: 'export_subscriptions',
} as const;

export const CARRIER_PERMISSIONS = {
  view: 'view_sales_carriers',
  create: 'create_sales_carriers',
  edit: 'edit_sales_carriers',
  delete: 'delete_sales_carriers',
  assign: 'assign_sales_carrier',
} as const;

export const DOWN_PAYMENT_PERMISSIONS = {
  create: 'create_down_payments',
} as const;

export const PORTAL_PERMISSIONS = {
  view: 'view_customer_portal',
  generateLink: 'generate_sales_portal_link',
  send: 'send_portal_link',
} as const;

export const TAX_RULE_PERMISSIONS = {
  view: 'view_tax_rules',
  create: 'create_tax_rules',
  edit: 'edit_tax_rules',
  delete: 'delete_tax_rules',
} as const;

export const PHONE_ORDER_PERMISSIONS = {
  view: 'view_phone_orders',
  create: 'create_phone_orders',
  edit: 'edit_phone_orders',
} as const;

export const EXCHANGE_RATE_PERMISSIONS = {
  view: 'view_exchange_rates',
  create: 'create_exchange_rates',
} as const;

export const RETURN_PERMISSIONS = {
  view: 'view_returns',
  create: 'create_returns',
  approve: 'approve_returns',
  inspect: 'inspect_returns',
  refund: 'refund_customers',
  export: 'export_returns',
} as const;

const values = <T extends Record<string, string>>(o: T) => Object.values(o) as T[keyof T][];

export const ALL_SALES_PERMISSIONS: string[] = [
  ...values(ORDER_PERMISSIONS),
  VIEW_ALL_SALES_ORDERS,
  ...values(SALES_SETTINGS_PERMISSIONS),
  ...values(SALES_REPORTS_PERMISSIONS),
  ...values(COMMISSION_PERMISSIONS),
  ...values(QUOTATION_TEMPLATE_PERMISSIONS),
  VIEW_SALES_MARGINS,
  ...values(SUBSCRIPTION_PERMISSIONS),
  ...values(CARRIER_PERMISSIONS),
  ...values(DOWN_PAYMENT_PERMISSIONS),
  ...values(PORTAL_PERMISSIONS),
  ...values(TAX_RULE_PERMISSIONS),
  ...values(PHONE_ORDER_PERMISSIONS),
  ...values(EXCHANGE_RATE_PERMISSIONS),
  ...values(RETURN_PERMISSIONS),
];

/** Kept for Administrators by default. */
export const SALES_ADMIN_ONLY_PERMISSIONS: string[] = [
  ORDER_PERMISSIONS.delete,
  ORDER_PERMISSIONS.overrideCredit,
  ORDER_PERMISSIONS.overrideOverdue,
  SALES_SETTINGS_PERMISSIONS.edit,
  COMMISSION_PERMISSIONS.editPlans,
  COMMISSION_PERMISSIONS.approve,
  SUBSCRIPTION_PERMISSIONS.close,
  RETURN_PERMISSIONS.approve,
  RETURN_PERMISSIONS.refund,
  CARRIER_PERMISSIONS.create,
  CARRIER_PERMISSIONS.edit,
  CARRIER_PERMISSIONS.delete,
  TAX_RULE_PERMISSIONS.create,
  TAX_RULE_PERMISSIONS.edit,
  TAX_RULE_PERMISSIONS.delete,
  EXCHANGE_RATE_PERMISSIONS.create,
];

/** Sales managers: everything except the admin-only list. */
export const SALES_MANAGER_PERMISSIONS: string[] = ALL_SALES_PERMISSIONS.filter((p) => !SALES_ADMIN_ONLY_PERMISSIONS.includes(p));

/** Salespeople: their own quotations and orders, at list prices. */
export const SALES_EMPLOYEE_PERMISSIONS: string[] = [
  ORDER_PERMISSIONS.view,
  ORDER_PERMISSIONS.create,
  ORDER_PERMISSIONS.edit,
  ORDER_PERMISSIONS.confirm,
  ORDER_PERMISSIONS.cancel,
  ORDER_PERMISSIONS.export,
  SALES_SETTINGS_PERMISSIONS.view,
  COMMISSION_PERMISSIONS.view,
  SUBSCRIPTION_PERMISSIONS.view,
  CARRIER_PERMISSIONS.view,
  CARRIER_PERMISSIONS.assign,
  DOWN_PAYMENT_PERMISSIONS.create,
  PORTAL_PERMISSIONS.view,
  PORTAL_PERMISSIONS.send,
  PORTAL_PERMISSIONS.generateLink,
  TAX_RULE_PERMISSIONS.view,
  PHONE_ORDER_PERMISSIONS.view,
  PHONE_ORDER_PERMISSIONS.create,
  RETURN_PERMISSIONS.view,
  RETURN_PERMISSIONS.create,
  RETURN_PERMISSIONS.export,
];
