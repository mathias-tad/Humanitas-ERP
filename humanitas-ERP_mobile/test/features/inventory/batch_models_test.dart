import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/features/inventory/models/batch_models.dart';

void main() {
  test('reads a batch with its pick list, transfers and progress', () {
    final d = BatchDetail.fromJson({
      'id': 'b1', 'name': 'WAVE/00002', 'kind': 'wave', 'state': 'in_progress', 'warehouse_name': 'Main', 'transfer_type': 'internal',
      'step': 'pick', 'transfer_count': 3, 'done_count': 1,
      'pick_list': [
        {'from_location_code': 'WH/A-01', 'product_name': 'Teff', 'quantity': '7', 'transfers': ['WH/INT/1', 'WH/INT/2']},
      ],
      'transfers': [
        {'id': 't1', 'name': 'WH/INT/1', 'state': 'ready', 'partner_name': 'Abebe', 'move_count': 2},
      ],
    });
    expect(d.row.isOpen, isTrue);
    expect(d.row.operation, 'Pick · Main');
    expect(d.row.progress, '1 / 3 done');
    expect(d.row.stateLabel, 'In progress');
    expect(d.pickList.single.quantityText, '7');
    expect(d.pickList.single.transfers, ['WH/INT/1', 'WH/INT/2']);
    expect(d.transfers.single.partner, 'Abebe');
  });

  test('says what Mark done did and what it could not do', () {
    expect(BatchOutcome.fromJson({'done': ['A', 'B'], 'failed': []}).message, '2 done');
    expect(
      BatchOutcome.fromJson({
        'done': ['A'],
        'failed': [
          {'name': 'WH/OUT/4', 'message': 'Not enough stock of Teff'},
        ],
      }).message,
      '1 done; WH/OUT/4 not done: Not enough stock of Teff',
    );
  });
}
