import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Inject,
  forwardRef,
  Logger,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import * as fs from 'fs';
import * as path from 'path';
import { DatabaseService } from '../database/database.service';
import { normalizeBiometricId } from './biometric-id';
import { Tenant } from '../auth/entities/tenant.entity';
import {
  UpdateProfileDto,
  ChangePasswordDto,
  CreateUserDto,
  UpdateUserDto,
} from './dto/update-profile.dto';
import { CALENDARS, type Calendar, type UpdatePreferencesDto } from './dto/preferences.dto';
import { SettingsService } from '../settings/settings.service';
import * as crypto from 'crypto';
const uuidv4 = () => crypto.randomUUID();
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { HrmsOnboardingService } from '../hrms-onboarding/hrms-onboarding.service';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectRepository(Tenant)
    private readonly tenantRepository: Repository<Tenant>,
    private readonly databaseService: DatabaseService,
    private readonly configService: ConfigService,
    @Inject(forwardRef(() => SettingsService))
    private readonly settingsService: SettingsService,
    @Inject(forwardRef(() => NotificationsService))
    private readonly notificationsService: NotificationsService,
    @Inject(forwardRef(() => NotificationsGateway))
    private readonly notificationsGateway: NotificationsGateway,
    @Inject(forwardRef(() => HrmsOnboardingService))
    private readonly hrmsOnboardingService: HrmsOnboardingService,
  ) { }

  private async getTenantDatabaseName(tenantSlug: string): Promise<string> {
    const tenant = await this.tenantRepository.findOne({
      where: { slug: tenantSlug },
    });
    if (!tenant) {
      throw new NotFoundException(`Tenant not found: ${tenantSlug}`);
    }
    return tenant.database_name;
  }
  async getProfile(userId: string, tenantSlug: string) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection =
      await this.databaseService.getTenantConnection(databaseName);


    const result = await connection.query(
      `SELECT id, email, full_name, phone, role, department, position, avatar_url, is_active, 
              birth_date, address, city, state, country, postal_code, 
              gender, marital_status, nationality, national_id,
              emergency_contact_name, emergency_contact_phone, emergency_contact_relationship,
              hire_date, employment_type, basic_salary, employee_category_id, 
              tin, account_number, company_id, branch_id,
              desert_allowance_percent, hardship_allowance_percent, transport_allowance_percent, created_at, updated_at
       FROM users WHERE id = $1`,
      [userId],
    );

    if (!result || result.length === 0) {
      throw new NotFoundException('User not found');
    }

    return result[0];
  }

  /**
   * The user's display preferences. Calendar: which calendar dates are shown and picked in first
   * (Gregorian or Ethiopian); the other one is always shown beside it (featureslist §26).
   */
  async getPreferences(userId: string, tenantSlug: string): Promise<{ calendar: Calendar }> {
    const connection = await this.databaseService.getTenantConnection(await this.getTenantDatabaseName(tenantSlug));
    const [row] = await connection.query(`SELECT calendar_preference FROM users WHERE id = $1`, [userId]);
    if (!row) throw new NotFoundException('User not found');
    const calendar = CALENDARS.includes(row.calendar_preference) ? (row.calendar_preference as Calendar) : 'gregorian';
    return { calendar };
  }

  async updatePreferences(userId: string, tenantSlug: string, dto: UpdatePreferencesDto): Promise<{ calendar: Calendar }> {
    const connection = await this.databaseService.getTenantConnection(await this.getTenantDatabaseName(tenantSlug));
    if (dto.calendar !== undefined) {
      if (!CALENDARS.includes(dto.calendar)) throw new BadRequestException('Calendar must be gregorian or ethiopian');
      await connection.query(`UPDATE users SET calendar_preference = $1, updated_at = NOW() WHERE id = $2`, [dto.calendar, userId]);
    }
    return this.getPreferences(userId, tenantSlug);
  }

  async updateProfile(
    userId: string,
    tenantSlug: string,
    dto: UpdateProfileDto,
  ) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection =
      await this.databaseService.getTenantConnection(databaseName);


    const updates: string[] = [];
    const values: unknown[] = [];
    let paramIndex = 1;

    if (dto.full_name !== undefined) {
      updates.push(`full_name = $${paramIndex++}`);
      values.push(dto.full_name);
    }
    if (dto.email !== undefined) {
      updates.push(`email = $${paramIndex++}`);
      values.push(dto.email);
    }
    if (dto.phone !== undefined) {
      updates.push(`phone = $${paramIndex++}`);
      values.push(dto.phone);
    }
    if (dto.department !== undefined) {
      updates.push(`department = $${paramIndex++}`);
      values.push(dto.department);
    }
    if (dto.position !== undefined) {
      updates.push(`position = $${paramIndex++}`);
      values.push(dto.position);
    }
    if (dto.birth_date !== undefined) {
      updates.push(`birth_date = $${paramIndex++}`);
      values.push(dto.birth_date);
    }
    // Address fields
    if (dto.address !== undefined) {
      updates.push(`address = $${paramIndex++}`);
      values.push(dto.address);
    }
    if (dto.city !== undefined) {
      updates.push(`city = $${paramIndex++}`);
      values.push(dto.city);
    }
    if (dto.state !== undefined) {
      updates.push(`state = $${paramIndex++}`);
      values.push(dto.state);
    }
    if (dto.country !== undefined) {
      updates.push(`country = $${paramIndex++}`);
      values.push(dto.country);
    }
    if (dto.postal_code !== undefined) {
      updates.push(`postal_code = $${paramIndex++}`);
      values.push(dto.postal_code);
    }
    // Personal info
    if (dto.gender !== undefined) {
      updates.push(`gender = $${paramIndex++}`);
      values.push(dto.gender);
    }
    if (dto.marital_status !== undefined) {
      updates.push(`marital_status = $${paramIndex++}`);
      values.push(dto.marital_status);
    }
    if (dto.nationality !== undefined) {
      updates.push(`nationality = $${paramIndex++}`);
      values.push(dto.nationality);
    }
    if (dto.national_id !== undefined) {
      updates.push(`national_id = $${paramIndex++}`);
      values.push(dto.national_id);
    }
    // Emergency contact
    if (dto.emergency_contact_name !== undefined) {
      updates.push(`emergency_contact_name = $${paramIndex++}`);
      values.push(dto.emergency_contact_name);
    }
    if (dto.emergency_contact_phone !== undefined) {
      updates.push(`emergency_contact_phone = $${paramIndex++}`);
      values.push(dto.emergency_contact_phone);
    }
    if (dto.emergency_contact_relationship !== undefined) {
      updates.push(`emergency_contact_relationship = $${paramIndex++}`);
      values.push(dto.emergency_contact_relationship);
    }
    // Employment info
    if (dto.hire_date !== undefined) {
      updates.push(`hire_date = $${paramIndex++}`);
      values.push(dto.hire_date);
    }
    if (dto.employment_type !== undefined) {
      updates.push(`employment_type = $${paramIndex++}`);
      values.push(dto.employment_type);
    }

    updates.push(`updated_at = NOW()`);
    values.push(userId);

    const query = `
      UPDATE users 
      SET ${updates.join(', ')} 
      WHERE id = $${paramIndex}
      RETURNING id, email, full_name, phone, role, department, position, avatar_url, is_active,
                birth_date, address, city, state, country, postal_code,
                gender, marital_status, nationality, national_id,
                emergency_contact_name, emergency_contact_phone, emergency_contact_relationship,
                hire_date, employment_type, created_at, updated_at
    `;

    const result = await connection.query(query, values);
    return result[0];
  }

  async changePassword(
    userId: string,
    tenantSlug: string,
    dto: ChangePasswordDto,
  ) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection =
      await this.databaseService.getTenantConnection(databaseName);

    const userResult = await connection.query(
      `SELECT password_hash FROM users WHERE id = $1`,
      [userId],
    );

    if (!userResult || userResult.length === 0) {
      throw new NotFoundException('User not found');
    }

    const user = userResult[0];
    const isValidPassword = await bcrypt.compare(
      dto.current_password,
      user.password_hash,
    );

    if (!isValidPassword) {
      throw new BadRequestException('Current password is incorrect');
    }

    const saltRounds = Number(
      this.configService.get<number>('BCRYPT_SALT_ROUNDS', 12),
    );
    const newHash = await bcrypt.hash(dto.new_password, saltRounds);

    await connection.query(
      `UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2`,
      [newHash, userId],
    );

    return { message: 'Password updated successfully' };
  }

  async uploadAvatar(userId: string, tenantSlug: string, file: any) {
    if (!file || !file.data) {
      throw new BadRequestException('No file uploaded');
    }

    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection =
      await this.databaseService.getTenantConnection(databaseName);

    // Get current avatar to delete old file
    const currentUser = await connection.query(
      `SELECT avatar_url FROM users WHERE id = $1`,
      [userId],
    );

    if (currentUser && currentUser.length > 0 && currentUser[0].avatar_url) {
      const oldPath = path.join(
        process.cwd(),
        'uploads',
        path.basename(currentUser[0].avatar_url),
      );
      if (fs.existsSync(oldPath)) {
        try {
          fs.unlinkSync(oldPath);
        } catch (e) {
          console.error('Failed to delete old avatar:', e);
        }
      }
    }

    // Generate unique filename
    const ext = path.extname(file.filename || '.png') || '.png';
    const filename = `${tenantSlug}_${userId}_${Date.now()}${ext}`;
    const uploadsDir = path.join(process.cwd(), 'uploads');

    // Ensure uploads directory exists
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }

    const uploadPath = path.join(uploadsDir, filename);

    // Save file
    await fs.promises.writeFile(uploadPath, file.data);

    // Update database with relative URL
    const avatarUrl = `/uploads/${filename}`;

    const result = await connection.query(
      `UPDATE users SET avatar_url = $1, updated_at = NOW() WHERE id = $2
       RETURNING id, email, full_name, phone, role, department, position, avatar_url, is_active, created_at, updated_at`,
      [avatarUrl, userId],
    );

    return result[0];
  }

  async deleteAvatar(userId: string, tenantSlug: string) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection =
      await this.databaseService.getTenantConnection(databaseName);

    const currentUser = await connection.query(
      `SELECT avatar_url FROM users WHERE id = $1`,
      [userId],
    );

    if (currentUser && currentUser.length > 0 && currentUser[0].avatar_url) {
      const oldPath = path.join(
        process.cwd(),
        'uploads',
        path.basename(currentUser[0].avatar_url),
      );
      if (fs.existsSync(oldPath)) {
        try {
          fs.unlinkSync(oldPath);
        } catch (e) {
          console.error('Failed to delete avatar:', e);
        }
      }
    }

    const result = await connection.query(
      `UPDATE users SET avatar_url = NULL, updated_at = NOW() WHERE id = $1
       RETURNING id, email, full_name, phone, role, department, position, avatar_url, is_active, created_at, updated_at`,
      [userId],
    );

    return result[0];
  }

  // User Management Methods
  async findAllUsers(tenantSlug: string, companyId?: string, branchId?: string, employeesOnly = false) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection =
      await this.databaseService.getTenantConnection(databaseName);


    // Ensure roles table exists

    const whereConditions: string[] = [];
    const params: unknown[] = [];
    let paramIndex = 1;

    if (companyId) {
      const compIds = companyId.split(',').map(s => s.trim()).filter(Boolean);
      if (compIds.length === 1) {
        whereConditions.push(`u.company_id = $${paramIndex++}`);
        params.push(compIds[0]);
      } else if (compIds.length > 1) {
        const placeholders = compIds.map(() => `$${paramIndex++}`).join(', ');
        whereConditions.push(`u.company_id IN (${placeholders})`);
        params.push(...compIds);
      }
    }
    if (branchId) {
      const brIds = branchId.split(',').map(s => s.trim()).filter(Boolean);
      if (brIds.length === 1) {
        whereConditions.push(`u.branch_id = $${paramIndex++}`);
        params.push(brIds[0]);
      } else if (brIds.length > 1) {
        const placeholders = brIds.map(() => `$${paramIndex++}`).join(', ');
        whereConditions.push(`u.branch_id IN (${placeholders})`);
        params.push(...brIds);
      }
    }

    if (employeesOnly) whereConditions.push('u.is_employee = true');
    const whereClause = whereConditions.length > 0 ? `WHERE ${whereConditions.join(' AND ')}` : '';

    const result = await connection.query(
      `SELECT u.id, u.email, u.full_name, u.phone, u.role_id, u.department, u.position,
              u.avatar_url, u.is_active, u.created_at, u.updated_at, u.last_login_at as last_login,
              r.name as role_name, u.is_password_set,
              u.birth_date, u.address, u.city, u.state, u.country, u.postal_code,
              u.gender, u.marital_status, u.nationality, u.national_id,
              u.emergency_contact_name, u.emergency_contact_phone, u.emergency_contact_relationship,
              u.hire_date, u.employment_type, u.basic_salary, u.employee_category_id,
              u.tin, u.account_number, u.company_id, u.branch_id,
              u.desert_allowance_percent, u.hardship_allowance_percent, u.transport_allowance_percent,
              u.biometric_pin, u.card_number, u.has_fingerprint, u.has_face, u.has_palm, u.is_employee, u.login_enabled
       FROM users u
       LEFT JOIN roles r ON u.role_id = r.id
       ${whereClause}
       ORDER BY u.created_at DESC`,
      params,
    );

    return result;
  }

  async getBasicUsers(tenantSlug: string, companyId?: string, branchId?: string, employeesOnly = false) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection =
      await this.databaseService.getTenantConnection(databaseName);


    const whereConditions: string[] = ['u.is_active = true'];
    const params: unknown[] = [];
    let paramIndex = 1;

    if (companyId) {
      const compIds = companyId.split(',').map(s => s.trim()).filter(Boolean);
      if (compIds.length === 1) {
        whereConditions.push(`u.company_id = $${paramIndex++}`);
        params.push(compIds[0]);
      } else if (compIds.length > 1) {
        const placeholders = compIds.map(() => `$${paramIndex++}`).join(', ');
        whereConditions.push(`u.company_id IN (${placeholders})`);
        params.push(...compIds);
      }
    }
    if (branchId) {
      const brIds = branchId.split(',').map(s => s.trim()).filter(Boolean);
      if (brIds.length === 1) {
        whereConditions.push(`u.branch_id = $${paramIndex++}`);
        params.push(brIds[0]);
      } else if (brIds.length > 1) {
        const placeholders = brIds.map(() => `$${paramIndex++}`).join(', ');
        whereConditions.push(`u.branch_id IN (${placeholders})`);
        params.push(...brIds);
      }
    }

    if (employeesOnly) whereConditions.push('u.is_employee = true');
    const whereClause = `WHERE ${whereConditions.join(' AND ')}`;

    const result = await connection.query(
      `SELECT u.id, u.email, u.full_name, u.avatar_url, u.company_id, u.branch_id, r.name as role_name,
              u.position, u.department, u.is_active, u.phone, u.hire_date, u.is_employee, u.biometric_pin
       FROM users u
       LEFT JOIN roles r ON u.role_id = r.id
       ${whereClause}
       ORDER BY u.full_name ASC`,
      params,
    );

    return result;
  }

  async findUserById(tenantSlug: string, userId: string) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection =
      await this.databaseService.getTenantConnection(databaseName);


    const result = await connection.query(
      `SELECT u.id, u.email, u.full_name, u.phone, u.role_id, u.department, u.position, 
              u.avatar_url, u.is_active, u.created_at, u.updated_at, u.last_login_at as last_login,
              r.name as role_name, u.is_password_set,
              u.birth_date, u.address, u.city, u.state, u.country, u.postal_code,
              u.gender, u.marital_status, u.nationality, u.national_id,
              u.emergency_contact_name, u.emergency_contact_phone, u.emergency_contact_relationship,
              u.hire_date, u.employment_type, u.basic_salary, u.employee_category_id,
              u.company_id, u.branch_id,
              u.desert_allowance_percent, u.hardship_allowance_percent, u.transport_allowance_percent,
              u.biometric_pin, u.card_number, u.has_fingerprint, u.has_face, u.has_palm, u.is_employee, u.login_enabled
       FROM users u
       LEFT JOIN roles r ON u.role_id = r.id
       WHERE u.id = $1`,
      [userId],
    );

    if (!result || result.length === 0) {
      throw new NotFoundException('User not found');
    }

    const user = result[0];

    // Fetch user allowance settings (Generic Tiers)
    try {
      const settings = await connection.query(
        `SELECT income_type_id, tier, custom_amount FROM user_allowance_settings WHERE user_id = $1`,
        [userId]
      );
      user.allowance_settings = settings || [];
    } catch (e) {
      user.allowance_settings = [];
    }

    return user;
  }

  private async sendViaBrevoAPI(
    apiKey: string,
    from: { name: string; email: string },
    to: string,
    subject: string,
    htmlContent: string,
  ): Promise<boolean> {
    try {
      console.log('[BrevoAPI] Sending email via Brevo HTTP API...');
      console.log('[BrevoAPI] To:', to, 'Subject:', subject);

      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'api-key': apiKey,
        },
        body: JSON.stringify({
          sender: from,
          to: [{ email: to }],
          subject,
          htmlContent,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error('[BrevoAPI] Failed:', response.status, errorText);
        return false;
      }

      const result = await response.json();
      console.log('[BrevoAPI] Success! MessageId:', result.messageId);
      return true;
    } catch (error) {
      console.error('[BrevoAPI] Error:', error.message);
      return false;
    }
  }

  async sendWelcomeEmail(tenantSlug: string, user: any, setupToken: string) {
    try {
      console.log(
        `[WelcomeEmail] ========== STARTING EMAIL PROCESS ==========`,
      );
      console.log(
        `[WelcomeEmail] Tenant: ${tenantSlug}, User email: ${user.email}`,
      );

      const settings = await this.settingsService.getEmailSettings(tenantSlug);

      // Check for Brevo API key (stored in smtp_pass or brevo_api_key field)
      const brevoApiKey = settings?.brevo_api_key || settings?.smtp_pass;

      console.log('[WelcomeEmail] Settings check:', {
        hasSettings: !!settings,
        hasBrevoKey: !!brevoApiKey && brevoApiKey.length > 10,
        fromEmail: settings?.from_email || '(not set)',
      });

      if (!brevoApiKey || brevoApiKey.length < 10) {
        console.warn('[WelcomeEmail] SKIPPED - Brevo API key not configured');
        return;
      }

      const setupLink = `${process.env.FRONTEND_URL || 'http://localhost:1300'}/setup-account?token=${setupToken}&email=${user.email}&tenant=${tenantSlug}`;

      const companySettings =
        await this.settingsService.getCompanySettings(tenantSlug);
      const companyName =
        companySettings?.company_name ||
        settings.from_name ||
        'Humanitas System';
      const fromEmail = settings.from_email || 'noreply@humanitas.com';

      const htmlContent = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Welcome, ${user.full_name}!</h2>
          <p>An account has been created for you in the ${companyName} system.</p>
          <p>Please click the link below to set up your password and access your account:</p>
          <p>
            <a href="${setupLink}" style="display: inline-block; background-color: #2563eb; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">
              Set Up Account
            </a>
          </p>
          <p>Or copy and paste this link in your browser:</p>
          <p>${setupLink}</p>
          <p>This link will expire in 7 days.</p>
          <p>Best regards,<br>${companyName}</p>
        </div>
      `;

      const success = await this.sendViaBrevoAPI(
        brevoApiKey,
        { name: companyName, email: fromEmail },
        user.email,
        `Welcome to ${companyName} - Setup Your Account`,
        htmlContent,
      );

      if (success) {
        console.log(`[WelcomeEmail] SUCCESS! Email sent to ${user.email}`);
      } else {
        console.warn(`[WelcomeEmail] Failed to send email to ${user.email}`);
      }
    } catch (error) {
      console.error(
        '[WelcomeEmail] FAILED to send welcome email:',
        error.message,
      );
      // Don't throw error to prevent blocking user creation
    }
  }

  async sendAccountNotification(
    tenantSlug: string,
    user: any,
    type: 'suspended' | 'activated' | 'role_changed',
    details?: string,
  ) {
    try {
      const settings = await this.settingsService.getEmailSettings(tenantSlug);
      const brevoApiKey = settings?.brevo_api_key || settings?.smtp_pass;

      if (!brevoApiKey || brevoApiKey.length < 10) {
        return;
      }

      let subject = '';
      let message = '';
      const companySettings =
        await this.settingsService.getCompanySettings(tenantSlug);
      const companyName =
        companySettings?.company_name ||
        settings.from_name ||
        'Humanitas System';
      const fromEmail = settings.from_email || 'noreply@humanitas.com';

      switch (type) {
        case 'suspended':
          subject = 'Account Suspended';
          message =
            '<p>Your account has been suspended. Please contact your administrator for more information.</p>';
          break;
        case 'activated':
          subject = 'Account Activated';
          message =
            '<p>Your account has been reactivated. You can now log in to the system.</p>';
          break;
        case 'role_changed':
          subject = 'Role Updated';
          message = `<p>Your role has been updated to: <strong>${details}</strong>.</p>`;
          break;
      }

      const htmlContent = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Hello ${user.full_name},</h2>
          ${message}
          <p>Best regards,<br>${companyName}</p>
        </div>
      `;

      await this.sendViaBrevoAPI(
        brevoApiKey,
        { name: companyName, email: fromEmail },
        user.email,
        `${companyName} - ${subject}`,
        htmlContent,
      );
    } catch (error) {
      console.error('Failed to send notification email:', error);
    }
  }

  /**
   * Employee Biometric ID (the number on every biometric terminal): digits, unique. Every employee
   * gets one automatically when created (database trigger); HR can set the number an employee
   * already has on a terminal.
   */
  private async checkBiometricId(connection: any, value: unknown, userId: string | null): Promise<string> {
    const pin = normalizeBiometricId(value);
    const taken = await connection.query(
      `SELECT full_name FROM users WHERE biometric_pin = $1 AND ($2::uuid IS NULL OR id <> $2::uuid) LIMIT 1`,
      [pin, userId],
    );
    if (taken && taken.length > 0) {
      throw new BadRequestException(`Biometric ID ${pin} is already used by ${taken[0].full_name}`);
    }
    return pin;
  }

  async createUser(tenantSlug: string, dto: CreateUserDto) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection =
      await this.databaseService.getTenantConnection(databaseName);


    // Employee (needs HRMS) and login. An employee may have no login: no email, no password
    // (a worker who only punches on a terminal). A user who is not an employee must be able to log in.
    const hasHrms = await this.databaseService.tenantHasHrms(databaseName, connection);
    const isEmployee = dto.is_employee ?? hasHrms;
    if (isEmployee && !hasHrms) {
      throw new BadRequestException('Employees need the HRMS module');
    }
    const loginEnabled = dto.login_enabled !== false;
    const email = dto.email && String(dto.email).trim() ? String(dto.email).trim() : null;
    if (loginEnabled && !email) {
      throw new BadRequestException('An email is needed to log in. Untick "Can log in" for a person without a login.');
    }
    if (!loginEnabled && !isEmployee) {
      throw new BadRequestException('A person without a login must be an employee');
    }

    // Check if email already exists
    const existingUser = email
      ? await connection.query(`SELECT id FROM users WHERE email = $1`, [email])
      : [];

    if (existingUser && existingUser.length > 0) {
      throw new BadRequestException('Email already exists');
    }

    // If password is provided, hash it. Otherwise generate setup token.
    let passwordHash: string | null = null;
    let setupToken: string | null = null;
    let setupTokenExpires: Date | null = null;
    let isPasswordSet = false;

    if (!loginEnabled) {
      // No login: no password and no set-up email.
    } else if (dto.password && dto.password.trim().length > 0) {
      const saltRounds = Number(
        this.configService.get<number>('BCRYPT_SALT_ROUNDS', 12),
      );
      passwordHash = await bcrypt.hash(dto.password, saltRounds);
      isPasswordSet = true;
    } else {
      setupToken = uuidv4();
      setupTokenExpires = new Date();
      if (setupTokenExpires) {
        setupTokenExpires.setDate(setupTokenExpires.getDate() + 7); // 7 days expiry
      }
    }

    // Biometric ID typed by HR (blank: the next free number is given by the database).
    const biometricPin =
      dto.biometric_pin !== undefined && dto.biometric_pin !== null && String(dto.biometric_pin).trim() !== ''
        ? await this.checkBiometricId(connection, dto.biometric_pin, null)
        : null;

    // Handle empty role_id
    const roleId =
      dto.role_id && dto.role_id.trim() !== '' ? dto.role_id : null;

    try {
      const result = await connection.query(
        `INSERT INTO users (
          email, password_hash, full_name, phone, role_id, department, position, 
          is_active, setup_token, setup_token_expires_at, is_password_set,
          birth_date, address, city, state, country, postal_code,
          gender, marital_status, nationality, national_id,
          emergency_contact_name, emergency_contact_phone, emergency_contact_relationship,
          hire_date, employment_type, basic_salary, employee_category_id,
          tin, account_number, company_id, branch_id,
          desert_allowance_percent, hardship_allowance_percent, transport_allowance_percent, biometric_pin, is_employee, login_enabled
        )
         VALUES ($1, $2, $3, $4, $5, $6, $7, true, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31, $32, $33, $34, $35, $36, $37)
         RETURNING id, email, full_name, phone, role_id, department, position, avatar_url, is_active, 
                   birth_date, address, city, state, country, postal_code,
                   gender, marital_status, nationality, national_id,
                   emergency_contact_name, emergency_contact_phone, emergency_contact_relationship,
                   hire_date, employment_type, basic_salary, employee_category_id,
                   tin, account_number, company_id, branch_id,
                   desert_allowance_percent, hardship_allowance_percent, transport_allowance_percent, biometric_pin, is_employee, login_enabled, created_at, updated_at`,
        [
          email,
          passwordHash,
          dto.full_name,
          dto.phone || null,
          roleId,
          dto.department || null,
          dto.position || null,
          setupToken,
          setupTokenExpires,
          isPasswordSet,
          dto.birth_date || null,
          dto.address || null,
          dto.city || null,
          dto.state || null,
          dto.country || null,
          dto.postal_code || null,
          dto.gender || null,
          dto.marital_status || null,
          dto.nationality || null,
          dto.national_id || null,
          dto.emergency_contact_name || null,
          dto.emergency_contact_phone || null,
          dto.emergency_contact_relationship || null,
          dto.hire_date || null,
          dto.employment_type || null,
          dto.basic_salary || 0,
          dto.employee_category_id || null,
          dto.tin || null,
          dto.account_number || null,
          dto.company_id || null,
          dto.branch_id || null,
          dto.desert_allowance_percent || 0,
          dto.hardship_allowance_percent || 0,
          dto.transport_allowance_percent || 0,
          biometricPin,
          isEmployee,
          loginEnabled,
        ],
      );

      const newUser = result[0];

      // Save allowance settings if provided
      if (dto.allowance_settings && dto.allowance_settings.length > 0) {
        for (const setting of dto.allowance_settings) {
          try {
            await connection.query(
              `INSERT INTO user_allowance_settings (user_id, income_type_id, tier, custom_amount)
               VALUES ($1, $2, $3, $4)
               ON CONFLICT (user_id, income_type_id) DO UPDATE 
               SET tier = EXCLUDED.tier, custom_amount = EXCLUDED.custom_amount, updated_at = NOW()`,
              [newUser.id, setting.income_type_id, setting.tier || 'min', setting.custom_amount || 0]
            );
          } catch (e) {
            console.error('Failed to save allowance setting:', e);
          }
        }
      }

      // Send welcome email if setup token was generated
      if (setupToken) {
        console.log(
          '[CreateUser] Setup token generated, sending welcome email...',
        );
        await this.sendWelcomeEmail(tenantSlug, newUser, setupToken);
      } else {
        console.log('[CreateUser] Password provided, skipping welcome email');
      }

      // G: Auto-trigger default onboarding checklist for new employees
      try {
        const tenant = await this.tenantRepository.findOne({
          where: { slug: tenantSlug },
        });
        if (tenant && this.hrmsOnboardingService) {
          await this.hrmsOnboardingService.startOnboarding(
            tenant.id,
            {
              user_id: newUser.id,
              start_date: new Date().toISOString().split('T')[0],
              probation_days: 90,
            },
            newUser.id,
          );
          this.logger.log(
            `[AutoOnboarding] Onboarding checklist started for user ${newUser.id}`,
          );
        }
      } catch (err) {
        this.logger.warn(
          `[AutoOnboarding] trigger failed for user ${newUser.id}: ${err.message}`,
        );
      }

      return newUser;
    } catch (error) {
      console.error('Create user error:', error);
      throw new BadRequestException(`Failed to create user: ${error.message}`);
    }
  }

  async updateUser(tenantSlug: string, userId: string, dto: UpdateUserDto) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection =
      await this.databaseService.getTenantConnection(databaseName);


    // Get current user state before update to check for changes
    const currentUser = await this.findUserById(tenantSlug, userId);

    const updates: string[] = [];
    const values: unknown[] = [];
    let paramIndex = 1;

    if (dto.full_name !== undefined) {
      updates.push(`full_name = $${paramIndex++}`);
      values.push(dto.full_name);
    }
    if (dto.email !== undefined) {
      // Check if email is taken by another user
      const existing = await connection.query(
        `SELECT id FROM users WHERE email = $1 AND id != $2`,
        [dto.email, userId],
      );
      if (existing && existing.length > 0) {
        throw new BadRequestException('Email already exists');
      }
      updates.push(`email = $${paramIndex++}`);
      values.push(dto.email);
    }
    if (dto.phone !== undefined) {
      updates.push(`phone = $${paramIndex++}`);
      values.push(dto.phone);
    }
    if (dto.role_id !== undefined) {
      updates.push(`role_id = $${paramIndex++}`);
      values.push(dto.role_id);
    }
    if (dto.department !== undefined) {
      updates.push(`department = $${paramIndex++}`);
      values.push(dto.department);
    }
    if (dto.position !== undefined) {
      updates.push(`position = $${paramIndex++}`);
      values.push(dto.position);
    }
    if (dto.company_id !== undefined) {
      updates.push(`company_id = $${paramIndex++}`);
      values.push(dto.company_id || null);
    }
    if (dto.branch_id !== undefined) {
      updates.push(`branch_id = $${paramIndex++}`);
      values.push(dto.branch_id || null);
    }
    if (dto.is_active !== undefined) {
      updates.push(`is_active = $${paramIndex++}`);
      values.push(dto.is_active);
    }
    if (dto.password !== undefined && dto.password.trim().length > 0) {
      const saltRounds = Number(
        this.configService.get<number>('BCRYPT_SALT_ROUNDS', 12),
      );
      const passwordHash = await bcrypt.hash(dto.password, saltRounds);
      updates.push(`password_hash = $${paramIndex++}`);
      values.push(passwordHash);

      updates.push(`is_password_set = $${paramIndex++}`);
      values.push(true);
    }
    // Address fields
    if (dto.birth_date !== undefined) {
      updates.push(`birth_date = $${paramIndex++}`);
      values.push(dto.birth_date);
    }
    if (dto.address !== undefined) {
      updates.push(`address = $${paramIndex++}`);
      values.push(dto.address);
    }
    if (dto.city !== undefined) {
      updates.push(`city = $${paramIndex++}`);
      values.push(dto.city);
    }
    if (dto.state !== undefined) {
      updates.push(`state = $${paramIndex++}`);
      values.push(dto.state);
    }
    if (dto.country !== undefined) {
      updates.push(`country = $${paramIndex++}`);
      values.push(dto.country);
    }
    if (dto.postal_code !== undefined) {
      updates.push(`postal_code = $${paramIndex++}`);
      values.push(dto.postal_code);
    }
    // Personal info
    if (dto.gender !== undefined) {
      updates.push(`gender = $${paramIndex++}`);
      values.push(dto.gender);
    }
    if (dto.marital_status !== undefined) {
      updates.push(`marital_status = $${paramIndex++}`);
      values.push(dto.marital_status);
    }
    if (dto.nationality !== undefined) {
      updates.push(`nationality = $${paramIndex++}`);
      values.push(dto.nationality);
    }
    if (dto.national_id !== undefined) {
      updates.push(`national_id = $${paramIndex++}`);
      values.push(dto.national_id);
    }
    // Emergency contact
    if (dto.emergency_contact_name !== undefined) {
      updates.push(`emergency_contact_name = $${paramIndex++}`);
      values.push(dto.emergency_contact_name);
    }
    if (dto.emergency_contact_phone !== undefined) {
      updates.push(`emergency_contact_phone = $${paramIndex++}`);
      values.push(dto.emergency_contact_phone);
    }
    if (dto.emergency_contact_relationship !== undefined) {
      updates.push(`emergency_contact_relationship = $${paramIndex++}`);
      values.push(dto.emergency_contact_relationship);
    }
    // Employment info
    if (dto.hire_date !== undefined) {
      updates.push(`hire_date = $${paramIndex++}`);
      values.push(dto.hire_date);
    }
    if (dto.employment_type !== undefined) {
      updates.push(`employment_type = $${paramIndex++}`);
      values.push(dto.employment_type);
    }
    if (dto.basic_salary !== undefined) {
      updates.push(`basic_salary = $${paramIndex++}`);
      values.push(dto.basic_salary);
    }
    if (dto.tin !== undefined) {
      updates.push(`tin = $${paramIndex++}`);
      values.push(dto.tin);
    }
    if (dto.account_number !== undefined) {
      updates.push(`account_number = $${paramIndex++}`);
      values.push(dto.account_number);
    }
    if (dto.employee_category_id !== undefined) {
      updates.push(`employee_category_id = $${paramIndex++}`);
      values.push(dto.employee_category_id);
    }
    if (dto.desert_allowance_percent !== undefined) {
      updates.push(`desert_allowance_percent = $${paramIndex++}`);
      values.push(dto.desert_allowance_percent);
    }
    if (dto.hardship_allowance_percent !== undefined) {
      updates.push(`hardship_allowance_percent = $${paramIndex++}`);
      values.push(dto.hardship_allowance_percent);
    }
    if (dto.transport_allowance_percent !== undefined) {
      updates.push(`transport_allowance_percent = $${paramIndex++}`);
      values.push(dto.transport_allowance_percent);
    }

    if (dto.is_employee !== undefined) {
      if (dto.is_employee && !(await this.databaseService.tenantHasHrms(databaseName, connection))) {
        throw new BadRequestException('Employees need the HRMS module');
      }
      updates.push(`is_employee = $${paramIndex++}`);
      values.push(dto.is_employee);
    }
    let setupLinkToken: string | null = null;
    if (dto.login_enabled !== undefined) {
      const email = dto.email !== undefined ? dto.email : currentUser.email;
      if (dto.login_enabled && !email) {
        throw new BadRequestException('An email is needed to log in');
      }
      updates.push(`login_enabled = $${paramIndex++}`);
      values.push(dto.login_enabled);
      // Given a login now and no password yet: send the set-up link.
      if (dto.login_enabled && currentUser.login_enabled === false && !currentUser.is_password_set
          && !(dto.password && dto.password.trim().length > 0)) {
        setupLinkToken = uuidv4();
        const expires = new Date();
        expires.setDate(expires.getDate() + 7);
        updates.push(`setup_token = $${paramIndex++}`);
        values.push(setupLinkToken);
        updates.push(`setup_token_expires_at = $${paramIndex++}`);
        values.push(expires);
      }
    }
    if ((dto.email !== undefined || dto.login_enabled !== undefined || dto.is_employee !== undefined)) {
      const willLogIn = dto.login_enabled ?? currentUser.login_enabled !== false;
      const willHaveEmail = dto.email !== undefined ? Boolean(dto.email) : Boolean(currentUser.email);
      const willBeEmployee = dto.is_employee ?? Boolean(currentUser.is_employee);
      if (willLogIn && !willHaveEmail) {
        throw new BadRequestException('An email is needed to log in. Untick "Can log in" for a person without a login.');
      }
      if (!willLogIn && !willBeEmployee) {
        throw new BadRequestException('A person without a login must be an employee');
      }
    }

    if (dto.biometric_pin !== undefined) {
      const pin = await this.checkBiometricId(connection, dto.biometric_pin, userId);
      updates.push(`biometric_pin = $${paramIndex++}`);
      values.push(pin);
    }

    if (updates.length === 0) {
      return this.findUserById(tenantSlug, userId);
    }

    updates.push(`updated_at = NOW()`);
    values.push(userId);

    const result = await connection.query(
      `UPDATE users SET ${updates.join(', ')} WHERE id = $${paramIndex}
       RETURNING id, email, full_name, phone, role_id, department, position, avatar_url, is_active,
                 birth_date, address, city, state, country, postal_code,
                 gender, marital_status, nationality, national_id,
                 emergency_contact_name, emergency_contact_phone, emergency_contact_relationship,
                 hire_date, employment_type, basic_salary, employee_category_id,
                 tin, account_number, company_id, branch_id,
                 desert_allowance_percent, hardship_allowance_percent, transport_allowance_percent, biometric_pin, is_employee, login_enabled, created_at, updated_at`,
      values,
    );

    // TypeORM answers UPDATE ... RETURNING with [rows, affectedCount].
    const updatedRows: any[] =
      Array.isArray(result) && result.length === 2 && Array.isArray(result[0]) && typeof result[1] === 'number'
        ? result[0]
        : result;
    if (!updatedRows || updatedRows.length === 0) {
      throw new NotFoundException('User not found');
    }

    const updatedUser = updatedRows[0];

    if (setupLinkToken && updatedUser.email) {
      await this.sendWelcomeEmail(tenantSlug, updatedUser, setupLinkToken);
    }

    // Terminals know the employee by this number: point their mappings at the new one; the
    // terminals get it on the next "Sync Users".
    if (dto.biometric_pin !== undefined && updatedUser.biometric_pin !== currentUser.biometric_pin) {
      try {
        await connection.query(
          `UPDATE device_users SET enrollment_number = $1, device_user_id = $1, sync_status = 'pending', updated_at = CURRENT_TIMESTAMP WHERE user_id = $2`,
          [updatedUser.biometric_pin, userId],
        );
      } catch (err) {
        this.logger.warn(`Biometric ID changed but device mappings were not updated: ${err.message}`);
      }
    }

    // Handle User Allowance Settings (Tiers)
    if (dto.allowance_settings && Array.isArray(dto.allowance_settings)) {
      await connection.query(
        `DELETE FROM user_allowance_settings WHERE user_id = $1`,
        [userId],
      );

      for (const setting of dto.allowance_settings) {
        if (setting.income_type_id) {
          await connection.query(
            `INSERT INTO user_allowance_settings (user_id, income_type_id, tier, custom_amount) 
             VALUES ($1, $2, $3, $4)`,
            [
              userId,
              setting.income_type_id,
              setting.tier || 'none',
              setting.custom_amount || 0,
            ],
          );
        }
      }
    }

    // Send notifications based on changes
    if (
      dto.is_active !== undefined &&
      dto.is_active !== currentUser.is_active
    ) {
      this.sendAccountNotification(
        tenantSlug,
        updatedUser,
        dto.is_active ? 'activated' : 'suspended',
      );
    }

    if (dto.role_id !== undefined && dto.role_id !== currentUser.role_id) {
      // Fetch new role name
      const roleResult = await connection.query(
        `SELECT name FROM roles WHERE id = $1`,
        [dto.role_id],
      );
      if (roleResult && roleResult.length > 0) {
        this.sendAccountNotification(
          tenantSlug,
          updatedUser,
          'role_changed',
          roleResult[0].name,
        );
      }
    }

    // Send in-app notification for profile updates
    try {
      // Determine what changed
      const changedFields: string[] = [];
      if (dto.full_name !== undefined && dto.full_name !== currentUser.full_name) changedFields.push('name');
      if (dto.email !== undefined && dto.email !== currentUser.email) changedFields.push('email');
      if (dto.phone !== undefined && dto.phone !== currentUser.phone) changedFields.push('phone');
      if (dto.department !== undefined && dto.department !== currentUser.department) changedFields.push('department');
      if (dto.position !== undefined && dto.position !== currentUser.position) changedFields.push('position');
      if (dto.role_id !== undefined && dto.role_id !== currentUser.role_id) changedFields.push('role');
      if (dto.is_active !== undefined && dto.is_active !== currentUser.is_active) changedFields.push('account status');
      if (dto.basic_salary !== undefined && dto.basic_salary !== currentUser.basic_salary) changedFields.push('salary');
      if (dto.birth_date !== undefined) changedFields.push('birth date');
      if (dto.address !== undefined) changedFields.push('address');
      if (dto.emergency_contact_name !== undefined) changedFields.push('emergency contact');
      if (dto.hire_date !== undefined) changedFields.push('hire date');
      if (dto.employment_type !== undefined) changedFields.push('employment type');
      if (dto.biometric_pin !== undefined && dto.biometric_pin !== currentUser.biometric_pin) changedFields.push('biometric ID');

      if (changedFields.length > 0) {
        // Get tenant info to query for who made the change
        const tenant = await this.tenantRepository.findOne({ where: { slug: tenantSlug } });

        const fieldsList = changedFields.length <= 3
          ? changedFields.join(', ')
          : `${changedFields.slice(0, 3).join(', ')} and ${changedFields.length - 3} more`;

        const notification = await this.notificationsService.createNotification(
          tenant?.id || tenantSlug,
          userId,
          {
            type: 'profile_update',
            referenceId: userId,
            title: 'Profile Updated',
            message: `Your profile has been updated. Changed: ${fieldsList}.`
          }
        );

        this.notificationsGateway.pushToUser(tenant?.id || tenantSlug, userId, notification);
      }
    } catch (notifError) {
      console.error('[UsersService] Failed to send profile update notification:', notifError);
    }

    return this.findUserById(tenantSlug, userId);
  }

  async deleteUser(
    tenantSlug: string,
    userId: string,
    permanent: boolean = false,
  ) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection =
      await this.databaseService.getTenantConnection(databaseName);

    let result;
    if (permanent) {
      // Permanent delete
      result = await connection.query(
        `DELETE FROM users WHERE id = $1 RETURNING id`,
        [userId],
      );
    } else {
      // Soft delete - set is_active to false
      result = await connection.query(
        `UPDATE users SET is_active = false, updated_at = NOW() WHERE id = $1 RETURNING id`,
        [userId],
      );
    }

    if (!result || result.length === 0) {
      throw new NotFoundException('User not found');
    }

    return {
      message: permanent
        ? 'User permanently deleted'
        : 'User suspended successfully',
    };
  }

  async getUserPermissions(tenantSlug: string, userId: string) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection =
      await this.databaseService.getTenantConnection(databaseName);

    const result = await connection.query(
      `SELECT r.permissions FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = $1`,
      [userId],
    );

    if (!result || result.length === 0) {
      return [];
    }

    return result[0].permissions || [];
  }

  async getUserAttachments(tenantSlug: string, userId: string) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection =
      await this.databaseService.getTenantConnection(databaseName);


    const result = await connection.query(
      `SELECT a.*, u.full_name as uploaded_by_name
       FROM user_attachments a
       LEFT JOIN users u ON a.uploaded_by = u.id
       WHERE a.user_id = $1
       ORDER BY a.created_at DESC`,
      [userId],
    );

    return result;
  }

  async uploadUserAttachment(
    tenantSlug: string,
    targetUserId: string,
    uploadedByUserId: string,
    file: any,
    category: string = 'other',
    description?: string,
  ) {
    if (!file || !file.data) {
      throw new BadRequestException('No file uploaded');
    }

    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection =
      await this.databaseService.getTenantConnection(databaseName);


    // Generate unique filename
    const ext = path.extname(file.filename || '.pdf') || '.pdf';
    const filename = `${tenantSlug}_${targetUserId}_${Date.now()}_${uuidv4()}${ext}`;
    const uploadsDir = path.join(process.cwd(), 'uploads', 'attachments');

    // Ensure uploads directory exists
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }

    const uploadPath = path.join(uploadsDir, filename);

    // Save file
    await fs.promises.writeFile(uploadPath, file.data);

    // Store relative path
    const filePath = `/uploads/attachments/${filename}`;

    const result = await connection.query(
      `INSERT INTO user_attachments (user_id, file_name, original_name, file_type, file_size, file_path, category, description, uploaded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        targetUserId,
        filename,
        file.filename,
        file.mimetype,
        file.data.length,
        filePath,
        category,
        description || null,
        uploadedByUserId,
      ],
    );

    return result[0];
  }

  async deleteUserAttachment(tenantSlug: string, attachmentId: string) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection =
      await this.databaseService.getTenantConnection(databaseName);

    // Get attachment to delete file
    const attachment = await connection.query(
      `SELECT * FROM user_attachments WHERE id = $1`,
      [attachmentId],
    );

    if (!attachment || attachment.length === 0) {
      throw new NotFoundException('Attachment not found');
    }

    // Delete physical file
    const filePath = path.join(
      process.cwd(),
      attachment[0].file_path.replace(/^\//, ''),
    );
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch (e) {
        console.error('Failed to delete attachment file:', e);
      }
    }

    // Delete from database
    await connection.query(`DELETE FROM user_attachments WHERE id = $1`, [
      attachmentId,
    ]);

    return { message: 'Attachment deleted successfully' };
  }

  async getAttachmentById(tenantSlug: string, attachmentId: string) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection =
      await this.databaseService.getTenantConnection(databaseName);

    const result = await connection.query(
      `SELECT * FROM user_attachments WHERE id = $1`,
      [attachmentId],
    );

    if (!result || result.length === 0) {
      throw new NotFoundException('Attachment not found');
    }

    return result[0];
  }

  /**
   * Calculate effective allowances for a user based on category defaults and user overrides
   */
  async getUserEffectiveAllowances(tenantSlug: string, userId: string) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection = await this.databaseService.getTenantConnection(databaseName);

    // Fetch user with override columns
    const userResult = await connection.query(
      `SELECT 
        employee_category_id, 
        desert_allowance_percent, desert_allowance_override,
        hardship_allowance_percent, hardship_allowance_override,
        transport_allowance_override, per_diem_allowance_override
      FROM users WHERE id = $1`,
      [userId]
    );

    if (!userResult || userResult.length === 0) {
      throw new NotFoundException('User not found');
    }

    const user = userResult[0];
    let category: any = null;

    // Fetch employee category if assigned
    if (user.employee_category_id) {
      const categoryResult = await connection.query(
        `SELECT * FROM employee_categories WHERE id = $1`,
        [user.employee_category_id]
      );
      if (categoryResult && categoryResult.length > 0) {
        category = categoryResult[0];
      }
    }

    // Helper function to calculate percentage for an allowance type
    const calculateAllowance = (type: string) => {
      const override = user[`${type}_allowance_override`];
      const customPercent = user[`${type}_allowance_percent`];

      // If user has custom override with specific percentage
      if (override === 'custom' && customPercent !== null && customPercent !== undefined) {
        return {
          source: 'override',
          tier: 'custom',
          percentage: customPercent,
          categoryTiers: category ? {
            min: category[`${type}_min_percent`] || 0,
            mid: category[`${type}_mid_percent`] || 0,
            max: category[`${type}_max_percent`] || 0,
            default: category[`${type}_default_tier`] || 'none',
          } : null,
        };
      }

      // If user has tier override (min/mid/max)
      if (override && override !== 'custom' && override !== 'none') {
        return {
          source: 'override',
          tier: override,
          percentage: category ? (category[`${type}_${override}_percent`] || 0) : 0,
          categoryTiers: category ? {
            min: category[`${type}_min_percent`] || 0,
            mid: category[`${type}_mid_percent`] || 0,
            max: category[`${type}_max_percent`] || 0,
            default: category[`${type}_default_tier`] || 'none',
          } : null,
        };
      }

      // Use category default
      const defaultTier = category ? category[`${type}_default_tier`] : 'none';
      const defaultPercent = (category && defaultTier !== 'none')
        ? (category[`${type}_${defaultTier}_percent`] || 0)
        : 0;

      return {
        source: 'category',
        tier: defaultTier,
        percentage: defaultPercent,
        categoryTiers: category ? {
          min: category[`${type}_min_percent`] || 0,
          mid: category[`${type}_mid_percent`] || 0,
          max: category[`${type}_max_percent`] || 0,
          default: category[`${type}_default_tier`] || 'none',
        } : null,
      };
    };

    return {
      desert: calculateAllowance('desert'),
      hardship: calculateAllowance('hardship'),
      transport: calculateAllowance('transport'),
      per_diem: calculateAllowance('per_diem'),
      hasCategory: !!category,
      categoryName: category?.name || null,
    };
  }

  /**
   * Set or update a user's allowance override
   */
  async setAllowanceOverride(
    tenantSlug: string,
    userId: string,
    dto: { type: string; tier: string; customPercent?: number }
  ) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection = await this.databaseService.getTenantConnection(databaseName);

    const { type, tier, customPercent } = dto;

    // Validate type
    const validTypes = ['desert', 'hardship', 'transport', 'per_diem'];
    if (!validTypes.includes(type)) {
      throw new Error(`Invalid allowance type: ${type}`);
    }

    // Validate tier
    const validTiers = ['none', 'min', 'mid', 'max', 'custom', 'category'];
    if (!validTiers.includes(tier)) {
      throw new Error(`Invalid tier: ${tier}`);
    }

    // Build update query
    const overrideColumn = `${type}_allowance_override`;
    const percentColumn = `${type}_allowance_percent`;

    let updateQuery = '';
    let values: unknown[] = [];

    if (tier === 'category' || tier === 'none') {
      // Reset to category default
      updateQuery = `UPDATE users SET ${overrideColumn} = NULL, ${percentColumn} = NULL WHERE id = $1`;
      values = [userId];
    } else if (tier === 'custom') {
      // Custom percentage
      if (customPercent === undefined || customPercent === null) {
        throw new Error('Custom percentage required for custom tier');
      }
      updateQuery = `UPDATE users SET ${overrideColumn} = $1, ${percentColumn} = $2 WHERE id = $3`;
      values = ['custom', customPercent, userId];
    } else {
      // Specific tier (min/mid/max)
      updateQuery = `UPDATE users SET ${overrideColumn} = $1, ${percentColumn} = NULL WHERE id = $2`;
      values = [tier, userId];
    }

    await connection.query(updateQuery, values);

    return { message: 'Allowance override updated successfully' };
  }
  /**
   * Get all allowances assigned to a specific employee category
   */
  async getCategoryAllowances(tenantSlug: string, categoryId: string) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection = await this.databaseService.getTenantConnection(databaseName);


    const result = await connection.query(`
      SELECT ca.id, ca.amount, ca.min_amount, ca.mid_amount, ca.max_amount, ca.default_tier, ca.is_active,
             it.id as income_type_id, it.name as income_type_name, 
             it.calculation_type, it.is_taxable, it.is_pensionable
      FROM category_allowances ca
      JOIN income_types it ON ca.income_type_id = it.id
      WHERE ca.employee_category_id = $1
      ORDER BY it.name ASC
    `, [categoryId]);

    return result;
  }

  /**
   * Add a new allowance to an employee category
   */
  async addCategoryAllowance(
    tenantSlug: string,
    categoryId: string,
    dto: {
      income_type_id: string;
      amount?: number;
      min_amount?: number;
      mid_amount?: number;
      max_amount?: number;
      default_tier?: string;
    }
  ) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection = await this.databaseService.getTenantConnection(databaseName);


    // Check if this allowance already exists for this category
    const existing = await connection.query(`
      SELECT id FROM category_allowances 
      WHERE employee_category_id = $1 AND income_type_id = $2
    `, [categoryId, dto.income_type_id]);

    if (existing && existing.length > 0) {
      throw new BadRequestException('This income type is already assigned to this category');
    }

    const result = await connection.query(`
      INSERT INTO category_allowances (
        employee_category_id, income_type_id, amount, 
        min_amount, mid_amount, max_amount, default_tier, is_active
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, true)
      RETURNING id, employee_category_id, income_type_id, amount, min_amount, mid_amount, max_amount, default_tier, is_active
    `, [
      categoryId,
      dto.income_type_id,
      dto.amount || 0,
      dto.min_amount || 0,
      dto.mid_amount || 0,
      dto.max_amount || 0,
      dto.default_tier || 'none'
    ]);

    return result[0];
  }

  /**
   * Delete a category allowance
   */
  async deleteCategoryAllowance(
    tenantSlug: string,
    allowanceId: string
  ) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection = await this.databaseService.getTenantConnection(databaseName);

    const result = await connection.query(`
      DELETE FROM category_allowances WHERE id = $1 RETURNING id
    `, [allowanceId]);

    if (!result || result.length === 0) {
      throw new NotFoundException('Category allowance not found');
    }

    return { message: 'Category allowance deleted successfully' };
  }

  /**
   * Get dashboard statistics
   */
  async getDashboardStats(tenantSlug: string, companyId?: string, branchId?: string) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection = await this.databaseService.getTenantConnection(databaseName);

    const compIds = (companyId || '').split(',').map(s => s.trim()).filter(Boolean);
    const brIds = (branchId || '').split(',').map(s => s.trim()).filter(Boolean);

    const buildScope = (alias: string) => {
      const conds: string[] = [];
      const p: any[] = [];
      let idx = 1;
      if (compIds.length === 1) {
        conds.push(`${alias}.company_id = $${idx++}`);
        p.push(compIds[0]);
      } else if (compIds.length > 1) {
        conds.push(`${alias}.company_id IN (${compIds.map(() => `$${idx++}`).join(', ')})`);
        p.push(...compIds);
      }
      if (brIds.length === 1) {
        conds.push(`${alias}.branch_id = $${idx++}`);
        p.push(brIds[0]);
      } else if (brIds.length > 1) {
        conds.push(`${alias}.branch_id IN (${brIds.map(() => `$${idx++}`).join(', ')})`);
        p.push(...brIds);
      }
      return { clause: conds.length > 0 ? `AND ${conds.join(' AND ')}` : '', p };
    };

    // Active Users
    const uScope = buildScope('users');
    const usersResult = await connection.query(
      `SELECT COUNT(*) as count FROM users WHERE is_active = true ${uScope.clause}`,
      uScope.p
    );
    const activeUsers = parseInt(usersResult[0].count);

    // New Hires This Month
    const hireResult = await connection.query(
      `SELECT COUNT(*) as count FROM users 
       WHERE EXTRACT(MONTH FROM hire_date) = EXTRACT(MONTH FROM CURRENT_DATE)
       AND EXTRACT(YEAR FROM hire_date) = EXTRACT(YEAR FROM CURRENT_DATE) ${uScope.clause}`,
      uScope.p
    );
    const newHires = parseInt(hireResult[0].count);

    // Attendance Today
    let attendanceToday = 0;
    try {
      const attScope = buildScope('attendance_records');
      const attResult = await connection.query(
        `SELECT COUNT(DISTINCT user_id) as count FROM attendance_records WHERE date = CURRENT_DATE ${attScope.clause}`,
        attScope.p
      );
      attendanceToday = parseInt(attResult[0].count);
    } catch (e) {
      // Table might not exist yet
    }

    // Leaves Pending
    let leavesPending = 0;
    try {
      const leaveScope = buildScope('leave_requests');
      const leaveResult = await connection.query(
        `SELECT COUNT(*) as count FROM leave_requests WHERE status = 'pending' ${leaveScope.clause}`,
        leaveScope.p
      );
      leavesPending = parseInt(leaveResult[0].count);
    } catch (e) {
      // Table might not exist yet
    }

    return {
      activeUsers,
      attendanceToday,
      leavesPending,
      newHires
    };
  }

  /**
   * Get comprehensive home dashboard data
   */
  async getHomeDashboardData(tenantSlug: string, companyId?: string, branchId?: string) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection = await this.databaseService.getTenantConnection(databaseName);

    const compIds = (companyId || '').split(',').map(s => s.trim()).filter(Boolean);
    const brIds = (branchId || '').split(',').map(s => s.trim()).filter(Boolean);

    const buildScope = (alias: string) => {
      const conds: string[] = [];
      const p: any[] = [];
      let idx = 1;
      if (compIds.length === 1) {
        conds.push(`${alias}.company_id = $${idx++}`);
        p.push(compIds[0]);
      } else if (compIds.length > 1) {
        conds.push(`${alias}.company_id IN (${compIds.map(() => `$${idx++}`).join(', ')})`);
        p.push(...compIds);
      }
      if (brIds.length === 1) {
        conds.push(`${alias}.branch_id = $${idx++}`);
        p.push(brIds[0]);
      } else if (brIds.length > 1) {
        conds.push(`${alias}.branch_id IN (${brIds.map(() => `$${idx++}`).join(', ')})`);
        p.push(...brIds);
      }
      return { clause: conds.length > 0 ? `AND ${conds.join(' AND ')}` : '', p };
    };

    // HR Metrics
    const uScope = buildScope('users');
    const totalEmployees = await connection.query(
      `SELECT COUNT(*) as count FROM users WHERE is_active = true ${uScope.clause}`,
      uScope.p
    );
    const activeEmployees = parseInt(totalEmployees[0].count);

    const newHires = await connection.query(
      `SELECT COUNT(*) as count FROM users 
       WHERE DATE(created_at) >= DATE_TRUNC('month', CURRENT_DATE) ${uScope.clause}`,
      uScope.p
    );

    let pendingLeaves = 0;
    try {
      const lScope = buildScope('leave_requests');
      const leaves = await connection.query(
        `SELECT COUNT(*) as count FROM leave_requests WHERE status = 'pending' ${lScope.clause}`,
        lScope.p
      );
      pendingLeaves = parseInt(leaves[0].count);
    } catch (e) { }

    // Today's Attendance
    let attendanceToday = { present: 0, absent: 0, late: 0 };
    try {
      const attScope = buildScope('attendance_records');
      const present = await connection.query(
        `SELECT COUNT(DISTINCT user_id) as count FROM attendance_records WHERE date = CURRENT_DATE ${attScope.clause}`,
        attScope.p
      );
      attendanceToday.present = parseInt(present[0].count);
      attendanceToday.absent = Math.max(0, activeEmployees - attendanceToday.present);

      // Count late arrivals
      const late = await connection.query(
        `SELECT COUNT(*) as count FROM attendance_records 
         WHERE date = CURRENT_DATE AND is_late = true ${attScope.clause}`,
        attScope.p
      );
      attendanceToday.late = parseInt(late[0]?.count || 0);
    } catch (e) { }

    const attendanceRate = activeEmployees > 0
      ? ((attendanceToday.present / activeEmployees) * 100).toFixed(1)
      : 0;

    // PMS Metrics (if tables exist)
    let pmsMetrics = {
      totalTasks: 0,
      completedTasks: 0,
      inProgressTasks: 0,
      overdueTasks: 0,
      completionRate: 0
    };

    try {
      const tScope = buildScope('tasks');
      const tasks = await connection.query(`
        SELECT 
          COUNT(*) as total,
          COUNT(CASE WHEN status = 'completed' THEN 1 END) as completed,
          COUNT(CASE WHEN status = 'in_progress' THEN 1 END) as in_progress,
          COUNT(CASE WHEN status != 'completed' AND due_date < CURRENT_DATE THEN 1 END) as overdue
        FROM tasks
        ${tScope.clause ? `WHERE 1=1 ${tScope.clause}` : ''}
      `, tScope.p);

      if (tasks && tasks.length > 0) {
        pmsMetrics.totalTasks = parseInt(tasks[0].total);
        pmsMetrics.completedTasks = parseInt(tasks[0].completed);
        pmsMetrics.inProgressTasks = parseInt(tasks[0].in_progress);
        pmsMetrics.overdueTasks = parseInt(tasks[0].overdue);
        pmsMetrics.completionRate = pmsMetrics.totalTasks > 0
          ? parseFloat(((pmsMetrics.completedTasks / pmsMetrics.totalTasks) * 100).toFixed(1))
          : 0;
      }
    } catch (e) { }

    // Payroll Metrics
    let payrollMetrics = {
      monthlyPayroll: 0,
      processed: 0,
      pending: 0
    };

    try {
      const payScope = buildScope('payroll_items');
      const payroll = await connection.query(`
        SELECT 
          SUM(net_salary) as total,
          COUNT(*) as processed
        FROM payroll_items
        WHERE month = EXTRACT(MONTH FROM CURRENT_DATE)
        AND year = EXTRACT(YEAR FROM CURRENT_DATE)
        AND status = 'completed'
        ${payScope.clause}
      `, payScope.p);

      if (payroll && payroll.length > 0) {
        payrollMetrics.monthlyPayroll = parseFloat(payroll[0].total || 0);
        payrollMetrics.processed = parseInt(payroll[0].processed || 0);
      }
    } catch (e) { }

    return {
      hrMetrics: {
        totalEmployees: activeEmployees,
        activeEmployees,
        newHires: parseInt(newHires[0]?.count || 0),
        pendingLeaves,
        attendance: {
          today: attendanceToday,
          rate: attendanceRate
        }
      },
      pmsMetrics,
      payrollMetrics
    };
  }

  /**
   * Builds the hierarchical organizational chart tree for the tenant.
   * Supports optional department filtering.
   */
  async getOrgChartTree(tenantSlug: string, department?: string) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection = await this.databaseService.getTenantConnection(databaseName);

    let query = `
      SELECT 
        u.id, 
        u.full_name, 
        u.email, 
        u.phone, 
        u.role, 
        u.department, 
        u.position, 
        u.avatar_url, 
        u.manager_id, 
        u.is_active,
        m.full_name as manager_name
      FROM users u
      LEFT JOIN users m ON u.manager_id = m.id
      WHERE u.is_active = true
    `;
    const params: unknown[] = [];
    if (department && department.trim() !== '') {
      query += ` AND LOWER(u.department) = LOWER($1)`;
      params.push(department.trim());
    }
    query += ` ORDER BY u.full_name ASC`;

    const rawUsers = await connection.query(query, params);

    // Map of id -> user with children array and direct report counts
    const userMap = new Map<string, any>();
    rawUsers.forEach((u: any) => {
      userMap.set(u.id, {
        ...u,
        direct_reports_count: 0,
        team_count: 0,
        children: [],
      });
    });

    const rootNodes: any[] = [];

    // Helper to check if potentialChild is an ancestor of potentialParent
    const isAncestor = (ancestorId: string, startId: string): boolean => {
      let curr = startId;
      const seen = new Set<string>();
      while (curr && userMap.has(curr)) {
        if (curr === ancestorId) return true;
        if (seen.has(curr)) break;
        seen.add(curr);
        const node = userMap.get(curr);
        curr = node?.manager_id;
      }
      return false;
    };

    // Link children to their managers while strictly preventing cycles
    userMap.forEach((user) => {
      const isValidManager =
        user.manager_id &&
        user.manager_id !== user.id &&
        userMap.has(user.manager_id) &&
        !isAncestor(user.id, user.manager_id);

      if (isValidManager) {
        const manager = userMap.get(user.manager_id);
        manager.children.push(user);
        manager.direct_reports_count += 1;
      } else {
        rootNodes.push(user);
      }
    });

    // Handle any orphan / disconnected cycles: ensure every user is reachable from rootNodes
    const reachable = new Set<string>();
    const markReachable = (node: any) => {
      if (!node || reachable.has(node.id)) return;
      reachable.add(node.id);
      for (const child of node.children) {
        markReachable(child);
      }
    };
    rootNodes.forEach(markReachable);

    // Any user not reachable from rootNodes was in a disconnected cycle; promote them to root
    userMap.forEach((user) => {
      if (!reachable.has(user.id)) {
        user.manager_id = null;
        rootNodes.push(user);
        markReachable(user);
      }
    });

    // Helper to compute recursive team_count safely with visited set
    const computeTeamCount = (node: any, visited = new Set<string>()): number => {
      if (visited.has(node.id)) return 0;
      visited.add(node.id);
      let count = 0;
      for (const child of node.children) {
        if (!visited.has(child.id)) {
          count += 1 + computeTeamCount(child, visited);
        }
      }
      node.team_count = count;
      return count;
    };

    rootNodes.forEach((root) => computeTeamCount(root));

    // Get list of unique departments for filtering
    const departmentsRes = await connection.query(`
      SELECT DISTINCT department FROM users 
      WHERE department IS NOT NULL AND department != '' AND is_active = true
      ORDER BY department ASC
    `);
    const departments = departmentsRes.map((d: any) => d.department);

    return {
      totalEmployees: rawUsers.length,
      rootCount: rootNodes.length,
      departments,
      rootNodes,
    };
  }

  /**
   * Retrieves the reporting chain (supervisors up to root leader),
   * immediate direct reports, and peer colleagues.
   */
  async getReportingChain(userId: string, tenantSlug: string) {
    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection = await this.databaseService.getTenantConnection(databaseName);

    const targetUserRes = await connection.query(`
      SELECT u.id, u.full_name, u.email, u.phone, u.position, u.department, u.avatar_url, u.manager_id
      FROM users u
      WHERE u.id = $1
    `, [userId]);

    if (!targetUserRes || targetUserRes.length === 0) {
      throw new NotFoundException(`User with ID ${userId} not found`);
    }

    const targetUser = targetUserRes[0];

    // 1. Ancestors chain (upwards to root leader)
    const ancestors: any[] = [];
    let currentManagerId = targetUser.manager_id;
    const visited = new Set<string>([targetUser.id]);

    while (currentManagerId) {
      if (visited.has(currentManagerId)) {
        // safeguard against corrupt circular refs
        break;
      }
      visited.add(currentManagerId);

      const managerRes = await connection.query(`
        SELECT id, full_name, email, phone, position, department, avatar_url, manager_id
        FROM users WHERE id = $1
      `, [currentManagerId]);

      if (!managerRes || managerRes.length === 0) break;
      ancestors.unshift(managerRes[0]); // top leader first
      currentManagerId = managerRes[0].manager_id;
    }

    // 2. Direct reports
    const directReports = await connection.query(`
      SELECT id, full_name, email, phone, position, department, avatar_url
      FROM users WHERE manager_id = $1 AND is_active = true
      ORDER BY full_name ASC
    `, [userId]);

    // 3. Peers (employees with same manager)
    let peers: any[] = [];
    if (targetUser.manager_id) {
      peers = await connection.query(`
        SELECT id, full_name, email, phone, position, department, avatar_url
        FROM users WHERE manager_id = $1 AND id != $2 AND is_active = true
        ORDER BY full_name ASC
      `, [targetUser.manager_id, userId]);
    }

    return {
      user: targetUser,
      ancestors,
      directReports,
      peers,
    };
  }

  /**
   * Updates an employee's reporting manager.
   * Includes strict cycle-detection to prevent self-assignment and circular loops.
   */
  async updateManager(employeeId: string, newManagerId: string | null | undefined, tenantSlug: string) {
    if (newManagerId === employeeId) {
      throw new BadRequestException('An employee cannot report to themselves.');
    }

    const databaseName = await this.getTenantDatabaseName(tenantSlug);
    const connection = await this.databaseService.getTenantConnection(databaseName);

    // Verify employee exists
    const employeeRes = await connection.query(`SELECT id, full_name FROM users WHERE id = $1`, [employeeId]);
    if (!employeeRes || employeeRes.length === 0) {
      throw new NotFoundException(`Employee ${employeeId} not found`);
    }

    if (newManagerId) {
      // Verify manager exists
      const managerRes = await connection.query(`SELECT id, full_name FROM users WHERE id = $1`, [newManagerId]);
      if (!managerRes || managerRes.length === 0) {
        throw new NotFoundException(`Manager with ID ${newManagerId} not found`);
      }

      // Check for cycles: traverse newManager's chain upwards. If employeeId is in newManager's management chain, that would create a cycle!
      let curr = newManagerId;
      const visited = new Set<string>();
      while (curr) {
        if (curr === employeeId) {
          throw new BadRequestException(
            'Circular reporting hierarchy detected. An employee cannot report to their own direct or indirect subordinate.'
          );
        }
        if (visited.has(curr)) break;
        visited.add(curr);

        const mRes = await connection.query(`SELECT manager_id FROM users WHERE id = $1`, [curr]);
        if (!mRes || mRes.length === 0) break;
        curr = mRes[0].manager_id;
      }
    }

    await connection.query(
      `UPDATE users SET manager_id = $1, updated_at = NOW() WHERE id = $2`,
      [newManagerId || null, employeeId]
    );

    return {
      success: true,
      message: newManagerId ? 'Reporting manager updated successfully' : 'Manager unassigned successfully',
      employeeId,
      managerId: newManagerId || null,
    };
  }
}
