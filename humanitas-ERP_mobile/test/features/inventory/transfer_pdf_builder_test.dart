import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pdf/widgets.dart' as pw;

import 'package:humanitas_erp_mobile/core/printing/print_seller.dart';
import 'package:humanitas_erp_mobile/features/inventory/models/operation_models.dart';
import 'package:humanitas_erp_mobile/features/inventory/providers/operations_providers.dart';
import 'package:humanitas_erp_mobile/features/inventory/screens/operations_screen.dart';
import 'package:humanitas_erp_mobile/features/inventory/services/transfer_pdf_builder.dart';

void main() {
  group('transferPdfTitle', () {
    test('returns bilingual titles and CANCELLED/DRAFT banners', () {
      final delivery = transferPdfTitle(TransferPrintDoc.delivery, 'done');
      expect(delivery.amharic, 'የዕቃ ማስረከቢያ');
      expect(delivery.english, 'Delivery Slip');
      expect(delivery.banner, isNull);

      expect(transferPdfTitle(TransferPrintDoc.picking, 'draft').banner, 'DRAFT');
      final cancelled = transferPdfTitle(TransferPrintDoc.packing, 'cancelled');
      expect(cancelled.english, 'Packing Slip');
      expect(cancelled.banner, 'CANCELLED');
    });
  });

  group('transfer print helpers', () {
    test('sorts moves by source location and groups by package', () {
      final moves = [
        const OperationLine(
          id: 'm1',
          productName: 'Sugar',
          sku: 'S2',
          fromCode: 'WH/B-02',
          quantity: 10,
          doneQuantity: 6,
          packageId: 'pk1',
          packageName: 'PACK00001',
          packageWeight: 12.5,
        ),
        const OperationLine(
          id: 'm2',
          productName: 'Teff',
          sku: 'T1',
          fromCode: 'WH/A-01',
          quantity: 5,
          doneQuantity: 5,
        ),
      ];

      expect(sortMovesByLocation(moves).map((m) => m.fromCode).toList(), ['WH/A-01', 'WH/B-02']);

      final groups = groupMovesByPackage(moves);
      expect(groups.length, 1);
      expect(groups.first.name, 'PACK00001');
      expect(groups.first.weight, 12.5);

      const detail = OperationDetail(
        id: 'tf1',
        name: 'WH/OUT/00001',
        transferType: 'delivery',
        state: 'done',
      );
      expect(
        transferPrintOptions(
          OperationDetail(
            id: detail.id,
            name: detail.name,
            transferType: detail.transferType,
            state: detail.state,
            lines: moves,
          ),
        ),
        [TransferPrintDoc.delivery, TransferPrintDoc.picking, TransferPrintDoc.packing],
      );
    });

    test('prints the backorder notice only when a backorder transfer exists', () {
      const shortLine = OperationLine(id: 'm1', productName: 'Teff', quantity: 10, doneQuantity: 0);
      const open = OperationDetail(id: 'tf2', name: 'WH/OUT/00002', transferType: 'delivery', state: 'ready', lines: [shortLine]);
      expect(transferHasBackorder(const TransferPrintData(detail: open)), isFalse);
      expect(transferHasBackorder(const TransferPrintData(detail: open, hasBackorder: true)), isTrue);
    });
  });

  group('buildTransferPdfBytes', () {
    test('builds non-empty A4 PDF bytes for delivery, picking and packing', () async {
      final data = TransferPrintData(
        detail: const OperationDetail(
          id: 'tf1',
          name: 'WH/OUT/00001',
          transferType: 'delivery',
          state: 'done',
          lines: [
            OperationLine(
              id: 'm1',
              productName: 'Teff 50kg',
              sku: 'P001',
              barcode: '12345678',
              uomName: 'kg',
              fromCode: 'WH/A-01',
              quantity: 10,
              doneQuantity: 6,
              packageId: 'pk1',
              packageName: 'PACK00001',
              packageWeight: 25,
            ),
          ],
        ),
        origin: 'S00001',
        partnerName: 'Abebe Trading',
        fromWarehouseName: 'Main WH',
        scheduledDate: DateTime(2026, 12, 8),
        doneDate: DateTime(2026, 12, 8),
        seller: const PrintSeller(legalName: 'Seller PLC', tin: '0099887766', city: 'Addis Ababa'),
        hasBackorder: true,
      );

      for (final doc in TransferPrintDoc.values) {
        final bytes = await buildTransferPdfBytes(
          data,
          doc: doc,
          regularFont: pw.Font.helvetica(),
          boldFont: pw.Font.helveticaBold(),
          printedAt: DateTime(2026, 12, 8, 12, 0),
        );
        expect(bytes, isNotEmpty);
        expect(String.fromCharCodes(bytes.take(4)), '%PDF');
      }
    });
  });

  group('OperationDetailScreen print action', () {
    testWidgets('shows Print / Share PDF menu button with tooltip when loaded', (tester) async {
      const detail = OperationDetail(
        id: 'tf1',
        name: 'WH/OUT/00001',
        transferType: 'delivery',
        state: 'ready',
      );
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            operationDetailProvider('tf1').overrideWith((_) async => detail),
          ],
          child: const MaterialApp(home: OperationDetailScreen(id: 'tf1')),
        ),
      );
      await tester.pumpAndSettle();

      final buttonFinder = find.byTooltip('Print / Share PDF');
      expect(buttonFinder, findsOneWidget);
    });
  });
}
