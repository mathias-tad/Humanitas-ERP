import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/stock_route_models.dart';
import '../repositories/stock_route_repository.dart';

final stockRouteRepositoryProvider = Provider<StockRouteRepository>((ref) => StockRouteRepository(ref.watch(apiClientProvider)));

final stockRouteListProvider = FutureProvider.autoDispose.family<StockRoutePage, String?>((ref, routeType) => ref.watch(stockRouteRepositoryProvider).list(routeType: routeType));

final consignmentListProvider = FutureProvider.autoDispose<ConsignmentPage>((ref) => ref.watch(stockRouteRepositoryProvider).consignment());

final consignmentToBillProvider = StateNotifierProvider.autoDispose<ConsignmentToBillPager, AsyncValue<ConsignmentToBillPage>>(
  (ref) => ConsignmentToBillPager(ref.watch(stockRouteRepositoryProvider)),
);

class ConsignmentToBillPager extends StateNotifier<AsyncValue<ConsignmentToBillPage>> {
  final StockRouteRepository _repo;
  String? _search;
  int _page = 1;
  List<ConsignmentToBillRow> _all = [];

  ConsignmentToBillPager(this._repo) : super(const AsyncValue.loading()) {
    _load();
  }

  void search(String? q) {
    if (q == _search) return;
    _search = q;
    _page = 1;
    _all = [];
    state = const AsyncValue.loading();
    _load();
  }

  void refresh() {
    _page = 1;
    _all = [];
    state = const AsyncValue.loading();
    _load();
  }

  void loadMore() {
    final current = state.valueOrNull;
    if (current == null || !current.hasMore) return;
    _page++;
    _load();
  }

  Future<void> _load() async {
    try {
      final result = await _repo.toBill(search: _search, page: _page, limit: 40);
      if (_page == 1) _all = [];
      _all = [..._all, ...result.rows];
      state = AsyncValue.data(ConsignmentToBillPage(rows: _all, total: result.total, page: _page, limit: result.limit));
    } catch (e, st) {
      state = AsyncValue.error(e, st);
    }
  }
}
