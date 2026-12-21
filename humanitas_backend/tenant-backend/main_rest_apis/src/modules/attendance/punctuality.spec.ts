import { measurePunctuality, pickShiftForDate, punctualityRemark, punctualityStatus } from './punctuality';

describe('the shift of a day, as the schedule shows it', () => {
  const hr = { work_days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], standard_start_time: '08:30', standard_end_time: '17:30', late_tolerance_minutes: 10 };
  const night = { week_number: 1, shift_id: 'night', shift_name: 'Night', start_time: '22:00:00', end_time: '06:00:00', is_overnight: true, grace_minutes: 5, days_off: ['Sun'] };
  const day = { week_number: 2, shift_id: 'day', shift_name: 'Day', start_time: '07:00:00', end_time: '15:00:00', is_overnight: false, grace_minutes: 0, days_off: ['Sat', 'Sun'] };
  const pattern = { pattern_id: 'p', effective_date: '2026-12-07', current_week_in_rotation: 1, rotation_type: 'rotating' };

  it('no pattern: the Standard schedule of the HR settings, with the HR tolerance', () => {
    expect(pickShiftForDate({ date: '2026-12-21', hr })).toMatchObject({ source: 'standard', isDayOff: false, shiftId: null, start: '08:30', end: '17:30', graceMinutes: 10 });
    expect(pickShiftForDate({ date: '2026-12-26', hr })).toMatchObject({ source: 'standard', isDayOff: true }); // Saturday
    expect(pickShiftForDate({ date: '2026-12-21' })).toMatchObject({ start: '09:00', end: '17:00', graceMinutes: 15 });
    expect(pickShiftForDate({ date: '2026-12-21', hr: { ...hr, late_tolerance_minutes: 0 } }).graceMinutes).toBe(0);
  });

  it('a rotation pattern: the week of the rotation for that date, its shift and days off', () => {
    const weeks = [night, day];
    expect(pickShiftForDate({ date: '2026-12-08', assignment: pattern, rotationWeeks: weeks, hr })).toMatchObject({ source: 'pattern', shiftId: 'night', start: '22:00', end: '06:00', isOvernight: true, graceMinutes: 5 });
    expect(pickShiftForDate({ date: '2026-12-15', assignment: pattern, rotationWeeks: weeks, hr })).toMatchObject({ shiftId: 'day', start: '07:00', graceMinutes: 0 });
    expect(pickShiftForDate({ date: '2026-12-22', assignment: pattern, rotationWeeks: weeks, hr }).shiftId).toBe('night');
    expect(pickShiftForDate({ date: '2026-12-19', assignment: pattern, rotationWeeks: weeks, hr })).toMatchObject({ isDayOff: true }); // Saturday, week 2
    expect(pickShiftForDate({ date: '2026-12-01', assignment: pattern, rotationWeeks: weeks, hr }).source).toBe('none'); // before it starts
    expect(pickShiftForDate({ date: '2026-12-15', assignment: { ...pattern, rotation_type: 'fixed' }, rotationWeeks: weeks, hr }).shiftId).toBe('night');
  });

  it('an override for the date wins, then a holiday', () => {
    const weeks = [night, day];
    expect(pickShiftForDate({ date: '2026-12-08', override: { shift_id: 'day', shift_name: 'Day', start_time: '07:00', end_time: '15:00', grace_minutes: 0 }, assignment: pattern, rotationWeeks: weeks })).toMatchObject({ source: 'override', shiftId: 'day' });
    expect(pickShiftForDate({ date: '2026-12-08', override: { shift_id: null, is_day_off: true }, assignment: pattern, rotationWeeks: weeks })).toMatchObject({ source: 'override', isDayOff: true });
    expect(pickShiftForDate({ date: '2026-12-25', holidayName: 'Holiday', hr })).toMatchObject({ source: 'holiday', isDayOff: true, holidayName: 'Holiday' });
  });
});

describe('late and early leave', () => {
  const base = { date: '2026-12-21', timezone: 'Africa/Addis_Ababa', start: '08:30', end: '17:30', graceMinutes: 10 };
  it('late counts from the start once past the grace, in the company timezone', () => {
    expect(measurePunctuality({ ...base, actualIn: '2026-12-21T05:40:00Z' }).lateMinutes).toBe(0); // 08:40 Addis
    expect(measurePunctuality({ ...base, actualIn: '2026-12-21T05:41:00Z' }).lateMinutes).toBe(11);
    expect(measurePunctuality({ ...base, actualIn: '2026-12-21T05:00:00Z' }).lateMinutes).toBe(0); // early
  });

  it('early leave counts to the end of the shift', () => {
    expect(measurePunctuality({ ...base, actualOut: '2026-12-21T14:00:00Z' }).earlyLeaveMinutes).toBe(30); // 17:00 Addis
    expect(measurePunctuality({ ...base, actualOut: '2026-12-21T14:30:00Z' }).earlyLeaveMinutes).toBe(0);
    expect(measurePunctuality({ ...base, actualOut: '2026-12-21T14:25:00Z', earlyToleranceMinutes: 5 }).earlyLeaveMinutes).toBe(0);
    expect(measurePunctuality({ ...base, actualOut: '2026-12-21T14:24:00Z', earlyToleranceMinutes: 5 }).earlyLeaveMinutes).toBe(6);
  });

  it('an overnight shift ends the next day', () => {
    const n = { date: '2026-12-21', timezone: 'Africa/Addis_Ababa', start: '22:00', end: '06:00', isOvernight: true, graceMinutes: 5 };
    expect(measurePunctuality({ ...n, actualIn: '2026-12-21T19:20:00Z', actualOut: '2026-12-22T02:30:00Z' })).toEqual({ lateMinutes: 20, earlyLeaveMinutes: 30 });
    expect(measurePunctuality({ ...n, actualIn: '2026-12-21T18:55:00Z', actualOut: '2026-12-22T03:10:00Z' })).toEqual({ lateMinutes: 0, earlyLeaveMinutes: 0 });
  });

  it('status and remark: late wins, both minutes are kept; other statuses stay', () => {
    expect(punctualityStatus('Present', 12, 30)).toBe('Late');
    expect(punctualityStatus('Late', 0, 30)).toBe('Early Leave');
    expect(punctualityStatus('Late', 0, 0)).toBe('Present');
    expect(punctualityStatus('Incomplete', 12, 0)).toBe('Incomplete');
    expect(punctualityStatus('Absent', 0, 0)).toBe('Absent');
    expect(punctualityRemark(12, 30)).toBe('Late 12 min; left 30 min early');
    expect(punctualityRemark(0, 30)).toBe('Left 30 min early');
    expect(punctualityRemark(0, 0)).toBeNull();
  });
});
