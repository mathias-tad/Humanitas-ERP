import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/voip/models/voip_models.dart';

void main() {
  group('VoIP Phone Companion v2', () {
    test('CompanionUploadPrefs honors Wi-Fi-only and battery-saver options', () {
      const wifiOnly = CompanionUploadPrefs(wifiOnlyUpload: true, batterySaverUpload: false);
      expect(wifiOnly.shouldUploadNow(onWifi: false, batteryLow: false), isFalse);
      expect(wifiOnly.shouldUploadNow(onWifi: true, batteryLow: false), isTrue);

      const batterySaver = CompanionUploadPrefs(wifiOnlyUpload: false, batterySaverUpload: true);
      expect(batterySaver.shouldUploadNow(onWifi: true, batteryLow: true), isFalse);
      expect(batterySaver.shouldUploadNow(onWifi: false, batteryLow: false), isTrue);
    });

    test('CompanionPairing.fromJson parses recorded API shape', () {
      final p = CompanionPairing.fromJson({
        'id': '11111111-1111-1111-1111-111111111111',
        'device_name': 'Work Android',
        'platform': 'android',
        'wifi_only_upload': true,
        'battery_saver_upload': true,
        'default_phone_app': true,
        'auto_import_recordings': true,
      });
      expect(p.deviceName, 'Work Android');
      expect(p.wifiOnlyUpload, isTrue);
      expect(p.defaultPhoneApp, isTrue);
      expect(p.autoImportRecordings, isTrue);
    });
  });
}
