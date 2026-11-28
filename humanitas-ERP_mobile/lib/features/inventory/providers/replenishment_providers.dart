import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/replenishment_models.dart';
import '../repositories/replenishment_repository.dart';

final replenishmentRepositoryProvider = Provider<ReplenishmentRepository>((ref) => ReplenishmentRepository(ref.watch(apiClientProvider)));

/// The rules of one tab: to_order, all or snoozed.
final replenishmentProvider = FutureProvider.autoDispose.family<RulePage, String>(
  (ref, filter) => ref.watch(replenishmentRepositoryProvider).list(filter: filter),
);
