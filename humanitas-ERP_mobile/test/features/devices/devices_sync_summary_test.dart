import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/devices/models/device_model.dart';
import 'package:humanitas_erp_mobile/features/devices/providers/devices_provider.dart';
import 'package:humanitas_erp_mobile/features/devices/screens/devices_screen.dart';

void main() {
  testWidgets('each device card shows how many employees are on the device', (tester) async {
    final device = DeviceModel(id: 'd1', serialNumber: 'SN001', alias: 'Main Gate', isAuthorized: true, isOnline: true);
    await tester.pumpWidget(ProviderScope(
      overrides: [
        devicesProvider.overrideWith((ref) async => [device]),
        serverInfoProvider.overrideWith((ref) async => const {}),
        syncSummaryProvider.overrideWith((ref) async => {
              'd1': {
                'summary': {'total': 3, 'done': 2, 'failed': 1, 'waiting': 0, 'sent': 0, 'notQueued': 0},
              },
            }),
      ],
      child: const MaterialApp(home: DevicesScreen()),
    ));
    await tester.pumpAndSettle();
    expect(find.textContaining('2 on device · 1 failed'), findsOneWidget);
  });
}
