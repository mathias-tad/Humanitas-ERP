import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { useMessaging } from './MessagingContext';
import { useAuth } from './AuthContext';
import { api } from '@/lib/api';
import { MeshCall, type SignalData } from '@/lib/meshCall';
import { CALL_ERRORS } from '@/lib/callText';

export type CallKind = 'audio' | 'video';

/** A call as the server describes it. */
export interface CallInfo {
  id: string; conversationId: string; kind: CallKind; startedBy: string; direct: boolean;
  invited: string[]; members: string[]; state: 'ringing' | 'active' | 'ended'; createdAt: string; answeredAt: string | null;
}

export interface ActiveCall {
  info: CallInfo;
  /** outgoing: ringing the others; active: talking. */
  phase: 'outgoing' | 'active';
  startedAt: number | null;
  local: MediaStream | null;
  remote: Record<string, MediaStream>;
  /** Microphone / camera of the others, as they last told us. */
  remoteMedia: Record<string, { audio: boolean; video: boolean }>;
  muted: boolean;
  cameraOn: boolean;
  /** Sending the screen instead of the camera. */
  sharing: boolean;
  /** Who is sharing their screen now. */
  remoteSharing: Record<string, boolean>;
  /** Users with raised hands. */
  hands: string[];
  /** Latest ephemeral reaction. */
  lastReaction: { userId: string; emoji: string; at: number } | null;
  /** Call locked by host. */
  locked: boolean;
  /** Network quality indicator from WebRTC stats. */
  networkQuality: 'good' | 'fair' | 'poor';
  /** External guests waiting in lobby for host admission. */
  lobbyGuests: Array<{ guestId: string; displayName: string }>;
}

interface CallContextValue {
  incoming: CallInfo | null;
  call: ActiveCall | null;
  startCall: (conversationId: string, kind: CallKind, opts?: { sourceModel?: string; sourceId?: string; e2ee?: boolean }) => Promise<void>;
  accept: (withVideo: boolean) => Promise<void>;
  decline: () => void;
  hangUp: () => void;
  toggleMute: () => void;
  toggleCamera: () => Promise<void>;
  /** Share the screen (a window or a tab) in place of the camera, and back. */
  toggleShare: () => Promise<void>;
  raiseHand: () => void;
  sendReaction: (emoji: string) => void;
  hostAction: (action: 'mute_all' | 'remove' | 'lock' | 'unlock', targetUserId?: string) => void;
  admitGuest: (guestId: string, admit: boolean) => void;
  switchAudioDevice: (deviceId: string) => Promise<void>;
  switchVideoDevice: (deviceId: string) => Promise<void>;
}

const CallContext = createContext<CallContextValue | null>(null);

/** A soft ring while a call is incoming or outgoing (no sound file needed). */
function ringer() {
  let ctx: AudioContext | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  const beep = () => {
    if (!ctx) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 440;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.9);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 1);
  };
  return {
    start() {
      if (timer) return;
      try { ctx = new AudioContext(); } catch { ctx = null; }
      beep();
      timer = setInterval(beep, 2500);
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
      void ctx?.close().catch(() => undefined);
      ctx = null;
    },
  };
}

async function getMedia(video: boolean): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: video ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false,
    });
  } catch (e) {
    const name = (e as DOMException)?.name;
    throw new Error(name === 'NotAllowedError'
      ? 'Allow the microphone' + (video ? ' and camera' : '') + ' for this site to call'
      : name === 'NotFoundError' ? `No ${video ? 'camera or ' : ''}microphone was found` : 'The microphone could not be opened');
  }
}

/**
 * Voice and video calls in chat (featureslist §31) on the messaging socket: ringing, answering on
 * one window (the others stop ringing), mute, camera, hang up. Media goes peer to peer (WebRTC);
 * the server only passes the call's signalling between its members.
 */
