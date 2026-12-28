import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/bom.dart';
import '../models/manufacturing_order.dart';
import '../models/quality_check.dart';
import '../models/work_center.dart';
import '../models/work_order.dart';
import '../services/manufacturing_service.dart';

final manufacturingRepositoryProvider = Provider<ManufacturingRepository>(
  (ref) => ManufacturingRepository(ref.watch(apiClientProvider)),
);

// ── Manufacturing Orders ──────────────────────────────────────────

final moListProvider = FutureProvider.autoDispose
    .family<ManufacturingOrderPage, ({String? search, String? state, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listOrders(
        search: arg.search,
        state: arg.state,
        page: arg.page,
      ),
);

final moDetailProvider =
    FutureProvider.autoDispose.family<ManufacturingOrder, String>(
  (ref, id) => ref.watch(manufacturingRepositoryProvider).getOrder(id),
);

// ── Bills of Materials ────────────────────────────────────────────

final bomListProvider = FutureProvider.autoDispose
    .family<BomPage, ({String? search, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listBoms(
        search: arg.search,
        page: arg.page,
      ),
);

final bomDetailProvider = FutureProvider.autoDispose.family<Bom, String>(
  (ref, id) => ref.watch(manufacturingRepositoryProvider).getBom(id),
);

// ── Work Centers ──────────────────────────────────────────────────

final workCenterListProvider = FutureProvider.autoDispose
    .family<WorkCenterPage, ({String? search, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listWorkCenters(
        search: arg.search,
        page: arg.page,
      ),
);

// ── Work Orders ───────────────────────────────────────────────────

final workOrderListProvider = FutureProvider.autoDispose
    .family<WorkOrderPage, ({String? search, String? state, String? moId, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listWorkOrders(
        search: arg.search,
        state: arg.state,
        moId: arg.moId,
        page: arg.page,
      ),
);

// ── Quality Checks ────────────────────────────────────────────────

final qualityCheckListProvider = FutureProvider.autoDispose
    .family<QualityCheckPage, ({String? search, String? result, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listQualityChecks(
        search: arg.search,
        result: arg.result,
        page: arg.page,
      ),
);

// ── Reports ───────────────────────────────────────────────────────

final manufacturingReportsProvider = FutureProvider.autoDispose
    .family<Map<String, dynamic>, String?>(
  (ref, period) =>
      ref.watch(manufacturingRepositoryProvider).getReports(period: period),
);
