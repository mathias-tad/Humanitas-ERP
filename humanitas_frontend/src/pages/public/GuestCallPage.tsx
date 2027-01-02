import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { io, type Socket } from 'socket.io-client';
import { Loader2, Lock, Mic, MicOff, PhoneOff, Video, VideoOff, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { API_BASE_URL, SOCKET_URL } from '@/config/api.config';
import { MeshCall, type SignalData } from '@/lib/meshCall';

interface GuestLinkMeta {
  valid: boolean;
  requires_pin: boolean;
  title: string;
  expires_at: string;
}

interface GuestJoinResponse {
  ok: boolean;
  lobby: boolean;
  guest_id: string;
  guest_token: string | null;
  call_id: string | null;
  iceServers: RTCIceServer[];
}

type Phase = 'loading' | 'invalid' | 'form' | 'lobby' | 'declined' | 'in_call' | 'ended';

function GuestVideoTile({ stream, muted, label }: { stream: MediaStream; muted?: boolean; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream;
  }, [stream]);
  return (
    <div className="relative h-56 w-full overflow-hidden rounded-lg bg-foreground/90">
      <video ref={ref} autoPlay playsInline muted={muted} className="h-full w-full object-cover" aria-label={label} />
      <span className="absolute bottom-2 left-2 rounded bg-background/80 px-2 py-0.5 text-xs">{label}</span>
    </div>
  );
}

/**
 * External guest browser page (/call/guest/:tenantId/:token):
 * no account required — enter name (and optional PIN), wait in the lobby, and join audio/video once admitted.
 */
