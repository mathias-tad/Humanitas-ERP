import * as crypto from 'crypto';
import { UnauthorizedException } from '@nestjs/common';
import { CallRegistry } from './call-registry';
import { CallsV2Service } from './calls-v2.service';
import { MessagingGateway } from '../messaging.gateway';

describe('Chat Calls §31 v2 (host controls, hand raise, reactions, guest links, history, meetings)', () => {
  it('supports raise hand, host lock, and host remove in CallRegistry', () => {
    const reg = new CallRegistry(() => 1000, () => 'call-1');
    const started = reg.start({
      tenantId: 'T',
      conversationId: 'c1',
      kind: 'audio',
      userId: 'u1',
      participants: ['u1', 'u2', 'u3'],
      direct: false,
      sourceModel: 'crm_lead',
      sourceId: 'lead-1',
      e2ee: true,
    });
    expect('call' in started).toBe(true);
    if (!('call' in started)) return;

    reg.accept('call-1', 'T', 'u2');
    const hand = reg.setHand('call-1', 'T', 'u2', true);
    expect('call' in hand && hand.call.hands.has('u2')).toBe(true);

    // Non-host cannot lock
    expect(reg.setLocked('call-1', 'T', 'u2', true)).toEqual({ error: 'not_host' });
    expect('call' in reg.setLocked('call-1', 'T', 'u1', true)).toBe(true);
    // Locked call rejects new joins
    expect(reg.accept('call-1', 'T', 'u3')).toEqual({ error: 'locked' });

    // Host removes u2 -> ends group call since only u1 remains
    const removed = reg.removeMember('call-1', 'T', 'u1', 'u2');
    expect('ended' in removed && removed.ended).toBe('completed');
  });

  it('broadcasts hand raise, reaction, and host mute_all over MessagingGateway', async () => {
    const sent: Array<{ room: string; event: string; data: any }> = [];
    const ds = {
      query: jest.fn(async (sql: string) => {
        if (/SELECT type FROM conversations/.test(sql)) return [{ type: 'group' }];
        if (/FROM conversation_participants/.test(sql)) return [{ user_id: 'u1' }, { user_id: 'u2' }];
        if (/SELECT full_name FROM users/.test(sql)) return [{ full_name: 'Host' }];
        return [];
      }),
    };
    const gw = new MessagingGateway(
      {} as never,
      {} as never,
      { getTenantConnectionById: jest.fn(async () => ds) } as never,
      { get: jest.fn(() => undefined) } as never,
    );
    gw.server = {
      to: (room: string) => ({ emit: (event: string, data: any) => sent.push({ room, event, data }) }),
      in: () => ({ fetchSockets: async () => [] }),
    } as never;
    const sock = (userId: string) => ({ id: `s-${userId}`, data: { userId, tenantId: 'T' } }) as never;

    const started: any = await gw.handleCallStart(sock('u1'), {
      conversationId: 'c1',
      kind: 'audio',
      sourceModel: 'sale_order',
      sourceId: 'so-1',
    });
    await gw.handleCallAccept(sock('u2'), { callId: started.call.id });

    gw.handleCallHand(sock('u2'), { callId: started.call.id, raised: true });
    expect(sent.find((s) => s.event === 'call:hand')?.data.raised).toBe(true);

    gw.handleCallReaction(sock('u2'), { callId: started.call.id, emoji: '👍' });
    expect(sent.find((s) => s.event === 'call:reaction')?.data.emoji).toBe('👍');

    gw.handleCallHost(sock('u1'), { callId: started.call.id, action: 'mute_all' });
    expect(sent.find((s) => s.event === 'call:host_mute')?.room).toBe('user:T:u2');
  });

  it('creates guest invite links with optional PIN and verifies PIN on lobby join', async () => {
    const token = 'tok-123';
    const pinHash = crypto.createHash('sha256').update(`guest:${token}:4321`).digest('hex');
    const emit = jest.fn();
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('FROM call_guest_links WHERE token')) {
        return [{
          id: 'gl-1',
          token,
          pin_hash: pinHash,
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
          is_active: true,
          created_by: 'u1',
          call_id: 'call-1',
        }];
      }
      if (sql.includes('INSERT INTO call_guest_links')) {
        return [{ id: 'gl-1', token, requires_pin: true, expires_at: new Date().toISOString() }];
      }
      return [];
    });
    const svc = new CallsV2Service(
      { getTenantConnectionById: async () => ({ query }) } as any,
      { server: { to: () => ({ emit }) } } as any,
    );

    await expect(svc.joinPublicGuestLobby('T', token, { display_name: 'Guest', pin: '0000' })).rejects.toThrow(
      UnauthorizedException,
    );
    const joined = await svc.joinPublicGuestLobby('T', token, { display_name: 'Guest', pin: '4321' });
    expect(joined.lobby).toBe(true);
    expect(emit).toHaveBeenCalledWith('call:lobby', expect.objectContaining({ displayName: 'Guest' }));
  });

  it('admits a guest into an active call and notifies both guest and peers', async () => {
    const sent: Array<{ room: string; event: string; data: any }> = [];
    const ds = {
      query: jest.fn(async (sql: string) => {
        if (/SELECT type FROM conversations/.test(sql)) return [{ type: 'group' }];
        if (/FROM conversation_participants/.test(sql)) return [{ user_id: 'u1' }, { user_id: 'u2' }];
        if (/SELECT full_name FROM users/.test(sql)) return [{ full_name: 'Host' }];
        return [];
      }),
    };
    const gw = new MessagingGateway(
      {} as never,
      {} as never,
      { getTenantConnectionById: jest.fn(async () => ds) } as never,
      { get: jest.fn(() => undefined) } as never,
    );
    gw.server = {
      to: (room: string) => ({ emit: (event: string, data: any) => sent.push({ room, event, data }) }),
      in: () => ({ fetchSockets: async () => [] }),
    } as never;
    const sock = (userId: string) => ({ id: `s-${userId}`, data: { userId, tenantId: 'T' } }) as never;

    const started: any = await gw.handleCallStart(sock('u1'), { conversationId: 'c1', kind: 'video' });
    const res = gw.handleLobbyAdmit(sock('u1'), { callId: started.call.id, guestId: 'guest-1', admit: true });
    expect(res).toEqual({ ok: true });
    expect(gw.calls.get(started.call.id)?.members.has('guest-1')).toBe(true);
    expect(sent.find((s) => s.room === 'user:T:guest-1' && s.event === 'call:lobby_decision')?.data.admitted).toBe(true);
    expect(sent.find((s) => s.room === 'user:T:u1' && s.event === 'call:joined')?.data.userId).toBe('guest-1');

    // Guest cannot start a new call
    const guestSock = { id: 's-g1', data: { userId: 'guest-1', tenantId: 'T', isGuest: true } } as never;
    expect(await gw.handleCallStart(guestSock, { conversationId: 'c1', kind: 'audio' })).toEqual({ ok: false, error: 'unauthorized' });
  });
});

describe('guest call tokens', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { JwtService } = require('@nestjs/jwt');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { guestTokenSecret, GUEST_TOKEN_AUDIENCE } = require('./guest-token');
  const jwt = new JwtService();
  const userSecret = 'test-key';
  const guest = jwt.sign({ sub: 'guest-1', tenantId: 't1', guest: true }, { secret: guestTokenSecret(userSecret), audience: GUEST_TOKEN_AUDIENCE, expiresIn: '2h' });

  it('is refused by anything that verifies with JWT_SECRET (REST guards, other gateways)', () => {
    expect(() => jwt.verify(guest, { secret: userSecret })).toThrow();
  });

  it('is accepted with the guest key and audience only', () => {
    expect(jwt.verify(guest, { secret: guestTokenSecret(userSecret), audience: GUEST_TOKEN_AUDIENCE }).sub).toBe('guest-1');
    expect(() => jwt.verify(guest, { secret: guestTokenSecret(userSecret), audience: 'other' })).toThrow();
  });
});
