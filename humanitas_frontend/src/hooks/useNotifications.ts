import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { API_BASE_URL } from '@/config/api.config';
import { getAuthHeaders } from '@/context/AuthContext';

export interface NotificationPreference {
  category: string;
  channel: 'email' | 'push' | 'both' | 'none';
  required_permission: string | null;
  /** Module of the category (server). */
  module?: string;
  /** Label, description and group the server sends for module categories (Fleet, Sales...). */
  label?: string;
  description?: string;
  group?: string;
}

export interface Notification {
  id: string;
  type: string;
  reference_id?: string;
  title: string;
  message?: string;
  deep_link?: string;
  is_read: boolean;
  created_at: string;
}

export const NOTIFICATION_CATEGORY_LABELS: Record<string, string> = {
  leave_status_updates:      'Leave Request Updates',
  payslip_ready:             'Payslip Available',
  shift_assigned:            'Shift Assignments',
  announcement:              'Company Announcements',
  survey_invite:             'Survey Invitations',
  onboarding_task:           'Onboarding Tasks',
  asset_assigned:            'Asset Assignments',
  training_enrolled:         'Training Enrollments',
  profile_update:            'Profile Updates',
  leave_approval_requests:   'Pending Leave Approvals',
  expense_approval_requests: 'Pending Expense Approvals',
  grievance_filed:           'New Grievance Filed',
  onboarding_review:         'Onboarding Review Required',
  task_assignment_alerts:    'Task Assignment Alerts',
  payroll_run_completed:     'Payroll Run Completed',
  device_offline_alert:      'Device Offline Alert',
  import_export_completed:   'Import/Export Job Completed',
  system_health_alert:       'System Health Alert',
  recruitment_interview_scheduled: 'Interview Scheduled',
  recruitment_offer_generated:     'Offer Letter Generated',
  recruitment_candidate_hired:     'Candidate Hired & Onboarded',
  approval_request_created:        'New Approval Request',
  approval_request_decided:        'Approval Decision Update',
  approval_escalation_alert:       'Approval Escalation Alert',
  pms_task_assigned:               'Task Assigned to You',
  pms_sprint_started:              'Sprint Started',
  pms_sprint_completed:            'Sprint Completed',
  pms_milestone_due:               'Project Milestone Due',
  pms_project_status_update:       'Project Status Updated',
  webhook_delivery_failed:         'Webhook Delivery Failed',
  api_key_provisioned:             'API Key Provisioned',
  birthday_greeting:               'Birthday Greeting',
  colleague_birthday_alert:        "Colleague's Birthday Alert",
  vet_opportunity_broadcast:       'VET Overtime Shifts Available',
  vto_opportunity_broadcast:       'VTO Time-Off Slots Available',
  wfm_claim_decision:              'VET/VTO Claim Decision',
  wfm_slot_reopened:               'VET/VTO Slot Re-Opened',
  wfm_claim_submitted:             'Pending VET/VTO Claim Review',
  absence_threshold_alert:         'Absence Threshold Alerts',
  delegation_assigned:             'Authority Delegation Assigned',
  attendance_missed_clock_in_alarm: 'Missed Clock-In Urgent Alarm',
  attendance_clock_out_reminder:    'Shift End Clock-Out Reminders',
  attendance_vet_shift_reminder:    'VET Overtime Shift Reminders',
  attendance_day_close_warning:     'Pre-Midnight Day Close Warning',
  attendance_correction_request:    'Attendance Regularization Requests',
  attendance_correction_status:     'Attendance Correction Decision',
  subscription_invoice_generated:   'Subscription Invoice Generated',
  subscription_renewal_due:         'Subscription Renewal Due',
  subscription_expired:             'Subscription Expired',
  manufacturing_order_ready:        'Manufacturing Order Ready',
  manufacturing_order_completed:    'Manufacturing Order Completed',
  manufacturing_quality_failed:     'Quality Check Failed',
  manufacturing_material_shortage:  'Material Shortage Alert',
  manufacturing_work_order_assigned: 'Work Order Assigned',
  manufacturing_machine_down:        'Machine Down Alert',
  manufacturing_excise_posted:       'Excise Tax Posted',
  manufacturing_iot_alert:            'IoT Device Alert',
  manufacturing_calibration_due:      'Calibration Due',
  manufacturing_env_out_of_limits:    'Environmental Out of Limits',
  manufacturing_registration_expiring: 'Product Registration Expiring',
  manufacturing_effluent_non_compliant: 'Effluent Non-Compliant',
  manufacturing_ai_run_completed:     'AI Analysis Completed',
  crm_lead_assigned:                 'CRM Lead Assigned',
  crm_lead_converted:                'CRM Lead Converted',
  crm_deal_stage_changed:            'CRM Deal Stage Changed',
  crm_deal_won:                      'CRM Deal Won',
  crm_activity_reminder:             'CRM Activity Reminder',
  crm_activity_email_reminder:       'CRM Activity Email Reminder',
  crm_sms_sent:                      'CRM SMS Sent',
  crm_health_score_alert:            'CRM Health Score Alert',
  crm_discount_approval_requested:   'CRM Discount Approval Requested',
  crm_complaint_assigned:            'CRM Complaint Assigned',
  crm_complaint_resolved:            'CRM Complaint Resolved',
  crm_feedback_received:             'CRM Feedback Received',
  purchase_mto_needs_vendor:         'MTO Product Needs a Vendor',
  purchase_mto_rfq_created:          'RFQ Created from Sale',
  consignment_bill_created:          'Consignment Vendor Bill',
  purchase_agreement_confirmed:      'Purchase Agreement Confirmed',
  purchase_return_approved:          'Purchase Return Approved',
  purchase_return_completed:         'Purchase Return Completed',
};

