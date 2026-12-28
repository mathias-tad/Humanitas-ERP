export type SoftphonePhase = 'idle' | 'ringing' | 'in_call' | 'ended';

export interface ActiveCallSession {
  id?: string;
  direction: 'inbound' | 'outbound';
  remoteNumber: string;
  contactId?: string | null;
  contactName?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  startedAt: number;
  answeredAt?: number;
}

export interface SoftphoneState {
  phase: SoftphonePhase;
  dialInput: string;
  muted: boolean;
  onHold: boolean;
  missedCount: number;
  activeCall: ActiveCallSession | null;
  lastError: string | null;
  dtmfDigits: string;
}

export const INITIAL_SOFTPHONE_STATE: SoftphoneState = {
  phase: 'idle',
  dialInput: '',
  muted: false,
  onHold: false,
  missedCount: 0,
  activeCall: null,
  lastError: null,
  dtmfDigits: '',
};

export type SoftphoneAction =
  | { type: 'SET_DIAL_INPUT'; value: string }
  | { type: 'APPEND_DIGIT'; digit: string }
  | { type: 'START_OUTBOUND'; call: ActiveCallSession }
  | { type: 'INCOMING_RING'; call: ActiveCallSession }
  | { type: 'ANSWER' }
  | { type: 'END'; missed?: boolean }
  | { type: 'RESET_TO_IDLE' }
  | { type: 'TOGGLE_MUTE' }
  | { type: 'TOGGLE_HOLD' }
  | { type: 'CLEAR_MISSED' }
  | { type: 'SET_ERROR'; message: string | null };

export function softphoneReducer(
  state: SoftphoneState,
  action: SoftphoneAction,
): SoftphoneState {
  switch (action.type) {
    case 'SET_DIAL_INPUT':
      return { ...state, dialInput: action.value };
    case 'APPEND_DIGIT':
      return state.phase === 'in_call'
        ? { ...state, dtmfDigits: state.dtmfDigits + action.digit }
        : { ...state, dialInput: state.dialInput + action.digit };
    case 'START_OUTBOUND':
      return {
        ...state,
        phase: 'ringing',
        muted: false,
        onHold: false,
        lastError: null,
        dtmfDigits: '',
        activeCall: action.call,
      };
    case 'INCOMING_RING':
      return {
        ...state,
        phase: 'ringing',
        muted: false,
        onHold: false,
        lastError: null,
        dtmfDigits: '',
        activeCall: action.call,
      };
    case 'ANSWER':
      if (!state.activeCall) return state;
      return {
        ...state,
        phase: 'in_call',
        activeCall: { ...state.activeCall, answeredAt: Date.now() },
      };
    case 'END':
      return {
        ...state,
        phase: 'ended',
        muted: false,
        onHold: false,
        missedCount: action.missed ? state.missedCount + 1 : state.missedCount,
      };
    case 'RESET_TO_IDLE':
      return {
        ...state,
        phase: 'idle',
        muted: false,
        onHold: false,
        activeCall: null,
        dtmfDigits: '',
      };
    case 'TOGGLE_MUTE':
      return { ...state, muted: !state.muted };
    case 'TOGGLE_HOLD':
      return { ...state, onHold: !state.onHold };
    case 'CLEAR_MISSED':
      return { ...state, missedCount: 0 };
    case 'SET_ERROR':
      return { ...state, lastError: action.message };
  }
}

export function formatCallDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}
