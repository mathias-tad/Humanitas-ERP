import {
  ALL_DAY_TIMEZONE_COMMAND, checkAnswerComplete, deletedPinsFromOperlog, deviceReturnReason, employeeQueueState, missingFromDevice, pinsFromUserTable,
  summarizeSyncQueue, userCheckState,
} from './sync-queue';

const at = (s: number) => new Date(Date.UTC(2026, 11, 13, 8, 0, s)).toISOString();

describe('device sync queue', () => {
  it('reads an employee as done, failed (with the reason), sent or waiting from the latest sync', () => {
    expect(employeeQueueState([
      { user_id: 'u1', command_type: 'SYNC_USER', status: 'completed', return_code: 0, created_at: at(0), executed_at: at(9) },
      { user_id: 'u1', command_type: 'AUTHORIZE_USER', status: 'completed', return_code: 0, created_at: at(0), executed_at: at(10) },
    ])).toEqual({ state: 'done', reason: null, updatedAt: at(10) });

    expect(employeeQueueState([
      { user_id: 'u1', command_type: 'SYNC_USER', status: 'completed', return_code: 0, created_at: at(0) },
      { user_id: 'u1', command_type: 'AUTHORIZE_USER', status: 'failed', return_code: -1002, created_at: at(0) },
    ])).toEqual(expect.objectContaining({ state: 'failed', reason: 'Door permission: This terminal does not support the command' }));

    expect(employeeQueueState([{ user_id: 'u1', command_type: 'SYNC_USER', status: 'sent', return_code: null, created_at: at(0) }]).state).toBe('sent');
    expect(employeeQueueState([{ user_id: 'u1', command_type: 'SYNC_USER', status: 'pending', return_code: null, created_at: at(0) }]).state).toBe('waiting');
    expect(employeeQueueState([{ user_id: 'u1', command_type: 'SYNC_USER', status: 'replaced', return_code: null, created_at: at(0) }]).state).toBe('not_queued');
  });

  it('looks only at the latest sync: an old failure does not hide a later success', () => {
    const later = new Date(Date.UTC(2026, 11, 13, 9, 0, 0)).toISOString();
    expect(employeeQueueState([
      { user_id: 'u1', command_type: 'SYNC_USER', status: 'failed', return_code: -3, created_at: at(0) },
      { user_id: 'u1', command_type: 'SYNC_USER', status: 'completed', return_code: 0, created_at: later },
      { user_id: 'u1', command_type: 'AUTHORIZE_USER', status: 'completed', return_code: 0, created_at: later },
    ]).state).toBe('done');
  });

  it('summarises a terminal: failed first, counts, and the access schedule', () => {
    const q = summarizeSyncQueue(
      [
        { user_id: 'u1', full_name: 'Abebe', biometric_pin: '1' },
        { user_id: 'u2', full_name: 'Sara', biometric_pin: '2' },
        { user_id: 'u3', full_name: 'Kebede', biometric_pin: '3' },
      ],
      [
        { user_id: null, command_type: 'TIMEZONE', status: 'completed', return_code: 0, created_at: at(0) },
        { user_id: 'u1', command_type: 'SYNC_USER', status: 'completed', return_code: 0, created_at: at(1) },
        { user_id: 'u1', command_type: 'AUTHORIZE_USER', status: 'completed', return_code: 0, created_at: at(1) },
        { user_id: 'u2', command_type: 'SYNC_USER', status: 'failed', return_code: -1001, created_at: at(1) },
        { user_id: 'u2', command_type: 'AUTHORIZE_USER', status: 'sent', return_code: null, created_at: at(1) },
      ],
    );
    expect(q.summary).toEqual({ total: 3, done: 1, failed: 1, waiting: 0, sent: 0, notQueued: 1 });
    expect(q.items.map((i) => [i.fullName, i.state])).toEqual([['Sara', 'failed'], ['Abebe', 'done'], ['Kebede', 'not_queued']]);
    expect(q.items[0].reason).toBe('User: The terminal is full');
    expect(q.schedule?.state).toBe('done');
  });

  it('gives the all-day access schedule for every day and explains return codes', () => {
    expect(ALL_DAY_TIMEZONE_COMMAND.startsWith('DATA UPDATE timezone TimezoneId=1\tSunTime1=2359')).toBe(true);
    expect(ALL_DAY_TIMEZONE_COMMAND.match(/Time1=2359/g)).toHaveLength(7);
    expect(deviceReturnReason(0)).toBe('Accepted');
    expect(deviceReturnReason(null)).toBe('No answer from the terminal');
    expect(deviceReturnReason(-77)).toBe('The terminal answered code -77');
  });

  describe('employees deleted on the device', () => {
    it('reads the PINs of a Security PUSH user table answer', () => {
      const body = 'user uid=1\tcardno=\tpin=203\tpassword=\tgroup=1\tname=Abebe\r\nuser uid=2\tcardno=123\tpin=204\tname=Sara\n\n';
      expect(pinsFromUserTable(body)).toEqual(['203', '204']);
      expect(pinsFromUserTable('')).toEqual([]);
    });

    it('finds the synced employees the device no longer has (leading zeros ignored)', () => {
      const synced = [{ user_id: 'a', biometric_pin: '203' }, { user_id: 'b', biometric_pin: '204' }, { user_id: 'c', biometric_pin: '7' }];
      expect(missingFromDevice(synced, ['203', '007']).map((e) => e.user_id)).toEqual(['b']);
    });

    it('trusts only a complete answer, so a lost packet never re-sends everyone', () => {
      expect(checkAnswerComplete(['1', '2'], 2)).toBe(true);
      expect(checkAnswerComplete(['1'], 2)).toBe(false);
      expect(checkAnswerComplete([], 0)).toBe(true);
      expect(checkAnswerComplete(null, -1)).toBe(false);
    });

    it('reads users deleted on an attendance device from its operation log', () => {
      expect(deletedPinsFromOperlog('OPLOG 9\t0\t2026-12-13 10:00:00\t205\t0\t0\t0\nOPLOG 4\t0\t2026-12-13 10:00:01\t0\t0\t0\t0')).toEqual(['205']);
    });

    it('says why an employee is sent again, and what the last check found', () => {
      const resent = [
        { user_id: 'u', command_type: 'RESYNC_USER', status: 'pending', return_code: null, created_at: at(0) },
        { user_id: 'u', command_type: 'AUTHORIZE_USER', status: 'pending', return_code: null, created_at: at(0) },
      ];
      expect(employeeQueueState(resent)).toEqual(expect.objectContaining({ state: 'waiting', reason: 'Deleted on the device: sending again' }));
      expect(employeeQueueState(resent.map((c) => ({ ...c, status: 'completed', return_code: 0 })))).toEqual(
        expect.objectContaining({ state: 'done', reason: 'Restored after it was deleted on the device' }));
      expect(userCheckState({ status: 'completed', return_code: 12, missing_count: 1, created_at: at(0), executed_at: at(5) }))
        .toEqual({ state: 'done', at: at(5), missing: 1, reason: null });
      expect(userCheckState({ status: 'completed', return_code: 12, missing_count: null, created_at: at(0) })?.reason).toMatch(/incomplete/);
      expect(userCheckState(null)).toBeNull();
    });
  });
});