export default function GuestCallPage() {
  const { tenantId, token } = useParams();
  const [phase, setPhase] = useState<Phase>('loading');
  const [meta, setMeta] = useState<GuestLinkMeta | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [pin, setPin] = useState('');
  const [withVideo, setWithVideo] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(true);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});

  const socketRef = useRef<Socket | null>(null);
  const meshRef = useRef<MeshCall | null>(null);
  const localRef = useRef<MediaStream | null>(null);
  const callIdRef = useRef<string | null>(null);

  const base = `${API_BASE_URL}/messaging/calls/guest/${encodeURIComponent(tenantId ?? '')}/${encodeURIComponent(token ?? '')}`;

  useEffect(() => {
    if (!tenantId || !token) {
      setPhase('invalid');
      return;
    }
    let cancelled = false;
    fetch(base, { credentials: 'omit' })
      .then(async (res) => {
        if (!res.ok) throw new Error('Invalid or expired link');
        return (await res.json()) as GuestLinkMeta;
      })
      .then((data) => {
        if (cancelled) return;
        setMeta(data);
        setPhase('form');
      })
      .catch(() => {
        if (!cancelled) setPhase('invalid');
      });
    return () => {
      cancelled = true;
    };
  }, [base, tenantId, token]);

  const cleanup = () => {
    meshRef.current?.close();
    meshRef.current = null;
    localRef.current?.getTracks().forEach((t) => t.stop());
    localRef.current = null;
    setLocalStream(null);
    setRemoteStreams({});
    socketRef.current?.disconnect();
    socketRef.current = null;
  };

  useEffect(() => () => cleanup(), []);

  async function startGuestWebRtc(
    sock: Socket,
    guestId: string,
    callId: string,
    members: string[],
    iceServers: RTCIceServer[],
  ) {
    callIdRef.current = callId;
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: withVideo ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false,
      });
    } catch {
      stream = new MediaStream();
    }
    localRef.current = stream;
    setLocalStream(stream);
    setCameraOn(withVideo && stream.getVideoTracks().length > 0);
    setMuted(false);

    const mesh = new MeshCall({
      iceServers,
      localStream: stream,
      send: (to, data) => sock.emit('call:signal', { callId, to, data }),
      onRemoteStream: (peerId, remote) =>
        setRemoteStreams((prev) => {
          const next = { ...prev };
          if (remote) next[peerId] = remote;
          else delete next[peerId];
          return next;
        }),
    });
    meshRef.current = mesh;
    const targets = members.filter((m) => m !== guestId);
    if (targets.length) void mesh.offerTo(targets);
    sock.emit('call:media', {
      callId,
      audio: true,
      video: withVideo && stream.getVideoTracks().length > 0,
    });
    setPhase('in_call');
  }

  async function handleJoin(e: FormEvent) {
    e.preventDefault();
    if (!displayName.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${base}/join`, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          display_name: displayName.trim(),
          ...(meta?.requires_pin ? { pin: pin.trim() } : {}),
        }),
      });
      const out = (await res.json().catch(() => ({}))) as Partial<GuestJoinResponse> & { message?: string };
      if (!res.ok || !out.guest_id) {
        throw new Error(typeof out.message === 'string' ? out.message : 'Unable to join the lobby');
      }

      setPhase('lobby');

      const wsUrl = SOCKET_URL || API_BASE_URL.replace('/api/v1', '');
      const sock = io(`${wsUrl}/messaging`, {
        auth: { token: out.guest_token ?? '' },
        transports: ['websocket'],
        autoConnect: true,
      });
      socketRef.current = sock;

      sock.on('call:lobby_decision', (ev: { callId: string; guestId: string; admitted: boolean; members?: string[] }) => {
        if (ev.guestId !== out.guest_id) return;
        if (!ev.admitted) {
          cleanup();
          setPhase('declined');
          return;
        }
        void startGuestWebRtc(
          sock,
          out.guest_id!,
          ev.callId || out.call_id || '',
          ev.members ?? [],
          out.iceServers ?? [],
        );
      });

      sock.on('call:signal', (ev: { callId: string; from: string; data: SignalData }) => {
        if (ev.callId === callIdRef.current) {
          void meshRef.current?.receive(ev.from, ev.data);
        }
      });

      sock.on('call:left', (ev: { callId: string; userId: string }) => {
        if (ev.callId === callIdRef.current) meshRef.current?.drop(ev.userId);
      });

      sock.on('call:ended', (ev: { callId: string }) => {
        if (ev.callId === callIdRef.current) {
          cleanup();
          setPhase('ended');
        }
      });

      sock.on('call:removed', (ev: { callId: string }) => {
        if (ev.callId === callIdRef.current) {
          cleanup();
          setPhase('ended');
        }
      });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  function toggleMute() {
    const next = !muted;
    localRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMuted(next);
    if (callIdRef.current) {
      socketRef.current?.emit('call:media', { callId: callIdRef.current, audio: !next, video: cameraOn });
    }
  }

  function toggleCamera() {
    const tracks = localRef.current?.getVideoTracks() ?? [];
    if (!tracks.length) return;
    const next = !cameraOn;
    tracks.forEach((t) => {
      t.enabled = next;
    });
    setCameraOn(next);
    if (callIdRef.current) {
      socketRef.current?.emit('call:media', { callId: callIdRef.current, audio: !muted, video: next });
    }
  }

  function hangUp() {
    if (callIdRef.current) {
      socketRef.current?.emit('call:leave', { callId: callIdRef.current });
    }
    cleanup();
    setPhase('ended');
  }

  if (phase === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (phase === 'invalid') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <Card className="w-full max-w-md text-center">
          <CardHeader>
            <XCircle className="mx-auto h-10 w-10 text-destructive" />
            <CardTitle>Meeting link unavailable</CardTitle>
            <CardDescription>This invite link is invalid or has expired.</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  if (phase === 'declined' || phase === 'ended') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <Card className="w-full max-w-md text-center">
          <CardHeader>
            <CardTitle>{phase === 'declined' ? 'Entry declined' : 'Call ended'}</CardTitle>
            <CardDescription>
              {phase === 'declined'
                ? 'The host declined your request to join this meeting.'
                : 'You have left the meeting.'}
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  if (phase === 'lobby') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <Card className="w-full max-w-md text-center">
          <CardHeader>
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" />
            <CardTitle>{meta?.title ?? 'Humanitas Meeting'}</CardTitle>
            <CardDescription>
              Waiting in the lobby for the host to admit you…
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" onClick={hangUp}>Leave lobby</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (phase === 'in_call') {
    const remotes = Object.entries(remoteStreams);
    return (
      <div className="flex min-h-screen flex-col bg-background p-4">
        <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4">
          <div className="flex items-center justify-between border-b pb-3">
            <div>
              <h1 className="text-lg font-semibold">{meta?.title ?? 'Humanitas Meeting'}</h1>
              <p className="text-xs text-muted-foreground">Joined as {displayName} (Guest)</p>
            </div>
          </div>

          <div className="grid flex-1 gap-3 sm:grid-cols-2">
            {localStream && <GuestVideoTile stream={localStream} muted label={`${displayName} (You)`} />}
            {remotes.map(([peerId, stream]) => (
              <GuestVideoTile key={peerId} stream={stream} label="Participant" />
            ))}
          </div>

          <div className="flex items-center justify-center gap-3 border-t pt-4">
            <Button
              variant={muted ? 'destructive' : 'outline'}
              size="icon"
              className="h-10 w-10 rounded-full"
              aria-label={muted ? 'Unmute' : 'Mute'}
              title={muted ? 'Unmute microphone' : 'Mute microphone'}
              onClick={toggleMute}
            >
              {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </Button>
            <Button
              variant={cameraOn ? 'outline' : 'secondary'}
              size="icon"
              className="h-10 w-10 rounded-full"
              aria-label={cameraOn ? 'Turn camera off' : 'Turn camera on'}
              title={cameraOn ? 'Turn camera off' : 'Turn camera on'}
              onClick={toggleCamera}
            >
              {cameraOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
            </Button>
            <Button
              variant="destructive"
              size="icon"
              className="h-10 w-10 rounded-full"
              aria-label="Leave call"
              title="Leave call"
              onClick={hangUp}
            >
              <PhoneOff className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{meta?.title ?? 'Humanitas Meeting'}</CardTitle>
          <CardDescription>Join as a guest — no account needed.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleJoin} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="guest-name">Your name</Label>
              <Input
                id="guest-name"
                placeholder="Enter your name"
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
              />
            </div>

            {meta?.requires_pin && (
              <div className="space-y-1.5">
                <Label htmlFor="guest-pin" className="flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5" /> Meeting PIN
                </Label>
                <Input
                  id="guest-pin"
                  type="password"
                  placeholder="Enter meeting PIN"
                  maxLength={20}
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  required
                />
              </div>
            )}

            <div className="flex items-center justify-between rounded-lg border px-3 py-2">
              <Label htmlFor="guest-video" className="text-sm font-normal">Join with camera</Label>
              <input
                id="guest-video"
                type="checkbox"
                checked={withVideo}
                onChange={(e) => setWithVideo(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? 'Joining lobby…' : 'Ask to join'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
