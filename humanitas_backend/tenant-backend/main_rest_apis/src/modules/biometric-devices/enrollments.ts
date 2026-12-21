/**
 * Fingerprints, faces and palms enrolled on a ZKTeco terminal, as the terminal reports them.
 * The same enrollment arrives in several shapes depending on the firmware:
 * - access-control terminals (Security PUSH, e.g. SpeedFace): POST cdata?table=tabledata&tablename=biodata,
 *   or the answer to our DATA QUERY tablename=biodata on /iclock/querydata:
 *     "biodata pin=1<TAB>no=0<TAB>index=0<TAB>valid=1<TAB>duress=0<TAB>type=9<TAB>majorver=5<TAB>...<TAB>tmp=..."
 * - attendance terminals (PUSH 2.x), inside the operation log (table=OPERLOG):
 *     "FP PIN=1<TAB>FID=6<TAB>Size=1464<TAB>Valid=1<TAB>TMP=..."     fingerprint
 *     "FACE PIN=1<TAB>FID=0<TAB>SIZE=2048<TAB>VALID=1<TAB>TMP=..."   face
 *     "BIODATA Pin=1<TAB>No=0<TAB>Index=0<TAB>Valid=1<TAB>Type=9<TAB>...<TAB>Tmp=..."
 * - older table uploads (table=BIODATA / TEMPLATEV10 / FACETEMP / BIOPHOTO) with or without the prefix.
 * Biodata type (ZKTeco): 1 fingerprint, 2 face (near-infrared), 6 palm print, 8 palm, 9 face (visible light);
 * other types (voice, iris, retina, finger vein) are not tracked.
 */

export type EnrollmentKind = 'fingerprint' | 'face' | 'palm';

export interface Enrollment {
  pin: string;
  /** Finger number / template index on the terminal. */
  fid: string;
  kind: EnrollmentKind;
  data: string;
  /** What another terminal needs to load it: ZKTeco biodata type, algorithm version, format, index. */
  type: number;
  majorVer: string | null;
  minorVer: string | null;
  format: string | null;
  index: string | null;
}

/** Biodata "type" -> what was enrolled. */
export function biodataKind(type: string | undefined): EnrollmentKind | null {
  switch (String(type ?? '').trim()) {
    case '1':
      return 'fingerprint';
    case '2':
    case '9':
      return 'face';
    case '6':
    case '8':
      return 'palm';
    default:
      return null;
  }
}

/** Kind given by the line prefix (or the table name) alone; null = read the type field. */
function kindOfSource(source: string): EnrollmentKind | 'by_type' | null {
  switch (source.toUpperCase()) {
    case 'FP':
    case 'FINGERTMP':
    case 'TEMPLATEV10':
    case 'TEMPLATE':
      return 'fingerprint';
    case 'FACE':
    case 'FACETEMP':
      return 'face';
    case 'BIODATA':
    case 'BIOPHOTO':
      return 'by_type';
    default:
      return null;
  }
}

/**
 * Enrollments in an upload. [table] is the upload's table (or tablename for tabledata), used when
 * the lines carry no prefix. Lines that are not enrollments (OPLOG, USER, attendance) are skipped,
 * as are templates marked not valid.
 */
