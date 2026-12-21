import { AttendanceBiometricService, PunchNotLoggedError } from './attendance-biometric.service';
import { PUNCH_GUARD_MS, punchGuardWait } from './punch-guard';
import { deviceTimeInLine, deviceTimeToDate } from './attendance.helpers';

/** Terminal punches whose processing failed stay 'pending' in biometric_punch_logs and are processed again. */
describe('pending terminal punches', () => {
  const T = 'tenant-1';
  const punch = { userId: 'u-1', pin: '204', deviceSerialNumber: 'PYA8251300181', punchTime: new Date('2026-12-21T06:28:32Z') };

  function make(query: (sql: string, params?: unknown[]) => unknown) {
    const connection = { query: jest.fn(async (sql: string, params?: unknown[]) => query(sql, params)) };
    const db = { getTenantConnectionById: jest.fn(async () => connection) };
    const service = new AttendanceBiometricService(db as any, {} as any, {} as any);
    return { service, connection };
  }

  it('finishes a pending punch on its own log row instead of skipping it as a duplicate', async () => {
    const { service, connection } = make((sql) => {
      if (sql.includes('FROM biometric_punch_logs') && sql.includes('COALESCE(device_serial_number')) return [{ id: 'log-1', status: 'pending' }];
      // Stop right after the duplicate check: the 5-minute debounce finds a punch a minute earlier.
      if (sql.includes("status = 'processed'") && sql.includes('ORDER BY punch_time DESC')) return [{ id: 'log-0', punch_time: new Date('2026-12-21T06:27:32Z') }];
      return [];
    });
    const r = await service.processBiometricPunch(T, punch);
    expect(r.status).toBe('debounced');
    expect(r.logId).toBe('log-1');
    const sqls = connection.query.mock.calls.map(([s]) => s as string);
    expect(sqls.some((s) => s.includes('INSERT INTO biometric_punch_logs'))).toBe(false);
  });

  it('still skips a punch that was already processed', async () => {
    const { service } = make((sql) => (sql.includes('COALESCE(device_serial_number') ? [{ id: 'log-1', status: 'processed' }] : []));
    expect((await service.processBiometricPunch(T, punch)).status).toBe('duplicate_skipped');
  });

  it('sends every pending punch older than two minutes through processing again', async () => {
    const { service, connection } = make((sql) => {
      if (sql.includes("WHERE status = 'pending' AND user_id IS NOT NULL")) {
        return [
          { id: 'log-1', user_id: 'u-1', pin: '204', device_id: 'd-1', device_serial_number: 'PYA8251300181', punch_time: '2026-12-21T06:28:32Z', verify_method: 'biometric_adms', raw_payload: 'x', company_id: null, branch_id: null },
          { id: 'log-2', user_id: 'u-1', pin: '204', device_id: 'd-1', device_serial_number: 'PYA8251300181', punch_time: '2026-12-21T06:30:41Z', verify_method: 'biometric_adms', raw_payload: 'y', company_id: null, branch_id: null },
        ];
      }
      return [];
    });
    const seen: unknown[] = [];
    jest.spyOn(service, 'processBiometricPunch').mockImplementation(async (_t, p) => { seen.push(p.punchTime.toISOString()); return { status: 'processed' } as any; });
    const r = await service.retryPendingPunches(T);
    expect(r).toEqual({ retried: 2, done: 2 });
    expect(seen).toEqual(['2026-12-21T06:28:32.000Z', '2026-12-21T06:30:41.000Z']);
    expect(connection.query.mock.calls[0][1]).toEqual([2, 200]);
  });
});

describe('double-punch guard', () => {
  it('rejects a second punch within 5 minutes and tells how long to wait', () => {
    const inAt = new Date('2026-12-21T08:00:00Z');
    expect(punchGuardWait(inAt, new Date('2026-12-21T08:01:30Z'))).toEqual({ minutes: 3, seconds: 30 });
    expect(punchGuardWait(inAt, new Date(inAt.getTime() + PUNCH_GUARD_MS - 1))).toEqual({ minutes: 0, seconds: 1 });
    expect(punchGuardWait(inAt, new Date(inAt.getTime() + PUNCH_GUARD_MS))).toBeNull();
    expect(punchGuardWait(null, new Date())).toBeNull();
  });

  it('ignores a terminal punch within 5 minutes of a counted one, before or after it', async () => {
    const T = 'tenant-1';
    const calls: any[][] = [];
    const connection = {
      query: jest.fn(async (sql: string, params?: unknown[]) => {
        calls.push([sql, params]);
        if (sql.includes('INSERT INTO biometric_punch_logs')) return [{ id: 'log-new' }];
        // A punch synced late: the counted one is 2 minutes AFTER this one.
        if (sql.includes("status = 'processed'") && sql.includes('make_interval')) return [{ id: 'log-0', punch_time: new Date('2026-12-21T06:02:00Z') }];
        return [];
      }),
    };
    const service = new AttendanceBiometricService({ getTenantConnectionById: async () => connection } as any, {} as any, {} as any);
    const r = await service.processBiometricPunch(T, { userId: 'u-1', pin: '204', deviceSerialNumber: 'SN', punchTime: new Date('2026-12-21T06:00:00Z') });
    expect(r.status).toBe('debounced');
    const guard = calls.find(([q]) => q.includes("status = 'processed'") && q.includes('make_interval'))!;
    expect(guard[1]).toEqual(['u-1', 'log-new', new Date('2026-12-21T06:00:00Z'), 300]);
    expect(calls.some(([q, p]) => q.includes("SET status = 'debounced_duplicate'") && (p as unknown[])[0] === 'log-new')).toBe(true);
  });
});

