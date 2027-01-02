import { IsString, IsIn, IsOptional, IsEnum } from 'class-validator';

export type NotificationChannel = 'email' | 'push' | 'both' | 'none';

export const NOTIFICATION_CHANNELS: NotificationChannel[] = ['email', 'push', 'both', 'none'];

export enum DigestMode {
  INSTANT = 'instant',
  DAILY = 'daily',
  WEEKLY = 'weekly',
}

/**
 * Notification categories and the minimum permission required to see them.
 * null = available to ALL authenticated users.
 */
export const NOTIFICATION_CATEGORY_PERMISSION_MAP: Record<string, string | null> = {
  // Available to ALL authenticated users (no special permission needed)
  leave_status_updates:    null,
  payslip_ready:           null,
  shift_assigned:          null,
  announcement:            null,
  survey_invite:           null,
  onboarding_task:         null,
  asset_assigned:          null,
  training_enrolled:       null,
  profile_update:          null,
  approval_request_decided: null,
  birthday_greeting:       null,
  colleague_birthday_alert: null,

  // Attendance, Shifts & VET/VTO
  attendance_missed_clock_in_alarm: null,
  attendance_clock_out_reminder:    null,
  attendance_vet_shift_reminder:    null,
  attendance_day_close_warning:     null,
  attendance_correction_status:     null,
  attendance_correction_request:    'correct_attendance',

  // WFM & VET/VTO (Available to employees)
  vet_opportunity_broadcast: null,
  vto_opportunity_broadcast: null,
  wfm_claim_decision:        null,
  wfm_slot_reopened:         null,

  // Manager/HR level
  leave_approval_requests:   'approve_leave',
  expense_approval_requests: 'approve_expenses',
  grievance_filed:           'manage_grievances',
  onboarding_review:         'manage_onboarding',
  task_assignment_alerts:    'manage_sprints',
  recruitment_interview_scheduled: 'manage_recruitment',
  recruitment_offer_generated:     'manage_recruitment',
  recruitment_candidate_hired:     'manage_recruitment',
  approval_request_created:        'approve_requests',
  wfm_claim_submitted:             'manage_wfm_claims',
  absence_threshold_alert:         null,
  delegation_assigned:             null,


  // PMS Agile & Sprints
  pms_task_assigned:         'view_tasks',
  pms_sprint_started:        'view_sprints',
  pms_sprint_completed:      'view_sprints',
  pms_milestone_due:         'view_projects',
  pms_project_status_update: 'view_projects',

  // Sales Subscriptions
  subscription_invoice_generated: 'view_subscriptions',
  subscription_renewal_due:       'view_subscriptions',
  subscription_expired:           'view_subscriptions',

  // CRM
  crm_lead_assigned:       'view_crm_leads',
  crm_lead_converted:      'view_crm_leads',
  crm_deal_stage_changed:  'view_crm_opportunities',
  crm_deal_won:            'view_crm_opportunities',
  crm_activity_reminder:   'view_crm_activities',
  crm_activity_email_reminder: 'view_crm_activities',
  crm_complaint_assigned:  'view_crm_complaints',
  crm_complaint_resolved:  'view_crm_complaints',
  crm_feedback_received:   'view_crm_feedback',
  crm_sms_sent:            'send_crm_sms',
  crm_health_score_alert:  'view_crm_health_scores',
  crm_discount_approval_requested: 'request_crm_discount_approval',

  // Purchasing
  purchase_mto_needs_vendor:     'edit_vendor_prices',
  purchase_mto_rfq_created:      'view_purchase_orders',
  consignment_bill_created:      'view_vendor_bills',

  // Manufacturing (registered via MODULE_NOTIFICATION_CATEGORIES, repeated for the static map)
  manufacturing_machine_down: 'view_equipment',
  manufacturing_excise_posted: 'view_manufacturing_orders',
  manufacturing_iot_alert: 'view_iot_alerts',
  manufacturing_calibration_due: 'view_calibration_records',
  manufacturing_env_out_of_limits: 'view_environmental_monitoring',
  manufacturing_registration_expiring: 'view_product_registrations',
  manufacturing_effluent_non_compliant: 'view_effluent_logs',
  manufacturing_ai_run_completed: 'view_ai_planning',

  // Admin level
  payroll_run_completed:   'run_payroll',
  device_offline_alert:    'authorize_devices',
  import_export_completed: 'view_import_export',
  system_health_alert:     'view_logs',
  approval_escalation_alert: 'manage_approval_rules',
  webhook_delivery_failed:   'manage_developer_api',
  api_key_provisioned:       'manage_developer_api',
};

/**
 * Maps each notification category to its parent tenant module.
 * If the tenant has not subscribed to or has disabled this module,
 * the category will be excluded from preferences and alerts blocked.
 * 'core' = available across all tenants.
 */
