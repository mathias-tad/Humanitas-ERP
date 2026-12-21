import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:humanitas_erp_mobile/features/attendance/models/attendance_record_model.dart';
import 'package:humanitas_erp_mobile/features/attendance/providers/admin_attendance_provider.dart';
import 'package:humanitas_erp_mobile/features/attendance/screens/admin_attendance_screen.dart';

void main() {
  final now = DateTime.now();
  final day = '${now.year}-${now.month.toString().padLeft(2, '0')}-02';
  final records = [
    AttendanceRecordModel(id: '1', userId: 'u1', employeeName: 'Abebe', date: day, status: 'Late', lateMinutes: 15, earlyLeaveMinutes: 30, clockInTime: '${day}T05:45:00Z'),
    AttendanceRecordModel(id: '2', userId: 'u2', employeeName: 'Kebede', date: day, status: 'Absent'),
  ];

  Widget subject() => ProviderScope(
        overrides: [allRecordsProvider.overrideWith((ref, arg) async => records)],
        child: const MaterialApp(home: AdminAttendanceScreen()),
      );

  testWidgets('opens in the view saved on the device: the month grid with its legend', (tester) async {
    SharedPreferences.setMockInitialValues({'attendance_view': 'grid'});
    await tester.pumpWidget(subject());
    await tester.pumpAndSettle();
    expect(find.text('Late in and early out'), findsOneWidget);
    expect(find.byIcon(Icons.warning_amber_rounded), findsWidgets);
    expect(find.text('Abebe'), findsOneWidget);
  });

  testWidgets('summary: totals per employee, chosen from the view menu and saved', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(subject());
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('View'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Summary').last);
    await tester.pumpAndSettle();
    expect(find.text('Late 1 (15m)'), findsOneWidget);
    expect(find.text('Absent 1'), findsOneWidget);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('attendance_view'), 'summary');
  });
}
