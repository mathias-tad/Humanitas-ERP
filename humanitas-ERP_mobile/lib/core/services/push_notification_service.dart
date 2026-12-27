import 'dart:convert';
import 'dart:io' show Platform;

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:humanitas_erp_mobile/core/api/api_client.dart';
import 'package:humanitas_erp_mobile/core/providers/providers.dart';
import 'package:humanitas_erp_mobile/core/services/call_push.dart';

/// Push from Firebase Cloud Messaging: registers this phone for the signed-in user and rings for
/// calls in chat while the app is closed (see call_push.dart). Firebase is optional: without its
/// config files on the phone, push is simply off and everything else works.

class PushNotificationAction {
  final String action;
  final String title;
  final String? icon;

  const PushNotificationAction({
    required this.action,
    required this.title,
    this.icon,
  });

  factory PushNotificationAction.fromJson(Map<String, dynamic> json) {
    return PushNotificationAction(
      action: json['action']?.toString() ?? '',
      title: json['title']?.toString() ?? '',
      icon: json['icon']?.toString(),
    );
  }
}

class PushNotificationPayload {
  final String title;
  final String body;
  final String? deepLink;
  final String? category;
  final String? referenceId;
  final List<PushNotificationAction> actions;

  const PushNotificationPayload({
    required this.title,
    required this.body,
    this.deepLink,
    this.category,
    this.referenceId,
    this.actions = const [],
  });

  factory PushNotificationPayload.fromRemoteMessage(RemoteMessage message) {
    final data = message.data;
    List<PushNotificationAction> parsedActions = [];
    if (data['actions'] != null) {
      try {
        final decoded = jsonDecode(data['actions'].toString());
        if (decoded is List) {
          parsedActions = decoded
              .map((a) => PushNotificationAction.fromJson(Map<String, dynamic>.from(a)))
              .toList();
        }
      } catch (_) {}
    }

    return PushNotificationPayload(
      title: message.notification?.title ?? data['title']?.toString() ?? '',
      body: message.notification?.body ?? data['body']?.toString() ?? '',
      deepLink: data['deep_link']?.toString(),
      category: data['category']?.toString(),
      referenceId: data['reference_id']?.toString(),
      actions: parsedActions,
    );
  }
}

class PushNotificationService {
  final ApiClient _apiClient;
  void Function(PushNotificationPayload)? onNotificationReceived;
  void Function(PushNotificationPayload, PushNotificationAction)? onActionTapped;

  PushNotificationService(this._apiClient);

  bool _started = false;

  /// Once after sign-in. Safe to call again.
  Future<void> initialize() async {
    if (_started) return;
    _started = true;
    if (!await ensureFirebase()) return;
    final messaging = FirebaseMessaging.instance;
    try {
      await messaging.requestPermission(alert: true, badge: true, sound: true, provisional: false);
      final platform = Platform.isIOS ? 'ios' : 'android';
      final token = await messaging.getToken();
      if (token != null) await _registerToken(token, platform);
      messaging.onTokenRefresh.listen((newToken) => _registerToken(newToken, platform));
    } catch (_) {
      // No Google services on this phone: push stays off.
      return;
    }

    // While the app is open the chat socket rings calls; push only stops a ring shown from push.
    FirebaseMessaging.onMessage.listen((RemoteMessage message) {
      if (CallPushData.parse(message.data) != null) {
        handleCallPush(message.data, foreground: true);
        return;
      }
      onNotificationReceived?.call(PushNotificationPayload.fromRemoteMessage(message));
    });
  }

  Future<void> _registerToken(String token, String platform) async {
    try {
      await _apiClient.dio.post('/notifications/push/register', data: {
        'token': token,
        'platform': platform,
      });
    } catch (_) {}
  }

  Future<bool> executeQuickAction(String action, String? referenceId) async {
    try {
      switch (action) {
        case 'approve_leave':
          if (referenceId != null) {
            await _apiClient.dio.put('/hrms/leave/$referenceId/status', data: {'status': 'approved'});
            return true;
          }
          break;
        case 'reject_leave':
          if (referenceId != null) {
            await _apiClient.dio.put('/hrms/leave/$referenceId/status', data: {'status': 'rejected'});
            return true;
          }
          break;
        case 'approve_expense':
          if (referenceId != null) {
            await _apiClient.dio.put('/hrms/expenses/$referenceId/status', data: {'status': 'approved'});
            return true;
          }
          break;
        case 'reject_expense':
          if (referenceId != null) {
            await _apiClient.dio.put('/hrms/expenses/$referenceId/status', data: {'status': 'rejected'});
            return true;
          }
          break;
        case 'approve_request':
          if (referenceId != null) {
            await _apiClient.dio.post('/approvals/requests/$referenceId/decide', data: {'action': 'approved'});
            return true;
          }
          break;
        case 'reject_request':
          if (referenceId != null) {
            await _apiClient.dio.post('/approvals/requests/$referenceId/decide', data: {'action': 'rejected'});
            return true;
          }
          break;
        case 'dismiss_missed_clock_in_alarm':
          if (referenceId != null) {
            await _apiClient.dio.post('/attendance/dismiss-alarm', data: {'shift_id': referenceId});
            return true;
          }
          break;
      }
    } catch (_) {
      return false;
    }
    return false;
  }

  // Ringing alarm support for missed clock-in during grace period
  bool _isAlarmRinging = false;
  bool get isAlarmRinging => _isAlarmRinging;
  void Function(bool isRinging)? onAlarmStateChanged;

  void triggerMissedClockInAlarm(String shiftId) {
    _isAlarmRinging = true;
    onAlarmStateChanged?.call(true);
  }

  Future<void> dismissAlarm(String shiftId) async {
    _isAlarmRinging = false;
    onAlarmStateChanged?.call(false);
    await executeQuickAction('dismiss_missed_clock_in_alarm', shiftId);
  }
}

final pushNotificationServiceProvider = Provider<PushNotificationService>((ref) {
  return PushNotificationService(ref.watch(apiClientProvider));
});
