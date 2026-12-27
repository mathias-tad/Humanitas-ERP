import 'dart:io' show Platform;

import 'package:flutter/services.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';

/// Sharing the phone's screen in a video call (featureslist §31); a fake in tests.
abstract class ScreenCapture {
  /// The screen as a video stream, or null when the person said no.
  Future<MediaStream?> start();

  /// Ends the capture (and Android's "sharing your screen" notification).
  Future<void> stop();
}

/// Android asks for permission, then keeps a foreground service running while the screen is shared
/// (Android 10+ requires one); iPhones share the app's own screen.
class DeviceScreenCapture implements ScreenCapture {
  static const _channel = MethodChannel('humanitas/screen_capture');
  const DeviceScreenCapture();

  @override
  Future<MediaStream?> start() async {
    if (Platform.isAndroid) {
      final allowed = await Helper.requestCapturePermission();
      if (!allowed) return null;
      await _channel.invokeMethod<void>('start');
      // The service must be in the foreground before the capture starts.
      await Future<void>.delayed(const Duration(milliseconds: 400));
    }
    try {
      return await navigator.mediaDevices.getDisplayMedia({'video': true, 'audio': false});
    } catch (_) {
      await stop();
      return null;
    }
  }

  @override
  Future<void> stop() async {
    if (!Platform.isAndroid) return;
    try {
      await _channel.invokeMethod<void>('stop');
    } catch (_) {}
  }
}
