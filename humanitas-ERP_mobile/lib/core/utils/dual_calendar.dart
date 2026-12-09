/// Dates in both calendars (featureslist §26): month grids, titles and labels for the date picker,
/// in the user's calendar first (Gregorian or Ethiopian) with the other one beside it. Same rules
/// as the web (humanitas_frontend/src/lib/dualCalendar.ts).
library;

import 'ethiopian_date.dart';

enum CalendarKind { gregorian, ethiopian }

CalendarKind calendarKindFrom(String? v) => v == 'ethiopian' ? CalendarKind.ethiopian : CalendarKind.gregorian;

const gregorianMonths = <String>[
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December',
];
const _gcShort = <String>['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const _weekdayNames = <String>['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/// Weeks start on Monday in both calendars.
const weekdayLabels = <CalendarKind, List<String>>{
  CalendarKind.gregorian: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  CalendarKind.ethiopian: ['ሰኞ', 'ማክ', 'ረቡ', 'ሐሙ', 'ዓር', 'ቅዳ', 'እሑ'],
};

/// The calendar date of [d] (time dropped).
DateTime dateOnly(DateTime d) => DateTime(d.year, d.month, d.day);

int monthLength(CalendarKind cal, int year, int month) =>
    cal == CalendarKind.ethiopian ? (month == 13 ? pagumeDays(year) : 30) : DateTime.utc(year, month + 1, 0).day;

/// The month before or after (Ethiopian years have 13 months).
({int year, int month}) shiftMonth(CalendarKind cal, int year, int month, int delta) {
  final per = cal == CalendarKind.ethiopian ? 13 : 12;
  final index = year * per + (month - 1) + delta;
  return (year: index ~/ per, month: (index % per) + 1);
}

/// The month of [d] in the calendar shown.
({int year, int month}) monthOf(CalendarKind cal, DateTime d) {
  if (cal == CalendarKind.gregorian) return (year: d.year, month: d.month);
  final e = toEthiopian(dateOnly(d));
  return (year: e.year, month: e.month);
}

DateTime _parse(String iso) => DateTime.parse(iso);

class DayCell {
  final DateTime date;
  final int day;

  /// The same day in the other calendar.
  final int otherDay;

  /// The other calendar's month name on the first day of its month (and on the 1st of the grid).
  final String? otherMonth;

  /// "Tuesday 8 December 2026 · ኅዳር 29, 2019" for screen readers and tooltips.
  final String label;

  const DayCell({required this.date, required this.day, required this.otherDay, required this.otherMonth, required this.label});
}

/// A month in the calendar shown: blank cells before the 1st (weeks start on Monday) and the days.
({int lead, List<DayCell> days}) monthGrid(CalendarKind cal, int year, int month) {
  final n = monthLength(cal, year, month);
  final days = <DayCell>[];
  for (var d = 1; d <= n; d++) {
    final date = cal == CalendarKind.gregorian ? DateTime(year, month, d) : _parse(fromEthiopian(year, month, d));
    final e = toEthiopian(date);
    final otherDay = cal == CalendarKind.gregorian ? e.day : date.day;
    final otherMonthName = cal == CalendarKind.gregorian ? ethiopianMonthsAm[e.month - 1] : _gcShort[date.month - 1];
    days.add(DayCell(
      date: date,
      day: d,
      otherDay: otherDay,
      otherMonth: otherDay == 1 || d == 1 ? otherMonthName : null,
      label: longDateLabel(date, cal),
    ));
  }
  return (lead: days.first.date.weekday - 1, days: days);
}

/// "December 2026" with "ኅዳር – ታኅሣሥ 2019" beneath it (or the reverse for the Ethiopian view).
({String main, String other}) monthTitle(CalendarKind cal, int year, int month) {
  final n = monthLength(cal, year, month);
  if (cal == CalendarKind.gregorian) {
    final a = toEthiopian(DateTime(year, month, 1)), b = toEthiopian(DateTime(year, month, n));
    final names = a.month == b.month ? ethiopianMonthsAm[a.month - 1] : '${ethiopianMonthsAm[a.month - 1]} – ${ethiopianMonthsAm[b.month - 1]}';
    return (main: '${gregorianMonths[month - 1]} $year', other: '$names ${a.year == b.year ? '${a.year}' : '${a.year}/${b.year}'}');
  }
  final a = _parse(fromEthiopian(year, month, 1)), b = _parse(fromEthiopian(year, month, n));
  final names = a.month == b.month ? gregorianMonths[a.month - 1] : '${_gcShort[a.month - 1]} – ${_gcShort[b.month - 1]}';
  return (main: '${ethiopianMonthsAm[month - 1]} $year', other: '$names ${a.year == b.year ? '${a.year}' : '${a.year}/${b.year}'}');
}

/// "8 Dec 2026" and "ኅዳር 29, 2019 ዓ.ም" for a date, in the user's calendar first.
({String primary, String secondary}) formatBoth(DateTime d, CalendarKind cal) {
  final e = toEthiopian(dateOnly(d));
  final gc = '${d.day} ${_gcShort[d.month - 1]} ${d.year}';
  final et = '${ethiopianMonthsAm[e.month - 1]} ${e.day}, ${e.year} ዓ.ም';
  return cal == CalendarKind.gregorian ? (primary: gc, secondary: et) : (primary: et, secondary: gc);
}

String longDateLabel(DateTime d, CalendarKind cal) {
  final e = toEthiopian(dateOnly(d));
  final gc = '${d.day} ${gregorianMonths[d.month - 1]} ${d.year}';
  final et = '${ethiopianMonthsAm[e.month - 1]} ${e.day}, ${e.year}';
  return '${_weekdayNames[d.weekday - 1]} ${cal == CalendarKind.gregorian ? '$gc · $et' : '$et · $gc'}';
}

/// Inside [first] and [last] (whole days).
bool withinRange(DateTime d, DateTime first, DateTime last) {
  final x = dateOnly(d);
  return !x.isBefore(dateOnly(first)) && !x.isAfter(dateOnly(last));
}
