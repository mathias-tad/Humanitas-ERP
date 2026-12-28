import { describe, expect, it } from 'vitest';
import {
  INITIAL_SOFTPHONE_STATE,
  formatCallDuration,
  softphoneReducer,
} from './softphoneState';

describe('softphoneState', () => {
  it('transitions idle -> ringing -> in_call -> ended -> idle', () => {
    let s = softphoneReducer(INITIAL_SOFTPHONE_STATE, {
      type: 'INCOMING_RING',
      call: {
        id: 'c1',
        direction: 'inbound',
        remoteNumber: '+251911000000',
        contactName: 'Abebe',
        startedAt: 1000,
      },
    });
    expect(s.phase).toBe('ringing');
    expect(s.activeCall?.contactName).toBe('Abebe');

    s = softphoneReducer(s, { type: 'ANSWER' });
    expect(s.phase).toBe('in_call');
    expect(s.activeCall?.answeredAt).toBeDefined();

    s = softphoneReducer(s, { type: 'TOGGLE_MUTE' });
    expect(s.muted).toBe(true);
    s = softphoneReducer(s, { type: 'TOGGLE_HOLD' });
    expect(s.onHold).toBe(true);
    s = softphoneReducer(s, { type: 'APPEND_DIGIT', digit: '5' });
    expect(s.dtmfDigits).toBe('5');

    s = softphoneReducer(s, { type: 'END', missed: false });
    expect(s.phase).toBe('ended');
    expect(s.muted).toBe(false);
    expect(s.onHold).toBe(false);

    s = softphoneReducer(s, { type: 'RESET_TO_IDLE' });
    expect(s.phase).toBe('idle');
    expect(s.activeCall).toBeNull();
  });

  it('increments missedCount on missed incoming call and formats durations', () => {
    let s = softphoneReducer(INITIAL_SOFTPHONE_STATE, {
      type: 'INCOMING_RING',
      call: { direction: 'inbound', remoteNumber: '0911000000', startedAt: 1000 },
    });
    s = softphoneReducer(s, { type: 'END', missed: true });
    expect(s.missedCount).toBe(1);
    s = softphoneReducer(s, { type: 'CLEAR_MISSED' });
    expect(s.missedCount).toBe(0);
    expect(formatCallDuration(125)).toBe('02:05');
  });
});
