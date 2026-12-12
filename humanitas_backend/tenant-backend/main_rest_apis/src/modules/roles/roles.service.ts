import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { unknownPermissions } from './permission-catalog';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { DatabaseService } from '../database/database.service';
import { Tenant } from '../auth/entities/tenant.entity';
import { CreateRoleDto, UpdateRoleDto } from './dto/role.dto';
import { HolidaysService } from '../holidays/holidays.service';
import {
  ALL_PRODUCTS_PERMISSIONS,
  PRODUCTS_ADMIN_ONLY_PERMISSIONS,
  PRODUCTS_EMPLOYEE_PERMISSIONS,
  PRODUCTS_MANAGER_PERMISSIONS,
} from '../products/products.permissions';
import {
  ALL_CONTACTS_PERMISSIONS,
  CONTACTS_ADMIN_ONLY_PERMISSIONS,
  CONTACTS_EMPLOYEE_PERMISSIONS,
  CONTACTS_MANAGER_PERMISSIONS,
} from '../contacts/contacts.permissions';
import {
  ALL_CRM_PERMISSIONS,
  CRM_ADMIN_ONLY_PERMISSIONS,
  CRM_EMPLOYEE_PERMISSIONS,
  CRM_MANAGER_PERMISSIONS,
  CRM_SCOPE_PERMISSIONS,
} from '../crm/crm.permissions';
import {
  ALL_INVENTORY_PERMISSIONS,
  INVENTORY_ADMIN_ONLY_PERMISSIONS,
  INVENTORY_EMPLOYEE_PERMISSIONS,
  INVENTORY_MANAGER_PERMISSIONS,
} from '../inventory/inventory.permissions';
import {
  ALL_SALES_PERMISSIONS,
  SALES_ADMIN_ONLY_PERMISSIONS,
  SALES_EMPLOYEE_PERMISSIONS,
  SALES_MANAGER_PERMISSIONS,
} from '../sales/sales.permissions';
import {
  ALL_PURCHASE_PERMISSIONS,
  PURCHASE_ADMIN_ONLY_PERMISSIONS,
  PURCHASE_EMPLOYEE_PERMISSIONS,
  PURCHASE_MANAGER_PERMISSIONS,
} from '../purchasing/purchasing.permissions';
import {
  ALL_INVOICING_PERMISSIONS,
  INVOICING_ADMIN_ONLY_PERMISSIONS,
  INVOICING_EMPLOYEE_PERMISSIONS,
  INVOICING_MANAGER_PERMISSIONS,
} from '../invoicing/invoicing.permissions';

@Injectable()
export class RolesService {
  constructor(
    @InjectRepository(Tenant)
    private readonly tenantRepository: Repository<Tenant>,
    private readonly databaseService: DatabaseService,
    private readonly holidaysService: HolidaysService,
  ) { }

  /** Only catalog permissions can be granted; ones a role already holds stay as they are (older roles). */
  private async assertKnownPermissions(connection: DataSource, roleId: string | null, requested: unknown): Promise<void> {
    if (unknownPermissions(requested).length === 0) return;
    let held: string[] = [];
    if (roleId && this.isUuid(roleId)) {
      const rows = await connection.query(`SELECT permissions FROM roles WHERE id = $1`, [roleId]);
      const value = rows?.[0]?.permissions;
      held = Array.isArray(value) ? value : typeof value === 'string' ? JSON.parse(value) : [];
    }
    const unknown = unknownPermissions(requested, held);
    if (unknown.length > 0) {
      throw new BadRequestException(`These permissions do not exist: ${unknown.join(', ')}`);
    }
  }

