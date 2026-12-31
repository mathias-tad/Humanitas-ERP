/**
 * The media side of a call in chat: one RTCPeerConnection per other person (a small mesh, up to 8).
 * Whoever joins later sends the offer to everyone already in the call, so two people never offer
 * to each other at once. Offers, answers and ICE candidates go through the server (`call:signal`),
 * which passes them only between people in the same call.
 */
export type SignalData =
  | { type: 'offer' | 'answer'; sdp: string }
  | { type: 'candidate'; candidate: RTCIceCandidateInit };

export interface MeshCallOptions {
  iceServers: RTCIceServer[];
  localStream: MediaStream;
  send: (to: string, data: SignalData) => void;
  onRemoteStream: (userId: string, stream: MediaStream | null) => void;
  /** Connection state per person (connecting, connected, failed …), for the call window. */
  onPeerState?: (userId: string, state: RTCPeerConnectionState) => void;
  /** For tests: the RTCPeerConnection to use. */
  createPeer?: (config: RTCConfiguration) => RTCPeerConnection;
}

export class MeshCall {
  private readonly peers = new Map<string, RTCPeerConnection>();
  /** Candidates that arrived before the offer or answer they belong to. */
  private readonly pending = new Map<string, RTCIceCandidateInit[]>();
  private closed = false;

  private readonly o: MeshCallOptions;

  constructor(options: MeshCallOptions) {
    this.o = options;
  }

  private peer(userId: string): RTCPeerConnection {
    const have = this.peers.get(userId);
    if (have) return have;
    const make = this.o.createPeer ?? ((c: RTCConfiguration) => new RTCPeerConnection(c));
    const pc = make({ iceServers: this.o.iceServers });
    for (const track of this.o.localStream.getTracks()) pc.addTrack(track, this.o.localStream);
    pc.onicecandidate = (e) => {
      if (e.candidate) this.o.send(userId, { type: 'candidate', candidate: e.candidate.toJSON ? e.candidate.toJSON() : (e.candidate as RTCIceCandidateInit) });
    };
    pc.ontrack = (e) => {
      const [stream] = e.streams;
      if (stream) this.o.onRemoteStream(userId, stream);
    };
    pc.onconnectionstatechange = () => this.o.onPeerState?.(userId, pc.connectionState);
    this.peers.set(userId, pc);
    return pc;
  }

  private async flush(userId: string, pc: RTCPeerConnection) {
    const list = this.pending.get(userId) ?? [];
    this.pending.delete(userId);
    for (const c of list) await pc.addIceCandidate(c).catch(() => undefined);
  }

  /** Joining: offer to everyone already in the call. */
  async offerTo(userIds: string[]) {
    for (const u of userIds) {
      if (this.closed) return;
      const pc = this.peer(u);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.o.send(u, { type: 'offer', sdp: offer.sdp ?? '' });
    }
  }

  /** An offer, answer or candidate from someone in the call. */
  async receive(from: string, data: SignalData) {
    if (this.closed || !data) return;
    if (data.type === 'offer') {
      const pc = this.peer(from);
      await pc.setRemoteDescription({ type: 'offer', sdp: data.sdp });
      await this.flush(from, pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.o.send(from, { type: 'answer', sdp: answer.sdp ?? '' });
    } else if (data.type === 'answer') {
      const pc = this.peers.get(from);
      if (!pc) return;
      await pc.setRemoteDescription({ type: 'answer', sdp: data.sdp });
      await this.flush(from, pc);
    } else if (data.type === 'candidate') {
      const pc = this.peers.get(from);
      if (pc && pc.remoteDescription) await pc.addIceCandidate(data.candidate).catch(() => undefined);
      else this.pending.set(from, [...(this.pending.get(from) ?? []), data.candidate]);
    }
  }

  /** Someone left the call. */
  drop(userId: string) {
    this.peers.get(userId)?.close();
    this.peers.delete(userId);
    this.pending.delete(userId);
    this.o.onRemoteStream(userId, null);
  }

  /** Swaps or adds a video track (so an audio call can turn video on without reconnecting). */
  async addOrReplaceVideo(track: MediaStreamTrack | null) {
    for (const [userId, pc] of this.peers.entries()) {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(track);
      } else if (track) {
        pc.addTrack(track, this.o.localStream);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        this.o.send(userId, { type: 'offer', sdp: offer.sdp ?? '' });
      }
    }
  }

  replaceVideo(track: MediaStreamTrack | null) {
    void this.addOrReplaceVideo(track);
  }

  async getNetworkQuality(): Promise<'good' | 'fair' | 'poor'> {
    for (const pc of this.peers.values()) {
      try {
        const stats = await pc.getStats();
        for (const r of stats.values()) {
          if (r.type === 'candidate-pair' && (r as any).state === 'succeeded') {
            const rtt = Number((r as any).currentRoundTripTime ?? 0);
            if (rtt > 0.35) return 'poor';
            if (rtt > 0.15) return 'fair';
            return 'good';
          }
        }
      } catch {
        // ignore in mock environments
      }
    }
    return 'good';
  }

  get people(): string[] {
    return [...this.peers.keys()];
  }

  close() {
    this.closed = true;
    for (const [u, pc] of this.peers) {
      pc.close();
      this.o.onRemoteStream(u, null);
    }
    this.peers.clear();
    this.pending.clear();
  }
}
