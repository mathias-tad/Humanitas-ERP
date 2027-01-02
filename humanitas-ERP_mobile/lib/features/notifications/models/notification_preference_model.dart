class NotificationPreferenceModel {
  final String category;
  final String channel;
  final String? requiredPermission;
  final String? module;

  /// Label, description and group the server sends for module categories
  /// (Fleet, Purchasing, Sales, Invoicing, Inventory, CRM).
  final String? label;
  final String? description;
  final String? group;

  const NotificationPreferenceModel({
    required this.category,
    required this.channel,
    this.requiredPermission,
    this.module,
    this.label,
    this.description,
    this.group,
  });

  factory NotificationPreferenceModel.fromJson(Map<String, dynamic> json) {
    return NotificationPreferenceModel(
      category: json['category']?.toString() ?? '',
      channel: json['channel']?.toString() ?? 'both',
      requiredPermission: json['required_permission']?.toString(),
      module: json['module']?.toString(),
      label: json['label']?.toString(),
      description: json['description']?.toString(),
      group: json['group']?.toString(),
    );
  }

  NotificationPreferenceModel copyWith({String? channel}) {
    return NotificationPreferenceModel(
      category: category,
      channel: channel ?? this.channel,
      requiredPermission: requiredPermission,
      module: module,
      label: label,
      description: description,
      group: group,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'category': category,
      'channel': channel,
      if (requiredPermission != null) 'required_permission': requiredPermission,
      if (module != null) 'module': module,
    };
  }
}

/// Preferences group: the app's fixed HR groups first, else the module group from the server.
String notificationPreferenceGroup(
  NotificationPreferenceModel pref,
  Map<String, String> fixedGroups,
) {
  final fixed = fixedGroups[pref.category];
  if (fixed != null) return fixed;
  final server = pref.group?.trim();
  if (server != null && server.isNotEmpty) return server;
  return 'Personal & Self-Service';
}

/// Label: the server's (module categories), then the app's, then the key made readable.
String notificationPreferenceLabel(
  NotificationPreferenceModel pref,
  Map<String, String> labels,
) {
  final server = pref.label?.trim();
  if (server != null && server.isNotEmpty) return server;
  final local = labels[pref.category];
  if (local != null) return local;
  return pref.category
      .replaceAll('_', ' ')
      .split(' ')
      .map((w) => w.isNotEmpty ? '${w[0].toUpperCase()}${w.substring(1)}' : '')
      .join(' ');
}

