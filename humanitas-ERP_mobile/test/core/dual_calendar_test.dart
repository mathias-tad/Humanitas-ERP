import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/core/utils/dual_calendar.dart';

void main() {
  test('knows month lengths, Pagume included', () {
    expect(monthLength(CalendarKind.gregorian, 2028, 2), 29);
    expect(monthLength(CalendarKind.ethiopian, 2019, 1), 30);
    expect(monthLength(CalendarKind.ethiopian, 2019, 13), 6);
    expect(monthLength(CalendarKind.ethiopian, 2018, 13), 5);
  });

  test('moves between months across the year end of each calendar', () {
    expect(shiftMonth(CalendarKind.gregorian, 2026, 12, 1), (year: 2027, month: 1));
    expect(shiftMonth(CalendarKind.gregorian, 2026, 1, -1), (year: 2025, month: 12));
    expect(shiftMonth(CalendarKind.ethiopian, 2018, 13, 1), (year: 2019, month: 1));
    expect(shiftMonth(CalendarKind.ethiopian, 2019, 1, -1), (year: 2018, month: 13));
  });

  test('builds a Gregorian month with the Ethiopian day under each day', () {
    final g = monthGrid(CalendarKind.gregorian, 2026, 12);
    expect(g.days.length, 31);
    expect(g.lead, 1); // 1 December 2026 is a Tuesday
    expect(g.days[7].date, DateTime(2026, 12, 8));
    expect(g.days[7].otherDay, 29);
    expect(g.days.firstWhere((d) => d.otherDay == 1).otherMonth, 'ታኅሣሥ');
    expect(g.days[7].label, 'Tuesday 8 December 2026 · ኅዳር 29, 2019');
  });

  test('builds an Ethiopian month with the Gregorian day under each day', () {
    final e = monthGrid(CalendarKind.ethiopian, 2019, 3);
    expect(e.days.length, 30);
    expect(e.days.first.date, DateTime(2026, 11, 10));
    expect(e.days.first.otherMonth, 'Nov');
    expect(e.days[28].date, DateTime(2026, 12, 8));
    expect(monthGrid(CalendarKind.ethiopian, 2019, 13).days.map((d) => d.date.day).toList(), [6, 7, 8, 9, 10, 11]);
  });

  test('titles months and shows dates in both calendars', () {
    expect(monthTitle(CalendarKind.gregorian, 2026, 12), (main: 'December 2026', other: 'ኅዳር – ታኅሣሥ 2019'));
    expect(monthTitle(CalendarKind.ethiopian, 2019, 3), (main: 'ኅዳር 2019', other: 'Nov – Dec 2026'));
    expect(monthOf(CalendarKind.ethiopian, DateTime(2026, 12, 8)), (year: 2019, month: 3));
    expect(formatBoth(DateTime(2026, 12, 8), CalendarKind.gregorian), (primary: '8 Dec 2026', secondary: 'ኅዳር 29, 2019 ዓ.ም'));
    expect(formatBoth(DateTime(2026, 12, 8), CalendarKind.ethiopian), (primary: 'ኅዳር 29, 2019 ዓ.ም', secondary: '8 Dec 2026'));
    expect(calendarKindFrom('ethiopian'), CalendarKind.ethiopian);
    expect(calendarKindFrom(null), CalendarKind.gregorian);
  });

  test('keeps picks inside the first and last dates', () {
    expect(withinRange(DateTime(2026, 12, 8, 15), DateTime(2026, 12, 8), DateTime(2026, 12, 31)), isTrue);
    expect(withinRange(DateTime(2026, 11, 30), DateTime(2026, 12, 1), DateTime(2026, 12, 31)), isFalse);
  });
}
