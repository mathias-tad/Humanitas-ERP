/**
 * Voice and video calls in chat (featureslist §31): who is called, who joined, and when a call
 * ends. Plain state with no I/O so every rule is tested; the messaging gateway does the sending.
 *
 * - A call belongs to a direct or group conversation; everyone else in it is rung.
 * - A person is in at most one call; calling someone already in a call is refused as busy.
 * - Ringing stops after RING_TIMEOUT_MS: a call nobody answered is missed.
 * - In a direct call, the other person declining ends it; in a group, the call goes on while two
 *   people are in it, and ends when the last but one leaves.
 * - Media (WebRTC offers, answers, ICE candidates) passes only between people in the same call.
 */
import { randomUUID } from 'crypto';

export type CallKind = 'audio' | 'video';
export type CallEndReason = 'missed' | 'declined' | 'cancelled' | 'completed';

export const RING_TIMEOUT_MS = 45_000;
/** Mesh calls: every member sends to every other, so groups stay small. */
export const MAX_CALL_MEMBERS = 8;

export interface Call {
  id: string;
  tenantId: string;
  conversationId: string;
  kind: CallKind;
  startedBy: string;
  direct: boolean;
  /** Everyone rung (the conversation's participants other than the caller). */
  invited: string[];
  members: Set<string>;
  declined: Set<string>;
  hands: Set<string>;
  locked: boolean;
  e2ee: boolean;
  sourceModel?: string | null;
  sourceId?: string | null;
  state: 'ringing' | 'active' | 'ended';
  createdAt: number;
  answeredAt: number | null;
  endedAt: number | null;
  reason: CallEndReason | null;
}

/** What clients see of a call. */
export interface CallView {
  id: string;
  conversationId: string;
  kind: CallKind;
  startedBy: string;
  direct: boolean;
  invited: string[];
  members: string[];
  hands: string[];
  locked: boolean;
  e2ee: boolean;
  sourceModel?: string | null;
  sourceId?: string | null;
  state: Call['state'];
  createdAt: string;
  answeredAt: string | null;
}

export type CallError = 'busy' | 'not_found' | 'not_invited' | 'ended' | 'too_many' | 'alone' | 'locked' | 'not_host';

export function callView(c: Call): CallView {
  return {
    id: c.id, conversationId: c.conversationId, kind: c.kind, startedBy: c.startedBy, direct: c.direct,
    invited: [...c.invited], members: [...c.members], hands: [...c.hands], locked: c.locked, e2ee: c.e2ee,
    sourceModel: c.sourceModel ?? null, sourceId: c.sourceId ?? null,
    state: c.state,
    createdAt: new Date(c.createdAt).toISOString(), answeredAt: c.answeredAt ? new Date(c.answeredAt).toISOString() : null,
  };
}

/** Seconds talked (from the first answer to the end). */
export function callDuration(c: Call): number {
  return c.answeredAt && c.endedAt ? Math.max(0, Math.round((c.endedAt - c.answeredAt) / 1000)) : 0;
}

/** The chat message a finished call leaves: `call:<kind>:<reason>:<seconds>` (clients render it). */
export function callSummary(c: Call): string {
  return `call:${c.kind}:${c.reason ?? 'completed'}:${callDuration(c)}`;
}

export class CallRegistry {
  private readonly calls = new Map<string, Call>();
  /** `${tenant}:${user}` → the call they are in or being rung for by their own start. */
  private readonly busy = new Map<string, string>();

  constructor(private readonly now: () => number = Date.now, private readonly newId: () => string = () => randomUUID()) {}

  private key(tenantId: string, userId: string) {
    return `${tenantId}:${userId}`;
  }

  get(callId: string): Call | undefined {
    return this.calls.get(callId);
  }

  /** The call a person is in, if any. */
  callOf(tenantId: string, userId: string): Call | undefined {
    const id = this.busy.get(this.key(tenantId, userId));
    return id ? this.calls.get(id) : undefined;
  }

  start(input: {
    tenantId: string;
    conversationId: string;
    kind: CallKind;
    userId: string;
    participants: string[];
    direct: boolean;
    sourceModel?: string | null;
    sourceId?: string | null;
    e2ee?: boolean;
  }): { call: Call } | { error: CallError } {
    const invited = [...new Set(input.participants.map(String))].filter((p) => p !== String(input.userId));
    if (!invited.length) return { error: 'alone' };
    if (invited.length + 1 > MAX_CALL_MEMBERS) return { error: 'too_many' };
    if (this.callOf(input.tenantId, input.userId)) return { error: 'busy' };
    // A direct call to someone already in a call is busy; a group still rings the others.
    if (input.direct && invited.every((p) => this.callOf(input.tenantId, p))) return { error: 'busy' };
    const call: Call = {
      id: this.newId(), tenantId: input.tenantId, conversationId: input.conversationId, kind: input.kind, startedBy: String(input.userId),
      direct: input.direct, invited, members: new Set([String(input.userId)]), declined: new Set(), hands: new Set(),
      locked: false, e2ee: Boolean(input.e2ee), sourceModel: input.sourceModel ?? null, sourceId: input.sourceId ?? null,
      state: 'ringing', createdAt: this.now(), answeredAt: null, endedAt: null, reason: null,
    };
    this.calls.set(call.id, call);
    this.busy.set(this.key(input.tenantId, input.userId), call.id);
    return { call };
  }

  private open(callId: string, tenantId: string): Call | CallError {
    const c = this.calls.get(callId);
    if (!c || c.tenantId !== tenantId) return 'not_found';
    if (c.state === 'ended') return 'ended';
    return c;
  }

