import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/pos/models/pos_models.dart';

Map<String, dynamic> _order(Map<String, dynamic> extra) => {
      'id': 'o1',
      'name': 'POS/0001',
      'session_id': 's1',
      'config_id': 'c1',
      'user_id': 'u1',
      'date_order': '2027-01-02T10:00:00Z',
      'state': 'paid',
      ...extra,
    };

void main() {
  test('a registered sale carries the IRN and MoR QR and its receipt is ready', () {
    final o = PosOrder.fromJson(_order({
      'invoice_id': 'i1', 'irn': 'IRN-1', 'qr_code': 'QR', 'mor_status': 'registered',
      'mor_required': true, 'receipt_ready': true, 'receipt_print_count': 1,
    }));
    expect(o.hasIrn, isTrue);
    expect(o.qrCode, 'QR');
    expect(o.receiptReady, isTrue);
    expect(o.receiptPrintCount, 1);
    expect(o.morProblem, isFalse);
  });

  test('a sale MoR has not registered waits for its receipt', () {
    final o = PosOrder.fromJson(_order({
      'mor_status': 'queued', 'mor_required': true, 'receipt_ready': false,
      'mor_label': 'MoR is not answering; the sale is sent again automatically',
    }));
    expect(o.receiptReady, isFalse);
    expect(o.morLabel, contains('not answering'));
  });

  test('refusals are problems; older servers without MoR fields print as before', () {
    expect(PosOrder.fromJson(_order({'mor_status': 'refused', 'receipt_ready': false})).morProblem, isTrue);
    final old = PosOrder.fromJson(_order({}));
    expect(old.receiptReady, isTrue);
    expect(old.morRequired, isFalse);
  });

  test('the MoR pending list counts waiting and ready sales', () {
    final p = PosMorPending.fromJson({
      'waiting': [_order({'receipt_ready': false})],
      'ready': [_order({'id': 'o2', 'irn': 'IRN-2'})],
      'count': 2,
    });
    expect(p.waiting.single.receiptReady, isFalse);
    expect(p.ready.single.irn, 'IRN-2');
    expect(p.count, 2);
  });
}
