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

// ── §38 Features ─────────────────────────────────────────────────

final labTestMethodsProvider = FutureProvider.autoDispose
    .family<GenericPage, ({String? search, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listLabTestMethods(search: arg.search, page: arg.page),
);

final labSpecificationsProvider = FutureProvider.autoDispose
    .family<GenericPage, ({String? search, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listLabSpecifications(search: arg.search, page: arg.page),
);

final stabilityStudiesProvider = FutureProvider.autoDispose
    .family<GenericPage, ({String? search, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listStabilityStudies(search: arg.search, page: arg.page),
);

final retainedSamplesProvider = FutureProvider.autoDispose
    .family<GenericPage, ({String? search, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listRetainedSamples(search: arg.search, page: arg.page),
);

final iotDevicesProvider = FutureProvider.autoDispose
    .family<GenericPage, ({String? search, String? protocol, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listIotDevices(search: arg.search, protocol: arg.protocol, page: arg.page),
);

final iotAlertsProvider = FutureProvider.autoDispose
    .family<GenericPage, ({String? severity, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listIotAlerts(severity: arg.severity, page: arg.page),
);

final energyMetersProvider = FutureProvider.autoDispose
    .family<GenericPage, ({String? search, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listEnergyMeters(search: arg.search, page: arg.page),
);

final generatorLogsProvider = FutureProvider.autoDispose
    .family<GenericPage, ({int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listGeneratorLogs(page: arg.page),
);

final batchRecordsProvider = FutureProvider.autoDispose
    .family<GenericPage, ({String? search, String? status, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listBatchRecords(search: arg.search, status: arg.status, page: arg.page),
);

final cleaningLogsProvider = FutureProvider.autoDispose
    .family<GenericPage, ({String? search, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listCleaningLogs(search: arg.search, page: arg.page),
);

final calibrationRecordsProvider = FutureProvider.autoDispose
    .family<GenericPage, ({String? search, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listCalibrationRecords(search: arg.search, page: arg.page),
);

final deviationLogsProvider = FutureProvider.autoDispose
    .family<GenericPage, ({String? search, String? severity, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listDeviationLogs(search: arg.search, severity: arg.severity, page: arg.page),
);

final productStandardsProvider = FutureProvider.autoDispose
    .family<GenericPage, ({String? search, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listProductStandards(search: arg.search, page: arg.page),
);

final esMarkAuthorizationsProvider = FutureProvider.autoDispose
    .family<GenericPage, ({String? search, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listEsMarkAuthorizations(search: arg.search, page: arg.page),
);

final conformityCertificatesProvider = FutureProvider.autoDispose
    .family<GenericPage, ({String? search, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listConformityCertificates(search: arg.search, page: arg.page),
);

final metrologyRecordsProvider = FutureProvider.autoDispose
    .family<GenericPage, ({String? search, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listMetrologyRecords(search: arg.search, page: arg.page),
);

final lcAllocationsProvider = FutureProvider.autoDispose
    .family<GenericPage, ({String? search, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listLcAllocations(search: arg.search, page: arg.page),
);

final customsDeclarationsProvider = FutureProvider.autoDispose
    .family<GenericPage, ({String? search, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listCustomsDeclarations(search: arg.search, page: arg.page),
);

final exportPermitsProvider = FutureProvider.autoDispose
    .family<GenericPage, ({String? search, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listExportPermits(search: arg.search, page: arg.page),
);

final coffeeTraceabilityProvider = FutureProvider.autoDispose
    .family<GenericPage, ({String? search, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listCoffeeTraceability(search: arg.search, page: arg.page),
);

final parkRegistrationsProvider = FutureProvider.autoDispose
    .family<GenericPage, ({String? search, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listParkRegistrations(search: arg.search, page: arg.page),
);

final parkReportsProvider = FutureProvider.autoDispose
    .family<GenericPage, ({String? search, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listParkReports(search: arg.search, page: arg.page),
);

final effluentLogsProvider = FutureProvider.autoDispose
    .family<GenericPage, ({int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listEffluentLogs(page: arg.page),
);

final aiPlanningRunsProvider = FutureProvider.autoDispose
    .family<GenericPage, ({int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listAiPlanningRuns(page: arg.page),
);

final aiQualityAnalysesProvider = FutureProvider.autoDispose
    .family<GenericPage, ({int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listAiQualityAnalyses(page: arg.page),
);

final exciseStampsProvider = FutureProvider.autoDispose
    .family<GenericPage, ({String? status, int page})>(
  (ref, arg) => ref.watch(manufacturingRepositoryProvider).listExciseStamps(status: arg.status, page: arg.page),
);

final sectorTemplatesProvider = FutureProvider.autoDispose<GenericPage>(
  (ref) => ref.watch(manufacturingRepositoryProvider).listSectorTemplates(),
);
