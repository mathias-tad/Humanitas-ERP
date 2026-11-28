import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/scrap_models.dart';
import '../repositories/scrap_repository.dart';

final scrapRepositoryProvider = Provider<ScrapRepository>((ref) => ScrapRepository(ref.watch(apiClientProvider)));

/// Recent scraps, all or for one reason (null = all).
final scrapListProvider = FutureProvider.autoDispose.family<ScrapPage, String?>((ref, reason) => ref.watch(scrapRepositoryProvider).list(reason: reason));
