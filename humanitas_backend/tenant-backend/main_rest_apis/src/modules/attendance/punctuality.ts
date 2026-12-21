import type { DataSource } from 'typeorm';
import { deviceTimeToDate, getCompanyTimezone, getHRSettings } from './attendance.helpers';

/**
 * Late arrivals and early departures, measured the same way for every clock path (terminal punch,
 * QR / mobile / manual clock-in and out, offline punches synced later) against the shift the
 * employee really had that day, decided like the schedule page shows it:
 *   1. a schedule override for that date (a shift, or a day off);
 *   2. a public holiday (day off);
 *   3. the employee's rotation pattern: the week of the rotation for that date, its shift, its days off;
 *   4. no pattern: the Standard schedule of the HR settings (work days, standard start and end).
 */

export interface DayShift {
  /** 'override' | 'holiday' | 'pattern' | 'standard' | 'none' (no schedule that day). */
  source: 'override' | 'holiday' | 'pattern' | 'standard' | 'none';
  isDayOff: boolean;
  /** The shift row's id; null for the Standard schedule, a day off or no schedule. */
  shiftId: string | null;
  name: string | null;
  start: string | null;
  end: string | null;
  isOvernight: boolean;
  /** Minutes after the start still on time: the shift's own grace, the HR tolerance for Standard. */
  graceMinutes: number;
  holidayName?: string | null;
  color?: string | null;
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** 'HH:MM' from a time value ('09:00:00', '9:00'); null when not a time. */
export function hhmm(t: unknown): string | null {
  const m = /^\s*(\d{1,2}):(\d{2})/.exec(String(t ?? ''));
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null;
}

const minutesOf = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

export interface ShiftDayInput {
  date: string; // YYYY-MM-DD
  override?: { shift_id: string | null; is_day_off?: boolean | null; shift_name?: string | null; start_time?: string | null; end_time?: string | null; is_overnight?: boolean | null; grace_minutes?: number | null; color?: string | null } | null;
  holidayName?: string | null;
  assignment?: { pattern_id: string | null; effective_date: string | Date | null; current_week_in_rotation?: number | null; rotation_type?: string | null } | null;
  rotationWeeks?: Array<{ week_number: number; shift_id: string | null; days_off?: string[] | null; shift_name?: string | null; start_time?: string | null; end_time?: string | null; is_overnight?: boolean | null; grace_minutes?: number | null; color?: string | null }>;
  hr?: { work_days?: string[] | null; standard_start_time?: string | null; standard_end_time?: string | null; late_tolerance_minutes?: number | null } | null;
}

const ymd = (d: string | Date | null | undefined): string | null => {
  if (!d) return null;
  if (d instanceof Date) return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}/.exec(d)?.[0] ?? null;
};

/** The shift of one day, from what the schedule holds (pure: see resolveShiftForDate). */
export function pickShiftForDate(input: ShiftDayInput): DayShift {
  const hrTolerance = Number.isFinite(Number(input.hr?.late_tolerance_minutes)) && input.hr?.late_tolerance_minutes != null
    ? Number(input.hr.late_tolerance_minutes) : 15;
  const none: DayShift = { source: 'none', isDayOff: false, shiftId: null, name: null, start: null, end: null, isOvernight: false, graceMinutes: hrTolerance };
  const fromShift = (source: DayShift['source'], s: { shift_id: string | null; shift_name?: string | null; start_time?: string | null; end_time?: string | null; is_overnight?: boolean | null; grace_minutes?: number | null; color?: string | null }): DayShift => {
    const start = hhmm(s.start_time);
    const end = hhmm(s.end_time);
    return {
      source, isDayOff: false, shiftId: s.shift_id, name: s.shift_name ?? null, start, end,
      isOvernight: !!s.is_overnight || (!!start && !!end && minutesOf(end) <= minutesOf(start)),
      graceMinutes: s.grace_minutes != null && Number.isFinite(Number(s.grace_minutes)) ? Number(s.grace_minutes) : hrTolerance,
      color: s.color ?? null,
    };
  };
  const day = new Date(`${input.date}T00:00:00.000Z`);
  const dayName = DAY_NAMES[day.getUTCDay()];

  if (input.override) {
    if (input.override.is_day_off || !input.override.shift_id) return { ...none, source: 'override', isDayOff: true };
    return fromShift('override', input.override as any);
  }
  if (input.holidayName) return { ...none, source: 'holiday', isDayOff: true, holidayName: input.holidayName };

  const a = input.assignment;
  if (!a || !a.pattern_id) {
    const workDays = input.hr?.work_days?.length ? input.hr.work_days : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
    if (!workDays.some((w) => String(w).startsWith(dayName))) return { ...none, source: 'standard', isDayOff: true };
    const start = hhmm(input.hr?.standard_start_time) ?? '09:00';
    const end = hhmm(input.hr?.standard_end_time) ?? '17:00';
    return { source: 'standard', isDayOff: false, shiftId: null, name: 'Standard', start, end, isOvernight: minutesOf(end) <= minutesOf(start), graceMinutes: hrTolerance, color: '#3b82f6' };
  }

  const effective = ymd(a.effective_date) ?? '1970-01-01';
  if (input.date < effective) return none;
  const weeks = input.rotationWeeks ?? [];
  let weekNumber = 1;
  if (a.rotation_type !== 'fixed' && weeks.length) {
    const diffWeeks = Math.floor((day.getTime() - new Date(`${effective}T00:00:00.000Z`).getTime()) / (7 * 86400000));
    weekNumber = (((Number(a.current_week_in_rotation ?? 1) - 1 + diffWeeks) % weeks.length) + weeks.length) % weeks.length + 1;
  }
  const week = weeks.find((w) => Number(w.week_number) === weekNumber);
  if (!week || !week.shift_id) return none;
  if ((week.days_off ?? []).some((d) => String(d).startsWith(dayName))) return { ...none, source: 'pattern', isDayOff: true };
  return fromShift('pattern', week);
}

