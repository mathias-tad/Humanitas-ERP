import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/sales_models.dart';
import '../models/sales_report_models.dart';
import '../models/sales_commission_models.dart';
import '../models/sales_return_models.dart';
import '../repositories/sales_repository.dart';

final salesRepositoryProvider = Provider<SalesRepository>((ref) => SalesRepository(ref.watch(apiClientProvider)));

/// Orders load 40 at a time; more load as the list is scrolled (AGENTS.md rule 24 item 21).
class SalesOrderPager extends StateNotifier<AsyncValue<SalesOrderPage>> {
  final SalesRepository _repo;
  final ({String kind, String search}) _query;
  bool _loadingMore = false;

  SalesOrderPager(this._repo, this._query) : super(const AsyncValue.loading()) {
    refresh();
  }

  Future<void> refresh() async {
    final next = await AsyncValue.guard(() => _repo.list(kind: _query.kind, search: _query.search));
    if (mounted) state = next;
  }

  Future<void> loadMore() async {
    final current = state.asData?.value;
    if (current == null || !current.hasMore || _loadingMore) return;
    _loadingMore = true;
    try {
      final next = await _repo.list(kind: _query.kind, search: _query.search, page: current.page + 1);
      if (mounted) state = AsyncValue.data(current.append(next));
    } catch (_) {
      // The list keeps what it has; pulling down tries again.
    } finally {
      _loadingMore = false;
    }
  }
}

final salesOrderPagesProvider = StateNotifierProvider.autoDispose
    .family<SalesOrderPager, AsyncValue<SalesOrderPage>, ({String kind, String search})>((ref, q) => SalesOrderPager(ref.watch(salesRepositoryProvider), q));

final salesOrderDetailProvider =
    FutureProvider.autoDispose.family<SalesOrderDetail, String>((ref, id) => ref.watch(salesRepositoryProvider).get(id));

/// Active quotation templates (to start a new quotation from).
final quotationTemplatesProvider = FutureProvider.autoDispose<List<QuotationTemplateRow>>(
  (ref) => ref.watch(salesRepositoryProvider).templates(),
);

final salesTrendsProvider = FutureProvider.autoDispose.family<SalesTrendsReport, String>(
  (ref, granularity) => ref.watch(salesRepositoryProvider).getTrends(granularity: granularity),
);

final salesFunnelProvider = FutureProvider.autoDispose<SalesFunnelReport>(
  (ref) => ref.watch(salesRepositoryProvider).getFunnel(),
);

final salesAgedReceivablesProvider = FutureProvider.autoDispose<AgedReceivablesReport>(
  (ref) => ref.watch(salesRepositoryProvider).getAgedReceivables(),
);

final salesTopProvider = FutureProvider.autoDispose<SalesTopReport>(
  (ref) => ref.watch(salesRepositoryProvider).getTop(),
);

final salesCommissionLeaderboardProvider = FutureProvider.autoDispose.family<CommissionLeaderboardResponse, ({String? periodKey, String periodType})>(
  (ref, q) => ref.watch(salesRepositoryProvider).getCommissionLeaderboard(periodKey: q.periodKey, periodType: q.periodType),
);

final salesReturnsProvider = FutureProvider.autoDispose.family<List<SalesReturnRow>, String?>(
  (ref, state) => ref.watch(salesRepositoryProvider).listReturns(state: state),
);

final salesReturnDetailProvider = FutureProvider.autoDispose.family<SalesReturnRow, String>(
  (ref, id) => ref.watch(salesRepositoryProvider).getReturn(id),
);