export const NOTIFICATION_CATEGORY_DESCRIPTIONS: Record<string, string> = {
  leave_status_updates:      'Notified when your leave requests are approved or rejected',
  payslip_ready:             'Notified when your monthly payslip is ready to download',
  shift_assigned:            'Notified when a shift or schedule is assigned to you',
  announcement:              'Company-wide bulletins and important policy updates',
  survey_invite:             'Invitations to participate in employee pulse surveys',
  onboarding_task:           'Task assignments during your onboarding process',
  asset_assigned:            'When company assets or equipment are assigned to you',
  training_enrolled:         'When you are enrolled in a training course',
  profile_update:            'When changes are made to your employee profile',
  birthday_greeting:         'Personal birthday greeting and warm wishes from the company',
  colleague_birthday_alert:  'Alert when a team colleague is celebrating their birthday today',
  vet_opportunity_broadcast: 'Alert when extra overtime shifts (VET) are broadcast and available to claim in your department',
  vto_opportunity_broadcast: 'Alert when voluntary time off (VTO) slots are broadcast and available to claim in your department',
  wfm_claim_decision:        'Notification when your VET overtime shift or VTO time off claim is approved or rejected',
  wfm_slot_reopened:         'Alert when a previously filled shift or voluntary time-off slot reopens due to cancellation',
  wfm_claim_submitted:       'Alert when an employee submits a VET or VTO claim requiring supervisor review',
  leave_approval_requests:   'Pending leave requests awaiting your approval',
  expense_approval_requests: 'Pending expense reports awaiting your review',
  grievance_filed:           'When a new grievance is filed requiring your attention',
  onboarding_review:         'When an employee onboarding needs your review',
  task_assignment_alerts:    'When tasks are assigned to team members you manage',
  payroll_run_completed:     'When a payroll processing cycle completes',
  device_offline_alert:      'When a biometric attendance device goes offline',
  import_export_completed:   'When a bulk import or export job finishes',
  system_health_alert:       'Critical system health and error notifications',
  recruitment_interview_scheduled: 'Alert when a candidate interview is scheduled or rescheduled',
  recruitment_offer_generated:     'Alert when a job offer letter is created or sent',
  recruitment_candidate_hired:     'Alert when a candidate is hired and converted to an active employee',
  approval_request_created:        'Notification when an item requires your review and approval',
  approval_request_decided:        'Notification when your submitted request has been approved or rejected',
  approval_escalation_alert:       'Alert when an approval request exceeds its review SLA and escalates',
  pms_task_assigned:               'When a project task or story is assigned to you',
  pms_sprint_started:              'When an agile sprint is kicked off in your project',
  pms_sprint_completed:            'When a sprint cycle completes and retro opens',
  pms_milestone_due:               'Upcoming milestone deadlines for active projects',
  pms_project_status_update:       'When project health, timeline, or status changes occur',
  webhook_delivery_failed:         'Alert when an outgoing webhook event delivery fails after retries',
  api_key_provisioned:             'Alert when a new developer API key is generated or rotated',
  absence_threshold_alert:         'Alerts when employees reach consecutive or monthly absence limits',
  delegation_assigned:             'Alerts when an executive or colleague delegates authority to you',
  attendance_missed_clock_in_alarm: 'High-priority audible ringing alarm on mobile phone during shift grace period',
  attendance_clock_out_reminder:    'Gentle alerts 5 minutes and 1 minute before your shift ends to punch out',
  attendance_vet_shift_reminder:    'Reminders to punch out from regular shift and punch in for scheduled VET overtime',
  attendance_day_close_warning:     'Notice at 23:15 before open attendance sessions are auto-closed at midnight',
  attendance_correction_request:    'Alerts managers when an employee requests punch correction or regularization',
  attendance_correction_status:     'Notifies employees when their punch regularization request is approved or rejected',
  subscription_invoice_generated:   'When a recurring subscription invoice is automatically generated',
  subscription_renewal_due:         'Alert when a subscription is approaching its end date and due for renewal',
  subscription_expired:             'When a subscription reaches its end date and is closed',
  manufacturing_order_ready:        'When a manufacturing order is confirmed and ready to begin production',
  manufacturing_order_completed:    'When a manufacturing order finishes production and is marked done',
  manufacturing_quality_failed:     'When a quality check on a manufacturing order fails inspection',
  manufacturing_material_shortage:  'When raw materials are insufficient to fulfil a confirmed manufacturing order',
  manufacturing_work_order_assigned: 'When a work order at a work center is assigned to you',
  manufacturing_machine_down:        'When an equipment breakdown is reported at a work center you manage',
  manufacturing_excise_posted:       'When excise tax is computed and posted on a production order',
  manufacturing_iot_alert:            'When an IoT sensor reading triggers an alert rule threshold',
  manufacturing_calibration_due:      'When equipment calibration is due or overdue',
  manufacturing_env_out_of_limits:    'When environmental monitoring readings exceed acceptable limits',
  manufacturing_registration_expiring: 'When a product registration or marketing authorization is approaching its expiry date',
  manufacturing_effluent_non_compliant: 'When an industrial park effluent log entry is flagged as non-compliant',
  manufacturing_ai_run_completed:     'When an AI production planning or quality analysis run finishes',
  crm_lead_assigned:                 'When a CRM lead is assigned to you or your team',
  crm_lead_converted:                'When a CRM lead is converted into a contact or opportunity',
  crm_deal_stage_changed:            'When a CRM deal moves to a different pipeline stage',
  crm_deal_won:                      'When a CRM deal is marked as won',
  crm_activity_reminder:             'Reminder when a scheduled CRM activity is due',
  crm_activity_email_reminder:       'Email reminder when a scheduled CRM activity is due',
  crm_sms_sent:                      'When an SMS is sent to a CRM customer or lead',
  crm_health_score_alert:            'When a customer health score drops to high or critical risk',
  crm_discount_approval_requested:   'When a quotation discount approval is requested for review',
  crm_complaint_assigned:            'When a CRM complaint is assigned to you',
  crm_complaint_resolved:            'When a CRM complaint you filed or manage is resolved',
  crm_feedback_received:             'When a customer submits feedback on a CRM complaint or service',
  purchase_mto_needs_vendor:         'A make-to-order sale line cannot be sourced because the product has no vendor price',
  purchase_mto_rfq_created:          'An RFQ was automatically created or extended for a make-to-order sale line',
  consignment_bill_created:          'A vendor bill was created for consumed consignment stock',
  purchase_agreement_confirmed:      'When a purchase agreement (blanket order or call for tender) is confirmed',
  purchase_return_approved:          'When a purchase return you created is approved',
  purchase_return_completed:         'When a purchase return is completed and a credit note is created',
};

