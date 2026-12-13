import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/devices/screens/device_sync_queue_screen.dart';

void main() {
  group('Device sync queue', () {
    test('summarises a device in one line', () {
      expect(syncQueueSummary({'total': 15, 'done': 12, 'failed': 2, 'waiting': 1, 'sent': 0, 'notQueued': 0}),
          '12 on device · 2 failed · 1 waiting');
      expect(syncQueueSummary(null), 'No employees sent to this device yet');
    });

    test('names every state', () {
      expect(syncQueueLabels['done'], 'On device');
      expect(syncQueueLabels['failed'], 'Failed');
      expect(syncQueueLabels.keys, containsAll(['waiting', 'sent', 'done', 'failed', 'not_queued']));
    });
  });
}
