import React, { useEffect, useReducer, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Pause,
  Phone,
  PhoneForwarded,
  PhoneIncoming,
  PhoneOff,
  Play,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useERPModules } from '@/context/ModuleContext';
import { useRecordDrawer } from '@/components/platform/RecordDrawer';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  useCompanionPairings,
  useCreateCall,
  useDialOnPairedPhone,
  useSoftphoneCredentials,
  useUpdateCall,
  useVoipCalls,
} from '@/hooks/useVoip';
import { Smartphone } from 'lucide-react';
import {
  INITIAL_SOFTPHONE_STATE,
  formatCallDuration,
  softphoneReducer,
} from './softphoneState';

const DIAL_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];

/**
 * Floating WebRTC softphone dock available on every page while `voip` is active.
 * Gracefully falls back when microphone permission or SIP WSS is not configured.
 */
export const VoipSoftphoneDock: React.FC = () => {
  const { isAuthenticated, hasPermission } = useAuth();
  const { isModuleSubscribed } = useERPModules();
  const { open: openDrawer } = useRecordDrawer();

  const canUse =
    isAuthenticated &&
    isModuleSubscribed('voip') &&
    (hasPermission('view_calls') || hasPermission('create_calls'));

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'keypad' | 'recent'>('keypad');
  const [transferTarget, setTransferTarget] = useState('');
  const [showTransfer, setShowTransfer] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [state, dispatch] = useReducer(softphoneReducer, INITIAL_SOFTPHONE_STATE);

  const { data: creds } = useSoftphoneCredentials(canUse);
  const { data: recentData } = useVoipCalls(canUse ? { page: 1, limit: 8 } : {});
  const { data: pairings = [] } = useCompanionPairings(canUse);
  const createCall = useCreateCall();
  const dialOnPhone = useDialOnPairedPhone();
  const updateCall = useUpdateCall();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const sipSessionRef = useRef<any>(null);
  const sipUaRef = useRef<any>(null);

  // Live call timer
  useEffect(() => {
    if (state.phase !== 'in_call' || !state.activeCall?.answeredAt) {
      setElapsed(0);
      return;
    }
    const id = window.setInterval(() => {
      const start = state.activeCall?.answeredAt ?? Date.now();
      setElapsed(Math.floor((Date.now() - start) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [state.phase, state.activeCall?.answeredAt]);

  // Listen for click-to-call events from PhoneActionSlot
  useEffect(() => {
    if (!canUse) return;
    const onDial = (e: Event) => {
      const detail = (e as CustomEvent).detail as {
        phone?: string;
        contactId?: string | null;
        sourceModel?: string;
        sourceId?: string;
      };
      if (!detail?.phone) return;
      setOpen(true);
      setTab('keypad');
      dispatch({ type: 'SET_DIAL_INPUT', value: detail.phone });
      void startCall(detail.phone, detail.contactId ?? null, detail.sourceModel, detail.sourceId);
    };
    window.addEventListener('voip:dial', onDial);
    return () => window.removeEventListener('voip:dial', onDial);
  }, [canUse, creds]);

  // Listen for Phone Companion / WebSocket screen pops
  useEffect(() => {
    if (!canUse) return;
    const onScreenPop = (e: Event) => {
      const detail = (e as CustomEvent).detail as {
        call?: { id?: string; direction?: 'inbound' | 'outbound'; from_number?: string; to_number?: string };
        match?: { contact_id?: string | null; contact_name?: string | null; entity_type?: string | null; entity_id?: string | null };
        phone_number?: string;
      };
      const remote =
        detail?.phone_number ||
        (detail?.call?.direction === 'inbound' ? detail?.call?.from_number : detail?.call?.to_number) ||
        '';
      if (!remote) return;
      setOpen(true);
      dispatch({
        type: 'INCOMING_RING',
        call: {
          id: detail?.call?.id,
          direction: detail?.call?.direction ?? 'inbound',
          remoteNumber: remote,
          contactId: detail?.match?.contact_id ?? null,
          contactName: detail?.match?.contact_name ?? null,
          entityType: (detail?.match?.entity_type as any) ?? (detail?.match?.contact_id ? 'contact' : null),
          entityId: detail?.match?.entity_id ?? detail?.match?.contact_id ?? null,
          startedAt: Date.now(),
        },
      });
    };
    window.addEventListener('voip:screen_pop', onScreenPop);
    return () => window.removeEventListener('voip:screen_pop', onScreenPop);
  }, [canUse]);

  // Connect to /messaging WebSocket for live voip:screen_pop & voip:incoming_call
  useEffect(() => {
    if (!canUse || typeof window === 'undefined') return;
    let active = true;
    let socket: any = null;
    (async () => {
      try {
        const { io } = await import('socket.io-client');
        if (!active) return;
        const apiBase = (import.meta.env.VITE_API_URL || 'http://localhost:3002/api/v1').replace(/\/api\/v1\/?$/, '');
        socket = io(`${apiBase}/messaging`, { withCredentials: true, transports: ['websocket', 'polling'] });
        const forward = (payload: any) => {
          window.dispatchEvent(new CustomEvent('voip:screen_pop', { detail: payload }));
        };
        socket.on('voip:screen_pop', forward);
        socket.on('voip:incoming_call', forward);
      } catch {
        // Ignore in headless tests
      }
    })();
    return () => {
      active = false;
      socket?.disconnect?.();
    };
  }, [canUse]);

  // Lazy SIP.js registration when WebRTC credentials are ready
  useEffect(() => {
    if (!canUse || !creds?.registered || !creds.wss_url || !creds.sip_username || !creds.sip_password) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const sip = await import('sip.js');
        if (cancelled) return;
        const uri = sip.UserAgent.makeURI(`sip:${creds.sip_username}@${creds.sip_domain}`);
        if (!uri) return;
        const ua = new sip.UserAgent({
          uri,
          transportOptions: { server: creds.wss_url },
          authorizationUsername: creds.sip_username ?? undefined,
          authorizationPassword: creds.sip_password ?? undefined,
          delegate: {
            onInvite: (invitation: any) => {
              sipSessionRef.current = invitation;
              const fromUri = invitation.remoteIdentity?.uri?.user || 'Unknown';
              setOpen(true);
              dispatch({
                type: 'INCOMING_RING',
                call: {
                  direction: 'inbound',
                  remoteNumber: fromUri,
                  startedAt: Date.now(),
                },
              });
            },
          },
        });
        await ua.start();
        const registerer = new sip.Registerer(ua);
        await registerer.register();
        sipUaRef.current = ua;
      } catch (err) {
        dispatch({
          type: 'SET_ERROR',
          message: err instanceof Error ? err.message : 'SIP registration failed',
        });
      }
    })();

    return () => {
      cancelled = true;
      sipUaRef.current?.stop?.().catch?.(() => {});
      sipUaRef.current = null;
    };
  }, [canUse, creds?.registered, creds?.wss_url, creds?.sip_username, creds?.sip_domain]);

  if (!canUse) return null;

  async function ensureMicrophone(): Promise<boolean> {
    if (!navigator.mediaDevices?.getUserMedia) return true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      return true;
    } catch {
      dispatch({
        type: 'SET_ERROR',
        message: 'Microphone permission denied. Allow microphone access in your browser to place WebRTC calls.',
      });
      return false;
    }
  }

  async function startCall(
    phone: string,
    contactId: string | null = null,
    sourceModel?: string,
    sourceId?: string,
  ) {
    const number = phone.trim();
    if (!number) return;
    if (creds?.registered) {
      const ok = await ensureMicrophone();
      if (!ok) return;
    }

    dispatch({
      type: 'START_OUTBOUND',
      call: {
        direction: 'outbound',
        remoteNumber: number,
        contactId,
        entityType: sourceModel ?? null,
        entityId: sourceId ?? null,
        startedAt: Date.now(),
      },
    });

    try {
      const created = await createCall.mutateAsync({
        direction: 'outbound',
        to_number: number,
        contact_id: contactId,
        source_model: sourceModel ?? null,
        source_id: sourceId ?? null,
        channel: 'voip',
        status: 'in_progress',
        dial_provider: creds?.provider !== 'sip_webrtc',
      });

      if (sipUaRef.current && creds?.sip_domain) {
        const sip = await import('sip.js');
        const target = sip.UserAgent.makeURI(`sip:${number}@${creds.sip_domain}`);
        if (target) {
          const inviter = new sip.Inviter(sipUaRef.current, target);
          sipSessionRef.current = inviter;
          await inviter.invite();
        }
      }

      dispatch({
        type: 'ANSWER',
      });
      if (created?.id) {
        dispatch({
          type: 'START_OUTBOUND',
          call: {
            id: created.id,
            direction: 'outbound',
            remoteNumber: number,
            contactId: created.contact_id ?? contactId,
            entityType: sourceModel ?? (created.contact_id ? 'contact' : null),
            entityId: sourceId ?? created.contact_id ?? null,
            startedAt: Date.now(),
            answeredAt: Date.now(),
          },
        });
        dispatch({ type: 'ANSWER' });
      }
    } catch (err) {
      dispatch({
        type: 'SET_ERROR',
        message: err instanceof Error ? err.message : 'Unable to start call',
      });
      dispatch({ type: 'END' });
    }
  }

  async function answerIncoming() {
    const ok = await ensureMicrophone();
    if (!ok) return;
    try {
      await sipSessionRef.current?.accept?.();
    } catch {
      // ignore if simulated/webhook call
    }
    dispatch({ type: 'ANSWER' });
  }

  async function hangup() {
    try {
      await sipSessionRef.current?.bye?.();
      await sipSessionRef.current?.cancel?.();
    } catch {
      // ignore
    }
    const callId = state.activeCall?.id;
    const wasAnswered = Boolean(state.activeCall?.answeredAt);
    const duration = wasAnswered
      ? Math.max(0, Math.floor((Date.now() - (state.activeCall?.answeredAt ?? Date.now())) / 1000))
      : 0;

    if (callId) {
      await updateCall
        .mutateAsync({
          id: callId,
          status: wasAnswered ? 'answered' : 'missed',
          duration_seconds: duration,
          ended_at: new Date().toISOString(),
        })
        .catch(() => {});
    }
    sipSessionRef.current = null;
    dispatch({ type: 'END', missed: !wasAnswered && state.activeCall?.direction === 'inbound' });
    setShowTransfer(false);
    window.setTimeout(() => dispatch({ type: 'RESET_TO_IDLE' }), 1500);
  }

  async function sendTransfer() {
    if (!transferTarget.trim() || !state.activeCall?.id) return;
    try {
      if (sipSessionRef.current?.refer && creds?.sip_domain) {
        const sip = await import('sip.js');
        const targetUri = sip.UserAgent.makeURI(`sip:${transferTarget.trim()}@${creds.sip_domain}`);
        if (targetUri) await sipSessionRef.current.refer(targetUri);
      }
      setShowTransfer(false);
      setTransferTarget('');
    } catch (err) {
      dispatch({
        type: 'SET_ERROR',
        message: err instanceof Error ? err.message : 'Transfer failed',
      });
    }
  }

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2">
      <audio ref={audioRef} autoPlay className="hidden" />

      {open && (
        <div className="w-80 rounded-2xl border border-border bg-card text-card-foreground shadow-xl overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border bg-muted/40 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  creds?.registered ? 'bg-success' : 'bg-muted-foreground'
                }`}
              />
              <span className="text-sm font-semibold">
                Phone {creds?.extension ? `(${creds.extension})` : ''}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant={tab === 'keypad' ? 'secondary' : 'ghost'}
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => setTab('keypad')}
              >
                Keypad
              </Button>
              <Button
                type="button"
                variant={tab === 'recent' ? 'secondary' : 'ghost'}
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => {
                  setTab('recent');
                  dispatch({ type: 'CLEAR_MISSED' });
                }}
              >
                Recent
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Close softphone"
                title="Close softphone"
                onClick={() => setOpen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {state.lastError && (
            <div className="border-b border-destructive/20 bg-destructive-surface px-3 py-2 text-xs text-destructive">
              {state.lastError}
            </div>
          )}

          {/* Active / Ringing Call Screen Pop */}
          {state.activeCall && state.phase !== 'idle' ? (
            <div className="p-4 space-y-3">
              <div className="rounded-xl border border-border bg-muted/30 p-3 text-center space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <PhoneIncoming className="h-3.5 w-3.5 text-primary" />
                  <span>
                    {state.phase === 'ringing'
                      ? state.activeCall.direction === 'inbound'
                        ? 'Incoming call...'
                        : 'Calling...'
                      : state.phase === 'in_call'
                        ? formatCallDuration(elapsed)
                        : 'Call ended'}
                  </span>
                </div>
                <p className="text-base font-bold text-foreground">
                  {state.activeCall.contactName || state.activeCall.remoteNumber}
                </p>
                {state.activeCall.contactName && (
                  <p className="text-xs text-muted-foreground">{state.activeCall.remoteNumber}</p>
                )}
                {state.activeCall.entityType && state.activeCall.entityId && (
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="h-6 px-1 text-xs"
                    onClick={() =>
                      openDrawer({
                        type: state.activeCall!.entityType!,
                        mode: 'edit',
                        id: state.activeCall!.entityId!,
                      })
                    }
                  >
                    Open matching record
                  </Button>
                )}
              </div>

              <div className="flex items-center justify-center gap-2">
                {state.phase === 'ringing' && state.activeCall.direction === 'inbound' && (
                  <Button
                    type="button"
                    size="sm"
                    className="gap-1.5"
                    onClick={answerIncoming}
                  >
                    <Phone className="h-4 w-4" />
                    Answer
                  </Button>
                )}
                {state.phase === 'in_call' && (
                  <>
                    <Button
                      type="button"
                      variant={state.muted ? 'secondary' : 'outline'}
                      size="icon"
                      aria-label={state.muted ? 'Unmute microphone' : 'Mute microphone'}
                      title={state.muted ? 'Unmute' : 'Mute'}
                      onClick={() => dispatch({ type: 'TOGGLE_MUTE' })}
                    >
                      {state.muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                    </Button>
                    <Button
                      type="button"
                      variant={state.onHold ? 'secondary' : 'outline'}
                      size="icon"
                      aria-label={state.onHold ? 'Resume call' : 'Hold call'}
                      title={state.onHold ? 'Resume' : 'Hold'}
                      onClick={() => dispatch({ type: 'TOGGLE_HOLD' })}
                    >
                      {state.onHold ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                    </Button>
                    <Button
                      type="button"
                      variant={showTransfer ? 'secondary' : 'outline'}
                      size="icon"
                      aria-label="Transfer call"
                      title="Transfer call"
                      onClick={() => setShowTransfer((v) => !v)}
                    >
                      <PhoneForwarded className="h-4 w-4" />
                    </Button>
                  </>
                )}
                <Button
                  type="button"
                  variant="destructive"
                  size="icon"
                  aria-label="Hang up"
                  title="Hang up"
                  onClick={hangup}
                >
                  <PhoneOff className="h-4 w-4" />
                </Button>
              </div>

              {showTransfer && (
                <div className="flex gap-1.5 pt-1">
                  <Input
                    value={transferTarget}
                    onChange={(e) => setTransferTarget(e.target.value)}
                    placeholder="Extension or phone..."
                    className="h-8 text-xs"
                  />
                  <Button type="button" size="sm" className="h-8 text-xs" onClick={sendTransfer}>
                    Transfer
                  </Button>
                </div>
              )}
            </div>
          ) : tab === 'keypad' ? (
            <div className="p-3.5 space-y-3">
              <Input
                value={state.dialInput}
                onChange={(e) => dispatch({ type: 'SET_DIAL_INPUT', value: e.target.value })}
                placeholder="+251911000000"
                className="text-center font-mono text-base"
              />
              <div className="grid grid-cols-3 gap-1.5">
                {DIAL_KEYS.map((k) => (
                  <Button
                    key={k}
                    type="button"
                    variant="outline"
                    className="h-10 font-mono text-sm font-semibold"
                    onClick={() => dispatch({ type: 'APPEND_DIGIT', digit: k })}
                  >
                    {k}
                  </Button>
                ))}
              </div>
              <div className="flex gap-1.5">
                <Button
                  type="button"
                  className="flex-1 gap-2"
                  disabled={!state.dialInput.trim() || createCall.isPending}
                  onClick={() => void startCall(state.dialInput)}
                >
                  <Phone className="h-4 w-4" />
                  Call
                </Button>
                {pairings.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Dial via paired phone"
                    title={`Ring out via ${pairings[0].device_name}`}
                    disabled={!state.dialInput.trim() || dialOnPhone.isPending}
                    onClick={() => {
                      void dialOnPhone.mutateAsync({
                        phone_number: state.dialInput.trim(),
                        device_id: pairings[0].id,
                      });
                    }}
                  >
                    <Smartphone className="h-4 w-4 text-primary" />
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="max-h-72 overflow-y-auto divide-y divide-border">
              {(recentData?.data ?? []).length === 0 ? (
                <p className="p-6 text-center text-xs text-muted-foreground">No recent calls</p>
              ) : (
                (recentData?.data ?? []).map((c) => {
                  const remote = c.direction === 'inbound' ? c.from_number : c.to_number;
                  return (
                    <div
                      key={c.id}
                      className="flex items-center justify-between px-3.5 py-2.5 hover:bg-muted/40"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-foreground">
                          {c.contact_name || remote}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {c.direction} · {c.status} · {c.duration_seconds}s
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Call ${remote}`}
                        title={`Call ${remote}`}
                        onClick={() => {
                          setTab('keypad');
                          dispatch({ type: 'SET_DIAL_INPUT', value: remote });
                          void startCall(remote, c.contact_id);
                        }}
                      >
                        <Phone className="h-3.5 w-3.5 text-primary" />
                      </Button>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {/* Dock Trigger Pill */}
      <Button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          dispatch({ type: 'CLEAR_MISSED' });
        }}
        className="relative h-11 rounded-full px-4 shadow-lg gap-2"
        aria-label="Toggle VoIP Softphone"
        title="VoIP Softphone"
      >
        <Phone className="h-4 w-4" />
        <span className="text-xs font-semibold">
          {state.phase === 'in_call'
            ? formatCallDuration(elapsed)
            : state.phase === 'ringing'
              ? 'Ringing...'
              : 'Softphone'}
        </span>
        {state.missedCount > 0 && (
          <span className="ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[10px] font-bold text-destructive-foreground">
            {state.missedCount}
          </span>
        )}
      </Button>
    </div>
  );
};
