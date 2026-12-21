import { DEVICE_OFFLINE_AFTER_MS, biodataKind, effectiveDeviceStatus, parseEnrollments } from './enrollments';

describe('enrollments reported by a terminal', () => {
  it('reads an access-control terminal biodata upload (Security PUSH, lower-case keys, prefix on the line)', () => {
    const body = [
      'biodata pin=1\tno=0\tindex=0\tvalid=1\tduress=0\ttype=9\tmajorver=5\tminorver=8\tformat=0\ttmp=FACEDATA==',
      'biodata pin=2\tno=6\tindex=0\tvalid=1\tduress=0\ttype=1\tmajorver=10\tminorver=0\tformat=0\ttmp=FPDATA==',
      'biodata pin=3\tno=0\tindex=0\tvalid=1\tduress=0\ttype=8\tmajorver=1\tminorver=0\tformat=0\ttmp=PALM==',
    ].join('\r\n');
    expect(parseEnrollments('biodata', body)).toEqual([
      { pin: '1', fid: '0', kind: 'face', data: 'FACEDATA==' },
      { pin: '2', fid: '6', kind: 'fingerprint', data: 'FPDATA==' },
      { pin: '3', fid: '0', kind: 'palm', data: 'PALM==' },
    ]);
  });

  it('reads fingerprints and faces in an attendance terminal operation log, skipping the other lines', () => {
    const body = [
      'OPLOG 6\t0\t2026-12-21 07:15:00\t1\t6\t0\t0',
      'FP PIN=7\tFID=6\tSize=1464\tValid=1\tTMP=AAAA',
      'FACE PIN=7\tFID=0\tSIZE=2048\tVALID=1\tTMP=BBBB',
      'USER PIN=7\tName=Abebe\tPri=0',
      'BIODATA Pin=8\tNo=0\tIndex=0\tValid=1\tDuress=0\tType=9\tMajorVer=5\tMinorVer=8\tFormat=0\tTmp=CCCC',
    ].join('\n');
    expect(parseEnrollments('OPERLOG', body)).toEqual([
      { pin: '7', fid: '6', kind: 'fingerprint', data: 'AAAA' },
      { pin: '7', fid: '0', kind: 'face', data: 'BBBB' },
      { pin: '8', fid: '0', kind: 'face', data: 'CCCC' },
    ]);
  });

  it('reads table uploads without a prefix, and leaves out templates not valid, without data or of other kinds', () => {
    expect(parseEnrollments('BIODATA', 'PIN=101\tNo=0\tIndex=0\tValid=1\tDuress=0\tType=1\tTmp=mock')).toEqual([
      { pin: '101', fid: '0', kind: 'fingerprint', data: 'mock' },
    ]);
    expect(parseEnrollments('FACETEMP', 'PIN=5\tFID=0\tValid=1\tTMP=F')[0].kind).toBe('face');
    expect(parseEnrollments('biodata', 'biodata pin=1\tno=0\tvalid=0\ttype=1\ttmp=X')).toEqual([]);
    expect(parseEnrollments('biodata', 'biodata pin=1\tno=0\tvalid=1\ttype=1\ttmp=')).toEqual([]);
    expect(parseEnrollments('biodata', 'biodata pin=1\tno=0\tvalid=1\ttype=4\ttmp=IRIS')).toEqual([]);
    expect(parseEnrollments('ATTLOG', '101\t2026-10-18 09:00:00\t0\t1')).toEqual([]);
    expect(parseEnrollments('biodata', '')).toEqual([]);
  });

  it('knows the ZKTeco biodata types', () => {
    expect(['1', '2', '6', '8', '9', '4', undefined].map(biodataKind)).toEqual(['fingerprint', 'face', 'palm', 'palm', 'face', null, null]);
  });
});

describe('terminal status as shown', () => {
  const now = Date.parse('2026-12-21T07:30:00Z');
  const ago = (ms: number) => new Date(now - ms).toISOString();

  it('shows a pushing terminal that stopped checking in as Offline', () => {
    expect(effectiveDeviceStatus({ status: 'Online', protocol: 'adms', is_authorized: true, last_heartbeat_at: ago(30_000) }, now)).toBe('Online');
    expect(effectiveDeviceStatus({ status: 'Online', protocol: 'adms', is_authorized: true, last_heartbeat_at: ago(DEVICE_OFFLINE_AFTER_MS + 1000) }, now)).toBe('Offline');
    expect(effectiveDeviceStatus({ status: 'Online', protocol: 'adms', is_authorized: true, last_heartbeat_at: null }, now)).toBe('Offline');
    expect(effectiveDeviceStatus({ status: 'Online', protocol: null, is_authorized: true, last_heartbeat_at: ago(3_600_000) }, now)).toBe('Offline');
  });

  it('keeps other statuses, unauthorized terminals and terminals we connect to ourselves as stored', () => {
    expect(effectiveDeviceStatus({ status: 'pending_authorization', protocol: 'adms', is_authorized: false, last_heartbeat_at: null }, now)).toBe('pending_authorization');
    expect(effectiveDeviceStatus({ status: 'Error', protocol: 'adms', is_authorized: true, last_heartbeat_at: null }, now)).toBe('Error');
    expect(effectiveDeviceStatus({ status: 'Online', protocol: 'tcp', is_authorized: true, last_heartbeat_at: ago(3_600_000) }, now)).toBe('Online');
  });
});
