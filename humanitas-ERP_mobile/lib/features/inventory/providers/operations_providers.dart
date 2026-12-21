import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/operation_models.dart';
import '../repositories/operations_repository.dart';

final operationsRepositoryProvider = Provider<OperationsRepository>((ref) => OperationsRepository(ref.watch(apiClientProvider)));

/// What is ready to do, for one step (Pick, Pack, Store...) or every step ('').
final operationsProvider = FutureProvider.autoDispose
    .family<OperationsPage, String>((ref, step) => ref.watch(operationsRepositoryProvider).list(step: step.isEmpty ? null : step));

final operationDetailProvider =
    FutureProvider.autoDispose.family<OperationDetail, String>((ref, id) => ref.watch(operationsRepositoryProvider).get(id));

final deliveryOrdersProvider = FutureProvider.autoDispose
    .family<List<Map<String, dynamic>>, ({String state, String search})>(
  (ref, q) => ref.watch(operationsRepositoryProvider).listDeliveries(state: q.state, search: q.search),
);
