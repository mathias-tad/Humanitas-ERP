import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/report_models.dart';
import '../repositories/report_repository.dart';

final reportRepositoryProvider = Provider<ReportRepository>((ref) => ReportRepository(ref.watch(apiClientProvider)));

/// Valuation grouped by 'product', 'category' or 'warehouse'.
final valuationReportProvider =
    FutureProvider.autoDispose.family<ValuationReport, String>((ref, group) => ref.watch(reportRepositoryProvider).valuation(group: group));

final agingReportProvider = FutureProvider.autoDispose<AgingReport>((ref) => ref.watch(reportRepositoryProvider).aging());

final slowMoversReportProvider = FutureProvider.autoDispose<SlowMoversReport>((ref) => ref.watch(reportRepositoryProvider).slowMovers());

final expiringReportProvider = FutureProvider.autoDispose<ExpiringReport>((ref) => ref.watch(reportRepositoryProvider).expiring());

final varianceReportProvider = FutureProvider.autoDispose<VarianceReport>((ref) => ref.watch(reportRepositoryProvider).variance());

final costVarianceReportProvider = FutureProvider.autoDispose<CostVarianceReport>((ref) => ref.watch(reportRepositoryProvider).costVariances());
