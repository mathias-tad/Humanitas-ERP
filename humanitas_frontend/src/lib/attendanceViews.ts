import type { AttendanceRecord } from "@/hooks/useAttendance";

/**
 * The attendance views of /attendance/view: the list, a month grid (employees as rows, the days
 * of the month as columns, one icon per day) and a summary per employee for the month.
 */
export type AttendanceView = "list" | "grid" | "summary";
export const ATTENDANCE_VIEWS: Array<{ value: AttendanceView; label: string; hint: string }> = [
  { value: "list", label: "List", hint: "Every clock-in and clock-out of the chosen day or range" },
  { value: "grid", label: "Month grid", hint: "Employees by day of the month, one icon per day" },
  { value: "summary", label: "Summary", hint: "Totals per employee for the month: late, early, absent, hours" },
];

const VIEW_KEY = "attendance:view:v1";

export function loadAttendanceView(): AttendanceView {
  try {
    const v = window.localStorage.getItem(VIEW_KEY);
    return v === "grid" || v === "summary" || v === "list" ? v : "list";
  } catch {
    return "list";
  }
}

export function saveAttendanceView(view: AttendanceView): void {
  try {
    window.localStorage.setItem(VIEW_KEY, view);
  } catch {
    // Storage blocked: the view lasts until the page is left.
  }
}

/** What one employee's day was, for its icon and the legend. */
export type DayKind =
  | "present"
  | "late"
  | "early"
  | "late_early"
  | "absent"
  | "excused"
  | "leave"
  | "missed_in"
  | "missed_out"
  | "off"
  | "scheduled";

/** The legend, in the order it is shown; icon names are lucide icons (see AttendanceDayIcon). */
export const DAY_KINDS: Array<{ kind: DayKind; label: string }> = [
  { kind: "present", label: "Present, on time" },
  { kind: "late", label: "Late in" },
  { kind: "early", label: "Early out" },
  { kind: "late_early", label: "Late in and early out" },
  { kind: "missed_in", label: "Missed clock-in" },
  { kind: "missed_out", label: "Missed clock-out" },
  { kind: "absent", label: "Absent" },
  { kind: "excused", label: "Excused" },
  { kind: "leave", label: "On leave" },
  { kind: "off", label: "Day off / holiday" },
  { kind: "scheduled", label: "Scheduled, not yet in" },
];

const num = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

export function dayKind(r: Pick<AttendanceRecord, "status" | "late_minutes" | "early_leave_minutes" | "missed_punch_type" | "actual_in" | "actual_out">): DayKind {
  const status = String(r.status ?? "").toLowerCase();
  if (status === "absent") return "absent";
  if (status === "excused") return "excused";
  if (status.includes("leave") && status !== "early leave") return "leave";
  if (status === "day off" || status === "holiday" || status === "off") return "off";
  if (r.missed_punch_type === "missed_in") return "missed_in";
  if (r.missed_punch_type === "missed_out" || status === "incomplete") return "missed_out";
  const late = num(r.late_minutes) > 0 || status === "late";
  const early = num(r.early_leave_minutes) > 0 || status === "early leave";
  if (late && early) return "late_early";
  if (late) return "late";
  if (early) return "early";
  if (r.actual_in || r.actual_out || status === "present") return "present";
  return "scheduled";
}

/** "YYYY-MM-DD" of a record's date (the API may send a full timestamp). */
export function recordDay(date: string): string {
  return String(date ?? "").slice(0, 10);
}

/** The days of a month ("YYYY-MM"): date, day number and weekday letter. */
export function monthDays(month: string): Array<{ date: string; day: number; weekday: string; weekend: boolean }> {
  const [y, m] = month.split("-").map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1, i + 1));
    const dow = d.getUTCDay();
    return { date: d.toISOString().slice(0, 10), day: i + 1, weekday: "SMTWTFS"[dow], weekend: dow === 0 || dow === 6 };
  });
}

/** First and last day of a month ("YYYY-MM"). */
export function monthRange(month: string): { startDate: string; endDate: string } {
  const days = monthDays(month);
  return { startDate: days[0].date, endDate: days[days.length - 1].date };
}

/** Hours from the API's work_hours ("8 hours 30 minutes", "08:30:00", {hours, minutes}, a number). */
export function workHours(v: AttendanceRecord["work_hours"] | number | undefined): number {
  if (v == null) return 0;
  if (typeof v === "number") return v;
  if (typeof v === "object") return num(v.hours) + num(v.minutes) / 60;
  const s = String(v);
  const hm = /(\d+)\s*hours?(?:\s+(\d+)\s*min)?/i.exec(s);
  if (hm) return num(hm[1]) + num(hm[2]) / 60;
  const clock = /^(\d+):(\d{2})/.exec(s);
  if (clock) return num(clock[1]) + num(clock[2]) / 60;
  return num(s);
}

