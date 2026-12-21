import { describe, expect, it } from "vitest";
import { dayKind, employeesOf, monthDays, monthRange, recordsByEmployeeDay, summarize, workHours } from "./attendanceViews";
import type { AttendanceRecord } from "@/hooks/useAttendance";

const rec = (over: Partial<AttendanceRecord>): AttendanceRecord => ({ id: "r", user_id: "u1", date: "2026-12-01", status: "Present", ...over });

describe("attendance views", () => {
  it("tells each kind of day apart", () => {
    expect(dayKind(rec({ actual_in: "x" }))).toBe("present");
    expect(dayKind(rec({ status: "Late", late_minutes: 15, actual_in: "x" }))).toBe("late");
    expect(dayKind(rec({ status: "Early Leave", early_leave_minutes: 20 }))).toBe("early");
    expect(dayKind(rec({ status: "Late", late_minutes: 5, early_leave_minutes: 20 }))).toBe("late_early");
    expect(dayKind(rec({ status: "Absent" }))).toBe("absent");
    expect(dayKind(rec({ status: "Excused" }))).toBe("excused");
    expect(dayKind(rec({ status: "On Leave" }))).toBe("leave");
    expect(dayKind(rec({ status: "Incomplete", missed_punch_type: "missed_in" }))).toBe("missed_in");
    expect(dayKind(rec({ status: "Incomplete" }))).toBe("missed_out");
    expect(dayKind(rec({ status: "Scheduled" }))).toBe("scheduled");
  });

  it("lists the days of a month", () => {
    const days = monthDays("2026-02");
    expect(days).toHaveLength(28);
    expect(days[0]).toEqual({ date: "2026-02-01", day: 1, weekday: "S", weekend: true });
    expect(monthRange("2026-12")).toEqual({ startDate: "2026-12-01", endDate: "2026-12-31" });
  });

  it("reads work hours in every shape the API sends", () => {
    expect(workHours("8 hours 30 minutes")).toBe(8.5);
    expect(workHours("07:45:00")).toBe(7.75);
    expect(workHours({ hours: 9, minutes: 15 })).toBe(9.25);
    expect(workHours(null)).toBe(0);
  });

  it("sums each employee's month, including employees without records", () => {
    const records = [
      rec({ date: "2026-12-01T00:00:00.000Z", actual_in: "x", work_hours: "8 hours 0 minutes" }),
      rec({ date: "2026-12-02", status: "Late", late_minutes: 15, early_leave_minutes: 30, actual_in: "x", work_hours: { hours: 7, minutes: 15 } }),
      rec({ date: "2026-12-03", status: "Absent" }),
      rec({ user_id: "u3", full_name: "Former", date: "2026-12-01", status: "Absent" }),
    ];
    const employees = employeesOf([{ id: "u1", full_name: "Abebe", department: "Ops" }, { id: "u2", full_name: "Kebede", department: "IT" }], records);
    expect(employees.map((e) => e.name)).toEqual(["Abebe", "Former", "Kebede"]);
    const [abebe, , kebede] = summarize(employees, recordsByEmployeeDay(records));
    expect(abebe).toMatchObject({ worked: 2, onTime: 1, late: 1, lateMinutes: 15, early: 1, earlyMinutes: 30, absent: 1, hours: 15.3, rate: 67 });
    expect(kebede).toMatchObject({ worked: 0, rate: null });
    expect(employeesOf([{ id: "u1", full_name: "Abebe", department: "Ops" }], [], { department: "IT" })).toEqual([]);
    expect(employeesOf([{ id: "u1", full_name: "Abebe", department: "Ops" }], [], { search: "ops" })).toHaveLength(1);
  });
});
