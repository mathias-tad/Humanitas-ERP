import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/fleet/models/tracker_models.dart';

void main() {
  test('no tracker is pointed at a port the ERP services use on the server', () {
    for (final m in trackerModels) {
      expect([5001, 5002, 5003, 5010, 5011].contains(m.port), isFalse, reason: m.key);
    }
  });

  test('keys are unique and unknown keys fall back to other', () {
    expect(trackerModels.map((m) => m.key).toSet().length, trackerModels.length);
    expect(trackerModelByKey('nope').key, 'other');
  });

  test('target and device id cleaning', () {
    expect(trackerTarget(trackerModelByKey('teltonika'), 'gps.example.com'), 'gps.example.com : 5027');
    expect(cleanDeviceId('IMEI: 352093-081234-568'), '352093081234568');
    expect(cleanDeviceId(' PHONE-abc '), 'PHONE-abc');
  });
}
