import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/transit_models.dart';
import '../repositories/transit_repository.dart';

final transitRepositoryProvider = Provider<TransitRepository>((ref) => TransitRepository(ref.watch(apiClientProvider)));

/// Shipments between warehouses still to receive, and what the Transit locations hold.
final transitListProvider = FutureProvider.autoDispose<TransitList>((ref) => ref.watch(transitRepositoryProvider).list());
