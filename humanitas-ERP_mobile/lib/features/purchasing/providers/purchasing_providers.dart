import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/purchase_alternatives.dart';
import '../models/purchase_models.dart';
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