  private isUuid(val: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val);
  }

  private async getTenantDatabaseName(tenantSlugOrId: string): Promise<string> {
    const isUuid = this.isUuid(tenantSlugOrId);
    const tenant = await this.tenantRepository.findOne({
      where: isUuid
        ? [{ slug: tenantSlugOrId }, { id: tenantSlugOrId }]
        : { slug: tenantSlugOrId },
    });
    if (!tenant) {
      throw new NotFoundException(`Tenant not found: ${tenantSlugOrId}`);
    }
    return tenant.database_name;
  }

  private async ensureRolesTable(connection: DataSource): Promise<void> {

    // Insert default roles if they don't exist
    const existingRoles = await connection.query(
      `SELECT COUNT(*) as count FROM roles`,
    );
    if (parseInt(existingRoles[0].count) === 0) {
      await this.seedDefaultRoles(connection);
    } else {
      // Migrate: Add new permissions to existing roles
      await this.migrateNewPermissions(connection);
    }
  }

  public async migrateNewPermissions(connection: DataSource): Promise<void> {
    // Create migration tracking table if not exists

    const newPermissions = [
      // Products & Catalog (rule 27: one permission per action)
      ...ALL_PRODUCTS_PERMISSIONS,
      ...ALL_CONTACTS_PERMISSIONS,
      ...ALL_CRM_PERMISSIONS,
      ...CRM_SCOPE_PERMISSIONS,
      ...ALL_INVENTORY_PERMISSIONS,
      ...ALL_SALES_PERMISSIONS,
      ...ALL_PURCHASE_PERMISSIONS,
      ...ALL_INVOICING_PERMISSIONS,
      'correct_attendance', 'view_holidays', 'manage_holidays',
      'view_announcements', 'create_announcements', 'edit_announcements', 'delete_announcements',
      'view_events', 'create_events', 'edit_events', 'delete_events',
      'view_calendar', 'create_calendar_events', 'edit_calendar_events', 'delete_calendar_events', 'manage_calendar',
      'view_overtime_workers', 'force_clockout',
      'view_shifts', 'manage_shifts',
      'view_roster', 'manage_roster',
      'view_attendance', 'edit_attendance', 'correct_attendance',
      'manage_shift_assignments',
      'logs_view', 'logs_manage',
      'overtime_view', 'overtime_management',
      // PMS New Permissions
      'view_pms_dashboard', 'view_my_tasks',
      'view_sprints', 'manage_sprints',
      'assign_tasks', 'approve_tasks',
      'log_time', 'view_time_logs',
      'view_team_kpis', 'view_own_kpis',
      'manage_pms_settings', 'export_pms_data',
      'edit_own_tasks',
      // Workflow Permissions
      'review_tasks',
      'block_tasks',
      'reassign_tasks',
      // PMS Team Permissions
      'view_teams', 'create_teams', 'edit_teams', 'delete_teams',
      'manage_team_members', 'view_team_dashboard',

      // [NEW] Messaging Permissions
      'use_messaging',
      'create_groups',
      'manage_own_groups',
      'create_channels',
      'manage_channels',
      'manage_any_group',
      'broadcast_messages',
      'view_chat_settings',
      'manage_chat_settings',
      'delete_any_message',      // Admin only
      'bypass_privacy_mode',     // Admin only
      'export_chat_history',     // Admin only

      // Recruitment Permissions
      'manage_recruitment',

      // Department Permissions
      'view_departments',
      'manage_departments',
      'view_all_departments',

      // Biometric & Hardware Permissions
      'authorize_devices',
      'sync_devices',
      'view_device_logs',

      // Organization (Company & Branch) Permissions
      'view_companies',
      'manage_companies',
      'view_all_companies',
      'view_branches',
      'manage_branches',
      'view_all_branches',

      // HRMS Reports & Bank Export Permissions
      'view_hrms_reports',
      'export_bank_transfer_file',

      // Document Vault & Dynamic Letter Templates Permissions
      'view_employee_documents',
      'manage_employee_documents',
      'verify_employee_documents',
      'generate_employee_letters',
      'manage_letter_templates',
      'view_my_documents',
      'manage_documents',
      'view_documents',

      // Onboarding & Offboarding Permissions
      'view_onboarding',
      'manage_onboarding',

      // Employee Self-Service (ESS) Permissions
      'view_self_service',
      'edit_my_profile',
      'manage_profile_requests',

      // Grievance & Whistleblower Permissions
      'file_grievance',
      'view_grievances',
      'manage_grievances',
      'investigate_grievances',
      'view_grievance_reports',

      // Benefits & Insurance Permissions
      'view_benefit_plans',
      'view_my_benefits',
      'manage_benefits',
      'manage_enrollments',
      'view_benefit_reports',

      // Training & Learning Management (LMS) Permissions
      'view_training_courses',
      'view_my_training',
      'manage_training',
      'enroll_training',
      'complete_training',
      'view_skills',
      'manage_skills',
      'view_training_reports',

      // 360 Performance Reviews & Feedback Permissions
      'view_reviews',
      'manage_reviews',
      'view_my_reviews',
      'calibrate_reviews',
      'manage_pips',

      // Expense Management Permissions
      'view_expenses',
      'submit_expenses',
      'view_my_expenses',
      'approve_expenses',
      'manage_expenses',
      'manage_expense_policies',
      'reimburse_expenses',
      'view_expense_reports',

      // Asset & Equipment Tracking Permissions
      'view_assets',
      'manage_assets',
      'view_my_assets',
      'assign_assets',
      'view_asset_reports',

      // Pulse Surveys & Engagement Permissions
      'view_surveys',
      'manage_surveys',
      'participate_survey',
      'view_survey_results',
      'manage_survey_actions',

      // Bulk Import/Export Engine Permissions
      'view_import_export',
      'manage_import',
      'manage_export',
      'rollback_import',
      'manage_export_schedules',
      // AI Intelligence Permissions
      'use_ai',
      'ai_help',
      'ai_documents',
      'ai_actions',
      'ai_full',
      // Notification Preferences
      'manage_notification_preferences',
      'view_notification_preferences',
      'view_notification_reports',
      'manage_notification_templates',
      // Dynamic Approvals
      'manage_approval_rules',
      'view_approval_rules',
      'approve_requests',
      'view_approval_requests',
      // Developer API & Webhooks
      'view_developer_api',
      'manage_developer_api',
      // AI Intelligence Settings
      'view_ai_settings',
      'manage_ai_settings',
      // WFM Workforce Management
      'view_wfm_opportunities',
      'claim_wfm_opportunities',
      'broadcast_wfm_opportunities',
      'manage_wfm_claims',
      'manage_wfm_settings',
      // User Authority Delegation
      'view_delegations',
      'manage_delegations',
    ];

    // Permissions restricted to Administrator only (exclude from Manager)
    const adminOnlyPermissions = [
      // Products & Catalog (rule 27: one permission per action)
      ...PRODUCTS_ADMIN_ONLY_PERMISSIONS,
      ...CONTACTS_ADMIN_ONLY_PERMISSIONS,
      ...CRM_ADMIN_ONLY_PERMISSIONS,
      ...INVENTORY_ADMIN_ONLY_PERMISSIONS,
      ...SALES_ADMIN_ONLY_PERMISSIONS,
      ...PURCHASE_ADMIN_ONLY_PERMISSIONS,
      ...INVOICING_ADMIN_ONLY_PERMISSIONS,
      'delete_any_message', 'bypass_privacy_mode', 'export_chat_history',
      'manage_channels', 'manage_any_group', 'broadcast_messages', 'manage_chat_settings',
      'authorize_devices', 'view_all_departments',
      'view_all_companies', 'view_all_branches', 'manage_companies', 'manage_branches',
      'manage_letter_templates',
      'manage_onboarding',
      'manage_profile_requests',
      'manage_grievances',
      'manage_benefits',
      'manage_training',
      'complete_training',
      'manage_skills',
      'manage_reviews',
      'calibrate_reviews',
      'manage_pips',
      'manage_expenses',
      'manage_expense_policies',
      'reimburse_expenses',
      'view_expense_reports',
      'manage_assets',
      'assign_assets',
      'view_asset_reports',
      'manage_surveys',
      'manage_survey_actions',
      'manage_import',
      'rollback_import',
      'manage_export_schedules',
      'ai_documents',
      'ai_actions',
      'ai_full',
      'manage_notification_preferences',
      'view_notification_reports',
      'manage_notification_templates',
      'manage_approval_rules',
      'manage_developer_api',
      'manage_ai_settings',
      // WFM Workforce Management
      'manage_wfm_settings',
    ];

    // Permissions allowed for Employee role
    const employeeSafePermissions = [
      // Products & Catalog (rule 27: one permission per action)
      ...PRODUCTS_EMPLOYEE_PERMISSIONS,
      ...CONTACTS_EMPLOYEE_PERMISSIONS,
      ...CRM_EMPLOYEE_PERMISSIONS,
      ...INVENTORY_EMPLOYEE_PERMISSIONS,
      ...SALES_EMPLOYEE_PERMISSIONS,
      ...PURCHASE_EMPLOYEE_PERMISSIONS,
      ...INVOICING_EMPLOYEE_PERMISSIONS,
      'view_my_tasks', 'view_pms_dashboard', 'log_time', 'view_own_kpis',
      'view_my_attendance', 'view_my_leave', 'view_my_payslip', 'edit_own_tasks',
      'use_messaging', 'create_groups', 'manage_own_groups', 'view_chat_settings',
      'view_my_documents',
      'view_onboarding',
      'view_self_service',
      'edit_my_profile',
      'file_grievance',
      'view_grievances',
      'view_benefit_plans',
      'view_my_benefits',
      'view_training_courses',
      'view_my_training',
      'enroll_training',
      'view_skills',
      'view_my_reviews',
      'view_my_expenses',
      'submit_expenses',
      'view_my_assets',
      'view_assets',
      'view_surveys',
      'participate_survey',
      'view_survey_results',
      'use_ai',
      'ai_help',
      'view_notification_preferences',
      'view_approval_requests',
      // WFM Workforce Management
      'view_wfm_opportunities',
      'claim_wfm_opportunities',
    ];

    for (const permission of newPermissions) {
      // Check if this permission has already been migrated
      const alreadyMigrated = await connection.query(
        `SELECT 1 FROM _permission_migrations WHERE permission = $1`,
        [permission]
      );
      if (alreadyMigrated.length > 0) {
        continue;
      }

      // 1. Add to Administrator (ALL permissions)
      await connection.query(`
        UPDATE roles 
        SET permissions = permissions || $1::jsonb
        WHERE name = 'Administrator' 
          AND NOT (permissions @> $1::jsonb)
      `, [JSON.stringify([permission])]);

      // 2. Add to Manager (Exclude Admin-only)
      if (!adminOnlyPermissions.includes(permission)) {
        await connection.query(`
          UPDATE roles 
          SET permissions = permissions || $1::jsonb
          WHERE name = 'Manager' 
            AND NOT (permissions @> $1::jsonb)
        `, [JSON.stringify([permission])]);
      }

      // 3. Add to Employee (Only safe list)
      if (employeeSafePermissions.includes(permission)) {
        await connection.query(`
          UPDATE roles 
          SET permissions = permissions || $1::jsonb
          WHERE name = 'Employee' 
            AND NOT (permissions @> $1::jsonb)
        `, [JSON.stringify([permission])]);
      }

      // Mark as migrated
      await connection.query(
        `INSERT INTO _permission_migrations (permission) VALUES ($1) ON CONFLICT DO NOTHING`,
        [permission]
      );
    }

    // Seed default holidays for existing tenants
    await this.holidaysService.seedDefaultHolidays(connection);

    // ===== FORCE-PATCH: Ensure Employee role always has all self-service permissions =====
    // This runs on every boot and bypasses migration tracking to fix existing tenants
    const employeeForcePermissions = [
      'view_leave', 'request_leave',
      'view_self_service', 'edit_my_profile',
      'file_grievance', 'view_grievances',
      'view_benefit_plans', 'view_my_benefits',
      'view_training_courses', 'view_my_training', 'enroll_training', 'view_skills',
      'view_my_reviews',
      'view_my_expenses', 'submit_expenses',
      'view_my_assets', 'view_assets',
      'view_surveys', 'participate_survey', 'view_survey_results',
      'view_onboarding',
      'use_ai', 'ai_help',
      'view_notification_preferences',
      'view_approval_requests',
      'view_my_documents',
      // WFM Workforce Management
      'view_wfm_opportunities',
      'claim_wfm_opportunities',
    ];

    const managerForcePermissions = [
      'view_leave', 'approve_leave', 'view_my_leave',
      'view_onboarding',
      'file_grievance', 'view_grievances', 'investigate_grievances', 'view_grievance_reports',
      'view_benefit_plans', 'view_my_benefits', 'manage_enrollments', 'view_benefit_reports',
      'view_training_courses', 'view_my_training', 'enroll_training', 'view_skills', 'view_training_reports',
      'manage_training',
      'view_my_reviews', 'view_reviews', 'calibrate_reviews',
      'view_my_expenses', 'submit_expenses', 'view_expenses', 'approve_expenses',
      'view_my_assets', 'view_assets',
      'view_surveys', 'participate_survey', 'view_survey_results',
      'use_ai', 'ai_help',
      'view_notification_preferences',
      'view_approval_requests', 'approve_requests',
      // WFM Workforce Management
      'view_wfm_opportunities',
      'claim_wfm_opportunities',
      'broadcast_wfm_opportunities',
      'manage_wfm_claims',
      'manage_wfm_settings',
      'view_delegations',
      'manage_delegations',
    ];

    try {
      for (const perm of employeeForcePermissions) {
        await connection.query(`
          UPDATE roles 
          SET permissions = permissions || $1::jsonb
          WHERE name = 'Employee' 
            AND NOT (permissions @> $1::jsonb)
        `, [JSON.stringify([perm])]);
      }
      for (const perm of managerForcePermissions) {
        await connection.query(`
          UPDATE roles 
          SET permissions = permissions || $1::jsonb
          WHERE name = 'Manager' 
            AND NOT (permissions @> $1::jsonb)
        `, [JSON.stringify([perm])]);
      }
    } catch (forceErr) {
      // Non-fatal — log but don't throw
      console.error('[RolesService] Force-patch permissions failed:', forceErr.message);
    }
    // ===== END FORCE-PATCH =====
  }

  private async seedDefaultRoles(connection: DataSource): Promise<void> {
    const allPermissions = [
      // Products & Catalog (rule 27: one permission per action)
      ...ALL_PRODUCTS_PERMISSIONS,
      ...ALL_CONTACTS_PERMISSIONS,
      ...ALL_CRM_PERMISSIONS,
      ...CRM_SCOPE_PERMISSIONS,
      ...ALL_INVENTORY_PERMISSIONS,
      ...ALL_SALES_PERMISSIONS,
      ...ALL_PURCHASE_PERMISSIONS,
      ...ALL_INVOICING_PERMISSIONS,
      // Dashboard
      'view_dashboard',

      // User Management
      'view_users',
      'edit_users',
      'create_users',
      'delete_users',
      'view_user_attachments',
      'manage_user_attachments',
      'view_departments',
      'manage_departments',
      'view_all_departments',

      // Roles & Access Control
      'view_roles',
      'edit_roles',
      'create_roles',
      'delete_roles',

      // Devices
      'view_devices',
      'manage_devices',
      'authorize_devices',
      'sync_devices',
      'view_device_logs',

      // Attendance
      'view_attendance',
      'edit_attendance',
      'correct_attendance',
      'view_my_attendance',

      // Leave
      'view_leave',
      'request_leave',
      'approve_leave',
      'view_my_leave',

      // Payroll
      'view_payroll',
      'view_payroll_dashboard',
      'run_payroll',
      'view_my_payslip',
      'view_payroll_history',
      'view_tax_reports',

      // PMS - Project Management
      'view_pms',
      'view_pms_dashboard',
      'view_my_tasks',
      'view_all_tasks',
      'create_tasks',
      'edit_tasks',
      'delete_tasks',
      'edit_own_tasks', // Added missing
      'view_projects',
      'create_projects',
      'edit_projects',
      'delete_projects',
      'view_pms_team',
      'view_pms_reports',
      'view_sprints',
      'manage_sprints',
      'assign_tasks',
      'approve_tasks',
      'log_time',
      'view_time_logs',
      'view_team_kpis',
      'view_own_kpis',
      'manage_pms_settings',
      'export_pms_data',
      // Workflow Permissions
      'review_tasks',
      'block_tasks',
      'reassign_tasks',
      // PMS Team Permissions
      'view_teams',
      'create_teams',
      'edit_teams',
      'delete_teams',
      'manage_team_members',
      'view_team_dashboard',

      // KPI & Performance
      'view_kpi',
      'create_kpi',
      'edit_kpi',
      'delete_kpi',
      'view_performance_reviews',
      'create_performance_reviews',
      'approve_performance_reviews',

      // Settings
      'view_general_settings',
      'edit_general_settings',
      'view_company_settings',
      'edit_company_settings',
      'view_payroll_settings',
      'edit_payroll_settings',
      'view_accounts_privacy_settings',
      'edit_accounts_privacy_settings',
      'view_hrm_settings',
      'edit_hrm_settings',
      'view_tasks_settings',
      'edit_tasks_settings',
      'view_kpi_settings',
      'edit_kpi_settings',
      'view_notifications_settings',
      'edit_notifications_settings',
      'view_email_settings',
      'edit_email_settings',

      // Holidays
      'view_holidays',
      'manage_holidays',

      // Announcements & Events
      'view_announcements',
      'create_announcements',
      'edit_announcements',
      'delete_announcements',
      'view_events',
      'create_events',
      'edit_events',
      'delete_events',

      // OT Monitor
      'view_overtime_workers',
      'force_clockout',

      // Overtime Management
      'overtime_view',
      'overtime_management',

      // Roster
      'view_roster',
      'manage_roster',
      'view_shifts',
      'manage_shifts',
      'manage_shift_assignments',

      // System Logs
      'view_logs',
      'manage_logs',

      // Recruitment
      'manage_recruitment',

      // Messaging (full)
      'use_messaging',
      'create_groups',
      'manage_own_groups',
      'create_channels',
      'manage_channels',
      'manage_any_group',
      'broadcast_messages',
      'view_chat_settings',
      'manage_chat_settings',
      'delete_any_message',
      'bypass_privacy_mode',
      'export_chat_history',

      // Organization (Company & Branch)
      'view_companies',
      'manage_companies',
      'view_all_companies',
      'view_branches',
      'manage_branches',
      'view_all_branches',

      // HRMS Reports & Bank Export
      'view_hrms_reports',
      'export_bank_transfer_file',

      // Onboarding & Offboarding
      'view_onboarding',
      'manage_onboarding',

      // Grievance & Whistleblower
      'file_grievance',
      'view_grievances',
      'manage_grievances',
      'investigate_grievances',
      'view_grievance_reports',

      // Benefits & Insurance
      'view_benefit_plans',
      'view_my_benefits',
      'manage_benefits',
      'manage_enrollments',
      'view_benefit_reports',
      // AI Intelligence
      'use_ai',
      'ai_help',
      'ai_documents',
      'ai_actions',
      'ai_full',
      // Notification Preferences
      'manage_notification_preferences',
      'view_notification_preferences',
      // Dynamic Approvals
      'manage_approval_rules',
      'view_approval_rules',
      'approve_requests',
      'view_approval_requests',
      // Developer API & Webhooks
      'view_developer_api',
      'manage_developer_api',
      // WFM Workforce Management
      'view_wfm_opportunities',
      'claim_wfm_opportunities',
      'broadcast_wfm_opportunities',
      'manage_wfm_claims',
      'manage_wfm_settings',
    ];

    const managerPermissions = [
      // Products & Catalog (rule 27: one permission per action)
      ...PRODUCTS_MANAGER_PERMISSIONS,
      ...CONTACTS_MANAGER_PERMISSIONS,
      ...CRM_MANAGER_PERMISSIONS,
      ...CRM_SCOPE_PERMISSIONS,
      ...INVENTORY_MANAGER_PERMISSIONS,
      ...SALES_MANAGER_PERMISSIONS,
      ...PURCHASE_MANAGER_PERMISSIONS,
      ...INVOICING_MANAGER_PERMISSIONS,
      'view_dashboard',
      'view_hrms_reports',
      'view_users',
      'edit_users',
      'view_departments',
      'manage_departments',
      'view_user_attachments',
      'view_attendance',
      'edit_attendance',
      'correct_attendance',
      'view_my_attendance',
      'view_leave',
      'approve_leave',
      'view_my_leave',
      'view_payroll',
      'view_payroll_dashboard',
      'run_payroll',
      'view_my_payslip',
      'view_payroll_history',
      'view_tax_reports',
      'view_pms',
      'view_pms_dashboard',
      'view_my_tasks',
      'view_all_tasks',
      'create_tasks',
      'edit_tasks',
      'view_projects',
      'view_pms_team',
      'view_pms_reports',
      'view_sprints',
      'manage_sprints',
      'assign_tasks',
      'approve_tasks',
      'view_time_logs',
      'view_team_kpis',
      'export_pms_data',
      'view_holidays',
      'manage_holidays',
      'view_overtime_workers',
      'force_clockout',
      'view_roster',
      'manage_roster',
      'view_shifts',
      'manage_shifts',
      'manage_shift_assignments',
      'manage_recruitment',
      'use_messaging',
      'create_groups',
      'manage_own_groups',
      'create_channels',
      'view_chat_settings',
      'view_companies',
      'view_branches',
      'view_onboarding',
      'file_grievance',
      'view_grievances',
      'investigate_grievances',
      'view_grievance_reports',
      'view_benefit_plans',
      'view_my_benefits',
      'manage_enrollments',
      'view_benefit_reports',
      'use_ai',
      'ai_help',
      'view_notification_preferences',
      'view_approval_rules',
      'approve_requests',
      'view_approval_requests',
      'view_developer_api',
      // WFM Workforce Management
      'view_wfm_opportunities',
      'claim_wfm_opportunities',
      'broadcast_wfm_opportunities',
      'manage_wfm_claims',
      'manage_wfm_settings',
      'view_delegations',
      'manage_delegations',
    ];

    const employeePermissions = [
      // Products & Catalog (rule 27: one permission per action)
      ...PRODUCTS_EMPLOYEE_PERMISSIONS,
      ...CONTACTS_EMPLOYEE_PERMISSIONS,
      ...CRM_EMPLOYEE_PERMISSIONS,
      ...INVENTORY_EMPLOYEE_PERMISSIONS,
      ...SALES_EMPLOYEE_PERMISSIONS,
      ...PURCHASE_EMPLOYEE_PERMISSIONS,
      ...INVOICING_EMPLOYEE_PERMISSIONS,
      'view_dashboard',
      'view_my_attendance',
      'view_my_leave',
      'request_leave',
      'view_my_payslip',
      'log_time',
      'view_own_kpis',
      'view_pms_dashboard',
      'view_my_tasks',
      'use_messaging',
      'create_groups',
      'manage_own_groups',
      'view_chat_settings',
      'view_onboarding',
      'file_grievance',
      'view_grievances',
      'view_benefit_plans',
      'view_my_benefits',
      'use_ai',
      'ai_help',
      'view_notification_preferences',
      'view_approval_requests',
      // WFM Workforce Management
      'view_wfm_opportunities',
      'claim_wfm_opportunities',
      'view_delegations',
      'manage_delegations',
    ];

    const defaultRoles = [
      {
        name: 'Administrator',
        description: 'Full access to all system features and settings.',
        permissions: allPermissions,
        is_system: true,
      },
      {
        name: 'Manager',
        description: 'Manage team, approve requests, and view reports.',
        permissions: managerPermissions,
        is_system: true,
      },
      {
        name: 'Employee',
        description: 'View personal information, attendance, and tasks.',
        permissions: employeePermissions,
        is_system: true,
      },
    ];

    for (const role of defaultRoles) {
      await connection.query(
        `INSERT INTO roles (name, description, permissions, is_system) VALUES ($1, $2, $3, $4)`,
        [
          role.name,
          role.description,
          JSON.stringify(role.permissions),
          role.is_system,
        ],
      );
    }

    // Seed default holidays for new tenants
    await this.holidaysService.seedDefaultHolidays(connection);
  }

  async findAll(tenantSlug: string) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection =
      await this.databaseService.getTenantConnection(databaseName);
    await this.ensureRolesTable(connection);

    const roles = await connection.query(
      `SELECT * FROM roles WHERE is_active = true ORDER BY is_system DESC, name ASC`,
    );
    return roles;
  }

  async findOne(tenantSlug: string, id: string) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection =
      await this.databaseService.getTenantConnection(databaseName);
    await this.ensureRolesTable(connection);

    const result = await connection.query(
      `SELECT * FROM roles WHERE id = $1 AND is_active = true`,
      [id],
    );
    if (!result[0]) {
      throw new NotFoundException(`Role not found: ${id}`);
    }
    return result[0];
  }

  async create(tenantSlug: string, dto: CreateRoleDto) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection =
      await this.databaseService.getTenantConnection(databaseName);
    await this.ensureRolesTable(connection);

    await this.assertKnownPermissions(connection, null, dto.permissions);
    const result = await connection.query(
      `INSERT INTO roles (name, description, permissions) VALUES ($1, $2, $3) RETURNING *`,
      [dto.name, dto.description || '', JSON.stringify(dto.permissions || [])],
    );
    return result[0];
  }

  async update(tenantSlug: string, id: string, dto: UpdateRoleDto) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection =
      await this.databaseService.getTenantConnection(databaseName);
    await this.ensureRolesTable(connection);

    const updates: string[] = [];
    const values: unknown[] = [];
    let paramIndex = 1;

    if (dto.name !== undefined) {
      updates.push(`name = $${paramIndex++}`);
      values.push(dto.name);
    }
    if (dto.description !== undefined) {
      updates.push(`description = $${paramIndex++}`);
      values.push(dto.description);
    }
    if (dto.permissions !== undefined) {
      await this.assertKnownPermissions(connection, id, dto.permissions);
      updates.push(`permissions = $${paramIndex++}`);
      values.push(JSON.stringify(dto.permissions));
    }

    if (updates.length === 0) {
      return this.findOne(tenantSlug, id);
    }

    updates.push(`updated_at = NOW()`);
    values.push(id);

    const result = await connection.query(
      `UPDATE roles SET ${updates.join(', ')} WHERE id = $${paramIndex} AND is_active = true RETURNING *`,
      values,
    );

    if (!result[0]) {
      throw new NotFoundException(`Role not found: ${id}`);
    }
    return result[0];
  }

  async remove(tenantSlug: string, id: string) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection =
      await this.databaseService.getTenantConnection(databaseName);
    await this.ensureRolesTable(connection);

    // Check if it's a system role
    const role = await this.findOne(tenantSlug, id);
    if (role.is_system) {
      throw new Error('Cannot delete system roles');
    }

    await connection.query(
      `UPDATE roles SET is_active = false, updated_at = NOW() WHERE id = $1`,
      [id],
    );
    return { message: 'Role deleted successfully' };
  }

  async updatePermissions(
    tenantSlug: string,
    id: string,
    permissions: string[],
  ) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection =
      await this.databaseService.getTenantConnection(databaseName);
    await this.ensureRolesTable(connection);

    await this.assertKnownPermissions(connection, id, permissions);
    console.log(`[RolesService] Updating permissions for Role ${id}. Perms count: ${permissions.length}`);
    try {
      const result = await connection.query(
        `UPDATE roles SET permissions = $1, updated_at = NOW() WHERE id = $2 AND is_active = true RETURNING *`,
        [JSON.stringify(permissions), id],
      );

      console.log(`[RolesService] Update result:`, result[0] ? 'Success' : 'No row returned');

      if (!result[0]) {
        throw new NotFoundException(`Role not found: ${id}`);
      }
      return result[0];
    } catch (error) {
      if (error.message?.includes('Connection terminated') || error.message?.includes('Client has already been connected')) {
        console.warn(`⚠️ Connection error in updatePermissions, retrying...`);
        await this.databaseService.resetConnection(databaseName);
        // Retry with new connection
        const newConnection = await this.databaseService.getTenantConnection(databaseName);
        const retryResult = await newConnection.query(
          `UPDATE roles SET permissions = $1, updated_at = NOW() WHERE id = $2 AND is_active = true RETURNING *`,
          [JSON.stringify(permissions), id],
        );
        if (!retryResult[0]) {
          throw new NotFoundException(`Role not found: ${id}`);
        }
        return retryResult[0];
      }
      throw error;
    }
  }

  async hasPermission(tenantSlug: string, roleId: string, permission: string): Promise<boolean> {
    const role = await this.findOne(tenantSlug, roleId);
    if (!role || !role.permissions) return false;

    // Check if permissions include the specific permission
    // Handling JSONB array from DB which might be string or object array depending on driver
    const perms = Array.isArray(role.permissions) ? role.permissions : role.permissions;
    return perms.includes(permission);
  }

  /**
   * Get all permissions for a specific user (by userId) from their role.
   * Looks up the user's role_id or role name then returns the role's permissions array.
   * If the user is owner or admin, returns ['*'] for full capability.
   */
  async getPermissionsForUser(tenantSlugOrId: string, userId: string): Promise<string[]> {
    let connection: DataSource;
    try {
      const databaseName = await this.getTenantDatabaseName(tenantSlugOrId);
      connection = await this.databaseService.getTenantConnection(databaseName);
    } catch {
      try {
        connection = await this.databaseService.getTenantConnectionById(tenantSlugOrId);
      } catch {
        return [];
      }
    }
    await this.ensureRolesTable(connection);

    // Check user role directly first
    const userRow = await connection.query(
      `SELECT role, role_id FROM users WHERE id = $1 LIMIT 1`,
      [userId],
    );
    if (!userRow || !userRow[0]) return [];
    const userRoleStr = (userRow[0].role || '').toLowerCase();
    if (userRoleStr === 'owner' || userRoleStr === 'admin' || userRoleStr === 'administrator') {
      return ['*'];
    }

    // Lookup role permissions by role_id OR by role name match
    const result = await connection.query(
      `SELECT r.permissions FROM roles r
       WHERE (r.id = $1 OR LOWER(r.name) = $2) AND r.is_active = true
       LIMIT 1`,
      [userRow[0].role_id, userRoleStr],
    );

    if (!result || !result[0]) return [];
    const permissions = result[0].permissions;
    if (Array.isArray(permissions)) return permissions;
    if (typeof permissions === 'string') {
      try { return JSON.parse(permissions); } catch { return []; }
    }
    return [];
  }
}
