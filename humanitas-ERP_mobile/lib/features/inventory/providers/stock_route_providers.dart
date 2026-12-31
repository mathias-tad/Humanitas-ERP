import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/stock_route_models.dart';
import '../repositories/stock_route_repository.dart';

final stockRouteRepositoryProvider = Provider<StockRouteRepository>((ref) => StockRouteRepository(ref.watch(apiClientProvider)));

final stockRouteListProvider = FutureProvider.autoDispose.family<StockRoutePage, String?>((ref, routeType) => ref.watch(stockRouteRepositoryProvider).list(routeType: routeType));

final consignmentListProvider = FutureProvider.autoDispose<ConsignmentPage>((ref) => ref.watch(stockRouteRepositoryProvider).consignment());
