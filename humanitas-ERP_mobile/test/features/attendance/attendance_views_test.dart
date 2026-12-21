import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/attendance/models/attendance_record_model.dart';
import 'package:humanitas_erp_mobile/features/attendance/models/attendance_views.dart';

AttendanceRecordModel rec(String user, String name, String date, String status, {int late = 0, int early = 0, String? inAt, String? missed, double? hours}) =>
    AttendanceRecordModel(id: '$user$date', userId: user, employeeName: name, date: date, status: status, lateMinutes: late, earlyLeaveMinutes: early, clockInTime: inAt, missedPunchType: missed, workHours: hours);

void main() {
  group('attendance month views', () {
    test('tells each kind of day apart', () {
      expect(dayKindOf(rec('u', 'A', '2026-12-01', 'Present', inAt: 'x')), DayKind.present);
      expect(dayKindOf(rec('u', 'A', '2026-12-01', 'Late', late: 15, inAt: 'x')), DayKind.late);
      expect(dayKindOf(rec('u', 'A', '2026-12-01', 'Early Leave', early: 20)), DayKind.early);
      expect(dayKindOf(rec('u', 'A', '2026-12-01', 'Late', late: 5, early: 20)), DayKind.lateEarly);
      expect(dayKindOf(rec('u', 'A', '2026-12-01', 'Absent')), DayKind.absent);
      expect(dayKindOf(rec('u', 'A', '2026-12-01', 'Incomplete', missed: 'missed_in')), DayKind.missedIn);
      expect(dayKindOf(rec('u', 'A', '2026-12-01', 'On Leave')), DayKind.leave);
    });

    test('lists the days of a month', () {
      final days = monthDays(2026, 2);
      expect(days.length, 28);
      expect(days.first.date, '2026-02-01');
      expect(days.first.weekend, isTrue);
      expect(days.first.weekday, 'S');
    });

    test('sums each employee and keeps the view choice by name', () {
      final months = employeeMonths([
        rec('u1', 'Abebe', '2026-12-01T00:00:00.000Z', 'Present', inAt: 'x', hours: 8),
        rec('u1', 'Abebe', '2026-12-02', 'Late', late: 15, early: 30, inAt: 'x', hours: 7.25),
        rec('u1', 'Abebe', '2026-12-03', 'Absent'),
        rec('u2', 'Kebede', '2026-12-01', 'Present', inAt: 'x'),
      ]);
      expect(months.map((m) => m.name), ['Abebe', 'Kebede']);
      final a = months.first;
      expect([a.worked, a.onTime, a.late, a.lateMinutes, a.early, a.earlyMinutes, a.absent], [2, 1, 1, 15, 1, 30, 1]);
      expect(a.hours, 15.25);
      expect(a.byDay.keys, containsAll(['2026-12-01', '2026-12-02', '2026-12-03']));
      expect(employeeMonths([rec('u2', 'Kebede', '2026-12-01', 'Present')], search: 'abe'), isEmpty);
      expect(attendanceViewFromName('grid'), AttendanceView.grid);
      expect(attendanceViewFromName('nonsense'), AttendanceView.list);
    });
  });
}