export const CATEGORY_GROUPS: Record<string, string[]> = {
  'Personal & Self-Service': [
    'leave_status_updates', 'payslip_ready', 'shift_assigned',
    'announcement', 'survey_invite', 'onboarding_task',
    'asset_assigned', 'training_enrolled', 'profile_update',
    'birthday_greeting', 'colleague_birthday_alert',
    'pms_task_assigned',
    'vet_opportunity_broadcast', 'vto_opportunity_broadcast',
    'wfm_claim_decision', 'wfm_slot_reopened',
    'attendance_missed_clock_in_alarm', 'attendance_clock_out_reminder',
    'attendance_vet_shift_reminder', 'attendance_day_close_warning',
    'attendance_correction_status',
    'crm_activity_reminder', 'crm_activity_email_reminder', 'crm_health_score_alert',
  ],
  'Approvals & Management': [
    'leave_approval_requests', 'expense_approval_requests',
    'grievance_filed', 'onboarding_review', 'task_assignment_alerts',
    'recruitment_interview_scheduled', 'recruitment_offer_generated', 'recruitment_candidate_hired',
    'approval_request_created', 'approval_request_decided', 'approval_escalation_alert',
    'crm_discount_approval_requested',
    'pms_sprint_started', 'pms_sprint_completed', 'pms_milestone_due', 'pms_project_status_update',
    'wfm_claim_submitted',
    'absence_threshold_alert',
    'delegation_assigned',
    'subscription_invoice_generated', 'subscription_renewal_due', 'subscription_expired',
    'manufacturing_order_ready', 'manufacturing_order_completed',
    'manufacturing_quality_failed', 'manufacturing_material_shortage',
    'manufacturing_work_order_assigned', 'manufacturing_machine_down',
    'manufacturing_excise_posted',
    'manufacturing_iot_alert', 'manufacturing_calibration_due',
    'manufacturing_env_out_of_limits', 'manufacturing_registration_expiring',
    'manufacturing_effluent_non_compliant', 'manufacturing_ai_run_completed',
    'crm_lead_assigned', 'crm_lead_converted',
    'crm_deal_stage_changed', 'crm_deal_won',
    'crm_complaint_assigned', 'crm_complaint_resolved', 'crm_feedback_received', 'crm_sms_sent',
    'purchase_mto_needs_vendor', 'purchase_mto_rfq_created', 'consignment_bill_created',
    'purchase_agreement_confirmed', 'purchase_return_approved', 'purchase_return_completed',
  ],
  'Admin & System': [
    'payroll_run_completed', 'device_offline_alert',
    'import_export_completed', 'system_health_alert',
    'webhook_delivery_failed', 'api_key_provisioned',
  ],
};

