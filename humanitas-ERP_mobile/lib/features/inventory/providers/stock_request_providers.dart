import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/stock_request_models.dart';
import '../repositories/stock_request_repository.dart';

final stockRequestRepositoryProvider = Provider<StockRequestRepository>((ref) => StockRequestRepository(ref.watch(apiClientProvider)));

/// Requests by state: 'open' (draft and waiting for approval), 'approved' or 'all'.
final stockRequestListProvider =
    FutureProvider.autoDispose.family<List<StockRequestRow>, String>((ref, state) => ref.watch(stockRequestRepositoryProvider).list(state: state));

final stockRequestDetailProvider =
    FutureProvider.autoDispose.family<StockRequestDetail, String>((ref, id) => ref.watch(stockRequestRepositoryProvider).get(id));
