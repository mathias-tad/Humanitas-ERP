/**
 * Invoicing permissions — one permission per action per resource (AGENTS.md rule 27). Registered in
 * roles.service.ts (role defaults + migration for existing tenants) and permission-catalog.ts (the
 * Access Control page). E-invoicing (MoR) adds its own with its settings page.
 */
export const INVOICE_PERMISSIONS = {
  view: 'view_invoices',
  create: 'create_invoices',
  edit: 'edit_invoices',
  /** Delete a draft that was never posted. */
  delete: 'delete_invoices',
  /** Post a draft: it gets its legal number and, with e-invoicing, goes to MoR. */
  post: 'post_invoices',
  /** Reset a posted invoice to draft (before MoR registration, without payments). */
  reset: 'reset_invoices',
  cancel: 'cancel_invoices',
  /** Issue a credit note against a posted invoice. */
  credit: 'create_credit_notes',
  export: 'export_invoices',
} as const;

/** Payments show on their invoice (view_invoices). */
export const PAYMENT_PERMISSIONS = {
  register: 'register_invoice_payments',
  cancel: 'cancel_invoice_payments',
} as const;

export const INVOICING_SETTINGS_PERMISSIONS = {
  view: 'view_invoicing_settings',
  edit: 'edit_invoicing_settings',
} as const;

const values = <T extends Record<string, string>>(o: T) => Object.values(o) as T[keyof T][];

/** E-invoicing with MoR (featureslist §39). Credentials and onboarding are admin-only (EIMS_REFERENCE.md §5.9). */
export const EIMS_PERMISSIONS = {
  view: 'view_einvoicing',
  /** Onboarding, credentials, certificate, lock / re-open, test connection. */
  manage: 'manage_einvoicing',
  /** Manually send posted invoices, credit notes, and payment receipts to MoR. */
  send: 'send_einvoices',
  /** Re-send a document MoR refused (after fixing it) or did not answer. */
  retry: 'retry_einvoices',
  /** Cancel a registered document at MoR with a reason code. */
  cancel: 'cancel_einvoices',
  audit: 'view_einvoicing_audit',
} as const;

export const ALL_INVOICING_PERMISSIONS: string[] = [
  ...values(INVOICE_PERMISSIONS),
  ...values(PAYMENT_PERMISSIONS),
  ...values(INVOICING_SETTINGS_PERMISSIONS),
  ...values(EIMS_PERMISSIONS),
];

/** Kept for Administrators by default. */
export const INVOICING_ADMIN_ONLY_PERMISSIONS: string[] = [
  INVOICE_PERMISSIONS.delete,
  INVOICE_PERMISSIONS.reset,
  PAYMENT_PERMISSIONS.cancel,
  INVOICING_SETTINGS_PERMISSIONS.edit,
  EIMS_PERMISSIONS.manage,
  EIMS_PERMISSIONS.cancel,
];

/** Accountants and sales managers: everything except the admin-only list. */
export const INVOICING_MANAGER_PERMISSIONS: string[] = ALL_INVOICING_PERMISSIONS.filter((p) => !INVOICING_ADMIN_ONLY_PERMISSIONS.includes(p));

/** Salespeople: see and draft invoices for their orders; posting and payments stay with billing. */
export const INVOICING_EMPLOYEE_PERMISSIONS: string[] = [
  INVOICE_PERMISSIONS.view,
  INVOICE_PERMISSIONS.create,
  INVOICE_PERMISSIONS.edit,
  INVOICING_SETTINGS_PERMISSIONS.view,
];

