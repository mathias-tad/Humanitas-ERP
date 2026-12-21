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
    out.push({ pin, fid, kind, data });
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
