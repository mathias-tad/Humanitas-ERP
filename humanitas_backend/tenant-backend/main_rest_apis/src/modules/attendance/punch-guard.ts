/**
 * Guard against accidental double punches: within this window after a punch (terminal, QR or app)
 * every further punch of the same person is rejected, so a double scan never clocks someone in and
 * out at once. The first punch is the one that counts.
 */
export const PUNCH_GUARD_MS = 5 * 60 * 1000;

/** Minutes and seconds left before the next punch is accepted, or null when it is accepted now. */
export function punchGuardWait(lastPunch: Date | string | null | undefined, now: Date): { minutes: number; seconds: number } | null {
  if (!lastPunch) return null;
  const last = new Date(lastPunch).getTime();
  if (Number.isNaN(last)) return null;
  const left = PUNCH_GUARD_MS - (now.getTime() - last);
  if (left <= 0 || now.getTime() < last) return null;
  const secs = Math.ceil(left / 1000);
  return { minutes: Math.floor(secs / 60), seconds: secs % 60 };
}