/** The shift an employee had on a date, read from the schedule (see pickShiftForDate). */
export async function resolveShiftForDate(connection: DataSource, userId: string, date: string, hr?: any): Promise<DayShift> {
  const settings = hr ?? (await getHRSettings(connection));
  const [override] = await connection.query(
    `SELECT sc.shift_id, sc.is_day_off, s.name AS shift_name, s.start_time::text AS start_time, s.end_time::text AS end_time, s.is_overnight, s.grace_minutes, s.color
       FROM schedules sc LEFT JOIN shifts s ON s.id = sc.shift_id
      WHERE sc.user_id = $1 AND sc.date = $2::date LIMIT 1`,
    [userId, date],
  );
  const [holiday] = await connection.query(
    `SELECT name FROM holidays
      WHERE COALESCE(is_active, true) = true
        AND (date = $1::date OR (COALESCE(is_recurring, false) AND to_char(date, 'MM-DD') = to_char($1::date, 'MM-DD')))
      LIMIT 1`,
    [date],
  );
  const [assignment] = await connection.query(
    `SELECT sa.pattern_id, to_char(sa.effective_date, 'YYYY-MM-DD') AS effective_date, sa.current_week_in_rotation, sp.rotation_type
       FROM shift_assignments sa LEFT JOIN schedule_patterns sp ON sp.id = sa.pattern_id
      WHERE sa.user_id = $1 LIMIT 1`,
    [userId],
  );
  const rotationWeeks = assignment?.pattern_id
    ? await connection.query(
      `SELECT rw.week_number, rw.shift_id, rw.days_off, s.name AS shift_name, s.start_time::text AS start_time, s.end_time::text AS end_time, s.is_overnight, s.grace_minutes, s.color
         FROM rotation_weeks rw LEFT JOIN shifts s ON s.id = rw.shift_id
        WHERE rw.pattern_id = $1 ORDER BY rw.week_number`,
      [assignment.pattern_id],
    )
    : [];
  return pickShiftForDate({ date, override: override ?? null, holidayName: holiday?.name ?? null, assignment: assignment ?? null, rotationWeeks, hr: settings });
}

/**
 * Minutes late (clock-in after start + grace: counted from the start) and minutes left early
 * (clock-out before the end - early-leave tolerance: counted to the end), in the company timezone.
 * An overnight shift ends the next day.
 */
