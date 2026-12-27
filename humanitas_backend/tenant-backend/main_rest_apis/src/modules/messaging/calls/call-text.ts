/** The chat list's preview of a call line (`call:<kind>:<reason>:<seconds>`). */
export function callPreview(summary: string): string {
  const [, kind, reason, secs] = String(summary).split(':');
  const what = kind === 'video' ? 'Video call' : 'Voice call';
  if (reason === 'missed') return `📞 Missed ${what.toLowerCase()}`;
  if (reason === 'declined') return `📞 ${what} declined`;
  if (reason === 'cancelled') return `📞 ${what} cancelled`;
  const s = Number(secs) || 0;
  return `📞 ${what} · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
