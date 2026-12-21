import { DEVICE_OFFLINE_AFTER_MS, StoredTemplate, bioSupportFromInfo, biodataKind, effectiveDeviceStatus, parseBioSupport, parseEnrollments, templateCommand, terminalKinds, terminalKindsLabel, terminalTakes } from './enrollments';

describe('enrollments reported by a terminal', () => {
  it('reads an access-control terminal biodata upload (Security PUSH, lower-case keys, prefix on the line)', () => {
    const body = [
      'biodata pin=1\tno=0\tindex=0\tvalid=1\tduress=0\ttype=9\tmajorver=5\tminorver=8\tformat=0\ttmp=FACEDATA==',
      'biodata pin=2\tno=6\tindex=0\tvalid=1\tduress=0\ttype=1\tmajorver=10\tminorver=0\tformat=0\ttmp=FPDATA==',
      'biodata pin=3\tno=0\tindex=0\tvalid=1\tduress=0\ttype=8\tmajorver=1\tminorver=0\tformat=0\ttmp=PALM==',
    ].join('\r\n');
    expect(parseEnrollments('biodata', body)).toEqual([
      { pin: '1', fid: '0', kind: 'face', data: 'FACEDATA==', type: 9, majorVer: '5', minorVer: '8', format: '0', index: '0' },
      { pin: '2', fid: '6', kind: 'fingerprint', data: 'FPDATA==', type: 1, majorVer: '10', minorVer: '0', format: '0', index: '0' },
      { pin: '3', fid: '0', kind: 'palm', data: 'PALM==', type: 8, majorVer: '1', minorVer: '0', format: '0', index: '0' },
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
      { pin: '7', fid: '6', kind: 'fingerprint', data: 'AAAA', type: 1, majorVer: null, minorVer: null, format: null, index: null },
      { pin: '7', fid: '0', kind: 'face', data: 'BBBB', type: 2, majorVer: null, minorVer: null, format: null, index: null },
      { pin: '8', fid: '0', kind: 'face', data: 'CCCC', type: 9, majorVer: '5', minorVer: '8', format: '0', index: '0' },
    ]);
  });

  it('reads table uploads without a prefix, and leaves out templates not valid, without data or of other kinds', () => {
    expect(parseEnrollments('BIODATA', 'PIN=101\tNo=0\tIndex=0\tValid=1\tDuress=0\tType=1\tTmp=mock')).toEqual([
      { pin: '101', fid: '0', kind: 'fingerprint', data: 'mock', type: 1, majorVer: null, minorVer: null, format: null, index: '0' },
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

describe('templates sent to other terminals', () => {
  const fp = { pin: '204', finger_id: 6, template_type: 'fingerprint' as const, template_data: 'FPDATA==', biodata_type: 1, major_ver: '10', minor_ver: '0', template_format: '0', template_index: 0, source_device_type: 'acc' };
  const face = { pin: '204', finger_id: 0, template_type: 'face' as const, template_data: 'FACE==', biodata_type: 9, major_ver: '5', minor_ver: '8', template_format: '0', template_index: 0, source_device_type: 'acc' };

  it('loads a template on an access-control terminal as biodata', () => {
    expect(templateCommand(face, { push_device_type: 'acc' })).toEqual({
      content: 'DATA UPDATE biodata Pin=204\tNo=0\tIndex=0\tValid=1\tDuress=0\tType=9\tMajorVer=5\tMinorVer=8\tFormat=0\tTmp=FACE==',
    });
  });

  it('loads a fingerprint on an attendance terminal as FINGERTMP, and a near-infrared face as FACE', () => {
    expect(templateCommand(fp, { push_device_type: 'att' })).toEqual({ content: 'DATA UPDATE FINGERTMP PIN=204\tFID=6\tSize=8\tValid=1\tTMP=FPDATA==' });
    const nir = { ...face, biodata_type: 2, source_device_type: 'att' };
    expect(templateCommand(nir, { push_device_type: null })).toEqual({ content: 'DATA UPDATE FACE PIN=204\tFID=0\tSIZE=6\tVALID=1\tTMP=FACE==' });
  });

  it('does not send a face or palm to another kind of terminal, nor one without its version; fingerprints go everywhere', () => {
    expect(templateCommand(face, { push_device_type: 'att' })).toEqual({ skip: 'The face was enrolled on a different kind of terminal: enroll it on this terminal' });
    expect(templateCommand({ ...face, major_ver: null }, { push_device_type: 'acc' })).toEqual({ skip: 'The face was received before its version was recorded: enroll it again on any terminal' });
    expect('content' in templateCommand({ ...fp, source_device_type: 'att', major_ver: null }, { push_device_type: 'acc' })).toBe(true);
    expect(templateCommand({ ...fp, template_data: '' }, { push_device_type: 'acc' })).toEqual({ skip: 'Nothing to send' });
  });

  it('never lets a template break the command line', () => {
    const r = templateCommand({ ...fp, template_data: 'AB\tCD\nEF' }, { push_device_type: 'acc' }) as { content: string };
    expect(r.content.endsWith('Tmp=ABCDEF')).toBe(true);
  });
});

describe('what each terminal can store', () => {
  const fp = (over: Partial<StoredTemplate> = {}): StoredTemplate => ({ pin: '204', finger_id: 6, template_type: 'fingerprint', template_data: 'FP==', biodata_type: 1, major_ver: '12', ...over });
  const face = (over: Partial<StoredTemplate> = {}): StoredTemplate => ({ pin: '204', finger_id: 0, template_type: 'face', template_data: 'FACE==', biodata_type: 9, major_ver: '5', ...over });
  const palm = (over: Partial<StoredTemplate> = {}): StoredTemplate => ({ pin: '204', finger_id: 0, template_type: 'palm', template_data: 'PALM==', biodata_type: 8, major_ver: '1', ...over });

  it('reads an access-control terminal registry (MultiBioDataSupport / MultiBioVersion)', () => {
    const body = '~DeviceName=SpeedFace-V5L,FirmVer=ZAM180,MultiBioDataSupport=0:1:0:0:0:0:0:0:1:1,MultiBioVersion=0:12.0:0:0:0:0:0:0:1.0:5.8,~MaxUserCount=10000';
    expect(parseBioSupport(body)).toEqual({ types: [1, 8, 9], versions: { '1': '12.0', '8': '1.0', '9': '5.8' } });
  });

  it("reads an attendance terminal's INFO answer (FingerFunOn / FaceFunOn / versions)", () => {
    const body = 'ID=12&Return=0&CMD=INFO\n~DeviceName=K40\nFPVersion=10\nFingerFunOn=1\nFaceFunOn=0\nFaceVersion=0\n';
    expect(parseBioSupport(body)).toEqual({ types: [1], versions: { '1': '10' } });
    expect(parseBioSupport('FingerFunOn=1\nFaceFunOn=1\nFPVersion=10\nFaceVersion=7\nPvFunOn=1')).toEqual({ types: [1, 2, 8], versions: { '1': '10', '2': '7' } });
    expect(parseBioSupport('~DeviceName=X,FirmVer=1')).toBeNull();
  });

  it('reads the INFO an attendance terminal adds to its command poll', () => {
    expect(bioSupportFromInfo('Ver 8.0.4.2,15,1,262,192.168.1.201,10,7,15,0,111')).toEqual({ types: [1, 2], versions: { '1': '10', '2': '7' } });
    expect(bioSupportFromInfo('Ver 6.60,15,1,262,192.168.1.201,10,0,0,0,100')).toEqual({ types: [1], versions: { '1': '10' } });
    expect(bioSupportFromInfo('Ver 6.60,15,1,262,192.168.1.201,0,7')).toEqual({ types: [2], versions: { '2': '7' } });
    expect(bioSupportFromInfo('Ver 6.60')).toBeNull();
  });

  it('sends nothing a terminal cannot store, and everything while it has not said', () => {
    const fingerOnly = { bio_support: { types: [1], versions: { '1': '12.0' } } };
    expect(terminalTakes(face(), fingerOnly)).toBe('not_taken');
    expect(terminalTakes(palm(), fingerOnly)).toBe('not_taken');
    expect(terminalTakes(fp(), fingerOnly)).toBeNull();
    const all = { bio_support: { types: [1, 8, 9], versions: { '1': '12.0', '8': '1.0', '9': '5.8' } } };
    expect([fp(), face(), palm()].map((t) => terminalTakes(t, all))).toEqual([null, null, null]);
    expect(terminalTakes(face(), {})).toBeNull();
  });

  it('a terminal that reads the kind but not this one: enroll it there', () => {
    const nir = { bio_support: { types: [1, 2], versions: { '1': '10', '2': '7' } } };
    expect(terminalTakes(face(), nir)).toEqual({ skip: 'The face was enrolled with a visible-light camera and this terminal has a near-infrared camera: enroll it on this terminal' });
    expect(terminalTakes(fp(), nir)).toEqual({ skip: 'The fingerprint was enrolled with version 12 and this terminal reads version 10: enroll it on this terminal' });
    expect(terminalTakes(fp({ major_ver: '10' }), nir)).toBeNull();
    expect(terminalTakes(fp({ major_ver: null }), nir)).toBeNull();
  });

  it('what an administrator chose for the terminal wins over what it reports', () => {
    const device = { bio_support: { types: [1, 9], versions: {} }, bio_kinds: ['fingerprint'] };
    expect(terminalTakes(face(), device)).toBe('not_taken');
    expect(terminalKinds(device)).toEqual(['fingerprint']);
    expect(terminalKinds({ bio_kinds: ['face', 'palm'] })).toEqual(['face', 'palm']);
    expect(terminalTakes(palm(), { bio_kinds: ['face', 'palm'] })).toBeNull();
    expect(terminalKinds({})).toBeNull();
  });

  it('says what a terminal takes in words', () => {
    expect(terminalKindsLabel(['fingerprint', 'face', 'palm'])).toBe('Fingerprint, face and palm');
    expect(terminalKindsLabel(['face'])).toBe('Face');
    expect(terminalKindsLabel([])).toBe('No fingerprint, face or palm');
    expect(terminalKindsLabel(null)).toBeNull();
  });
});
