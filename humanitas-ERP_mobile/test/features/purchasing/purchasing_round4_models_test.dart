import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/purchasing/models/purchasing_round4_models.dart';

void main() {
  group('purchase agreement models', () {
    test('reads a blanket order row from JSON', () {
      final row = PurchaseAgreementRow.fromJson({
        'id': 'ag1',
        'name': 'PA/2027/00001',
        'agreement_type': 'blanket',
        'state': 'confirmed',
        'vendor_id': 'v1',
        'vendor_name': 'Awash Mills',
        'buyer_name': 'Admin',
        'start_date': '2027-01-01',
        'end_date': '2027-12-31',
        'amount_limit': '100000',
        'amount_ordered': '45000',
        'currency': 'ETB',
        'line_count': 3,
        'created_at': '2027-01-01T08:00:00Z',
      });
      expect(row.name, 'PA/2027/00001');
      expect(row.stateLabel, 'Confirmed');
      expect(row.typeLabel, 'Blanket Order');
      expect(row.amountLimit, 100000);
      expect(row.amountOrdered, 45000);
      expect(row.lineCount, 3);
    });

    test('reads agreement detail with lines and actions', () {
      final detail = PurchaseAgreementDetail.fromJson({
        'id': 'ag1',
        'name': 'PA/2027/00001',
        'agreement_type': 'tender',
        'state': 'draft',
        'vendor_id': 'v1',
        'vendor_name': 'Abay Trading',
        'actions': ['confirm', 'cancel', 'delete'],
        'lines': [
          {
            'id': 'al1',
            'product_id': 'p1',
            'product_name': 'Flour 50kg',
            'name': 'Flour 50kg',
            'quantity': '100',
            'ordered_qty': '0',
            'unit_price': '1700',
          },
        ],
        'notes': 'Test agreement',
        'terms': 'Net 30',
      });
      expect(detail.typeLabel, 'Call for Tender');
      expect(detail.actions, ['confirm', 'cancel', 'delete']);
      expect(detail.lines.length, 1);
      expect(detail.lines.first.productName, 'Flour 50kg');
      expect(detail.lines.first.quantity, 100);
      expect(detail.notes, 'Test agreement');
    });

    test('agreement page pagination', () {
      final page1 = PurchaseAgreementPage.fromJson({
        'data': [
          {'id': 'a1', 'name': 'PA/2027/00001', 'agreement_type': 'blanket', 'state': 'draft'},
        ],
        'meta': {'page': 1, 'limit': 40, 'total': 80},
      });
      expect(page1.hasMore, isTrue);
      expect(page1.data.length, 1);

      final page2 = PurchaseAgreementPage.fromJson({
        'data': [
          {'id': 'a2', 'name': 'PA/2027/00002', 'agreement_type': 'tender', 'state': 'confirmed'},
        ],
        'meta': {'page': 2, 'limit': 40, 'total': 80},
      });
      final combined = page1.append(page2);
      expect(combined.data.length, 2);
      expect(combined.total, 80);
    });
  });

  group('vendor directory models', () {
    test('reads a vendor row from directory response', () {
      final row = VendorDirectoryRow.fromJson({
        'id': 'v1',
        'vendor_name': 'Awash Mills',
        'tin': '0011223344',
        'total_orders': 15,
        'total_returns': 2,
        'overall_score': 87.5,
      });
      expect(row.vendorName, 'Awash Mills');
      expect(row.tin, '0011223344');
      expect(row.totalOrders, 15);
      expect(row.totalReturns, 2);
      expect(row.overallScore, 87.5);
    });

    test('falls back to name when vendor_name is absent', () {
      final row = VendorDirectoryRow.fromJson({
        'id': 'v2',
        'name': 'Zemen PLC',
        'tin': null,
        'order_count': 5,
      });
      expect(row.vendorName, 'Zemen PLC');
      expect(row.totalOrders, 5);
    });

    test('reads vendor scorecard detail with histories', () {
      final detail = VendorScorecardDetail.fromJson({
        'id': 'v1',
        'vendor_name': 'Awash Mills',
        'tin': '0011223344',
        'total_orders': 10,
        'total_returns': 1,
        'overall_score': 90,
        'on_time_score': 95,
        'price_score': 88,
        'quality_score': 92,
        'responsiveness_score': 80,
        'order_history': [
          {'id': 'o1', 'name': 'P00001', 'date': '2027-01-05', 'amount_total': 50000, 'on_time': true},
        ],
        'return_history': [
          {'id': 'r1', 'name': 'RET/2027/00001', 'date': '2027-01-10', 'amount': 5000},
        ],
      });
      expect(detail.onTimeScore, 95);
      expect(detail.priceScore, 88);
      expect(detail.orderHistory.length, 1);
      expect(detail.returnHistory.length, 1);
    });
  });

  group('purchase return models (round 4)', () {
    test('reads a return row with state label', () {
      final row = PurchaseReturnRowV2.fromJson({
        'id': 'rt1',
        'name': 'RET/2027/00001',
        'state': 'inspected',
        'vendor_id': 'v1',
        'vendor_name': 'Awash Mills',
        'reason_name': 'Defective goods',
        'line_count': 2,
        'amount_total': '34000',
        'credit_note_id': null,
      });
      expect(row.stateLabel, 'Checked by vendor');
      expect(row.amountTotal, 34000);
      expect(row.lineCount, 2);
    });

    test('reads return detail with inspection lines', () {
      final detail = PurchaseReturnDetailV2.fromJson({
        'id': 'rt1',
        'name': 'RET/2027/00001',
        'state': 'inspected',
        'vendor_id': 'v1',
        'vendor_name': 'Awash Mills',
        'actions': ['complete'],
        'lines': [
          {
            'id': 'rl1',
            'product_id': 'p1',
            'product_name': 'Flour 50kg',
            'name': 'Flour 50kg',
            'quantity': '10',
            'unit_price': '1700',
            'received_qty': '10',
            'restock_qty': '7',
            'scrap_qty': '3',
          },
        ],
        'inspection_notes': 'Mostly reusable',
      });
      expect(detail.actions, ['complete']);
      expect(detail.lines.length, 1);
      expect(detail.lines.first.receivedQty, 10);
      expect(detail.lines.first.restockQty, 7);
      expect(detail.lines.first.scrapQty, 3);
      expect(detail.inspectionNotes, 'Mostly reusable');
    });

    test('reads return reasons', () {
      final reason = PurchaseReturnReason.fromJson({
        'id': 'r1',
        'name': 'Defective goods',
        'description': 'Items received in defective condition',
        'requires_inspection': true,
        'is_active': true,
      });
      expect(reason.name, 'Defective goods');
      expect(reason.requiresInspection, isTrue);
      expect(reason.isActive, isTrue);
    });

    test('return page pagination', () {
      final page = PurchaseReturnPageV2.fromJson({
        'data': [
          {'id': 'rt1', 'name': 'RET/2027/00001', 'state': 'draft', 'vendor_id': 'v1'},
        ],
        'meta': {'page': 1, 'limit': 40, 'total': 1},
      });
      expect(page.hasMore, isFalse);
      expect(page.data.length, 1);
    });
  });

  group('purchasing reports model', () {
    test('reads dashboard data', () {
      final d = PurchaseReportDashboard.fromJson({
        'orders': {'total_orders': 50, 'total_value': '500000', 'pending_orders': 5},
        'requisitions': {'draft': 3, 'approved': 10},
        'agreements': {'draft': 2, 'confirmed': 5},
        'returns': {'draft': 1, 'done': 3},
        'top_vendors': [
          {'vendor_id': 'v1', 'vendor_name': 'Awash Mills', 'total': '200000'},
        ],
        'top_products': [],
        'monthly_spend': [
          {'period': '2027-01', 'total': '150000', 'order_count': 20},
        ],
      });
      expect(d.orders['total_orders'], 50);
      expect(d.topVendors.length, 1);
      expect(d.monthlySpend.length, 1);
      expect(d.requisitions['draft'], 3);
    });
  });
}