const Map<String, String> kNotificationCategoryLabels = {
  'leave_status_updates': 'Leave Request Updates',
  'payslip_ready': 'Payslip Available',
  'shift_assigned': 'Shift Assignments',
  'announcement': 'Company Announcements',
  'survey_invite': 'Survey Invitations',
  'onboarding_task': 'Onboarding Tasks',
  'asset_assigned': 'Asset Assignments',
  'training_enrolled': 'Training Enrollments',
  'profile_update': 'Profile Updates',
  'leave_approval_requests': 'Pending Leave Approvals',
  'expense_approval_requests': 'Pending Expense Approvals',
  'grievance_filed': 'New Grievance Filed',
  'onboarding_review': 'Onboarding Review Required',
  'task_assignment_alerts': 'Task Assignment Alerts',
  'payroll_run_completed': 'Payroll Run Completed',
  'device_offline_alert': 'Device Offline Alert',
  'import_export_completed': 'Import/Export Job Completed',
  'system_health_alert': 'System Health Alert',
  'recruitment_interview_scheduled': 'Interview Scheduled',
  'recruitment_offer_generated': 'Offer Letter Generated',
  'recruitment_candidate_hired': 'Candidate Hired & Onboarded',
  'approval_request_created': 'New Approval Request',
  'approval_request_decided': 'Approval Decision Update',
  'approval_escalation_alert': 'Approval Escalation Alert',
  'pms_task_assigned': 'Task Assigned to You',
  'pms_sprint_started': 'Sprint Started',
  'pms_sprint_completed': 'Sprint Completed',
  'pms_milestone_due': 'Project Milestone Due',
  'pms_project_status_update': 'Project Status Updated',
  'webhook_delivery_failed': 'Webhook Delivery Failed',
  'api_key_provisioned': 'API Key Provisioned',
  'birthday_greeting': 'Birthday Greeting',
  'colleague_birthday_alert': "Colleague's Birthday Alert",
  'vet_opportunity_broadcast': 'VET Overtime Shifts Available',
  'vto_opportunity_broadcast': 'VTO Time-Off Slots Available',
  'wfm_claim_decision': 'VET/VTO Claim Decision',
  'wfm_slot_reopened': 'VET/VTO Slot Re-Opened',
  'wfm_claim_submitted': 'Pending VET/VTO Claim Review',
  'absence_threshold_alert': 'Absence Threshold Exceeded Alert',
  'delegation_assigned': 'Authority Delegation Update',
  'attendance_missed_clock_in_alarm': 'Missed Clock-In Urgent Alarm',
  'attendance_clock_out_reminder': 'Shift End Clock-Out Reminders',
  'attendance_vet_shift_reminder': 'VET Overtime Shift Reminders',
  'attendance_day_close_warning': 'Pre-Midnight Day Close Warning',
  'attendance_correction_request': 'Attendance Regularization Requests',
  'attendance_correction_status': 'Attendance Correction Decision',
  'subscription_invoice_generated': 'Subscription Invoice Generated',
  'subscription_renewal_due': 'Subscription Renewal Due',
  'subscription_expired': 'Subscription Expired',
  'manufacturing_order_ready': 'Manufacturing Order Ready',
  'manufacturing_order_completed': 'Manufacturing Order Completed',
  'manufacturing_quality_failed': 'Quality Check Failed',
  'manufacturing_material_shortage': 'Material Shortage Alert',
  'manufacturing_work_order_assigned': 'Work Order Assigned',
  'manufacturing_machine_down': 'Machine Down Alert',
  'manufacturing_excise_posted': 'Excise Tax Posted',
  'manufacturing_iot_alert': 'IoT Device Alert',
  'manufacturing_calibration_due': 'Calibration Due',
  'manufacturing_env_out_of_limits': 'Environmental Out of Limits',
  'manufacturing_registration_expiring': 'Product Registration Expiring',
  'manufacturing_effluent_non_compliant': 'Effluent Non-Compliant',
  'manufacturing_ai_run_completed': 'AI Analysis Completed',
  'crm_lead_assigned': 'CRM Lead Assigned',
  'crm_lead_converted': 'CRM Lead Converted',
  'crm_deal_stage_changed': 'CRM Deal Stage Changed',
  'crm_deal_won': 'CRM Deal Won',
  'crm_activity_reminder': 'CRM Activity Reminder',
  'crm_activity_email_reminder': 'CRM Activity Email Reminder',
  'crm_sms_sent': 'CRM SMS Sent',
  'crm_health_score_alert': 'CRM Health Score Alert',
  'crm_discount_approval_requested': 'CRM Discount Approval Requested',
  'crm_complaint_assigned': 'CRM Complaint Assigned',
  'crm_complaint_resolved': 'CRM Complaint Resolved',
  'crm_feedback_received': 'CRM Feedback Received',
  'purchase_mto_needs_vendor': 'MTO Product Needs a Vendor',
  'purchase_mto_rfq_created': 'RFQ Created from Sale',
  'consignment_bill_created': 'Consignment Vendor Bill',
  'purchase_agreement_confirmed': 'Purchase Agreement Confirmed',
  'purchase_return_approved': 'Purchase Return Approved',
  'purchase_return_completed': 'Purchase Return Completed',
};