export const NOTIFICATION_CATEGORY_PERMISSION_MAP: Record<string, string | null> = {
  // Available to ALL authenticated users (Personal & Self-Service)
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
  absence_threshold_alert:  null,
  delegation_assigned:      null,
  pms_task_assigned:       null,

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
  pms_sprint_started:              'view_sprints',
  pms_sprint_completed:            'view_sprints',
  pms_milestone_due:               'view_projects',
  pms_project_status_update:       'view_projects',

  // Manufacturing
  manufacturing_order_ready:          'view_manufacturing_orders',
  manufacturing_order_completed:      'view_manufacturing_orders',
  manufacturing_quality_failed:       'view_quality_checks',
  manufacturing_material_shortage:    'view_manufacturing_orders',
  manufacturing_work_order_assigned:  null,
  manufacturing_machine_down:         'view_equipment',
  manufacturing_excise_posted:        'view_excise_stamps',
  manufacturing_iot_alert:            'view_iot_devices',
  manufacturing_calibration_due:      'view_compliance_records',
  manufacturing_env_out_of_limits:    'view_compliance_records',
  manufacturing_registration_expiring: 'view_compliance_records',
  manufacturing_effluent_non_compliant: 'view_park_operations',
  manufacturing_ai_run_completed:     'use_ai_production_planner',

  // CRM
  crm_lead_assigned:       'view_crm_leads',
  crm_lead_converted:      'view_crm_leads',
  crm_deal_stage_changed:  'view_crm_opportunities',
  crm_deal_won:            'view_crm_opportunities',
  crm_activity_reminder:   'view_crm_activities',
  crm_activity_email_reminder: 'view_crm_activities',
  crm_sms_sent:            'view_crm_customers',
  crm_health_score_alert:  'view_crm_health_scores',
  crm_discount_approval_requested: 'view_crm_discount_approvals',
  crm_complaint_assigned:  'view_crm_complaints',
  crm_complaint_resolved:  'view_crm_complaints',
  crm_feedback_received:   'view_crm_feedback',

  // Purchasing
  purchase_mto_needs_vendor:     'edit_vendor_prices',
  purchase_mto_rfq_created:      'view_purchase_orders',
  consignment_bill_created:      'view_vendor_bills',
  purchase_agreement_confirmed:  'view_purchase_agreements',
  purchase_return_approved:      'view_purchase_returns',
  purchase_return_completed:     'view_purchase_returns',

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
 * Maps notification category to its owning module.
 * If the tenant does not subscribe to the module, category is hidden and alerts blocked.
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
  absence_threshold_alert:         'hrms',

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
  crm_sms_sent:            'crm',
  crm_health_score_alert:  'crm',
  crm_discount_approval_requested: 'crm',
  crm_complaint_assigned:  'crm',
  crm_complaint_resolved:  'crm',
  crm_feedback_received:   'crm',

  // Purchasing
  purchase_mto_needs_vendor:     'purchasing',
  purchase_mto_rfq_created:      'purchasing',
  consignment_bill_created:      'purchasing',
  purchase_agreement_confirmed:  'purchasing',
  purchase_return_approved:      'purchasing',
  purchase_return_completed:     'purchasing',
};

