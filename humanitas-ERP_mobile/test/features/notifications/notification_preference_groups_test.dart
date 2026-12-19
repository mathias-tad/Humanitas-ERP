import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/notifications/models/notification_preference_model.dart';

void main() {
  group('Module notification preferences', () {
    test('read label, description and group from the server', () {
      final p = NotificationPreferenceModel.fromJson({
        'category': 'fleet_device_offline',
        'channel': 'push',
        'required_permission': 'view_gps_devices',
        'module': 'fleet',
        'label': 'GPS tracker offline',
        'description': 'A tracker stopped sending',
        'group': 'Fleet',
      });
      expect(p.label, 'GPS tracker offline');
      expect(p.description, 'A tracker stopped sending');
      expect(p.group, 'Fleet');
      final changed = p.copyWith(channel: 'none');
      expect(changed.group, 'Fleet');
      expect(changed.label, 'GPS tracker offline');
    });

    test('fixed HR groups win, then the server group, then the default', () {
      const fixed = {'leave_status_updates': 'Personal & Self-Service'};
      const hr = NotificationPreferenceModel(category: 'leave_status_updates', channel: 'both', group: 'Fleet');
      const fleet = NotificationPreferenceModel(category: 'fleet_critical_alarm', channel: 'both', group: 'Fleet');
      const bare = NotificationPreferenceModel(category: 'mystery', channel: 'both');
      expect(notificationPreferenceGroup(hr, fixed), 'Personal & Self-Service');
      expect(notificationPreferenceGroup(fleet, fixed), 'Fleet');
      expect(notificationPreferenceGroup(bare, fixed), 'Personal & Self-Service');
    });

    test('labels come from the server, the app or the key', () {
      const labels = {'payslip_ready': 'Payslip ready'};
      expect(notificationPreferenceLabel(const NotificationPreferenceModel(category: 'x', channel: 'both', label: 'Server'), labels), 'Server');
      expect(notificationPreferenceLabel(const NotificationPreferenceModel(category: 'payslip_ready', channel: 'both'), labels), 'Payslip ready');
      expect(notificationPreferenceLabel(const NotificationPreferenceModel(category: 'low_stock_alert', channel: 'both'), labels), 'Low Stock Alert');
    });
  });
}