describe('server or database down while a terminal uploads', () => {
  it('fails the upload when a punch could not be logged, so the terminal sends it again', async () => {
    const connection = { query: jest.fn(async () => { throw new Error('connect ECONNREFUSED'); }) };
    const service = new AttendanceBiometricService({ getTenantConnectionById: async () => connection } as any, {} as any, {} as any);
    await expect(service.processBiometricPunch('t', { userId: 'u-1', pin: '1', punchTime: new Date() })).rejects.toBeInstanceOf(PunchNotLoggedError);
    await expect(service.processBiometricPunchesBatch('t', [{ userId: 'u-1', pin: '1', punchTime: new Date() }])).rejects.toThrow(/send them again/);
  });

  it('acknowledges the upload when the punches are logged, even if processing one failed (retried later)', async () => {
    const connection = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('INSERT INTO biometric_punch_logs')) return [{ id: 'log-1' }];
        if (sql.includes('FROM shifts') || sql.includes('JOIN shifts')) throw new Error('column s.is_overnight does not exist');
        return [];
      }),
    };
    const service = new AttendanceBiometricService({ getTenantConnectionById: async () => connection } as any, {} as any, {} as any);
    const summary = await service.processBiometricPunchesBatch('t', [{ userId: 'u-1', pin: '1', punchTime: new Date() }]);
    expect(summary.errors).toBe(1);
  });
});

describe('forgot to clock out yesterday (QR or app)', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { AttendanceClockService } = require('./attendance-clock.service');

  function make(query: (sql: string, params?: unknown[]) => unknown) {
    const connection = { query: jest.fn(async (sql: string, params?: unknown[]) => query(sql, params)) };
    const service = new AttendanceClockService({ getTenantConnectionById: async () => connection } as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any);
    return { service, connection };
  }

  it('closes yesterday\'s open session as a missed clock-out instead of clocking it out today', async () => {
    const { service, connection } = make((sql) => {
      if (sql.includes("auto_close_reason = 'Stale open session auto-closed on next day clock-in'")) return [{ date: '2026-12-20' }];
      return [];
    });
    await expect(service.clockOut('t', 'u-1')).rejects.toThrow(/session of 2026-12-20 had no clock-out/);
    const open = connection.query.mock.calls.find(([q]: [string]) => q.includes('ORDER BY actual_in DESC LIMIT 1'));
    expect(open![0]).toContain('auto_closed_at IS NULL');
  });

  it('does not block clocking in today because of yesterday\'s open session', async () => {
    const { service, connection } = make((sql) => {
      if (sql.includes("auto_close_reason = 'Stale open session auto-closed on next day clock-in'")) return [{ date: '2026-12-20' }];
      // After the stale session is closed, nothing is open: the clock-in goes on (and stops later on the empty mocks).
      return [];
    });
    await service.clockIn('t', 'u-1').catch(() => undefined);
    const sqls = connection.query.mock.calls.map(([q]: [string]) => q);
    const close = sqls.findIndex((q: string) => q.includes('Stale open session auto-closed on next day clock-in'));
    const check = sqls.findIndex((q: string) => q.includes('actual_out IS NULL AND auto_closed_at IS NULL') && !q.includes('UPDATE'));
    expect(close).toBeGreaterThanOrEqual(0);
    expect(check).toBeGreaterThan(close);
  });
});

describe('terminal clock times', () => {
  it('reads the terminal time as the company wall clock', () => {
    expect(deviceTimeToDate('2026-12-21 13:42:19', 'Africa/Addis_Ababa').toISOString()).toBe('2026-12-21T10:42:19.000Z');
    expect(deviceTimeToDate('2026-12-21 13:42:19', 'UTC').toISOString()).toBe('2026-12-21T13:42:19.000Z');
    expect(deviceTimeToDate('2026-12-21 13:42:19', '').toISOString()).toBe('2026-12-21T13:42:19.000Z');
    expect(deviceTimeToDate('2026-07-01 08:00:00', 'Europe/Berlin').toISOString()).toBe('2026-07-01T06:00:00.000Z');
    expect(deviceTimeToDate('2026-12-21 13:42:19', 'Not/AZone').toISOString()).toBe('2026-12-21T13:42:19.000Z');
    expect(Number.isNaN(deviceTimeToDate('yesterday', 'UTC').getTime())).toBe(true);
  });

  it('finds the time in a raw terminal line', () => {
    expect(deviceTimeInLine('time=2026-12-21 13:42:19\tpin=203\tevent=0')).toBe('2026-12-21 13:42:19');
    expect(deviceTimeInLine('203\t2026-12-21 08:01:00\t0\t1')).toBe('2026-12-21 08:01:00');
    expect(deviceTimeInLine(null)).toBeNull();
  });
});
