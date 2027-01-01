import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/purchase_alternatives.dart';
import '../models/purchase_models.dart';
import '../models/purchasing_round3_models.dart';
import '../repositories/purchasing_repository.dart';

final purchasingRepositoryProvider = Provider<PurchasingRepository>((ref) => PurchasingRepository(ref.watch(apiClientProvider)));

class PurchasePager extends StateNotifier<AsyncValue<PurchasePage>> {
  final PurchasingRepository _repo;
  final ({String kind, String search}) _query;
  bool _loadingMore = false;

  PurchasePager(this._repo, this._query) : super(const AsyncValue.loading()) {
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
      // keep what we have
    } finally {
      _loadingMore = false;
    }
  }
}

final purchasePagesProvider = StateNotifierProvider.autoDispose
    .family<PurchasePager, AsyncValue<PurchasePage>, ({String kind, String search})>(
  (ref, q) => PurchasePager(ref.watch(purchasingRepositoryProvider), q),
);

final purchaseDetailProvider = FutureProvider.autoDispose.family<PurchaseDetail, String>(
  (ref, id) => ref.watch(purchasingRepositoryProvider).get(id),
);

final purchaseReceiptsProvider = FutureProvider.autoDispose.family<List<OrderReceipt>, String>(
  (ref, id) => ref.watch(purchasingRepositoryProvider).receipts(id),
);

final purchaseAlternativesProvider = FutureProvider.autoDispose.family<List<PurchaseAlternative>, String>(
  (ref, id) => ref.watch(purchasingRepositoryProvider).alternatives(id),
);

final purchaseComparisonProvider = FutureProvider.autoDispose.family<PurchaseComparison, String>(
  (ref, id) => ref.watch(purchasingRepositoryProvider).compare(id),
);

final vendorPricesProvider = FutureProvider.autoDispose.family<List<Map<String, dynamic>>, String>(
  (ref, search) => ref.watch(purchasingRepositoryProvider).vendorPrices(search: search),
);

// ── Landed costs pager ───────────────────────────────────────────

class LandedCostsPager extends StateNotifier<AsyncValue<LandedCostPage>> {
  final PurchasingRepository _repo;
  String _state;
  String _search;
  int _page = 1;
  List<LandedCostRow> _all = [];

  LandedCostsPager(this._repo, {String state = '', String search = ''})
      : _state = state,
        _search = search,
        super(const AsyncValue.loading()) {
    _load();
  }

  void search(String q) {
    if (q == _search) return;
    _search = q;
    _page = 1;
    _all = [];
    state = const AsyncValue.loading();
    _load();
  }

  void filterState(String s) {
    if (s == _state) return;
    _state = s;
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
      final result = await _repo.listLandedCosts(state: _state, search: _search, page: _page, limit: 40);
      if (_page == 1) _all = [];
      _all = [..._all, ...result.data];
      state = AsyncValue.data(LandedCostPage(data: _all, total: result.total, page: _page, limit: result.limit));
    } catch (e, st) {
      state = AsyncValue.error(e, st);
    }
  }
}

final landedCostsPagerProvider = StateNotifierProvider.autoDispose<LandedCostsPager, AsyncValue<LandedCostPage>>(
  (ref) => LandedCostsPager(ref.watch(purchasingRepositoryProvider)),
);

final landedCostDetailProvider = FutureProvider.autoDispose.family<LandedCostDetail, String>(
  (ref, id) => ref.watch(purchasingRepositoryProvider).getLandedCost(id),
);

// ── Requisitions pager ───────────────────────────────────────────

class RequisitionsPager extends StateNotifier<AsyncValue<RequisitionPage>> {
  final PurchasingRepository _repo;
  String _state;
  String _search;
  int _page = 1;
  List<RequisitionRow> _all = [];

  RequisitionsPager(this._repo, {String state = '', String search = ''})
      : _state = state,
        _search = search,
        super(const AsyncValue.loading()) {
    _load();
  }

  void search(String q) {
    if (q == _search) return;
    _search = q;
    _page = 1;
    _all = [];
    state = const AsyncValue.loading();
    _load();
  }

  void filterState(String s) {
    if (s == _state) return;
    _state = s;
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
      final result = await _repo.listRequisitions(state: _state, search: _search, page: _page, limit: 40);
      if (_page == 1) _all = [];
      _all = [..._all, ...result.data];
      state = AsyncValue.data(RequisitionPage(data: _all, total: result.total, page: _page, limit: result.limit));
    } catch (e, st) {
      state = AsyncValue.error(e, st);
    }
  }
}

final requisitionsPagerProvider = StateNotifierProvider.autoDispose<RequisitionsPager, AsyncValue<RequisitionPage>>(
  (ref) => RequisitionsPager(ref.watch(purchasingRepositoryProvider)),
);

final requisitionDetailProvider = FutureProvider.autoDispose.family<RequisitionDetail, String>(
  (ref, id) => ref.watch(purchasingRepositoryProvider).getRequisition(id),
);

// ── Purchase returns pager ───────────────────────────────────────

class PurchaseReturnsPager extends StateNotifier<AsyncValue<PurchaseReturnPage>> {
  final PurchasingRepository _repo;
  String _state;
  String _search;
  int _page = 1;
  List<PurchaseReturnRow> _all = [];

  PurchaseReturnsPager(this._repo, {String state = '', String search = ''})
      : _state = state,
        _search = search,
        super(const AsyncValue.loading()) {
    _load();
  }

  void search(String q) {
    if (q == _search) return;
    _search = q;
    _page = 1;
    _all = [];
    state = const AsyncValue.loading();
    _load();
  }

  void filterState(String s) {
    if (s == _state) return;
    _state = s;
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
      final result = await _repo.listPurchaseReturns(state: _state, search: _search, page: _page, limit: 40);
      if (_page == 1) _all = [];
      _all = [..._all, ...result.data];
      state = AsyncValue.data(PurchaseReturnPage(data: _all, total: result.total, page: _page, limit: result.limit));
    } catch (e, st) {
      state = AsyncValue.error(e, st);
    }
  }
}

final purchaseReturnsPagerProvider = StateNotifierProvider.autoDispose<PurchaseReturnsPager, AsyncValue<PurchaseReturnPage>>(
  (ref) => PurchaseReturnsPager(ref.watch(purchasingRepositoryProvider)),
);
