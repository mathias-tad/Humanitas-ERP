import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/core/scanner/scanner_settings.dart';
import 'package:humanitas_erp_mobile/features/inventory/models/batch_models.dart';
import 'package:humanitas_erp_mobile/features/inventory/models/operation_models.dart';
import 'package:humanitas_erp_mobile/features/inventory/providers/batch_providers.dart';
import 'package:humanitas_erp_mobile/features/inventory/providers/operations_providers.dart';
import 'package:humanitas_erp_mobile/features/inventory/screens/batches_screen.dart';
import 'package:humanitas_erp_mobile/features/inventory/screens/operations_screen.dart';

class _FakeScannerSettings extends ScannerSettingsNotifier {
  _FakeScannerSettings() : super() {
    state = const ScannerSettings(hardwareScannerMode: true);
  }
}

void main() {
  testWidgets('OperationDetailScreen shows Scan button and updates picked/planned via hardware scanner', (tester) async {
    const detail = OperationDetail(
      id: 'tf1',
      name: 'WH/PICK/00001',
      transferType: 'internal',
      state: 'ready',
      step: 'pick',
      lines: [
        OperationLine(
          id: 'l1',
          productName: 'Teff 50kg',
          sku: 'TF50',
          barcode: '6290001',
          fromCode: 'WH/A-01',
          toCode: 'WH/PACK',
          quantity: 5,
          doneQuantity: 2,
        ),
      ],
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          operationDetailProvider('tf1').overrideWith((_) async => detail),
          scannerSettingsProvider.overrideWith((_) => _FakeScannerSettings()),
        ],
        child: const MaterialApp(home: OperationDetailScreen(id: 'tf1')),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byTooltip('Scan barcode'), findsOneWidget);
    expect(find.text('2 / 5'), findsOneWidget);

    await tester.enterText(find.byType(TextField), '6290001');
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.pumpAndSettle();

    expect(find.text('3 / 5'), findsOneWidget);
  });

  testWidgets('BatchDetailScreen shows Scan button and updates pick list via hardware scanner', (tester) async {
    const batch = BatchDetail(
      row: BatchRow(id: 'b1', name: 'BATCH/00001', state: 'in_progress', transferType: 'internal', step: 'pick'),
      pickList: [
        BatchPickRow(locationCode: 'WH/A-01', productName: 'Teff 50kg', sku: 'TF50', quantity: 3, transfers: ['WH/PICK/00001']),
      ],
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          batchDetailProvider('b1').overrideWith((_) async => batch),
          scannerSettingsProvider.overrideWith((_) => _FakeScannerSettings()),
        ],
        child: const MaterialApp(home: BatchDetailScreen(id: 'b1')),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byTooltip('Scan barcode'), findsOneWidget);
    expect(find.text('0 / 3'), findsOneWidget);

    await tester.enterText(find.byType(TextField), 'TF50');
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.pumpAndSettle();

    expect(find.text('1 / 3'), findsOneWidget);
  });
}
