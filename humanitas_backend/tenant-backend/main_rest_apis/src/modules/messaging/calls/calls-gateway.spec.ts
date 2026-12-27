import { MessagingGateway } from '../messaging.gateway';

/** The gateway's call events: only participants call, never in channels, media only inside a call. */
describe('Calls over the messaging socket', () => {
  const setup = (convType = 'direct', participants = ['u1', 'u2']) => {
    const sent: { room: string; event: string; data: any }[] = [];
    const queries: string[] = [];
    const ds = {
      query: jest.fn(async (sql: string) => {
        queries.push(sql);
        if (/SELECT type FROM conversations/.test(sql)) return convType ? [{ type: convType }] : [];
        if (/FROM conversation_participants/.test(sql)) return participants.map((user_id) => ({ user_id }));
        if (/SELECT full_name FROM users/.test(sql)) return [{ full_name: 'Abebe Kebede' }];
        return [];
      }),
    };
    const push = { sendCallPush: jest.fn(async () => 1) };
    const gw = new MessagingGateway({} as never, {} as never, { getTenantConnectionById: jest.fn(async () => ds) } as never, { get: jest.fn(() => push) } as never);
    gw.server = { to: (room: string) => ({ emit: (event: string, data: any) => sent.push({ room, event, data }) }), in: () => ({ fetchSockets: async () => [] }) } as never;
    const sock = (userId: string) => ({ id: `s-${userId}`, data: { userId, tenantId: 'T' } }) as never;
    return { gw, sent, queries, sock, push };
  };

  it('rings the other participant and stores the call', async () => {
    const { gw, sent, queries, sock } = setup();
    const res: any = await gw.handleCallStart(sock('u1'), { conversationId: 'c1', kind: 'video' });
    expect(res.ok).toBe(true);
    expect(sent.find((s) => s.event === 'call:incoming')).toMatchObject({ room: 'user:T:u2', data: { kind: 'video', startedBy: 'u1' } });
    expect(queries.some((q) => /INSERT INTO call_sessions/.test(q))).toBe(true);
    const accepted: any = await gw.handleCallAccept(sock('u2'), { callId: res.call.id });
    expect(accepted.ok).toBe(true);
    expect(sent.filter((s) => s.event === 'call:joined').map((s) => s.room).sort()).toEqual(['user:T:u1', 'user:T:u2']);
  });

  it('refuses people outside the conversation and calls in channels', async () => {
    const outsider = setup();
    expect(await outsider.gw.handleCallStart(outsider.sock('u9'), { conversationId: 'c1', kind: 'audio' })).toEqual({ ok: false, error: 'forbidden' });
    const channel = setup('channel');
    expect(await channel.gw.handleCallStart(channel.sock('u1'), { conversationId: 'c1', kind: 'audio' })).toEqual({ ok: false, error: 'not_in_channels' });
  });

  it('forwards media only to someone in the same call', async () => {
    const { gw, sent, sock } = setup();
    const res: any = await gw.handleCallStart(sock('u1'), { conversationId: 'c1', kind: 'audio' });
    expect(gw.handleCallSignal(sock('u1'), { callId: res.call.id, to: 'u2', data: { sdp: 'offer' } })).toEqual({ ok: true });
    expect(sent.find((s) => s.event === 'call:signal')).toEqual({ room: 'user:T:u2', event: 'call:signal', data: { callId: res.call.id, from: 'u1', data: { sdp: 'offer' } } });
    expect(gw.handleCallSignal(sock('u1'), { callId: res.call.id, to: 'u7', data: {} })).toEqual({ ok: false, error: 'forbidden' });
    expect(gw.handleCallSignal(sock('u7'), { callId: res.call.id, to: 'u2', data: {} })).toEqual({ ok: false, error: 'forbidden' });
  });

  it('declining a direct call ends it for both', async () => {
    const { gw, sent, sock } = setup();
    const res: any = await gw.handleCallStart(sock('u1'), { conversationId: 'c1', kind: 'audio' });
    gw.handleCallDecline(sock('u2'), { callId: res.call.id });
    const ended = sent.filter((s) => s.event === 'call:ended');
    expect(ended.map((s) => s.room).sort()).toEqual(['user:T:u1', 'user:T:u2']);
    expect(ended[0].data.reason).toBe('declined');
  });

  it('rings phones with the app closed through push, and stops them when the call is handled', async () => {
    const { gw, sock, push } = setup();
    const res: any = await gw.handleCallStart(sock('u1'), { conversationId: 'c1', kind: 'video' });
    expect(push.sendCallPush).toHaveBeenCalledWith('T', ['u2'], { type: 'call', callId: res.call.id, conversationId: 'c1', kind: 'video', callerName: 'Abebe Kebede' });
    gw.handleCallDecline(sock('u2'), { callId: res.call.id });
    expect(push.sendCallPush).toHaveBeenCalledWith('T', ['u2'], { type: 'call_end', callId: res.call.id });
  });
});