export function measurePunctuality(p: {
  date: string;
  timezone: string;
  start: string | null;
  end: string | null;
  isOvernight?: boolean;
  actualIn?: Date | string | null;
  actualOut?: Date | string | null;
  graceMinutes: number;
  earlyToleranceMinutes?: number;
}): { lateMinutes: number; earlyLeaveMinutes: number } {
  let lateMinutes = 0;
  let earlyLeaveMinutes = 0;
  if (!p.start || !p.end) return { lateMinutes, earlyLeaveMinutes };
  const startAt = deviceTimeToDate(`${p.date} ${p.start}`, p.timezone).getTime();
  let endAt = deviceTimeToDate(`${p.date} ${p.end}`, p.timezone).getTime();
  if (p.isOvernight || endAt <= startAt) endAt += 86400000;
  if (p.actualIn) {
    const inAt = new Date(p.actualIn).getTime();
    const after = Math.floor((inAt - startAt) / 60000);
    if (Number.isFinite(after) && after > Math.max(0, p.graceMinutes)) lateMinutes = after;
  }
  if (p.actualOut) {
    const outAt = new Date(p.actualOut).getTime();
    const before = Math.ceil((endAt - outAt) / 60000);
    if (Number.isFinite(before) && before > Math.max(0, p.earlyToleranceMinutes ?? 0)) earlyLeaveMinutes = before;
  }
  return { lateMinutes, earlyLeaveMinutes };
}

/**
 * The record a write returned (INSERT ... RETURNING gives rows, UPDATE ... RETURNING through TypeORM
 * gives [rows, count]), measured by applyPunctuality; the record as written when it cannot be.
 */
export async function measureRecord(connection: DataSource, result: any): Promise<any> {
  const row = Array.isArray(result?.[0]) ? result[0][0] : result?.[0];
  if (!row?.id) return row ?? null;
  return (await applyPunctuality(connection, row.id)) ?? row;
}

