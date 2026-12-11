import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/subscription_models.dart';
import '../repositories/subscriptions_repository.dart';

final subscriptionsRepositoryProvider =
    Provider<SubscriptionsRepository>((ref) => SubscriptionsRepository(ref.watch(apiClientProvider)));

class SubscriptionPager extends StateNotifier<AsyncValue<SubscriptionPage>> {
  final SubscriptionsRepository _repo;
  final ({String? state, String search}) _query;
  bool _loadingMore = false;

  SubscriptionPager(this._repo, this._query) : super(const AsyncValue.loading()) {
    refresh();
  }

  Future<void> refresh() async {
    final next = await AsyncValue.guard(() => _repo.list(state: _query.state, search: _query.search));
    if (mounted) state = next;
  }

  Future<void> loadMore() async {
    final current = state.asData?.value;
    if (current == null || !current.hasMore || _loadingMore) return;
    _loadingMore = true;
    try {
      final next = await _repo.list(state: _query.state, search: _query.search, page: current.page + 1);
      if (mounted) state = AsyncValue.data(current.append(next));
    } catch (_) {
      // keep what we have
    } finally {
      _loadingMore = false;
    }
  }
}

final subscriptionPagesProvider = StateNotifierProvider.autoDispose
    .family<SubscriptionPager, AsyncValue<SubscriptionPage>, ({String? state, String search})>(
  (ref, q) => SubscriptionPager(ref.watch(subscriptionsRepositoryProvider), q),
);

final subscriptionDetailProvider = FutureProvider.autoDispose.family<SubscriptionDetail, String>(
  (ref, id) => ref.watch(subscriptionsRepositoryProvider).get(id),
);

final subscriptionMrrProvider = FutureProvider.autoDispose<MrrSummary>(
  (ref) => ref.watch(subscriptionsRepositoryProvider).mrr(),
);

final subscriptionPlansProvider = FutureProvider.autoDispose<List<SubscriptionPlan>>(
  (ref) => ref.watch(subscriptionsRepositoryProvider).listPlans(),
);
