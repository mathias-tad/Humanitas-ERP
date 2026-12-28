import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/providers/providers.dart';
import '../repositories/voip_repository.dart';

final voipRepositoryProvider = Provider<VoipRepository>(
  (ref) => VoipRepository(ref.watch(apiClientProvider)),
);

final voipCallsProvider = FutureProvider.autoDispose
    .family<VoipPage, ({String direction, String status, String search, int page})>(
  (ref, q) => ref.watch(voipRepositoryProvider).listCalls(
        direction: q.direction,
        status: q.status,
        search: q.search,
        page: q.page,
      ),
);

final voipOfflineCountProvider = FutureProvider.autoDispose<int>(
  (ref) => ref.watch(voipRepositoryProvider).offlineQueueCount(),
);

final voipCompanionOptInProvider = FutureProvider.autoDispose<bool>(
  (ref) => ref.watch(voipRepositoryProvider).isCompanionOptedIn(),
);
