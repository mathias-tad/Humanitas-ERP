/**
 * Calls in chat: the line a finished call leaves in the conversation is
 * `call:<audio|video>:<missed|declined|cancelled|completed>:<seconds>`.
 */
export interface CallLine { kind: 'audio' | 'video'; reason: 'missed' | 'declined' | 'cancelled' | 'completed'; seconds: number }

export function parseCallLine(content: string | null | undefined): CallLine | null {
  const [tag, kind, reason, secs] = String(content ?? '').split(':');
  if (tag !== 'call' || (kind !== 'audio' && kind !== 'video')) return null;
  if (!['missed', 'declined', 'cancelled', 'completed'].includes(reason)) return null;
  return { kind, reason: reason as CallLine['reason'], seconds: Math.max(0, Number(secs) || 0) };
}

/** 192 → "3:12"; 3725 → "1:02:05". */
export function callClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

/** "Missed video call", "Voice call · 3:12" — from the reader's side ("You missed" is not known). */
export function callLineText(line: CallLine): string {
  const what = line.kind === 'video' ? 'Video call' : 'Voice call';
  if (line.reason === 'missed') return `Missed ${what.toLowerCase()}`;
  if (line.reason === 'declined') return `${what} declined`;
  if (line.reason === 'cancelled') return `${what} cancelled`;
  return `${what} · ${callClock(line.seconds)}`;
}

/** Why a call could not start, in words. */
export const CALL_ERRORS: Record<string, string> = {
  busy: 'Already in a call',
  alone: 'There is nobody else in this conversation to call',
  too_many: 'Group calls take up to 8 people',
  not_in_channels: 'Calls are for direct chats and groups, not channels',
  forbidden: 'You are not in this conversation',
  not_found: 'That call has ended',
  ended: 'That call has ended',
  not_invited: 'You were not called in this call',
  unavailable: 'Calls are not available right now; try again',
};
