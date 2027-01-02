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
  /** Share a public link or send the document to the customer by email/SMS (reveals it outside the company). */
  send: 'send_invoices_to_customers',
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

/** Vendor bills (Invoicing -> Vendors -> Bills). */
export const VENDOR_BILL_PERMISSIONS = {
  view: 'view_vendor_bills',
  create: 'create_vendor_bills',
  edit: 'edit_vendor_bills',
  /** Delete a draft that was never posted. */
  delete: 'delete_vendor_bills',
  /** Post a draft: it gets its number; a bill that differs from its purchase order needs its differences accepted. */
  post: 'post_vendor_bills',
  /** Reset a posted bill without payments to draft. */
  reset: 'reset_vendor_bills',
  cancel: 'cancel_vendor_bills',
  export: 'export_vendor_bills',
  /** Create a vendor debit note against a posted bill (additional charges). */
  debit: 'create_vendor_debit_notes',
  /** Create a vendor credit note against a posted bill (return / price correction). */
  credit: 'create_vendor_credit_notes',
} as const;

/** Payments to vendors show on their bill (view_vendor_bills). */
export const BILL_PAYMENT_PERMISSIONS = {
  register: 'register_bill_payments',
  cancel: 'cancel_bill_payments',
} as const;

export const ALL_VENDOR_BILL_PERMISSIONS: string[] = [...values(VENDOR_BILL_PERMISSIONS), ...values(BILL_PAYMENT_PERMISSIONS)];

/** Kept for Administrators by default. */
export const VENDOR_BILL_ADMIN_ONLY_PERMISSIONS: string[] = [VENDOR_BILL_PERMISSIONS.delete, VENDOR_BILL_PERMISSIONS.reset, BILL_PAYMENT_PERMISSIONS.cancel];

/** Accountants and purchasing managers. */
export const VENDOR_BILL_MANAGER_PERMISSIONS: string[] = ALL_VENDOR_BILL_PERMISSIONS.filter((p) => !VENDOR_BILL_ADMIN_ONLY_PERMISSIONS.includes(p));

/** Employees: none (what the company owes its vendors stays with purchasing and accounting). */
export const VENDOR_BILL_EMPLOYEE_PERMISSIONS: string[] = [];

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
  /** Approve (or reject) another person's cancellation request when the company requires a second person. */
  approveCancel: 'approve_einvoice_cancellations',
  /** Ask MoR what it holds for a document's IRN and compare it with ours. */
  verify: 'verify_einvoices',
  audit: 'view_einvoicing_audit',
  /** The e-invoice register and the daily X/Z summary per source system. */
  reports: 'view_einvoice_reports',
  /** Download the register (CSV/Excel). */
  exportReports: 'export_einvoice_reports',
  /** The MoR auditor export: registered documents, the MoR exchange log, cancellations and counters. */
  auditExport: 'export_einvoice_audit',
  /** The taxpayer's full data export (every table, secrets left out). */
  dataExport: 'export_taxpayer_data',
} as const;

/** Withholding tax certificates (B2B 3% income withholding; EIMS_REFERENCE.md §3). */
export const WITHHOLDING_PERMISSIONS = {
  view: 'view_withholding_certificates',
  create: 'create_withholding_certificates',
  edit: 'edit_withholding_certificates',
  delete: 'delete_withholding_certificates',
  confirm: 'confirm_withholding_certificates',
  /** Send a confirmed certificate to MoR. */
  send: 'send_withholding_certificates',
  cancel: 'cancel_withholding_certificates',
  export: 'export_withholding_certificates',
} as const;

export const ALL_WITHHOLDING_PERMISSIONS: string[] = values(WITHHOLDING_PERMISSIONS);
export const WITHHOLDING_ADMIN_ONLY_PERMISSIONS: string[] = [WITHHOLDING_PERMISSIONS.delete, WITHHOLDING_PERMISSIONS.cancel];
export const WITHHOLDING_MANAGER_PERMISSIONS: string[] = ALL_WITHHOLDING_PERMISSIONS.filter((p) => !WITHHOLDING_ADMIN_ONLY_PERMISSIONS.includes(p));

export const ALL_INVOICING_PERMISSIONS: string[] = [
  ...values(INVOICE_PERMISSIONS),
  ...values(PAYMENT_PERMISSIONS),
  ...values(INVOICING_SETTINGS_PERMISSIONS),
  ...values(EIMS_PERMISSIONS),
  ...values(WITHHOLDING_PERMISSIONS),
];

/** Kept for Administrators by default. */
export const INVOICING_ADMIN_ONLY_PERMISSIONS: string[] = [
  INVOICE_PERMISSIONS.delete,
  INVOICE_PERMISSIONS.reset,
  PAYMENT_PERMISSIONS.cancel,
  INVOICING_SETTINGS_PERMISSIONS.edit,
  EIMS_PERMISSIONS.manage,
  EIMS_PERMISSIONS.cancel,
  EIMS_PERMISSIONS.auditExport,
  EIMS_PERMISSIONS.dataExport,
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

