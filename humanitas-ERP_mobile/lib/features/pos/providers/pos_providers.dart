import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/pos_models.dart';
import '../repositories/pos_repository.dart';

final posRepositoryProvider = Provider<PosRepository>(
  (ref) => PosRepository(ref.watch(apiClientProvider)),
);

// ── Config ───────────────────────────────────────────────────────────────────

final posConfigsProvider = FutureProvider.autoDispose<List<PosConfig>>((ref) async {
  return ref.watch(posRepositoryProvider).getConfigs();
});

final posConfigProvider =
    FutureProvider.autoDispose.family<PosConfig, String>((ref, id) async {
  return ref.watch(posRepositoryProvider).getConfig(id);
});

// ── Payment Methods ──────────────────────────────────────────────────────────

final posPaymentMethodsProvider =
    FutureProvider.autoDispose<List<PosPaymentMethod>>((ref) async {
  return ref.watch(posRepositoryProvider).getPaymentMethods();
});

// ── Categories ───────────────────────────────────────────────────────────────

final posCategoriesProvider = FutureProvider.autoDispose<List<PosCategory>>((ref) async {
  return ref.watch(posRepositoryProvider).getCategories();
});

// ── Denominations ────────────────────────────────────────────────────────

final posDenominationsProvider = FutureProvider.autoDispose
    .family<List<Denomination>, String?>((ref, currencyCode) async {
  return ref.watch(posRepositoryProvider).fetchDenominations(currencyCode: currencyCode);
});

// ── Sessions ─────────────────────────────────────────────────────────────────

final currentSessionProvider = FutureProvider.autoDispose<PosSession?>((ref) async {
  return ref.watch(posRepositoryProvider).getCurrentSession();
});

class SessionPager extends StateNotifier<AsyncValue<PosSessionPage>> {
  final PosRepository _repo;
  final ({String? state, String? configId, String? fromDate, String? toDate}) _query;
  bool _loadingMore = false;

  SessionPager(this._repo, this._query) : super(const AsyncValue.loading()) {
    refresh();
  }

  Future<void> refresh() async {
    final next = await AsyncValue.guard(
      () => _repo.getSessions(
        state: _query.state,
        configId: _query.configId,
        fromDate: _query.fromDate,
        toDate: _query.toDate,
      ),
    );
    if (mounted) state = next;
  }

  Future<void> loadMore() async {
    final current = state.asData?.value;
    if (current == null || !current.hasMore || _loadingMore) return;
    _loadingMore = true;
    try {
      final next = await _repo.getSessions(
        page: current.page + 1,
        state: _query.state,
        configId: _query.configId,
        fromDate: _query.fromDate,
        toDate: _query.toDate,
      );
      if (mounted) state = AsyncValue.data(current.append(next));
    } catch (_) {
      // keep what we have
    } finally {
      _loadingMore = false;
    }
  }
}

final posSessionsProvider = StateNotifierProvider.autoDispose.family<SessionPager,
    AsyncValue<PosSessionPage>,
    ({String? state, String? configId, String? fromDate, String? toDate})>(
  (ref, q) => SessionPager(ref.watch(posRepositoryProvider), q),
);

final posSessionProvider =
    FutureProvider.autoDispose.family<PosSession, String>((ref, id) async {
  return ref.watch(posRepositoryProvider).getSession(id);
});

// ── Orders ───────────────────────────────────────────────────────────────────

class OrderPager extends StateNotifier<AsyncValue<PosOrderPage>> {
  final PosRepository _repo;
  final ({String? state, String? sessionId, String? fromDate, String? toDate}) _query;
  bool _loadingMore = false;

  OrderPager(this._repo, this._query) : super(const AsyncValue.loading()) {
    refresh();
  }

  Future<void> refresh() async {
    final next = await AsyncValue.guard(
      () => _repo.getOrders(
        state: _query.state,
        sessionId: _query.sessionId,
        fromDate: _query.fromDate,
        toDate: _query.toDate,
      ),
    );
    if (mounted) state = next;
  }

  Future<void> loadMore() async {
    final current = state.asData?.value;
    if (current == null || !current.hasMore || _loadingMore) return;
    _loadingMore = true;
    try {
      final next = await _repo.getOrders(
        page: current.page + 1,
        state: _query.state,
        sessionId: _query.sessionId,
        fromDate: _query.fromDate,
        toDate: _query.toDate,
      );
      if (mounted) state = AsyncValue.data(current.append(next));
    } catch (_) {
      // keep what we have
    } finally {
      _loadingMore = false;
    }
  }
}

final posOrdersProvider = StateNotifierProvider.autoDispose.family<OrderPager,
    AsyncValue<PosOrderPage>,
    ({String? state, String? sessionId, String? fromDate, String? toDate})>(
  (ref, q) => OrderPager(ref.watch(posRepositoryProvider), q),
);

final posOrderProvider =
    FutureProvider.autoDispose.family<PosOrder, String>((ref, id) async {
  return ref.watch(posRepositoryProvider).getOrder(id);
});

// ── Reports ──────────────────────────────────────────────────────────────────

final posSalesSummaryProvider = FutureProvider.autoDispose
    .family<SalesSummary, ({String? fromDate, String? toDate, String? configId})>(
  (ref, params) async {
    return ref.watch(posRepositoryProvider).getSalesSummary(
          fromDate: params.fromDate,
          toDate: params.toDate,
          configId: params.configId,
        );
  },
);

class ZReportPager extends StateNotifier<AsyncValue<ZReportPage>> {
  final PosRepository _repo;
  final ({String? fromDate, String? toDate, String? configId}) _query;
  bool _loadingMore = false;

  ZReportPager(this._repo, this._query) : super(const AsyncValue.loading()) {
    refresh();
  }

  Future<void> refresh() async {
    final next = await AsyncValue.guard(
      () => _repo.getZReports(
        fromDate: _query.fromDate,
        toDate: _query.toDate,
        configId: _query.configId,
      ),
    );
    if (mounted) state = next;
  }

  Future<void> loadMore() async {
    final current = state.asData?.value;
    if (current == null || !current.hasMore || _loadingMore) return;
    _loadingMore = true;
    try {
      final next = await _repo.getZReports(
        page: current.page + 1,
        fromDate: _query.fromDate,
        toDate: _query.toDate,
        configId: _query.configId,
      );
      if (mounted) state = AsyncValue.data(current.append(next));
    } catch (_) {
      // keep what we have
    } finally {
      _loadingMore = false;
    }
  }
}

final posZReportsProvider = StateNotifierProvider.autoDispose.family<ZReportPager,
    AsyncValue<ZReportPage>, ({String? fromDate, String? toDate, String? configId})>(
  (ref, q) => ZReportPager(ref.watch(posRepositoryProvider), q),
);

final posTopProductsProvider = FutureProvider.autoDispose
    .family<List<TopProduct>, ({String? fromDate, String? toDate, String? configId})>(
  (ref, params) async {
    return ref.watch(posRepositoryProvider).getTopProducts(
          fromDate: params.fromDate,
          toDate: params.toDate,
          configId: params.configId,
        );
  },
);

final posHourlySalesProvider = FutureProvider.autoDispose
    .family<List<HourlySales>, ({String? date, String? configId})>(
  (ref, params) async {
    return ref.watch(posRepositoryProvider).getHourlySales(
          date: params.date,
          configId: params.configId,
        );
  },
);
