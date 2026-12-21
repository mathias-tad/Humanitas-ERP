/**
 * Device sync queue: what "Sync Users" sent to a biometric terminal and whether the terminal
 * accepted it. Commands go pending -> sent (collected on the terminal's next check-in) ->
 * completed / failed (the terminal's answer on /iclock/devicecmd). A new sync replaces what was
 * still waiting ("replaced").
 */

export type QueueState = 'waiting' | 'sent' | 'done' | 'failed' | 'not_queued';

export interface QueueCommand {
  user_id: string | null;
  command_type: string;
  status: string;
  return_code: number | null;
  created_at: string | Date;
  executed_at?: string | Date | null;
}

export interface QueueEmployee {
  user_id: string;
  full_name: string;
  biometric_pin: string | null;
}

export interface QueueItem {
  userId: string;
  fullName: string;
  biometricId: string | null;
  state: QueueState;
  reason: string | null;
  updatedAt: string | null;
}

/** Access schedule every access-control terminal needs before a user can open the door: time
 * zone 1, all day (00:00-23:59) every day. Same as the ZKTeco module in Tewos. */
export const ALL_DAY_TIMEZONE_COMMAND =
  'DATA UPDATE timezone TimezoneId=1' +
  ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => `\t${d}Time1=2359\t${d}Time2=0\t${d}Time3=0`).join('');

/** What a ZKTeco terminal's return code means. */
export function deviceReturnReason(code: number | null | undefined): string {
  switch (code) {
    case 0:
      return 'Accepted';
    case -1:
      return 'The terminal refused the command (wrong parameters)';
    case -2:
      return 'The data does not match what the terminal expects';
    case -3:
      return 'The terminal could not save it (storage error)';
    case -9:
    case -11:
    case -12:
      return 'The template is not valid for this terminal';
    case -10:
      return 'This user is not on the terminal';
    case -1001:
      return 'The terminal is full';
    case -1002:
      return 'This terminal does not support the command';
    case -1003:
      return 'The terminal timed out';
    default:
      return code === null || code === undefined ? 'No answer from the terminal' : `The terminal answered code ${code}`;
  }
}

const iso = (v: string | Date | null | undefined) => (v ? new Date(v).toISOString() : null);

/**
 * Asks an access-control terminal (Security PUSH) for every user it holds. It answers on
 * POST /iclock/querydata (one "user ... pin=.." line per user, possibly in several packets) and then
 * reports the number of users on /iclock/devicecmd. Employees we synced that are not in the answer
 * were deleted on the terminal and are sent again.
 */
export const CHECK_USERS_COMMAND = 'DATA QUERY tablename=user,fielddesc=*,filter=*';

/** How often an online terminal is checked for employees deleted on it, and the shortest gap between two checks. */
export const USER_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
export const USER_CHECK_MIN_GAP_MS = 10 * 60 * 1000;

/** User ids (PINs) in a terminal's user table upload: "user uid=1<TAB>pin=203<TAB>name=..". */
export function pinsFromUserTable(body: string): string[] {
  const pins: string[] = [];
  for (const line of String(body ?? '').split(/\r?\n/)) {
    const m = /(?:^|[\s\t])pin=([^\t\s]+)/i.exec(line);
    if (m && m[1]) pins.push(m[1].trim());
  }
  return [...new Set(pins)];
}

/**
 * Users deleted on an attendance terminal (PUSH 2.x operation log): "OPLOG 9<TAB>admin<TAB>time<TAB>pin".
 * Operation 9 = delete user.
 */
export function deletedPinsFromOperlog(body: string): string[] {
  const pins: string[] = [];
  for (const line of String(body ?? '').split(/\r?\n/)) {
    const parts = line.trim().split('\t');
    const head = /^OPLOG\s+(\d+)$/i.exec(parts[0] ?? '');
    if (head && head[1] === '9' && parts[3] && parts[3].trim() && parts[3].trim() !== '0') pins.push(parts[3].trim());
  }
  return [...new Set(pins)];
}

/**
 * Whether a check's answer can be trusted: the terminal said it holds [count] users and every one
 * of them reached us. A shorter answer (a lost packet) must not make anyone look deleted.
 */
export function checkAnswerComplete(reported: string[] | null | undefined, count: number): boolean {
  return count >= 0 && (reported ?? []).length >= count;
}

