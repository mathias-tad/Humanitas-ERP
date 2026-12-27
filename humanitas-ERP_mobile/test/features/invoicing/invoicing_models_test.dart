import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/invoicing/models/invoicing_models.dart';

void main() {
  test('reads an invoice list page with counts, nulls and overdue rows', () {
    final p = InvoicePage.fromJson({
      'data': [
        {'id': 'i1', 'name': 'INV/2026/00001', 'document_type': 'INV', 'state': 'posted', 'payment_state': 'partial', 'customer_name': 'Abebe Trading',
          'invoice_date': '2026-11-01', 'due_date': '2026-11-20', 'currency': 'ETB', 'amount_total': '1150.00', 'amount_residual': '650.00',
          'eims_status': 'registered', 'irn': 'abc123', 'days_overdue': 9},
        {'id': 'i2', 'name': null, 'state': 'draft', 'customer_name': 'Sara', 'amount_total': '0', 'currency': null, 'days_overdue': null},
      ],
      'meta': {'page': 1, 'limit': 40, 'total': 3},
      'counts': {'drafts': 1, 'to_pay': 2, 'overdue': 1, 'receivable': '650.00', 'overdue_amount': '650.00'},
    });
    expect(p.items, hasLength(2));
    expect(p.hasMore, isTrue);
    expect(p.counts.toPay, 2);
    expect(p.counts.receivable, 650);
    final posted = p.items.first;
    expect(posted.isOverdue, isTrue);
    expect(posted.hasIrn, isTrue);
    expect(posted.paymentStateLabel, isNot('partial'));
    expect(posted.amountResidual, 650);
    final draft = p.items.last;
    expect(draft.displayName, 'Draft');
    expect(draft.currency, 'ETB');
    expect(draft.isOverdue, isFalse);
    expect(draft.hasIrn, isFalse);
  });

  test('reads an invoice with lines, payments and credit notes, and offers only allowed steps', () {
    final d = InvoiceDetail.fromJson({
      'id': 'i1', 'name': 'INV/2026/00001', 'document_type': 'INV', 'state': 'posted', 'payment_state': 'partial', 'customer_name': 'Abebe Trading',
      'currency': 'ETB', 'amount_total': '1150', 'amount_residual': '650', 'amount_due': '1150', 'amount_paid': '500',
      'amount_vat_withheld': '0', 'payment_term': 'CREDIT', 'state_label': 'Posted', 'payment_state_label': 'Partially paid',
      'lines': [
        {'id': 'l1', 'product_name': 'Teff', 'name': 'Teff 50kg', 'quantity': '10', 'unit_price': '100', 'tax_code': 'VAT15', 'total': '1150'},
        {'id': 'l2', 'display_type': 'note', 'name': 'Thank you'},
      ],
      'payments': [{'id': 'p1', 'name': 'PAY/2026/00001', 'state': 'posted', 'amount': '500', 'payment_mode': 'CASH', 'coverage': 'PARTIAL', 'rrn': null}],
      'credit_notes': [{'id': 'c1', 'name': null, 'state': 'draft', 'amount_total': '230', 'reason': 'Damaged'}],
      'eims_error_message': null,
    });
    expect(d.lines.where((l) => l.isProduct), hasLength(1));
    expect(d.payments.single.amount, 500);
    expect(d.creditNotes.single.displayName, 'Draft credit note');
    expect(d.canPost, isFalse);
    expect(d.canRegisterPayment, isTrue);
    expect(d.paymentStateLabel, 'Partially paid');
    expect(d.eimsErrorMessage, isNull);

    final paid = InvoiceDetail.fromJson({'id': 'i2', 'state': 'posted', 'amount_residual': '0', 'payment_state': 'paid'});
    expect(paid.canRegisterPayment, isFalse);
    final draft = InvoiceDetail.fromJson({'id': 'i3', 'state': 'draft'});
    expect(draft.canPost, isTrue);
    expect(draft.canRegisterPayment, isFalse);
  });

  test('reads what a sales order has invoiced and can still invoice', () {
    final s = SalesOrderInvoices.fromJson({
      'invoice_status': 'to_invoice', 'invoice_status_label': 'To invoice', 'amount_invoiced': 690, 'amount_paid': 0, 'amount_due': 690,
      'invoices': [{'id': 'i1', 'name': null, 'state': 'draft', 'payment_state': 'not_paid', 'amount_total': '690', 'amount_residual': '690'}],
      'lines': [{'line_id': 'sl1', 'name': 'Teff', 'quantity': 10, 'qty_delivered': 6, 'qty_invoiced': 6, 'to_invoice': 4}],
    });
    expect(s.invoiceStatus, 'to_invoice');
    expect(s.invoices.single.displayName, 'Draft');
    expect(s.lines.single.toInvoice, 4);
    expect(SalesOrderInvoices.fromJson({}).invoices, isEmpty);
  });

  test('knows what each sales type needs from the customer, so the seller fills it in on the page', () {
    const regions = [MorCode('13', 'Addis Ababa'), MorCode('2', 'Oromia')];
    for (final t in ['B2C', 'G2C', 'G2G']) {
      expect(buyerMissing(t, regions: regions), isEmpty, reason: t);
    }
    expect(buyerMissing('B2B', regions: regions), ['tin', 'region', 'city']);
    expect(buyerMissing('B2G', tin: '0012-345-678', region: 'oromia', city: 'Adama', regions: regions), isEmpty);
    expect(buyerMissing('G2B', tin: '0012345678', region: 'Somali', city: 'Jijiga', regions: regions), ['region']);
    expect(buyerMissing('EXP', tin: '123', city: ''), ['tin', 'city']);
    // Until the MoR list loads any region is accepted; the server checks again when posting.
    expect(buyerMissing('B2B', tin: '0012345678', region: 'Somali', city: 'Jijiga'), isEmpty);
    expect(morRegionCode('13', regions), '13');
    expect(buyerNeedsText('B2B', ['tin', 'region', 'city']), "B2B needs the customer's 10-digit TIN, region and city.");
    expect(buyerRequirements.keys.toSet(), transactionTypes.keys.toSet());
    expect(InvoiceDetail.fromJson({'id': 'i1', 'customer_id': 'k1'}).customerId, 'k1');
  });

  test("MoR's signedQR image is used as it is, never encoded into a new QR", () {
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const irn = '4119bdb8bf049e38cdfb509e14d1a7458d87c5efea9976e56ac16d64346a3921';
    final withImage = InvoiceDetail.fromJson({'id': 'i1', 'irn': irn, 'eims_signed_qr': png});
    expect(withImage.morQrImage, isNotNull);
    expect(withImage.morQrImage!.sublist(1, 4), [0x50, 0x4E, 0x47]); // "PNG"
    expect(withImage.qrContent, irn); // a QR code, if one is drawn, carries the IRN
    expect(InvoiceDetail.fromJson({'id': 'i1', 'irn': irn, 'eims_signed_qr': 'data:image/png;base64,$png'}).morQrImage, isNotNull);

    final noImage = InvoiceDetail.fromJson({'id': 'i1', 'irn': irn});
    expect(noImage.morQrImage, isNull);
    expect(noImage.qrContent, irn);

    final tooLong = InvoiceDetail.fromJson({'id': 'i1', 'irn': irn, 'eims_signed_qr': 'x' * 4000});
    expect(tooLong.morQrImage, isNull);
    expect(tooLong.qrContent, irn);
    expect(InvoiceDetail.fromJson({'id': 'i1', 'irn': irn, 'eims_signed_qr': 'SHORT'}).qrContent, 'SHORT');

    expect(morQrImageBytes('iVBORw0KGgo"><b>'), isNull);
    expect(morQrImageBytes('data:text/html;base64,PGI+'), isNull);
    expect(morQrImageBytes(null), isNull);
  });

  test('an invoice posted before e-invoicing was on can be sent to MoR once it is on', () {
    Map<String, dynamic> j(String status, {bool? active}) => {
          'id': 'i1', 'name': 'INV/2026/00001', 'state': 'posted', 'eims_status': status,
          if (active != null) 'einvoicing_active': active,
        };
    expect(InvoiceDetail.fromJson(j('not_required')).canSendEinvoice, isFalse);
    expect(InvoiceDetail.fromJson(j('not_required', active: false)).canSendEinvoice, isFalse);
    expect(InvoiceDetail.fromJson(j('not_required', active: true)).canSendEinvoice, isTrue);
    expect(InvoiceDetail.fromJson({...j('not_required', active: true), 'irn': 'abc'}).canSendEinvoice, isFalse);
    expect(InvoiceDetail.fromJson(j('ready')).canSendEinvoice, isTrue);
    expect(InvoiceDetail.fromJson({...j('not_required', active: true), 'state': 'draft'}).canSendEinvoice, isFalse);
  });

  test('an invoice lists its credit and debit notes, each with its own name', () {
    final d = InvoiceDetail.fromJson({
      'id': 'i1', 'name': 'INV/2026/00002', 'state': 'posted',
      'credit_notes': [
        {'id': 'c1', 'name': null, 'document_type': 'CRE', 'state': 'draft', 'amount_total': '115'},
        {'id': 'd1', 'name': null, 'document_type': 'DEB', 'state': 'draft', 'amount_total': '23'},
        {'id': 'd2', 'name': 'DINV/2026/00001', 'document_type': 'DEB', 'state': 'posted', 'amount_total': '23'},
      ],
    });
    expect(d.creditNotes.map((n) => n.displayName).toList(), ['Draft credit note', 'Draft debit note', 'DINV/2026/00001']);
    expect(d.creditNotes.where((n) => n.isDebit).length, 2);
    expect(documentTypeLabels['DEB'], 'Debit note');
  });

  test('reads the customer payments list: receipts, what was received and when a receipt can go to MoR or be cancelled', () {
    final page = CustomerPaymentPage.fromJson({
      'data': [
        {'id': 'p1', 'name': 'PAY/2026/00008', 'state': 'posted', 'payment_date': '2026-12-27', 'amount': '1300.00', 'currency': 'ETB',
          'payment_mode': 'Telebirr', 'transaction_number': 'TB-77812', 'coverage': 'FULL', 'eims_status': 'ready', 'rrn': null,
          'invoice_id': 'i2', 'invoice_name': 'INV/2026/00002', 'customer_name': 'Abebe Trading', 'invoice_irn': 'irn1'},
        {'id': 'p2', 'name': 'PAY/2026/00007', 'state': 'posted', 'payment_date': '2026-12-26', 'amount': '1000', 'payment_mode': 'CHEQUE',
          'cheque_number': 'CH-1', 'bank_name': 'CBE', 'eims_status': 'registered', 'rrn': 'RRN1', 'invoice_id': 'i2', 'customer_name': 'Abebe Trading', 'invoice_irn': 'irn1'},
        {'id': 'p3', 'name': 'PAY/2026/00006', 'state': 'posted', 'amount': '50', 'payment_mode': 'Store Credit', 'eims_status': 'ready', 'invoice_irn': 'irn1'},
        {'id': 'p4', 'name': 'PAY/2026/00005', 'state': 'cancelled', 'amount': '500', 'cancel_reason': 'Bounced', 'eims_status': 'not_required'},
      ],
      'meta': {'page': 1, 'limit': 40, 'total': 4},
      'received': '2350.00',
      'counts': {'posted': 3, 'cancelled': 1, 'mor_not_sent': 1, 'received_this_month': '2350.00'},
      'einvoicing_subscribed': true,
    });
    expect(page.items.length, 4);
    expect(page.received, 2350);
    expect(page.posted, 3);
    expect(page.morNotSent, 1);
    expect(page.einvoicingSubscribed, isTrue);
    expect(page.hasMore, isFalse);
    final ready = page.items[0];
    expect(ready.reference, 'TB-77812');
    expect(ready.sendable, isTrue);
    expect(ready.cancellable, isTrue);
    final registered = page.items[1];
    expect(registered.reference, 'Cheque CH-1 · CBE');
    expect(registered.sendable, isFalse);
    // MoR has no receipt cancellation: a receipt with an RRN is not cancelled here.
    expect(registered.cancellable, isFalse);
    expect(page.items[2].sendable, isFalse, reason: 'store credit never sends a receipt');
    expect(page.items[3].isCancelled, isTrue);
    expect(page.items[3].cancellable, isFalse);
    final more = page.append(CustomerPaymentPage.fromJson({'data': [{'id': 'p9', 'name': 'X'}], 'meta': {'page': 2, 'total': 5}}));
    expect(more.items.length, 5);
    expect(more.received, 2350);
  });
}
