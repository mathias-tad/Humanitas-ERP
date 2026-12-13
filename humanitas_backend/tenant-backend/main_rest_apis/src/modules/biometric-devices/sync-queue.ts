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

/** State of one employee on one terminal, from the latest sync of that employee. */
export function employeeQueueState(commands: QueueCommand[]): { state: QueueState; reason: string | null; updatedAt: string | null } {
  const live = commands.filter((c) => c.status !== 'replaced');
  if (live.length === 0) return { state: 'not_queued', reason: null, updatedAt: null };
  // The latest sync queues the user and the door permission together: look at that batch.
  const sorted = [...live].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const latest = new Date(sorted[0].created_at).getTime();
  const batch = sorted.filter((c) => latest - new Date(c.created_at).getTime() < 60_000);
  const updatedAt = iso(batch.map((c) => c.executed_at).filter(Boolean).sort().pop() ?? sorted[0].created_at);
  const failed = batch.find((c) => c.status === 'failed');
  if (failed) {
    const what = failed.command_type === 'AUTHORIZE_USER' ? 'Door permission' : failed.command_type === 'TIMEZONE' ? 'Access schedule' : 'User';
    return { state: 'failed', reason: `${what}: ${deviceReturnReason(failed.return_code)}`, updatedAt };
  }
  if (batch.every((c) => c.status === 'completed')) return { state: 'done', reason: null, updatedAt };
  if (batch.some((c) => c.status === 'pending')) return { state: 'waiting', reason: null, updatedAt };
  return { state: 'sent', reason: null, updatedAt };
}

export function summarizeSyncQueue(employees: QueueEmployee[], commands: QueueCommand[]) {
  const byUser = new Map<string, QueueCommand[]>();
  for (const c of commands) {
    if (!c.user_id) continue;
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
