import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pdf/widgets.dart' as pw;

import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/inventory/models/operation_models.dart';
import 'package:humanitas_erp_mobile/features/inventory/providers/operations_providers.dart';
import 'package:humanitas_erp_mobile/features/inventory/screens/delivery_proof_screen.dart';
import 'package:humanitas_erp_mobile/features/inventory/screens/operations_screen.dart';
import 'package:humanitas_erp_mobile/features/inventory/services/transfer_pdf_builder.dart';

/// Delivery dispatch (featureslist §4): weights on the printouts and proof of delivery.
class _FakeAuthRepository implements AuthRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _TestAuthNotifier extends AuthNotifier {
  _TestAuthNotifier(AuthState initial) : super(_FakeAuthRepository()) {
    state = initial;
  }

  @override
  Future<void> checkAuthStatus() async {}
}

Widget _detailApp(OperationDetail detail, {List<String> permissions = const ['view_transfers', 'validate_transfers']}) => ProviderScope(
      overrides: [
        authProvider.overrideWith((_) => _TestAuthNotifier(AuthState(
              status: AuthStatus.authenticated,
              enabledFeatures: const ['inventory'],
              permissions: permissions,
            ))),
        operationDetailProvider.overrideWith((ref, id) async => detail),
      ],
      child: MaterialApp(home: OperationDetailScreen(id: detail.id)),
    );

void main() {
  test('reads weights, packages and the shipment totals from the print data', () {
    final data = TransferPrintData.fromJson({
      'id': 'tf1',
      'name': 'WH/OUT/00001',
      'transfer_type': 'delivery',
      'state': 'ready',
      'moves': [
        {'id': 'm1', 'product_name': 'Teff', 'quantity': '26', 'weight_kg': 26, 'pack_breakdown': '2 × Case of 12 + 2 units'},
      ],
      'totals': {'quantity': 26, 'weight_kg': 26.5, 'weight_known_kg': 26.5, 'volume_m3': 0.012, 'packages': 2},
    });
    expect(data.detail.lines.single.weightKg, 26);
    expect(data.detail.lines.single.packBreakdown, '2 × Case of 12 + 2 units');
    expect(data.weightLabel, '26.5 kg');
    expect(data.packages, 2);
    const partial = TransferPrintData(
      detail: OperationDetail(id: 'x', name: 'x', transferType: 'delivery', state: 'ready'),
      weightKnownKg: 8,
    );
    expect(partial.weightLabel, 'at least 8 kg (some products have no weight)');
    const none = TransferPrintData(detail: OperationDetail(id: 'x', name: 'x', transferType: 'delivery', state: 'ready'));
    expect(none.weightLabel, isNull);
  });

  test('prints the weight columns and totals without failing', () async {
    final data = TransferPrintData.fromJson({
      'id': 'tf1',
      'name': 'WH/OUT/00001',
      'transfer_type': 'delivery',
      'state': 'ready',
      'moves': [
        {'id': 'm1', 'product_name': 'Teff', 'quantity': '26', 'weight_kg': 26, 'pack_breakdown': '2 × Case', 'result_package_id': 'k1', 'result_package_name': 'PACK1'},
      ],
      'totals': {'quantity': 26, 'weight_kg': 26, 'weight_known_kg': 26, 'volume_m3': null, 'packages': 1},
    });
    for (final doc in TransferPrintDoc.values) {
      final bytes = await buildTransferPdfBytes(data, doc: doc, regularFont: pw.Font.helvetica(), boldFont: pw.Font.helveticaBold());
      expect(bytes.length, greaterThan(500));
    }
  });

  test('takes proof on deliveries that left, and reads the proof', () {
    OperationDetail d(String state, {String type = 'delivery', String? step}) =>
        OperationDetail(id: 't', name: 'n', transferType: type, state: state, step: step);
    expect(d('done').takesProof, isTrue);
    expect(d('ready', step: 'ship').takesProof, isTrue);
    expect(d('done', step: 'pick').takesProof, isFalse);
    expect(d('done', type: 'receipt').takesProof, isFalse);
    expect(d('cancelled').takesProof, isFalse);
    expect(d('draft').takesProof, isFalse);
    final proof = OperationDetail.fromJson({
      'id': 't',
      'name': 'WH/OUT/00001',
      'transfer_type': 'delivery',
      'state': 'done',
      'proof': {'recipient_name': 'Almaz', 'photo_paths': ['/a.jpg', '/b.jpg'], 'captured_at': '2026-12-10T08:00:00Z', 'captured_by_name': 'Driver'},
    }).proof!;
    expect(proof.summary, 'Received by Almaz · 2 photos');
    expect(proof.capturedByName, 'Driver');
  });

  test('a signature needs some ink and turns into a PNG', () async {
    final s = SignatureStrokes();
    expect(s.isEmpty, isTrue);
    s.start(const Offset(1, 1));
    s.extend(const Offset(2, 2));
    expect(s.looksSigned, isFalse);
    for (var i = 0; i < 10; i++) {
      s.extend(Offset(3.0 + i, 3.0 + i));
    }
    expect(s.looksSigned, isTrue);
    final png = await signaturePng(s, const Size(60, 30));
    expect(png.sublist(0, 4), [0x89, 0x50, 0x4e, 0x47]);
    s.clear();
    expect(s.isEmpty, isTrue);
  });

  testWidgets('a delivered transfer offers proof of delivery to people who can mark it done', (tester) async {
    const done = OperationDetail(id: 'tf1', name: 'WH/OUT/00001', transferType: 'delivery', state: 'done');
    await tester.pumpWidget(_detailApp(done));
    await tester.pumpAndSettle();
    expect(find.text('No proof of delivery yet'), findsOneWidget);
    await tester.tap(find.text('Proof of delivery'));
    await tester.pumpAndSettle();
    expect(find.byType(DeliveryProofScreen), findsOneWidget);
    await tester.tap(find.text('Save proof of delivery'));
    await tester.pump();
    expect(find.text('Write the name of the person who received the goods'), findsOneWidget);
  });

  testWidgets('people who cannot mark deliveries done see no proof button', (tester) async {
    const done = OperationDetail(id: 'tf1', name: 'WH/OUT/00001', transferType: 'delivery', state: 'done');
    await tester.pumpWidget(_detailApp(done, permissions: const ['view_transfers']));
    await tester.pumpAndSettle();
    expect(find.text('Proof of delivery'), findsNothing);
  });
}
