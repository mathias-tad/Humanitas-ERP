import { describe, expect, it } from 'vitest';
import { MeshCall, type SignalData } from './meshCall';

/** A stand-in RTCPeerConnection: enough to follow the offer / answer / candidate flow. */
class FakePeer {
  static all: FakePeer[] = [];
  local: RTCSessionDescriptionInit | null = null;
  remoteDescription: RTCSessionDescriptionInit | null = null;
  candidates: RTCIceCandidateInit[] = [];
  tracks = 0;
  closed = false;
  connectionState: RTCPeerConnectionState = 'new';
  onicecandidate: ((e: { candidate: { toJSON: () => RTCIceCandidateInit } | null }) => void) | null = null;
  ontrack: ((e: { streams: MediaStream[] }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  readonly owner: string;
  constructor(owner: string) { this.owner = owner; FakePeer.all.push(this); }
  addTrack() { this.tracks++; }
  async createOffer() { return { type: 'offer' as const, sdp: `offer-from-${this.owner}` }; }
  async createAnswer() { return { type: 'answer' as const, sdp: `answer-from-${this.owner}` }; }
  async setLocalDescription(d: RTCSessionDescriptionInit) { this.local = d; }
  async setRemoteDescription(d: RTCSessionDescriptionInit) {
    this.remoteDescription = d;
    this.ontrack?.({ streams: [{ id: `stream-of-${d.sdp}` } as unknown as MediaStream] });
  }
  async addIceCandidate(c: RTCIceCandidateInit) { this.candidates.push(c); }
  getSenders() { return []; }
  close() { this.closed = true; }
}

const stream = { getTracks: () => [{ kind: 'audio' }, { kind: 'video' }] } as unknown as MediaStream;

function pair() {
  const remote: Record<string, Map<string, MediaStream | null>> = { a: new Map(), b: new Map() };
  const calls: Record<string, MeshCall> = {};
  const queue: Promise<void>[] = [];
  for (const me of ['a', 'b']) {
    calls[me] = new MeshCall({
      iceServers: [],
      localStream: stream,
      send: (to: string, data: SignalData) => { queue.push(calls[to].receive(me, data)); },
      onRemoteStream: (u, s) => remote[me].set(u, s),
      createPeer: () => new FakePeer(me) as unknown as RTCPeerConnection,
    });
  }
  const settle = async () => { while (queue.length) await queue.shift(); };
  return { calls, remote, settle };
}

describe('MeshCall', () => {
  it('connects two people: the one who joins offers, the other answers, both get the other\'s stream', async () => {
    FakePeer.all = [];
    const { calls, remote, settle } = pair();
    await calls.b.offerTo(['a']);
    await settle();
    expect(remote.a.get('b')).toMatchObject({ id: 'stream-of-offer-from-b' });
    expect(remote.b.get('a')).toMatchObject({ id: 'stream-of-answer-from-a' });
    // Both send their microphone and camera.
    expect(FakePeer.all.every((p) => p.tracks === 2)).toBe(true);
  });

  it('keeps candidates that arrive before the offer and applies them once it does', async () => {
    FakePeer.all = [];
    const { calls, settle } = pair();
    await calls.a.receive('b', { type: 'candidate', candidate: { candidate: 'early' } });
    await calls.b.offerTo(['a']);
    await settle();
    const aPeer = FakePeer.all.find((p) => p.owner === 'a')!;
    expect(aPeer.candidates).toEqual([{ candidate: 'early' }]);
  });

  it('closes the connection of someone who leaves and everything on hang up', async () => {
    FakePeer.all = [];
    const { calls, remote, settle } = pair();
    await calls.b.offerTo(['a']);
    await settle();
    calls.a.drop('b');
    expect(remote.a.get('b')).toBeNull();
    expect(calls.a.people).toEqual([]);
    calls.b.close();
    expect(FakePeer.all.filter((p) => p.owner === 'b').every((p) => p.closed)).toBe(true);
    // Nothing more happens after hanging up.
    await calls.b.receive('a', { type: 'offer', sdp: 'late' });
    expect(calls.b.people).toEqual([]);
  });
});
