import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/devices/screens/device_sync_queue_screen.dart';

void main() {
  test('says what the last check of the device users found', () {
    expect(userCheckText(null), 'Not checked yet');
    expect(userCheckText({'state': 'sent'}), 'Checking the employees on the device');
    expect(userCheckText({'state': 'done', 'missing': 0}), 'All synced employees are on the device');
    expect(userCheckText({'state': 'done', 'missing': 2}), '2 deleted on the device, sent again');
    expect(userCheckText({'state': 'failed', 'reason': 'The terminal timed out'}), 'Check failed: The terminal timed out');
  });
}
