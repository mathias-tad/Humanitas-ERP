import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { UsersService } from './users.service';
import { DatabaseService } from '../database/database.service';
import { Tenant } from '../auth/entities/tenant.entity';
import { SettingsService } from '../settings/settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { HrmsOnboardingService } from '../hrms-onboarding/hrms-onboarding.service';
import { normalizeBiometricId } from './biometric-id';

describe('Employee Biometric ID', () => {
  it('accepts 1 to 9 digits and drops leading zeros', () => {
    expect(normalizeBiometricId('7')).toBe('7');
    expect(normalizeBiometricId(' 007 ')).toBe('7');
    expect(normalizeBiometricId(123456789)).toBe('123456789');
    for (const bad of ['', '0', '000', 'A7', '12-3', '1234567890', null, undefined]) {
      expect(() => normalizeBiometricId(bad)).toThrow(BadRequestException);
    }
  });

  describe('UsersService', () => {
    let service: UsersService;
    let conn: { query: jest.Mock };
    const current = { id: 'u1', full_name: 'Sara', email: 's@x', is_active: true, role_id: null, biometric_pin: '4' };

    let db: { getTenantConnection: jest.Mock; tenantHasHrms: jest.Mock };

    beforeEach(async () => {
      conn = { query: jest.fn() };
      db = { getTenantConnection: jest.fn().mockResolvedValue(conn), tenantHasHrms: jest.fn().mockResolvedValue(true) };
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          UsersService,
          { provide: getRepositoryToken(Tenant), useValue: { findOne: jest.fn().mockResolvedValue({ slug: 't', database_name: 'db_t' }) } },
          { provide: DatabaseService, useValue: db },
          { provide: ConfigService, useValue: { get: jest.fn() } },
          { provide: SettingsService, useValue: {} },
          { provide: NotificationsService, useValue: { createNotification: jest.fn().mockResolvedValue({}) } },
          { provide: NotificationsGateway, useValue: { pushToUser: jest.fn() } },
          { provide: HrmsOnboardingService, useValue: {} },
        ],
      }).compile();
      service = module.get(UsersService);
      jest.spyOn(service, 'findUserById')
        .mockResolvedValueOnce({ ...current } as any)
        .mockResolvedValueOnce({ ...current, biometric_pin: '12' } as any);
    });

    it('refuses a Biometric ID another employee already has, naming who has it', async () => {
      conn.query.mockImplementation(async (sql: string) => (sql.includes('WHERE biometric_pin = $1') ? [{ full_name: 'Abebe' }] : []));
      await expect(service.updateUser('t', 'u1', { biometric_pin: '12' } as any)).rejects.toThrow('Biometric ID 12 is already used by Abebe');
      expect(conn.query.mock.calls.some(([q]: [string]) => q.startsWith('UPDATE users SET'))).toBe(false);
    });

    it('saves a new Biometric ID, reads the UPDATE answer as rows, and points the terminals at the new number', async () => {
      conn.query.mockImplementation(async (sql: string) => {
        if (sql.includes('WHERE biometric_pin = $1')) return [];
        // TypeORM answers UPDATE ... RETURNING with [rows, affectedCount].
        if (sql.startsWith('UPDATE users SET')) return [[{ ...current, biometric_pin: '12' }], 1];
        return [];
      });

      const saved = await service.updateUser('t', 'u1', { biometric_pin: '012' } as any);

      expect(saved).toEqual(expect.objectContaining({ id: 'u1', biometric_pin: '12' }));
      const update = conn.query.mock.calls.find(([q]: [string]) => q.startsWith('UPDATE users SET'));
      expect(update[0]).toContain('biometric_pin = $1');
      expect(update[1][0]).toBe('12');
      const remap = conn.query.mock.calls.find(([q]: [string]) => q.includes('UPDATE device_users'));
      expect(remap[1]).toEqual(['12', 'u1']);
    });

    it('refuses a Biometric ID that is not 1 to 9 digits', async () => {
      conn.query.mockResolvedValue([]);
      await expect(service.updateUser('t', 'u1', { biometric_pin: 'EMP-1' } as any)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('adds an employee without a login: no email, no password, no set-up email', async () => {
      conn.query.mockImplementation(async (sql: string) => (sql.includes('INSERT INTO users') ? [{ id: 'u9', full_name: 'Worker' }] : []));
      const welcome = jest.spyOn(service, 'sendWelcomeEmail').mockResolvedValue(undefined as any);

      await service.createUser('t', { full_name: 'Worker', is_employee: true, login_enabled: false } as any);

      const insert = conn.query.mock.calls.find(([q]: [string]) => q.includes('INSERT INTO users'));
      expect(insert[0]).toContain('is_employee, login_enabled');
      const params = insert[1] as unknown[];
      expect(params[0]).toBeNull(); // email
      expect(params[1]).toBeNull(); // password hash
      expect(params[7]).toBeNull(); // set-up token
      expect(params.slice(-2)).toEqual([true, false]);
      expect(welcome).not.toHaveBeenCalled();
    });

    it('makes people employees only with HRMS, and keeps a login for anyone who is not an employee', async () => {
      conn.query.mockResolvedValue([]);
      db.tenantHasHrms.mockResolvedValue(false);
      await expect(service.createUser('t', { full_name: 'A', email: 'a@x.et', is_employee: true } as any)).rejects.toThrow('Employees need the HRMS module');
      await expect(service.createUser('t', { full_name: 'B', login_enabled: false } as any)).rejects.toThrow('A person without a login must be an employee');
      db.tenantHasHrms.mockResolvedValue(true);
      await expect(service.createUser('t', { full_name: 'C' } as any)).rejects.toThrow('An email is needed to log in');
    });
  });
});
