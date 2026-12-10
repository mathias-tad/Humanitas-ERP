import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/features/inventory/models/batch_models.dart';
import 'package:humanitas_erp_mobile/features/inventory/models/operation_models.dart';
import 'package:humanitas_erp_mobile/features/inventory/services/operation_scan_matcher.dart';

void main() {
  const lines = [
    OperationLine(
      id: 'l1',
      productName: 'Teff 50kg',
      sku: 'TF50',
      barcode: '6290001',
      fromCode: 'WH/A-01',
      quantity: 5,
      doneQuantity: 2,
    ),
    OperationLine(
      id: 'l2',
      productName: 'Sugar 10kg',
      sku: 'SG10',
      barcode: '6290002',
      lotName: 'LOT-009',
      tracking: 'lot',
      fromCode: 'WH/B-02',
      quantity: 2,
      doneQuantity: 0,
      packageName: 'PACK00001',
    ),
    OperationLine(
      id: 'l3',
      productName: 'Oil 5L',
      sku: 'OL05',
      tracking: 'lot',
      fromCode: 'WH/B-02',
      quantity: 1,
    ),
  ];

  test('matches location barcode and scopes subsequent product scans', () {
    final loc = matchOperationScan('WH/A-01', lines, {});
    expect(loc, isA<ScanMatchLocation>());
    expect((loc as ScanMatchLocation).locationCode, 'WH/A-01');

    final wrong = matchOperationScan('6290002', lines, {}, activeLocationCode: 'WH/A-01');
    expect(wrong, isA<ScanMatchWrongLocation>());

    final ok = matchOperationScan('6290001', lines, {}, activeLocationCode: 'WH/A-01');
    expect(ok, isA<ScanMatchProductPick>());
    expect((ok as ScanMatchProductPick).nextPicked, 3);
  });

  test('matches package barcode to take the whole package', () {
    final res = matchOperationScan('PACK00001', lines, {});
    expect(res, isA<ScanMatchPackage>());
    expect((res as ScanMatchPackage).lines.single.id, 'l2');
  });

  test('matches existing lot or assigns lot to tracked line without one', () {
    final lot = matchOperationScan('LOT-009', lines, {});
    expect(lot, isA<ScanMatchLotPick>());
    expect((lot as ScanMatchLotPick).nextPicked, 1);

    final assign = matchOperationScan('LOT-NEW', lines, {});
    expect(assign, isA<ScanMatchAssignLot>());
    expect((assign as ScanMatchAssignLot).line.id, 'l3');
  });

  test('warns on over-scan and returns unknown for unrecognized code without tracked empty lines', () {
    final over = matchOperationScan('6290001', lines, {'l1': 5});
    expect(over, isA<ScanMatchOverScan>());

    final unknown = matchOperationScan('NO-SUCH-CODE', [lines.first], {});
    expect(unknown, isA<ScanMatchUnknown>());
  });

  test('matches batch pick list by location and SKU', () {
    const pickRows = [
      BatchPickRow(locationCode: 'WH/A-01', productName: 'Teff', sku: 'TF50', quantity: 3),
    ];
    expect(matchBatchPickScan('WH/A-01', pickRows, {}), isA<BatchScanLocation>());
    final pick = matchBatchPickScan('TF50', pickRows, {}, activeLocationCode: 'WH/A-01');
    expect(pick, isA<BatchScanPick>());
    expect((pick as BatchScanPick).nextPicked, 1);
    expect(matchBatchPickScan('TF50', pickRows, {0: 3}), isA<BatchScanOverScan>());
    expect(matchBatchPickScan('UNKNOWN', pickRows, {}), isA<BatchScanUnknown>());
  });
}