export function CallProvider({ children }: { children: ReactNode }) {
  const { socket } = useMessaging();
  const { user } = useAuth();
  const me = user?.id ? String(user.id) : '';
  const [incoming, setIncoming] = useState<CallInfo | null>(null);
  const [call, setCall] = useState<ActiveCall | null>(null);
  const callRef = useRef<ActiveCall | null>(null);
  const mesh = useRef<MeshCall | null>(null);
  const ring = useRef(ringer());
  const ice = useRef<RTCIceServer[] | null>(null);
  callRef.current = call;

  const update = useCallback((f: (c: ActiveCall) => ActiveCall) => setCall((c) => (c ? f(c) : c)), []);

  const iceServers = useCallback(async () => {
    if (ice.current) return ice.current;
    const r = await api.get<{ iceServers: RTCIceServer[] }>('/messaging/calls/ice-servers').catch(() => ({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }));
    ice.current = r.iceServers;
    return r.iceServers;
  }, []);

  const screen = useRef<MediaStreamTrack | null>(null);

  const cleanup = useCallback(() => {
    ring.current.stop();
    screen.current?.stop();
    screen.current = null;
    mesh.current?.close();
    mesh.current = null;
    callRef.current?.local?.getTracks().forEach((t) => t.stop());
    setCall(null);
  }, []);

  const begin = useCallback(async (info: CallInfo, local: MediaStream, phase: ActiveCall['phase']) => {
    const servers = await iceServers();
    mesh.current = new MeshCall({
      iceServers: servers,
      localStream: local,
      send: (to: string, data: SignalData) => socket?.emit('call:signal', { callId: info.id, to, data }),
      onRemoteStream: (u, s) => update((c) => {
        const remote = { ...c.remote };
        if (s) remote[u] = s; else delete remote[u];
        return { ...c, remote };
      }),
    });
    setCall({
      info,
      phase,
      startedAt: phase === 'active' ? Date.now() : null,
      local,
      remote: {},
      remoteMedia: {},
      muted: false,
      cameraOn: info.kind === 'video',
      sharing: false,
      remoteSharing: {},
      hands: [],
      lastReaction: null,
      locked: false,
      networkQuality: 'good',
      lobbyGuests: [],
    });
  }, [iceServers, socket, update]);

  useEffect(() => {
    if (!socket) return;
    const onIncoming = (info: CallInfo) => {
      if (callRef.current) { socket.emit('call:decline', { callId: info.id }); return; }
      setIncoming(info);
      ring.current.start();
    };
    const onHandled = (d: { callId: string; by: string }) => {
      // Answered or declined on another window or phone.
      if (d.by !== socket.id) setIncoming((i) => { if (i?.id === d.callId) { ring.current.stop(); return null; } return i; });
    };
    const onJoined = (d: { callId: string; userId: string; members: string[] }) => {
      const c = callRef.current;
      if (!c || c.info.id !== d.callId) return;
      if (d.userId !== me && c.phase === 'outgoing') ring.current.stop();
      update((x) => ({ ...x, phase: 'active', startedAt: x.startedAt ?? Date.now(), info: { ...x.info, members: d.members } }));
    };
    const onSignal = (d: { callId: string; from: string; data: SignalData }) => {
      if (callRef.current?.info.id === d.callId) void mesh.current?.receive(d.from, d.data);
    };
    const onLeft = (d: { callId: string; userId: string }) => {
      if (callRef.current?.info.id !== d.callId) return;
      mesh.current?.drop(d.userId);
      update((x) => ({ ...x, info: { ...x.info, members: x.info.members.filter((m) => m !== d.userId) } }));
    };
    const onEnded = (d: { callId: string; reason: string }) => {
      setIncoming((i) => { if (i?.id === d.callId) { ring.current.stop(); return null; } return i; });
      if (callRef.current?.info.id !== d.callId) return;
      if (d.reason === 'declined') toast.info('The call was declined');
      else if (d.reason === 'missed' && callRef.current.phase === 'outgoing') toast.info('No answer');
      cleanup();
    };
    const onMedia = (d: { callId: string; userId: string; audio: boolean; video: boolean; screen?: boolean }) => {
      if (callRef.current?.info.id === d.callId) {
        update((x) => ({ ...x, remoteMedia: { ...x.remoteMedia, [d.userId]: { audio: d.audio, video: d.video } }, remoteSharing: { ...x.remoteSharing, [d.userId]: !!d.screen } }));
      }
    };
    const onHand = (d: { callId: string; hands: string[] }) => {
      if (callRef.current?.info.id === d.callId) update((x) => ({ ...x, hands: d.hands ?? [] }));
    };
    const onReaction = (d: { callId: string; userId: string; emoji: string }) => {
      if (callRef.current?.info.id === d.callId) {
        update((x) => ({ ...x, lastReaction: { userId: d.userId, emoji: d.emoji, at: Date.now() } }));
      }
    };
    const onHostMute = (d: { callId: string }) => {
      const c = callRef.current;
      if (!c || c.info.id !== d.callId || !c.local) return;
      c.local.getAudioTracks().forEach((t) => { t.enabled = false; });
      update((x) => ({ ...x, muted: true }));
      socket.emit('call:media', { callId: c.info.id, audio: false, video: c.cameraOn, screen: c.sharing });
      toast.info('Host muted everyone');
    };
    const onLocked = (d: { callId: string; locked: boolean }) => {
      if (callRef.current?.info.id === d.callId) update((x) => ({ ...x, locked: !!d.locked }));
    };
    const onRemoved = (d: { callId: string }) => {
      if (callRef.current?.info.id === d.callId) {
        toast.info('You were removed from the call by the host');
        cleanup();
      }
    };
    const onLobby = (d: { callId: string | null; guestId: string; displayName: string }) => {
      const c = callRef.current;
      if (!c) return;
      if (d.callId && d.callId !== c.info.id) return;
      update((x) => ({
        ...x,
        lobbyGuests: [...x.lobbyGuests.filter((g) => g.guestId !== d.guestId), { guestId: d.guestId, displayName: d.displayName }],
      }));
    };
    socket.on('call:incoming', onIncoming);
    socket.on('call:handled', onHandled);
    socket.on('call:joined', onJoined);
    socket.on('call:signal', onSignal);
    socket.on('call:left', onLeft);
    socket.on('call:ended', onEnded);
    socket.on('call:media', onMedia);
    socket.on('call:hand', onHand);
    socket.on('call:reaction', onReaction);
    socket.on('call:host_mute', onHostMute);
    socket.on('call:locked', onLocked);
    socket.on('call:removed', onRemoved);
    socket.on('call:lobby', onLobby);
    return () => {
      socket.off('call:incoming', onIncoming);
      socket.off('call:handled', onHandled);
      socket.off('call:joined', onJoined);
      socket.off('call:signal', onSignal);
      socket.off('call:left', onLeft);
      socket.off('call:ended', onEnded);
      socket.off('call:media', onMedia);
      socket.off('call:hand', onHand);
      socket.off('call:reaction', onReaction);
      socket.off('call:host_mute', onHostMute);
      socket.off('call:locked', onLocked);
      socket.off('call:removed', onRemoved);
      socket.off('call:lobby', onLobby);
    };
  }, [socket, me, update, cleanup]);

  // Periodically sample WebRTC RTT for network quality indicator.
  useEffect(() => {
    if (!call) return;
    const t = setInterval(async () => {
      if (!mesh.current) return;
      const q = await mesh.current.getNetworkQuality();
      update((x) => (x.networkQuality === q ? x : { ...x, networkQuality: q }));
    }, 5000);
    return () => clearInterval(t);
  }, [call?.info.id, update]);

  // Closing the tab hangs up.
  useEffect(() => {
    const bye = () => { const c = callRef.current; if (c) socket?.emit('call:leave', { callId: c.info.id }); };
    window.addEventListener('pagehide', bye);
    return () => window.removeEventListener('pagehide', bye);
  }, [socket]);

  const startCall = useCallback(async (conversationId: string, kind: CallKind, opts?: { sourceModel?: string; sourceId?: string; e2ee?: boolean }) => {
    if (!socket?.connected) { toast.error('Not connected to chat; try again in a moment'); return; }
    if (callRef.current) { toast.error(CALL_ERRORS.busy); return; }
    let local: MediaStream;
    try { local = await getMedia(kind === 'video'); } catch (e) { toast.error((e as Error).message); return; }
    const res: { ok: boolean; error?: string; call?: CallInfo } = await socket.timeout(8000).emitWithAck('call:start', { conversationId, kind, ...opts }).catch(() => ({ ok: false, error: 'unavailable' }));
    if (!res.ok || !res.call) {
      local.getTracks().forEach((t) => t.stop());
      toast.error(CALL_ERRORS[res.error ?? ''] ?? 'The call could not start');
      return;
    }
    await begin(res.call, local, 'outgoing');
    ring.current.start();
  }, [socket, begin]);

  const accept = useCallback(async (withVideo: boolean) => {
    const info = incoming;
    if (!info || !socket) return;
    ring.current.stop();
    setIncoming(null);
    let local: MediaStream;
    try { local = await getMedia(withVideo); } catch (e) { toast.error((e as Error).message); socket.emit('call:decline', { callId: info.id }); return; }
    const res: { ok: boolean; error?: string; call?: CallInfo } = await socket.timeout(8000).emitWithAck('call:accept', { callId: info.id }).catch(() => ({ ok: false, error: 'unavailable' }));
    if (!res.ok || !res.call) {
      local.getTracks().forEach((t) => t.stop());
      toast.error(CALL_ERRORS[res.error ?? ''] ?? 'The call could not be answered');
      return;
    }
    await begin({ ...res.call, kind: withVideo ? 'video' : res.call.kind }, local, 'active');
    if (!withVideo) update((c) => ({ ...c, cameraOn: false }));
    // The one who joins offers to everyone already talking.
    await mesh.current?.offerTo(res.call.members.filter((m) => m !== me));
  }, [incoming, socket, begin, me, update]);

  const decline = useCallback(() => {
    if (!incoming) return;
    ring.current.stop();
    socket?.emit('call:decline', { callId: incoming.id });
    setIncoming(null);
  }, [incoming, socket]);

  const hangUp = useCallback(() => {
    const c = callRef.current;
    if (c) socket?.emit('call:leave', { callId: c.info.id });
    cleanup();
  }, [socket, cleanup]);

  const tell = useCallback((c: ActiveCall, audio: boolean, video: boolean, sharing = c.sharing) => {
    socket?.emit('call:media', { callId: c.info.id, audio, video, screen: sharing });
  }, [socket]);

  const toggleMute = useCallback(() => {
    const c = callRef.current;
    if (!c?.local) return;
    const muted = !c.muted;
    c.local.getAudioTracks().forEach((t) => { t.enabled = !muted; });
    update((x) => ({ ...x, muted }));
    tell(c, !muted, c.cameraOn);
  }, [update, tell]);

  /** Camera on or off — works freely in any call (voice upgrades to video without reconnecting). */
  const toggleCamera = useCallback(async () => {
    const c = callRef.current;
    if (!c || !c.local) return;
    let video = c.local.getVideoTracks()[0];
    if (!video && !c.cameraOn) {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
        video = camStream.getVideoTracks()[0];
        if (!video) return;
        c.local.addTrack(video);
        await mesh.current?.addOrReplaceVideo(video);
        update((x) => ({ ...x, cameraOn: true }));
        tell(c, !c.muted, true);
      } catch {
        toast.error('Camera permission denied or unavailable');
      }
      return;
    }
    if (!video) return;
    const nextOn = !c.cameraOn;
    video.enabled = nextOn;
    update((x) => ({ ...x, cameraOn: nextOn }));
    tell(c, !c.muted, nextOn);
  }, [update, tell]);

  /** Screen sharing replaces the camera track on every connection (no reconnecting); stopping, or the browser's own "Stop sharing", puts the camera back. */
  const toggleShare = useCallback(async () => {
    const c = callRef.current;
    const camera = c?.local?.getVideoTracks()[0] ?? null;
    if (!c) return;
    const stop = () => {
      screen.current?.stop();
      screen.current = null;
      mesh.current?.replaceVideo(camera);
      update((x) => ({ ...x, sharing: false }));
      const now = callRef.current;
      if (now) tell(now, !now.muted, now.cameraOn, false);
    };
    if (c.sharing) { stop(); return; }
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const track = display.getVideoTracks()[0];
      if (!track) return;
      screen.current = track;
      track.onended = stop;
      await mesh.current?.addOrReplaceVideo(track);
      update((x) => ({ ...x, sharing: true }));
      tell(c, !c.muted, true, true);
    } catch {
      // Cancelled in the browser's picker: nothing to do.
    }
  }, [update, tell]);

  const raiseHand = useCallback(() => {
    const c = callRef.current;
    if (!c || !socket) return;
    const raised = !c.hands.includes(me);
    socket.emit('call:hand', { callId: c.info.id, raised });
  }, [socket, me]);

  const sendReaction = useCallback((emoji: string) => {
    const c = callRef.current;
    if (!c || !socket) return;
    socket.emit('call:reaction', { callId: c.info.id, emoji });
  }, [socket]);

  const hostAction = useCallback((action: 'mute_all' | 'remove' | 'lock' | 'unlock', targetUserId?: string) => {
    const c = callRef.current;
    if (!c || !socket) return;
    socket.emit('call:host', { callId: c.info.id, action, targetUserId });
  }, [socket]);

  const admitGuest = useCallback((guestId: string, admit: boolean) => {
    const c = callRef.current;
    if (!c || !socket) return;
    socket.emit('call:lobby_admit', { callId: c.info.id, guestId, admit });
    update((x) => ({ ...x, lobbyGuests: x.lobbyGuests.filter((g) => g.guestId !== guestId) }));
  }, [socket, update]);

  const switchAudioDevice = useCallback(async (deviceId: string) => {
    const c = callRef.current;
    if (!c?.local) return;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: deviceId }, echoCancellation: true, noiseSuppression: true } });
    const nextTrack = stream.getAudioTracks()[0];
    if (!nextTrack) return;
    nextTrack.enabled = !c.muted;
    c.local.getAudioTracks().forEach((t) => { c.local?.removeTrack(t); t.stop(); });
    c.local.addTrack(nextTrack);
  }, []);

  const switchVideoDevice = useCallback(async (deviceId: string) => {
    const c = callRef.current;
    if (!c?.local) return;
    const stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: deviceId } } });
    const nextTrack = stream.getVideoTracks()[0];
    if (!nextTrack) return;
    c.local.getVideoTracks().forEach((t) => { c.local?.removeTrack(t); t.stop(); });
    c.local.addTrack(nextTrack);
    await mesh.current?.addOrReplaceVideo(nextTrack);
    update((x) => ({ ...x, cameraOn: true }));
    tell(c, !c.muted, true);
  }, [update, tell]);

  return (
    <CallContext.Provider value={{
      incoming,
      call,
      startCall,
      accept,
      decline,
      hangUp,
      toggleMute,
      toggleCamera,
      toggleShare,
      raiseHand,
      sendReaction,
      hostAction,
      admitGuest,
      switchAudioDevice,
      switchVideoDevice,
    }}>
      {children}
    </CallContext.Provider>
  );
}

export function useCalls(): CallContextValue {
  const c = useContext(CallContext);
  if (!c) throw new Error('useCalls must be used within a CallProvider');
  return c;
}

/** Calls are optional for components that may render outside the provider (tests, public pages). */
export function useOptionalCalls(): CallContextValue | null {
  return useContext(CallContext);
}
