import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/core/utils/dual_calendar.dart';
import 'package:humanitas_erp_mobile/core/widgets/dual_date_picker.dart';

void main() {
  Future<DateTime?> open(WidgetTester tester, {CalendarKind calendar = CalendarKind.gregorian}) async {
    DateTime? picked;
    await tester.pumpWidget(MaterialApp(
      home: Builder(
        builder: (context) => Center(
          child: ElevatedButton(
            onPressed: () async {
              picked = await showDialog<DateTime>(
                context: context,
                builder: (_) => DualDatePickerDialog(
                  initialDate: DateTime(2026, 12, 8),
                  firstDate: DateTime(2026, 1, 1),
                  lastDate: DateTime(2027, 12, 31),
                  calendar: calendar,
                ),
              );
            },
            child: const Text('open'),
          ),
        ),
      ),
    ));
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    return picked;
  }

  testWidgets('shows both calendars and returns the day tapped', (tester) async {
    await open(tester);
    expect(find.text('8 Dec 2026'), findsOneWidget);
    expect(find.text('ኅዳር 29, 2019 ዓ.ም'), findsOneWidget);
    expect(find.text('December 2026'), findsOneWidget);
    expect(find.text('ኅዳር – ታኅሣሥ 2019'), findsOneWidget);
    await tester.tap(find.byTooltip('Thursday 10 December 2026 · ታኅሣሥ 1, 2019'));
    await tester.pumpAndSettle();
    expect(find.text('10 Dec 2026'), findsOneWidget);
  });

  testWidgets('switches to the Ethiopian months and the month buttons have tooltips', (tester) async {
    await open(tester);
    expect(find.byTooltip('Previous month'), findsOneWidget);
    expect(find.byTooltip('Next month'), findsOneWidget);
    await tester.tap(find.text('ኢትዮጵያ'));
    await tester.pumpAndSettle();
    expect(find.text('ኅዳር 2019'), findsOneWidget);
    await tester.tap(find.byTooltip('Next month'));
    await tester.pumpAndSettle();
    expect(find.text('ታኅሣሥ 2019'), findsOneWidget);
  });

  testWidgets('opens in the user calendar first', (tester) async {
    await open(tester, calendar: CalendarKind.ethiopian);
    expect(find.text('ኅዳር 29, 2019 ዓ.ም'), findsWidgets);
    expect(find.text('ኅዳር 2019'), findsOneWidget);
  });
}
