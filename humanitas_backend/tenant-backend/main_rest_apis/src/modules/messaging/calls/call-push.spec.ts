import { buildCallPush, callPushTitle } from './call-push';

/** Push that rings phones for a call while the app is closed. */
describe('Call push', () => {
  const targets = [
    { token: 'a1', platform: 'android' },
    { token: 'a1', platform: 'android' },
    { token: 'x2', platform: null },
    { token: 'i1', platform: 'ios' },
  ];

  it('sends Android a data-only, high-priority message and iPhones a ringing notification', () => {
    const [android, ios] = buildCallPush(targets, { type: 'call', callId: 'c-1', conversationId: 'conv', kind: 'video', callerName: 'Abebe' });
    expect(android.tokens).toEqual(['a1', 'x2']);
    expect(android.notification).toBeUndefined();
    expect(android.android).toMatchObject({ priority: 'high', ttl: 45000 });
    expect(android.data).toEqual({ type: 'call', call_id: 'c-1', conversation_id: 'conv', kind: 'video', caller_name: 'Abebe' });
    expect(ios.tokens).toEqual(['i1']);
    expect((ios.apns?.payload?.aps as any).alert).toEqual({ title: 'Incoming video call', body: 'Abebe' });
    expect(ios.apns?.headers?.['apns-priority']).toBe('10');
  });

  it('only tells Android phones when a call ends', () => {
    const out = buildCallPush(targets, { type: 'call_end', callId: 'c-1' });
    expect(out).toHaveLength(1);
    expect(out[0].data).toEqual({ type: 'call_end', call_id: 'c-1' });
  });

  it('sends nothing without devices', () => {
    expect(buildCallPush([], { type: 'call_end', callId: 'c' })).toEqual([]);
    expect(callPushTitle('audio')).toBe('Incoming voice call');
  });
});
