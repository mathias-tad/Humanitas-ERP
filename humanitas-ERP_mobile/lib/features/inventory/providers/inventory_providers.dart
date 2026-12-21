import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/forecast_models.dart';
import '../repositories/inventory_repository.dart';

final inventoryRepositoryProvider = Provider<InventoryRepository>((ref) => InventoryRepository(ref.watch(apiClientProvider)));

final productForecastProvider = FutureProvider.autoDispose.family<ProductForecast, ({String productId, String? warehouseId})>(
  (ref, arg) => ref.watch(inventoryRepositoryProvider).forecast(arg.productId, warehouseId: arg.warehouseId),
);

final stockMovementsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
  (ref) => ref.watch(inventoryRepositoryProvider).movements(),
);