export function parseEnrollments(table: string, body: string): Enrollment[] {
  const out: Enrollment[] = [];
  for (const raw of String(body ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split('\t');
    // "FP PIN=1" / "biodata pin=1": a word before the first key names what the line is.
    let source = table;
    const first = /^([A-Za-z0-9_]+)\s+(\S+=.*)$/.exec(parts[0]);
    if (first) {
      source = first[1];
      parts[0] = first[2];
    }
    const sourceKind = kindOfSource(source);
    if (!sourceKind) continue;
    const kv: Record<string, string> = {};
    for (const p of parts) {
      const eq = p.indexOf('=');
      if (eq > 0) kv[p.slice(0, eq).trim().toUpperCase()] = p.slice(eq + 1).trim();
    }
    const pin = kv['PIN'] || kv['USER_PIN'] || kv['ENROLLNUMBER'];
    if (!pin) continue;
    if (kv['VALID'] !== undefined && kv['VALID'] !== '1') continue;
    const kind = sourceKind === 'by_type' ? biodataKind(kv['TYPE']) : sourceKind;
    if (!kind) continue;
    const data = kv['TMP'] || kv['TEMPLATE'] || kv['DATA'] || kv['CONTENT'] || '';
    if (!data) continue;
    const fid = kv['FID'] || kv['FINGERID'] || kv['NO'] || kv['INDEX'] || '0';
    const type = /^\d+$/.test(kv['TYPE'] ?? '') ? Number(kv['TYPE']) : kind === 'fingerprint' ? 1 : kind === 'face' ? 2 : 8;
    out.push({
      pin, fid, kind, data, type,
      majorVer: kv['MAJORVER'] ?? null, minorVer: kv['MINORVER'] ?? null, format: kv['FORMAT'] ?? null,
      index: kv['NO'] !== undefined ? (kv['INDEX'] ?? null) : null,
    });
  }
  return out;
}

/** Table names (tabledata uploads and query answers) that carry enrollments. */
export const ENROLLMENT_TABLES = ['biodata', 'templatev10', 'fingertmp', 'facetemp', 'biophoto'];

/** Asks an access-control terminal for every enrollment it holds (answer on /iclock/querydata, tablename=biodata). */
export const READ_ENROLLMENTS_COMMAND = 'DATA QUERY tablename=biodata,fielddesc=*,filter=*';

/** A terminal that has not checked in for this long is offline, whatever was stored last. */
export const DEVICE_OFFLINE_AFTER_MS = 5 * 60 * 1000;

/**
 * The status to show: a terminal that pushes to us (ADMS) and was Online but has not checked in for
 * DEVICE_OFFLINE_AFTER_MS is Offline. Terminals we connect to ourselves keep the status we set.
 */
export function effectiveDeviceStatus(
  d: { status?: string | null; protocol?: string | null; is_authorized?: boolean | null; last_heartbeat_at?: string | Date | null },
  now = Date.now(),
): string {
  const status = String(d.status ?? '');
  if (!d.is_authorized || status.toLowerCase() !== 'online') return status;
  if (String(d.protocol ?? 'adms').toLowerCase() !== 'adms') return status;
  const seen = d.last_heartbeat_at ? new Date(d.last_heartbeat_at).getTime() : 0;
  return seen && now - seen <= DEVICE_OFFLINE_AFTER_MS ? status : 'Offline';
}

/** A command the terminal took is sent again when no answer came in this long... */
export const COMMAND_ANSWER_WAIT_MS = 10 * 60 * 1000;
/** ...up to this many times in all; then it fails with "No answer from the terminal". */
export const COMMAND_MAX_SENDS = 3;

/** A stored template, as biometric_templates holds it, ready to be sent to another terminal. */
export interface StoredTemplate {
  pin: string;
  finger_id: number | string;
  template_type: EnrollmentKind;
  template_data: string;
  biodata_type?: number | null;
  major_ver?: string | null;
  minor_ver?: string | null;
  template_format?: string | null;
  template_index?: number | string | null;
  /** 'acc' (access-control firmware) or 'att' (attendance firmware) of the terminal it was enrolled on. */
  source_device_type?: string | null;
}

/**
 * The command that loads a stored template on a terminal, or why it cannot be sent there.
 * Access-control terminals take "DATA UPDATE biodata"; attendance terminals take FINGERTMP for
 * fingerprints, FACE for near-infrared faces and BIODATA for the rest. A face or palm only works on
 * a terminal of the same kind as the one it was enrolled on (their algorithms differ); a fingerprint
 * goes everywhere. The terminal's answer (Return=) says whether it took it.
 */
export function templateCommand(t: StoredTemplate, target: { push_device_type?: string | null }): { content: string } | { skip: string } {
  const pin = String(t.pin ?? '').trim();
  const data = String(t.template_data ?? '').replace(/[\t\r\n]/g, '');
  if (!pin || !data) return { skip: 'Nothing to send' };
  const kind = t.template_type;
  const type = Number(t.biodata_type ?? (kind === 'fingerprint' ? 1 : kind === 'face' ? 2 : 8));
  const fid = String(t.finger_id ?? 0);
  const targetType = String(target.push_device_type ?? '').toLowerCase() === 'acc' ? 'acc' : 'att';
  const sourceType = t.source_device_type ? (String(t.source_device_type).toLowerCase() === 'acc' ? 'acc' : 'att') : null;
  const what = kind === 'fingerprint' ? 'fingerprint' : kind === 'face' ? 'face' : 'palm';
  if (kind !== 'fingerprint' && sourceType && sourceType !== targetType) {
    return { skip: `The ${what} was enrolled on a different kind of terminal: enroll it on this terminal` };
  }
  if (kind !== 'fingerprint' && !t.major_ver) {
    return { skip: `The ${what} was received before its version was recorded: enroll it again on any terminal` };
  }
  const major = t.major_ver ?? '10';
  const minor = t.minor_ver ?? '0';
  const format = t.template_format ?? '0';
  const index = String(t.template_index ?? 0);
  const biodata = (table: string) =>
    `DATA UPDATE ${table} Pin=${pin}\tNo=${fid}\tIndex=${index}\tValid=1\tDuress=0\tType=${type}\tMajorVer=${major}\tMinorVer=${minor}\tFormat=${format}\tTmp=${data}`;
  if (targetType === 'acc') return { content: biodata('biodata') };
  if (kind === 'fingerprint' && type === 1) return { content: `DATA UPDATE FINGERTMP PIN=${pin}\tFID=${fid}\tSize=${data.length}\tValid=1\tTMP=${data}` };
  if (kind === 'face' && type === 2) return { content: `DATA UPDATE FACE PIN=${pin}\tFID=${fid}\tSIZE=${data.length}\tVALID=1\tTMP=${data}` };
  return { content: biodata('BIODATA') };
}

/**
 * What a terminal can store, as it reports it: the biodata types it reads (1 fingerprint, 2 face
 * near-infrared, 9 face visible light, 6/8 palm...) and the algorithm version of each, keyed by type.
 */
export interface BioSupport {
  types: number[];
  versions: Record<string, string>;
}

const KIND_TYPES: Record<EnrollmentKind, number[]> = { fingerprint: [1], face: [2, 9], palm: [6, 8] };
const KIND_WORD: Record<EnrollmentKind, string> = { fingerprint: 'fingerprint', face: 'face', palm: 'palm' };

const on = (v: string | undefined) => v !== undefined && /^\s*1\s*$/.test(v);
const version = (v: string | undefined) => {
  const s = String(v ?? '').trim();
  return s && s !== '0' && !/^0+(\.0+)?$/.test(s) ? s : null;
};
const majorOf = (v: string | number | null | undefined) => String(v ?? '').trim().split('.')[0];

/**
 * Reads what a terminal can store from its own parameters: the Security PUSH registry and options
 * ("~DeviceName=..,MultiBioDataSupport=0:1:1:0:0:0:0:0:1:1,MultiBioVersion=0:10.0:5.8:..")
 * or an attendance terminal's answer to INFO ("FingerFunOn=1", "FaceFunOn=1", "FPVersion=10",
 * "FaceVersion=7", "PvFunOn=1"). Null when it says nothing about it.
 */
export function parseBioSupport(text: string): BioSupport | null {
  const kv: Record<string, string> = {};
  for (const part of String(text ?? '').split(/[,\r\n\t&]+/)) {
    const eq = part.indexOf('=');
    if (eq > 0) kv[part.slice(0, eq).trim().replace(/^~/, '').toUpperCase()] = part.slice(eq + 1).trim();
  }
  const versions: Record<string, string> = {};
  const multi = kv['MULTIBIODATASUPPORT'];
  if (multi && /^[01](:[01])*$/.test(multi)) {
    const types = multi.split(':').flatMap((f, i) => (f === '1' && i > 0 ? [i] : []));
    (kv['MULTIBIOVERSION'] ?? '').split(':').forEach((v, i) => {
      const ver = version(v);
      if (ver && types.includes(i)) versions[String(i)] = ver;
    });
    return { types, versions };
  }
  const types: number[] = [];
  const legacy: Array<[number, string, string]> = [[1, 'FINGERFUNON', 'FPVERSION'], [2, 'FACEFUNON', 'FACEVERSION'], [8, 'PVFUNON', 'PVVERSION']];
  let said = false;
  for (const [type, flag, ver] of legacy) {
    const v = version(kv[ver]);
    if (kv[flag] !== undefined || kv[ver] !== undefined) said = true;
    if (on(kv[flag]) || (kv[flag] === undefined && v)) {
      types.push(type);
      if (v) versions[String(type)] = v;
    }
  }
  return said ? { types, versions } : null;
}

/**
 * An attendance terminal's INFO on its command poll (getrequest?INFO=...):
 * "firmware,users,fingerprints,punches,IP,fingerprint version,face version,faces needed,faces,functions"
 * where functions is a row of flags, fingerprint first, then face ("101").
 */
export function bioSupportFromInfo(info: string | undefined | null): BioSupport | null {
  const parts = String(info ?? '').split(',').map((p) => p.trim());
  if (parts.length < 7) return null;
  const fpVer = version(parts[5]);
  const faceVer = version(parts[6]);
  const flags = parts[9] && /^[01]{2,}$/.test(parts[9]) ? parts[9] : null;
  const fp = flags ? flags[0] === '1' : !!fpVer;
  const face = flags ? flags[1] === '1' : !!faceVer;
  const types: number[] = [];
  const versions: Record<string, string> = {};
  if (fp) { types.push(1); if (fpVer) versions['1'] = fpVer; }
  if (face) { types.push(2); if (faceVer) versions['2'] = faceVer; }
  return { types, versions };
}

/** The kinds a terminal takes, from what it reports or what an administrator chose for it. Null = not known. */
export function terminalKinds(device: { bio_support?: BioSupport | null; bio_kinds?: string[] | null }): EnrollmentKind[] | null {
  if (Array.isArray(device.bio_kinds)) {
    return (['fingerprint', 'face', 'palm'] as EnrollmentKind[]).filter((k) => device.bio_kinds!.includes(k));
  }
  const s = device.bio_support;
  if (!s || !Array.isArray(s.types)) return null;
  return (['fingerprint', 'face', 'palm'] as EnrollmentKind[]).filter((k) => KIND_TYPES[k].some((t) => s.types.includes(t)));
}

/**
 * Whether a stored template can go to a terminal, from what the terminal can store:
 * - 'not_taken': the terminal has no reader for it (no face camera, no palm reader): nothing is sent or shown;
 * - skip: it reads that kind but not this one (a visible-light face on a near-infrared camera, another
 *   algorithm version): the employee enrolls it on that terminal;
 * - null: send it (also when the terminal has not said what it takes: its answer will tell).
 */
export function terminalTakes(
  t: StoredTemplate,
  device: { bio_support?: BioSupport | null; bio_kinds?: string[] | null },
): 'not_taken' | { skip: string } | null {
  const kind = t.template_type;
  const kinds = terminalKinds(device);
  if (kinds && !kinds.includes(kind)) return 'not_taken';
  const s = device.bio_support;
  if (!s || !Array.isArray(s.types)) return null;
  const what = KIND_WORD[kind];
  const type = t.biodata_type != null ? Number(t.biodata_type) : null;
  const read = KIND_TYPES[kind].filter((x) => s.types.includes(x));
  if (type != null && read.length && !read.includes(type)) {
    const reader = (x: number) => (x === 9 ? 'a visible-light camera' : x === 2 ? 'a near-infrared camera' : `reader type ${x}`);
    return kind === 'face'
      ? { skip: `The face was enrolled with ${reader(type)} and this terminal has ${reader(read[0])}: enroll it on this terminal` }
      : { skip: `The ${what} was enrolled with a different reader than this terminal has: enroll it on this terminal` };
  }
  const want = type != null ? s.versions?.[String(type)] : read.length === 1 ? s.versions?.[String(read[0])] : undefined;
  if (want && t.major_ver && majorOf(want) !== majorOf(t.major_ver)) {
    return { skip: `The ${what} was enrolled with version ${majorOf(t.major_ver)} and this terminal reads version ${majorOf(want)}: enroll it on this terminal` };
  }
  return null;
}

/** "Fingerprint, face and palm" for what a terminal takes; null when not known. */
export function terminalKindsLabel(kinds: EnrollmentKind[] | null): string | null {
  if (!kinds) return null;
  if (!kinds.length) return 'No fingerprint, face or palm';
  const words = kinds.map((k) => KIND_WORD[k]);
  const text = words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words[0];
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The command that asks an attendance terminal for its parameters (fingerprint/face support and versions). */
export const READ_INFO_COMMAND = 'INFO';
