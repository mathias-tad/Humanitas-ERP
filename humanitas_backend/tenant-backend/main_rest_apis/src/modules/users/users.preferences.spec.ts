import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { UsersService } from './users.service';
import { DatabaseService } from '../database/database.service';
import { Tenant } from '../auth/entities/tenant.entity';
import { SettingsService } from '../settings/settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { HrmsOnboardingService } from '../hrms-onboarding/hrms-onboarding.service';
import { UsersController } from './users.controller';
import { CALENDARS } from './dto/preferences.dto';

describe('UsersService - calendar preference', () => {
  let service: UsersService;
  let conn: { query: jest.Mock };

  beforeEach(async () => {
    conn = { query: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getRepositoryToken(Tenant), useValue: { findOne: jest.fn().mockResolvedValue({ slug: 't', database_name: 'db_t' }) } },
        { provide: DatabaseService, useValue: { getTenantConnection: jest.fn().mockResolvedValue(conn) } },
        { provide: ConfigService, useValue: { get: jest.fn() } },
        { provide: SettingsService, useValue: {} },
        { provide: NotificationsService, useValue: {} },
        { provide: NotificationsGateway, useValue: {} },
        { provide: HrmsOnboardingService, useValue: {} },
      ],
    }).compile();
    service = module.get(UsersService);
  });

  it('reads the calendar, falling back to Gregorian for anything unknown', async () => {
    conn.query.mockResolvedValueOnce([{ calendar_preference: 'ethiopian' }]);
    await expect(service.getPreferences('u1', 't')).resolves.toEqual({ calendar: 'ethiopian' });
    conn.query.mockResolvedValueOnce([{ calendar_preference: 'julian' }]);
    await expect(service.getPreferences('u1', 't')).resolves.toEqual({ calendar: 'gregorian' });
    conn.query.mockResolvedValueOnce([]);
    await expect(service.getPreferences('u1', 't')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('saves only a known calendar, for the signed-in user only', async () => {
    conn.query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ calendar_preference: 'ethiopian' }]);
    await expect(service.updatePreferences('u1', 't', { calendar: 'ethiopian' })).resolves.toEqual({ calendar: 'ethiopian' });
    expect(conn.query).toHaveBeenCalledWith(expect.stringMatching(/UPDATE users SET calendar_preference = \$1/), ['ethiopian', 'u1']);
    await expect(service.updatePreferences('u1', 't', { calendar: 'julian' as never })).rejects.toBeInstanceOf(BadRequestException);
    expect(CALENDARS).toEqual(['gregorian', 'ethiopian']);
  });

  it('declares the preferences routes before /users/:id so "me" is never read as an id', () => {
    const names = Object.getOwnPropertyNames(UsersController.prototype);
    expect(names.indexOf('getPreferences')).toBeGreaterThan(-1);
    expect(names.indexOf('getPreferences')).toBeLessThan(names.indexOf('findOne') === -1 ? Number.MAX_SAFE_INTEGER : names.indexOf('findOne'));
  });
});
