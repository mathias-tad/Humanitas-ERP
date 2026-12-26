import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/features/invoicing/models/withholding_cert_models.dart';

void main() {
  group('CertRow.fromJson', () {
    test('parses a typical certificate row', () {
      final row = CertRow.fromJson({
        'id': '550e8400-e29b-41d4-a716-446655440000',
        'certificate_number': 'WHC/2026/00001',
        'vendor_bill_id': 'aaa-bbb',
        'bill_name': 'BILL/2026/00001',
        'vendor_name': 'Acme Trading',
        'vendor_tin': '0012345678',
        'invoice_irn': 'IRN-123',
        'withhold_type': 'TWHT',
        'withhold_rate': 3,
        'pre_tax_amount': 10000.0,
        'withholding_amount': 300.0,
        'state': 'confirmed',
        'eims_status': 'ready',
        'rrn': null,
        'certificate_date': '2026-12-15',
        'created_at': '2026-12-15T10:00:00Z',
      });

      expect(row.id, '550e8400-e29b-41d4-a716-446655440000');
      expect(row.certificateNumber, 'WHC/2026/00001');
      expect(row.vendorName, 'Acme Trading');
      expect(row.vendorTin, '0012345678');
      expect(row.withholdType, 'TWHT');
      expect(row.withholdRate, 3.0);
      expect(row.preTaxAmount, 10000.0);
      expect(row.withholdingAmount, 300.0);
      expect(row.state, 'confirmed');
      expect(row.eimsStatus, 'ready');
      expect(row.rrn, isNull);
      expect(row.title, 'WHC/2026/00001');
    });

    test('handles missing optional fields', () {
      final row = CertRow.fromJson({'id': 'x', 'state': 'draft', 'eims_status': 'draft'});
      expect(row.title, 'Draft certificate');
      expect(row.withholdType, 'TWHT');
      expect(row.withholdRate, 0.0);
      expect(row.preTaxAmount, 0.0);
    });

    test('parses string numbers', () {
      final row = CertRow.fromJson({
        'id': 'x',
        'pre_tax_amount': '50000',
        'withholding_amount': '1500',
        'withhold_rate': '3',
      });
      expect(row.preTaxAmount, 50000.0);
      expect(row.withholdingAmount, 1500.0);
      expect(row.withholdRate, 3.0);
    });
  });

  group('CertPage.fromJson', () {
    test('parses a paged response', () {
      final page = CertPage.fromJson({
        'data': [
          {'id': 'a', 'state': 'draft', 'eims_status': 'draft'},
          {'id': 'b', 'state': 'confirmed', 'eims_status': 'ready'},
        ],
        'meta': {'page': 1, 'limit': 40, 'total': 5},
      });
      expect(page.rows.length, 2);
      expect(page.total, 5);
      expect(page.hasMore, true);
    });

    test('append combines pages', () {
      final p1 = CertPage(rows: [CertRow.fromJson({'id': 'a'})], page: 1, total: 2);
      final p2 = CertPage(rows: [CertRow.fromJson({'id': 'b'})], page: 2, total: 2);
      final combined = p1.append(p2);
      expect(combined.rows.length, 2);
      expect(combined.hasMore, false);
    });
  });

  group('CertDetail', () {
    test('fromJson with bill', () {
      final detail = CertDetail.fromJson({
        'id': 'x',
        'certificate_number': 'WHC/2026/00002',
        'vendor_name': 'Test Vendor',
        'vendor_tin': '9876543210',
        'vendor_vat_number': 'V123',
        'state': 'sent',
        'eims_status': 'registered',
        'rrn': 'RRN-999',
        'qr_code': 'SIGNED_QR_DATA',
        'withhold_type': 'TWHT',
        'withhold_rate': 3,
        'pre_tax_amount': 20000,
        'withholding_amount': 600,
        'reason': 'Income tax withholding on vendor payment',
        'eims_registered_at': '2026-12-15T12:00:00Z',
        'currency': 'ETB',
        'bill': {
          'id': 'bill-1',
          'name': 'BILL/2026/00005',
          'vendor_reference': 'INV-EXT-100',
          'amount_total': 23000,
          'amount_withholding': 600,
        },
      });

      expect(detail.row.rrn, 'RRN-999');
      expect(detail.row.qrCode, 'SIGNED_QR_DATA');
      expect(detail.vendorVatNumber, 'V123');
      expect(detail.reason, 'Income tax withholding on vendor payment');
      expect(detail.bill, isNotNull);
      expect(detail.bill!.name, 'BILL/2026/00005');
      expect(detail.bill!.amountTotal, 23000.0);
    });

    test('actions for draft', () {
      final d = CertDetail.fromJson({'id': 'x', 'state': 'draft', 'eims_status': 'draft'});
      final acts = d.actions((_) => true);
      expect(acts, containsAll(['edit', 'confirm', 'delete']));
      expect(acts, isNot(contains('send')));
    });

    test('actions for confirmed', () {
      final d = CertDetail.fromJson({'id': 'x', 'state': 'confirmed', 'eims_status': 'ready'});
      final acts = d.actions((_) => true);
      expect(acts, containsAll(['send', 'cancel']));
      expect(acts, isNot(contains('edit')));
    });

    test('actions for sent+refused', () {
      final d = CertDetail.fromJson({'id': 'x', 'state': 'sent', 'eims_status': 'refused'});
      final acts = d.actions((_) => true);
      expect(acts, contains('retry'));
      expect(acts, contains('cancel'));
    });

    test('registered cert has no actions', () {
      final d = CertDetail.fromJson({'id': 'x', 'state': 'sent', 'eims_status': 'registered', 'rrn': 'RRN-123'});
      final acts = d.actions((_) => true);
      expect(acts, isEmpty);
    });

    test('permission gating', () {
      final d = CertDetail.fromJson({'id': 'x', 'state': 'draft', 'eims_status': 'draft'});
      final acts = d.actions((p) => p == 'edit_withholding_certificates');
      expect(acts, ['edit']);
      expect(acts, isNot(contains('confirm')));
    });
  });

  group('CertBillRef.fromJson', () {
    test('parses bill reference', () {
      final ref = CertBillRef.fromJson({
        'id': 'bill-1',
        'name': 'BILL/2026/00001',
        'vendor_reference': 'EXT-123',
        'amount_total': '15000.50',
        'amount_withholding': '450.02',
      });
      expect(ref.name, 'BILL/2026/00001');
      expect(ref.amountTotal, 15000.50);
      expect(ref.amountWithholding, 450.02);
    });
  });

  test("a certificate shows MoR's QR image as it is, else a QR code of the RRN", () {
    final img = CertRow.fromJson({'id': 'c1', 'rrn': 'RRN-1', 'qr_code': 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='});
    expect(img.morQrImage, isNotNull);
    expect(img.qrContent, 'RRN-1');
    final long = CertRow.fromJson({'id': 'c1', 'rrn': 'RRN-1', 'qr_code': 'x' * 4000});
    expect(long.morQrImage, isNull);
    expect(long.qrContent, 'RRN-1');
    final short = CertRow.fromJson({'id': 'c1', 'rrn': 'RRN-1', 'qr_code': 'SIGNED_QR_DATA'});
    expect(short.qrContent, 'SIGNED_QR_DATA');
    expect(CertRow.fromJson({'id': 'c1'}).qrContent, isNull);
  });
}
