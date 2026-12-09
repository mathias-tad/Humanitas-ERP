import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DateInput, splitDateClasses } from './date-input';
import { resetCalendarPreference } from '@/lib/calendarPreference';

describe('DateInput', () => {
  it('shows the date in the user calendar first with the other beside it', () => {
    resetCalendarPreference('gregorian', true);
    const { rerender } = render(<DateInput id="d" value="2026-12-08" onChange={() => undefined} />);
    expect(screen.getByText('8 Dec 2026')).toBeTruthy();
    expect(screen.getByText('ኅዳር 29, 2019 ዓ.ም')).toBeTruthy();
    resetCalendarPreference('ethiopian', true);
    rerender(<DateInput id="d" value="2026-12-08" onChange={() => undefined} />);
    expect(screen.getByText('ኅዳር 29, 2019 ዓ.ም')).toBeTruthy();
    resetCalendarPreference('gregorian', true);
  });

  it('clears like a date input: onChange gets e.target.value = ""', () => {
    resetCalendarPreference('gregorian', true);
    const onChange = vi.fn();
    render(<DateInput value="2026-12-08" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear the date' }));
    expect(onChange.mock.calls[0][0].target.value).toBe('');
  });

  it('keeps required working and offers no clear when the date is required', () => {
    render(<DateInput value="" onChange={() => undefined} required placeholder="Due date" />);
    expect(screen.getByText('Due date')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Clear the date' })).toBeNull();
    expect((document.querySelector('input[required]') as HTMLInputElement).value).toBe('');
  });

  it('puts width and spacing on the wrapper and looks on the field', () => {
    expect(splitDateClasses('mt-1 w-full rounded-md border border-input p-2 text-xs md:w-40')).toEqual({
      wrapper: 'mt-1 w-full md:w-40', field: 'rounded-md border border-input p-2 text-xs',
    });
    expect(splitDateClasses(undefined)).toEqual({ wrapper: '', field: '' });
  });
});