async function fetcher<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to fetch');
  const data = await res.json();
  return (data.data || data) as T;
}

export function useNotificationPreferences() {
  return useQuery<NotificationPreference[]>({
    queryKey: ['notification-preferences'],
    queryFn: () => fetcher<NotificationPreference[]>(`${API_BASE_URL}/notifications/preferences`),
  });
}

export function useNotifications(limit = 20) {
  return useQuery<Notification[]>({
    queryKey: ['notifications', limit],
    queryFn: () => fetcher<Notification[]>(`${API_BASE_URL}/notifications?limit=${limit}`),
  });
}

export function useUpdateNotificationPreference() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ category, channel }: { category: string; channel: string }) => {
      const res = await fetch(`${API_BASE_URL}/notifications/preferences`, {
        method: 'PUT',
        credentials: 'include',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ category, channel }),
      });
      if (!res.ok) throw new Error('Failed to update preference');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notification-preferences'] });
    },
  });
}

export function useBulkUpdateNotificationPreferences() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (preferences: { category: string; channel: string }[]) => {
      const res = await fetch(`${API_BASE_URL}/notifications/preferences/bulk`, {
        method: 'PUT',
        credentials: 'include',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferences }),
      });
      if (!res.ok) throw new Error('Failed to bulk update preferences');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notification-preferences'] });
    },
  });
}

export interface DigestConfig {
  mode: 'instant' | 'daily' | 'weekly';
  digest_time: string;
}

export function useDigestConfig() {
  return useQuery<DigestConfig>({
    queryKey: ['notification-digest-config'],
    queryFn: () => fetcher<DigestConfig>(`${API_BASE_URL}/notifications/digest-config`),
  });
}

export function useUpdateDigestConfig() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (config: { mode: string; digest_time?: string }) => {
      const res = await fetch(`${API_BASE_URL}/notifications/digest-config`, {
        method: 'PUT',
        credentials: 'include',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      if (!res.ok) throw new Error('Failed to update digest config');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notification-digest-config'] });
    },
  });
}

export interface BirthdayGreetingSettings {
  enabled: boolean;
  notifyColleagues: boolean;
  greetingMessage: string;
}

export function useBirthdaySettings() {
  return useQuery<BirthdayGreetingSettings>({
    queryKey: ['birthday-settings'],
    queryFn: () => fetcher<BirthdayGreetingSettings>(`${API_BASE_URL}/notifications/settings/birthday`),
  });
}

export function useUpdateBirthdaySettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (settings: Partial<BirthdayGreetingSettings>) => {
      const res = await fetch(`${API_BASE_URL}/notifications/settings/birthday`, {
        method: 'PUT',
        credentials: 'include',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      if (!res.ok) throw new Error('Failed to update birthday greeting settings');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['birthday-settings'] });
    },
  });
}


