/// VoIP & Phone Companion models (/voip/calls).
library;

String normalizeEthiopianPhone(String raw) {
  var s = raw.trim();
  if (s.isEmpty) return '';
  if (s.toLowerCase().startsWith('sip:')) s = s.substring(4);
  final at = s.indexOf('@');
  if (at != -1) s = s.substring(0, at);
  final hasPlus = s.startsWith('+');
  final digits = s.replaceAll(RegExp(r'\D'), '');
  if (digits.isEmpty) return '';
  if (digits.startsWith('00251') && digits.length >= 14) {
    return '+${digits.substring(2)}';
  }
  if (digits.startsWith('251') && digits.length >= 12) {
    return '+$digits';
  }
  if (digits.startsWith('0') && digits.length == 10 && RegExp(r'^0[1-9]').hasMatch(digits)) {
    return '+251${digits.substring(1)}';
  }
  if ((digits.startsWith('9') || digits.startsWith('7')) && digits.length == 9) {
    return '+251$digits';
  }
  return hasPlus ? '+$digits' : digits;
}

class VoipCall {
  final String id;
  final String direction;
  final String fromNumber;
  final String toNumber;
  final String? contactId;
  final String? contactName;
  final String? userName;
  final String channel;
  final String status;
  final String? outcome;
  final int durationSeconds;
  final String? notes;
  final DateTime? startedAt;

  const VoipCall({
    required this.id,
    this.direction = 'outbound',
    this.fromNumber = '',
    this.toNumber = '',
    this.contactId,
    this.contactName,
    this.userName,
    this.channel = 'voip',
    this.status = 'answered',
    this.outcome,
    this.durationSeconds = 0,
    this.notes,
    this.startedAt,
  });

  factory VoipCall.fromJson(Map<String, dynamic> j) => VoipCall(
        id: (j['id'] ?? '').toString(),
        direction: (j['direction'] ?? 'outbound').toString(),
        fromNumber: (j['from_number'] ?? '').toString(),
        toNumber: (j['to_number'] ?? '').toString(),
        contactId: j['contact_id']?.toString(),
        contactName: j['contact_name']?.toString(),
        userName: j['user_name']?.toString(),
        channel: (j['channel'] ?? 'voip').toString(),
        status: (j['status'] ?? 'answered').toString(),
        outcome: j['outcome']?.toString(),
        durationSeconds: (j['duration_seconds'] as num?)?.toInt() ?? 0,
        notes: j['notes']?.toString(),
        startedAt: j['started_at'] != null
            ? DateTime.tryParse(j['started_at'].toString())
            : null,
      );

  String get remoteNumber => direction == 'inbound' ? fromNumber : toNumber;
  String get displayTitle => (contactName != null && contactName!.isNotEmpty)
      ? contactName!
      : remoteNumber;
}

/// Maps a native phone call (Android CallLog or iOS post-call sheet) to a VoIP API payload.
class PhoneCompanionCallEntry {
  final String phoneNumber;
  final String direction;
  final int durationSeconds;
  final bool missed;
  final DateTime timestamp;
  final String? notes;
  final String? contactId;
  final String clientRef;

  const PhoneCompanionCallEntry({
    required this.phoneNumber,
    required this.direction,
    required this.durationSeconds,
    this.missed = false,
    required this.timestamp,
    this.notes,
    this.contactId,
    required this.clientRef,
  });

  Map<String, dynamic> toApiPayload() {
    final normalized = normalizeEthiopianPhone(phoneNumber);
    final numOut = normalized.isNotEmpty ? normalized : phoneNumber.trim();
    return {
      'direction': direction,
      'from_number': direction == 'inbound' ? numOut : 'mobile_companion',
      'to_number': direction == 'outbound' ? numOut : 'mobile_companion',
      'contact_id': contactId,
      'channel': 'cellular_call',
      'status': missed ? 'missed' : 'answered',
      'duration_seconds': missed ? 0 : durationSeconds,
      'started_at': timestamp.toUtc().toIso8601String(),
      'notes': notes,
      'client_ref': clientRef,
    };
  }
}

class CompanionUploadPrefs {
  final bool wifiOnlyUpload;
  final bool batterySaverUpload;
  final bool defaultPhoneApp;
  final bool autoImportRecordings;

  const CompanionUploadPrefs({
    this.wifiOnlyUpload = false,
    this.batterySaverUpload = false,
    this.defaultPhoneApp = false,
    this.autoImportRecordings = false,
  });

  bool shouldUploadNow({required bool onWifi, required bool batteryLow}) {
    if (wifiOnlyUpload && !onWifi) return false;
    if (batterySaverUpload && batteryLow) return false;
    return true;
  }

  Map<String, dynamic> toJson() => {
        'wifi_only_upload': wifiOnlyUpload,
        'battery_saver_upload': batterySaverUpload,
        'default_phone_app': defaultPhoneApp,
        'auto_import_recordings': autoImportRecordings,
      };

  factory CompanionUploadPrefs.fromJson(Map<String, dynamic> j) => CompanionUploadPrefs(
        wifiOnlyUpload: j['wifi_only_upload'] == true,
        batterySaverUpload: j['battery_saver_upload'] == true,
        defaultPhoneApp: j['default_phone_app'] == true,
        autoImportRecordings: j['auto_import_recordings'] == true,
      );
}

class CompanionPairing {
  final String id;
  final String deviceName;
  final String platform;
  final bool wifiOnlyUpload;
  final bool batterySaverUpload;
  final bool defaultPhoneApp;
  final bool autoImportRecordings;
  final DateTime? pairedAt;

  const CompanionPairing({
    required this.id,
    required this.deviceName,
    required this.platform,
    this.wifiOnlyUpload = false,
    this.batterySaverUpload = false,
    this.defaultPhoneApp = false,
    this.autoImportRecordings = false,
    this.pairedAt,
  });

  factory CompanionPairing.fromJson(Map<String, dynamic> j) => CompanionPairing(
        id: (j['id'] ?? '').toString(),
        deviceName: (j['device_name'] ?? 'Mobile Phone').toString(),
        platform: (j['platform'] ?? 'android').toString(),
        wifiOnlyUpload: j['wifi_only_upload'] == true,
        batterySaverUpload: j['battery_saver_upload'] == true,
        defaultPhoneApp: j['default_phone_app'] == true,
        autoImportRecordings: j['auto_import_recordings'] == true,
        pairedAt: j['paired_at'] != null ? DateTime.tryParse(j['paired_at'].toString()) : null,
      );
}
