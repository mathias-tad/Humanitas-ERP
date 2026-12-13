import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';

import '../../../core/api/api_client.dart';
import '../../../core/providers/providers.dart';
import '../../../core/providers/auth_provider.dart';

/// Foreground-only phone-as-GPS-tracker service.
///
/// When enabled, periodically sends the driver's GPS position to the fleet
/// OsmAnd-compatible endpoint. This round is foreground only; background
/// tracking will be added in a future round with a foreground service.
class PhoneTrackerService {
  final ApiClient _apiClient;
  final String _userId;
  Timer? _timer;

  PhoneTrackerService(this._apiClient, this._userId);

  bool get isTracking => _timer != null;

  /// The device id used for the OsmAnd endpoint.
  String get deviceId => 'PHONE-$_userId';

  /// Start periodic position reporting.
  Future<bool> start() async {
    if (_timer != null) return true;

    // Check and request location permission
    final permission = await _ensurePermission();
    if (!permission) return false;

    _timer = Timer.periodic(const Duration(seconds: 15), (_) => _sendPosition());
    // Send immediately on start
    _sendPosition();
    return true;
  }

  void stop() {
    _timer?.cancel();
    _timer = null;
  }

  /// Ensure we have location permission. Returns true if granted.
  Future<bool> _ensurePermission() async {
    final serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) return false;

    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.denied ||
        permission == LocationPermission.deniedForever) {
      return false;
    }
    return true;
  }

  Future<void> _sendPosition() async {
    try {
      final pos = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          distanceFilter: 5,
        ),
      );

      final ts = (pos.timestamp.millisecondsSinceEpoch / 1000).round();

      // The OsmAnd endpoint sits at the server root (no /api/v1 prefix), like the devices' own.
      final origin = _apiClient.dio.options.baseUrl.replaceAll(RegExp(r'/api/v\d+/?$'), '');
      await _apiClient.dio.get('$origin/fleet/osmand', queryParameters: {
        'id': deviceId,
        'lat': pos.latitude,
        'lon': pos.longitude,
        'timestamp': ts,
        'speed': (pos.speed < 0 ? 0 : pos.speed * 3.6).toStringAsFixed(1),
        'bearing': pos.heading,
        'altitude': pos.altitude,
        'accuracy': pos.accuracy,
      });
    } catch (_) {
      // Silently fail -- will retry on next tick.
    }
  }

  /// Copy the device id to the clipboard for the user to paste into
  /// the GPS device claim dialog.
  Future<void> copyDeviceId() async {
    await Clipboard.setData(ClipboardData(text: deviceId));
  }

  void dispose() {
    stop();
  }
}

/// Tracks whether the phone tracker is active.
class PhoneTrackerNotifier extends StateNotifier<bool> {
  final PhoneTrackerService _service;
  PhoneTrackerNotifier(this._service) : super(false);

  Future<void> toggle() async {
    if (state) {
      _service.stop();
      state = false;
    } else {
      final started = await _service.start();
      state = started && _service.isTracking;
    }
  }

  void stop() {
    _service.stop();
    state = false;
  }

  String get deviceId => _service.deviceId;

  Future<void> copyDeviceId() => _service.copyDeviceId();

  @override
  void dispose() {
    _service.dispose();
    super.dispose();
  }
}

final phoneTrackerProvider =
    StateNotifierProvider<PhoneTrackerNotifier, bool>((ref) {
  final apiClient = ref.watch(apiClientProvider);
  final auth = ref.watch(authProvider);
  final userId = auth.user?.id ?? 'unknown';
  final service = PhoneTrackerService(apiClient, userId);
  ref.onDispose(service.dispose);
  return PhoneTrackerNotifier(service);
});
