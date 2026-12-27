import * as crypto from 'crypto';
import { CallRegistry, MAX_CALL_MEMBERS, callSummary } from './call-registry';
import { callPreview } from './call-text';
import { iceServers } from './ice-servers';

/** Voice and video calls in chat: who is rung, who may talk to whom, and how a call ends. */
describe('Calls in chat', () => {
  let t = 1_000_000;
  let n = 0;
  const reg = () => new CallRegistry(() => t, () => `call-${++n}`);
  const direct = (r: CallRegistry, from = 'u1', to = 'u2') =>
    r.start({ tenantId: 'T', conversationId: 'c1', kind: 'video', userId: from, participants: [from, to], direct: true });

  it('rings the other person; answering starts the call and the talk time', () => {
    const r = reg();
    const s = direct(r);
    if ('error' in s) throw new Error(s.error);
    expect(s.call.invited).toEqual(['u2']);
    expect(s.call.state).toBe('ringing');
    t += 5000;
    const a = r.accept(s.call.id, 'T', 'u2');
    expect('call' in a && a.call.state).toBe('active');
    t += 192_000;
    const end = r.leave(s.call.id, 'T', 'u1');
    expect('ended' in end && end.ended).toBe('completed');
    expect(callSummary(s.call)).toBe('call:video:completed:192');
    expect(callPreview(callSummary(s.call))).toBe('📞 Video call · 3:12');
  });

  it('is missed when nobody answers, declined in a direct call, cancelled when the caller hangs up while it rings', () => {
    const r = reg();
    const a = direct(r);
    if ('error' in a) throw new Error();
    expect(r.timeout(a.call.id)?.ended).toBe('missed');
    expect(callPreview(callSummary(a.call))).toBe('📞 Missed video call');
    expect(r.timeout(a.call.id)).toBeNull();
    const b = direct(r);
    if ('error' in b) throw new Error();
    const d = r.decline(b.call.id, 'T', 'u2');
    expect('ended' in d && d.ended).toBe('declined');
    const c = direct(r);
    if ('error' in c) throw new Error();
    const l = r.leave(c.call.id, 'T', 'u1');
    expect('ended' in l && l.ended).toBe('cancelled');
  });

  it('is busy when you or the person you call is already in a call, and frees people when it ends', () => {
    const r = reg();
    const a = direct(r, 'u1', 'u2');
    if ('error' in a) throw new Error();
    r.accept(a.call.id, 'T', 'u2');
    expect(direct(r, 'u1', 'u3')).toEqual({ error: 'busy' });
    expect(direct(r, 'u3', 'u2')).toEqual({ error: 'busy' });
    r.leave(a.call.id, 'T', 'u2');
    expect('call' in direct(r, 'u3', 'u2')).toBe(true);
  });

  it('a group call goes on while two are in it; one person declining does not end it', () => {
    const r = reg();
    const s = r.start({ tenantId: 'T', conversationId: 'g1', kind: 'audio', userId: 'u1', participants: ['u1', 'u2', 'u3'], direct: false });
    if ('error' in s) throw new Error();
    const d = r.decline(s.call.id, 'T', 'u3');
    expect('ended' in d && d.ended).toBeNull();
    r.accept(s.call.id, 'T', 'u2');
    // u3 changes their mind and joins late.
    r.accept(s.call.id, 'T', 'u3');
    expect([...s.call.members].sort()).toEqual(['u1', 'u2', 'u3']);
    const l1 = r.leave(s.call.id, 'T', 'u1');
    expect('ended' in l1 && l1.ended).toBeNull();
    const l2 = r.leave(s.call.id, 'T', 'u2');
    expect('ended' in l2 && l2.ended).toBe('completed');
    // Everyone in a group declining is a missed call, not a declined one.
    const g = r.start({ tenantId: 'T', conversationId: 'g1', kind: 'audio', userId: 'u1', participants: ['u1', 'u2', 'u3'], direct: false });
    if ('error' in g) throw new Error();
    r.decline(g.call.id, 'T', 'u2');
    const last = r.decline(g.call.id, 'T', 'u3');
    expect('ended' in last && last.ended).toBe('missed');
  });

  it('passes media only between people in the same call, never across tenants or to outsiders', () => {
    const r = reg();
    const s = direct(r);
    if ('error' in s) throw new Error();
    // The caller may send the offer to the rung person before they answer.
    expect(r.canSignal(s.call.id, 'T', 'u1', 'u2')).toBe(true);
    expect(r.canSignal(s.call.id, 'T', 'u2', 'u1')).toBe(false);
    r.accept(s.call.id, 'T', 'u2');
    expect(r.canSignal(s.call.id, 'T', 'u2', 'u1')).toBe(true);
    expect(r.canSignal(s.call.id, 'T', 'u1', 'u9')).toBe(false);
    expect(r.canSignal(s.call.id, 'OTHER', 'u1', 'u2')).toBe(false);
    expect(r.accept(s.call.id, 'T', 'u9')).toEqual({ error: 'not_invited' });
    expect(r.accept(s.call.id, 'OTHER', 'u2')).toEqual({ error: 'not_found' });
  });

  it('refuses a call with nobody to call or more people than a mesh call carries', () => {
    const r = reg();
    expect(r.start({ tenantId: 'T', conversationId: 'c', kind: 'audio', userId: 'u1', participants: ['u1'], direct: true })).toEqual({ error: 'alone' });
    const many = Array.from({ length: MAX_CALL_MEMBERS + 1 }, (_, i) => `u${i}`);
    expect(r.start({ tenantId: 'T', conversationId: 'c', kind: 'audio', userId: 'u0', participants: many, direct: false })).toEqual({ error: 'too_many' });
  });

  it('gives STUN always and TURN with per-user credentials from the shared secret', () => {
    expect(iceServers({}, 'u1')).toEqual([{ urls: ['stun:stun.l.google.com:19302'] }]);
    const now = 1_700_000_000_000;
    const out = iceServers({ TURN_URLS: 'turn:turn.example.com:3478, turns:turn.example.com:5349', TURN_SECRET: 'test-secret' }, 'u1', now, 3600);
    const username = `${Math.floor(now / 1000) + 3600}:u1`;
    expect(out[1]).toEqual({
      urls: ['turn:turn.example.com:3478', 'turns:turn.example.com:5349'],
      username,
      credential: crypto.createHmac('sha1', 'test-secret').update(username).digest('base64'),
    });
    expect(iceServers({ TURN_URLS: 'turn:x', TURN_USERNAME: 'a', TURN_CREDENTIAL: 'b' }, 'u1')[1]).toEqual({ urls: ['turn:x'], username: 'a', credential: 'b' });
    // TURN without credentials is left out rather than sent broken.
    expect(iceServers({ TURN_URLS: 'turn:x' }, 'u1')).toHaveLength(1);
  });
});
