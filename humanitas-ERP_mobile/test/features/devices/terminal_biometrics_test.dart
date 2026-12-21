import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/devices/models/device_model.dart';
import 'package:humanitas_erp_mobile/features/devices/models/terminal_biometrics.dart';

void main() {
  group('what a terminal can store', () {
    test('reads what the terminal reports', () {
      expect(reportedBioKinds([1, 8, 9]), ['fingerprint', 'face', 'palm']);
      expect(reportedBioKinds([1]), ['fingerprint']);
      expect(reportedBioKinds([2]), ['face']);
      expect(reportedBioKinds(null), isNull);
    });

    test("an administrator's choice wins", () {
      expect(terminalBioKinds([1, 9], ['fingerprint']), ['fingerprint']);
      expect(terminalBioKinds(null, []), isEmpty);
    });

    test('says it in words', () {
      expect(bioKindsLabel(['fingerprint', 'face', 'palm']), 'Fingerprint, face and palm');
      expect(terminalTakesText([1, 9], null), 'Takes fingerprint and face');
      expect(terminalTakesText(null, ['face']), 'Takes face (set by an administrator)');
      expect(terminalTakesText([], null), 'No fingerprint, face or palm');
      expect(terminalTakesText(null, null), 'Biometrics not reported yet');
    });

    test('a device read from the API knows what it takes', () {
      final d = DeviceModel.fromJson({
        'id': '1',
        'is_authorized': true,
        'bio_support': {'types': [1, 9], 'versions': {'1': '12.0'}},
        'bio_kinds': null,
      });
      expect(d.bioTypes, [1, 9]);
      expect(d.bioKinds, isNull);
      expect(d.takesText, 'Takes fingerprint and face');
      expect(DeviceModel.fromJson({'id': '2', 'bio_kinds': ['palm']}).takesText, 'Takes palm (set by an administrator)');
    });
  });
}
