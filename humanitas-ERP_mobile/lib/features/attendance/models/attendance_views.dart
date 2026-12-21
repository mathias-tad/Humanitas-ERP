import 'attendance_record_model.dart';

/// The attendance views of the admin Attendance screen: the list, a month grid (employees as
/// rows, the days of the month as columns, one icon per day) and a summary per employee.
enum AttendanceView { list, grid, summary }

const attendanceViewLabels = {
  AttendanceView.list: 'List',
  AttendanceView.grid: 'Month grid',
  AttendanceView.summary: 'Summary',
};

AttendanceView attendanceViewFromName(String? name) =>
    AttendanceView.values.firstWhere((v) => v.name == name, orElse: () => AttendanceView.list);

/// What one employee's day was, for its icon and the legend.
enum DayKind { present, late, early, lateEarly, missedIn, missedOut, absent, excused, leave, off, scheduled }

const dayKindLabels = {
  DayKind.present: 'Present, on time',
  DayKind.late: 'Late in',
  DayKind.early: 'Early out',
  DayKind.lateEarly: 'Late in and early out',
  DayKind.missedIn: 'Missed clock-in',
  DayKind.missedOut: 'Missed clock-out',
  DayKind.absent: 'Absent',
  DayKind.excused: 'Excused',
  DayKind.leave: 'On leave',
  DayKind.off: 'Day off / holiday',
  DayKind.scheduled: 'Scheduled, not yet in',
};

DayKind dayKindOf(AttendanceRecordModel r) {
  final status = r.status.toLowerCase();
  if (status == 'absent') return DayKind.absent;
  if (status == 'excused') return DayKind.excused;
  if (status.contains('leave') && status != 'early leave') return DayKind.leave;
  if (status == 'day off' || status == 'holiday' || status == 'off') return DayKind.off;
  if (r.missedPunchType == 'missed_in') return DayKind.missedIn;
  if (r.missedPunchType == 'missed_out' || status == 'incomplete') return DayKind.missedOut;
  final late = r.lateMinutes > 0 || status == 'late';
  final early = r.earlyLeaveMinutes > 0 || status == 'early leave';
  if (late && early) return DayKind.lateEarly;
  if (late) return DayKind.late;
  if (early) return DayKind.early;
  if (r.clockInTime != null || r.clockOutTime != null || status == 'present') return DayKind.present;
  return DayKind.scheduled;
}

/// "YYYY-MM-DD" of a record's date (the API may send a full timestamp).
String recordDay(String date) => date.length >= 10 ? date.substring(0, 10) : date;

/// The days of a month: date and day number.
List<({String date, int day, bool weekend, String weekday})> monthDays(int year, int month) {
  final count = DateTime.utc(year, month + 1, 0).day;
  return List.generate(count, (i) {
    final d = DateTime.utc(year, month, i + 1);
    final iso = d.toIso8601String().substring(0, 10);
    return (date: iso, day: i + 1, weekend: d.weekday >= 6, weekday: 'MTWTFSS'[d.weekday - 1]);
  });
}

class EmployeeMonth {
  final String userId;
  final String name;
  final Map<String, AttendanceRecordModel> byDay = {};
  int worked = 0, onTime = 0, late = 0, lateMinutes = 0, early = 0, earlyMinutes = 0, absent = 0, excused = 0, missed = 0;
  double hours = 0;
  EmployeeMonth(this.userId, this.name);
}

/// Each employee's month from the records (search applied), by name.
List<EmployeeMonth> employeeMonths(List<AttendanceRecordModel> records, {String search = ''}) {
  final map = <String, EmployeeMonth>{};
  for (final r in records) {
    final key = r.userId.isNotEmpty ? r.userId : (r.employeeName ?? r.id);
    final e = map.putIfAbsent(key, () => EmployeeMonth(key, r.employeeName ?? '—'));
    e.byDay[recordDay(r.date)] = r;
  }
  for (final e in map.values) {
    for (final r in e.byDay.values) {
      final k = dayKindOf(r);
      if (r.clockInTime != null || r.clockOutTime != null) e.worked++;
      if (k == DayKind.present) e.onTime++;
      if (k == DayKind.late || k == DayKind.lateEarly) { e.late++; e.lateMinutes += r.lateMinutes; }
      if (k == DayKind.early || k == DayKind.lateEarly) { e.early++; e.earlyMinutes += r.earlyLeaveMinutes; }
      if (k == DayKind.absent) e.absent++;
      if (k == DayKind.excused || k == DayKind.leave) e.excused++;
      if (k == DayKind.missedIn || k == DayKind.missedOut) e.missed++;
      e.hours += r.workHours ?? 0;
    }
  }
  final q = search.trim().toLowerCase();
  return map.values.where((e) => q.isEmpty || e.name.toLowerCase().contains(q)).toList()
    ..sort((a, b) => a.name.toLowerCase().compareTo(b.name.toLowerCase()));
}
