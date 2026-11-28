import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/lot_models.dart';
import '../repositories/lot_repository.dart';

final lotRepositoryProvider = Provider<LotRepository>((ref) => LotRepository(ref.watch(apiClientProvider)));

/// One page of lots for a status filter and a search.
class LotQuery {
  final String? status;
  final String search;

  const LotQuery({this.status, this.search = ''});

  @override
  bool operator ==(Object other) => other is LotQuery && other.status == status && other.search == search;

  @override
  int get hashCode => Object.hash(status, search);
}

final lotListProvider = FutureProvider.autoDispose.family<LotPage, LotQuery>(
  (ref, q) => ref.watch(lotRepositoryProvider).list(status: q.status, search: q.search),
);

/// A lot with its stock and traceability (one call: the trace carries the details too).
final lotTraceProvider = FutureProvider.autoDispose.family<LotDetail, String>((ref, id) => ref.watch(lotRepositoryProvider).trace(id));
