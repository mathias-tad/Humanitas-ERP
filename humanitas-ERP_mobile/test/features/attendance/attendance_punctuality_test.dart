import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/attendance/models/attendance_record_model.dart';

void main() {
  group('late and early leave on an attendance day', () {
    test('reads the minutes the server measured against the shift', () {
      final r = AttendanceRecordModel.fromJson({'id': '1', 'user_id': 'u', 'date': '2026-12-21', 'status': 'Late', 'late_minutes': 15, 'early_leave_minutes': '30'});
      expect(r.lateMinutes, 15);
      expect(r.earlyLeaveMinutes, 30);
      expect(r.punctualityText, 'Late 15m · left 30m early');
    });

    test('only early, or on time', () {
      expect(AttendanceRecordModel.fromJson({'id': '1', 'status': 'Early Leave', 'early_leave_minutes': 10}).punctualityText, 'Left 10m early');
      expect(AttendanceRecordModel.fromJson({'id': '1', 'status': 'Present'}).punctualityText, isNull);
    });
  });
}