const Map<String, String> kNotificationCategoryGroups = {
  'leave_status_updates': 'Personal & Self-Service',
  'payslip_ready': 'Personal & Self-Service',
  'shift_assigned': 'Personal & Self-Service',
  'announcement': 'Personal & Self-Service',
  'survey_invite': 'Personal & Self-Service',
  'onboarding_task': 'Personal & Self-Service',
  'asset_assigned': 'Personal & Self-Service',
  'training_enrolled': 'Personal & Self-Service',
  'profile_update': 'Personal & Self-Service',
  'birthday_greeting': 'Personal & Self-Service',
  'colleague_birthday_alert': 'Personal & Self-Service',
  'pms_task_assigned': 'Personal & Self-Service',
  'vet_opportunity_broadcast': 'Personal & Self-Service',
  'vto_opportunity_broadcast': 'Personal & Self-Service',
  'wfm_claim_decision': 'Personal & Self-Service',
  'wfm_slot_reopened': 'Personal & Self-Service',
  'delegation_assigned': 'Personal & Self-Service',
  'attendance_missed_clock_in_alarm': 'Personal & Self-Service',
  'attendance_clock_out_reminder': 'Personal & Self-Service',
  'attendance_vet_shift_reminder': 'Personal & Self-Service',
  'attendance_day_close_warning': 'Personal & Self-Service',
  'attendance_correction_status': 'Personal & Self-Service',
  'attendance_correction_request': 'Approvals & Management',
  'wfm_claim_submitted': 'Approvals & Management',
  'absence_threshold_alert': 'Approvals & Management',
  'leave_approval_requests': 'Approvals & Management',
  'expense_approval_requests': 'Approvals & Management',
  'grievance_filed': 'Approvals & Management',
  'onboarding_review': 'Approvals & Management',
  'task_assignment_alerts': 'Approvals & Management',
  'recruitment_interview_scheduled': 'Approvals & Management',
  'recruitment_offer_generated': 'Approvals & Management',
  'recruitment_candidate_hired': 'Approvals & Management',
  'approval_request_created': 'Approvals & Management',
  'approval_request_decided': 'Approvals & Management',
  'approval_escalation_alert': 'Approvals & Management',
  'pms_sprint_started': 'Approvals & Management',
  'pms_sprint_completed': 'Approvals & Management',
  'pms_milestone_due': 'Approvals & Management',
  'pms_project_status_update': 'Approvals & Management',
  'subscription_invoice_generated': 'Approvals & Management',
  'subscription_renewal_due': 'Approvals & Management',
  'subscription_expired': 'Approvals & Management',
  'manufacturing_order_ready': 'Approvals & Management',
  'manufacturing_order_completed': 'Approvals & Management',
  'manufacturing_quality_failed': 'Approvals & Management',
  'manufacturing_material_shortage': 'Approvals & Management',
  'manufacturing_work_order_assigned': 'Approvals & Management',
  'manufacturing_machine_down': 'Approvals & Management',
  'manufacturing_excise_posted': 'Approvals & Management',
  'manufacturing_iot_alert': 'Approvals & Management',
  'manufacturing_calibration_due': 'Approvals & Management',
  'manufacturing_env_out_of_limits': 'Approvals & Management',
  'manufacturing_registration_expiring': 'Approvals & Management',
  'manufacturing_effluent_non_compliant': 'Approvals & Management',
  'manufacturing_ai_run_completed': 'Approvals & Management',
  'crm_lead_assigned': 'Approvals & Management',
  'crm_lead_converted': 'Approvals & Management',
  'crm_deal_stage_changed': 'Approvals & Management',
  'crm_deal_won': 'Approvals & Management',
  'crm_activity_reminder': 'Personal & Self-Service',
  'crm_activity_email_reminder': 'Personal & Self-Service',
  'crm_health_score_alert': 'Personal & Self-Service',
  'crm_discount_approval_requested': 'Approvals & Management',
  'crm_complaint_assigned': 'Approvals & Management',
  'crm_complaint_resolved': 'Approvals & Management',
  'crm_feedback_received': 'Approvals & Management',
  'crm_sms_sent': 'Admin & System',
  'purchase_mto_needs_vendor': 'Approvals & Management',
  'purchase_mto_rfq_created': 'Admin & System',
  'consignment_bill_created': 'Admin & System',
  'purchase_agreement_confirmed': 'Approvals & Management',
  'purchase_return_approved': 'Approvals & Management',
  'purchase_return_completed': 'Approvals & Management',
  'payroll_run_completed': 'Admin & System',
  'device_offline_alert': 'Admin & System',
  'import_export_completed': 'Admin & System',
  'system_health_alert': 'Admin & System',
  'webhook_delivery_failed': 'Admin & System',
  'api_key_provisioned': 'Admin & System',
};

