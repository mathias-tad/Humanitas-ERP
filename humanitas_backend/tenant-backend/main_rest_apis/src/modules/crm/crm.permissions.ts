/**
 * CRM permissions: one per action per resource (AGENTS.md rule 27).
 * Registered in roles.service.ts (role defaults + migration for existing tenants) and roles/permission-catalog.ts.
 */
export const LEAD_PERMISSIONS = {
  view: 'view_crm_leads',
  create: 'create_crm_leads',
  edit: 'edit_crm_leads',
  delete: 'delete_crm_leads',
  restore: 'restore_crm_leads',
  export: 'export_crm_leads',
} as const;

export const OPPORTUNITY_PERMISSIONS = {
  view: 'view_crm_opportunities',
  create: 'create_crm_opportunities',
  edit: 'edit_crm_opportunities',
  delete: 'delete_crm_opportunities',
  restore: 'restore_crm_opportunities',
  export: 'export_crm_opportunities',
} as const;

export const ACTIVITY_PERMISSIONS = {
  view: 'view_crm_activities',
  create: 'create_crm_activities',
  edit: 'edit_crm_activities',
  delete: 'delete_crm_activities',
} as const;

/** Pipelines and stages, lead sources and lost reasons. */
export const CRM_SETUP_PERMISSIONS = {
  view: 'view_crm_setup',
  create: 'create_crm_setup',
  edit: 'edit_crm_setup',
  delete: 'delete_crm_setup',
} as const;

export const TEAM_PERMISSIONS = {
  view: 'view_crm_teams',
  create: 'create_crm_teams',
  edit: 'edit_crm_teams',
  delete: 'delete_crm_teams',
} as const;

export const TARGET_PERMISSIONS = {
  view: 'view_crm_targets',
  create: 'create_crm_targets',
  edit: 'edit_crm_targets',
} as const;

export const COMPLAINT_PERMISSIONS = {
  view: 'view_crm_complaints',
  create: 'create_crm_complaints',
  edit: 'edit_crm_complaints',
  delete: 'delete_crm_complaints',
  export: 'export_crm_complaints',
} as const;

export const FEEDBACK_PERMISSIONS = {
  view: 'view_crm_feedback',
  create: 'create_crm_feedback',
  delete: 'delete_crm_feedback',
} as const;

export const CUSTOMER_PERMISSIONS = {
  view: 'view_crm_customers',
  merge: 'merge_crm_customers',
  send_sms: 'send_crm_sms',
} as const;

export const HEALTH_SCORE_PERMISSIONS = {
  view: 'view_crm_health_scores',
  calculate: 'calculate_crm_health_scores',
} as const;

export const CRM_DISCOUNT_APPROVAL_PERMISSIONS = {
  request: 'request_crm_discount_approval',
  view: 'view_crm_discount_approvals',
} as const;

export const CRM_REPORT_PERMISSIONS = {
  view: 'view_crm_reports',
} as const;

export const WEB_FORM_PERMISSIONS = {
  view: 'view_crm_web_forms',
  create: 'create_crm_web_forms',
  edit: 'edit_crm_web_forms',
  delete: 'delete_crm_web_forms',
} as const;

/**
 * Record visibility: without this a person sees only the leads and deals they own or created, and the
 * activities assigned to them, created by them or on their own leads and deals. Owners and Administrators
 * always see everything. It guards no endpoint of its own; the CRM services check it.
 */
export const VIEW_ALL_CRM_RECORDS = 'view_all_crm_records';
export const CRM_SCOPE_PERMISSIONS: string[] = [VIEW_ALL_CRM_RECORDS];

const values = <T extends Record<string, string>>(o: T) => Object.values(o) as T[keyof T][];

export const ALL_CRM_PERMISSIONS: string[] = [
  ...values(LEAD_PERMISSIONS), ...values(OPPORTUNITY_PERMISSIONS), ...values(ACTIVITY_PERMISSIONS),
  ...values(CRM_SETUP_PERMISSIONS), ...values(TEAM_PERMISSIONS), ...values(TARGET_PERMISSIONS),
  ...values(COMPLAINT_PERMISSIONS), ...values(FEEDBACK_PERMISSIONS), ...values(CUSTOMER_PERMISSIONS),
  ...values(HEALTH_SCORE_PERMISSIONS), ...values(CRM_DISCOUNT_APPROVAL_PERMISSIONS),
  ...values(CRM_REPORT_PERMISSIONS), ...values(WEB_FORM_PERMISSIONS),
];

/** Destructive and set-up actions kept for Administrators by default. */
export const CRM_ADMIN_ONLY_PERMISSIONS: string[] = [
  LEAD_PERMISSIONS.delete, LEAD_PERMISSIONS.restore, OPPORTUNITY_PERMISSIONS.delete, OPPORTUNITY_PERMISSIONS.restore,
  CRM_SETUP_PERMISSIONS.create, CRM_SETUP_PERMISSIONS.edit, CRM_SETUP_PERMISSIONS.delete,
  TEAM_PERMISSIONS.delete, TARGET_PERMISSIONS.create, TARGET_PERMISSIONS.edit,
  WEB_FORM_PERMISSIONS.create, WEB_FORM_PERMISSIONS.edit, WEB_FORM_PERMISSIONS.delete,
  CUSTOMER_PERMISSIONS.merge, FEEDBACK_PERMISSIONS.delete,
  HEALTH_SCORE_PERMISSIONS.calculate, CRM_DISCOUNT_APPROVAL_PERMISSIONS.request,
  CUSTOMER_PERMISSIONS.send_sms,
];

export const CRM_MANAGER_PERMISSIONS: string[] = ALL_CRM_PERMISSIONS.filter((p) => !CRM_ADMIN_ONLY_PERMISSIONS.includes(p));

/** Sales staff work their own leads, deals and activities. */
export const CRM_EMPLOYEE_PERMISSIONS: string[] = [
  LEAD_PERMISSIONS.view, LEAD_PERMISSIONS.create, LEAD_PERMISSIONS.edit,
  OPPORTUNITY_PERMISSIONS.view, OPPORTUNITY_PERMISSIONS.create, OPPORTUNITY_PERMISSIONS.edit,
  ACTIVITY_PERMISSIONS.view, ACTIVITY_PERMISSIONS.create, ACTIVITY_PERMISSIONS.edit,
  CRM_SETUP_PERMISSIONS.view,
  TEAM_PERMISSIONS.view, TARGET_PERMISSIONS.view,
  COMPLAINT_PERMISSIONS.view, COMPLAINT_PERMISSIONS.create, COMPLAINT_PERMISSIONS.edit,
  FEEDBACK_PERMISSIONS.view, FEEDBACK_PERMISSIONS.create,
  CUSTOMER_PERMISSIONS.view,
  HEALTH_SCORE_PERMISSIONS.view,
  CRM_DISCOUNT_APPROVAL_PERMISSIONS.view,
  CRM_REPORT_PERMISSIONS.view,
];