export const NOTIFICATION_CATEGORY_MODULE_MAP: Record<string, string> = {
  // Core / Universal
  announcement:              'core',
  profile_update:            'core',
  system_health_alert:       'core',
  import_export_completed:   'core',
  approval_request_created:  'core',
  approval_request_decided:  'core',
  approval_escalation_alert: 'core',
  webhook_delivery_failed:   'core',
  api_key_provisioned:       'core',

  // HRMS
  leave_status_updates:      'hrms',
  leave_approval_requests:   'hrms',
  payslip_ready:             'hrms',
  payroll_run_completed:     'hrms',
  shift_assigned:            'hrms',
  device_offline_alert:      'hrms',
  survey_invite:             'hrms',
  onboarding_task:           'hrms',
  onboarding_review:         'hrms',
  grievance_filed:           'hrms',
  asset_assigned:            'hrms',
  training_enrolled:         'hrms',
  expense_approval_requests: 'hrms',
  recruitment_interview_scheduled: 'hrms',
  recruitment_offer_generated:     'hrms',
  recruitment_candidate_hired:     'hrms',
  birthday_greeting:               'hrms',
  colleague_birthday_alert:        'hrms',
  vet_opportunity_broadcast:       'hrms',
  vto_opportunity_broadcast:       'hrms',
  wfm_claim_decision:              'hrms',
  wfm_slot_reopened:               'hrms',
  wfm_claim_submitted:             'hrms',
  absence_threshold_alert:         'hrms',
  delegation_assigned:             'core',

  // Sales
  subscription_invoice_generated: 'sales',
  subscription_renewal_due:       'sales',
  subscription_expired:           'sales',

  // PMS
  task_assignment_alerts:    'pms',
  pms_task_assigned:         'pms',
  pms_sprint_started:        'pms',
  pms_sprint_completed:      'pms',
  pms_milestone_due:         'pms',
  pms_project_status_update: 'pms',

  // CRM
  crm_lead_assigned:       'crm',
  crm_lead_converted:      'crm',
  crm_deal_stage_changed:  'crm',
  crm_deal_won:            'crm',
  crm_activity_reminder:   'crm',
  crm_activity_email_reminder: 'crm',
  crm_complaint_assigned:  'crm',
  crm_complaint_resolved:  'crm',
  crm_feedback_received:   'crm',
  crm_sms_sent:            'crm',
  crm_health_score_alert:  'crm',
  crm_discount_approval_requested: 'crm',

  // Purchasing
  purchase_mto_needs_vendor:     'purchasing',
  purchase_mto_rfq_created:      'purchasing',
  consignment_bill_created:      'purchasing',
  purchase_agreement_confirmed:  'purchasing',
  purchase_return_approved:      'purchasing',
  purchase_return_completed:     'purchasing',

  // Manufacturing
  manufacturing_machine_down: 'manufacturing',
  manufacturing_excise_posted: 'manufacturing',
  manufacturing_iot_alert: 'manufacturing',
  manufacturing_calibration_due: 'manufacturing',
  manufacturing_env_out_of_limits: 'manufacturing',
  manufacturing_registration_expiring: 'manufacturing',
  manufacturing_effluent_non_compliant: 'manufacturing',
  manufacturing_ai_run_completed: 'manufacturing',
};

export class UpdateNotificationPreferenceDto {
  @IsString()
  category: string;

  @IsIn(['email', 'push', 'both', 'none'])
  channel: NotificationChannel;

  @IsOptional()
  @IsEnum(DigestMode)
  digest_mode?: DigestMode;
}

export class BulkUpdateNotificationPreferencesDto {
  preferences: UpdateNotificationPreferenceDto[];
}

/** Label, description and preferences group of a category registered by a module. */
export interface NotificationCategoryMeta {
  label: string;
  description: string;
  group: string;
}

/** Categories that modules register at start-up (ERP modules); HR categories keep their web/mobile labels. */
export const NOTIFICATION_CATEGORY_META: Record<string, NotificationCategoryMeta> = {};

export interface RegisteredNotificationCategory extends NotificationCategoryMeta {
  key: string;
  module: string;
  permission: string | null;
}

/** Adds module categories to the preference maps (idempotent). */
export function registerNotificationCategories(categories: RegisteredNotificationCategory[]): void {
  for (const c of categories) {
    NOTIFICATION_CATEGORY_PERMISSION_MAP[c.key] = c.permission;
    NOTIFICATION_CATEGORY_MODULE_MAP[c.key] = c.module;
    NOTIFICATION_CATEGORY_META[c.key] = { label: c.label, description: c.description, group: c.group };
  }
}

let notificationModuleExpander: ((features: string[]) => string[]) | null = null;

/** Lets the app add the modules a subscription brings along (e.g. Sales brings Inventory). */
export function registerNotificationModuleExpander(expander: ((features: string[]) => string[]) | null): void {
  notificationModuleExpander = expander;
}

/**
 * The modules a tenant's subscribed features open, as ModuleSubscriptionGuard reads them:
 * HR packages open the HR family, and registered expanders add module dependencies.
 */
export function expandNotificationModules(features: string[]): string[] {
  const out = new Set(features.map((f) => String(f).toLowerCase().trim()).filter(Boolean));
  if (out.has('hr') || out.has('hrms')) {
    for (const m of ['hr', 'hrms', 'attendance', 'leave', 'scheduling', 'messaging', 'wfm']) out.add(m);
  }
  if (out.has('attendance') || out.has('leave') || out.has('payroll')) out.add('hrms');
  let list = [...out];
  if (notificationModuleExpander) {
    try {
      list = [...new Set([...list, ...notificationModuleExpander(list).map((m) => String(m).toLowerCase().trim())])];
    } catch {
      // keep the plain list
    }
  }
  return list;
}
