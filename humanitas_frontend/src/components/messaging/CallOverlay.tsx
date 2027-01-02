import { useEffect, useRef, useState } from 'react';
import {
  Hand,
  Lock,
  Link2,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  MonitorX,
  Phone,
  PhoneOff,
  PictureInPicture2,
  Send,
  Smile,
  Unlock,
  Users,
  Video,
  VideoOff,
  Wifi,
  X,
} from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { parseCallLine, callLineText } from '@/lib/callText';
import { useAuth } from '@/context/AuthContext';
import { useMessaging } from '@/context/MessagingContext';
import { useOptionalCalls, type ActiveCall } from '@/context/CallContext';
import { callClock } from '@/lib/callText';
import { GuestInviteDialog } from './GuestInviteDialog';

/** Chat with the people in the call without leaving it: the call's own conversation. */
export function InCallChat({ conversationId, onClose }: { conversationId: string; onClose: () => void }) {
  const { messages, activeConversation, setActiveConversationId, sendMessage } = useMessaging();
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { if (activeConversation?.id !== conversationId) setActiveConversationId(conversationId); }, [conversationId, activeConversation?.id, setActiveConversationId]);
  const shown = activeConversation?.id === conversationId ? messages.slice(-50) : [];
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'end' }); }, [shown.length]);
  const send = () => {
    const content = text.trim();
    if (!content) return;
    setText('');
    void sendMessage({ conversationId, content, messageType: 'text' });
  };
  return (
    <div className="flex w-64 shrink-0 flex-col border-l bg-card" aria-label="Chat in the call">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <span className="text-xs font-semibold">Chat</span>
        <Button variant="ghost" size="icon" className="h-6 w-6" aria-label="Close the chat" title="Close the chat" onClick={onClose}><X className="h-3.5 w-3.5" /></Button>
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto p-2 text-xs">
        {shown.length === 0 && <p className="text-muted-foreground">Messages you send here go to the conversation too.</p>}
        {shown.map((m) => {
          const line = m.messageType === 'call' ? parseCallLine(m.content) : null;
          return (
            <div key={m.id}>
              <span className="font-medium">{m.sender?.full_name ?? 'Someone'}</span>{' '}
              <span className="text-muted-foreground">{line ? callLineText(line) : m.messageType === 'text' ? m.content : `(${m.messageType})`}</span>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <div className="flex gap-1 border-t p-2">
        <Input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') send(); }} placeholder="Message" aria-label="Message to the call" className="h-8 text-xs" />
        <Button size="icon" className="h-8 w-8" aria-label="Send" title="Send" onClick={send}><Send className="h-3.5 w-3.5" /></Button>
      </div>
    </div>
  );
}

function VideoTile({ stream, muted, label, mirrored, small, whole }: { stream: MediaStream; muted?: boolean; label: string; mirrored?: boolean; small?: boolean; whole?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream; }, [stream]);
  return (
    <div className={`relative overflow-hidden rounded-lg bg-foreground/90 ${small ? 'h-28 w-40' : 'h-full w-full'}`}>
      <video ref={ref} autoPlay playsInline muted={muted} className={`h-full w-full ${whole ? 'object-contain' : 'object-cover'} ${mirrored ? '-scale-x-100' : ''}`} aria-label={label} />
      <span className="absolute bottom-1 left-2 rounded bg-background/70 px-1.5 text-[11px]">{label}</span>
    </div>
  );
}

/** Plays a person's audio in a voice call (no video element on screen). */
function AudioOnly({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => { if (ref.current) ref.current.srcObject = stream; }, [stream]);
  return <audio ref={ref} autoPlay />;
}

function useClock(start: number | null) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!start) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [start]);
  return start ? callClock((Date.now() - start) / 1000) : null;
}