/** "Late 12 min; left 20 min early" (the part of the remarks this module writes). */
export function punctualityRemark(lateMinutes: number, earlyLeaveMinutes: number): string | null {
  const parts = [
    lateMinutes > 0 ? `Late ${lateMinutes} min` : null,
    earlyLeaveMinutes > 0 ? `left ${earlyLeaveMinutes} min early` : null,
  ].filter(Boolean) as string[];
  if (!parts.length) return null;
  const text = parts.join('; ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Remarks this module (or the old clock-in) wrote, which it may replace; anything else is a person's. */
const GENERATED_REMARK = /^(Late \d+ min|Left \d+ min early|Late by \d+ minutes)/i;

/** Statuses decided by the clock times; any other (Absent, Incomplete, Excused, leave...) is kept. */
const TIMED_STATUSES = new Set(['Present', 'Late', 'Early Leave', 'Pending', 'Scheduled', 'Rescheduled']);

/** The status of a day from its lateness: late wins over early leave (both minutes are kept). */
export function punctualityStatus(current: string | null, lateMinutes: number, earlyLeaveMinutes: number): string {
  if (current && !TIMED_STATUSES.has(current)) return current;
  if (lateMinutes > 0) return 'Late';
  if (earlyLeaveMinutes > 0) return 'Early Leave';
  return 'Present';
}

/**
 * Measures one attendance record against the employee's shift of that day and saves the shift,
 * the late and early-leave minutes, the status and the remark; late minutes also go to the
 * late-minute ledger (payroll). A record corrected by HR is left as HR set it.
 */
export async function applyPunctuality(connection: DataSource, recordId: string): Promise<any | null> {
  const [rec] = await connection.query(
    `SELECT id, user_id, to_char(date, 'YYYY-MM-DD') AS day, actual_in, actual_out, status, remarks, is_corrected,
            late_minutes, early_leave_minutes
       FROM attendance_records WHERE id = $1`,
    [recordId],
  );
  // A record corrected by HR keeps what HR set; a record without a readable day is not measured.
  if (!rec || rec.is_corrected || !/^\d{4}-\d{2}-\d{2}$/.test(String(rec.day ?? ''))) return null;
  const hr = await getHRSettings(connection);
  const timezone = await getCompanyTimezone(connection);
  const shift = await resolveShiftForDate(connection, rec.user_id, rec.day, hr);
  const working = !shift.isDayOff && !!shift.start && !!shift.end;
  const earlyTolerance = Number(hr?.early_leave_tolerance_minutes ?? 0) || 0;
  const { lateMinutes, earlyLeaveMinutes } = working
    ? measurePunctuality({
      date: rec.day, timezone, start: shift.start, end: shift.end, isOvernight: shift.isOvernight,
      actualIn: rec.actual_in, actualOut: rec.actual_out, graceMinutes: shift.graceMinutes, earlyToleranceMinutes: earlyTolerance,
    })
    : { lateMinutes: 0, earlyLeaveMinutes: 0 };
  const status = punctualityStatus(rec.status, lateMinutes, earlyLeaveMinutes);
  const own = !rec.remarks || GENERATED_REMARK.test(String(rec.remarks));
  const remark = own ? punctualityRemark(lateMinutes, earlyLeaveMinutes) : rec.remarks;
  const written = await connection.query(
    `UPDATE attendance_records
        SET shift_id = $2, scheduled_in = $3::time, scheduled_out = $4::time, is_overnight = $5,
            late_minutes = $6, early_leave_minutes = $7, status = $8, remarks = $9, updated_at = NOW()
      WHERE id = $1
      RETURNING *`,
    [rec.id, working ? shift.shiftId : null, working ? shift.start : null, working ? shift.end : null, working && shift.isOvernight, lateMinutes, earlyLeaveMinutes, status, remark],
  );
  // TypeORM answers UPDATE ... RETURNING with [rows, count].
  const saved = (Array.isArray(written?.[0]) ? written[0] : written)?.[0];
  if (lateMinutes !== Number(rec.late_minutes ?? 0)) {
    await recordLateMinutes(connection, rec.user_id, rec.day, lateMinutes, shift.start, rec.actual_in, hr);
  }
  return saved ?? null;
}

/**
 * The late-minute ledger payroll reads (late_minutes_summary, with week and month totals) for one
 * day; the late penalty (HR "late penalty per minute") is created once, the first time the day is late.
 */
export async function recordLateMinutes(
  connection: DataSource, userId: string, day: string, minutes: number, scheduledIn: string | null, actualIn: Date | string | null, hr?: any,
): Promise<void> {
  const date = new Date(`${day}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return;
  const dow = date.getUTCDay();
  const weekStart = new Date(date.getTime() - ((dow + 6) % 7) * 86400000).toISOString().slice(0, 10);
  const month = date.getUTCMonth() + 1;
  const year = date.getUTCFullYear();
  const settings = hr ?? (await getHRSettings(connection));
  const perMinute = Number(settings?.late_penalty_per_minute || 0);
  const amount = Math.round(minutes * perMinute * 100) / 100;
  const [before] = await connection.query(`SELECT late_minutes FROM late_minutes_summary WHERE user_id = $1 AND date = $2::date`, [userId, day]);
  if (!before && minutes <= 0) return;
  await connection.query(
    `INSERT INTO late_minutes_summary (user_id, date, week_start_date, month, year, late_minutes, late_penalty_amount)
     VALUES ($1, $2::date, $3::date, $4, $5, $6, $7)
     ON CONFLICT (user_id, date) DO UPDATE SET late_minutes = EXCLUDED.late_minutes, late_penalty_amount = EXCLUDED.late_penalty_amount, updated_at = NOW()`,
    [userId, day, weekStart, month, year, minutes, amount],
  );
  if (amount > 0 && !(Number(before?.late_minutes ?? 0) > 0)) {
    const at = actualIn ? new Date(actualIn).toISOString().slice(11, 16) : '';
    await connection.query(
      `INSERT INTO user_penalties (user_id, amount, reason, status, penalty_type, month, year, created_by, created_at)
       VALUES ($1, $2, $3, 'Approved', 'Late', $4, $5, $1, NOW())`,
      [userId, amount, `Late Arrival ${day}: ${minutes} min late (shift ${scheduledIn ?? '-'}, in ${at} UTC)`, month, year],
    );
  }
  await connection.query(
    `UPDATE late_minutes_summary l SET
        weekly_late_minutes = w.m, weekly_late_penalty = w.p
       FROM (SELECT COALESCE(SUM(late_minutes), 0) AS m, COALESCE(SUM(late_penalty_amount), 0) AS p
               FROM late_minutes_summary WHERE user_id = $1 AND week_start_date = $2::date) w
      WHERE l.user_id = $1 AND l.week_start_date = $2::date`,
    [userId, weekStart],
  );
  await connection.query(
    `UPDATE late_minutes_summary l SET
        monthly_late_minutes = m.m, monthly_late_penalty = m.p
       FROM (SELECT COALESCE(SUM(late_minutes), 0) AS m, COALESCE(SUM(late_penalty_amount), 0) AS p
               FROM late_minutes_summary WHERE user_id = $1 AND month = $2 AND year = $3) m
      WHERE l.user_id = $1 AND l.month = $2 AND l.year = $3`,
    [userId, month, year],
  );
}