const Map<String, String?> kNotificationCategoryPermissionMap = {
  // Available to ALL authenticated users (Personal & Self-Service)
  'leave_status_updates': null,
  'payslip_ready': null,
  'shift_assigned': null,
  'announcement': null,
  'survey_invite': null,
  'onboarding_task': null,
  'asset_assigned': null,
  'training_enrolled': null,
  'profile_update': null,
  'approval_request_decided': null,
  'birthday_greeting': null,
  'colleague_birthday_alert': null,
  'delegation_assigned': null,
  'attendance_missed_clock_in_alarm': null,
  'attendance_clock_out_reminder': null,
  'attendance_vet_shift_reminder': null,
  'attendance_day_close_warning': null,
  'attendance_correction_status': null,
  'attendance_correction_request': 'correct_attendance',
  'pms_task_assigned': null,

  // Manager/HR level
  'absence_threshold_alert': 'view_attendance',
  'leave_approval_requests': 'approve_leave',
  'expense_approval_requests': 'approve_expenses',
  'grievance_filed': 'manage_grievances',
  'onboarding_review': 'manage_onboarding',
  'task_assignment_alerts': 'manage_sprints',
  'recruitment_interview_scheduled': 'manage_recruitment',
  'recruitment_offer_generated': 'manage_recruitment',
  'recruitment_candidate_hired': 'manage_recruitment',
  'approval_request_created': 'approve_requests',
  'pms_sprint_started': 'view_sprints',
  'pms_sprint_completed': 'view_sprints',
  'pms_milestone_due': 'view_projects',
  'pms_project_status_update': 'view_projects',

  // Sales Subscriptions
  'subscription_invoice_generated': 'view_subscriptions',
  'subscription_renewal_due': 'view_subscriptions',
  'subscription_expired': 'view_subscriptions',

  // CRM
  'crm_lead_assigned': 'view_crm_leads',
  'crm_lead_converted': 'view_crm_leads',
  'crm_deal_stage_changed': 'view_crm_opportunities',
  'crm_deal_won': 'view_crm_opportunities',
  'crm_activity_reminder': 'view_crm_activities',
  'crm_activity_email_reminder': 'view_crm_activities',
  'crm_sms_sent': 'view_crm_customers',
  'crm_health_score_alert': 'view_crm_health_scores',
  'crm_discount_approval_requested': 'view_crm_discount_approvals',
  'crm_complaint_assigned': 'view_crm_complaints',
  'crm_complaint_resolved': 'view_crm_complaints',
  'crm_feedback_received': 'view_crm_feedback',

  // Purchasing
  'purchase_agreement_confirmed': 'view_purchase_agreements',
  'purchase_return_approved': 'view_purchase_returns',
  'purchase_return_completed': 'view_purchase_returns',

  // Admin level
  'payroll_run_completed': 'run_payroll',
  'device_offline_alert': 'authorize_devices',
  'import_export_completed': 'view_import_export',
  'system_health_alert': 'view_logs',
  'approval_escalation_alert': 'manage_approval_rules',
  'webhook_delivery_failed': 'manage_developer_api',
  'api_key_provisioned': 'manage_developer_api',
};

/// Maps notification category to its parent tenant module.
/// If the tenant has not subscribed to or has disabled this module,
/// the category will be excluded from preferences.
const Map<String, String> kNotificationCategoryModuleMap = {
  // Core / Universal
  'announcement': 'core',
  'profile_update': 'core',
  'system_health_alert': 'core',
  'import_export_completed': 'core',
  'approval_request_created': 'core',
  'approval_request_decided': 'core',
  'approval_escalation_alert': 'core',
  'webhook_delivery_failed': 'core',
  'api_key_provisioned': 'core',
  'delegation_assigned': 'core',

  // HRMS
  'absence_threshold_alert': 'hrms',
  'leave_status_updates': 'hrms',
  'leave_approval_requests': 'hrms',
  'payslip_ready': 'hrms',
  'payroll_run_completed': 'hrms',
  'shift_assigned': 'hrms',
  'device_offline_alert': 'hrms',
  'survey_invite': 'hrms',
  'onboarding_task': 'hrms',
  'onboarding_review': 'hrms',
  'grievance_filed': 'hrms',
  'asset_assigned': 'hrms',
  'training_enrolled': 'hrms',
  'expense_approval_requests': 'hrms',
  'recruitment_interview_scheduled': 'hrms',
  'recruitment_offer_generated': 'hrms',
  'recruitment_candidate_hired': 'hrms',
  'birthday_greeting': 'hrms',
  'colleague_birthday_alert': 'hrms',

  // Sales
  'subscription_invoice_generated': 'sales',
  'subscription_renewal_due': 'sales',
  'subscription_expired': 'sales',

  // PMS
  'task_assignment_alerts': 'pms',
  'pms_task_assigned': 'pms',
  'pms_sprint_started': 'pms',
  'pms_sprint_completed': 'pms',
  'pms_milestone_due': 'pms',
  'pms_project_status_update': 'pms',

  // CRM
  'crm_lead_assigned': 'crm',
  'crm_lead_converted': 'crm',
  'crm_deal_stage_changed': 'crm',
  'crm_deal_won': 'crm',
  'crm_activity_reminder': 'crm',
  'crm_activity_email_reminder': 'crm',
  'crm_sms_sent': 'crm',
  'crm_health_score_alert': 'crm',
  'crm_discount_approval_requested': 'crm',
  'crm_complaint_assigned': 'crm',
  'crm_complaint_resolved': 'crm',
  'crm_feedback_received': 'crm',

  // Purchasing
  'purchase_agreement_confirmed': 'purchasing',
  'purchase_return_approved': 'purchasing',
  'purchase_return_completed': 'purchasing',
};