  accept(callId: string, tenantId: string, userId: string): { call: Call } | { error: CallError } {
    const c = this.open(callId, tenantId);
    if (typeof c === 'string') return { error: c };
    if (c.locked && c.startedBy !== String(userId)) return { error: 'locked' };
    if (!c.invited.includes(String(userId)) && c.startedBy !== String(userId)) return { error: 'not_invited' };
    const other = this.callOf(tenantId, userId);
    if (other && other.id !== c.id) return { error: 'busy' };
    c.members.add(String(userId));
    c.declined.delete(String(userId));
    this.busy.set(this.key(tenantId, userId), c.id);
    if (c.state === 'ringing') { c.state = 'active'; c.answeredAt = this.now(); }
    return { call: c };
  }

  /** A rung person says no. Returns the reason when that ends the call. */
  decline(callId: string, tenantId: string, userId: string): { call: Call; ended: CallEndReason | null } | { error: CallError } {
    const c = this.open(callId, tenantId);
    if (typeof c === 'string') return { error: c };
    if (!c.invited.includes(String(userId))) return { error: 'not_invited' };
    c.declined.add(String(userId));
    const stillRinging = c.invited.some((p) => !c.declined.has(p) && !c.members.has(p));
    if (c.state === 'ringing' && !stillRinging) return { call: c, ended: this.finish(c, c.direct ? 'declined' : 'missed') };
    return { call: c, ended: null };
  }

  /** Someone hangs up (or the caller cancels while it rings). Returns the reason when the call ends. */
  leave(callId: string, tenantId: string, userId: string): { call: Call; ended: CallEndReason | null } | { error: CallError } {
    const c = this.open(callId, tenantId);
    if (typeof c === 'string') return { error: c };
    if (!c.members.has(String(userId))) return { error: 'not_invited' };
    c.members.delete(String(userId));
    this.busy.delete(this.key(tenantId, userId));
    if (c.state === 'ringing') return { call: c, ended: this.finish(c, 'cancelled') };
    if (c.members.size <= 1) return { call: c, ended: this.finish(c, 'completed') };
    return { call: c, ended: null };
  }

  /** Raise or lower hand inside an active call. */
  setHand(callId: string, tenantId: string, userId: string, raised: boolean): { call: Call } | { error: CallError } {
    const c = this.open(callId, tenantId);
    if (typeof c === 'string') return { error: c };
    if (!c.members.has(String(userId))) return { error: 'not_invited' };
    if (raised) c.hands.add(String(userId));
    else c.hands.delete(String(userId));
    return { call: c };
  }

  /** Host locks/unlocks the call against new joins. */
  setLocked(callId: string, tenantId: string, hostId: string, locked: boolean): { call: Call } | { error: CallError } {
    const c = this.open(callId, tenantId);
    if (typeof c === 'string') return { error: c };
    if (c.startedBy !== String(hostId)) return { error: 'not_host' };
    c.locked = locked;
    return { call: c };
  }

  /** Host admits an external guest into an open call. */
  admitGuest(callId: string, tenantId: string, guestId: string): { call: Call } | { error: CallError } {
    const c = this.open(callId, tenantId);
    if (typeof c === 'string') return { error: c };
    if (c.locked) return { error: 'locked' };
    c.members.add(String(guestId));
    this.busy.set(this.key(tenantId, guestId), c.id);
    if (c.state === 'ringing') { c.state = 'active'; c.answeredAt = this.now(); }
    return { call: c };
  }

  /** Host removes a participant from the call. */
  removeMember(callId: string, tenantId: string, hostId: string, targetUserId: string): { call: Call; ended: CallEndReason | null } | { error: CallError } {
    const c = this.open(callId, tenantId);
    if (typeof c === 'string') return { error: c };
    if (c.startedBy !== String(hostId)) return { error: 'not_host' };
    if (String(targetUserId) === String(hostId)) return { error: 'not_invited' };
    c.members.delete(String(targetUserId));
    c.hands.delete(String(targetUserId));
    if (this.busy.get(this.key(tenantId, targetUserId)) === c.id) this.busy.delete(this.key(tenantId, targetUserId));
    if (c.members.size <= 1) return { call: c, ended: this.finish(c, 'completed') };
    return { call: c, ended: null };
  }

  /** Ringing time is up: a call nobody answered is missed. Null when it was answered or ended. */
  timeout(callId: string): { call: Call; ended: CallEndReason } | null {
    const c = this.calls.get(callId);
    if (!c || c.state !== 'ringing') return null;
    return { call: c, ended: this.finish(c, 'missed') };
  }

  /** Media may pass from one person to another only inside the same call. */
  canSignal(callId: string, tenantId: string, from: string, to: string): boolean {
    const c = this.calls.get(callId);
    if (!c || c.tenantId !== tenantId || c.state === 'ended' || String(from) === String(to)) return false;
    return c.members.has(String(from)) && (c.members.has(String(to)) || c.invited.includes(String(to)));
  }

  /** Everyone to tell about the call: the caller and everyone rung. */
  audience(c: Call): string[] {
    return [...new Set([c.startedBy, ...c.invited, ...c.members])];
  }

  private finish(c: Call, reason: CallEndReason): CallEndReason {
    c.state = 'ended';
    c.reason = reason;
    c.endedAt = this.now();
    for (const m of [c.startedBy, ...c.members]) {
      if (this.busy.get(this.key(c.tenantId, m)) === c.id) this.busy.delete(this.key(c.tenantId, m));
    }
    c.members.clear();
    // Kept a little for late messages, then forgotten.
    setTimeout(() => this.calls.delete(c.id), 60_000).unref?.();
    return reason;
  }
}