export interface EmployeeRow {
  userId: string;
  name: string;
  department: string;
  email?: string;
  position?: string;
}

/** Everyone to show: the employees list plus anyone with a record (department filter applied). */
export function employeesOf(
  users: Array<{ id: string; full_name?: string; department?: string; email?: string; position?: string }>,
  records: AttendanceRecord[],
  filter: { search?: string; department?: string } = {},
): EmployeeRow[] {
  const map = new Map<string, EmployeeRow>();
  for (const u of users) map.set(u.id, { userId: u.id, name: u.full_name || u.email || "—", department: u.department || "", email: u.email, position: u.position });
  for (const r of records) {
    if (!map.has(r.user_id)) map.set(r.user_id, { userId: r.user_id, name: r.full_name || r.email || "—", department: r.department || "", email: r.email });
  }
  const q = (filter.search ?? "").trim().toLowerCase();
  return [...map.values()]
    .filter((e) => !filter.department || filter.department === "all" || e.department === filter.department)
    .filter((e) => !q || e.name.toLowerCase().includes(q) || e.department.toLowerCase().includes(q) || (e.email ?? "").toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Each employee's records by day: userId -> date -> record (the latest one when there are two). */
export function recordsByEmployeeDay(records: AttendanceRecord[]): Map<string, Map<string, AttendanceRecord>> {
  const out = new Map<string, Map<string, AttendanceRecord>>();
  for (const r of records) {
    const days = out.get(r.user_id) ?? new Map<string, AttendanceRecord>();
    const day = recordDay(r.date);
    const prev = days.get(day);
    if (!prev || String(r.updated_at ?? "") >= String(prev.updated_at ?? "")) days.set(day, r);
    out.set(r.user_id, days);
  }
  return out;
}

export interface EmployeeSummary extends EmployeeRow {
  worked: number;
  onTime: number;
  late: number;
  lateMinutes: number;
  early: number;
  earlyMinutes: number;
  absent: number;
  excused: number;
  missed: number;
  hours: number;
  overtime: number;
  /** Days worked of the days that counted (worked + absent), in %; null with neither. */
  rate: number | null;
}

export function summarize(employees: EmployeeRow[], byDay: Map<string, Map<string, AttendanceRecord>>): EmployeeSummary[] {
  return employees.map((e) => {
    const s: EmployeeSummary = { ...e, worked: 0, onTime: 0, late: 0, lateMinutes: 0, early: 0, earlyMinutes: 0, absent: 0, excused: 0, missed: 0, hours: 0, overtime: 0, rate: null };
    for (const r of byDay.get(e.userId)?.values() ?? []) {
      const kind = dayKind(r);
      if (r.actual_in || r.actual_out) s.worked++;
      if (kind === "present") s.onTime++;
      if (kind === "late" || kind === "late_early") { s.late++; s.lateMinutes += num(r.late_minutes); }
      if (kind === "early" || kind === "late_early") { s.early++; s.earlyMinutes += num(r.early_leave_minutes); }
      if (kind === "absent") s.absent++;
      if (kind === "excused" || kind === "leave") s.excused++;
      if (kind === "missed_in" || kind === "missed_out") s.missed++;
      s.hours += workHours(r.work_hours);
      s.overtime += num(r.overtime_hours);
    }
    s.hours = Math.round(s.hours * 10) / 10;
    s.overtime = Math.round(s.overtime * 10) / 10;
    s.rate = s.worked + s.absent > 0 ? Math.round((s.worked / (s.worked + s.absent)) * 100) : null;
    return s;
  });
}

/** One day's tooltip: "Mon 3 Dec: Late 15 min, left 30 min early · in 08:45 · out 17:00". */
export function dayTooltip(date: string, r: AttendanceRecord | undefined, timeOf: (iso: string) => string): string {
  const label = new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  if (!r) return `${label}: no record`;
  const kind = DAY_KINDS.find((k) => k.kind === dayKind(r))?.label ?? r.status;
  const parts = [
    kind,
    num(r.late_minutes) > 0 ? `${Math.round(num(r.late_minutes))} min late` : null,
    num(r.early_leave_minutes) > 0 ? `left ${Math.round(num(r.early_leave_minutes))} min early` : null,
    r.actual_in ? `in ${timeOf(r.actual_in)}` : null,
    r.actual_out ? `out ${timeOf(r.actual_out)}` : null,
    r.shift_name ? `shift ${r.shift_name}` : null,
  ].filter(Boolean);
  return `${label}: ${parts.join(" · ")}`;
}
