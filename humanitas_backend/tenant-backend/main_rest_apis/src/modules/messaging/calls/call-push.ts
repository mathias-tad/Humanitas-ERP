/**
 * Push for calls in chat (featureslist §31), so a phone rings when the app is closed.
 *
 * Android gets a data-only, high-priority message: the app's background handler shows the full-screen
 * incoming-call screen and dismisses it when the call ends or is answered elsewhere. iPhones get a
 * notification with sound (a CallKit-style screen needs an Apple VoIP push certificate); nothing is
 * sent to them when a call ends, since that notification simply expires.
 */
import type { MulticastMessage } from 'firebase-admin/messaging';
import { RING_TIMEOUT_MS, type CallKind } from './call-registry';

export interface CallPushTarget {
  token: string;
  platform: string | null;
}

export type CallPushEvent =
  | { type: 'call'; callId: string; conversationId: string; kind: CallKind; callerName: string }
  | { type: 'call_end'; callId: string };

/** "Incoming voice call" / "Incoming video call". */
export function callPushTitle(kind: CallKind): string {
  return kind === 'video' ? 'Incoming video call' : 'Incoming voice call';
}

function isIos(platform: string | null): boolean {
  return (platform ?? '').toLowerCase() === 'ios';
}

/** The FCM messages for one call event, split by platform (empty token lists are left out). */
export function buildCallPush(targets: CallPushTarget[], event: CallPushEvent): MulticastMessage[] {
  const ttlMs = RING_TIMEOUT_MS;
  const android = [...new Set(targets.filter((t) => t.token && !isIos(t.platform)).map((t) => t.token))];
  const ios = [...new Set(targets.filter((t) => t.token && isIos(t.platform)).map((t) => t.token))];
  const data: Record<string, string> =
    event.type === 'call'
      ? { type: 'call', call_id: event.callId, conversation_id: event.conversationId, kind: event.kind, caller_name: event.callerName }
      : { type: 'call_end', call_id: event.callId };
  const out: MulticastMessage[] = [];
  if (android.length) {
    out.push({ tokens: android, data, android: { priority: 'high', ttl: ttlMs } });
  }
  if (ios.length && event.type === 'call') {
    out.push({
      tokens: ios,
      data,
      apns: {
        headers: {
          'apns-priority': '10',
          'apns-push-type': 'alert',
          'apns-expiration': String(Math.floor((Date.now() + ttlMs) / 1000)),
          'apns-collapse-id': event.callId.slice(0, 64),
        },
        payload: {
          aps: {
            alert: { title: callPushTitle(event.kind), body: event.callerName || 'Someone is calling you' },
            sound: 'default',
            category: 'CALL',
            'interruption-level': 'time-sensitive',
          },
        },
      },
    });
  }
  return out;
}
