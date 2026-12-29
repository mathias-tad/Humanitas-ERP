import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';
import '../../../core/api/api_client.dart';
import '../models/voip_models.dart';

const _kOfflineQueueKey = 'voip_offline_call_queue_v1';
const _kOfflineRecQueueKey = 'voip_offline_recording_queue_v1';
const _kCompanionOptInKey = 'voip_phone_companion_opt_in_v1';
const _kCompanionUploadPrefsKey = 'voip_companion_upload_prefs_v1';

class VoipPage {
  final List<VoipCall> items;
  final int page;
  final int limit;
  final int total;

  const VoipPage({
    required this.items,
    required this.page,
    required this.limit,
    required this.total,
  });

  bool get hasMore => page * limit < total;
}

class VoipRepository {
  final ApiClient _api;
  VoipRepository(this._api);

  Future<VoipPage> listCalls({
    String direction = '',
    String status = '',
    String search = '',
    int page = 1,
    int limit = 40,
  }) async {
    final res = await _api.dio.get('/voip/calls', queryParameters: {
      'page': page,
      'limit': limit,
      if (direction.isNotEmpty) 'direction': direction,
      if (status.isNotEmpty) 'status': status,
      if (search.isNotEmpty) 'search': search,
    });
    final body = res.data as Map<String, dynamic>;
    final data = (body['data'] as List? ?? [])
        .map((e) => VoipCall.fromJson(Map<String, dynamic>.from(e as Map)))
        .toList();
    final meta = body['meta'] as Map<String, dynamic>? ?? {};
    return VoipPage(
      items: data,
      page: (meta['page'] as num?)?.toInt() ?? page,
      limit: (meta['limit'] as num?)?.toInt() ?? limit,
      total: (meta['total'] as num?)?.toInt() ?? data.length,
    );
  }

  Future<VoipCall> logCall(Map<String, dynamic> payload) async {
    final res = await _api.dio.post('/voip/calls', data: payload);
    return VoipCall.fromJson(Map<String, dynamic>.from(res.data as Map));
  }

  Future<Map<String, dynamic>> softphoneCredentials() async {
    final res = await _api.dio.get('/voip/softphone/credentials');
    return Map<String, dynamic>.from(res.data as Map);
  }

  Future<bool> isCompanionOptedIn() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_kCompanionOptInKey) ?? false;
  }

  Future<void> setCompanionOptIn(bool value) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_kCompanionOptInKey, value);
  }

  Future<void> queueOfflineCall(Map<String, dynamic> payload) async {
    final prefs = await SharedPreferences.getInstance();
    final list = prefs.getStringList(_kOfflineQueueKey) ?? [];
    list.add(jsonEncode(payload));
    await prefs.setStringList(_kOfflineQueueKey, list);
  }

  Future<int> offlineQueueCount() async {
    final prefs = await SharedPreferences.getInstance();
    return (prefs.getStringList(_kOfflineQueueKey) ?? []).length;
  }

  Future<int> flushOfflineCalls({bool onWifi = true, bool batteryLow = false}) async {
    final uploadPrefs = await getUploadPrefs();
    if (!uploadPrefs.shouldUploadNow(onWifi: onWifi, batteryLow: batteryLow)) {
      return 0;
    }
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getStringList(_kOfflineQueueKey) ?? [];
    if (raw.isEmpty) return 0;
    final remaining = <String>[];
    var uploaded = 0;
    for (final item in raw) {
      try {
        final payload = Map<String, dynamic>.from(jsonDecode(item) as Map);
        await logCall(payload);
        uploaded++;
      } catch (_) {
        remaining.add(item);
      }
    }
    await prefs.setStringList(_kOfflineQueueKey, remaining);
    await flushOfflineRecordings(onWifi: onWifi, batteryLow: batteryLow);
    return uploaded;
  }

  Future<CompanionUploadPrefs> getUploadPrefs() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_kCompanionUploadPrefsKey);
    if (raw == null || raw.isEmpty) return const CompanionUploadPrefs();
    try {
      return CompanionUploadPrefs.fromJson(Map<String, dynamic>.from(jsonDecode(raw) as Map));
    } catch (_) {
      return const CompanionUploadPrefs();
    }
  }

  Future<void> saveUploadPrefs(CompanionUploadPrefs p) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kCompanionUploadPrefsKey, jsonEncode(p.toJson()));
  }

  Future<CompanionPairing> confirmPairing(
    String qrOrCode, {
    String deviceName = 'Mobile Phone',
    String platform = 'android',
    String? deviceToken,
  }) async {
    var code = qrOrCode.trim();
    try {
      final decoded = jsonDecode(code);
      if (decoded is Map && decoded['code'] != null) {
        code = decoded['code'].toString();
      }
    } catch (_) {
      // Raw pairing code
    }
    final uploadPrefs = await getUploadPrefs();
    final res = await _api.dio.post('/voip/companion/pairing/confirm', data: {
      'pairing_code': code,
      'device_name': deviceName,
      'platform': platform,
      'device_token': ?deviceToken,
      ...uploadPrefs.toJson(),
    });
    return CompanionPairing.fromJson(Map<String, dynamic>.from(res.data as Map));
  }

  Future<List<CompanionPairing>> listPairings() async {
    final res = await _api.dio.get('/voip/companion/pairing');
    final list = res.data as List? ?? [];
    return list.map((e) => CompanionPairing.fromJson(Map<String, dynamic>.from(e as Map))).toList();
  }

  Future<void> sendCompanionCallEvent(Map<String, dynamic> payload) async {
    await _api.dio.post('/voip/companion/call-event', data: payload);
  }

  Future<void> importCompanionRecording(Map<String, dynamic> payload) async {
    await _api.dio.post('/voip/companion/import-recording', data: payload);
  }

  Future<void> queueOfflineRecording(Map<String, dynamic> payload) async {
    final prefs = await SharedPreferences.getInstance();
    final list = prefs.getStringList(_kOfflineRecQueueKey) ?? [];
    list.add(jsonEncode(payload));
    await prefs.setStringList(_kOfflineRecQueueKey, list);
  }

  Future<int> flushOfflineRecordings({bool onWifi = true, bool batteryLow = false}) async {
    final uploadPrefs = await getUploadPrefs();
    if (!uploadPrefs.shouldUploadNow(onWifi: onWifi, batteryLow: batteryLow)) {
      return 0;
    }
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getStringList(_kOfflineRecQueueKey) ?? [];
    if (raw.isEmpty) return 0;
    final remaining = <String>[];
    var uploaded = 0;
    for (final item in raw) {
      try {
        final payload = Map<String, dynamic>.from(jsonDecode(item) as Map);
        await importCompanionRecording(payload);
        uploaded++;
      } catch (_) {
        remaining.add(item);
      }
    }
    await prefs.setStringList(_kOfflineRecQueueKey, remaining);
    return uploaded;
  }
}
