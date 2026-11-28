import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/overview_models.dart';
import '../repositories/overview_repository.dart';

final overviewRepositoryProvider = Provider<OverviewRepository>((ref) => OverviewRepository(ref.watch(apiClientProvider)));

final inventoryOverviewProvider = FutureProvider.autoDispose<InventoryOverview>((ref) => ref.watch(overviewRepositoryProvider).get());
