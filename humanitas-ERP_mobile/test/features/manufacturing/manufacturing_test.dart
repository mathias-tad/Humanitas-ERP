import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/features/manufacturing/models/manufacturing_order.dart';
import 'package:humanitas_erp_mobile/features/manufacturing/models/work_center.dart';
import 'package:humanitas_erp_mobile/features/manufacturing/models/bom.dart';

void main() {
  group('ManufacturingOrder', () {
    test('parses full JSON with consume and produce lines', () {
      final mo = ManufacturingOrder.fromJson({
        'id': 'mo-1',
        'reference': 'MO/2027/00001',
        'product_id': 'p1',
        'product_name': 'Assembled Widget',
        'bom_id': 'bom-1',
        'bom_reference': 'BOM/001',
        'quantity': '10',
        'produced_qty': '4',
        'unit_label': 'pcs',
        'state': 'in_progress',
        'priority': 2,
        'scheduled_start': '2027-01-15T08:00:00Z',
        'scheduled_end': '2027-01-15T17:00:00Z',
        'actual_start': '2027-01-15T08:30:00Z',
        'assigned_to': 'u1',
        'assigned_to_name': 'Abebe Kebede',
        'company_id': 'c1',
        'branch_id': 'b1',
        'notes': 'rush order',
        'work_order_count': 3,
        'created_at': '2027-01-14T10:00:00Z',
        'consume_lines': [
          {
            'id': 'cl1',
            'product_id': 'p2',
            'product_name': 'Bolt',
            'sku': 'BLT-001',
            'planned_qty': '20',
            'consumed_qty': '8',
            'unit_label': 'pcs',
            'lot_id': 'lot1',
            'lot_name': 'LOT/2027/001',
          },
        ],
        'produce_lines': [
          {
            'id': 'pl1',
            'product_id': 'p1',
            'product_name': 'Assembled Widget',
            'planned_qty': '10',
            'produced_qty': '4',
            'unit_label': 'pcs',
          },
        ],
      });

      expect(mo.id, 'mo-1');
      expect(mo.reference, 'MO/2027/00001');
      expect(mo.productName, 'Assembled Widget');
      expect(mo.bomId, 'bom-1');
      expect(mo.quantity, 10);
      expect(mo.producedQty, 4);
      expect(mo.state, 'in_progress');
      expect(mo.stateLabel, 'In Progress');
      expect(mo.priority, 2);
      expect(mo.scheduledStart, '2027-01-15T08:00:00Z');
      expect(mo.actualEnd, isNull);
      expect(mo.assignedToName, 'Abebe Kebede');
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
      expect(pl.plannedQty, 10);
    });

    test('defaults for missing fields', () {
      final mo = ManufacturingOrder.fromJson({
        'id': 'mo-2',
        'reference': 'MO/2027/00002',
        'product_id': 'p3',
        'product_name': 'Basic Item',
      });

      expect(mo.state, 'draft');
      expect(mo.stateLabel, 'Draft');
      expect(mo.quantity, 0);
      expect(mo.producedQty, 0);
      expect(mo.priority, 0);
      expect(mo.bomId, isNull);
      expect(mo.consumeLines, isEmpty);
      expect(mo.produceLines, isEmpty);
      expect(mo.workOrderCount, 0);
      expect(mo.progress, 0);
    });

    test('progress is clamped to [0, 1]', () {
      final overproduced = ManufacturingOrder.fromJson({
        'id': 'mo-3',
        'reference': 'MO/2027/00003',
        'product_id': 'p1',
        'product_name': 'Widget',
        'quantity': '5',
        'produced_qty': '8',
      });
      expect(overproduced.progress, 1.0);

      final zero = ManufacturingOrder.fromJson({
        'id': 'mo-4',
        'reference': 'MO/2027/00004',
        'product_id': 'p1',
        'product_name': 'Widget',
        'quantity': '0',
        'produced_qty': '5',
      });
      expect(zero.progress, 0);
    });

    test('moStates maps all lifecycle states', () {
      expect(moStates['draft'], 'Draft');
      expect(moStates['confirmed'], 'Confirmed');
      expect(moStates['planned'], 'Planned');
      expect(moStates['in_progress'], 'In Progress');
      expect(moStates['to_close'], 'To Close');
      expect(moStates['done'], 'Done');
      expect(moStates['cancelled'], 'Cancelled');
      expect(moStates.length, 7);
    });

    test('toJson emits only create-relevant fields', () {
      final mo = ManufacturingOrder.fromJson({
        'id': 'mo-5',
        'reference': 'MO/2027/00005',
        'product_id': 'p1',
        'product_name': 'Widget',
        'bom_id': 'bom-1',
        'quantity': 10,
        'priority': 1,
        'scheduled_start': '2027-02-01',
        'notes': 'test',
      });
      final j = mo.toJson();
      expect(j['product_id'], 'p1');
      expect(j['bom_id'], 'bom-1');
      expect(j['quantity'], 10);
      expect(j['priority'], 1);
      expect(j['scheduled_start'], '2027-02-01');
      expect(j['notes'], 'test');
      expect(j.containsKey('id'), false);
      expect(j.containsKey('state'), false);
      expect(j.containsKey('reference'), false);
    });
  });

  group('ManufacturingOrderPage', () {
    test('parses a page with pagination metadata', () {
      final page = ManufacturingOrderPage.fromJson({
        'data': [
          {
            'id': 'mo-1',
            'reference': 'MO/001',
            'product_id': 'p1',
            'product_name': 'A',
            'state': 'draft',
          },
          {
            'id': 'mo-2',
            'reference': 'MO/002',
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
            'reference': 'MO/001',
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
        'is_active': true,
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

    test('is_active false is preserved', () {
      final wc = WorkCenter.fromJson({
        'id': 'wc-3',
        'name': 'Old Press',
        'is_active': false,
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
        'is_active': true,
      });
      final j = wc.toJson();
      expect(j['name'], 'Assembly Line A');
      expect(j['capacity'], 3);
      expect(j['cost_per_hour'], 150);
      expect(j.containsKey('id'), false);
      expect(j.containsKey('is_active'), false);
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
        'quantity': '1',
        'unit_label': 'pcs',
        'type': 'normal',
        'is_active': true,
        'company_id': 'c1',
        'branch_id': 'b1',
        'created_at': '2027-01-01T00:00:00Z',
        'lines': [
          {
            'id': 'bl1',
            'product_id': 'p2',
            'product_name': 'Bolt',
            'sku': 'BLT-001',
            'quantity': '4',
            'unit_label': 'pcs',
            'work_center_id': 'wc-1',
            'work_center_name': 'Assembly Line A',
            'sequence': 1,
          },
          {
            'id': 'bl2',
            'product_id': 'p3',
            'product_name': 'Nut',
            'quantity': '4',
            'sequence': 2,
          },
        ],
        'operations': [
          {
            'id': 'op1',
            'name': 'Assemble',
            'work_center_id': 'wc-1',
            'work_center_name': 'Assembly Line A',
            'duration': '30',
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
      expect(bl1.workCenterName, 'Assembly Line A');
      expect(bl1.sequence, 1);
      expect(bom.lines.last.sku, isNull);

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
        'type': '',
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
        'type': 'kit',
      });
      final j = bom.toJson();
      expect(j['product_id'], 'p1');
      expect(j['quantity'], 5);
      expect(j['type'], 'kit');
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
        'work_center_id': 'wc-1',
        'sequence': 1,
      });
      final j = line.toJson();
      expect(j['product_id'], 'p2');
      expect(j['quantity'], 4);
      expect(j['work_center_id'], 'wc-1');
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
        'planned_qty': '20',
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
        'planned_qty': '10',
      });
      expect(pl.producedQty, 0);
      expect(pl.plannedQty, 10);
    });
  });
}
