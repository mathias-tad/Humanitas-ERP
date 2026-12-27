import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/core/theme/app_theme.dart';
import 'package:humanitas_erp_mobile/features/invoicing/models/invoicing_models.dart';
import 'package:humanitas_erp_mobile/features/invoicing/providers/invoicing_providers.dart';
import 'package:humanitas_erp_mobile/features/invoicing/repositories/invoicing_repository.dart';
import 'package:humanitas_erp_mobile/features/invoicing/screens/credit_debit_note_screens.dart';

class _FakeRepo implements InvoicingRepository {
  final calls = <Map<String, dynamic>>[];

  @override
  Future<InvoiceDetail> creditNote(String id, {required String reason, List<CreditLineRequest>? lines}) async {
    calls.add({'id': id, 'reason': reason, 'lines': lines?.map((l) => l.toJson()).toList()});
    return const InvoiceDetail(row: InvoiceRow(id: 'cn1', documentType: 'CRE'));
  }

  @override
  Future<InvoiceDetail> saveDraftLines(String id, List<Map<String, dynamic>> lines) async {
    calls.add({'id': id, 'lines': lines});
    return const InvoiceDetail(row: InvoiceRow(id: 'd1', documentType: 'DEB'));
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

const _invoice = InvoiceDetail(
  row: InvoiceRow(id: 'i1', name: 'INV/2026/00002', state: 'posted', amountTotal: 2300),
  lines: [
    InvoiceLine(id: 'l1', productId: 'p1', name: 'Teff 50kg', quantity: 10, unitPrice: 100, preTaxValue: 1000, taxAmount: 150, total: 1150),
    InvoiceLine(id: 'l2', productId: 'p2', name: 'Cooking oil 5L', quantity: 5, unitPrice: 200, preTaxValue: 1000, taxAmount: 150, total: 1150),
  ],
);

Widget _wrap(_FakeRepo repo, Widget screen) => ProviderScope(
      overrides: [invoicingRepositoryProvider.overrideWithValue(repo)],
      child: MaterialApp(theme: AppTheme.lightTheme, home: screen),
    );

void main() {
  testWidgets('credits everything still creditable with a reason', (tester) async {
    final repo = _FakeRepo();
    await tester.pumpWidget(_wrap(repo, const CreditNoteScreen(invoice: _invoice)));
    await tester.enterText(find.widgetWithText(TextField, 'Reason'), 'Goods returned');
    await tester.ensureVisible(find.text('Create the draft credit note'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Create the draft credit note'));
    await tester.pumpAndSettle();
    expect(repo.calls.single, {'id': 'i1', 'reason': 'Goods returned', 'lines': null});
  });

  testWidgets('credits a new price on one line and skips the other', (tester) async {
    final repo = _FakeRepo();
    await tester.pumpWidget(_wrap(repo, const CreditNoteScreen(invoice: _invoice)));
    await tester.enterText(find.widgetWithText(TextField, 'Reason'), 'Price agreed lower');
    await tester.tap(find.text('By line'));
    await tester.pumpAndSettle();
    // Teff: new price 90 → 100 before VAT; oil: 0 units → skipped.
    await tester.ensureVisible(find.text('New price').first);
    await tester.tap(find.text('New price').first);
    await tester.pumpAndSettle();
    final price = find.widgetWithText(TextField, 'The price should have been');
    await tester.ensureVisible(price);
    await tester.enterText(price, '90');
    final units = find.widgetWithText(TextField, 'Units to credit (0 to skip)');
    await tester.ensureVisible(units);
    await tester.enterText(units, '0');
    await tester.pumpAndSettle();
    expect(find.textContaining('115.00'), findsWidgets);
    final create = find.text('Create the draft credit note');
    await tester.ensureVisible(create);
    await tester.pumpAndSettle();
    await tester.tap(create);
    await tester.pumpAndSettle();
    expect(repo.calls.single['lines'], [
      {'line_id': 'l1', 'amount': 100.0},
    ]);
  });

  testWidgets('a draft debit note keeps only the lines that charge something', (tester) async {
    final repo = _FakeRepo();
    const draft = InvoiceDetail(
      row: InvoiceRow(id: 'd1', documentType: 'DEB'),
      lines: [
        InvoiceLine(id: 'a', productId: 'p1', name: 'Teff 50kg', quantity: 10, unitPrice: 0),
        InvoiceLine(id: 'b', productId: 'p2', name: 'Cooking oil 5L', quantity: 5, unitPrice: 0),
      ],
    );
    await tester.pumpWidget(_wrap(repo, const DraftLinesScreen(invoice: draft)));
    expect(find.textContaining('MoR refuses a debit note with zero lines'), findsOneWidget);
    await tester.enterText(find.widgetWithText(TextField, 'Unit price').first, '5');
    await tester.ensureVisible(find.byTooltip('Remove this line').last);
    await tester.tap(find.byTooltip('Remove this line').last);
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Save the lines'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Save the lines'));
    await tester.pumpAndSettle();
    final lines = repo.calls.single['lines'] as List;
    expect(lines.length, 1);
    expect(lines.single, containsPair('unit_price', 5.0));
  });
}