/** The employees synced to a terminal that its user table no longer has. */
export function missingFromDevice<T extends { biometric_pin: string | null }>(synced: T[], reported: string[]): T[] {
  const have = new Set(reported.map((p) => String(p).replace(/^0+(?=\d)/, '')));
  return synced.filter((e) => e.biometric_pin && !have.has(String(e.biometric_pin).replace(/^0+(?=\d)/, '')));
}

/** Last check of a terminal's users, for the sync queue. */
export function userCheckState(cmd: { status: string; return_code: number | null; missing_count?: number | null; created_at: string | Date; executed_at?: string | Date | null } | null | undefined) {
  if (!cmd) return null;
  const at = iso(cmd.executed_at ?? cmd.created_at);
  if (cmd.status === 'pending') return { state: 'waiting' as QueueState, at, missing: null, reason: null };
  if (cmd.status === 'sent') return { state: 'sent' as QueueState, at, missing: null, reason: null };
  if (cmd.status === 'failed') return { state: 'failed' as QueueState, at, missing: null, reason: deviceReturnReason(cmd.return_code) };
  if (cmd.status === 'completed') {
    const missing = cmd.missing_count ?? null;
    return { state: 'done' as QueueState, at, missing, reason: missing === null ? 'The answer was incomplete; checked again later' : null };
  }
  return null;
}

/** State of one employee on one terminal, from the latest sync of that employee. */
export function employeeQueueState(commands: QueueCommand[]): { state: QueueState; reason: string | null; updatedAt: string | null } {
  const live = commands.filter((c) => c.status !== 'replaced');
  if (live.length === 0) return { state: 'not_queued', reason: null, updatedAt: null };
  // The latest sync queues the user and the door permission together: look at that batch.
  const sorted = [...live].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const latest = new Date(sorted[0].created_at).getTime();
  const batch = sorted.filter((c) => latest - new Date(c.created_at).getTime() < 60_000);
  const updatedAt = iso(batch.map((c) => c.executed_at).filter(Boolean).sort().pop() ?? sorted[0].created_at);
  // Sent again because a check found the employee deleted on the terminal.
  const resent = batch.some((c) => c.command_type === 'RESYNC_USER');
  const failed = batch.find((c) => c.status === 'failed');
  if (failed) {
    const what = failed.command_type === 'AUTHORIZE_USER' ? 'Door permission' : failed.command_type === 'TIMEZONE' ? 'Access schedule' : 'User';
    return { state: 'failed', reason: `${what}: ${deviceReturnReason(failed.return_code)}`, updatedAt };
  }
  if (batch.every((c) => c.status === 'completed')) return { state: 'done', reason: resent ? 'Restored after it was deleted on the device' : null, updatedAt };
  const why = resent ? 'Deleted on the device: sending again' : null;
  if (batch.some((c) => c.status === 'pending')) return { state: 'waiting', reason: why, updatedAt };
  return { state: 'sent', reason: why, updatedAt };
}

export function summarizeSyncQueue(employees: QueueEmployee[], commands: QueueCommand[]) {
  const byUser = new Map<string, QueueCommand[]>();
  for (const c of commands) {
    // Templates have their own state (biometric_template_deliveries): an employee is on the
    // terminal once the user and the door permission are.
    if (!c.user_id || c.command_type === 'SYNC_TEMPLATE') continue;
    const list = byUser.get(c.user_id) ?? [];
    list.push(c);
    byUser.set(c.user_id, list);
  }
  const items: QueueItem[] = employees.map((e) => {
    const s = employeeQueueState(byUser.get(e.user_id) ?? []);
    return { userId: e.user_id, fullName: e.full_name, biometricId: e.biometric_pin, ...s };
  });
  const order: Record<QueueState, number> = { failed: 0, waiting: 1, sent: 2, done: 3, not_queued: 4 };
  items.sort((a, b) => order[a.state] - order[b.state] || a.fullName.localeCompare(b.fullName));

  const scheduleCmds = commands.filter((c) => !c.user_id && c.command_type === 'TIMEZONE');
  const schedule = scheduleCmds.length ? employeeQueueState([scheduleCmds.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0]]) : null;

  const count = (s: QueueState) => items.filter((i) => i.state === s).length;
  return {
    summary: { total: items.length, done: count('done'), failed: count('failed'), waiting: count('waiting'), sent: count('sent'), notQueued: count('not_queued') },
    schedule,
    items,
  };
}
