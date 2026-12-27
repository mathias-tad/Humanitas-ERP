import { describe, expect, it } from 'vitest';
import { callClock, callLineText, parseCallLine } from './callText';

describe('call lines in chat', () => {
  it('reads the line a call leaves and says it in words', () => {
    expect(parseCallLine('call:video:completed:192')).toEqual({ kind: 'video', reason: 'completed', seconds: 192 });
    expect(callLineText(parseCallLine('call:video:completed:192')!)).toBe('Video call · 3:12');
    expect(callLineText(parseCallLine('call:audio:missed:0')!)).toBe('Missed voice call');
    expect(callLineText(parseCallLine('call:audio:declined:0')!)).toBe('Voice call declined');
    expect(parseCallLine('hello')).toBeNull();
    expect(parseCallLine('call:fax:completed:1')).toBeNull();
  });

  it('counts call time', () => {
    expect(callClock(0)).toBe('0:00');
    expect(callClock(65)).toBe('1:05');
    expect(callClock(3725)).toBe('1:02:05');
  });
});
