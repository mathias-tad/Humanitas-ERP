import { BiometricDevicesService, returnedRows } from './biometric-devices.service';
import { DatabaseService } from '../database/database.service';
import { BiometricDevicesGateway } from './biometric-devices.gateway';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { NotFoundException } from '@nestjs/common';

describe('BiometricDevicesService', () => {
  let service: BiometricDevicesService;
  let databaseService: jest.Mocked<DatabaseService>;
  let gateway: jest.Mocked<BiometricDevicesGateway>;
  let configService: jest.Mocked<ConfigService>;
  let masterDataSource: { query: jest.Mock };
  let mockConnection: { query: jest.Mock };

  const tenantId = '00000000-0000-0000-0000-000000000001';
  const deviceId = '11111111-1111-1111-1111-111111111111';

  beforeEach(() => {
    mockConnection = {
      query: jest.fn().mockImplementation((sql: string) => {
        if (typeof sql === 'string' && sql.includes('device_protocols')) {
          return [{ count: '2' }];
        }
        return [];
      }),
    };

    databaseService = {
      getTenantConnection: jest.fn().mockResolvedValue(mockConnection),
      getTenantConnectionById: jest.fn().mockResolvedValue(mockConnection),
    } as unknown as jest.Mocked<DatabaseService>;

    gateway = {
      emitDeviceRegistered: jest.fn(),
      emitDeviceStatusChanged: jest.fn(),
      emitDeviceAuthorized: jest.fn(),
      emitDeviceRevoked: jest.fn(),
      emitDeviceDeleted: jest.fn(),
      emitDeviceSync: jest.fn(),
      emitSyncQueueChanged: jest.fn(),
      emitBiometricEnrolled: jest.fn(),
    } as unknown as jest.Mocked<BiometricDevicesGateway>;

    configService = {
      get: jest.fn().mockImplementation((key: string) => {
        if (key === 'TENANT_API_DOMAIN') return 'api.humanitas-erp.ziontech.tech';
        return null;
      }),
    } as unknown as jest.Mocked<ConfigService>;

    masterDataSource = {
      query: jest.fn().mockResolvedValue([]),
    };

    // Constructor parameter order: databaseService, configService, masterDataSource, devicesGateway
    service = new BiometricDevicesService(
      databaseService,
      configService,
      masterDataSource as unknown as DataSource,
      gateway,
    );
  });

  describe('getServerInfo', () => {
    it('should return server URL formatted with tenant subdomain', async () => {
      masterDataSource.query.mockResolvedValueOnce([{ slug: 'acme-corp' }]);

      const result = await service.getServerInfo(tenantId);

      expect(result.server_url).toBe('acme-corp.api.humanitas-erp.ziontech.tech');
      expect(result.tenant_slug).toBe('acme-corp');
      expect(result.protocol).toBe('ADMS');
    });

    it('should fallback to default tenant slug if not found', async () => {
      masterDataSource.query.mockResolvedValueOnce([]);

      const result = await service.getServerInfo(tenantId);

      expect(result.server_url).toBe('tenant.api.humanitas-erp.ziontech.tech');
      expect(result.tenant_slug).toBe('tenant');
    });
  });

  describe('device status shown', () => {
    it('lists a pushing terminal that stopped checking in as Offline, and a live one as Online', async () => {
      const old = new Date(Date.now() - 3 * 24 * 3600_000).toISOString();
      const fresh = new Date(Date.now() - 20_000).toISOString();
      mockConnection.query.mockResolvedValue([
        { id: 'd1', status: 'Online', protocol: 'adms', is_authorized: true, last_heartbeat_at: old },
        { id: 'd2', status: 'Online', protocol: 'adms', is_authorized: true, last_heartbeat_at: fresh },
      ]);
      const list = await service.getAllDevices(tenantId);
      expect(list.map((d: any) => [d.id, d.status])).toEqual([['d1', 'Offline'], ['d2', 'Online']]);
    });

    it('completes the read of the enrollments when the terminal reports how many it sent', async () => {
      const calls: any[][] = [];
      mockConnection.query.mockImplementation(async (sql: string, params?: unknown[]) => {
        calls.push([sql, params]);
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes('UPDATE device_commands') && sql.includes('RETURNING')) {
          return [{ id: 'c1', device_id: 'd1', user_id: null, command_type: 'READ_ENROLLMENTS', reported_pins: null }];
        }
        return [];
      });
      await service.markCommandResult(tenantId, 'SN1', 'ID=4242&Return=3&CMD=DATA');
      const [sql] = calls.find(([q]) => q.includes('RETURNING'))!;
      expect(sql).toContain("command_type IN ('CHECK_USERS', 'READ_ENROLLMENTS', 'READ_INFO') AND $2::int >= 0 THEN 'completed'");
      expect(calls.some(([q]) => q.includes('INSERT INTO device_commands'))).toBe(false);
    });
  });

  describe('commands the terminal took but never answered', () => {
    it('sends them again after the wait, and fails them after three tries (the employee shows why)', async () => {
      const calls: any[][] = [];
      mockConnection.query.mockImplementation(async (sql: string, params?: unknown[]) => {
        calls.push([sql, params]);
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes("SET status = 'pending'") && sql.includes("status = 'sent'")) return [{ id: 'c1' }, { id: 'c2' }];
        if (sql.includes("'No answer from the terminal'")) return [{ device_id: 'd1', user_id: 'u-9' }];
        return [];
      });
      await service.getPendingCommands(tenantId, 'SN1');
      const resend = calls.find(([q]) => q.includes("SET status = 'pending'") && q.includes("status = 'sent'"))!;
      expect(resend[1]).toEqual([tenantId, 'SN1', 3, 600]);
      expect(resend[0]).toContain('send_attempts < $3');
      const failed = calls.find(([q]) => q.includes("'No answer from the terminal'"))!;
      expect(failed[0]).toContain('send_attempts >= $3');
      // The employee whose command failed gets its sync state worked out again.
      expect(calls.some(([q, p]) => q.includes('UPDATE device_users SET sync_status') && Array.isArray(p) && p[3] === 'u-9')).toBe(true);
    });

    it('counts every send of a command', async () => {
      const calls: any[][] = [];
      mockConnection.query.mockImplementation(async (sql: string, params?: unknown[]) => {
        calls.push([sql, params]);
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes("status = 'pending'") && sql.includes('SELECT id, cmd_id')) return [{ id: 'k1', cmd_id: 11, command_content: 'DATA UPDATE user CardNo=\tPin=1' }];
        return [];
      });
      const out = await service.getPendingCommands(tenantId, 'SN1');
      expect(out).toBe('C:11:DATA UPDATE user CardNo=\tPin=1');
      expect(calls.some(([q]) => q.includes("SET status = 'sent', sent_at = CURRENT_TIMESTAMP, send_attempts = send_attempts + 1"))).toBe(true);
    });
  });

  describe('answers of the terminal', () => {
    it('records every answer in a post even when one of them cannot be read or saved', async () => {
      const updated: unknown[] = [];
      mockConnection.query.mockImplementation(async (sql: string, params?: unknown[]) => {
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes('UPDATE device_commands') && sql.includes('RETURNING')) {
          const id = (params ?? [])[5];
          if (id === 517576) throw new Error('connection reset');
          updated.push(id);
          return [];
        }
        return [];
      });
      await expect(service.markCommandResult(tenantId, 'SN1', [
        'ID=434275&Return=0&CMD=DATA UPDATE',
        'ID=517576&Return=0&CMD=DATA UPDATE',
        'garbage line',
        'ID=277061&Return=0&CMD=DATA UPDATE\r',
      ].join('\n'))).resolves.toBe('OK');
      expect(updated).toEqual([434275, 277061]);
    });
  });

  describe('authorizeDevice', () => {
    it('should mark device authorized and emit socket event', async () => {
      const authorizedDevice = {
        id: deviceId,
        serial_number: 'SN123456',
        name: 'Main Gate Terminal',
        is_authorized: true,
        status: 'Online',
      };

      mockConnection.query.mockImplementation((sql: string) => {
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes('UPDATE biometric_devices')) return [authorizedDevice];
        return [];
      });

      const result = await service.authorizeDevice(tenantId, deviceId, 'admin-user-id');

      expect(result.is_authorized).toBe(true);
      expect(gateway.emitDeviceAuthorized).toHaveBeenCalledWith(tenantId, authorizedDevice);
    });

    it('should throw NotFoundException if device does not exist', async () => {
      mockConnection.query.mockImplementation((sql: string) => {
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes('UPDATE biometric_devices')) return [];
        return [];
      });

      await expect(
        service.authorizeDevice(tenantId, 'non-existent-id', 'admin-user-id'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('revokeDevice', () => {
    it('should mark device revoked and emit socket event', async () => {
      const revokedDevice = {
        id: deviceId,
        serial_number: 'SN123456',
        name: 'Main Gate Terminal',
        is_authorized: false,
        status: 'offline',
      };

      mockConnection.query.mockImplementation((sql: string) => {
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes('UPDATE biometric_devices')) return [revokedDevice];
        return [];
      });

      const result = await service.revokeDevice(tenantId, deviceId);

      expect(result.is_authorized).toBe(false);
      expect(gateway.emitDeviceRevoked).toHaveBeenCalledWith(tenantId, revokedDevice);
    });
  });

  describe('registerOrUpdateFromAdms', () => {
    it('should auto-register unknown terminal with is_authorized = false', async () => {
      const newDev = {
        id: deviceId,
        serial_number: 'ZKT998877',
        name: 'ZKTeco Terminal (ZKT998877)',
        is_authorized: false,
        status: 'pending_authorization',
      };

      mockConnection.query.mockImplementation((sql: string) => {
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes('SELECT * FROM biometric_devices')) return [];
        if (sql.includes('INSERT INTO biometric_devices')) return [newDev];
        return [];
      });

      const result = await service.registerOrUpdateFromAdms(tenantId, 'ZKT998877', '192.168.1.100');

      expect(result.isNew).toBe(true);
      expect(result.device.is_authorized).toBe(false);
      expect(gateway.emitDeviceRegistered).toHaveBeenCalledWith(tenantId, newDev);
    });

    it('should update heartbeat if device already registered', async () => {
      const existingDev = {
        id: deviceId,
        serial_number: 'ZKT998877',
        is_authorized: true,
      };
      const updatedDev = {
        ...existingDev,
        status: 'Online',
      };

      mockConnection.query.mockImplementation((sql: string) => {
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes('SELECT * FROM biometric_devices')) return [existingDev];
        if (sql.includes('UPDATE biometric_devices')) return [updatedDev];
        return [];
      });

      const result = await service.registerOrUpdateFromAdms(tenantId, 'ZKT998877', '192.168.1.100');

      expect(result.isNew).toBe(false);
      expect(result.device.status).toBe('Online');
      expect(gateway.emitDeviceStatusChanged).toHaveBeenCalledWith(tenantId, updatedDev);
    });
  });

  describe('queueCommand & getPendingCommands', () => {
    it('should queue and format pending ADMS commands', async () => {
      const pendingCmds = [
        { id: 'cmd-uuid-1', cmd_id: 101, command_content: 'DATA UPDATE user Pin=1\tName=Alice' },
        { id: 'cmd-uuid-2', cmd_id: 102, command_content: 'DATA UPDATE userauthorize Pin=1\tAuthorizeTimezoneId=1' },
      ];

      mockConnection.query.mockImplementation((sql: string) => {
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes('SELECT id, cmd_id, command_content FROM device_commands')) return pendingCmds;
        return [];
      });

      await service.queueCommand(tenantId, deviceId, 'SN123', 'SYNC_USER', 'DATA UPDATE user Pin=1\tName=Alice', 101);
      const commandsOutput = await service.getPendingCommands(tenantId, 'SN123');

      expect(commandsOutput).toContain('C:101:DATA UPDATE user Pin=1\tName=Alice');
      expect(commandsOutput).toContain('C:102:DATA UPDATE userauthorize Pin=1\tAuthorizeTimezoneId=1');
    });

    it('should return OK when no pending commands exist', async () => {
      mockConnection.query.mockImplementation((sql: string) => {
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        return [];
      });

      const output = await service.getPendingCommands(tenantId, 'SN123');
      expect(output).toBe('OK');
    });
  });

  describe('enroll once, punch on every terminal', () => {
    const answer = (over: Record<string, unknown[]>) => (sql: string) => {
      if (sql.includes('device_protocols')) return [{ count: '2' }];
      for (const [k, v] of Object.entries(over)) if (sql.includes(k)) return v;
      return [];
    };

    it('sends a new enrollment on to the other terminals, not back to the one it came from', async () => {
      mockConnection.query.mockImplementation(answer({
        'SELECT id, full_name FROM users': [{ id: 'u-1', full_name: 'Abebe' }],
        'SELECT id, push_device_type, bio_support FROM biometric_devices': [{ id: 'dev-A', push_device_type: 'acc' }],
        'INSERT INTO biometric_templates': [{ id: 'tpl-1' }],
      }));
      const share = jest.spyOn(service, 'shareTemplates').mockResolvedValue([]);
      await service.saveBiometricTemplate(tenantId, 'SNA', '204', '0', 'face', 'FACE==', { type: 9, majorVer: '5', minorVer: '8', format: '0', index: '0' });
      expect(share).toHaveBeenCalledWith(mockConnection, tenantId, { templateIds: ['tpl-1'], excludeDeviceId: 'dev-A' });
      const insert = mockConnection.query.mock.calls.find(([q]: [string]) => q.includes('INSERT INTO biometric_templates'));
      expect(insert[1].slice(8)).toEqual([9, '5', '8', '0', 0, 'acc']);
    });

    it('does not take a template a terminal reports back after we sent it (it would bounce between terminals)', async () => {
      mockConnection.query.mockImplementation(answer({
        'SELECT id, full_name FROM users': [{ id: 'u-1', full_name: 'Abebe' }],
        'SELECT id, push_device_type, bio_support FROM biometric_devices': [{ id: 'dev-B', push_device_type: 'acc' }],
        'SELECT id, template_data FROM biometric_templates': [{ id: 'tpl-1', template_data: 'ORIGINAL' }],
        'FROM biometric_template_deliveries WHERE template_id': [{ '?column?': 1 }],
      }));
      const share = jest.spyOn(service, 'shareTemplates').mockResolvedValue([]);
      await service.saveBiometricTemplate(tenantId, 'SNB', '204', '0', 'face', 'REENCODED');
      expect(share).not.toHaveBeenCalled();
      expect(mockConnection.query.mock.calls.some(([q]: [string]) => q.includes('INSERT INTO biometric_templates'))).toBe(false);
    });

    it('sends nothing when the same enrollment is reported again', async () => {
      mockConnection.query.mockImplementation(answer({
        'SELECT id, full_name FROM users': [{ id: 'u-1', full_name: 'Abebe' }],
        'SELECT id, push_device_type, bio_support FROM biometric_devices': [{ id: 'dev-A', push_device_type: 'acc' }],
        'SELECT id, template_data FROM biometric_templates': [{ id: 'tpl-1', template_data: 'SAME' }],
        'INSERT INTO biometric_templates': [{ id: 'tpl-1' }],
      }));
      const share = jest.spyOn(service, 'shareTemplates').mockResolvedValue([]);
      await service.saveBiometricTemplate(tenantId, 'SNA', '204', '0', 'face', 'SAME');
      expect(share).not.toHaveBeenCalled();
    });

    it('keeps the version an attendance terminal reported for a fingerprint it sends without one', async () => {
      mockConnection.query.mockImplementation(answer({
        'SELECT id, full_name FROM users': [{ id: 'u-1', full_name: 'Abebe' }],
        'SELECT id, push_device_type, bio_support FROM biometric_devices': [{ id: 'dev-K', push_device_type: null, bio_support: { types: [1, 2], versions: { '1': '10', '2': '7' } } }],
        'INSERT INTO biometric_templates': [{ id: 'tpl-2' }],
      }));
      jest.spyOn(service, 'shareTemplates').mockResolvedValue([]);
      await service.saveBiometricTemplate(tenantId, 'SNK', '204', '6', 'fingerprint', 'FP==');
      const insert = mockConnection.query.mock.calls.find(([q]: [string]) => q.includes('INSERT INTO biometric_templates'));
      expect(insert[1][9]).toBe('10');
    });

    it("saves what an attendance terminal can store from its answer to INFO, without warning about its lines", async () => {
      const record = jest.spyOn(service, 'recordBioSupport').mockResolvedValue(undefined);
      const warn = jest.spyOn((service as any).logger, 'warn');
      mockConnection.query.mockImplementation(answer({}));
      await service.markCommandResult(tenantId, 'SNK', 'ID=77&Return=0&CMD=INFO\n~DeviceName=K40\nFPVersion=10\nFingerFunOn=1\nFaceFunOn=0\n');
      expect(record).toHaveBeenCalledWith(tenantId, 'SNK', { types: [1], versions: { '1': '10' } });
      expect(warn).not.toHaveBeenCalled();
    });

    it('a terminal that says what it takes for the first time gets the templates it can take', async () => {
      const resync = jest.spyOn(service, 'resyncDeviceTemplates').mockResolvedValue(undefined);
      mockConnection.query.mockImplementation(answer({
        'SELECT * FROM biometric_devices WHERE tenant_id = $1 AND serial_number': [{ id: 'dev-K', serial_number: 'SNK', is_authorized: true, bio_support: null }],
      }));
      await service.recordBioSupport(tenantId, 'SNK', { types: [1], versions: { '1': '10' } });
      expect(mockConnection.query.mock.calls.some(([q]: [string]) => q.includes('SET bio_support'))).toBe(true);
      expect(resync).toHaveBeenCalledTimes(1);

      // The same report again (every registry): nothing written, nothing sent.
      resync.mockClear(); mockConnection.query.mockClear();
      mockConnection.query.mockImplementation(answer({
        'SELECT * FROM biometric_devices WHERE tenant_id = $1 AND serial_number': [{ id: 'dev-K', serial_number: 'SNK', is_authorized: true, bio_support: { types: [1], versions: { '1': '10' } } }],
      }));
      await service.recordBioSupport(tenantId, 'SNK', { types: [1], versions: { '1': '10' } });
      expect(mockConnection.query.mock.calls.some(([q]: [string]) => q.includes('SET bio_support'))).toBe(false);
      expect(resync).not.toHaveBeenCalled();
    });

    it('a fingerprint-only terminal gets the fingerprint and not the face', async () => {
      const queued: string[] = [];
      mockConnection.query.mockImplementation((sql: string, params?: unknown[]) => {
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes('FROM biometric_templates t JOIN users u')) return [
          { id: 'tpl-f', employee_id: 'u-1', full_name: 'Abebe', biometric_pin: '204', pin: '204', finger_id: 6, template_type: 'fingerprint', template_data: 'FP==', biodata_type: 1, major_ver: '10', updated_at: new Date() },
          { id: 'tpl-v', employee_id: 'u-1', full_name: 'Abebe', biometric_pin: '204', pin: '204', finger_id: 0, template_type: 'face', template_data: 'FACE==', biodata_type: 9, major_ver: '5', updated_at: new Date() },
        ];
        if (sql.includes('FROM biometric_devices WHERE tenant_id = $1 AND id = ANY')) return [{ id: 'dev-K', name: 'K40', serial_number: 'SNK', push_device_type: null, bio_support: { types: [1], versions: { '1': '10' } } }];
        if (sql.includes('SELECT 1 FROM device_users')) return [{ '?column?': 1 }];
        if (sql.includes('INSERT INTO device_commands')) { queued.push(String(params?.[5])); return []; }
        return [];
      });
      const [r] = await service.shareTemplates(mockConnection as any, tenantId, { userId: 'u-1', deviceIds: ['dev-K'] });
      expect(r.queued).toBe(1);
      expect(r.skipped).toEqual([]);
      expect(queued).toEqual([expect.stringMatching(/^DATA UPDATE FINGERTMP PIN=204\tFID=6/)]);
      expect(mockConnection.query.mock.calls.some(([q, p]: [string, unknown[]]) => q.includes('DELETE FROM biometric_template_deliveries') && p[0] === 'tpl-v')).toBe(true);
    });
  });

  describe('saveBiometricTemplate', () => {
    it('should save template and update employee biometric flags', async () => {
      const userId = 'user-uuid-123';
      mockConnection.query.mockImplementation((sql: string) => {
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes('SELECT id, full_name FROM users')) return [{ id: userId, full_name: 'John Doe' }];
        return [];
      });

      const res = await service.saveBiometricTemplate(
        tenantId,
        'SN123',
        '101',
        '0',
        'fingerprint',
        'sample-template-binary-data',
      );

      expect(res).toBe(true);
      expect(gateway.emitBiometricEnrolled).toHaveBeenCalledWith(
        tenantId,
        expect.objectContaining({
          userId,
          fullName: 'John Doe',
          templateType: 'fingerprint',
        }),
      );
    });
  });
  // TypeORM's Postgres driver answers UPDATE ... RETURNING with [rows, affectedCount], not the rows.
  // Reading result[0] gave the row list, so an authorized terminal still looked unauthorized and
  // kept showing "not connected".
  describe('UPDATE ... RETURNING as the real driver answers it', () => {
    const asDriver = (rows: unknown[]) => [rows, rows.length];

    it('reads the rows out of [rows, affectedCount], and keeps plain row lists as they are', () => {
      expect(returnedRows([[{ id: 'a' }], 1])).toEqual([{ id: 'a' }]);
      expect(returnedRows([[], 0])).toEqual([]);
      expect(returnedRows([{ id: 'a' }])).toEqual([{ id: 'a' }]);
      expect(returnedRows(undefined)).toEqual([]);
    });

    it('sees an authorized terminal as authorized on its next handshake', async () => {
      const dev = { id: deviceId, serial_number: 'PYA8251300181', is_authorized: true, status: 'Online' };
      mockConnection.query.mockImplementation((sql: string) => {
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes('SELECT * FROM biometric_devices')) return [dev];
        if (sql.includes('UPDATE biometric_devices')) return asDriver([dev]);
        return [];
      });

      const { device, isNew } = await service.registerOrUpdateFromAdms(tenantId, 'PYA8251300181', '102.213.71.242');

      expect(isNew).toBe(false);
      expect(device.is_authorized).toBe(true);
      expect(gateway.emitDeviceStatusChanged).toHaveBeenCalledWith(tenantId, dev);
    });

    it('returns the authorized device, and says when the device does not exist', async () => {
      const dev = { id: deviceId, is_authorized: true, status: 'Online' };
      mockConnection.query.mockImplementation((sql: string) => {
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes('UPDATE biometric_devices')) return asDriver(sql.includes('is_authorized = true') ? [dev] : []);
        return [];
      });
      await expect(service.authorizeDevice(tenantId, deviceId, 'admin')).resolves.toEqual(dev);
      expect(gateway.emitDeviceAuthorized).toHaveBeenCalledWith(tenantId, dev);
      await expect(service.revokeDevice(tenantId, 'missing')).rejects.toThrow(NotFoundException);
    });
  });
  describe('syncUsersToDevice and the employee Biometric ID', () => {
    it('sends each employee with the stored Biometric ID, and gives one without the next free number (never a list position)', async () => {
      const calls: Array<[string, unknown[] | undefined]> = [];
      mockConnection.query.mockImplementation((sql: string, params?: unknown[]) => {
        calls.push([sql, params]);
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes('FROM biometric_devices')) return [{ id: deviceId, name: 'Door', serial_number: 'SN1' }];
        if (sql.includes('FROM users WHERE is_active = true AND is_employee = true')) return [
          { id: 'u-1', full_name: 'Abebe', biometric_pin: '12' },
          { id: 'u-2', full_name: 'Sara', biometric_pin: null },
        ];
        if (sql.includes('next_employee_biometric_id()')) return [{ pin: '41' }];
        return [];
      });

      const res = await service.syncUsersToDevice(tenantId, deviceId);

      expect(res.count).toBe(2);
      const assigned = calls.find(([q]) => q.startsWith('UPDATE users SET biometric_pin'));
      expect(assigned?.[1]).toEqual(['41', 'u-2']);
      const userCommands = calls.filter(([q]) => q.includes('INSERT INTO device_commands')).map(([, p]) => JSON.stringify(p));
      expect(userCommands.some((p) => p.includes('Pin=12'))).toBe(true);
      expect(userCommands.some((p) => p.includes('Pin=41'))).toBe(true);
      expect(userCommands.some((p) => p.includes('Pin=2\\t'))).toBe(false);
    });
  });
  describe('sync queue: the terminal\'s answers reach the employee', () => {
    it('replaces what was still waiting and sends the access schedule before the employees', async () => {
      const calls: string[] = [];
      mockConnection.query.mockImplementation((sql: string) => {
        calls.push(sql);
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes('FROM biometric_devices')) return [{ id: deviceId, name: 'Door', serial_number: 'SN1' }];
        if (sql.includes('FROM users WHERE is_active = true AND is_employee = true')) return [{ id: 'u-1', full_name: 'Abebe', biometric_pin: '12' }];
        return [];
      });
      await service.syncUsersToDevice(tenantId, deviceId);
      const replaced = calls.findIndex((q) => q.includes("SET status = 'replaced'"));
      const inserts = calls.map((q, i) => [q, i] as const).filter(([q]) => q.includes('INSERT INTO device_commands'));
      expect(replaced).toBeGreaterThan(-1);
      expect(inserts[0][1]).toBeGreaterThan(replaced);
      expect(inserts).toHaveLength(3); // access schedule, user, door permission
    });

    it('marks the employee synced when the terminal accepts, and failed with the reason when it refuses', async () => {
      const updates: Array<[string, unknown[]]> = [];
      let commands: any[] = [];
      mockConnection.query.mockImplementation((sql: string, params: unknown[]) => {
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes('UPDATE device_commands')) return [[{ device_id: deviceId, user_id: 'u-1' }], 1];
        if (sql.includes('FROM device_commands')) return commands;
        if (sql.includes('UPDATE device_users')) updates.push([sql, params]);
        return [];
      });

      commands = [
        { user_id: 'u-1', command_type: 'SYNC_USER', status: 'completed', return_code: 0, created_at: '2026-12-13T08:00:00Z' },
        { user_id: 'u-1', command_type: 'AUTHORIZE_USER', status: 'completed', return_code: 0, created_at: '2026-12-13T08:00:00Z' },
      ];
      await service.markCommandResult(tenantId, 'SN1', 'ID=501&Return=0&CMD=DATA');
      expect(updates[0][1].slice(0, 2)).toEqual(['synced', null]);

      commands = [
        { user_id: 'u-1', command_type: 'SYNC_USER', status: 'failed', return_code: -1001, created_at: '2026-12-13T09:00:00Z' },
        { user_id: 'u-1', command_type: 'AUTHORIZE_USER', status: 'sent', return_code: null, created_at: '2026-12-13T09:00:00Z' },
      ];
      await service.markCommandResult(tenantId, 'SN1', 'ID=502&Return=-1001&CMD=DATA');
      expect(updates[1][1].slice(0, 2)).toEqual(['failed', 'User: The terminal is full']);
      // The open queue and the employee page update live.
      expect(gateway.emitSyncQueueChanged).toHaveBeenCalledWith(tenantId, { deviceId, userIds: ['u-1'] });
    });
  });
  describe('sync summary of every device', () => {
    it('counts each device\'s employees for the Devices list', async () => {
      mockConnection.query.mockImplementation((sql: string) => {
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes('FROM device_users du JOIN users u')) return [
          { device_id: 'd1', user_id: 'u1', full_name: 'Abebe', biometric_pin: '1' },
          { device_id: 'd1', user_id: 'u2', full_name: 'Sara', biometric_pin: '2' },
          { device_id: 'd2', user_id: 'u1', full_name: 'Abebe', biometric_pin: '1' },
        ];
        if (sql.includes('FROM device_commands')) return [
          { device_id: 'd1', user_id: 'u1', command_type: 'SYNC_USER', status: 'completed', return_code: 0, created_at: '2026-12-13T08:00:00Z' },
          { device_id: 'd1', user_id: 'u2', command_type: 'SYNC_USER', status: 'failed', return_code: -1001, created_at: '2026-12-13T08:00:00Z' },
          { device_id: 'd2', user_id: 'u1', command_type: 'SYNC_USER', status: 'pending', return_code: null, created_at: '2026-12-13T08:00:00Z' },
        ];
        return [];
      });
      const res = await service.getSyncSummaries(tenantId);
      expect(res.d1.summary).toEqual(expect.objectContaining({ total: 2, done: 1, failed: 1 }));
      expect(res.d2.summary).toEqual(expect.objectContaining({ total: 1, waiting: 1 }));
    });
  });
  describe('the protocol a self-registered device speaks', () => {
    it('records ADMS with the push version and device type from the handshake', async () => {
      const calls: Array<[string, unknown[]]> = [];
      mockConnection.query.mockImplementation((sql: string, params: unknown[]) => {
        calls.push([sql, params]);
        return [];
      });
      await service.recordPushProtocol(tenantId, deviceId, { pushver: '3.1.2', deviceType: 'ACC' });
      const [sql, params] = calls.find(([q]) => q.includes('UPDATE biometric_devices'))!;
      expect(sql).toContain("protocol = 'adms'");
      expect(params).toEqual([deviceId, '3.1.2', 'acc']);
      calls.length = 0;
      await service.recordPushProtocol(tenantId, undefined, { pushver: '3.1.2' });
      expect(calls).toHaveLength(0);
    });

    it('registers a new device as ADMS, not as the TCP protocol', async () => {
      const sqls: string[] = [];
      const queued: string[] = [];
      mockConnection.query.mockImplementation((sql: string, params?: unknown[]) => {
        sqls.push(sql);
        if (sql.includes('INSERT INTO device_commands')) queued.push(String((params ?? []).find((v) => v === 'CHECK_USERS' || v === 'READ_ENROLLMENTS')));
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes('INSERT INTO biometric_devices')) return [{ id: 'new', serial_number: 'SN9' }];
        return [];
      });
      await service.registerOrUpdateFromAdms(tenantId, 'SN9', '1.1.1.1');
      expect(sqls.find((q) => q.includes('INSERT INTO biometric_devices'))).toContain("'adms'");
    });
  });

  describe('employees deleted on the device', () => {
    const acc = { id: deviceId, name: 'Door', serial_number: 'SN1', is_authorized: true, push_device_type: 'acc' };

    it('asks an access-control device for its users, once at a time', async () => {
      const sqls: string[] = [];
      let open: any[] = [];
      mockConnection.query.mockImplementation((sql: string) => {
        sqls.push(sql);
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes('FROM biometric_devices')) return [acc];
        if (sql.includes("status IN ('pending', 'sent') ORDER BY")) return open;
        return [];
      });
      const first = await service.checkDeviceUsers(tenantId, deviceId);
      expect(first.queued).toBe(true);
      const insert = sqls.findIndex((q) => q.includes('INSERT INTO device_commands'));
      expect(mockConnection.query.mock.calls[insert][1]).toEqual(expect.arrayContaining(['CHECK_USERS', 'DATA QUERY tablename=user,fielddesc=*,filter=*']));
      open = [{ id: 'c1', status: 'sent' }];
      expect((await service.checkDeviceUsers(tenantId, deviceId)).queued).toBe(false);
    });

    it('sends again, as RESYNC_USER, the synced employees the device no longer has', async () => {
      const inserts: unknown[][] = [];
      mockConnection.query.mockImplementation((sql: string, params: unknown[]) => {
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes('UPDATE device_commands') && sql.includes('RETURNING')) {
          return [[{ id: 'chk', device_id: deviceId, user_id: null, command_type: 'CHECK_USERS', reported_pins: ['203'] }], 1];
        }
        if (sql.includes("du.sync_status = 'synced'")) {
          return [{ id: 'u-1', full_name: 'Abebe', biometric_pin: '203' }, { id: 'u-2', full_name: 'Sara', biometric_pin: '204' }];
        }
        if (sql.includes('FROM biometric_devices')) return [acc];
        if (sql.includes('INSERT INTO device_commands')) inserts.push(params);
        return [];
      });
      await service.markCommandResult(tenantId, 'SN1', 'ID=777&Return=1&CMD=DATA');
      expect(inserts.map((p) => p[4])).toEqual(['RESYNC_USER', 'AUTHORIZE_USER']);
      expect(inserts[0][5]).toContain('Pin=204');
      expect(gateway.emitSyncQueueChanged).toHaveBeenCalledWith(tenantId, { deviceId, userIds: ['u-2'] });
    });

    it('treats nobody as deleted when the answer is incomplete', async () => {
      const inserts: unknown[][] = [];
      mockConnection.query.mockImplementation((sql: string, params: unknown[]) => {
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes('UPDATE device_commands') && sql.includes('RETURNING')) {
          return [[{ id: 'chk', device_id: deviceId, user_id: null, command_type: 'CHECK_USERS', reported_pins: ['203'] }], 1];
        }
        if (sql.includes("du.sync_status = 'synced'")) return [{ id: 'u-2', full_name: 'Sara', biometric_pin: '204' }];
        if (sql.includes('INSERT INTO device_commands')) inserts.push(params);
        return [];
      });
      await service.markCommandResult(tenantId, 'SN1', 'ID=777&Return=5&CMD=DATA');
      expect(inserts).toHaveLength(0);
    });

    it('checks an idle device every 6 hours, looking at most every 10 minutes', async () => {
      let lastCheck: string | null = new Date(Date.now() - 7 * 3600_000).toISOString();
      const sqls: string[] = [];
      const queued: string[] = [];
      mockConnection.query.mockImplementation((sql: string, params?: unknown[]) => {
        sqls.push(sql);
        if (sql.includes('INSERT INTO device_commands')) queued.push(String((params ?? []).find((v) => v === 'CHECK_USERS' || v === 'READ_ENROLLMENTS')));
        if (sql.includes('device_protocols')) return [{ count: '2' }];
        if (sql.includes('AS last_check')) return [{ ...acc, last_check: lastCheck, synced: 3 }];
        if (sql.includes('FROM biometric_devices')) return [acc];
        return [];
      });
      const now = Date.now();
      await service.scheduleUserCheckIfDue(tenantId, 'SN1', now);
      // One check: the users, and with them the enrollments held on the terminal.
      expect(queued).toEqual(['CHECK_USERS', 'READ_ENROLLMENTS']);
      await service.scheduleUserCheckIfDue(tenantId, 'SN1', now + 60_000); // within 10 minutes: not even looked at
      expect(sqls.filter((q) => q.includes('AS last_check'))).toHaveLength(1);
      lastCheck = new Date(now).toISOString();
      await service.scheduleUserCheckIfDue(tenantId, 'SN1', now + 11 * 60_000);
      expect(queued).toEqual(['CHECK_USERS', 'READ_ENROLLMENTS']);
    });
  });
});
