import { AdmsService, ResolvedTenantInfo, parseRtlog, isSecurityPush } from './adms.service';
import { BiometricDevicesService } from './biometric-devices.service';
import { DatabaseService } from '../database/database.service';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { AttendanceGateway } from '../attendance/attendance.gateway';
import { AttendanceService } from '../attendance/attendance.service';

describe('AdmsService', () => {
  let service: AdmsService;
  let devicesService: jest.Mocked<BiometricDevicesService>;
  let databaseService: jest.Mocked<DatabaseService>;
  let configService: jest.Mocked<ConfigService>;
  let masterDataSource: { query: jest.Mock };
  let attendanceGateway: jest.Mocked<AttendanceGateway>;
  let attendanceService: jest.Mocked<AttendanceService>;
  let mockConnection: { query: jest.Mock };

  const tenantInfo: ResolvedTenantInfo = {
    tenantId: '00000000-0000-0000-0000-000000000001',
    tenantSlug: 'acme',
    databaseName: 'tenant_acme_db',
  };

  beforeEach(() => {
    mockConnection = {
      query: jest.fn().mockResolvedValue([]),
    };

    devicesService = {
      registerOrUpdateFromAdms: jest.fn(),
      updateDeviceStatus: jest.fn(),
      getPendingCommands: jest.fn().mockResolvedValue('OK'),
      recordPushProtocol: jest.fn().mockResolvedValue(undefined),
      recordBioSupport: jest.fn().mockResolvedValue(undefined),
      askBioSupport: jest.fn().mockResolvedValue(undefined),
      checkUsersOnReconnect: jest.fn().mockResolvedValue(undefined),
      recordQueriedUsers: jest.fn().mockResolvedValue(undefined),
      resyncDeletedPins: jest.fn().mockResolvedValue(0),
      markCommandResult: jest.fn().mockResolvedValue('OK'),
      saveBiometricTemplate: jest.fn().mockResolvedValue(true),
    } as unknown as jest.Mocked<BiometricDevicesService>;

    databaseService = {
      getTenantConnection: jest.fn().mockResolvedValue(mockConnection),
      getTenantConnectionById: jest.fn().mockResolvedValue(mockConnection),
    } as unknown as jest.Mocked<DatabaseService>;

    configService = {
      get: jest.fn().mockImplementation((key: string) => {
        if (key === 'TENANT_API_DOMAIN') return 'api.humanitas-erp.ziontech.tech';
        return null;
      }),
    } as unknown as jest.Mocked<ConfigService>;

    masterDataSource = {
      query: jest.fn().mockResolvedValue([]),
    };

    attendanceGateway = {
      emitClockIn: jest.fn(),
      emitClockOut: jest.fn(),
    } as unknown as jest.Mocked<AttendanceGateway>;

    attendanceService = {
      processBiometricPunch: jest.fn().mockResolvedValue({ status: 'clock_in', record: {} }),
      processBiometricPunchesBatch: jest.fn().mockResolvedValue({
        total: 1,
        processed: 1,
        reconciled: 0,
        debounced: 0,
        duplicatesSkipped: 0,
        errors: 0,
      }),
    } as unknown as jest.Mocked<AttendanceService>;

    service = new AdmsService(
      devicesService,
      databaseService,
      configService,
      masterDataSource as unknown as DataSource,
      attendanceGateway,
      attendanceService,
    );
  });

  describe('resolveTenant', () => {
    it('should resolve tenant from Host subdomain', async () => {
      masterDataSource.query.mockResolvedValueOnce([
        { id: tenantInfo.tenantId, slug: 'acme', database_name: tenantInfo.databaseName },
      ]);

      const req = {
        headers: { host: 'acme.api.humanitas-erp.ziontech.tech' },
        query: {},
      };

      const resolved = await service.resolveTenant(req);
      expect(resolved).toEqual(tenantInfo);
    });

    it('should resolve tenant from x-tenant-slug header', async () => {
      masterDataSource.query.mockResolvedValueOnce([
        { id: tenantInfo.tenantId, slug: 'acme', database_name: tenantInfo.databaseName },
      ]);

      const req = {
        headers: { 'x-tenant-slug': 'acme' },
        query: {},
      };

      const resolved = await service.resolveTenant(req);
      expect(resolved).toEqual(tenantInfo);
    });

    it('should fallback to device serial number lookup from device_registry', async () => {
      masterDataSource.query.mockResolvedValueOnce([
        { id: tenantInfo.tenantId, slug: 'acme', database_name: tenantInfo.databaseName },
      ]);

      const req = {
        headers: { host: 'api.humanitas-erp.ziontech.tech' },
        query: {},
      };

      const resolved = await service.resolveTenant(req, 'SN-ZKT-100');
      expect(resolved).toEqual(tenantInfo);
    });
  });

  describe('handleHandshake', () => {
    it('should return simple OK and not authorize unapproved device', async () => {
      devicesService.registerOrUpdateFromAdms.mockResolvedValueOnce({
        device: { id: 'dev-1', is_authorized: false },
        isNew: true,
      });

      const response = await service.handleHandshake('SN123', '192.168.1.50', tenantInfo, 'all');

      expect(response).toBe('OK');
      expect(devicesService.registerOrUpdateFromAdms).toHaveBeenCalledWith(
        tenantInfo.tenantId,
        'SN123',
        '192.168.1.50',
      );
    });

    it('should return full ADMS configuration parameters for authorized device', async () => {
      devicesService.registerOrUpdateFromAdms.mockResolvedValueOnce({
        device: { id: 'dev-1', is_authorized: true },
        isNew: false,
      });

      const response = await service.handleHandshake('SN123', '192.168.1.50', tenantInfo, 'all');

      expect(response).toContain('GET OPTION FROM: SN123');
      expect(response).toContain('TransInterval=1');
      expect(response).toContain('Realtime=1');
      // An attendance terminal is asked what it can store (INFO) while it has not said.
      expect(devicesService.askBioSupport).toHaveBeenCalledWith(tenantInfo.tenantId, { id: 'dev-1', is_authorized: true });
    });
  });

  describe('receiveData & Attendance Ingestion', () => {
    it('should discard ATTLOG if device is not authorized', async () => {
      mockConnection.query.mockResolvedValueOnce([
        { id: 'dev-1', serial_number: 'SN123', is_authorized: false },
      ]);

      const res = await service.receiveData(
        'SN123',
        'ATTLOG',
        '101\t2026-10-18 09:00:00\t0\t1',
        '192.168.1.50',
        tenantInfo,
      );

      expect(res).toBe('OK');
      expect(devicesService.updateDeviceStatus).not.toHaveBeenCalled();
    });

    it('should process attendance punch if device is authorized and biometric method is allowed', async () => {
      mockConnection.query
        .mockResolvedValueOnce([{ id: 'dev-1', serial_number: 'SN123', is_authorized: true }]) // SELECT device
        .mockResolvedValueOnce([{ data: { allowed_attendance_methods: ['biometric', 'qr'] } }]) // HR settings
        .mockResolvedValueOnce([{ data: { timezone: 'Africa/Addis_Ababa' } }]) // company timezone (general settings)
        .mockResolvedValueOnce([{ user_id: 'user-1' }]); // device_users mapping

      const res = await service.receiveData(
        'SN123',
        'ATTLOG',
        '101\t2026-10-18 09:00:00\t0\t1',
        '192.168.1.50',
        tenantInfo,
      );

      expect(res).toBe('OK');
      expect(attendanceService.processBiometricPunchesBatch).toHaveBeenCalledWith(
        tenantInfo.tenantId,
        expect.arrayContaining([
          expect.objectContaining({
            userId: 'user-1',
            pin: '101',
            deviceSerialNumber: 'SN123',
            // The terminal's 09:00 is Addis Ababa time (UTC+3).
            punchTime: new Date('2026-10-18T06:00:00.000Z'),
          }),
        ]),
      );
    });

    it('should ignore punches if biometric attendance is disabled in HR settings', async () => {
      mockConnection.query
        .mockResolvedValueOnce([{ id: 'dev-1', serial_number: 'SN123', is_authorized: true }])
        .mockResolvedValueOnce([{ data: { allowed_attendance_methods: ['qr'] } }]); // only QR allowed

      await service.receiveData(
        'SN123',
        'ATTLOG',
        '101\t2026-10-18 09:00:00\t0\t1',
        '192.168.1.50',
        tenantInfo,
      );

      expect(attendanceGateway.emitClockIn).not.toHaveBeenCalled();
    });

    it('should route BIODATA push to saveBiometricTemplate', async () => {
      mockConnection.query.mockResolvedValueOnce([
        { id: 'dev-1', serial_number: 'SN123', is_authorized: true },
      ]);

      const biodataPayload = 'PIN=101\tNo=0\tIndex=0\tValid=1\tDuress=0\tType=1\tTmp=mocktemplate123';

      await service.receiveData('SN123', 'BIODATA', biodataPayload, '192.168.1.50', tenantInfo);

      expect(devicesService.saveBiometricTemplate).toHaveBeenCalledWith(
        tenantInfo.tenantId,
        'SN123',
        '101',
        '0',
        'fingerprint',
        'mocktemplate123',
        { type: 1, majorVer: null, minorVer: null, format: null, index: '0' },
      );
    });
  });

  describe('getCommands & receiveCmdResult', () => {
    it('should delegate getCommands to BiometricDevicesService', async () => {
      devicesService.getPendingCommands.mockResolvedValueOnce('C:101:DATA UPDATE user Pin=1');

      const result = await service.getCommands('SN123', tenantInfo);

      expect(result).toBe('C:101:DATA UPDATE user Pin=1');
      expect(devicesService.getPendingCommands).toHaveBeenCalledWith(tenantInfo.tenantId, 'SN123');
    });

    it('should delegate receiveCmdResult to BiometricDevicesService', async () => {
      const result = await service.receiveCmdResult('SN123', 'ID=101&Return=0', tenantInfo);

      expect(result).toBe('OK');
      expect(devicesService.markCommandResult).toHaveBeenCalledWith(
        tenantInfo.tenantId,
        'SN123',
        'ID=101&Return=0',
      );
    });
  });

  describe('Security PUSH (access-control firmware, DeviceType=acc)', () => {
    const acc = { pushver: '3.1.2', deviceType: 'acc' };

    it('tells access-control firmware from attendance firmware', () => {
      expect(isSecurityPush(acc)).toBe(true);
      expect(isSecurityPush({ pushver: '2.4.1', deviceType: 'att' })).toBe(false);
      expect(isSecurityPush(undefined)).toBe(false);
    });

    it('answers OK to the handshake until the device is authorized, then the option block access-control terminals accept', async () => {
      devicesService.registerOrUpdateFromAdms.mockResolvedValueOnce({ device: { id: 'dev-1', is_authorized: false }, isNew: true });
      expect(await service.handleHandshake('PYA8251300181', '102.213.71.242', tenantInfo, 'all', acc)).toBe('OK');

      devicesService.registerOrUpdateFromAdms.mockResolvedValueOnce({ device: { id: 'dev-1', is_authorized: true }, isNew: false });
      const res = await service.handleHandshake('PYA8251300181', '102.213.71.242', tenantInfo, 'all', acc);
      const lines = res.split('\r\n');
      expect(lines[0]).toBe('GET OPTION FROM: PYA8251300181');
      expect(devicesService.recordPushProtocol).toHaveBeenCalledWith(tenantInfo.tenantId, 'dev-1', acc);
      // A reconnecting terminal is checked for employees deleted on it (only once authorized).
      expect(devicesService.checkUsersOnReconnect).toHaveBeenCalledTimes(1);
      expect(devicesService.checkUsersOnReconnect).toHaveBeenCalledWith(tenantInfo.tenantId, 'dev-1');
      expect(lines).toContain('ATTLOGStamp=0');
      expect(lines).toContain('Realtime=1');
      expect(lines).toContain('TimeZone=3');
      // Without these two lines the terminal never leaves registration mode.
      expect(lines).toContain('PushProtVer=2.4.1');
      expect(res).toMatch(/\r\nTableNameList=ATTLOG,[^\r\n]*RTLOG[^\r\n]*\r\n$/);
      expect(res.replace(/\r\n/g, '')).not.toContain('\n');
    });

    it('sends only new records after an upload, and the device time zone when it is set', () => {
      const res = service.accHandshake('SN1', { last_sync_at: '2026-12-13T04:00:00Z', timezone: '2' }, new Date('2026-12-13T05:06:00Z'));
      expect(res).toContain(`ATTLOGStamp=${Date.parse('2026-12-13T04:00:00Z') / 1000}\r\n`);
      expect(res).toContain('TransTimes=00:00;05:06\r\n');
      expect(res).toContain('TimeZone=2\r\n');
    });

    it('registers a device on POST /iclock/registry: 406 while pending, RegistryCode=200 and waiting commands once authorized', async () => {
      devicesService.registerOrUpdateFromAdms.mockResolvedValueOnce({ device: { id: 'dev-1', is_authorized: false }, isNew: true });
      expect(await service.registry('PYA8251300181', '102.213.71.242', tenantInfo, '~DeviceName=SpeedFace-V5L,FirmVer=ZAM180')).toBe('406');

      devicesService.registerOrUpdateFromAdms.mockResolvedValueOnce({ device: { id: 'dev-1', is_authorized: true }, isNew: false });
      devicesService.getPendingCommands.mockResolvedValueOnce('OK');
      expect(await service.registry('PYA8251300181', '102.213.71.242', tenantInfo, '')).toBe('RegistryCode=200\r\n');

      devicesService.registerOrUpdateFromAdms.mockResolvedValueOnce({ device: { id: 'dev-1', is_authorized: true }, isNew: false });
      devicesService.getPendingCommands.mockResolvedValueOnce('C:1:DATA UPDATE USERINFO PIN=7\nC:2:DATA UPDATE USERINFO PIN=8');
      expect(await service.registry('PYA8251300181', '102.213.71.242', tenantInfo, ''))
        .toBe('RegistryCode=200\r\nC:1:DATA UPDATE USERINFO PIN=7\r\nC:2:DATA UPDATE USERINFO PIN=8\r\n');

      expect(await service.registry('PYA8251300181', '1.1.1.1', null, '')).toBe('406');
    });

    it('keeps what the terminal can store from its registry parameters', async () => {
      devicesService.registerOrUpdateFromAdms.mockResolvedValueOnce({ device: { id: 'dev-1', is_authorized: true }, isNew: false });
      await service.registry('PYA8251300181', '102.213.71.242', tenantInfo, '~DeviceName=SpeedFace-V5L,MultiBioDataSupport=0:1:0:0:0:0:0:0:1:1,MultiBioVersion=0:12.0:0:0:0:0:0:0:1.0:5.8');
      expect(devicesService.recordBioSupport).toHaveBeenCalledWith(tenantInfo.tenantId, 'PYA8251300181', { types: [1, 8, 9], versions: { '1': '12.0', '8': '1.0', '9': '5.8' } });
    });

    it("keeps what an attendance terminal can store from the INFO on its poll", async () => {
      mockConnection.query.mockResolvedValueOnce([{ id: 'dev-1', is_authorized: true, status: 'Online', last_heartbeat_at: new Date() }]);
      await service.getCommands('K40SN', tenantInfo, '10.0.0.5', 'Ver 6.60,15,1,262,10.0.0.5,10,0,0,0,100');
      expect(devicesService.recordBioSupport).toHaveBeenCalledWith(tenantInfo.tenantId, 'K40SN', { types: [1], versions: { '1': '10' } });
    });

    it('gives an authorized device its configuration on /iclock/push and marks it Online', async () => {
      mockConnection.query.mockResolvedValueOnce([{ id: 'dev-1', is_authorized: true, status: 'Offline', last_heartbeat_at: null }]);
      const cfg = await service.push('PYA8251300181', '102.213.71.242', tenantInfo);
      expect(cfg).toContain('ServerVersion=');
      expect(cfg).toContain('RequestDelay=');
      expect(cfg).toMatch(/SessionID=[0-9A-F]{32}/);
      expect(devicesService.updateDeviceStatus).toHaveBeenCalledWith(tenantInfo.tenantId, 'dev-1', expect.objectContaining({ status: 'Online' }));

      mockConnection.query.mockResolvedValueOnce([{ id: 'dev-2', is_authorized: false }]);
      expect(await service.push('OTHER', '1.1.1.1', tenantInfo)).toBe('406');
    });

    it('keeps a polling device Online without writing on every poll', async () => {
      mockConnection.query.mockResolvedValueOnce([{ id: 'dev-1', is_authorized: true, status: 'Online', last_heartbeat_at: new Date() }]);
      await service.getCommands('PYA8251300181', tenantInfo, '102.213.71.242');
      expect(devicesService.updateDeviceStatus).not.toHaveBeenCalled();
      expect(devicesService.getPendingCommands).toHaveBeenCalledWith(tenantInfo.tenantId, 'PYA8251300181');

      mockConnection.query.mockResolvedValueOnce([{ id: 'dev-1', is_authorized: true, status: 'Online', last_heartbeat_at: new Date(Date.now() - 120_000) }]);
      await service.getCommands('PYA8251300181', tenantInfo, '102.213.71.242');
      expect(devicesService.updateDeviceStatus).toHaveBeenCalledTimes(1);
    });

    it('reads granted access events (rtlog) as punches and skips denied, alarm and unknown-person events', () => {
      const body = [
        'time=2026-12-12 08:01:15\tpin=1001\tcardno=0\teventaddr=1\tevent=0\tinoutstatus=0\tverifytype=15\tindex=12',
        'time=2026-12-12 08:02:00\tpin=1002\tcardno=0\teventaddr=1\tevent=23\tinoutstatus=0\tverifytype=15\tindex=13',
        'time=2026-12-12 08:03:00\tpin=0\tcardno=0\teventaddr=1\tevent=27\tinoutstatus=0\tverifytype=15\tindex=14',
        'time=2026-12-12 08:04:00\tpin=1003\tcardno=0\teventaddr=1\tevent=14\tinoutstatus=1\tverifytype=1\tindex=15',
      ].join('\r\n');
      expect(parseRtlog(body).map((p) => [p.pin, p.time])).toEqual([['1001', '2026-12-12 08:01:15'], ['1003', '2026-12-12 08:04:00']]);
    });

    it('ingests rtlog uploads as attendance and acknowledges table uploads with their record count', async () => {
      mockConnection.query.mockImplementation(async (sql: string) => {
        if (/FROM biometric_devices/.test(sql)) return [{ id: 'dev-1', serial_number: 'PYA8251300181', is_authorized: true }];
        if (/FROM settings/.test(sql)) return [];
        if (/FROM device_users/.test(sql)) return [{ user_id: 'u-1' }];
        return [];
      });
      const ack = await service.receiveData('PYA8251300181', 'rtlog',
        'time=2026-12-12 08:01:15\tpin=1001\tcardno=0\teventaddr=1\tevent=0\tinoutstatus=0\tverifytype=15\tindex=12', '102.213.71.242', tenantInfo);
      expect(ack).toBe('OK');
      expect(attendanceService.processBiometricPunchesBatch).toHaveBeenCalledWith(tenantInfo.tenantId, [
        expect.objectContaining({ userId: 'u-1', pin: '1001', deviceId: 'dev-1' }),
      ]);
      const users = await service.receiveData('PYA8251300181', 'tabledata', 'user uid=1\tpin=1001\tcardno=0\nuser uid=2\tpin=1002\tcardno=0', '102.213.71.242', tenantInfo, 'user');
      expect(users).toBe('user=2');
    });

    it('matches a punch by the employee Biometric ID when the terminal has not been synced yet, and remembers it', async () => {
      const calls: string[] = [];
      mockConnection.query.mockImplementation(async (sql: string) => {
        calls.push(sql);
        if (/FROM biometric_devices/.test(sql)) return [{ id: 'dev-9', serial_number: 'NEWDEV', is_authorized: true }];
        if (/FROM settings/.test(sql)) return [];
        if (/FROM device_users/.test(sql)) return [];
        if (/WHERE biometric_pin = \$1/.test(sql)) return [{ id: 'u-7' }];
        return [];
      });
      await service.receiveData('NEWDEV', 'rtlog',
        'time=2026-12-13 08:00:00\tpin=7\tcardno=0\teventaddr=1\tevent=0\tinoutstatus=0\tverifytype=15\tindex=1', '1.1.1.1', tenantInfo);
      expect(attendanceService.processBiometricPunchesBatch).toHaveBeenCalledWith(tenantInfo.tenantId, [
        expect.objectContaining({ userId: 'u-7', pin: '7', deviceId: 'dev-9' }),
      ]);
      expect(calls.some((q) => q.includes('INSERT INTO device_users'))).toBe(true);
    });

    it('reads RTLOG and ATTLOG uploads whatever the case of the table name', async () => {
      mockConnection.query.mockImplementation(async (sql: string) => {
        if (/FROM biometric_devices/.test(sql)) return [{ id: 'dev-1', serial_number: 'PYA8251300181', is_authorized: true }];
        if (/FROM settings/.test(sql)) return [];
        if (/FROM device_users/.test(sql)) return [{ user_id: 'u-1' }];
        return [];
      });
      await service.receiveData('PYA8251300181', 'RTLOG',
        'time=2026-12-12 08:01:15\tpin=1001\tcardno=0\teventaddr=1\tevent=0\tinoutstatus=0\tverifytype=15\tindex=12', '102.213.71.242', tenantInfo);
      expect(attendanceService.processBiometricPunchesBatch).toHaveBeenCalledWith(tenantInfo.tenantId, [
        expect.objectContaining({ pin: '1001', deviceId: 'dev-1' }),
      ]);
    });
  });

  describe('employees deleted on the terminal', () => {
    beforeEach(() => {
      mockConnection.query.mockImplementation(async (sql: string) => {
        if (/FROM biometric_devices/.test(sql)) return [{ id: 'dev-1', serial_number: 'PYA8251300181', is_authorized: true }];
        return [];
      });
    });

    it('keeps the PINs of the answer to our user check, with the command it answers', async () => {
      const ack = await service.receiveData('PYA8251300181', 'tabledata', 'user uid=1\tpin=203\nuser uid=2\tpin=204', '1.2.3.4', tenantInfo, 'user', { cmdId: '555' });
      expect(ack).toBe('user=2');
      expect(devicesService.recordQueriedUsers).toHaveBeenCalledWith(tenantInfo.tenantId, 'PYA8251300181', '555', ['203', '204']);
    });

    it('does not take a user upload the terminal sent by itself for an answer', async () => {
      await service.receiveData('PYA8251300181', 'tabledata', 'user uid=1\tpin=203', '1.2.3.4', tenantInfo, 'user');
      expect(devicesService.recordQueriedUsers).not.toHaveBeenCalled();
    });

    it('saves a face enrolled on an access-control terminal (biodata upload) and acknowledges it', async () => {
      const ack = await service.receiveData('PYA8251300181', 'tabledata',
        'biodata pin=1\tno=0\tindex=0\tvalid=1\tduress=0\ttype=9\tmajorver=5\tminorver=8\tformat=0\ttmp=FACE==', '1.2.3.4', tenantInfo, 'biodata');
      expect(ack).toBe('biodata=1');
      expect(devicesService.saveBiometricTemplate).toHaveBeenCalledWith(tenantInfo.tenantId, 'PYA8251300181', '1', '0', 'face', 'FACE==',
        { type: 9, majorVer: '5', minorVer: '8', format: '0', index: '0' });
    });

    it('saves the enrollments answering our read of the terminal (querydata, tablename=biodata)', async () => {
      await service.receiveData('PYA8251300181', 'tabledata', 'biodata pin=4\tno=6\tindex=0\tvalid=1\ttype=1\ttmp=FP==', '1.2.3.4', tenantInfo, 'biodata', { cmdId: '777' });
      expect(devicesService.saveBiometricTemplate).toHaveBeenCalledWith(tenantInfo.tenantId, 'PYA8251300181', '4', '6', 'fingerprint', 'FP==',
        { type: 1, majorVer: null, minorVer: null, format: null, index: '0' });
      expect(devicesService.recordQueriedUsers).not.toHaveBeenCalled();
    });

    it('saves a fingerprint an attendance terminal reports in its operation log', async () => {
      await service.receiveData('PYA8251300181', 'OPERLOG', 'OPLOG 6\t0\t2026-12-21 07:15:00\t7\t6\t0\t0\nFP PIN=7\tFID=6\tSize=4\tValid=1\tTMP=AAAA', '1.2.3.4', tenantInfo);
      expect(devicesService.saveBiometricTemplate).toHaveBeenCalledWith(tenantInfo.tenantId, 'PYA8251300181', '7', '6', 'fingerprint', 'AAAA',
        { type: 1, majorVer: null, minorVer: null, format: null, index: null });
    });

    it('sends again a user an attendance terminal logs as deleted', async () => {
      await service.receiveData('PYA8251300181', 'OPERLOG', 'OPLOG 9\t0\t2026-12-13 10:00:00\t205\t0\t0\t0', '1.2.3.4', tenantInfo);
      expect(devicesService.resyncDeletedPins).toHaveBeenCalledWith(tenantInfo.tenantId, 'dev-1', ['205']);
    });
  });
});
