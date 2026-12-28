import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/core/modules/launcher_cards.dart';

import 'package:humanitas_erp_mobile/features/manufacturing/models/manufacturing_order.dart';
import 'package:humanitas_erp_mobile/features/manufacturing/models/work_center.dart';
import 'package:humanitas_erp_mobile/features/manufacturing/models/bom.dart';
import 'package:humanitas_erp_mobile/features/manufacturing/models/quality_check.dart';
import 'package:humanitas_erp_mobile/features/manufacturing/models/work_order.dart';
import 'package:humanitas_erp_mobile/features/manufacturing/services/manufacturing_service.dart';

void main() {
  group('ManufacturingOrder', () {
    test('parses full JSON with consume and produce lines', () {
      // As GET /manufacturing/orders/:id returns it (Postgres numerics come as strings).
      final mo = ManufacturingOrder.fromJson({
        'id': 'mo-1',
        'name': 'MO00001',
        'product_id': 'p1',
        'product_name': 'Assembled Widget',
        'bom_id': 'bom-1',
        'bom_reference': 'BOM/001',
        'quantity': '10.0000',
        'quantity_produced': '4.0000',
        'uom_name': 'pcs',
        'state': 'progress',
        'priority': 'urgent',
        'date_planned': '2027-01-15T08:00:00Z',
        'date_deadline': '2027-01-15T17:00:00Z',
        'date_start': '2027-01-15T08:30:00Z',
        'date_finished': null,
        'origin': 'SO0042',
        'company_id': 'c1',
        'branch_id': 'b1',
        'notes': 'rush order',
        'created_at': '2027-01-14T10:00:00Z',
        'consume_lines': [
          {
            'id': 'cl1',
            'product_id': 'p2',
            'product_name': 'Bolt',
            'product_sku': 'BLT-001',
            'quantity_planned': '20.0000',
            'quantity_consumed': '8.0000',
            'uom_name': 'pcs',
            'lot_id': 'lot1',
            'lot_name': 'LOT/2027/001',
          },
        ],
        'produce_lines': [
          {
            'id': 'pl1',
            'product_id': 'p1',
            'product_name': 'Assembled Widget',
            'quantity': '4.0000',
            'uom_name': 'pcs',
            'is_byproduct': false,
            'created_at': '2027-01-15T10:00:00Z',
          },
        ],
        'work_orders': [
          {'id': 'wo1'},
          {'id': 'wo2'},
          {'id': 'wo3'},
        ],
      });

      expect(mo.id, 'mo-1');
      expect(mo.reference, 'MO00001');
      expect(mo.productName, 'Assembled Widget');
      expect(mo.bomId, 'bom-1');
      expect(mo.quantity, 10);
      expect(mo.producedQty, 4);
      expect(mo.state, 'progress');
      expect(mo.stateLabel, 'In Progress');
      expect(mo.priorityKey, 'urgent');
      expect(mo.priorityLabel, 'Urgent');
      expect(mo.priority, 2);
      expect(mo.scheduledStart, '2027-01-15T08:00:00Z');
      expect(mo.scheduledEnd, '2027-01-15T17:00:00Z');
      expect(mo.actualStart, '2027-01-15T08:30:00Z');
      expect(mo.actualEnd, isNull);
      expect(mo.origin, 'SO0042');
      expect(mo.unitLabel, 'pcs');
      expect(mo.remainingQty, 6);
      expect(mo.locationSrcName, isNull);
      final withLocations = ManufacturingOrder.fromJson({
        'id': 'mo-3', 'name': 'MO00003', 'product_id': 'p1', 'product_name': 'Table',
        'location_src_id': 'l1', 'location_src_name': 'WH/Stock/Shelf1',
        'location_dest_id': 'l2', 'location_dest_name': 'WH/FG',
      });
      expect(withLocations.locationSrcId, 'l1');
      expect(withLocations.locationSrcName, 'WH/Stock/Shelf1');
      expect(withLocations.locationDestName, 'WH/FG');
      expect(mo.companyId, 'c1');
      expect(mo.branchId, 'b1');
      expect(mo.notes, 'rush order');
      expect(mo.workOrderCount, 3);
      expect(mo.progress, closeTo(0.4, 0.001));

      expect(mo.consumeLines.length, 1);
      final cl = mo.consumeLines.first;
      expect(cl.productId, 'p2');
      expect(cl.sku, 'BLT-001');
      expect(cl.plannedQty, 20);
      expect(cl.consumedQty, 8);
      expect(cl.lotName, 'LOT/2027/001');

      expect(mo.produceLines.length, 1);
      final pl = mo.produceLines.first;
      expect(pl.producedQty, 4);
      expect(pl.isByproduct, isFalse);
      expect(pl.unitLabel, 'pcs');
    });

    test('defaults for missing fields', () {
      final mo = ManufacturingOrder.fromJson({
        'id': 'mo-2',
        'name': 'MO00002',
        'product_id': 'p3',
        'product_name': 'Basic Item',
      });

      expect(mo.state, 'draft');
      expect(mo.stateLabel, 'Draft');
      expect(mo.quantity, 0);
      expect(mo.producedQty, 0);
      expect(mo.priority, 0);
      expect(mo.priorityKey, 'normal');
      expect(mo.bomId, isNull);
      expect(mo.consumeLines, isEmpty);
      expect(mo.produceLines, isEmpty);
      expect(mo.workOrderCount, 0);
      expect(mo.progress, 0);
    });

    test('progress is clamped to [0, 1]', () {
      final overproduced = ManufacturingOrder.fromJson({
        'id': 'mo-3',
        'name': 'MO/2027/00003',
        'product_id': 'p1',
        'product_name': 'Widget',
        'quantity': '5',
        'quantity_produced': '8',
      });
      expect(overproduced.progress, 1.0);

      final zero = ManufacturingOrder.fromJson({
        'id': 'mo-4',
        'name': 'MO/2027/00004',
        'product_id': 'p1',
        'product_name': 'Widget',
        'quantity': '0',
        'quantity_produced': '5',
      });
      expect(zero.progress, 0);
    });

    test('moStates maps all lifecycle states the server uses', () {
      expect(moStates['draft'], 'Draft');
      expect(moStates['confirmed'], 'Confirmed');
      expect(moStates['progress'], 'In Progress');
      expect(moStates['done'], 'Done');
      expect(moStates['cancelled'], 'Cancelled');
      expect(moStates.length, 5);
      expect(moPriorities.keys, ['low', 'normal', 'high', 'urgent']);
    });

    test('toJson emits only create-relevant fields', () {
      final mo = ManufacturingOrder.fromJson({
        'id': 'mo-5',
        'name': 'MO/2027/00005',
        'product_id': 'p1',
        'product_name': 'Widget',
        'bom_id': 'bom-1',
        'quantity': 10,
        'priority': 'high',
        'date_planned': '2027-02-01',
        'notes': 'test',
      });
      final j = mo.toJson();
      expect(j['product_id'], 'p1');
      expect(j['bom_id'], 'bom-1');
      expect(j['quantity'], 10);
      // The names CreateManufacturingOrderDto accepts (it rejects unknown fields).
      expect(j['priority'], 'high');
      expect(j['date_planned'], '2027-02-01');
      expect(j.containsKey('scheduled_start'), false);
      expect(j['notes'], 'test');
      expect(j.containsKey('id'), false);
      expect(j.containsKey('state'), false);
      expect(j.containsKey('name'), false);
    });
  });

  group('ManufacturingOrderPage', () {
    test('parses a page with pagination metadata', () {
      final page = ManufacturingOrderPage.fromJson({
        'data': [
          {
            'id': 'mo-1',
            'name': 'MO/001',
            'product_id': 'p1',
            'product_name': 'A',
            'state': 'draft',
          },
          {
            'id': 'mo-2',
            'name': 'MO/002',
            'product_id': 'p2',
            'product_name': 'B',
            'state': 'done',
          },
        ],
        'meta': {'page': 1, 'limit': 40, 'total': 50},
      });
      expect(page.items.length, 2);
      expect(page.total, 50);
      expect(page.hasMore, isTrue);
    });

    test('hasMore is false on last page', () {
      final page = ManufacturingOrderPage.fromJson({
        'data': [
          {
            'id': 'mo-1',
            'name': 'MO/001',
            'product_id': 'p1',
            'product_name': 'A',
          },
        ],
        'meta': {'page': 1, 'limit': 40, 'total': 1},
      });
      expect(page.hasMore, isFalse);
    });

    test('handles empty data gracefully', () {
      final page = ManufacturingOrderPage.fromJson({'data': [], 'meta': {}});
      expect(page.items, isEmpty);
      expect(page.hasMore, isFalse);
    });
  });

  group('WorkCenter', () {
    test('parses full JSON with numeric strings', () {
      final wc = WorkCenter.fromJson({
        'id': 'wc-1',
        'name': 'Assembly Line A',
        'code': 'ASM-A',
        'description': 'Main assembly line',
        'capacity': '3',
        'cost_per_hour': '150.50',
        'setup_time': '15',
        'cleanup_time': '10',
        'company_id': 'c1',
        'branch_id': 'b1',
        'active': true,
        'active_work_orders': '5',
        'created_at': '2027-01-01T00:00:00Z',
      });

      expect(wc.id, 'wc-1');
      expect(wc.name, 'Assembly Line A');
      expect(wc.code, 'ASM-A');
      expect(wc.capacity, 3);
      expect(wc.costPerHour, 150.50);
      expect(wc.setupTime, 15);
      expect(wc.cleanupTime, 10);
      expect(wc.isActive, true);
      expect(wc.activeWorkOrders, 5);
    });

    test('defaults for missing fields', () {
      final wc = WorkCenter.fromJson({
        'id': 'wc-2',
        'name': 'CNC Machine',
      });

      expect(wc.capacity, 0);
      expect(wc.costPerHour, 0);
      expect(wc.setupTime, 0);
      expect(wc.cleanupTime, 0);
      expect(wc.isActive, true);
      expect(wc.activeWorkOrders, 0);
      expect(wc.code, isNull);
      expect(wc.description, isNull);
    });

    test('active false (archived) is preserved', () {
      final wc = WorkCenter.fromJson({
        'id': 'wc-3',
        'name': 'Old Press',
        'active': false,
      });
      expect(wc.isActive, false);
    });

    test('toJson emits editable fields only', () {
      final wc = WorkCenter.fromJson({
        'id': 'wc-1',
        'name': 'Assembly Line A',
        'code': 'ASM-A',
        'capacity': 3,
        'cost_per_hour': 150,
        'setup_time': 15,
        'cleanup_time': 10,
        'active': true,
      });
      final j = wc.toJson();
      expect(j['name'], 'Assembly Line A');
      expect(j['capacity'], 3);
      expect(j['cost_per_hour'], 150);
      expect(j.containsKey('id'), false);
      expect(j.containsKey('active'), false);
    });
  });

  group('WorkCenterPage', () {
    test('parses page and reports hasMore', () {
      final page = WorkCenterPage.fromJson({
        'data': [
          {'id': 'wc-1', 'name': 'Line A'},
          {'id': 'wc-2', 'name': 'Line B'},
        ],
        'meta': {'page': 1, 'limit': 40, 'total': 80},
      });
      expect(page.items.length, 2);
      expect(page.total, 80);
      expect(page.hasMore, isTrue);
    });
  });

  group('Bom', () {
    test('parses full JSON with lines and operations', () {
      final bom = Bom.fromJson({
        'id': 'bom-1',
        'reference': 'BOM/001',
        'product_id': 'p1',
        'product_name': 'Assembled Widget',
        'quantity': '1.0000',
        'uom_name': 'pcs',
        'bom_type': 'normal',
        'active': true,
        'company_id': 'c1',
        'branch_id': 'b1',
        'created_at': '2027-01-01T00:00:00Z',
        'lines': [
          {
            'id': 'bl1',
            'product_id': 'p2',
            'product_name': 'Bolt',
            'product_sku': 'BLT-001',
            'quantity': '4.0000',
            'uom_name': 'pcs',
            'line_type': 'component',
            'scrap_rate': '5.00',
            'sequence': 1,
          },
          {
            'id': 'bl2',
            'product_id': 'p3',
            'product_name': 'Offcut',
            'quantity': '4',
            'line_type': 'byproduct',
            'sequence': 2,
          },
        ],
        'operations': [
          {
            'id': 'op1',
            'name': 'Assemble',
            'work_center_id': 'wc-1',
            'work_center_name': 'Assembly Line A',
            'duration': '30.00',
            'description': 'Main assembly step',
            'sequence': 1,
          },
        ],
      });

      expect(bom.id, 'bom-1');
      expect(bom.reference, 'BOM/001');
      expect(bom.productName, 'Assembled Widget');
      expect(bom.quantity, 1);
      expect(bom.type, 'normal');
      expect(bom.isActive, true);
      expect(bom.companyId, 'c1');

      expect(bom.lines.length, 2);
      final bl1 = bom.lines.first;
      expect(bl1.productName, 'Bolt');
      expect(bl1.sku, 'BLT-001');
      expect(bl1.quantity, 4);
      expect(bl1.unitLabel, 'pcs');
      expect(bl1.scrapRate, 5);
      expect(bl1.isByproduct, isFalse);
      expect(bl1.sequence, 1);
      expect(bom.lines.last.sku, isNull);
      expect(bom.lines.last.isByproduct, isTrue);

      expect(bom.operations.length, 1);
      final op = bom.operations.first;
      expect(op.name, 'Assemble');
      expect(op.duration, 30);
      expect(op.description, 'Main assembly step');
    });

    test('defaults for missing fields', () {
      final bom = Bom.fromJson({
        'id': 'bom-2',
        'reference': 'BOM/002',
        'product_id': 'p1',
        'product_name': 'Item',
      });

      expect(bom.quantity, 0);
      expect(bom.type, 'normal');
      expect(bom.isActive, true);
      expect(bom.lines, isEmpty);
      expect(bom.operations, isEmpty);
      expect(bom.unitLabel, isNull);
    });

    test('type defaults to normal for empty string', () {
      final bom = Bom.fromJson({
        'id': 'bom-3',
        'reference': 'BOM/003',
        'product_id': 'p1',
        'product_name': 'Item',
        'bom_type': '',
      });
      expect(bom.type, 'normal');
    });

    test('toJson emits create fields', () {
      final bom = Bom.fromJson({
        'id': 'bom-1',
        'reference': 'BOM/001',
        'product_id': 'p1',
        'product_name': 'Widget',
        'quantity': 5,
        'bom_type': 'kit',
      });
      final j = bom.toJson();
      expect(j['product_id'], 'p1');
      expect(j['quantity'], 5);
      expect(j['bom_type'], 'kit');
      expect(j.containsKey('type'), false);
      expect(j.containsKey('id'), false);
      expect(j.containsKey('reference'), false);
    });
  });

  group('BomPage', () {
    test('parses page with hasMore', () {
      final page = BomPage.fromJson({
        'data': [
          {
            'id': 'bom-1',
            'reference': 'BOM/001',
            'product_id': 'p1',
            'product_name': 'A',
          },
        ],
        'meta': {'page': 1, 'limit': 40, 'total': 41},
      });
      expect(page.items.length, 1);
      expect(page.hasMore, isTrue);
    });

    test('empty page', () {
      final page = BomPage.fromJson({});
      expect(page.items, isEmpty);
      expect(page.hasMore, isFalse);
    });
  });

  group('BomLine', () {
    test('toJson emits key fields', () {
      final line = BomLine.fromJson({
        'id': 'bl1',
        'product_id': 'p2',
        'product_name': 'Bolt',
        'quantity': 4,
        'line_type': 'byproduct',
        'scrap_rate': '2.5',
        'sequence': 1,
      });
      final j = line.toJson();
      expect(j['product_id'], 'p2');
      expect(j['quantity'], 4);
      expect(j['line_type'], 'byproduct');
      expect(j['scrap_rate'], 2.5);
      // BomLineDto has no work center: sending one is rejected.
      expect(j.containsKey('work_center_id'), false);
      expect(j['sequence'], 1);
      expect(j.containsKey('id'), false);
    });
  });

  group('ConsumeLine', () {
    test('defaults consumed qty to 0', () {
      final cl = ConsumeLine.fromJson({
        'id': 'cl1',
        'product_id': 'p2',
        'product_name': 'Bolt',
        'quantity_planned': '20',
      });
      expect(cl.consumedQty, 0);
      expect(cl.plannedQty, 20);
      expect(cl.lotId, isNull);
    });
  });

  group('ProduceLine', () {
    test('defaults produced qty to 0', () {
      final pl = ProduceLine.fromJson({
        'id': 'pl1',
        'product_id': 'p1',
        'product_name': 'Widget',
      });
      expect(pl.producedQty, 0);
      expect(pl.isByproduct, isFalse);
    });

    test('reads one recorded production', () {
      final pl = ProduceLine.fromJson({
        'id': 'pl1',
        'product_id': 'p1',
        'product_name': 'Widget',
        'quantity': '10.0000',
        'is_byproduct': true,
      });
      expect(pl.producedQty, 10);
      expect(pl.isByproduct, isTrue);
    });
  });

  group('WorkOrder', () {
    test('parses the server shape', () {
      final wo = WorkOrder.fromJson({
        'id': 'wo1',
        'mo_id': 'mo-1',
        'mo_name': 'MO00001',
        'work_center_id': 'wc-1',
        'work_center_name': 'Assembly',
        'name': 'Assemble',
        'sequence': 10,
        'state': 'progress',
        'duration_expected': '30.00',
        'duration_actual': '12.50',
        'date_start': '2027-01-15T08:30:00Z',
        'date_finished': null,
      });
      expect(wo.manufacturingOrderId, 'mo-1');
      expect(wo.moReference, 'MO00001');
      expect(wo.duration, 30);
      expect(wo.actualDuration, 12.5);
      expect(wo.actualStart, '2027-01-15T08:30:00Z');
      expect(woStates[wo.state], 'In Progress');
    });
  });

  group('Quality', () {
    test('parses a check and a control point in the server shape', () {
      final qc = QualityCheck.fromJson({
        'id': 'qc1',
        'control_point_id': 'cp1',
        'control_point_name': 'Leg length',
        'check_type': 'measure',
        'mo_id': 'mo-1',
        'mo_name': 'MO00001',
        'result': 'fail',
        'measure_value': '41.5',
        'product_name': 'Table',
      });
      expect(qc.type, 'measure');
      expect(qc.moReference, 'MO00001');
      expect(qc.measuredValue, 41.5);
      expect(qualityCheckStates[qc.result], 'Fail');
      expect(QualityCheck.fromJson({'id': 'qc2'}).result, 'pending');

      final cp = QualityControlPoint.fromJson({
        'id': 'cp1',
        'name': 'Leg length',
        'check_type': 'measure',
        'measure_min': '40',
        'measure_max': '42',
        'active': false,
      });
      expect(cp.type, 'measure');
      expect(cp.minValue, 40);
      expect(cp.maxValue, 42);
      expect(cp.isActive, isFalse);
      expect(qualityCheckTypes.keys, ['pass_fail', 'measure', 'photo', 'instruction']);
    });
  });

  group('reportRange', () {
    final now = DateTime(2027, 5, 14, 15, 30); // a Friday

    test('turns a period into the from/to dates the report takes', () {
      expect(reportRange('today', now), (from: '2027-05-14', to: '2027-05-14'));
      expect(reportRange('week', now), (from: '2027-05-10', to: '2027-05-14'));
      expect(reportRange('month', now), (from: '2027-05-01', to: '2027-05-14'));
      expect(reportRange('quarter', now), (from: '2027-04-01', to: '2027-05-14'));
      expect(reportRange(null, now).from, '2000-01-01');
    });
  });

  test('the Manufacturing launcher links to Products', () {
    final mfg = launcherModuleSpecs.firstWhere((m) => m.key == 'manufacturing');
    final link = mfg.links.firstWhere((l) => l.id == 'manufacturing-products');
    expect(link.title, 'Products');
    expect(link.permissions, ['view_products']);
  });

  test('the Inventory launcher links to Products too', () {
    final inv = launcherModuleSpecs.firstWhere((m) => m.key == 'inventory');
    final link = inv.links.firstWhere((l) => l.id == 'inventory-products');
    expect(link.title, 'Products');
    expect(link.permissions, ['view_products']);
  });
}
