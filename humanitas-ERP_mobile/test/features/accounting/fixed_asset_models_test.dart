import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/accounting/models/fixed_asset_models.dart';

void main() {
  test('FixedAssetDetail reads the asset, its schedule and what is due', () {
    final d = FixedAssetDetail.fromJson({
      'id': 'a1',
      'code': 'AST/2026/0001',
      'name': 'Toyota Hilux',
      'category_name': 'Vehicles',
      'state': 'running',
      'acquisition_date': '2026-01-10',
      'cost': 2400000,
      'accumulated': 27000,
      'book_value': 2373000,
      'method': 'linear',
      'rate': 15,
      'life_months': null,
      'location': 'Addis HQ',
      'custodian_name': 'Abebe',
      'needs_review': false,
      'lines': [
        {'id': 'l1', 'sequence': 1, 'date': '2026-01-31', 'amount': 27000, 'book_value': 2373000, 'state': 'posted', 'entry_name': 'MISC/2026/00001'},
        {'id': 'l2', 'sequence': 2, 'date': '2026-02-28', 'amount': 27000, 'book_value': 2346000, 'state': 'planned'},
        {'id': 'l3', 'sequence': 3, 'date': '2026-03-31', 'amount': 27000, 'book_value': 2319000, 'state': 'planned'},
      ],
    });
    expect(d.asset.code, 'AST/2026/0001');
    expect(d.asset.stateLabel, 'Depreciating');
    expect(d.asset.methodLabel, '15% a year, straight line');
    expect(d.asset.custodian, 'Abebe');
    expect(d.lines.first.posted, isTrue);
    expect(d.dueCount('2026-03-15'), 1);
    expect(d.dueCount('2026-04-01'), 2);
  });

  test('method labels', () {
    expect(assetMethodLabel('degressive', 25, 48), '25% declining balance over 48 months');
    expect(assetMethodLabel('linear', null, 36), '36 months, straight line');
    expect(assetMethodLabel('linear', 12.5, null), '12.5% a year, straight line');
  });

  test('FixedAssetList reads the totals', () {
    final l = FixedAssetList.fromJson({
      'data': [
        {'id': 'a1', 'code': 'AST/2026/0001', 'name': 'Laptop', 'state': 'disposed', 'disposal_type': 'sale', 'sale_amount': 30000}
      ],
      'totals': {'cost': 60000, 'accumulated': 12000, 'book_value': 48000, 'due_lines': 3, 'drafts': 1},
    });
    expect(l.assets.single.saleAmount, 30000);
    expect(l.bookValue, 48000);
    expect(l.dueLines, 3);
  });
}
