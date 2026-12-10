import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/core/scanner/scanner_settings.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/inventory/models/operation_models.dart';
import 'package:humanitas_erp_mobile/features/inventory/models/transit_models.dart';
import 'package:humanitas_erp_mobile/features/inventory/providers/operations_providers.dart';
import 'package:humanitas_erp_mobile/features/inventory/providers/transit_providers.dart';
import 'package:humanitas_erp_mobile/features/inventory/repositories/inventory_repository.dart';
import 'package:humanitas_erp_mobile/features/inventory/repositories/operations_repository.dart';
import 'package:humanitas_erp_mobile/features/inventory/screens/in_transit_screen.dart';
import 'package:humanitas_erp_mobile/features/inventory/screens/operations_screen.dart';
import 'package:humanitas_erp_mobile/features/inventory/services/transfer_scan_lookup.dart';

class _FakeAuthRepository implements AuthRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _TestAuthNotifier extends AuthNotifier {
  _TestAuthNotifier() : super(_FakeAuthRepository()) {
    state = AuthState(
      status: AuthStatus.authenticated,
      enabledFeatures: const ['inventory'],
      permissions: const ['view_transfers', 'edit_transfers'],
    );
  }

  @override
  Future<void> checkAuthStatus() async {}
}

class _FakeScannerSettings extends ScannerSettingsNotifier {
  _FakeScannerSettings() : super() {
    state = const ScannerSettings(hardwareScannerMode: true);
  }
}

class _FakeOperationsRepository implements OperationsRepository {
  String? lastLookup;
  TransferLookupResult? nextResult;
  InventoryApiException? nextError;

  @override
  Future<TransferLookupResult> lookupTransfer(String code) async {
    lastLookup = code;
    if (nextError != null) throw nextError!;
    return nextResult!;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  group('parseTransferScanCode', () {
    test('parses HTR:<uuid>, bare uuid, plain reference, and blank strings', () {
      const id = '11111111-1111-1111-1111-111111111111';
      final htr = parseTransferScanCode('  HTR:$id ');
      expect(htr?.kind, TransferScanCodeKind.id);
      expect(htr?.value, id);

      final lower = parseTransferScanCode('htr:$id');
      expect(lower?.kind, TransferScanCodeKind.id);
      expect(lower?.value, id);

      final bare = parseTransferScanCode(id);
      expect(bare?.kind, TransferScanCodeKind.id);
      expect(bare?.value, id);

      final ref = parseTransferScanCode(' WH/INT/00012 ');
      expect(ref?.kind, TransferScanCodeKind.name);
      expect(ref?.value, 'WH/INT/00012');

      expect(parseTransferScanCode(''), isNull);
      expect(parseTransferScanCode('HTR:   '), isNull);
    });
  });

  group('QR scan receiving flow', () {
    testWidgets('InTransitScreen scans HTR code via hardware field and opens OperationDetailScreen', (tester) async {
      final repo = _FakeOperationsRepository()
        ..nextResult = const TransferLookupResult(
          id: 'arr-1',
          name: 'WH/INT/00012',
          state: 'ready',
          step: 'arrival',
          transferType: 'internal',
        );
      const arrivalDetail = OperationDetail(
        id: 'arr-1',
        name: 'WH/INT/00012',
        transferType: 'internal',
        state: 'ready',
        step: 'arrival',
        lines: [],
      );

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authProvider.overrideWith((_) => _TestAuthNotifier()),
            scannerSettingsProvider.overrideWith((_) => _FakeScannerSettings()),
            operationsRepositoryProvider.overrideWithValue(repo),
            transitListProvider.overrideWith((_) async => const TransitList(alertDays: 7, shipments: [], stock: [])),
            operationDetailProvider('arr-1').overrideWith((_) async => arrivalDetail),
          ],
          child: const MaterialApp(home: InTransitScreen()),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byTooltip('Scan transfer QR'), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'HTR:11111111-1111-1111-1111-111111111111');
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pumpAndSettle();

      expect(repo.lastLookup, 'HTR:11111111-1111-1111-1111-111111111111');
      expect(find.text('WH/INT/00012'), findsOneWidget);
    });

    testWidgets('InTransitScreen shows snackbar when lookup fails (e.g. already received)', (tester) async {
      final repo = _FakeOperationsRepository()
        ..nextError = InventoryApiException('Transfer WH/INT/00012 has already been received');

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authProvider.overrideWith((_) => _TestAuthNotifier()),
            scannerSettingsProvider.overrideWith((_) => _FakeScannerSettings()),
            operationsRepositoryProvider.overrideWithValue(repo),
            transitListProvider.overrideWith((_) async => const TransitList(alertDays: 7, shipments: [], stock: [])),
          ],
          child: const MaterialApp(home: InTransitScreen()),
        ),
      );
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField), 'WH/INT/00012');
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pumpAndSettle();

      expect(find.textContaining('already been received'), findsOneWidget);
    });

    testWidgets('OperationsScreen shows Scan transfer QR button and hardware scanner field', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authProvider.overrideWith((_) => _TestAuthNotifier()),
            scannerSettingsProvider.overrideWith((_) => _FakeScannerSettings()),
            operationsProvider('').overrideWith((_) async => const OperationsPage(rows: [], counts: {})),
          ],
          child: const MaterialApp(home: OperationsScreen()),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byTooltip('Scan transfer QR'), findsOneWidget);
      expect(find.byType(TextField), findsOneWidget);
    });
  });
}
