import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/features/inventory/models/package_models.dart';

void main() {
  test('reads a package row and says what it holds', () {
    final p = PackageRow.fromJson({
      'id': 'k1', 'name': 'PACK00001', 'package_type': 'pallet', 'location_id': 'b1', 'location_code': 'WH/A1',
      'warehouse_name': 'Main', 'product_count': 2, 'quantity': '7',
    });
    expect(p.summary, 'Pallet · WH/A1 · 2 products · 7 units');
    expect(p.empty, isFalse);
    final e = PackageRow.fromJson({'id': 'k2', 'name': 'PACK00002', 'package_type': 'box', 'product_count': 0, 'quantity': 0});
    expect(e.summary, 'Box · Empty');
    expect(e.empty, isTrue);
  });

  test('reads a package with its contents and split state', () {
    final d = PackageDetail.fromJson({
      'id': 'k1', 'name': 'PACK00001', 'package_type': 'crate', 'location_id': 'b1', 'location_code': 'WH/A1', 'state': 'split',
      'contents': [
        {'product_name': 'Teff', 'lot_name': 'L1', 'location_code': 'WH/A1', 'quantity': 2.5},
        {'product_name': 'Salt', 'location_code': 'WH/B2', 'quantity': '4'},
      ],
    });
    expect(d.split, isTrue);
    expect(d.row.typeLabel, 'Crate');
    expect(d.contents.first.quantityText, '2.50');
    expect(d.contents.last.quantityText, '4');
    expect(d.contents.last.lotName, isNull);
  });

  test('reads a storage location', () {
    final l = StorageLocation.fromJson({'id': 'b1', 'code': 'WH/A1', 'warehouse_name': 'Main'});
    expect([l.code, l.warehouseName], ['WH/A1', 'Main']);
  });
}