function CallWindow({ call, name, nameOf }: { call: ActiveCall; name: string; nameOf: (id: string) => string }) {
  const calls = useOptionalCalls()!;
  const { user } = useAuth();
  const me = user?.id ? String(user.id) : '';
  const isHost = call.info.startedBy === me;
  const clock = useClock(call.startedAt);
  const video = call.info.kind === 'video' || call.cameraOn || call.sharing || Object.values(call.remoteSharing).some(Boolean);
  const others = Object.entries(call.remote);
  const hasCamera = !!call.local?.getVideoTracks().length;
  const [chatOpen, setChatOpen] = useState(false);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [pip, setPip] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const sharer = Object.entries(call.remoteSharing).find(([, on]) => on)?.[0];
  const handRaised = call.hands.includes(me);
  return (
    <div role="dialog" aria-label={`Call with ${name}`}
      className={`fixed z-[1100] flex flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl ${pip ? 'bottom-6 right-6 h-56 w-80' : video ? `bottom-6 right-6 h-[480px] ${chatOpen ? 'w-[900px]' : 'w-[640px]'} max-h-[calc(100vh-48px)] max-w-[calc(100vw-48px)]` : `bottom-6 right-6 ${chatOpen ? 'h-[420px] w-[580px]' : 'w-[360px]'}`}`}>
      <div className="flex items-center justify-between border-b px-4 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold flex items-center gap-1.5">
            {name}
            {call.locked && <Lock className="h-3.5 w-3.5 text-muted-foreground" />}
          </p>
          <p className="text-xs text-muted-foreground flex items-center gap-2">
            <span>{call.phase === 'outgoing' ? 'Calling…' : clock ?? 'Connecting…'}</span>
            <Badge variant="outline" className="h-4 px-1 text-[10px] gap-1">
              <Wifi className="h-2.5 w-2.5" />
              {call.networkQuality}
            </Badge>
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {call.lastReaction && Date.now() - call.lastReaction.at < 5000 && (
            <Badge variant="secondary" className="text-xs">
              {call.lastReaction.emoji} {nameOf(call.lastReaction.userId)}
            </Badge>
          )}
          <span className="text-xs text-muted-foreground">{sharer ? `${nameOf(sharer)} is sharing their screen` : call.sharing ? 'You are sharing your screen' : video ? 'Video call' : 'Voice call'}</span>
          <Button variant="ghost" size="icon" className="h-6 w-6" aria-label="Picture in picture" title="Picture in picture" onClick={() => setPip((p) => !p)}>
            <PictureInPicture2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
      {call.lobbyGuests.length > 0 && isHost && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-3 py-1.5 text-xs">
          <span>{call.lobbyGuests[0].displayName} is waiting in the lobby</span>
          <div className="flex gap-1">
            <Button size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => calls.admitGuest(call.lobbyGuests[0].guestId, false)}>Decline</Button>
            <Button size="sm" className="h-6 px-2 text-xs" onClick={() => calls.admitGuest(call.lobbyGuests[0].guestId, true)}>Admit</Button>
          </div>
        </div>
      )}
      <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
      {video ? (
        <div className="relative flex-1 bg-foreground/95 p-2">
          {others.length === 0 ? (
            <div className="flex h-full items-center justify-center text-sm text-background/80">{call.phase === 'outgoing' ? `Calling ${name}…` : 'Connecting…'}</div>
          ) : (
            <div className={`grid h-full gap-2 ${others.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {others.map(([u, s]) => (
                <VideoTile key={u} stream={s} whole={!!call.remoteSharing[u]} label={`${nameOf(u)}${call.remoteSharing[u] ? ' (screen)' : ''}${call.remoteMedia[u]?.audio === false ? ' (muted)' : ''}`} />
              ))}
            </div>
          )}
          {call.local && hasCamera && (
            <div className="absolute bottom-3 right-3"><VideoTile stream={call.local} muted mirrored small label={call.sharing ? 'You (sharing your screen)' : call.cameraOn ? 'You' : 'You (camera off)'} /></div>
          )}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 px-4 py-6">
          <Avatar className="h-16 w-16"><AvatarFallback className="bg-primary/10 text-xl text-primary">{name[0] ?? '?'}</AvatarFallback></Avatar>
          <p className="text-xs text-muted-foreground">
            {others.length > 1 ? `${others.length + 1} people in the call` : call.phase === 'outgoing' ? 'Ringing…' : 'Connected'}
          </p>
          {others.map(([u, s]) => <AudioOnly key={u} stream={s} />)}
        </div>
      )}
      </div>
      {chatOpen && <InCallChat conversationId={call.info.conversationId} onClose={() => setChatOpen(false)} />}
      {rosterOpen && (
        <div className="flex w-56 shrink-0 flex-col border-l bg-card p-2 text-xs space-y-1.5" aria-label="Call participants">
          <div className="flex items-center justify-between border-b pb-1.5">
            <span className="font-semibold">Participants ({call.info.members.length})</span>
            {isHost && (
              <div className="flex gap-1">
                <Button variant="ghost" size="icon" className="h-6 w-6" aria-label="Mute all" title="Mute all participants" onClick={() => calls.hostAction('mute_all')}>
                  <MicOff className="h-3.5 w-3.5" />
                </Button>
                <Button variant="ghost" size="icon" className="h-6 w-6" aria-label={call.locked ? 'Unlock call' : 'Lock call'} title={call.locked ? 'Unlock call' : 'Lock call'} onClick={() => calls.hostAction(call.locked ? 'unlock' : 'lock')}>
                  {call.locked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                </Button>
              </div>
            )}
          </div>
          {call.info.members.map((m) => (
            <div key={m} className="flex items-center justify-between py-0.5">
              <span className="truncate">{m === me ? 'You' : nameOf(m)}{call.hands.includes(m) ? ' ✋' : ''}</span>
              {isHost && m !== me && (
                <Button variant="ghost" size="sm" className="h-5 px-1.5 text-[10px] text-destructive" onClick={() => calls.hostAction('remove', m)}>Remove</Button>
              )}
            </div>
          ))}
        </div>
      )}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2 border-t px-4 py-3">
        <Button variant={call.muted ? 'destructive' : 'outline'} size="icon" className="h-9 w-9 rounded-full"
          aria-label={call.muted ? 'Unmute' : 'Mute'} title={call.muted ? 'Unmute your microphone' : 'Mute your microphone'} onClick={calls.toggleMute}>
          {call.muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </Button>
        <Button variant={call.cameraOn ? 'outline' : 'secondary'} size="icon" className="h-9 w-9 rounded-full"
          aria-label={call.cameraOn ? 'Turn camera off' : 'Turn camera on'} title={call.cameraOn ? 'Turn your camera off' : 'Turn your camera on'} onClick={() => void calls.toggleCamera()}>
          {call.cameraOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
        </Button>
        <Button variant={call.sharing ? 'default' : 'outline'} size="icon" className="h-9 w-9 rounded-full"
          aria-label={call.sharing ? 'Stop sharing your screen' : 'Share your screen'} title={call.sharing ? 'Stop sharing your screen' : 'Share your screen, a window or a tab'} onClick={() => void calls.toggleShare()}>
          {call.sharing ? <MonitorX className="h-4 w-4" /> : <MonitorUp className="h-4 w-4" />}
        </Button>
        <Button variant={handRaised ? 'default' : 'outline'} size="icon" className="h-9 w-9 rounded-full"
          aria-label={handRaised ? 'Lower hand' : 'Raise hand'} title={handRaised ? 'Lower hand' : 'Raise hand'} onClick={calls.raiseHand}>
          <Hand className="h-4 w-4" />
        </Button>
        <Button variant="outline" size="icon" className="h-9 w-9 rounded-full"
          aria-label="Send reaction" title="Send 👍 reaction" onClick={() => calls.sendReaction('👍')}>
          <Smile className="h-4 w-4" />
        </Button>
        <Button variant={rosterOpen ? 'default' : 'outline'} size="icon" className="h-9 w-9 rounded-full"
          aria-label="Participants" title="Participants & host controls" onClick={() => setRosterOpen((r) => !r)}>
          <Users className="h-4 w-4" />
        </Button>
        {isHost && (
          <Button variant="outline" size="icon" className="h-9 w-9 rounded-full"
            aria-label="Invite guest" title="Create external guest invite link" onClick={() => setInviteOpen(true)}>
            <Link2 className="h-4 w-4" />
          </Button>
        )}
        <Button variant={chatOpen ? 'default' : 'outline'} size="icon" className="h-9 w-9 rounded-full"
          aria-label={chatOpen ? 'Hide the chat' : 'Chat in the call'} title={chatOpen ? 'Hide the chat' : 'Chat with the people in the call'} onClick={() => setChatOpen((o) => !o)}>
          <MessageSquare className="h-4 w-4" />
        </Button>
        <Button variant="destructive" size="icon" className="h-9 w-9 rounded-full" aria-label="Hang up" title="Hang up" onClick={calls.hangUp}>
          <PhoneOff className="h-4 w-4" />
        </Button>
      </div>
      {inviteOpen && (
        <GuestInviteDialog
          open={inviteOpen}
          onOpenChange={setInviteOpen}
          conversationId={call.info.conversationId}
          callId={call.info.id}
        />
      )}
    </div>
  );
}

/**
 * The incoming-call card and the call window, above every page while chat is connected.
 */
export function CallOverlay() {
  const calls = useOptionalCalls();
  const { conversations } = useMessaging();
  if (!calls) return null;
  const { incoming, call } = calls;
  const convName = (id: string | undefined) => conversations.find((c) => c.id === id)?.name || 'Chat';
  const nameOf = (userId: string) => {
    const guest = call?.lobbyGuests.find((g) => g.guestId === userId);
    if (guest) return `${guest.displayName} (Guest)`;
    if (String(userId).startsWith('guest-')) return 'External Guest';
    for (const c of conversations) {
      const p = c.participants?.find((x) => String(x.userId) === String(userId));
      if (p) return p.user?.full_name ?? 'Someone';
    }
    return 'Someone';
  };
  return (
    <>
      {incoming && (
        <div role="alertdialog" aria-label="Incoming call"
          className="fixed right-6 top-6 z-[1100] w-[320px] rounded-2xl border bg-card p-4 shadow-2xl animate-in slide-in-from-top-4">
          <p className="text-xs text-muted-foreground">Incoming {incoming.kind === 'video' ? 'video' : 'voice'} call</p>
          <p className="truncate text-base font-semibold">{incoming.direct ? nameOf(incoming.startedBy) : `${nameOf(incoming.startedBy)} · ${convName(incoming.conversationId)}`}</p>
          <div className="mt-4 flex items-center justify-end gap-2">
            <Button variant="destructive" size="sm" onClick={calls.decline} title="Decline the call"><PhoneOff className="mr-1 h-4 w-4" /> Decline</Button>
            {incoming.kind === 'video' && (
              <Button variant="outline" size="sm" onClick={() => void calls.accept(false)} title="Answer without your camera"><Phone className="mr-1 h-4 w-4" /> Voice</Button>
            )}
            <Button size="sm" onClick={() => void calls.accept(incoming.kind === 'video')} title="Answer the call">
              {incoming.kind === 'video' ? <Video className="mr-1 h-4 w-4" /> : <Phone className="mr-1 h-4 w-4" />} Answer
            </Button>
          </div>
        </div>
      )}
      {call && <CallWindow call={call} name={convName(call.info.conversationId)} nameOf={nameOf} />}
    </>
  );
}

/** Voice and video call buttons for a conversation's header (not in channels). */
export function CallButtons({ conversationId, type }: { conversationId: string; type?: string }) {
  const calls = useOptionalCalls();
  if (!calls || type === 'channel' || type === 'broadcast') return null;
  const busy = !!calls.call;
  return (
    <div className="flex items-center">
      <Button variant="ghost" size="icon" className="h-8 w-8" disabled={busy} aria-label="Voice call" title={busy ? 'You are in a call' : 'Start a voice call'}
        onClick={() => void calls.startCall(conversationId, 'audio')}>
        <Phone className="h-4 w-4" />
      </Button>
      <Button variant="ghost" size="icon" className="h-8 w-8" disabled={busy} aria-label="Video call" title={busy ? 'You are in a call' : 'Start a video call'}
        onClick={() => void calls.startCall(conversationId, 'video')}>
        <Video className="h-4 w-4" />
      </Button>
    </div>
  );
}
