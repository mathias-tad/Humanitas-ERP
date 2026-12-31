import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const calls = {
  incoming: null as unknown,
  call: null as unknown,
  startCall: vi.fn(),
  accept: vi.fn(),
  decline: vi.fn(),
  hangUp: vi.fn(),
  toggleMute: vi.fn(),
  toggleCamera: vi.fn(),
  toggleShare: vi.fn(),
  raiseHand: vi.fn(),
  sendReaction: vi.fn(),
  hostAction: vi.fn(),
  admitGuest: vi.fn(),
  switchAudioDevice: vi.fn(),
  switchVideoDevice: vi.fn(),
};
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/context/CallContext', () => ({ useOptionalCalls: () => calls }));
const sendMessage = vi.fn(async () => {});
vi.mock('@/context/MessagingContext', () => ({
  useMessaging: () => ({
    conversations: [{ id: 'c1', name: 'Abebe Kebede', type: 'direct', participants: [{ userId: 'u2', user: { full_name: 'Abebe Kebede' } }] }],
    activeConversation: { id: 'c1' },
    setActiveConversationId: vi.fn(),
    sendMessage,
    messages: [
      { id: 'm1', content: 'Can you see my screen?', messageType: 'text', sender: { full_name: 'Abebe Kebede' } },
      { id: 'm2', content: 'call:audio:missed:0', messageType: 'call', sender: { full_name: 'Abebe Kebede' } },
    ],
  }),
}));

import { CallButtons, CallOverlay } from './CallOverlay';

const info = { id: 'k1', conversationId: 'c1', kind: 'video', startedBy: 'u2', direct: true, invited: ['u1'], members: ['u2'], state: 'ringing', createdAt: '', answeredAt: null };

describe('Calls in chat', () => {
  beforeEach(() => { calls.incoming = null; calls.call = null; vi.clearAllMocks(); });

  it('shows who is calling, with answer, voice-only and decline', () => {
    calls.incoming = info;
    render(<CallOverlay />);
    expect(screen.getByRole('alertdialog', { name: 'Incoming call' })).toHaveTextContent('Incoming video call');
    expect(screen.getByText('Abebe Kebede')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Voice/ }));
    expect(calls.accept).toHaveBeenCalledWith(false);
    fireEvent.click(screen.getByRole('button', { name: /Answer/ }));
    expect(calls.accept).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: /Decline/ }));
    expect(calls.decline).toHaveBeenCalled();
  });

  it('a voice call window has mute, camera switch, raise hand, reactions, participants, and hang up', () => {
    calls.call = {
      info: { ...info, kind: 'audio', members: ['u1', 'u2'], startedBy: 'u1' },
      phase: 'active',
      startedAt: Date.now(),
      local: { getVideoTracks: () => [] },
      remote: {},
      remoteMedia: {},
      muted: false,
      cameraOn: false,
      sharing: false,
      remoteSharing: {},
      hands: [],
      lastReaction: null,
      locked: false,
      networkQuality: 'good',
      lobbyGuests: [],
    };
    render(<CallOverlay />);
    expect(screen.getByRole('dialog', { name: 'Call with Abebe Kebede' })).toHaveTextContent('Voice call');
    fireEvent.click(screen.getByRole('button', { name: 'Mute' }));
    expect(calls.toggleMute).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Turn camera on' }));
    expect(calls.toggleCamera).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Raise hand' }));
    expect(calls.raiseHand).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Send reaction' }));
    expect(calls.sendReaction).toHaveBeenCalledWith('👍');
    fireEvent.click(screen.getByRole('button', { name: 'Participants' }));
    expect(screen.getByText(/Participants \(2\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hang up' }));
    expect(calls.hangUp).toHaveBeenCalled();
  });

  it('offers voice and video calls in chats and groups, not in channels, and not while in a call', () => {
    const { rerender } = render(<CallButtons conversationId="c1" type="direct" />);
    fireEvent.click(screen.getByRole('button', { name: 'Video call' }));
    expect(calls.startCall).toHaveBeenCalledWith('c1', 'video');
    rerender(<CallButtons conversationId="c1" type="channel" />);
    expect(screen.queryByRole('button', { name: 'Voice call' })).not.toBeInTheDocument();
    calls.call = { info };
    rerender(<CallButtons conversationId="c1" type="group" />);
    expect(screen.getByRole('button', { name: 'Voice call' })).toBeDisabled();
  });

  it('a video call shares the screen and chats with the people in it', () => {
    calls.call = {
      info: { ...info, members: ['u1', 'u2'], startedBy: 'u2' },
      phase: 'active',
      startedAt: Date.now(),
      local: { getVideoTracks: () => [{}] },
      remote: {},
      remoteMedia: {},
      muted: false,
      cameraOn: true,
      sharing: false,
      remoteSharing: { u2: true },
      hands: [],
      lastReaction: null,
      locked: false,
      networkQuality: 'good',
      lobbyGuests: [],
    };
    render(<CallOverlay />);
    expect(screen.getByText('Abebe Kebede is sharing their screen')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Share your screen' }));
    expect(calls.toggleShare).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Chat in the call' }));
    expect(screen.getByText('Can you see my screen?')).toBeInTheDocument();
    expect(screen.getByText('Missed voice call')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Message to the call' }), { target: { value: 'Yes, I see it' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(sendMessage).toHaveBeenCalledWith({ conversationId: 'c1', content: 'Yes, I see it', messageType: 'text' });
  });
});
