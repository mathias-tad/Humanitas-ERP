import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/batch_models.dart';
import '../repositories/batch_repository.dart';

final batchRepositoryProvider = Provider<BatchRepository>((ref) => BatchRepository(ref.watch(apiClientProvider)));

/// Batches by state: 'open' (draft and in progress) or 'done'.
final batchListProvider = FutureProvider.autoDispose.family<List<BatchRow>, String>((ref, state) => ref.watch(batchRepositoryProvider).list(state: state));

final batchDetailProvider = FutureProvider.autoDispose.family<BatchDetail, String>((ref, id) => ref.watch(batchRepositoryProvider).get(id));
